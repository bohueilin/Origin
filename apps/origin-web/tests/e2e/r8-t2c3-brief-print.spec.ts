import { test, expect } from '@playwright/test'

// Release 8, T2C3: the /brief print button is bound from the bundled script, not an inline handler.
test('/brief: "Print / Save PDF" has no inline handler and opens the print dialog once per press', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: number[] = []
    Object.defineProperty(window, '__prints', { value: calls })
    window.print = () => { calls.push(1) }
  })
  await page.goto('/brief')
  const button = page.getByRole('button', { name: 'Print / Save PDF' })
  await expect(button).not.toHaveAttribute('onclick')
  await button.click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __prints: number[] }).__prints.length)).toBe(1)
})
