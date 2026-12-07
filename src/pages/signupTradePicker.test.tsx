/**
 * @vitest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SignupPage } from './SignupPage';
import { COMPANY_TRADE_PICKER_OPTIONS } from '../lib/companyTrades';

const fetchMock = vi.fn();

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      signInWithPassword: async () => ({ error: null }),
    },
  },
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: null }),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ success: true }),
  });
  vi.stubGlobal('fetch', fetchMock);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.unstubAllGlobals();
});

async function renderSignup() {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <SignupPage />
      </MemoryRouter>,
    );
  });
}

function setInput(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('signup trade picker', () => {
  it('starts with no trade pressed and lists every persistable chip', async () => {
    await renderSignup();
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('[data-signup-trade]')];
    expect(buttons.map(btn => btn.getAttribute('data-signup-trade'))).toEqual(
      COMPANY_TRADE_PICKER_OPTIONS.map(o => o.value),
    );
    expect(buttons.map(btn => btn.textContent)).toEqual(COMPANY_TRADE_PICKER_OPTIONS.map(o => o.label));
    expect(buttons.every(btn => btn.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('saves plumbing only, as primary, when a plumber taps Plumbing', async () => {
    await renderSignup();
    const plumbing = container.querySelector<HTMLButtonElement>('[data-signup-trade="plumbing"]');
    if (!plumbing) throw new Error('missing plumbing chip');
    await act(async () => {
      plumbing.click();
    });
    expect(plumbing.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-signup-trade="general"]')?.getAttribute('aria-pressed')).toBe('false');

    const name = container.querySelector<HTMLInputElement>('input[autocomplete="name"]');
    const company = container.querySelector<HTMLInputElement>('input[autocomplete="organization"]');
    const email = container.querySelector<HTMLInputElement>('input[type="email"]');
    const password = container.querySelector<HTMLInputElement>('input[autocomplete="new-password"]');
    if (!name || !company || !email || !password) throw new Error('missing signup fields');
    await act(async () => {
      setInput(name, 'Dean');
      setInput(company, 'Acme Trade Services');
      setInput(email, 'dean@example.com');
      setInput(password, 'password1');
      container.querySelector('form')?.requestSubmit();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalled();
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}')) as { trades?: string[] };
    expect(body.trades).toEqual(['plumbing']);
    expect(body.trades?.[0]).toBe('plumbing');
  });
});
