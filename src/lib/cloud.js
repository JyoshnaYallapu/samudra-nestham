// Talks to our own backend in /api. When there is no backend, connect() finds nothing and the app runs on the phone alone.
import { setCloud } from './voice.js';
import { setServer } from './llm.js';

const KEY = 'samudra-nestham-device';
const deviceKey = () => { let k = localStorage.getItem(KEY); if (!k) { k = crypto.randomUUID(); localStorage.setItem(KEY, k); } return k; };
const post = async (path, body, headers, ms = 30000, signal) => {
  const r = await fetch(path, { method: 'POST', headers, body, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${path} ${r.status}`); return r;
};
const JSON_TYPE = { 'Content-Type': 'application/json' };

export async function connect() {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    const r = await fetch('/api/health', { signal: AbortSignal.timeout(12000) }); if (!r.ok) return null;
    const h = await r.json(); if (h.app !== 'samudra-nestham') return null;
    if (h.voice === 'key_set') {
      setCloud({ hear: async b => (await post('/api/stt', b, { 'Content-Type': b.type || 'audio/webm' })).json(), say: async (text, lang) => (await post('/api/tts', JSON.stringify({ text, lang }), JSON_TYPE)).arrayBuffer() });
      setServer(async (q, signal) => (await (await post('/api/ask', JSON.stringify(q), JSON_TYPE, 35000, signal)).json()).raw);
    }
    return { records: h.database === 'ok' };
  } catch { return null; }
}

// Sends only what changed since the last save. Phone numbers stay on the phone.
let sent = {}, saving = false, again = null;
export async function saveRecords(s, p) {
  if (saving) { again = [s, p]; return; }
  saving = true;
  const rows = { profiles: [{ id: p.id, name: p.name.en, village: p.village, district: p.place.en, lang: s.lang }], queries: Object.entries(s.asked).flatMap(([profile, list]) => list.map(q => ({ ...q, profile }))), cases: s.cases };
  const next = {}, body = { removed: {} };
  for (const k of Object.keys(rows)) {
    next[k] = Object.fromEntries(rows[k].map(x => [x.id, JSON.stringify(x)]));
    body[k] = rows[k].filter(x => sent[k]?.[x.id] !== next[k][x.id]);
    body.removed[k] = k === 'profiles' ? [] : Object.keys(sent[k] || {}).filter(id => !next[k][id]);
  }
  if (Object.keys(rows).some(k => body[k].length || body.removed[k].length)) try { await post('/api/records', JSON.stringify(body), { ...JSON_TYPE, 'x-device-key': deviceKey() }); sent = next; } catch { /* kept on the phone and sent with the next change */ }
  saving = false;
  if (again) { const a = again; again = null; saveRecords(...a); }
}
