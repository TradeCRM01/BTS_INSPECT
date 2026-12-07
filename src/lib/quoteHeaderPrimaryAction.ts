import type { QuoteStatus } from '../types/fsm';

export type QuoteHeaderPrimaryAction = 'book' | 'view-job' | null;

/** Header CTA on the quote sheet: Book job, View job, or leave the header as-is. */
export function quoteHeaderPrimaryAction(quote: {
  status: QuoteStatus | string;
  job_id?: string | null;
}): QuoteHeaderPrimaryAction {
  if (quote.status !== 'accepted') return null;
  if (quote.job_id) return 'view-job';
  return 'book';
}
