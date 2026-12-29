// Small protections for a public demo: same-site calls only, a per-minute limit and a daily limit on paid voice calls.
import { db, hasDb } from './db.js';

export const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const hits = new Map();
export async function guard(request, { paid = false } = {}) {
  const from = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (from && host) { let h; try { h = new URL(from).host; } catch { h = ''; } if (h !== host) return reply({ error: 'other_site' }, 403); }
  const ip = (request.headers.get('x-forwarded-for') || 'local').split(',')[0].trim(), now = Date.now();
  if (hits.size > 5000) hits.clear();
  const mine = (hits.get(ip) || []).filter(t => now - t < 60000); mine.push(now); hits.set(ip, mine);
  if (mine.length > 60) return reply({ error: 'too_many' }, 429);
  if (paid && hasDb()) {
    try {
      const count = async () => (await db()).collection('usage').findOneAndUpdate({ _id: day }, { $inc: { calls: 1 }, $setOnInsert: { at: new Date() } }, { upsert: true, returnDocument: 'after' }), day = new Date(now).toISOString().slice(0, 10);
      // a slow or missing database must not hold up the voice
      const u = await Promise.race([count(), new Promise((_, no) => setTimeout(() => no(new Error('database too slow to count')), 1500))]);
      if (u.calls > +(process.env.DAILY_VOICE_LIMIT || 1500)) return reply({ error: 'daily_limit' }, 429);
    } catch (e) { console.error('usage', e.message); } // voice keeps working if the database is down
  }
  return null;
}
export const failed = (where, e) => { console.error(where, e.message); return reply({ error: 'failed' }, e.status === 429 ? 429 : 502); };
