/** The words of the attendance notifications (bell and desktop), kept in one place. */
import type { WorkRequest } from '../ports/work-request.repository.port';
import { longDate } from './regularization-messages';
import { KIND_LABEL, sayMinutes } from './work-request-rules';

export const describeRequest = (r: Pick<WorkRequest, 'kind' | 'from_date' | 'to_date' | 'day_part' | 'partial_kind' | 'minutes'>): string => {
  const when = r.from_date === r.to_date ? longDate(r.from_date) : `${longDate(r.from_date)} to ${longDate(r.to_date)}`;
  const half = r.day_part === 'FIRST_HALF' ? ', first half' : r.day_part === 'SECOND_HALF' ? ', second half' : '';
  const part = { late_arrival: 'Late arrival', early_leaving: 'Early leaving', time_off: 'Time off' }[r.partial_kind ?? 'time_off'];
  const what = r.kind === 'partial_day' ? part : KIND_LABEL[r.kind];
  return `${what}${r.minutes ? ` of ${sayMinutes(r.minutes)}` : ''}, ${when}${half}`;
};

export const requestMessages = {
  submitted: (r: WorkRequest) => ({ title: `${KIND_LABEL[r.kind]} request: ${r.employee_name}`, body: `${describeRequest(r)}. ${r.reason}` }),
  movedOn: (by: string, r: WorkRequest) => ({ title: 'Approved by your manager', body: `${by} approved ${r.request_no} (${describeRequest(r)}). It now waits for ${r.pending_with ?? 'HR'}.` }),
  approved: (by: string, r: WorkRequest) => ({ title: `${KIND_LABEL[r.kind]} approved`, body: `${by} approved ${r.request_no}: ${describeRequest(r)}.` }),
  rejected: (by: string, r: WorkRequest) => ({ title: `${KIND_LABEL[r.kind]} rejected`, body: `${by} rejected ${r.request_no}: ${describeRequest(r)}. Reason: ${r.decision_note ?? 'not given'}` }),
  raisedForYou: (by: string, r: WorkRequest) => ({ title: 'A request was raised for you', body: `${by} raised ${r.request_no} for you: ${describeRequest(r)}.` }),
};

export const reminderMessages = {
  clockIn: (shift: string) => ({ title: 'You have not clocked in yet', body: `Your shift (${shift}) has started. Clock in, or apply for leave if you are off today.` }),
  clockOut: () => ({ title: 'Remember to clock out', body: 'Your shift is over and you are still clocked in. Clock out when you finish.' }),
  missedOut: (date: string) => ({ title: 'Clock-out is missing', body: `You did not clock out on ${longDate(date)}. Send a regularization so the day is counted.` }),
  approvals: (n: number) => ({ title: n === 1 ? '1 attendance request is waiting for you' : `${n} attendance requests are waiting for you`, body: 'Please approve or reject them so the attendance is right before payroll.' }),
  penalty: (date: string, days: number, pay: boolean) => ({
    title: 'Late arrival penalty',
    body: `${days === 1 ? 'One day' : 'Half a day'} was marked for the late arrival on ${longDate(date)}${pay ? ' and will be taken off the paid days' : ''}. Talk to HR if this is not right.`,
  }),
};
