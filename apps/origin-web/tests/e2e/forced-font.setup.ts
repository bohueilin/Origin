import { readdirSync } from 'node:fs'
import { test, expect, type CDPSession, type Page } from '@playwright/test'
import { APP_ROOT, MIN_GLYPH_SHARE, RULE_STYLE_ID, forcedFontFromEnv, forcedFontRule } from '../../scripts/forced-font.ts'

// The first step of the fallback-font check (`npm run test:e2e:fonts`, playwright.fonts.config.ts).
// It is not a spec of the suite: its name does not end in `.spec.ts`, so `npm run test:e2e`
// never runs it.
//
// The check's result means something only if the forced font is the one the browser drew. A
// font that is not installed does not fail a layout test; the browser falls back to another
// sans-serif and every spec measures that instead. So before any spec runs, this step asks the
// browser which font drew each glyph (CDP `CSS.getPlatformFontsForNode`) and requires more than
// 97% of them to be in the forced font, on the nine pages the check is mostly about. Both
// spec projects depend on it: if it fails, no spec runs.

const font = forcedFontFromEnv()
const ROUTES = ['/', '/proof', '/trust', '/reference-check', '/verify', '/foundry', '/proving-ground', '/brief', '/specimen-report']

/** Only this machine answers, as in the specs. */
const localOnly = (target: Page) => target.route('**/*', (route) => {
  const url = new URL(route.request().url())
  return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/')
    ? route.continue() : route.abort('blockedbyclient')
})

interface DomNode { nodeId: number; nodeType: number; nodeValue: string; children?: DomNode[]; pseudoElements?: DomNode[]; shadowRoots?: DomNode[]; contentDocument?: DomNode }

/** One count of the page as it stands: how many glyphs it drew in each font family, read from
 *  the browser's own layout. Asked of each text node and each pseudo-element, never of an
 *  element: an element's answer includes its children's text, which would be counted twice.
 *  Rejects if a node of the snapshot is gone by the time it is asked about. */
async function countGlyphs(cdp: CDPSession) {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
  const ids: number[] = []
  const walk = (node: DomNode) => {
    if (node.nodeType === 3 && node.nodeValue.trim()) ids.push(node.nodeId)
    for (const pseudo of node.pseudoElements ?? []) ids.push(pseudo.nodeId)
    for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) walk(child)
    if (node.contentDocument) walk(node.contentDocument)
  }
  walk(root as DomNode)
  const answers = await Promise.all(ids.map((nodeId) => cdp.send('CSS.getPlatformFontsForNode', { nodeId })))
  const byFamily = new Map<string, number>()
  for (const { fonts } of answers) for (const f of fonts) byFamily.set(f.familyName, (byFamily.get(f.familyName) ?? 0) + f.glyphCount)
  return byFamily
}

/** The count of one whole page. A page's tree can still change after its network goes quiet
 *  (a <video>'s native controls are rebuilt), so a count that met a removed node is taken
 *  again. The decision record, M3, "Resumed pass: the font check, committed", item 2. */
async function glyphsByFamily(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  let byFamily = new Map<string, number>()
  await expect(async () => { byFamily = await countGlyphs(cdp) }, 'a count of the page with no node removed under it').toPass({ timeout: 15_000 })
  await cdp.detach()
  return byFamily
}

/** Requires the forced font's share of the page's glyphs to pass the threshold, and says what
 *  was drawn instead when it does not. */
async function expectForcedFont(page: Page, where: string) {
  const byFamily = await glyphsByFamily(page)
  const total = [...byFamily.values()].reduce((a, b) => a + b, 0)
  const forced = [...byFamily].filter(([family]) => font.rendered.test(family)).reduce((a, [, n]) => a + n, 0)
  const share = total ? forced / total : 0
  const percent = (n: number) => `${(100 * n / total).toFixed(2)}%`
  const others = [...byFamily].filter(([family]) => !font.rendered.test(family)).sort((a, b) => b[1] - a[1]).map(([family, n]) => `${family} ${percent(n)}`).join(', ') || 'none'
  test.info().annotations.push({ type: 'glyph-share', description: `${where} ${(100 * share).toFixed(2)}` })
  console.log(`[forced-font] ${font.label} on ${where}: ${total ? percent(forced) : 'no text'} of ${total} glyphs; other fonts: ${others}`)
  const cause = font.key === 'dejavu'
    ? 'The four DejaVu Sans faces did not reach the page.'
    : `${font.label} is not installed on this machine (it is a system font on macOS), so the ${font.label} pass cannot run here.`
  expect(share, `${where}: ${total ? percent(forced) : 'none'} of ${total} glyphs were drawn in ${font.label}; the check needs more than ${100 * MIN_GLYPH_SHARE}%. Drawn instead: ${others}. ${cause}`).toBeGreaterThan(MIN_GLYPH_SHARE)
}

for (const route of ROUTES) test(`${font.label} is the font the browser draws on ${route}`, async ({ page }) => {
  await localOnly(page)
  await page.goto(route)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  await expectForcedFont(page, route)
  if (font.key === 'dejavu') {
    // Registered by the blocking script at the top of <head>, so there is no late font swap.
    const statuses = await page.evaluate(() => (window as unknown as { __originForcedFont?: string[] }).__originForcedFont)
    expect(statuses, 'the four DejaVu Sans faces, as the head script left them').toEqual(['loaded', 'loaded', 'loaded', 'loaded'])
  }
})

// Some listed tests read a page with JavaScript off. The Verdana rule needs no script; the
// DejaVu Sans faces then come from the @font-face rule inside <noscript>.
test(`${font.label} is the font the browser draws on /foundry with JavaScript off`, async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await localOnly(page)
  await page.goto('/foundry')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
  await expectForcedFont(page, '/foundry, JavaScript off')
  await context.close()
})

// "Every page": each HTML entry of the site (the *.html files beside vite.config.ts) is served
// with the rule in it, once. The clean URLs (/foundry) are these same files.
test('every page the font server serves carries the font rule, once', async ({ request }) => {
  const pages = readdirSync(APP_ROOT).filter((name) => name.endsWith('.html')).sort()
  expect(pages.length).toBeGreaterThanOrEqual(16)
  const missing: string[] = []
  for (const name of pages) {
    const html = await (await request.get(`/${name}`)).text()
    const styles = html.split(`<style id="${RULE_STYLE_ID}"`).length - 1
    const rules = html.split(forcedFontRule(font)).length - 1
    if (styles !== 1 || rules !== 1) missing.push(`${name}: ${styles} style tags, ${rules} rules`)
  }
  expect(missing, `of ${pages.length} pages`).toEqual([])
})
