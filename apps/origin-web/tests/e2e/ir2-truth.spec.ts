import { expect, test } from '@playwright/test'

// Three outside reviews of 2026-12-26: what the pages said beyond what runs, and a table that hid columns.

test('/soc: the head calls it a lab demonstration and claims no live gate', async ({ page }) => {
  await page.goto('/soc')
  const title = 'Synthetic incident workflow — lab demonstration | Origin'
  const text = 'A synthetic incident workflow. Lab demonstration, not a production protection claim.'
  await expect(page).toHaveTitle(title)
  for (const name of ['meta[property="og:title"]', 'meta[name="twitter:title"]']) {
    await expect(page.locator(name)).toHaveAttribute('content', title)
  }
  for (const name of ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]']) {
    await expect(page.locator(name)).toHaveAttribute('content', text)
  }
})

test('/reference-check: the lift is a difference of two rates, in percentage points', async ({ page }) => {
  await page.goto('/reference-check')
  await page.getByRole('button', { name: /^Run (the )?reference check/ }).last().click()
  await expect(page.locator('.rc-verdict__meta')).toContainText('unbounded baseline 33% · lift +67 percentage points ·')
})

test('/trust: on a phone a table with more columns past the edge is shaded there', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/trust')
  const wrap = page.locator('#how-we-measure .editorial-table-wrap')
  const read = () => wrap.evaluate((el) => {
    const s = getComputedStyle(el)
    return { more: el.scrollWidth - el.clientWidth, layers: (s.backgroundImage.match(/linear-gradient/g) ?? []).length, attachment: s.backgroundAttachment }
  })
  expect((await read()).more).toBeGreaterThan(40)
  expect(await read()).toMatchObject({ layers: 4, attachment: 'local, local, scroll, scroll' })
  await page.setViewportSize({ width: 1280, height: 800 })
  expect(await read()).toMatchObject({ more: 0, layers: 0 })
})
