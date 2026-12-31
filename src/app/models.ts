export type Strategy = 'avalanche' | 'snowball';

export interface Loan {
  id: string;
  name: string;
  lender: string;
  /** Original sanctioned / total loan amount */
  principal: number;
  /** Annual interest rate in percent, e.g. 10.5 */
  annualRate: number;
  /** Original tenure in months */
  tenureMonths: number;
  /** Loan start month, 'YYYY-MM' */
  startDate: string;
  /** Monthly EMI / payment */
  emi: number;
  /** Current outstanding balance */
  outstanding: number;
  notes: string;
  /** Day of the month the EMI is due, 1-31; empty = not tracked */
  dueDay?: number | null;
  /** First month ('YYYY-MM') tracked for due EMIs */
  dueFrom?: string;
  /** Months the user marked as already paid without logging a payment */
  settledMonths?: string[];
  /** Month ('YYYY-MM') the loan was added to the app */
  addedOn?: string;
}

export interface Payment {
  id: string;
  loanId: string;
  /** 'YYYY-MM-DD' */
  date: string;
  amount: number;
  kind: 'emi' | 'prepayment';
  interest: number;
  principal: number;
  /** The loan's EMI when this was logged, so later EMI changes don't affect it */
  emi?: number;
}

/** A manual change to a loan's outstanding balance, kept so past months stay correct. */
export interface Adjustment {
  id: string;
  loanId: string;
  date: string;
  /** New balance minus old balance */
  change: number;
}

/** The payoff plan saved at a point in time, to compare real progress against. */
export interface Baseline {
  /** balances[0] is the end of this month, balances[1] the end of the next, ... */
  month: string;
  balances: number[];
  loanIds: string[];
}

/** One finished monthly check-in. */
export interface CheckIn {
  /** Month it was done in, 'YYYY-MM' */
  month: string;
  date: string;
  /** Total left at the end of the check-in */
  outstanding: number;
  /** Extra planned each month, above EMIs */
  extra: number;
}

export interface AppData {
  version: 1;
  loans: Loan[];
  payments: Payment[];
  /** Total amount you can put towards debt each month; null = sum of EMIs */
  monthlyBudget: number | null;
  strategy: Strategy;
  adjustments: Adjustment[];
  baseline: Baseline | null;
  /** Missing until the first check-in. Don't add a default: it would make every synced device look changed. */
  checkIns?: CheckIn[];
}
