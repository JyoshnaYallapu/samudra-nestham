// Calls to Sarvam AI. The key stays on the server: set SARVAM_API_KEY in Vercel, never in the page.
const BASE = process.env.SARVAM_BASE_URL || 'https://api.sarvam.ai';
export const hasSarvam = () => !!process.env.SARVAM_API_KEY;

async function call(path, init, ms = 25000) {
  const r = await fetch(BASE + path, { ...init, headers: { 'api-subscription-key': process.env.SARVAM_API_KEY, Authorization: `Bearer ${process.env.SARVAM_API_KEY}`, ...init.headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) { const e = new Error(`Sarvam ${path} answered ${r.status}: ${(await r.text()).slice(0, 200)}`); e.status = r.status; throw e; }
  return r.json();
}
const json = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// Speech to text. codemix keeps English words in English letters, which is how the app tells Tinglish apart.
export async function hear(bytes, type) {
  const go = language_code => {
    const f = new FormData(), ext = /mp4|m4a/.test(type) ? 'mp4' : /ogg/.test(type) ? 'ogg' : /wav/.test(type) ? 'wav' : 'webm';
    f.append('file', new Blob([bytes], { type: type.split(';')[0] }), `speech.${ext}`);
    f.append('model', process.env.SARVAM_STT_MODEL || 'saaras:v4'); f.append('mode', 'codemix'); f.append('language_code', language_code);
    return call('/speech-to-text', { method: 'POST', body: f });
  };
  let r = await go('unknown');
  // A short Telugu sentence can be taken for a neighbouring language. This app is for Telugu and English only, so listen again as Telugu.
  if (r.transcript?.trim() && !['te-IN', 'en-IN'].includes(r.language_code)) r = await go('te-IN');
  return { text: (r.transcript || '').trim(), lang: r.language_code === 'en-IN' ? 'en' : 'te' };
}

export async function say(text, lang) {
  const r = await call('/text-to-speech', json({ text, language_code: lang === 'en' ? 'en-IN' : 'te-IN', model: process.env.SARVAM_TTS_MODEL || 'bulbul:v3', speaker: process.env.SARVAM_SPEAKER || 'ishita', output_audio_codec: 'mp3', speech_sample_rate: 24000 }));
  if (!r.audios?.[0]) throw new Error('Sarvam sent no audio');
  return Buffer.from(r.audios[0], 'base64');
}

export async function think(system, user) {
  const r = await call('/v1/chat/completions', json({ model: process.env.SARVAM_CHAT_MODEL || 'sarvam-105b', temperature: 0.2, max_tokens: 2000, reasoning_effort: null, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }), 28000);
  return r.choices?.[0]?.message?.content || '';
}
