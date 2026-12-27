import { test, expect, type Page } from '@playwright/test'

// Second design release, S7: each required warning on the home page, tied to the place a reader
// sees it. The honesty check (scripts/honesty-lint.mjs) passes if a required sentence is anywhere
// on the page, so it cannot see one go from the place where it matters while a copy stays
// elsewhere. The five rows of "What Origin is not" are compared word for word in ir2-home.spec.ts.
// Every row runs with and without JavaScript, except the two whose words only a script can show.

// The honesty check's patterns, copied. Each comment names the line there (2026-12-22). Two are
// longer than there, SIGNER_IN_FULL and NO_RECORD, so that a sentence cannot lose its second half.
const NOT_PROD = /not (production|compliance)/i // lines 52 and 340
const NO_CONTACT = /does not contact or execute/i // line 338
const UNTRUSTED = /untrusted by default/i // line 339
const SIGNER = /not signer identity/i // line 341
const SIGNER_IN_FULL = /not signer identity, execution, issuer trust, safety or approval\./i // line 341 holds its first words
const SCRIPTED = /\bscripted\b/i // line 420
const ADDRESS = /bohueilin@originphysicalai\.com/ // line 592
const OFFER_TERMS = /45-minute\s+review session · no charge · reply within 2 working days\.\s+Not a guarantee of approval\./ // line 594
const NO_RECORD = /No record of your agent's decisions can be produced today; any record attached is a browser reference check of a selected example policy and rates UNTRUSTED\./ // line 595 holds its first half
const REPLY_TIME = /Or email\s+bohueilin@originphysicalai\.com\s*(?:Copy address\s*)?\.\s+We reply within 2 working days\./ // line 596
const CONFIDENTIAL = /Send\s+nothing\s+confidential:\s+no\s+data\s+agreement\s+is\s+in\s+place\s+yet\./ // line 736
const BOUNDARY = /No\s+design\s+partner,\s+no\s+pilot,\s+no\s+paying\s+user\s+—\s+today\.\s+Everything\s+here\s+is\s+synthetic\s+or\s+scripted/ // line 746

const WARNINGS = [
  { rule: 'maturity', pattern: NOT_PROD, where: '.hero__status' },
  { rule: 'maturity', pattern: NOT_PROD, where: '#offer .cin-review-card .cin-small' },
  { rule: 'maturity', pattern: NOT_PROD, where: '#trust .notlist > li:nth-child(2) h4' },
  { rule: 'no contact, no execution', pattern: NO_CONTACT, where: '.hero__status' },
  { rule: 'untrusted by default', pattern: UNTRUSTED, where: '.hero__status' },
  { rule: 'signer identity', pattern: SIGNER, where: '.vband__tray > span:nth-child(2)', state: 'second caption of the recording', needsJavaScript: true },
  { rule: 'signer identity', pattern: SIGNER_IN_FULL, where: '.vband__detail', state: 'provenance disclosure open' },
  { rule: 'signer identity', pattern: SIGNER_IN_FULL, where: '#evidence .cin-footnote p' },
  { rule: 'scripted', pattern: SCRIPTED, where: '#demo-boundary' },
  { rule: 'scripted', pattern: SCRIPTED, where: '.demo-beats a[href="/app"]' },
  { rule: 'scripted', pattern: SCRIPTED, where: '.cin-ladder__rung[data-rung="TR-A002"] .cin-status' },
  { rule: 'scripted', pattern: SCRIPTED, where: '.cin-ladder__rung[data-rung="TR-A002"] p' },
  { rule: 'scripted', pattern: SCRIPTED, where: '#trust .notlist > li:nth-child(1) p' },
  { rule: 'address', pattern: ADDRESS, where: '#offer .cta-row + .cin-small' },
  { rule: 'address', pattern: ADDRESS, where: '#contact .cin-small' },
  { rule: 'offer terms', pattern: OFFER_TERMS, where: '#offer .section__lede' },
  { rule: 'no record of your agent', pattern: NO_RECORD, where: '#offer .section__lede' },
  { rule: 'reply time', pattern: REPLY_TIME, where: '#contact .cin-small' },
  { rule: 'confidentiality', pattern: CONFIDENTIAL, where: '#offer .section__lede' },
  { rule: 'confidentiality', pattern: CONFIDENTIAL, where: '#lead-sub', state: 'lead dialog open', needsJavaScript: true },
  { rule: 'customer boundary', pattern: BOUNDARY, where: '#demo-boundary' },
]

const STATES: Record<string, (page: Page) => Promise<void>> = {
  // The second caption shows from 9.6 to 13.1 s, once the recording and its track have loaded. Its
  // words then come from the .vtt file, not from index.html. The step ends when both have loaded and
  // the player has reached the place, so the check that follows does not spend its time on loading.
  'second caption of the recording': (page) => page.locator('.vband__v').evaluate(async (video: HTMLVideoElement) => {
    const track = video.querySelector('track')!
    const once = (target: EventTarget, type: string) => new Promise((done) => target.addEventListener(type, done, { once: true }))
    const cues = track.readyState === HTMLTrackElement.LOADED ? null : once(track, 'load')
    video.preload = 'auto'
    if (video.readyState === HTMLMediaElement.HAVE_NOTHING) await once(video, 'loadedmetadata')
    const there = once(video, 'seeked')
    video.currentTime = 11
    await Promise.all([cues, there])
  }),
  'provenance disclosure open': (page) => page.locator('.vband__prov-details summary').click(),
  'lead dialog open': (page) => page.locator('#offer [data-open-lead]').click(),
}

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

for (const [width, height] of [[1280, 800], [1024, 768], [768, 1024], [375, 812]] as const) for (const js of [true, false]) {
  test.describe(`S7 at ${width} x ${height}${js ? '' : ' without JavaScript'}`, () => {
    test.use({ viewport: { width, height }, javaScriptEnabled: js })

    for (const { rule, pattern, where, state } of WARNINGS.filter((row) => js || !row.needsJavaScript)) {
      test(`${rule}, in ${where}${state ? `, ${state}` : ''}`, async ({ page }) => {
        await page.goto('/')
        if (state) await STATES[state](page)
        const place = page.locator(where)

        // Seen: innerText leaves out words the page hides.
        await expect(place).toBeVisible()
        await expect(place).toHaveText(pattern, { useInnerText: true })

        // Taken away from this place only, in the loaded page: the check above must fail, and
        // where the rule has other places the page as a whole must still match.
        await place.evaluate((el, warning) => { el.textContent = el.textContent!.replace(warning, '') }, pattern)
        await expect(place).not.toHaveText(pattern, { useInnerText: true })
        if (WARNINGS.some((other) => other.rule === rule && other.where !== where)) await expect(page.locator('body')).toHaveText(pattern)
      })
    }
  })
}
