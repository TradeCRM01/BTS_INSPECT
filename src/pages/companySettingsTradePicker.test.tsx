/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompanySettingsPage } from './CompanySettingsPage';
import { COMPANY_TRADE_PICKER_OPTIONS } from '../lib/companyTrades';

const harness = vi.hoisted(() => ({
  company: {
    id: 'co1',
    name: 'CoS Test',
    trades: [] as string[],
  },
}));

function query(result: { data: unknown; error: unknown } = { data: null, error: null }) {
  const row: Record<string, unknown> = {
    select() { return row; },
    eq() { return row; },
    order() { return row; },
    limit() { return row; },
    maybeSingle: async () => result,
    single: async () => result,
    then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return row;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    from() {
      return {
        select() { return query({ data: [], error: null }); },
        update() { return query({ data: [{ id: 'co1' }], error: null }); },
        upsert() { return query({ data: { id: 'co1' }, error: null }); },
        insert() { return query({ data: { id: 'new' }, error: null }); },
      };
    },
    rpc: async (fn: string) => {
      if (fn === 'get_company_members') return { data: [], error: null };
      return { data: true, error: null };
    },
  },
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: { id: 'u1', company_id: 'co1', role: 'admin' },
    company: harness.company,
    refreshProfile: async () => {},
  }),
}));

vi.mock('../components/layout/AppShell', () => ({
  AppShell: ({ children }: { children: unknown }) => <div>{children as never}</div>,
}));

vi.mock('../lib/companySettingsNav', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/companySettingsNav')>();
  return {
    ...actual,
    observeCompanySettingsSections: () => () => {},
  };
});

let container: HTMLDivElement;
let root: Root;

async function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/settings/company']}>
          <CompanySettingsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  class FakeIO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeIO;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  harness.company = { id: 'co1', name: 'CoS Test', trades: [] };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

describe('company settings trade picker', () => {
  it('renders the shared persistable chips and does not pre-press General', async () => {
    await renderPage();
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('[data-company-trade]')];
    expect(buttons.map(btn => btn.getAttribute('data-company-trade'))).toEqual(
      COMPANY_TRADE_PICKER_OPTIONS.map(o => o.value),
    );
    expect(buttons.map(btn => btn.textContent)).toEqual(COMPANY_TRADE_PICKER_OPTIONS.map(o => o.label));
    expect(buttons.every(btn => btn.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('presses plumbing when the stored company trade is plumbing', async () => {
    harness.company = { id: 'co1', name: 'CoS Test', trades: ['plumbing'] };
    await renderPage();
    expect(container.querySelector('[data-company-trade="plumbing"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-company-trade="electrical"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-company-trade="general"]')?.getAttribute('aria-pressed')).toBe('false');
  });
});
