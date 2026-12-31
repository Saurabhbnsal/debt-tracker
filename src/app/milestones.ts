import type { Adjustment, Loan, Payment } from './models';
import { buildHistory, firstMonth } from './history';
import { SimLoan, monthlyRate, simulate, sum } from './finance';
import { isoMonth } from './dates';

/** Share of everything borrowed that has been repaid, in percent. */
export const MILESTONES = [25, 50, 75, 100];
const EPS = 0.5;

/** The most you can still owe and have reached a milestone. */
const target = (principal: number, pct: number) => principal * (1 - pct / 100);
const isReached = (principal: number, balance: number, pct: number) =>
  principal > 0 && balance <= target(principal, pct) + EPS;

const totals = (loans: Loan[]) => ({
  principal: sum(loans.map((l) => l.principal)),
  balance: sum(loans.map((l) => l.outstanding)),
});

/** Whole percent repaid, rounded down so it never shows a milestone early. */
export function repaidPct(loans: Loan[]): number {
  const { principal, balance } = totals(loans);
  if (principal <= 0) return 0;
  if (loans.every((l) => l.outstanding <= EPS)) return 100;
  return Math.floor(Math.min(99, Math.max(0, (1 - (balance - EPS) / principal) * 100)));
}

/** Highest milestone passed between two moments; null if none. 100% has its own debt-free message. */
export function crossed(before: Loan[], after: Loan[]): number | null {
  const a = totals(before);
  const b = totals(after);
  return (
    MILESTONES.filter(
      (p) =>
        p < 100 && !isReached(a.principal, a.balance, p) && isReached(b.principal, b.balance, p),
    ).at(-1) ?? null
  );
}

export interface Milestone {
  pct: number;
  reached: boolean;
  /** Month it was reached; null if not reached, or already reached when tracking began */
  month: string | null;
  /** Still to repay before reaching it */
  toGo: number;
  /** Months from now at the current plan; null if reached or never */
  inMonths: number | null;
}

/** Worked out from the loans and payments each time, so undoing a payment also undoes a milestone. */
export function buildMilestones(
  loans: Loan[],
  payments: Payment[],
  adjustments: Adjustment[],
  budget: number,
  now = isoMonth(),
): Milestone[] {
  const { principal, balance } = totals(loans);
  if (principal <= 0) return [];
  const starts = loans.map((l) => ({ principal: l.principal, from: firstMonth(l, payments, now) }));
  const history = buildHistory(loans, payments, adjustments, null, now).map((p) => ({
    month: p.month,
    balance: p.balance,
    principal: sum(starts.filter((s) => s.from <= p.month).map((s) => s.principal)),
  }));
  const sims: SimLoan[] = loans
    .filter((l) => l.outstanding > EPS)
    .map((l) => ({ id: l.id, balance: l.outstanding, annualRate: l.annualRate, emi: l.emi }));
  const { balances } = simulate(sims, budget, 'snowball');

  return MILESTONES.map((pct) => {
    if (isReached(principal, balance, pct)) {
      // Adding a loan can undo a milestone, so date it from the latest unbroken stretch.
      let i = history.length;
      while (i > 0 && isReached(history[i - 1].principal, history[i - 1].balance, pct)) i--;
      return {
        pct,
        reached: true,
        month: i > 0 ? (history[i]?.month ?? null) : null,
        toGo: 0,
        inMonths: null,
      };
    }
    const goal = target(principal, pct);
    const n = balances.findIndex((b) => b <= goal + EPS);
    return { pct, reached: false, month: null, toGo: balance - goal, inMonths: n < 0 ? null : n };
  });
}

/**
 * Interest avoided by the prepayments logged so far: past interest they stopped,
 * plus what they'll save if each loan now pays only its EMI. Null if none are logged
 * or it can't be worked out.
 */
export function interestSaved(loans: Loan[], payments: Payment[]): number | null {
  const saved = loans.flatMap((l) => {
    const mine = payments
      .map((p, i) => ({ p, i }))
      .filter((x) => x.p.loanId === l.id)
      .sort((a, b) => a.p.date.localeCompare(b.p.date) || a.i - b.i)
      .map((x) => x.p);
    const r = monthlyRate(l.annualRate);
    let extraOwed = 0; // how much higher today's balance would be without the prepayments
    let prepaid = 0;
    for (const p of mine) {
      if (p.kind === 'prepayment') {
        extraOwed += p.principal;
        prepaid += p.principal;
      } else {
        extraOwed *= 1 + r; // the app adds interest once per logged EMI
      }
    }
    if (!prepaid) return [];
    const left = (balance: number) =>
      simulate([{ id: l.id, balance, annualRate: l.annualRate, emi: l.emi }], null, 'snowball');
    const now = left(l.outstanding);
    const without = left(l.outstanding + extraOwed);
    if (now.months === null || without.months === null) return [];
    return [extraOwed - prepaid + without.totalInterest - now.totalInterest];
  });
  return saved.length ? sum(saved) : null;
}
