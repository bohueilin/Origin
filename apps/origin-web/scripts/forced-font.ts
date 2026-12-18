// The fallback-font check, `npm run test:e2e:fonts`: what its four other files share.
//
// The site names no web font ('Avenir Next', Avenir, system-ui), so a machine without Avenir
// draws it in whatever its system gives: wider letters, other line breaks. The check serves
// the site with ONE rule added to every page and runs the layout-sensitive specs against it,
// once in Verdana (wide, on every Mac) and once in DejaVu Sans (what a Linux runner falls back
// to). The rule, as recorded in docs/design/2026-11-12-site-pass-decisions.md:
//
//     *:not(.ev__badge) { font-family: <font>, sans-serif !important; }
//
// Files: this module; vite.fonts.config.ts (the server that adds the rule);
// playwright.fonts.config.ts (the spec list); tests/e2e/forced-font.setup.ts (asserts the font
// is the one rendered); scripts/e2e-fonts.mjs (runs both fonts and reports).
//
// Erasable TypeScript only: Node imports this file as it is (scripts/e2e-fonts.mjs), as do
// Vite and Playwright.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = resolve(APP_ROOT, '../..')

export interface ForcedFont {
  key: 'verdana' | 'dejavu'
  /** The name a person reads. */
  label: string
  /** The family as the rule writes it. */
  cssFamily: string
  /** Matches the family name Chromium reports for a glyph drawn in this font. */
  rendered: RegExp
  /** The check's own server. Not 5290 or 5291 (the suite) and not 5173 (npm run dev). */
  port: number
}

/** The two passes, in the order they run. */
export const FORCED_FONTS: readonly ForcedFont[] = [
  { key: 'verdana', label: 'Verdana', cssFamily: 'Verdana', rendered: /^Verdana\b/, port: 5292 },
  { key: 'dejavu', label: 'DejaVu Sans', cssFamily: '"DejaVu Sans"', rendered: /^DejaVu Sans(?! Mono| Condensed)\b/, port: 5293 },
]

/** The pass this process belongs to, from ORIGIN_FORCED_FONT. The run script sets it. */
export function forcedFontFromEnv(): ForcedFont {
  const key = process.env.ORIGIN_FORCED_FONT
  const font = FORCED_FONTS.find((f) => f.key === key)
  if (!font) {
    throw new Error(`ORIGIN_FORCED_FONT is ${key ? `"${key}"` : 'not set'}. The fallback-font check runs as "npm run test:e2e:fonts"; to run one font by hand set ORIGIN_FORCED_FONT to ${FORCED_FONTS.map((f) => f.key).join(' or ')}.`)
  }
  return font
}

/** The one rule the check adds. `.ev__badge` is left out because pass2-p2-proof.spec.ts reads
 *  that badge's declared mono stack; see "The one element left out" in the decision record. */
export const forcedFontRule = (font: ForcedFont) => `*:not(.ev__badge) { font-family: ${font.cssFamily}, sans-serif !important; }`

/** Tests the check leaves out by title, and in which fonts. The run script prints this list on
 *  every run, so a clean result never reads as covering them. The measurements are in the
 *  decision record, Release 8 M3, "Resumed pass: the font check, committed". */
export const LEFT_OUT: readonly { title: RegExp; fonts: readonly ForcedFont['key'][]; why: string }[] = [
  { title: /@declared-font/, fonts: ['verdana', 'dejavu'], why: 'tests tagged @declared-font read a declared family, which the rule replaces by construction' },
  { title: /a TR-A002 card under the \/proof hero buttons balances the ladder/, fonts: ['verdana'], why: 'the /proof hero balance test: its 48 px tolerance fits the site font\'s line breaks and Verdana breaks the caption onto a third line (owner item 15)' },
  { title: /on phones the locked walkthrough height and the slack under every stage stay within the measured pins/, fonts: ['verdana', 'dejavu'], why: 'pass2-followup-home\'s phone walkthrough pins: measured in Avenir Next, and its own skip cannot see the rule' },
  { title: /\/trust prints in black on white/, fonts: ['verdana', 'dejavu'], why: 'editorial\'s /trust print test, the known baseline issue: it fails whenever a local gate run has rewritten public/trust/gates-summary.json' },
]

/** The id of the <style> that carries the rule: once in every page the check's server serves. */
export const RULE_STYLE_ID = 'origin-forced-font'

/** The share of a page's drawn glyphs that must be in the forced font. The rest is symbols the
 *  font lacks (arrows, ticks), the badge left out above, list counters drawn by a pseudo-element
 *  with its own family, and the browser's own text in native controls. */
export const MIN_GLYPH_SHARE = 0.97

/** Where each pass keeps its traces and its JSON report: under node_modules, which git ignores
 *  and no dev server watches, and apart from the suite's test-results/. */
export const fontCheckDir = (font: ForcedFont) => join(APP_ROOT, 'node_modules', '.cache', 'origin-e2e-fonts', font.key)

// ── DejaVu Sans ─────────────────────────────────────────────────────────────────────────────
// No font file is committed. The four faces are found on the machine at run time and given to
// the page as bytes.

export const DEJAVU_FACES = [
  { file: 'DejaVuSans.ttf', weight: '400', style: 'normal' },
  { file: 'DejaVuSans-Bold.ttf', weight: '700', style: 'normal' },
  { file: 'DejaVuSans-Oblique.ttf', weight: '400', style: 'italic' },
  { file: 'DejaVuSans-BoldOblique.ttf', weight: '700', style: 'italic' },
] as const

/** The path the check's server gives the four files at, for pages read with JavaScript off. */
export const DEJAVU_URL = '/__origin-forced-font/'

const hasAllFaces = (dir: string) => DEJAVU_FACES.every((face) => existsSync(join(dir, face.file)))
const subdirs = (dir: string) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(dir, d.name)) : [])

/** The folder that holds the four DejaVu Sans faces. Looked for in this order:
 *    1. ORIGIN_DEJAVU_DIR, if set. A folder named there that lacks a face is an error: the
 *       search does not go on to another copy the caller did not ask for.
 *    2. the usual font folders of macOS and Linux;
 *    3. a matplotlib copy in a Python environment of this repository
 *       (services/<name>/.venv, made by `uv sync` in that service).
 *  Throws, naming every folder it looked in, if none has all four. */
export function findDejaVuSans(): { dir: string; from: string } {
  const named = process.env.ORIGIN_DEJAVU_DIR
  if (named) {
    const dir = resolve(named)
    if (hasAllFaces(dir)) return { dir, from: 'ORIGIN_DEJAVU_DIR' }
    throw new Error(`ORIGIN_DEJAVU_DIR is "${named}", and that folder does not hold all four DejaVu Sans faces (${DEJAVU_FACES.map((f) => f.file).join(', ')}).`)
  }
  const home = homedir()
  const system = [
    join(home, 'Library/Fonts'), '/Library/Fonts', '/System/Library/Fonts/Supplemental',
    '/usr/share/fonts/truetype/dejavu', '/usr/share/fonts/dejavu', '/usr/share/fonts/dejavu-sans-fonts', '/usr/share/fonts/TTF',
    '/usr/local/share/fonts', join(home, '.fonts'), join(home, '.local/share/fonts'),
  ]
  const matplotlib = subdirs(join(REPO_ROOT, 'services')).flatMap((service) =>
    subdirs(join(service, '.venv', 'lib')).map((python) => join(python, 'site-packages/matplotlib/mpl-data/fonts/ttf')))
  for (const dir of system) if (hasAllFaces(dir)) return { dir, from: 'a system font folder' }
  for (const dir of matplotlib) if (hasAllFaces(dir)) return { dir, from: 'a matplotlib copy in this repository' }
  throw new Error([
    'DejaVu Sans was not found, so the DejaVu Sans pass cannot run.',
    `It needs four files in one folder: ${DEJAVU_FACES.map((f) => f.file).join(', ')}.`,
    'Looked in:',
    ...[...system, ...matplotlib, ...(matplotlib.length ? [] : [`${join(REPO_ROOT, 'services')}/*/.venv/lib/python*/site-packages/matplotlib/mpl-data/fonts/ttf (no such folder)`])].map((dir) => `  ${dir}`),
    'Install the font (Debian and Ubuntu: fonts-dejavu-core), or set ORIGIN_DEJAVU_DIR to a folder that holds the four files.',
  ].join('\n'))
}

/** A tag for the top of <head>, in the shape Vite's transformIndexHtml takes. */
interface HeadTag { tag: string; attrs?: Record<string, string>; children?: string | HeadTag[]; injectTo?: 'head-prepend' }

/** What the check's server puts first in every page's <head>.
 *
 *  Verdana is a system font, so its pass adds the rule alone.
 *
 *  DejaVu Sans is registered from its bytes by a classic inline script, which blocks the parser,
 *  so the faces are loaded before the first layout as an installed font is (a @font-face rule
 *  arrives after the first paint and reflows the page). With JavaScript off, the @font-face
 *  rule inside <noscript> serves the faces from DEJAVU_URL. */
export function forcedFontHeadTags(font: ForcedFont): HeadTag[] {
  const rule: HeadTag = { tag: 'style', attrs: { id: RULE_STYLE_ID, 'data-forced-font': font.key }, children: forcedFontRule(font), injectTo: 'head-prepend' }
  if (font.key !== 'dejavu') return [rule]
  const { dir } = findDejaVuSans()
  const faces = DEJAVU_FACES.map((face) => ({ weight: face.weight, style: face.style, base64: readFileSync(join(dir, face.file)).toString('base64') }))
  const register = `(function () {
  var faces = ${JSON.stringify(faces)};
  window.__originForcedFont = faces.map(function (face) {
    var bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(face.base64) : Uint8Array.from(atob(face.base64), function (c) { return c.charCodeAt(0) });
    var loaded = new FontFace('DejaVu Sans', bytes.buffer, { weight: face.weight, style: face.style });
    document.fonts.add(loaded);
    return loaded.status;
  });
})();`
  const fontFace = DEJAVU_FACES.map((face) => `@font-face { font-family: "DejaVu Sans"; font-weight: ${face.weight}; font-style: ${face.style}; src: url("${DEJAVU_URL}${face.file}") format("truetype"); }`).join('\n')
  return [
    { tag: 'script', children: register, injectTo: 'head-prepend' },
    { tag: 'noscript', children: [{ tag: 'style', children: fontFace }], injectTo: 'head-prepend' },
    rule,
  ]
}
