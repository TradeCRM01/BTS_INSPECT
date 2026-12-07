/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewInspectionPage } from './NewInspectionPage';

const harness = vi.hoisted(() => ({
  trades: ['plumbing'] as string[],
  templates: [
    { id: 'elec', name: 'AS/NZS 3000 verification', report_renderer: 'electrical_3000', schema: { meta: {}, sections: [] } },
    { id: 'site', name: 'Site visit', report_renderer: 'generic_inspection', schema: { meta: {}, sections: [] } },
  ],
}));

function query(result: { data: unknown; error: unknown }) {
  const row: Record<string, unknown> = {
    select() { return row; },
    eq() { return row; },
    order() { return row; },
    maybeSingle: async () => result,
    then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return row;
}

vi.mock('../lib/supabase', () => ({
  supabase: {
    from(table: string) {
      if (table === 'templates') return query({ data: harness.templates, error: null });
      return query({ data: [], error: null });
    },
  },
}));

vi.mock('../lib/devFieldAuditDocs', () => ({
  getAuditTemplates: () => null,
  getAuditInspection: () => null,
  getAuditJob: () => null,
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: { id: 'u1', company_id: 'co1', role: 'admin' },
    company: { id: 'co1', name: 'QA Co', trades: harness.trades },
  }),
}));

vi.mock('../components/layout/AppShell', () => ({
  AppShell: ({ children }: { children: unknown }) => <div>{children as never}</div>,
}));

let container: HTMLDivElement;
let root: Root;

async function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/inspections/new']}>
          <NewInspectionPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  });
  const started = Date.now();
  while (Date.now() - started < 4000) {
    if (document.body.textContent?.includes('Site visit')) return;
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20));
    });
  }
  throw new Error(`timed out: ${document.body.textContent?.slice(0, 400)}`);
}

function templateNames() {
  return [...container.querySelectorAll('button p.text-sm.font-medium')].map(el => el.textContent ?? '');
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  harness.trades = ['plumbing'];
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

describe('NewInspectionPage template order', () => {
  it('lists the generic site inspection first for a plumbing company', async () => {
    await renderPage();
    expect(templateNames()[0]).toBe('Site visit');
    expect(templateNames()).toContain('AS/NZS 3000 verification');
  });

  it('lists AS/NZS 3000 first only for an electrical company', async () => {
    harness.trades = ['electrical'];
    await renderPage();
    expect(templateNames()[0]).toBe('AS/NZS 3000 verification');
    expect(templateNames()[1]).toBe('Site visit');
  });
});
