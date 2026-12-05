import { test as base, expect } from '@playwright/test';

// Fails any test whose page breaks the Content Security Policy (spec §12.2 item 1): the page reports
// each `securitypolicyviolation` event to the console, and the console is watched for it, as well
// as for the browsers' own CSP messages.
export const test = base.extend({
  page: async ({ page }, use) => {
    const violations: string[] = [];
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', e => {
        console.error(`Content Security Policy violation: ${e.violatedDirective} blocked ${e.blockedURI || 'inline code'}`);
      });
    });
    page.on('console', message => {
      if (message.text().includes('Content Security Policy')) violations.push(message.text());
    });
    await use(page);
    expect(violations, 'CSP violations').toEqual([]);
  },
});

export { expect };
