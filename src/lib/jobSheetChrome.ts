import type { JobStatus } from '../types/crm';
import { JOB_STATUS_LABELS } from '../types/crm';
import type { JobActionKey, RecommendedJobAction } from './jobNextAction';
import type { VisitUpdateOutcome } from './jobVisitNotes';

export const JOB_MARK_DONE_LABEL = 'Mark done';
export const JOB_MARK_DONE_TOAST = 'Job marked done';
export const JOB_MARK_DONE_UNDO = 'Undo';
export const JOB_MARK_DONE_ERROR = "Couldn't mark this job done. Try again.";
export const JOB_MARK_DONE_VISIT_TOAST = 'Update posted. Job marked done.';
export const JOB_VISIT_LEFT_PLACEHOLDER = 'e.g. Second coat and clean-up next visit.';

export type JobSheetMarkDoneRole = 'primary' | 'secondary' | null;

const OPEN_STATUSES: readonly JobStatus[] = ['scheduled', 'in_progress'];

const MARK_DONE_PRIMARY_KEYS = new Set<JobActionKey>(['none', 'clock']);

export function jobSheetMarkDone(
  status: JobStatus | null | undefined,
  next: Pick<RecommendedJobAction, 'key' | 'label'> | null | undefined,
  opts?: { held?: boolean },
): JobSheetMarkDoneRole {
  if (status !== 'scheduled' && status !== 'in_progress') return null;
  if (opts?.held) return 'secondary';
  const key = next?.key;
  const label = next?.label ?? '';
  if (label === 'Remind client' || (key != null && MARK_DONE_PRIMARY_KEYS.has(key))) {
    return 'primary';
  }
  return 'secondary';
}

export function markDoneUndoTarget(prev: JobStatus): JobStatus {
  return prev;
}

export function visitPostCompletesJob(
  outcome: VisitUpdateOutcome | null | undefined,
  status: JobStatus | null | undefined,
): boolean {
  return outcome === 'all_done' && (status === 'scheduled' || status === 'in_progress');
}

export function jobMarkedDoneToast(): { message: string; kind: 'success'; actionLabel: string } {
  return { message: JOB_MARK_DONE_TOAST, kind: 'success', actionLabel: JOB_MARK_DONE_UNDO };
}

export function jobMarkDoneVisitToast(): { message: string; kind: 'success'; actionLabel: string } {
  return { message: JOB_MARK_DONE_VISIT_TOAST, kind: 'success', actionLabel: JOB_MARK_DONE_UNDO };
}

export function jobBackToToast(prev: JobStatus): string {
  return `Job back to ${JOB_STATUS_LABELS[prev]}`;
}

export function visitPostedStillOpenToast(status: JobStatus): string {
  return `Update posted. The job is still ${JOB_STATUS_LABELS[status]}. Tap Mark done.`;
}

export function isOpenJobStatus(status: JobStatus | null | undefined): status is typeof OPEN_STATUSES[number] {
  return status === 'scheduled' || status === 'in_progress';
}
