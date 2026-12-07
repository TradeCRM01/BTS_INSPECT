/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../contexts/AuthContext';
import { ToastProvider } from '../components/ui';
import { TemplateEditorPage } from './TemplateEditorPage';

const harness = vi.hoisted(() => ({
  trades: ['plumbing'] as string[],
  userId: '00000000-0000-4000-8000-0000000000aa',
  companyId: '00000000-0000-4000-8000-0000000000bb',
  templateId: '00000000-0000-4000-8000-0000000000dd',
}));

vi.mock('../lib/supabase', () => {
  const user = {
    id: harness.userId,
    email: 'qa@example.com',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00.000Z',
  };
  const session = {
    access_token: 'qa-token',
    refresh_token: 'qa-refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user,
  };
  const profile = {
    id: harness.userId,
    company_id: harness.companyId,
    name: 'QA',
    role: 'admin',
    email: 'qa@example.com',
  };
  const template = {
    id: harness.templateId,
    name: 'Plumbing pre-start',
    report_renderer: 'generic_inspection',
    schema: {
      meta: { requiresSiteName: true, requiresSiteAddress: true, requiresClientName: true, requiresJobNumber: false, customFields: [] },
      sections: [],
    },
    company_id: harness.companyId,
    created_by: harness.userId,
  };

  function resultFor(table: string) {
    if (table === 'profiles') return { data: profile, error: null };
    if (table === 'companies') return { data: { id: harness.companyId, name: 'QA Co', trades: harness.trades }, error: null };
    if (table === 'templates') return { data: template, error: null };
    if (table === 'inspection_renderers') {
      return { data: [{ key: 'generic_inspection', label: 'Generic Inspection' }], error: null };
    }
    return { data: [], error: null };
  }

  function builder(table: string) {
    const promise = Promise.resolve(resultFor(table));
    const query = {
      select() { return query; },
      order() { return query; },
      eq() { return query; },
      in() { return query; },
      limit() { return query; },
      or() { return query; },
      update() { return query; },
      insert() { return query; },
      delete() { return query; },
      maybeSingle() { return promise; },
      single() { return promise; },
      then(onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) {
        return promise.then(onFulfilled, onRejected);
      },
    };
    return query;
  }

  return {
    supabase: {
      auth: {
        getSession: async () => ({ data: { session }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => ({ error: null }),
      },
      from: (table: string) => builder(table),
      rpc: async () => ({ data: false, error: null }),
    },
  };
});

vi.mock('../components/layout/AppShell', () => ({
  AppShell: ({ children }: { children: unknown }) => <div>{children as never}</div>,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  harness.trades = ['plumbing'];
  sessionStorage.clear();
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

async function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const editor = () => (
    <AuthProvider>
      <ToastProvider>
        <TemplateEditorPage />
      </ToastProvider>
    </AuthProvider>
  );
  const router = createMemoryRouter([
    { path: '/templates/new', element: editor() },
    { path: '/templates/:id', element: editor() },
  ], { initialEntries: [`/templates/${harness.templateId}`] });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  const started = Date.now();
  while (Date.now() - started < 4000) {
    if (document.body.textContent?.includes('Trade packs')) return;
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20));
    });
  }
  throw new Error(`timed out: ${document.body.textContent?.slice(0, 400)}`);
}

function packNames() {
  const heading = [...container.querySelectorAll('span')].find(el => el.textContent === 'Trade packs');
  const host = heading?.closest('div')?.parentElement;
  return [...(host?.querySelectorAll('button') ?? [])]
    .map(btn => btn.querySelector('p')?.textContent ?? '')
    .filter(Boolean);
}

describe('TemplateEditorPage trade pack order', () => {
  it('leads with a generic/site pack for a plumbing company', async () => {
    await renderPage();
    expect(packNames()[0]).toBe('General service checklist');
    expect(packNames()).toContain('Electrical verification (AS/NZS 3000 style)');
    expect(packNames()[0]).not.toContain('AS/NZS 3000');
  });

  it('leads with AS/NZS 3000 only for an electrical company', async () => {
    harness.trades = ['electrical'];
    await renderPage();
    expect(packNames()[0]).toBe('Electrical verification (AS/NZS 3000 style)');
  });
});
