import type { Adjustment, Baseline, Loan, Payment } from './models';
import { addMonths, isoMonth, monthsBetween } from './dates';
import { sum } from './finance';

export interface HistoryPoint {
  /** 'YYYY-MM'; the balance is at the end of this month (or today, for the current month) */
  month: string;
  balance: number;
  plan: number | null;
  paid: number;
  interest: number;
}

const CLOSED = 0.5;

/** The month a loan enters the history. */
export function firstMonth(loan: Loan, payments: Payment[], now: string): string {
  const months = payments.filter((p) => p.loanId === loan.id).map((p) => p.date.slice(0, 7));
  return [loan.addedOn ?? now, ...months].reduce((a, b) => (b < a ? b : a));
}

/** Rewind a loan from today's balance to the end of `month` by undoing everything after it. */
function balanceAt(loan: Loan, month: string, payments: Payment[], adjustments: Adjustment[]): number {
  const later = (x: { loanId: string; date: string }) => x.loanId === loan.id && x.date.slice(0, 7) > month;
  return Math.max(
    0,
    loan.outstanding +
      sum(payments.filter(later).map((p) => p.principal)) -
      sum(adjustments.filter(later).map((a) => a.change)),
  );
}

export function planAt(baseline: Baseline | null, month: string): number | null {
  if (!baseline) return null;
  const i = monthsBetween(baseline.month, month);
  if (i < 0) return null;
  return baseline.balances[Math.min(i, baseline.balances.length - 1)] ?? null;
}

export function buildHistory(
  loans: Loan[],
  payments: Payment[],
  adjustments: Adjustment[],
  baseline: Baseline | null,
  now = isoMonth(),
): HistoryPoint[] {
  if (!loans.length) return [];
  const starts = new Map(loans.map((l) => [l.id, firstMonth(l, payments, now)]));
  const first = [...starts.values()].reduce((a, b) => (b < a ? b : a));
  const points: HistoryPoint[] = [];
  for (let m = first; m <= now; m = addMonths(m, 1)) {
    const inMonth = payments.filter((p) => p.date.slice(0, 7) === m);
    points.push({
      month: m,
      balance: sum(loans.filter((l) => starts.get(l.id)! <= m).map((l) => balanceAt(l, m, payments, adjustments))),
      plan: planAt(baseline, m),
      paid: sum(inMonth.map((p) => p.amount)),
      interest: sum(inMonth.map((p) => p.interest)),
    });
  }
  return points;
}

/** Closed loans with the date of the payment or edit that closed them. */
export function closedLoans(loans: Loan[], payments: Payment[], adjustments: Adjustment[]) {
  return loans
    .filter((l) => l.outstanding <= CLOSED)
    .map((l) => {
      const dates = [...payments, ...adjustments].filter((x) => x.loanId === l.id).map((x) => x.date);
      return { id: l.id, name: l.name, date: dates.sort().at(-1) ?? null };
    })
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

/** How far the balance has come down since the first month tracked; null if it hasn't. */
export function totalDrop(points: HistoryPoint[]) {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || first === last || first.balance - last.balance < 1) return null;
  return { amount: first.balance - last.balance, since: first.month };
}

/**
 * Actual vs plan at the end of the last finished month, so an EMI due later
 * this month doesn't look like falling behind.
 */
export function latestGap(points: HistoryPoint[], now = isoMonth()) {
  const p = points.filter((x) => x.month < now).at(-1);
  if (!p || p.plan === null) return null;
  return { month: p.month, amount: Math.abs(p.plan - p.balance), ahead: p.balance < p.plan };
}
