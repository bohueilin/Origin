// Text caption tracks for the dated recordings, derived from each manifest's caption cues.
// Since Release 7 (R05) the cues are not drawn into the picture: this track is the only place
// they appear, and the site's caption tray shows the active cue under the player.
// Write: node scripts/recording-tracks.mjs   (verify-recordings.mjs checks the result)
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

export const SHOTS = ['shot01', 'shot02', 'shot04']
const root = new URL('../', import.meta.url)

const stamp = (s) => {
  const ms = Math.round(s * 1000)
  const pad = (n, w = 2) => String(n).padStart(w, '0')
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`
}

// captions[0] is the corner pill shown for the whole take; it becomes a NOTE with the
// take's provenance, which the figcaption also states. The remaining captions become cues
// in order. Release 8 (M24.6): no cue outlives the encode. The manifest's cue times are the
// recorder's beats, and its 'end' beat falls after the encode's last frame (0.46 to 0.52 s in
// the 2026-11-16 takes), so each cue ends at the latest at the encoded duration, in whole
// milliseconds rounded down. The manifest itself is unchanged.
export function vttFor(run, seconds) {
  const [tag, ...cues] = run.render.captions
  const last = Math.floor(seconds * 1000) / 1000
  return [
    'WEBVTT',
    '',
    `NOTE ${tag.text} · recorded ${run.date} on ${run.host} (${run.commit}) · cursor dot and corner label overlaid; captions shown under the picture`,
    ...cues.flatMap((c, i) => ['', String(i + 1), `${stamp(c.from_s)} --> ${stamp(Math.min(c.to_s, last))}`, c.text]),
    '',
  ].join('\n')
}

// Movie duration from the MP4 'mvhd' box (version 0: 32-bit fields, version 1: 64-bit).
export function mp4Seconds(buf) {
  const at = buf.indexOf('mvhd')
  if (at < 0) throw new Error('mp4 without mvhd')
  const v1 = buf[at + 4] === 1
  const scale = buf.readUInt32BE(at + (v1 ? 24 : 16))
  const duration = v1 ? Number(buf.readBigUInt64BE(at + 28)) : buf.readUInt32BE(at + 20)
  return duration / scale
}
export const encodedSeconds = (run) => mp4Seconds(fs.readFileSync(new URL(`public/video/${run.render.output}`, root)))

export const loadRun = (shot) => JSON.parse(fs.readFileSync(new URL(`scripts/recordings/${shot}.json`, root)))
export const trackName = (run) => run.render.output.replace(/\.mp4$/, '.vtt')

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const shot of SHOTS) {
    const run = loadRun(shot)
    fs.writeFileSync(new URL(`public/video/${trackName(run)}`, root), vttFor(run, encodedSeconds(run)))
    console.log(`${shot}: wrote public/video/${trackName(run)}`)
  }
}
