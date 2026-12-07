/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FunctionsClient } from '@supabase/functions-js';

const h = vi.hoisted(() => ({ impl: null as null | (() => Promise<Response>) }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    functions: new FunctionsClient('https://example.supabase.co/functions/v1', {
      customFetch: async () => h.impl!(),
    }),
  },
}));

import { ClientPortalPublicPage } from './ClientPortalPublicPage';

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

function portalBody(abn: string | null) {
  return {
    kind: 'portal',
    company: { name: 'Harbour Trade Co', abn },
    client: { name: 'Smith Street Workshop' },
    quotes: [],
    invoices: [{
      id: 'inv-1',
      invoice_number: '42',
      status: 'sent',
      total: 110,
      due_date: '2026-12-31',
      updated_at: '2026-10-01T00:00:00.000Z',
    }],
    jobs: [],
    reports: [],
  };
}

async function renderPortal(abn: string | null) {
  h.impl = () => Promise.resolve(new Response(JSON.stringify(portalBody(abn)), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  }));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/p?t=fake-token-not-real']}>
          <ClientPortalPublicPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 80; i++) {
    const kicker = [...container.querySelectorAll('.portal-invoice-block .portal-kicker')]
      .find((el) => el.textContent === 'Invoice' || el.textContent === 'Tax invoice');
    if (kicker) return kicker;
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  }
  return container.querySelector('.portal-invoice-block .portal-kicker');
}

describe('ClientPortalPublicPage invoice ABN label', () => {
  it('renders Invoice when the company has no ABN', async () => {
    const kicker = await renderPortal(null);
    expect(kicker?.textContent).toBe('Invoice');
    expect(container.querySelector('.portal-invoice-block')?.textContent).not.toContain('Tax invoice');
  });

  it('renders Tax invoice when the company has an 11-digit ABN', async () => {
    const kicker = await renderPortal('12345678901');
    expect(kicker?.textContent).toBe('Tax invoice');
  });
});
