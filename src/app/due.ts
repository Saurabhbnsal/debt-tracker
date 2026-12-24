import type { Loan, Payment } from './models';
import { addMonths, daysBetween, dueDateIn, isoMonth } from './dates';

export interface DueInfo {
  /** Oldest month whose EMI isn't fully paid; may be a future month */
  month: string;
  dueDate: string;
  /** Negative when overdue */
  daysLeft: number;
  /** EMIs whose due date has passed */
  overdueCount: number;
  /** Share of this EMI already paid, 0 to 1 */
  partPaid: number;
  /** Nothing is due for the current month or earlier */
  paidThisMonth: boolean;
  /** False until the loan's first tracked EMI is paid */
  started: boolean;
}

/**
 * How many EMIs a payment covers. A slightly larger EMI still counts as one,
 * so rounding up every month doesn't slowly turn into a "free" month.
 */
function emisCovered(p: Payment, loan: Loan): number {
  const emi = p.emi ?? loan.emi;
  if (emi <= 0) return 0;
  const n = p.amount / emi;
  return n >= 0.99 ? Math.floor(n + 0.01) : n;
}

/** EMI payments settle the oldest unpaid month first. Null if the loan has no due day. */
export function dueInfo(loan: Loan, payments: Payment[], today: string): DueInfo | null {
  if (!loan.dueDay || !loan.dueFrom) return null;
  const now = today.slice(0, 7);
  // The first EMI falls in the month after the loan starts.
  const firstEmi = loan.startDate ? addMonths(loan.startDate, 1) : loan.dueFrom;
  const from = firstEmi > loan.dueFrom ? firstEmi : loan.dueFrom;
  const settled = new Set(loan.settledMonths ?? []);
  let covered = payments
    .filter((p) => p.loanId === loan.id && p.kind === 'emi' && p.date.slice(0, 7) >= from)
    .reduce((n, p) => n + emisCovered(p, loan), 0);

  let month = from;
  for (; ; month = addMonths(month, 1)) {
    if (settled.has(month)) continue;
    if (covered < 0.99) break;
    covered -= 1;
  }

  let overdueCount = 0;
  for (let m = month; m <= now; m = addMonths(m, 1)) {
    if (!settled.has(m) && dueDateIn(m, loan.dueDay) < today) overdueCount++;
  }
  const dueDate = dueDateIn(month, loan.dueDay);
  return {
    month,
    dueDate,
    daysLeft: daysBetween(today, dueDate),
    overdueCount,
    partPaid: Math.max(0, covered),
    paidThisMonth: month > now,
    started: month > from,
  };
}

/** First month to track when a due day is added to a loan. */
export const trackingStart = () => isoMonth();
