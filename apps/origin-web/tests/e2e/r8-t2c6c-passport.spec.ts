import { test, expect } from '@playwright/test'

// T2C6c: /passport carries no sponsor strip and no dictation-product line, its example chips
// name kinds of tool, and its headings claim only what the local demo shows. The chips are
// checked against the category words the page may use, so this test names no vendor.
const CATEGORIES = new Set([
  'Calendar', 'Event listings', 'Maps', 'Password manager', 'Sports schedule', 'Streaming TV', 'Food delivery',
  'Order history', 'Flight status', 'Ride booking', 'Contacts', 'Inbox', 'Drafts', 'Context', 'Gift cards', 'Payment broker',
])

test.beforeEach(async ({ page }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    return ['localhost', '127.0.0.1'].includes(url.hostname) && !url.pathname.startsWith('/api/') ? route.continue() : route.abort('blockedbyclient')
  })
})

test('T2C6c: /passport shows no sponsor strip or product line, and its chips are category words', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/passport')
  await expect(page.locator('.pp-readonly')).toContainText('owner sign-in enables the local demo')
  await expect(page.locator('.pp-sponsors, .pp-sponsor, .pp-voice-cursor')).toHaveCount(0)
  const text = await page.locator('body').innerText()
  expect(text).not.toMatch(/powered by|prefer to dictate|safe agent adoption|safe deployment/i)
  await expect(page.getByText('What this local demo shows', { exact: true })).toBeVisible()
  const chips = await page.locator('.pp-example-tool:not(.pp-example-tool-more)').allInnerTexts()
  expect(chips.length).toBeGreaterThan(0)
  expect(chips.filter((chip) => !CATEGORIES.has(chip.trim()))).toEqual([])
})
