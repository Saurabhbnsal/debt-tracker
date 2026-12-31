import type { Asset, AssetKind, HistoryLoanTotals, WealthPlan, WealthPoint } from './models';
import { SimLoan, monthlyRate, sum } from './finance';
import { addMonths } from './dates';

export const KINDS: { id: AssetKind; label: string; hint: string; retire: boolean }[] = [
  { id: 'equity', label: 'Equity', hint: 'Mutual funds, shares, NPS equity', retire: true },
  { id: 'debt', label: 'Fixed income', hint: 'PF, PPF, FDs, bonds', retire: true },
  { id: 'gold', label: 'Gold', hint: 'Jewellery, coins, gold funds', retire: true },
  { id: 'cash', label: 'Cash', hint: 'Bank balance, emergency fund', retire: false },
  { id: 'property', label: 'Property', hint: 'Home, land', retire: false },
  { id: 'other', label: 'Other', hint: 'Vehicle, money owed to you', retire: false },
];
export const kindOf = (id: AssetKind) => KINDS.find((k) => k.id === id) ?? KINDS[KINDS.length - 1];
/** Property and other things you own count in net worth, but aren't investments. */
export const isInvestment = (a: Asset) => a.kind !== 'property' && a.kind !== 'other';

/** Starting guesses, used until the user enters their own. */
export const DEFAULTS = {
  returnPct: 10,
  laterReturnPct: 7,
  inflationPct: 6,
  retireAge: 60,
  liveTo: 90,
  freed: 'loans' as NonNullable<WealthPlan['freed']>,
  years: 15,
};

export const FREED_SHARE = { loans: 0, split: 0.5, invest: 1 };

/** A yearly % as a monthly growth rate that compounds back to the same yearly figure. */
export const growth = (yearlyPct: number) => Math.pow(1 + yearlyPct / 100, 1 / 12) - 1;

/** Value of a future amount in today's money. */
export const inTodaysMoney = (amount: number, inflationPct: number, months: number) =>
  amount / Math.pow(1 + growth(inflationPct), months);

export interface NetWorthPoint {
  month: string;
  assets: number;
  debts: number;
  net: number;
}

/** Month-end net worth. A month without an update keeps the last known asset values. */
export function netWorthHistory(
  points: WealthPoint[],
  debts: HistoryLoanTotals[],
  now: string,
): NetWorthPoint[] {
  if (!points.length) return [];
  const sorted = [...points].sort((a, b) => a.month.localeCompare(b.month));
  const owed = new Map(debts.map((d) => [d.month, d.balance]));
  const out: NetWorthPoint[] = [];
  for (let m = sorted[0].month; m <= now; m = addMonths(m, 1)) {
    const assets = sorted.filter((p) => p.month <= m).at(-1)!.assets;
    const d = owed.get(m) ?? 0;
    out.push({ month: m, assets, debts: d, net: assets - d });
  }
  return out;
}

export interface ProjectionInput {
  loans: SimLoan[];
  /** Total paid towards debt each month */
  budget: number;
  /** Share (0 to 1) of each closed loan's EMI that is invested while other loans remain */
  freedShare: number;
  /** Invested each month once debt free */
  afterDebt: number;
  /** Already invested today */
  start: number;
  /** Regular investments that continue throughout */
  monthly: number;
  returnPct: number;
  months: number;
}

export interface Projection {
  /** Month the last loan closes (0 = no loans); null if not within the period */
  debtFree: number | null;
  /** Value at the end of month 0..n */
  values: number[];
  /** Money put in, including the starting amount */
  invested: number;
}

/** Pay the loans as in the snowball plan, and invest what's freed up. */
export function project(o: ProjectionInput): Projection {
  const loans = o.loans.filter((l) => l.balance > 0.5).map((l) => ({ ...l }));
  const owing = () => loans.filter((l) => l.balance > 0.5);
  const emis = sum(loans.map((l) => l.emi));
  const budget = Math.max(o.budget, emis);
  const alwaysExtra = budget - emis; // already going to loans, not freed by a closure
  const g = growth(o.returnPct);
  let value = o.start;
  let invested = o.start;
  let debtFree: number | null = loans.length ? null : 0;
  const values = [value];

  for (let m = 1; m <= o.months; m++) {
    let add = o.monthly;
    const active = owing();
    if (!active.length) {
      add += o.afterDebt;
    } else {
      const freed = budget - alwaysExtra - sum(active.map((l) => l.emi));
      let left = budget;
      for (const l of active) {
        l.balance += l.balance * monthlyRate(l.annualRate);
        const pay = Math.min(l.emi, l.balance);
        l.balance -= pay;
        left -= pay;
      }
      const toInvest = Math.min(left, freed * o.freedShare);
      left -= toInvest;
      add += toInvest;
      for (const l of [...active].sort((a, b) => a.balance - b.balance)) {
        const pay = Math.min(left, l.balance);
        l.balance -= pay;
        left -= pay;
      }
      if (!owing().length) debtFree = m;
    }
    value = value * (1 + g) + add;
    invested += add;
    values.push(value);
  }
  return { debtFree, values, invested };
}

/** Savings needed to pay `spend` at the start of every month for `months`, with spending rising with inflation. */
export function savingsNeeded(
  spend: number,
  months: number,
  returnPct: number,
  inflationPct: number,
): number {
  if (months <= 0) return 0;
  const q = (1 + growth(returnPct)) / (1 + growth(inflationPct)) - 1;
  if (Math.abs(q) < 1e-9) return spend * months;
  return ((spend * (1 - Math.pow(1 + q, -months))) / q) * (1 + q);
}

export interface RetirementInput {
  age: number;
  retireAge: number;
  liveTo: number;
  /** Monthly spending in retirement, in today's money */
  spend: number;
  returnPct: number;
  laterReturnPct: number;
  inflationPct: number;
  /** Projected savings by month from now; must cover up to liveTo */
  values: number[];
}

/** Don't suggest a date that leaves less than this many years to fund. */
const MIN_RETIREMENT_YEARS = 5;

/** All amounts are in today's money unless named otherwise. */
export function retirement(o: RetirementInput) {
  const total = (o.liveTo - o.age) * 12;
  const needAt = (m: number) => savingsNeeded(o.spend, total - m, o.laterReturnPct, o.inflationPct);
  const haveAt = (m: number) => inTodaysMoney(o.values[m] ?? 0, o.inflationPct, m);

  let earliest: number | null = null;
  for (let m = 0; m <= total - MIN_RETIREMENT_YEARS * 12; m++) {
    if (haveAt(m) >= needAt(m)) {
      earliest = m;
      break;
    }
  }
  const at = Math.max(0, (o.retireAge - o.age) * 12);
  const need = needAt(at);
  const have = haveAt(at);
  // Level amount to invest each month from now to close the gap, in actual rupees
  const g = growth(o.returnPct);
  const gapThen = Math.max(0, need - have) * Math.pow(1 + growth(o.inflationPct), at);
  const factor = g ? (Math.pow(1 + g, at) - 1) / g : at;
  return {
    need,
    needThen: need * Math.pow(1 + growth(o.inflationPct), at),
    have,
    gap: Math.max(0, need - have),
    extraMonthly: at > 0 ? gapThen / factor : null,
    /** Months from now when savings first cover the rest of your life */
    earliest,
  };
}
