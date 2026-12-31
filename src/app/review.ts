import type { Adjustment, Asset, Baseline, CheckIn, Loan, Payment } from './models';
import { addMonths, dueDateIn, isoDate } from './dates';
import { dueInfo } from './due';
import { monthlyRate, sum } from './finance';
import { buildHistory, latestGap } from './history';
import { buildMilestones } from './milestones';

/** An EMI that should have been paid by today but isn't logged. */
export interface MissingEmi {
  loanId: string;
  name: string;
  month: string;
  /** Date to log it with, so it counts in the right month */
  date: string;
  amount: number;
  /** The loan has a due day, so the month can be marked as already paid */
  tracked: boolean;
}

/** Oldest missing EMI of each loan; the next one shows once that is dealt with. */
export function missingEmis(loans: Loan[], payments: Payment[], today = isoDate()): MissingEmi[] {
  const last = addMonths(today.slice(0, 7), -1);
  return loans
    .filter((l) => l.outstanding > 0.5 && l.emi > 0)
    .flatMap((l) => {
      const payoff = l.outstanding * (1 + monthlyRate(l.annualRate));
      const row = (month: string, date: string, emi: number, tracked: boolean) => [
        {
          loanId: l.id,
          name: l.name,
          month,
          date,
          amount: Math.max(1, Math.round(Math.min(emi, payoff))),
          tracked,
        },
      ];
      const due = dueInfo(l, payments, today);
      if (due)
        return due.dueDate <= today
          ? row(due.month, due.dueDate, l.emi * (1 - due.partPaid), true)
          : [];
      // Without a due day we only know that last month should have had one.
      const paid = payments.some(
        (p) => p.loanId === l.id && p.kind === 'emi' && p.date.startsWith(last),
      );
      const known = (l.addedOn ?? last) < last && (!l.startDate || l.startDate < last);
      return known && !paid ? row(last, dueDateIn(last, 31), l.emi, false) : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** A check-in is due once a month, from the month after the first loan or asset was added. */
export const checkInDue = (loans: Loan[], checkIns: CheckIn[], now: string, assets: Asset[] = []) =>
  ((loans.some((l) => l.outstanding > 0.5) && loans.some((l) => (l.addedOn ?? now) < now)) ||
    assets.some((a) => a.updatedOn.slice(0, 7) < now)) &&
  !checkIns.some((c) => c.month === now);

/**
 * Date for a balance correction. Differences from the lender built up before this
 * month, so they belong to the end of last month if the loan was here then.
 */
export const correctionDate = (loan: Loan, today = isoDate()) => {
  const now = today.slice(0, 7);
  return (loan.addedOn ?? now) < now ? dueDateIn(addMonths(now, -1), 31) : today;
};

export function monthReview(
  loans: Loan[],
  payments: Payment[],
  adjustments: Adjustment[],
  baseline: Baseline | null,
  budget: number,
  now: string,
) {
  const month = addMonths(now, -1);
  const paid = payments.filter((p) => p.date.startsWith(month));
  const corrected = sum(adjustments.filter((a) => a.date.startsWith(month)).map((a) => a.change));
  const gap = latestGap(buildHistory(loans, payments, adjustments, baseline, now), now);
  return {
    month,
    paid: sum(paid.map((p) => p.amount)),
    interest: sum(paid.map((p) => p.interest)),
    extra: sum(paid.filter((p) => p.kind === 'prepayment').map((p) => p.amount)),
    /** Fall in the balance, including corrections; negative if it rose */
    reduced: sum(paid.map((p) => p.principal)) - corrected,
    gap: gap?.month === month ? gap : null,
    milestone:
      buildMilestones(loans, payments, adjustments, budget, now)
        .filter((m) => m.month === month)
        .at(-1)?.pct ?? null,
  };
}
