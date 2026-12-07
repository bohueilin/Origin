/**
 * Caption tray for the recorded demos: the active text-track cue shows in a tray under the
 * player, so the words never sit on the recorded interface. Since Release 7 (R05) the
 * recordings carry no caption in the picture, so this tray is the only place a cue shows.
 *
 * The track stays in the DOM for assistive technology, in mode 'hidden', so the browser's own
 * cue overlay never draws over the picture as well. Every cue is laid in the same grid cell
 * and only the active one is visible, so the tray is as tall as its longest cue and a cue
 * change never moves the page. Since Release 8 (M3 repair) each page writes its cues into the
 * tray, so that height holds from the first layout, before the track loads. Release 8: before the first
 * cue starts (the player at rest at 0:00), the tray shows that first cue, so it is never an
 * empty strip under a paused player.
 *
 * Release 8 (M24.5): with preload none, Chromium ignores a click on the picture until the
 * recording has loaded, so a click on a paused, unloaded player calls play. The check waits one
 * task, so a browser that already played on that click is not toggled back. If the recording does
 * not load, one status line takes the cues' place in the tray and the provenance disclosure opens.
 */
import './captionTray.css'

document.querySelectorAll<HTMLElement>('[data-caption-tray]').forEach((tray) => {
  const video = tray.closest('figure')?.querySelector('video')
  const track = video?.textTracks[0]
  if (!video || !track) return
  const lines = new Map<TextTrackCue, HTMLElement>()

  // The page carries one span per cue already, so the tray has its height at first layout and
  // a track that loads late moves nothing. The track's words are still the ones shown.
  const given = Array.from(tray.children) as HTMLElement[]
  const fill = () => {
    if (lines.size || !track.cues?.length) return
    Array.from(track.cues).forEach((cue, i) => {
      const line = given[i] ?? tray.appendChild(document.createElement('span'))
      line.textContent = (cue as VTTCue).text
      lines.set(cue, line)
    })
    show()
  }
  const show = () => {
    const active = new Set(Array.from(track.activeCues ?? []))
    const first = track.cues?.[0]
    if (!active.size && first && video.currentTime < first.startTime) active.add(first)
    lines.forEach((line, cue) => line.classList.toggle('is-on', active.has(cue)))
  }
  // Keep the native overlay off: if the player's captions menu turns the track on, the tray
  // already shows it.
  const hide = () => { if (track.mode !== 'hidden') track.mode = 'hidden' }

  hide()
  track.addEventListener('cuechange', () => { fill(); show() })
  video.querySelector('track')?.addEventListener('load', fill)
  video.addEventListener('seeked', show)
  video.textTracks.addEventListener('change', hide)
  fill()

  video.addEventListener('click', () => {
    if (!video.paused || video.readyState) return
    setTimeout(() => { if (video.paused) video.play().catch(() => {}) })
  })
  // An empty live region from the start, so the sentence written into it is announced.
  const status = tray.appendChild(document.createElement('p'))
  status.className = 'vband__status'
  status.setAttribute('role', 'status')
  const failed = () => {
    tray.classList.add('is-failed')
    status.textContent = 'The recording did not load. Its steps and verdicts are written out below.'
    const details = tray.closest('figure')?.querySelector('details')
    if (details) details.open = true
  }
  video.querySelector('source')?.addEventListener('error', failed)
  video.addEventListener('error', failed)
})
