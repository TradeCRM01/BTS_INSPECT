/**
 * @vitest-environment jsdom
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../components/ui/Toast';
import { QuoteEditorModal } from './QuotesPage';
import type { QuoteStatus, QuoteWithDetails } from '../types/fsm';

type QuoteEditorRow = QuoteWithDetails & {
  invoice_id: string | null;
  job_status: string | null;
  client_email?: string | null;
};

const { chain } = vi.hoisted(() => {
  function rowsFor(table: string) {
    if (table === 'profiles') return [{ id: 'emp-1', name: 'Sam' }];
    if (table === 'clients') return [{ id: 'cl-1', name: 'Northside', email: 'a@example.com', phone: '0400000000', address: '1 Test St' }];
    if (table === 'jobs') return [];
    if (table === 'stock_items' || table === 'price_book_items' || table === 'quotes' || table === 'invoices') return [];
    return [];
  }
  function chain(table: string) {
    const result = Promise.resolve({ data: rowsFor(table), error: null });
    const q = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      in: () => q,
      is: () => q,
      insert: () => ({
        ...q,
        select: () => ({
          ...q,
          single: () => Promise.resolve({ data: { id: 'new-1' }, error: null }),
        }),
      }),
      update: () => q,
      maybeSingle: () => result,
      single: () => Promise.resolve({ data: rowsFor(table)[0] ?? { id: 'row-1' }, error: null }),
      then: result.then.bind(result),
    };
    return q;
  }
  return { chain };
});

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => chain(table),
    storage: { from: () => ({ upload: () => Promise.resolve({ error: null }) }) },
    functions: { invoke: () => Promise.resolve({ data: null, error: null }) },
    rpc: () => Promise.resolve({ data: [], error: null }),
  },
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: { id: 'emp-1', company_id: 'co-1' },
    company: { name: 'Grafter', default_tax_rate: 10 },
  }),
}));

vi.mock('../lib/devFieldAuditAuth', () => ({
  isDevFieldAuditAuth: () => false,
  pageQueryBlocked: () => false,
}));

vi.mock('../lib/convertQuoteToJob', () => ({
  convertQuoteToJob: vi.fn(async () => ({ id: 'job-new' })),
}));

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

function providers(node: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter>{node}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

function quoteRow(
  overrides: Partial<QuoteEditorRow> = {},
): QuoteEditorRow {
  const row: QuoteEditorRow = {
    id: 'q-accepted',
    company_id: 'co-1',
    quote_number: 12,
    client_id: 'cl-1',
    job_id: null,
    status: 'accepted' satisfies QuoteStatus,
    description: 'Site works',
    scope_of_works: 'Labour on site.',
    line_items: [{ description: 'Labour', quantity: 1, unit_price: 100 }],
    subtotal: 100,
    tax_rate: 10,
    tax_amount: 10,
    total: 110,
    validity_date: null,
    notes: null,
    inclusions: [],
    exclusions: [],
    scheduled_date: null,
    assigned_team: [],
    created_by: 'emp-1',
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    client_name: 'Northside',
    client_email: 'a@example.com',
    job_title: null,
    job_address: null,
    invoice_id: null,
    job_status: null,
    ...overrides,
  };
  return row;
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 0));
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
  });
}

async function renderQuote(quote: ReturnType<typeof quoteRow>) {
  await act(async () => {
    root.render(providers(
      <QuoteEditorModal
        quote={quote}
        defaultTaxRate={10}
        onClose={() => {}}
        onSaved={() => {}}
        onRequestSend={() => {}}
      />,
    ));
  });
  await flush();
}

describe('quote sheet header Book job', () => {
  it('shows Book job on an accepted quote and opens the convert panel', async () => {
    await renderQuote(quoteRow());
    const book = Array.from(document.querySelectorAll('button')).find(btn => (btn.textContent ?? '').trim() === 'Book job');
    expect(book).toBeTruthy();
    expect(document.querySelector('.hub-quote-convert')).toBeTruthy();
    await act(async () => {
      book?.click();
    });
    await flush();
    const convert = document.querySelector('.hub-quote-convert');
    expect(convert).toBeTruthy();
    expect(document.getElementById('quote-convert-date')).toBeTruthy();
    expect(document.querySelector('.hub-quote-convert-miss')).toBeTruthy();
  });

  it('shows View job with the job href when the accepted quote already has a job', async () => {
    await renderQuote(quoteRow({
      id: 'q-booked',
      job_id: 'job-73',
      job_status: 'scheduled',
    }));
    expect(Array.from(document.querySelectorAll('button')).some(btn => (btn.textContent ?? '').trim() === 'Book job')).toBe(false);
    const view = Array.from(document.querySelectorAll('a')).find(a => (a.textContent ?? '').trim() === 'View job');
    expect(view).toBeTruthy();
    expect(view?.getAttribute('href')).toBe('/jobs/job-73');
  });

  it('shows neither Book job nor View job on a sent quote, and names the more menu', async () => {
    await renderQuote(quoteRow({
      id: 'q-sent',
      status: 'sent',
    }));
    expect(Array.from(document.querySelectorAll('button')).some(btn => (btn.textContent ?? '').trim() === 'Book job')).toBe(false);
    expect(Array.from(document.querySelectorAll('a')).some(a => (a.textContent ?? '').trim() === 'View job')).toBe(false);
    const more = document.querySelector('summary[aria-label="More"]');
    expect(more).toBeTruthy();
  });
});
