import { describe, expect, it } from 'vitest';
import type { JobStatus } from '../types/crm';
import type { JobActionKey } from './jobNextAction';
import {
  jobBackToToast,
  jobSheetMarkDone,
  markDoneUndoTarget,
  visitPostCompletesJob,
  visitPostedStillOpenToast,
  JOB_MARK_DONE_ERROR,
  JOB_MARK_DONE_TOAST,
  JOB_MARK_DONE_VISIT_TOAST,
} from './jobSheetChrome';

const KEYS: JobActionKey[] = [
  'schedule', 'crew', 'arriving', 'phone', 'jha', 'inspect', 'invoice', 'send', 'clock', 'none',
];
const STATUSES: JobStatus[] = ['scheduled', 'in_progress', 'completed', 'cancelled'];

describe('jobSheetMarkDone', () => {
  it('is null when the job is not open', () => {
    for (const status of ['completed', 'cancelled'] as const) {
      for (const key of KEYS) {
        expect(jobSheetMarkDone(status, { key, label: 'x' })).toBeNull();
        expect(jobSheetMarkDone(status, { key, label: 'x' }, { held: true })).toBeNull();
      }
    }
  });

  it('is primary for none, clock, Remind client, and the not-today none case', () => {
    for (const status of ['scheduled', 'in_progress'] as const) {
      expect(jobSheetMarkDone(status, { key: 'none', label: 'On track' })).toBe('primary');
      expect(jobSheetMarkDone(status, { key: 'none', label: "This job is not today's van work." })).toBe('primary');
      expect(jobSheetMarkDone(status, { key: 'clock', label: 'Clock on' })).toBe('primary');
      expect(jobSheetMarkDone(status, { key: 'schedule', label: 'Remind client' })).toBe('primary');
    }
  });

  it('is secondary for setup and paperwork Next', () => {
    const setup: JobActionKey[] = ['schedule', 'crew', 'phone', 'arriving', 'jha', 'inspect', 'invoice', 'send'];
    for (const status of ['scheduled', 'in_progress'] as const) {
      for (const key of setup) {
        expect(jobSheetMarkDone(status, { key, label: key === 'jha' ? 'Start JHA' : key })).toBe('secondary');
      }
    }
  });

  it('is secondary while the header primary is held', () => {
    for (const status of ['scheduled', 'in_progress'] as const) {
      expect(jobSheetMarkDone(status, { key: 'none', label: 'On track' }, { held: true })).toBe('secondary');
      expect(jobSheetMarkDone(status, { key: 'clock', label: 'Clock on' }, { held: true })).toBe('secondary');
      expect(jobSheetMarkDone(status, { key: 'jha', label: 'Start JHA' }, { held: true })).toBe('secondary');
    }
  });

  it('covers every status × next.key × held combination', () => {
    for (const status of STATUSES) {
      for (const key of KEYS) {
        for (const held of [false, true]) {
          const role = jobSheetMarkDone(status, { key, label: key }, { held });
          if (status !== 'scheduled' && status !== 'in_progress') {
            expect(role).toBeNull();
          } else if (held) {
            expect(role).toBe('secondary');
          } else if (key === 'none' || key === 'clock') {
            expect(role).toBe('primary');
          } else {
            expect(role).toBe('secondary');
          }
        }
      }
    }
  });
});

describe('markDoneUndoTarget', () => {
  it('returns the captured prev status', () => {
    expect(markDoneUndoTarget('scheduled')).toBe('scheduled');
    expect(markDoneUndoTarget('in_progress')).toBe('in_progress');
    expect(markDoneUndoTarget('cancelled')).toBe('cancelled');
  });
});

describe('visitPostCompletesJob', () => {
  it('completes only All done on an open job', () => {
    expect(visitPostCompletesJob('all_done', 'scheduled')).toBe(true);
    expect(visitPostCompletesJob('all_done', 'in_progress')).toBe(true);
    expect(visitPostCompletesJob('all_done', 'completed')).toBe(false);
    expect(visitPostCompletesJob('all_done', 'cancelled')).toBe(false);
    expect(visitPostCompletesJob('more_to_do', 'scheduled')).toBe(false);
    expect(visitPostCompletesJob(null, 'scheduled')).toBe(false);
    expect(visitPostCompletesJob(undefined, 'in_progress')).toBe(false);
  });
});

describe('toast copy', () => {
  it('uses the locked phrases', () => {
    expect(JOB_MARK_DONE_TOAST).toBe('Job marked done');
    expect(JOB_MARK_DONE_VISIT_TOAST).toBe('Update posted. Job marked done.');
    expect(JOB_MARK_DONE_ERROR).toBe("Couldn't mark this job done. Try again.");
    expect(jobBackToToast('scheduled')).toBe('Job back to Scheduled');
    expect(jobBackToToast('in_progress')).toBe('Job back to In Progress');
    expect(visitPostedStillOpenToast('scheduled')).toBe('Update posted. The job is still Scheduled. Tap Mark done.');
  });
});
