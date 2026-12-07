import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildInvoiceSheetAbnKickerFixture,
  launchAbnNudgeEngine,
  walkInvoiceAbnNudge,
  type AbnNudgeBrowser,
} from './invoiceSheetAbnNudgeHarness';

let webkitBrowser: AbnNudgeBrowser | null = null;
let fixtureUrl = '';

beforeAll(async () => {
  fixtureUrl = buildInvoiceSheetAbnKickerFixture();
  webkitBrowser = await launchAbnNudgeEngine('webkit');
}, 60000);

afterAll(async () => {
  await webkitBrowser?.close();
});

describe('invoice sheet ABN nudge text-past-viewport (WebKit)', () => {
  it('WebKit 320/375/390: real InvoiceSheetAbnKicker, no text node past innerWidth', async () => {
    expect(webkitBrowser).toBeTruthy();
    await walkInvoiceAbnNudge(webkitBrowser!, fixtureUrl, 'webkit');
  }, 60000);
});
