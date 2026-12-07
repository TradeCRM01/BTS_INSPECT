/**
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InvoiceSheetAbnKicker } from '../components/invoicing/InvoiceSheetAbnKicker';
import { INVOICE_ABN_NUDGE_COPY, INVOICE_ABN_SETTINGS_HREF } from '../lib/invoiceLabel';
import { commercialKindLabel } from '../reports/commercial/CommercialDocumentPdf';

function src(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), 'utf8');
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function renderKicker(abn: string | null) {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <div className="hub-invoice-banner">
          <InvoiceSheetAbnKicker abn={abn} />
        </div>
      </MemoryRouter>,
    );
  });
}

describe('invoice sheet ABN label', () => {
  it('shows Tax invoice and no nudge when ABN is 11 digits', async () => {
    await renderKicker('12 345 678 901');
    expect(container.querySelector('.hub-invoice-kicker')?.textContent).toBe('Tax invoice');
    expect(container.querySelector('.hub-invoice-abn-nudge')).toBeNull();
    expect(container.textContent).not.toContain(INVOICE_ABN_NUDGE_COPY);
  });

  it('shows Invoice and an Add ABN link when ABN is missing', async () => {
    await renderKicker(null);
    expect(container.querySelector('.hub-invoice-kicker')?.textContent).toBe('Invoice');
    const link = container.querySelector('.hub-invoice-abn-nudge-link') as HTMLAnchorElement | null;
    expect(link?.textContent).toBe('Add ABN');
    expect(link?.getAttribute('href')).toBe('/settings/company#company-abn');
    expect(link?.getAttribute('href')).toBe(INVOICE_ABN_SETTINGS_HREF);
    expect(container.textContent).toContain(INVOICE_ABN_NUDGE_COPY);
  });

  it('PDF title follows the same ABN rule', () => {
    expect(commercialKindLabel('invoice', '12 345 678 901')).toBe('TAX INVOICE');
    expect(commercialKindLabel('invoice', null)).toBe('INVOICE');
    expect(commercialKindLabel('quote', null)).toBe('QUOTATION');
  });

  it('wires the helper into the sheet, PDF, and client portal', () => {
    const invoices = src('src/pages/InvoicesPage.tsx');
    expect(invoices).toContain('InvoiceSheetAbnKicker');
    expect(invoices).not.toContain('>Tax invoice<');

    const pdf = src('src/reports/commercial/CommercialDocumentPdf.tsx');
    expect(pdf).toContain('invoiceDocumentLabel');
    expect(pdf).toContain('commercialKindLabel(data.kind, company.abn)');
    expect(pdf).not.toContain("return 'TAX INVOICE'");

    const portal = src('src/pages/ClientPortalPublicPage.tsx');
    expect(portal).toContain('invoiceDocumentLabel(data.company?.abn, \'sheet\')');
  });
});
