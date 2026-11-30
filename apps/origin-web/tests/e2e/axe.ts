import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'

// Every spec's axe scan starts here. Same rules in every engine; only WebKit differs in how
// axe runs. By default axe finishes its run in a second, blank page and then closes it; in
// WebKit under Playwright that close does not return until some other command reaches the
// browser, and axe sends none, so the scan never ends (measured: the blank page's close still
// pending after 15 s, and returning as soon as the first page was asked anything). Legacy
// mode runs axe in the page itself, with no second page. Its one loss, scanning frames from
// another origin, does not apply: every page here is served from one origin.
export const axe = (page: Page) => {
  const builder = new AxeBuilder({ page })
  return page.context().browser()?.browserType().name() === 'webkit' ? builder.setLegacyMode() : builder
}
