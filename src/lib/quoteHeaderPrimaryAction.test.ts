import { describe, expect, it } from 'vitest';
import { quoteHeaderPrimaryAction } from './quoteHeaderPrimaryAction';

describe('quoteHeaderPrimaryAction', () => {
  it('books an accepted quote that has no job yet', () => {
    expect(quoteHeaderPrimaryAction({ status: 'accepted', job_id: null })).toBe('book');
    expect(quoteHeaderPrimaryAction({ status: 'accepted' })).toBe('book');
  });

  it('links to the job when the accepted quote already has one', () => {
    expect(quoteHeaderPrimaryAction({ status: 'accepted', job_id: 'job-1' })).toBe('view-job');
  });

  it('leaves draft, sent, and declined headers unchanged', () => {
    expect(quoteHeaderPrimaryAction({ status: 'draft', job_id: null })).toBeNull();
    expect(quoteHeaderPrimaryAction({ status: 'sent', job_id: null })).toBeNull();
    expect(quoteHeaderPrimaryAction({ status: 'declined', job_id: null })).toBeNull();
    expect(quoteHeaderPrimaryAction({ status: 'draft', job_id: 'job-1' })).toBeNull();
    expect(quoteHeaderPrimaryAction({ status: 'sent', job_id: 'job-1' })).toBeNull();
  });
});
