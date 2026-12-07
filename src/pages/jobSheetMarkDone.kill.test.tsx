/**
 * @vitest-environment jsdom
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job, JobStatus } from '../types/crm';
import { ToastProvider } from '../components/ui';

const writes: { table: string; payload: Record<string, unknown>; eq?: string }[] = [];
let failJobUpdate = false;
let paperwork = true;
let withCrew = true;
let jobStatus: JobStatus = 'scheduled';

function jobRow(): Job {
  return {
    id: 'job-1',
    company_id: 'co',
    client_id: 'cl-1',
    title: 'Front fence and gates',
    description: 'Hang the gates and tidy the site.',
    status: jobStatus,
    priority: 'medium',
    scheduled_date: '2027-03-15',
    start_time: '07:30',
    end_time: '16:00',
    address: '12 Workshop Rd, Perth WA 6000',
    assigned_team: withCrew ? ['u-1'] : [],
    inspection_id: paperwork ? 'insp-1' : null,
    created_by: 'u-1',
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    job_number: 42,
    color: null,
    budget: null,
    parent_job_id: null,
    cost_code: null,
  };
}

vi.mock('../components/layout/AppShell', () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    profile: { id: 'u-1', company_id: 'co', name: 'QA', role: 'admin', email: 'qa@example.com' },
    company: { id: 'co', name: 'QA Co' },
  }),
}));
vi.mock('../components/crm/JobFormModal', () => ({ JobFormModal: () => null }));
vi.mock('../components/jobs/JobCostingPanel', () => ({ JobCostingPanel: () => null }));
vi.mock('../components/jobs/JobDispatchPanel', () => ({ JobDispatchPanel: () => null }));
vi.mock('../components/jobs/JobClientReminder', () => ({ JobClientReminder: () => null }));
vi.mock('../components/crm/EnquiryConversation', () => ({
  EnquiryConversation: () => null,
  useEnquiryConversation: () => ({ rows: [], send: () => {} }),
}));
vi.mock('../components/inspection/ReportSendDialog', () => ({ ReportSendDialog: () => null }));
vi.mock('../components/jobs/JobBillZeroLabourConfirmSheet', () => ({ JobBillZeroLabourConfirmSheet: () => null }));
vi.mock('../components/jobs/JobBillQuotedInvoiceSheet', () => ({ JobBillQuotedInvoiceSheet: () => null }));
vi.mock('../components/timesheets/TimeEntryForm', () => ({ TimeEntryForm: () => null }));

vi.mock('../lib/supabase', () => {
  function builder(table: string) {
    const state: { update?: Record<string, unknown>; insert?: Record<string, unknown>; eqId?: string } = {};
    const result = async () => {
      if (table === 'jobs' && state.update) {
        if (failJobUpdate) return { data: null, error: { message: 'offline' } };
        writes.push({ table, payload: state.update, eq: state.eqId });
        return { data: null, error: null };
      }
      if (table === 'job_visit_notes' && state.insert) {
        writes.push({ table, payload: state.insert, eq: state.eqId });
        return {
          data: {
            id: 'note-1',
            created_at: '2026-12-08T00:00:00.000Z',
            ...state.insert,
          },
          error: null,
        };
      }
      if (table === 'jobs') return { data: jobRow(), error: null };
      if (table === 'clients') {
        return {
          data: {
            id: 'cl-1', company_id: 'co', name: 'River House', contact_person: null,
            phone: '0400 111 222', email: 'river@example.com', address: '12 Workshop Rd',
            notes: null, archived: false, created_at: '2026-01-01T00:00:00.000Z',
          },
          error: null,
        };
      }
      if (table === 'jha_documents') {
        return {
          data: paperwork ? [{
            id: 'jha-1', status: 'published', report_number: '1',
            created_at: '2026-12-01T00:00:00.000Z', template_snapshot: { name: 'Site work' }, meta: {},
          }] : [],
          error: null,
        };
      }
      if (table === 'inspections') {
        return {
          data: paperwork ? [{
            id: 'insp-1', status: 'issued', started_at: '2026-12-01T00:00:00.000Z',
            template_snapshot: { name: 'Site check' }, crm_job_id: 'job-1',
          }] : [],
          error: null,
        };
      }
      return { data: [], error: null };
    };
    const q: Record<string, unknown> = {};
    q.select = () => q;
    q.eq = (col: string, val: string) => {
      if (col === 'id' || col === 'job_id' || col === 'crm_job_id') state.eqId = val;
      return q;
    };
    q.neq = () => q;
    q.in = () => q;
    q.gte = () => q;
    q.lte = () => q;
    q.gt = () => q;
    q.order = () => q;
    q.limit = () => q;
    q.update = (payload: Record<string, unknown>) => {
      state.update = payload;
      return q;
    };
    q.insert = (row: Record<string, unknown>) => {
      state.insert = row;
      return q;
    };
    q.maybeSingle = () => result();
    q.single = () => result();
    q.then = (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => result().then(a, b);
    return q;
  }
  return {
    supabase: {
      from: (table: string) => builder(table),
      rpc: async () => ({ data: [{ id: 'u-1', name: 'QA' }], error: null }),
      storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: '' }, error: null }) }) },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }),
      removeChannel() {},
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
    },
  };
});

import { JobDetailPage } from './JobDetailPage';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  writes.length = 0;
  failJobUpdate = false;
  paperwork = true;
  withCrew = true;
  jobStatus = 'scheduled';
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount(status: JobStatus = 'scheduled', paper = true, crew = true) {
  jobStatus = status;
  paperwork = paper;
  withCrew = crew;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const job = jobRow();
  const jhas = paper ? [{
    id: 'jha-1', status: 'published', report_number: '1',
    created_at: '2026-12-01T00:00:00.000Z', template_snapshot: { name: 'Site work' }, meta: {},
  }] : [];
  const inspections = paper ? [{
    id: 'insp-1', status: 'issued', started_at: '2026-12-01T00:00:00.000Z',
    template_snapshot: { name: 'Site check' }, crm_job_id: 'job-1',
  }] : [];
  client.setQueryData(['job', 'job-1'], job);
  client.setQueryData(['job-client', 'cl-1'], {
    id: 'cl-1', company_id: 'co', name: 'River House', contact_person: null,
    phone: '0400 111 222', email: 'river@example.com', address: '12 Workshop Rd',
    notes: null, archived: false, created_at: '2026-01-01T00:00:00.000Z',
  });
  client.setQueryData(['job-jhas', 'job-1'], jhas);
  client.setQueryData(['job-inspections', 'job-1', job.inspection_id], inspections);
  client.setQueryData(['job-timesheets', 'job-1'], []);
  client.setQueryData(['timesheets-job-clock', 'u-1'], []);
  client.setQueryData(['team-members-job-detail'], [{ id: 'u-1', name: 'QA' }]);
  client.setQueryData(['job-quotes', 'job-1'], []);
  client.setQueryData(['job-invoices', 'job-1'], []);
  client.setQueryData(['job-visit-notes', 'job-1'], []);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <MemoryRouter initialEntries={['/jobs/job-1']}>
            <Routes>
              <Route path="/jobs/:id" element={<JobDetailPage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>,
    );
  });
  const started = Date.now();
  while (Date.now() - started < 6000) {
    const held = container.querySelector('[data-job-next-held]');
    const tools = container.querySelector('.hub-jobs-tools');
    if (tools && !held) return client;
    await act(async () => { await new Promise(r => setTimeout(r, 20)); });
  }
  throw new Error(`page did not settle: ${container.querySelector('.hub-jobs-tools')?.innerHTML ?? container.textContent?.slice(0, 240)}`);
}

function toolsPrimary(): HTMLElement[] {
  return Array.from(container.querySelectorAll('.hub-jobs-tools .btn-primary'));
}

describe('job sheet Mark done', () => {
  it('scheduled job with next none/clock: one primary, it is Mark done; click writes completed and Undo restores scheduled', async () => {
    await mount('scheduled', true);
    const primary = toolsPrimary();
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toContain('Mark done');
    await act(async () => {
      primary[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => { await new Promise(r => setTimeout(r, 40)); });
    const jobWrites = writes.filter(w => w.table === 'jobs');
    expect(jobWrites).toHaveLength(1);
    expect(jobWrites[0].payload.status).toBe('completed');
    expect(jobWrites[0].eq).toBe('job-1');
    expect(document.body.textContent).toContain('Job marked done');
    const undo = Array.from(document.body.querySelectorAll('button')).find(b => b.textContent === 'Undo');
    expect(undo).toBeTruthy();
    await act(async () => {
      undo!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => { await new Promise(r => setTimeout(r, 40)); });
    const afterUndo = writes.filter(w => w.table === 'jobs');
    expect(afterUndo).toHaveLength(2);
    expect(afterUndo[1].payload.status).toBe('scheduled');
  });

  it('in_progress Undo restores in_progress', async () => {
    await mount('in_progress', true);
    const btn = container.querySelector('[data-mark-done]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    await act(async () => { btn.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await act(async () => { await new Promise(r => setTimeout(r, 40)); });
    const undo = Array.from(document.body.querySelectorAll('button')).find(b => b.textContent === 'Undo');
    await act(async () => { undo!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await act(async () => { await new Promise(r => setTimeout(r, 40)); });
    const jobWrites = writes.filter(w => w.table === 'jobs');
    expect(jobWrites[0].payload.status).toBe('completed');
    expect(jobWrites[1].payload.status).toBe('in_progress');
  });

  it('completed and cancelled jobs have no Mark done', async () => {
    await mount('completed', true);
    expect(container.querySelector('[data-mark-done]')).toBeNull();
    act(() => root.unmount());
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await mount('cancelled', true);
    expect(container.querySelector('[data-mark-done]')).toBeNull();
  });

  it('Assign crew next keeps Mark done secondary', async () => {
    await mount('scheduled', true, false);
    const mark = container.querySelector('[data-mark-done]') as HTMLButtonElement;
    expect(mark).toBeTruthy();
    expect(mark.getAttribute('data-mark-done')).toBe('secondary');
    expect(mark.className).not.toContain('btn-primary');
    const primary = toolsPrimary();
    expect(primary).toHaveLength(1);
    expect(primary[0].textContent).toMatch(/Assign crew|Start JHA/);
  });

  it('update error rolls status back and shows the error toast', async () => {
    failJobUpdate = true;
    await mount('scheduled', true);
    const btn = container.querySelector('[data-mark-done]') as HTMLButtonElement;
    await act(async () => { btn.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await act(async () => { await new Promise(r => setTimeout(r, 40)); });
    expect(document.body.textContent).toContain("Couldn't mark this job done. Try again.");
    const select = container.querySelector('select[aria-label="Job status"]') as HTMLSelectElement;
    expect(select.value).toBe('scheduled');
  });

  it('Post update All done inserts a note then completes; More to do does not', async () => {
    await mount('scheduled', true);
    const doneField = container.querySelector('textarea[data-visit-section="done"]') as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(doneField, { target: { value: 'Hung the gates and tidied the posts.' } });
    });
    const allDone = container.querySelector('[data-outcome="all_done"]') as HTMLButtonElement;
    await act(async () => { allDone.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    const form = container.querySelector('form.job-notes-compose') as HTMLFormElement;
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise(r => setTimeout(r, 80)); });
    const notes = writes.filter(w => w.table === 'job_visit_notes');
    const jobs = writes.filter(w => w.table === 'jobs');
    expect(notes).toHaveLength(1);
    expect(notes[0].payload.outcome).toBe('all_done');
    expect(jobs).toHaveLength(1);
    expect(jobs[0].payload.status).toBe('completed');
    expect(document.body.textContent).toContain('Update posted. Job marked done.');
    expect(document.body.textContent).toContain('Undo');

    writes.length = 0;
    act(() => root.unmount());
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    jobStatus = 'scheduled';
    await mount('scheduled', true);
    const doneField2 = container.querySelector('textarea[data-visit-section="done"]') as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(doneField2, { target: { value: 'First coat on the posts.' } });
    });
    const more = container.querySelector('[data-outcome="more_to_do"]') as HTMLButtonElement;
    await act(async () => { more.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    const left = container.querySelector('textarea[data-visit-section="left"]') as HTMLTextAreaElement;
    await act(async () => {
      fireEvent.change(left, { target: { value: 'Second coat next visit.' } });
    });
    const form2 = container.querySelector('form.job-notes-compose') as HTMLFormElement;
    await act(async () => { form2.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise(r => setTimeout(r, 80)); });
    expect(writes.filter(w => w.table === 'job_visit_notes')).toHaveLength(1);
    expect(writes.filter(w => w.table === 'jobs')).toHaveLength(0);
    expect(document.body.textContent).toContain('Visit note posted');
  });

  it('status select keeps accessible name Job status and Done shows Undo toast', async () => {
    await mount('scheduled', true);
    const select = container.querySelector('select[aria-label="Job status"]') as HTMLSelectElement;
    expect(select).toBeTruthy();
    expect(select.getAttribute('aria-label')).toBe('Job status');
    await act(async () => {
      select.value = 'completed';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => { await new Promise(r => setTimeout(r, 40)); });
    expect(writes.filter(w => w.table === 'jobs')[0].payload.status).toBe('completed');
    expect(document.body.textContent).toContain('Job marked done');
    expect(document.body.textContent).toContain('Undo');
  });
});
