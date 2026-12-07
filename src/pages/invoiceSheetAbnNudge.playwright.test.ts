import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildInvoiceSheetAbnKickerFixture,
  launchAbnNudgeEngine,
  walkInvoiceAbnNudge,
  type AbnNudgeBrowser,
} from './invoiceSheetAbnNudgeHarness';

let chromiumBrowser: AbnNudgeBrowser | null = null;
let fixtureUrl = '';

beforeAll(async () => {
  fixtureUrl = buildInvoiceSheetAbnKickerFixture();
  chromiumBrowser = await launchAbnNudgeEngine('chromium');
}, 60000);

afterAll(async () => {
  await chromiumBrowser?.close();
});

describe('invoice sheet ABN nudge text-past-viewport', () => {
  it('Chromium 320/375/390: real InvoiceSheetAbnKicker, no text node past innerWidth', async () => {
    expect(chromiumBrowser).toBeTruthy();
    await walkInvoiceAbnNudge(chromiumBrowser!, fixtureUrl, 'chromium');
  }, 60000);
});
