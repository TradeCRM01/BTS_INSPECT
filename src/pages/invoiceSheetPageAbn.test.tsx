/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/ui/Toast';
import { INVOICE_ABN_NUDGE_COPY } from '../lib/invoiceLabel';

const harness = vi.hoisted(() => ({
  company: { id: 'co-1', name: 'Harbour Trade Co', default_tax_rate: 10, default_material_markup: 0, abn: null as string | null },
  chain(table: string) {
    const rows =
      table === 'clients' ? [{ id: 'cl-1', name: 'Northside', email: 'a@example.com', phone: '0400000000', address: '1 Test St' }]
        : [];
    const result = Promise.resolve({ data: rows, error: null });
    const q: Record<string, unknown> = {};
    const self = () => q;
    for (const key of ['select', 'eq', 'neq', 'is', 'or', 'order', 'limit', 'in', 'maybeSingle']) {
      q[key] = self;
    }
    q.single = () => Promise.resolve({ data: rows[0] ?? { id: 'row-1' }, error: null });
    q.insert = () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'new-1' }, error: null }) }) });
    q.update = () => q;
    q.then = result.then.bind(result);
    return q;
  },
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => harness.chain(table),
    storage: { from: () => ({ upload: () => Promise.resolve({ error: null }) }) },
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
    rpc: () => Promise.resolve({ data: [], error: null }),
  },
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: { id: 'emp-1', company_id: 'co-1' },
    company: harness.company,
  }),
}));

vi.mock('../lib/devFieldAuditAuth', () => ({
  isDevFieldAuditAuth: () => false,
  pageQueryBlocked: () => false,
}));

import { InvoiceEditorModal } from './InvoicesPage';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  harness.company.abn = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function wrap(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <ToastProvider>{node}</ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

const invoice = {
  id: 'inv-1',
  company_id: 'co-1',
  invoice_number: 42,
  client_id: 'cl-1',
  job_id: null,
  quote_id: null,
  status: 'draft',
  line_items: [{ description: 'Labour', quantity: 1, unit_price: 100 }],
  subtotal: 100,
  tax_rate: 10,
  tax_amount: 10,
  total: 110,
  amount_paid: 0,
  payment_terms: 'Net 30',
  due_date: '2026-12-31',
  notes: null,
  inclusions: [],
  exclusions: [],
  created_by: 'emp-1',
  created_at: '2026-10-01T00:00:00.000Z',
  updated_at: '2026-10-01T00:00:00.000Z',
};

async function renderSheet() {
  await act(async () => {
    root.render(
      wrap(
        <InvoiceEditorModal
          invoice={invoice as never}
          defaultTaxRate={10}
          smtpReady={false}
          onClose={() => {}}
          onSaved={() => {}}
          onRequestSend={() => {}}
        />,
      ),
    );
  });
  for (let i = 0; i < 80; i++) {
    if (document.querySelector('.hub-invoice-banner .hub-invoice-kicker')) return;
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  }
}

describe('InvoicesPage sheet ABN label', () => {
  it('renders Invoice plus Add ABN when the company has no ABN', async () => {
    harness.company.abn = null;
    await renderSheet();
    expect(document.querySelector('.hub-invoice-banner .hub-invoice-kicker')?.textContent).toBe('Invoice');
    const link = document.querySelector('.hub-invoice-abn-nudge-link') as HTMLAnchorElement | null;
    expect(link?.textContent).toBe('Add ABN');
    expect(link?.getAttribute('href')).toBe('/settings/company#company-abn');
    expect(document.body.textContent).toContain(INVOICE_ABN_NUDGE_COPY);
  });

  it('renders Tax invoice and no nudge when the company has an 11-digit ABN', async () => {
    harness.company.abn = '12345678901';
    await renderSheet();
    expect(document.querySelector('.hub-invoice-banner .hub-invoice-kicker')?.textContent).toBe('Tax invoice');
    expect(document.querySelector('.hub-invoice-abn-nudge')).toBeNull();
    expect(document.body.textContent).not.toContain(INVOICE_ABN_NUDGE_COPY);
  });
});
