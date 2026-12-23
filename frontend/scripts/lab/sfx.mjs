// sfx.mjs <out>: makes order.json's `sfx` list with ElevenLabs, [{ name, text, seconds, takes?, loop?, influence? }]. Refuses to
// start when the whole list would cost more than SFX_MAX_CREDITS (40 credits a second), and stops at the first refusal.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2]; const key = process.env.ELEVENLABS_API_KEY;
const max = Number(process.env.SFX_MAX_CREDITS ?? 25000);
const { sfx: list } = JSON.parse(readFileSync(new URL('./order.json', import.meta.url), 'utf8'));
const credits = list.reduce((n, s) => n + 40 * s.seconds * (s.takes ?? 2), 0);
console.log(`${list.length} sounds, ${list.reduce((n, s) => n + (s.takes ?? 2), 0)} takes, about ${credits} credits`);
if (credits > max) throw new Error(`over the cap of ${max} credits`);
if (!key) throw new Error('no ELEVENLABS_API_KEY secret on this repository');
mkdirSync(out, { recursive: true });
const made = [];
for (const s of list) {
  for (let take = 1; take <= (s.takes ?? 2); take++) {
    const r = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', {
      method: 'POST', headers: { 'xi-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: s.text, duration_seconds: s.seconds, prompt_influence: s.influence ?? 0.45, model_id: 'eleven_text_to_sound_v3', ...(s.loop ? { loop: true } : {}) }),
    });
    if (!r.ok) throw new Error(`${s.name}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    const file = `${s.name.replace(':', '_')}-${take}.mp3`;
    writeFileSync(join(out, file), Buffer.from(await r.arrayBuffer()));
    made.push({ file, ...s, cost: r.headers.get('character-cost') });
  }
}
writeFileSync(join(out, 'made.json'), JSON.stringify(made, null, 1));
console.log(`${made.length} takes made`);
