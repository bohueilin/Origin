import { test, expect } from '@playwright/test'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

// Release 8, T2A repair: a paint made while the page is still arriving must not move anything.
// Under load Chromium paints a half-parsed page. The header's links and its mobile button sit
// at the right edge, so each link parsed after a paint pushed the earlier ones left (0.0066 of
// layout shift on /brief at 1280, DejaVu Sans pass); /brief's two top buttons did the same.
// Here a local proxy holds the page's HTML for 400 ms just before each of those later parts,
// so that paint happens on every run, and the page must report no layout shift.

const CUTS: Record<string, string[]> = {
  '/reference-check': ['<a href="/#demo"', '<a href="/trust"', '<button type="button" class="site-header__burger"'],
  '/brief': ['<a href="/#demo"', '<a href="/trust"', '<button type="button" class="site-header__burger"', 'href="/#offer">Book'],
}

for (const width of [1280, 375]) test(`release 8 T2A: /brief and /reference-check do not move when painted mid-arrival, at ${width}`, async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'viewports are set explicitly')
  let html = ''
  let cut = 0
  // Serves the held page at its own path and passes every other request to the suite's server.
  const proxy = http.createServer(async (req, res) => {
    if (req.url === '/held') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.write(html.slice(0, cut))
      setTimeout(() => res.end(html.slice(cut)), 400)
      return
    }
    const upstream = await fetch(`${baseURL}${req.url}`)
    res.writeHead(upstream.status, { 'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream' })
    res.end(Buffer.from(await upstream.arrayBuffer()))
  })
  await new Promise<void>((done) => proxy.listen(0, '127.0.0.1', done))
  const held = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/held`
  try {
    await page.setViewportSize({ width, height: 800 })
    await page.addInitScript(() => {
      const w = window as unknown as { __shifts: string[] }
      w.__shifts = []
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number, hadRecentInput: boolean, sources: { node?: Node }[] })[]) {
          if (!e.hadRecentInput) w.__shifts.push(`${e.value.toFixed(4)} ${e.sources.map((s) => (s.node as Element | undefined)?.className ?? '?').join(', ')}`)
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    for (const [route, marks] of Object.entries(CUTS)) {
      html = await (await fetch(`${baseURL}${route}`)).text()
      for (const mark of marks) {
        cut = html.indexOf(mark)
        expect(cut, `${route}: ${mark}`).toBeGreaterThan(0)
        await page.goto(held, { waitUntil: 'load' })
        // Two frames after the last byte, so any shift it caused has been reported.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
        expect(await page.evaluate(() => (window as unknown as { __shifts: string[] }).__shifts), `${route}, held before ${mark}`).toEqual([])
      }
    }
  } finally {
    proxy.close()
  }
})
