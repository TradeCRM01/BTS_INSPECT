import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { safeFormatDate } from '../lib/safeDate';
import { Download, FileText, Receipt, Wrench, Building2, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { formatMoney, INVOICE_STATUS_LABELS, QUOTE_STATUS_LABELS, type InvoiceStatus } from '../types/fsm';
import { portalStatusKey } from '../lib/portalClientQuotes';
import { usePublicDocumentHead } from '../lib/publicSeo';
import { companyPaymentMethodsCompleteForDocument } from '../lib/companyPaymentMethods';
import { portalDocumentRef } from '../lib/quoteJobFields';
import { portalQuoteLapsedCopy } from '../lib/sendQuote';
import {
  fetchClientPortal,
  portalErrorCard,
  shouldRetryPortalQuery,
} from '../lib/clientPortalFetch';
import { invoiceDocumentLabel } from '../lib/invoiceLabel';

type PortalCompany = {
  name: string;
  abn?: string | null;
  logoUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  paymentMethods?: unknown;
};

export const PORTAL_QUOTE_ACCEPT_ACTION = 'accept_quote';

export function canAcceptPortalQuote(
  status: string,
  jobId: string | null,
  lapsed?: boolean,
): boolean {
  const key = portalStatusKey(status);
  if (key === 'sent') return lapsed !== true;
  return key === 'accepted' && !jobId;
}

export function portalQuoteAcceptBody(token: string, quoteId: string) {
  return { token, action: PORTAL_QUOTE_ACCEPT_ACTION, quoteId };
}

type PortalQuote = {
  id: string;
  quote_number: string;
  status: string;
  job_id: string | null;
  total: number;
  validity_date: string | null;
  lapsed?: boolean;
  updated_at: string;
  scheduled_date?: string | null;
  assigned_team?: string[];
  job_title?: string;
};

type PortalJob = {
  id: string;
  title: string;
  status: string;
  scheduled_date: string | null;
  assigned_team?: string[];
  job_number: number | null;
  address: string | null;
  updated_at: string;
};

export type PortalPayload =
  | {
      kind: 'report';
      company: PortalCompany | null;
      report: {
        inspectionId: string;
        reportNumber: string | null;
        templateName: string | null;
        siteName: string | null;
        siteAddress: string | null;
        clientName: string | null;
        jobNumber: string | null;
        status: string | null;
        completedAt: string | null;
        docVersion: number;
        amendmentReason: string | null;
        pdfUrl: string | null;
        issuedAt: string | null;
      };
    }
  | {
      kind: 'portal';
      company: PortalCompany | null;
      client: { name: string; email?: string | null; phone?: string | null; address?: string | null } | null;
      quotes: PortalQuote[];
      invoices: Array<{ id: string; invoice_number: string; status: string; total: number; amount_paid?: number | null; due_date: string | null; updated_at: string }>;
      jobs: PortalJob[];
      reports: Array<{
        inspectionId: string;
        reportNumber: string | null;
        templateName: string | null;
        siteName: string | null;
        status: string;
        completedAt: string | null;
        docVersion: number;
        pdfUrl: string | null;
        issuedAt: string | null;
      }>;
    };

type PortalAuditPayload = Extract<PortalPayload, { kind: 'portal' }>;

export function isDevClientPortalAudit(params: URLSearchParams): boolean {
  return import.meta.env.DEV && params.get('auditAuth') === '1';
}

export function clientPortalAuditFixture(look?: string | null): PortalAuditPayload {
  if (!import.meta.env.DEV) throw new Error('Client portal audit is DEV only');
  if (look === 'money-4-portal-part-paid') {
    return {
      kind: 'portal',
      company: {
        name: 'Harbour Trade Co',
        abn: '12 345 678 901',
        paymentMethods: [{
          id: 'audit-bank',
          kind: 'bank_transfer',
          label: 'Bank transfer',
          account_name: 'Harbour Trade Co',
          bsb: '062-000',
          account_number: '12345678',
          payid: '',
          notes: 'Use the invoice number as the reference.',
        }],
      },
      client: { name: 'Smith Street Workshop' },
      quotes: [],
      invoices: [{
        id: 'audit-invoice-1001',
        invoice_number: '1001',
        status: 'part_paid',
        total: 836,
        amount_paid: 200,
        due_date: '2026-10-23',
        updated_at: '2026-09-20T00:00:00.000Z',
      }],
      jobs: [],
      reports: [],
    };
  }
  return {
    kind: 'portal',
    company: {
      name: 'Harbour Trade Co',
      abn: '12 345 678 901',
      paymentMethods: [{
        id: 'audit-bank',
        kind: 'bank_transfer',
        label: 'Bank transfer',
        account_name: 'Harbour Trade Co',
        bsb: '062-000',
        account_number: '12345678',
        payid: '',
        notes: 'Use the invoice number as the reference.',
      }],
    },
    client: { name: 'Smith Street Workshop' },
    quotes: [{
      id: 'audit-quote-42',
      quote_number: '#0042',
      status: 'sent',
      job_id: null,
      total: 2860,
      validity_date: '2026-09-01',
      lapsed: false,
      updated_at: '2026-09-20T00:00:00.000Z',
      scheduled_date: '2026-09-24',
      assigned_team: ['audit-crew-7'],
      job_title: 'Workshop fit-out',
    }, {
      id: 'audit-quote-10',
      quote_number: '10',
      status: 'sent',
      job_id: null,
      total: 1320,
      validity_date: '2026-12-31',
      lapsed: true,
      updated_at: '2026-08-20T00:00:00.000Z',
    }],
    invoices: [{
      id: 'audit-invoice-10',
      invoice_number: '10',
      status: 'sent',
      total: 484,
      due_date: '2026-10-23',
      updated_at: '2026-09-20T00:00:00.000Z',
    }],
    jobs: [],
    reports: [],
  };
}

export function acceptClientPortalAuditQuote(
  current: PortalAuditPayload,
  quoteId: string,
): PortalAuditPayload {
  if (!import.meta.env.DEV) throw new Error('Client portal audit is DEV only');
  const quote = current.quotes.find(row => row.id === quoteId);
  if (
    !quote
    || quote.status !== 'sent'
    || quote.lapsed === true
    || !quote.scheduled_date
    || !quote.assigned_team?.length
    || !quote.job_title
  ) return current;

  const jobId = `audit-job-${quote.id}`;
  return {
    ...current,
    quotes: current.quotes.map(row => row.id === quote.id
      ? { ...row, status: 'accepted', job_id: jobId }
      : row),
    jobs: [{
      id: jobId,
      title: quote.job_title,
      status: 'scheduled',
      scheduled_date: quote.scheduled_date,
      assigned_team: [...quote.assigned_team],
      job_number: null,
      address: null,
      updated_at: quote.updated_at,
    }],
  };
}

async function fetchPortal(token: string): Promise<PortalPayload> {
  return fetchClientPortal<PortalPayload>(async (_name, init) => {
    return supabase.functions.invoke('client-portal', init);
  }, token);
}

function portalQuoteStatusLabel(status: string): string {
  const key = portalStatusKey(status);
  return QUOTE_STATUS_LABELS[key as keyof typeof QUOTE_STATUS_LABELS] ?? status;
}

function portalInvoiceStatusLabel(status: string): string {
  const key = portalStatusKey(status);
  return INVOICE_STATUS_LABELS[key as InvoiceStatus] ?? status;
}

function portalInvoiceShowsHowToPay(status: string): boolean {
  const key = portalStatusKey(status);
  return key !== 'paid';
}

function PortalFrame({ children }: { children: React.ReactNode }) {
  return (
    <div id="client-portal" data-theme="light">
      <div className="portal-doc">{children}</div>
    </div>
  );
}

function CompanyHeader({
  company,
}: {
  company: PortalCompany | null;
}) {
  if (!company) return null;
  return (
    <div className="portal-brand">
      {company.logoUrl ? (
        <img src={company.logoUrl} alt="" className="portal-brand-logo" />
      ) : (
        <div className="portal-brand-mark">
          <Building2 size={18} />
        </div>
      )}
      <div>
        <p className="portal-brand-name">{company.name}</p>
        <p className="portal-brand-muted">Client portal</p>
      </div>
    </div>
  );
}

export function ClientPortalPublicPage() {
  usePublicDocumentHead('portal');
  const [params] = useSearchParams();
  const token = useMemo(() => (params.get('t') || params.get('token') || '').trim(), [params]);
  const auditPortal = isDevClientPortalAudit(params);
  const portalLook = params.get('look');
  const [auditData, setAuditData] = useState<PortalAuditPayload | null>(
    () => auditPortal ? clientPortalAuditFixture(portalLook) : null,
  );
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const { data: liveData, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['client-portal-public', token],
    queryFn: () => fetchPortal(token),
    enabled: !auditPortal && !!token,
    retry: shouldRetryPortalQuery,
  });
  const data = auditPortal ? auditData : liveData;

  const acceptQuote = async (quoteId: string) => {
    setAcceptingId(quoteId);
    setAcceptError(null);
    try {
      if (auditPortal) {
        setAuditData(current => current ? acceptClientPortalAuditQuote(current, quoteId) : current);
        return;
      }
      const { data: result, error: acceptErr } = await supabase.functions.invoke('client-portal', {
        body: portalQuoteAcceptBody(token, quoteId),
      });
      if (acceptErr) throw new Error(acceptErr.message || 'Could not accept quote');
      if (result?.error) throw new Error(String(result.error));
      await refetch();
    } catch (err) {
      setAcceptError(err instanceof Error ? err.message : 'Could not accept quote');
    } finally {
      setAcceptingId(null);
    }
  };

  if (!token && !auditPortal) {
    return (
      <PortalFrame>
        <div className="portal-state">
          <div className="portal-sheet portal-state-card">
            <AlertCircle className="portal-state-icon" size={28} />
            <p className="portal-state-title">Missing portal link</p>
            <p className="portal-muted">Open the full link you were sent (it includes a secure token).</p>
          </div>
        </div>
      </PortalFrame>
    );
  }

  if (isLoading) {
    return (
      <PortalFrame>
        <div className="portal-state">
          <LoadingSpinner size="lg" />
        </div>
      </PortalFrame>
    );
  }

  if (isError || !data) {
    const card = portalErrorCard(error);
    return (
      <PortalFrame>
        <div className="portal-state">
          <div className="portal-sheet portal-state-card" data-portal-error={card.kind}>
            <AlertCircle className="portal-state-icon is-error" size={28} />
            <p className="portal-state-title">{card.title}</p>
            <p className="portal-muted">{card.body}</p>
            {card.retry ? (
              <button type="button" onClick={() => refetch()} className="portal-quiet-link">Try again</button>
            ) : null}
          </div>
        </div>
      </PortalFrame>
    );
  }

  if (data.kind === 'report') {
    const r = data.report;
    return (
      <PortalFrame>
        <CompanyHeader company={data.company} />
        <div className="portal-sheet portal-report">
          <div className="portal-report-head">
            <div>
              <p className="portal-kicker">Inspection report</p>
              <h1 className="portal-title">{r.siteName ?? 'Report'}</h1>
              {r.reportNumber && <p className="portal-mono">{r.reportNumber}</p>}
              {r.docVersion > 1 && (
                <p className="portal-muted">Version {r.docVersion}{r.amendmentReason ? ` — ${r.amendmentReason}` : ''}</p>
              )}
            </div>
            {r.pdfUrl && (
              <a
                href={r.pdfUrl}
                target="_blank"
                rel="noreferrer"
                className="portal-quiet-link"
              >
                <Download size={15} /> Download PDF
              </a>
            )}
          </div>
          <dl className="portal-dl">
            {r.clientName && <div><dt className="portal-muted">Client</dt><dd>{r.clientName}</dd></div>}
            {r.siteAddress && <div><dt className="portal-muted">Address</dt><dd>{r.siteAddress}</dd></div>}
            {r.templateName && <div><dt className="portal-muted">Template</dt><dd>{r.templateName}</dd></div>}
            {r.jobNumber && <div><dt className="portal-muted">Job #</dt><dd>{r.jobNumber}</dd></div>}
          </dl>
          {r.pdfUrl ? (
            <iframe title="Report PDF" src={r.pdfUrl} className="portal-report-frame" />
          ) : (
            <p className="portal-muted">PDF is not available yet. Ask the contractor to generate the report.</p>
          )}
        </div>
      </PortalFrame>
    );
  }

  const invoicePaymentMethods = companyPaymentMethodsCompleteForDocument(data.company?.paymentMethods);

  return (
    <PortalFrame>
      <CompanyHeader company={data.company} />
      <div className="portal-letterhead">
        <h1 className="portal-title">{data.client?.name ?? 'Your account'}</h1>
        <p className="portal-muted">Quotes, invoices, jobs, and inspection reports</p>
      </div>

      <Section title="Quotes" icon={<FileText size={16} />} empty="No quotes" count={data.quotes.length}>
        {acceptError && (
          <p className="portal-quote-error">{acceptError}</p>
        )}
        {data.quotes.map(q => (
          <div key={q.id} className="portal-quote" data-quote-id={q.id}>
            <div className="portal-quote-meta">
              <div>
                <p className="portal-row-ref">{portalDocumentRef(q.quote_number)}</p>
                <p className="portal-muted">{portalQuoteStatusLabel(q.status)}</p>
                {auditPortal && q.scheduled_date && q.assigned_team?.length ? (
                  <p className="portal-muted">
                    {safeFormatDate(q.scheduled_date, 'dd MMM yyyy')} · {q.assigned_team.length} crew
                  </p>
                ) : null}
              </div>
              <p className="portal-quote-total">{formatMoney(q.total)}</p>
            </div>
            {portalStatusKey(q.status) === 'sent' && q.lapsed ? (
              <p className="portal-quote-lapsed">{portalQuoteLapsedCopy(data.company?.name)}</p>
            ) : canAcceptPortalQuote(q.status, q.job_id, q.lapsed) ? (
              <button
                type="button"
                onClick={() => void acceptQuote(q.id)}
                disabled={acceptingId === q.id}
                className="portal-quote-accept"
              >
                {acceptingId === q.id ? 'Booking...' : portalStatusKey(q.status) === 'accepted' ? 'Finish booking' : 'Accept and book'}
              </button>
            ) : null}
          </div>
        ))}
      </Section>

      <Section title="Invoices" icon={<Receipt size={16} />} empty="No invoices" count={data.invoices.length}>
        {data.invoices.map(inv => {
          const showHowToPay = portalInvoiceShowsHowToPay(inv.status) && invoicePaymentMethods.length > 0;
          const invoiceRef = portalDocumentRef(inv.invoice_number);
          return (
            <div key={inv.id} className="portal-invoice-block">
              <div className="portal-row portal-row-split">
                <div>
                  <p className="portal-kicker">{invoiceDocumentLabel(data.company?.abn, 'sheet')}</p>
                  <p className="portal-row-ref">{invoiceRef}</p>
                  <p className="portal-muted">{portalInvoiceStatusLabel(inv.status)}</p>
                  {inv.due_date && portalStatusKey(inv.status) !== 'paid' ? (
                    <p className="portal-muted">Due {safeFormatDate(inv.due_date, 'd MMM yyyy')}</p>
                  ) : null}
                  {Number(inv.amount_paid ?? 0) > 0 && portalStatusKey(inv.status) !== 'paid' ? (
                    <p className="portal-muted">
                      Paid {formatMoney(Number(inv.amount_paid))} · Balance {formatMoney(Math.max(0, Number(inv.total) - Number(inv.amount_paid)))}
                    </p>
                  ) : null}
                </div>
                <p className="portal-quote-total">{formatMoney(inv.total)}</p>
              </div>
              {showHowToPay ? (
                <div className="portal-invoice-pay">
                  <p className="portal-kicker">How to pay</p>
                  {invoicePaymentMethods.map(method => (
                    <div key={method.label + method.lines.join()} className="portal-invoice-payment-method">
                      <p className="portal-row-ref">{method.label}</p>
                      {method.lines.map(line => <p key={line} className="portal-muted">{line}</p>)}
                    </div>
                  ))}
                  <p className="portal-muted">
                    Use {invoiceRef} as the payment reference.
                  </p>
                </div>
              ) : null}
            </div>
          );
        })}
        {data.company ? (
          <div className="portal-invoice-payment">
            <div>
              <p className="portal-kicker">From</p>
              <p className="portal-row-ref">{data.company.name}</p>
              {data.company.abn ? <p className="portal-muted">ABN {data.company.abn}</p> : null}
            </div>
          </div>
        ) : null}
      </Section>

      <Section title="Jobs" icon={<Wrench size={16} />} empty="No jobs" count={data.jobs.length}>
        {data.jobs.map(j => (
          <div key={j.id} className="portal-row">
            <p className="portal-row-ref">{j.title}</p>
            <p className="portal-muted">
              {j.status}
              {j.job_number != null ? ` · #${String(j.job_number).padStart(4, '0')}` : ''}
              {j.scheduled_date ? ` · ${safeFormatDate(j.scheduled_date, 'dd MMM yyyy')}` : ''}
              {auditPortal && j.assigned_team?.length ? ` · ${j.assigned_team.length} crew` : ''}
            </p>
          </div>
        ))}
      </Section>

      <Section title="Inspection reports" icon={<FileText size={16} />} empty="No issued reports yet" count={data.reports.length}>
        {data.reports.map(r => (
          <div key={r.inspectionId} className="portal-row">
            <div className="portal-row-main">
              <p className="portal-row-ref">{r.siteName ?? r.templateName ?? 'Report'}</p>
              <p className="portal-muted">
                {r.reportNumber ?? '—'}
                {r.issuedAt ? ` · ${safeFormatDate(r.issuedAt, 'dd MMM yyyy')}` : ''}
                {r.docVersion > 1 ? ` · v${r.docVersion}` : ''}
              </p>
            </div>
            {r.pdfUrl && (
              <a href={r.pdfUrl} target="_blank" rel="noreferrer" className="portal-quiet-link">
                <Download size={13} /> PDF
              </a>
            )}
          </div>
        ))}
      </Section>
    </PortalFrame>
  );
}

function Section({
  title,
  icon,
  empty,
  children,
  count,
}: {
  title: string;
  icon: React.ReactNode;
  empty: string;
  children: React.ReactNode;
  count: number;
}) {
  return (
    <div className="portal-sheet">
      <div className="portal-sheet-head">
        <span className="portal-sheet-icon">{icon}</span>
        <h2 className="portal-sheet-title">{title}</h2>
      </div>
      {count === 0 ? (
        <p className="portal-empty">{empty}</p>
      ) : (
        <div>{children}</div>
      )}
    </div>
  );
}
