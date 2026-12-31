import { Injectable, computed, effect, signal } from '@angular/core';
import { AppData, Asset, Baseline, CheckIn, Loan, Payment, Strategy, Wealth, WealthPlan } from './models';
import { monthlyRate, simulate, sum } from './finance';
import { isoDate, isoMonth } from './dates';
import { dueInfo, trackingStart } from './due';
import { parseBackup } from './backup';
import { crossed } from './milestones';
import { DEFAULTS } from './wealth-maths';

const KEY = 'debt-tracker:v1';

const empty = (): AppData => ({
  version: 1,
  loans: [],
  payments: [],
  monthlyBudget: null,
  strategy: 'snowball',
  adjustments: [],
  baseline: null,
});

/** Loans saved by older versions have no "added" month; fix it now so history starts from here. */
const upgrade = (d: AppData): AppData => ({
  ...d,
  loans: d.loans.map((l) => (l.addedOn ? l : { ...l, addedOn: isoMonth() })),
});

/** The plan from today's balances, counting this month's EMI as paid if it's still due. */
function makeBaseline(d: AppData): Baseline | null {
  const active = d.loans.filter((l) => l.outstanding > 0.5);
  if (!active.length) return null;
  const month = isoMonth();
  const sims = active.map((l) => {
    const due = dueInfo(l, d.payments, isoDate());
    let balance = l.outstanding;
    if (due && !due.paidThisMonth) balance = Math.max(0, balance * (1 + monthlyRate(l.annualRate)) - l.emi);
    return { id: l.id, balance, annualRate: l.annualRate, emi: l.emi };
  });
  const emis = sum(active.map((l) => l.emi));
  const budget = d.monthlyBudget ?? sum(d.loans.map((l) => l.emi));
  const { balances } = simulate(sims, Math.max(budget, emis), 'snowball');
  return { month, balances: balances.map(Math.round), loanIds: active.map((l) => l.id) };
}

/** Until the plan's first month ends, keep it in step with loan and budget edits. */
const refreshBaseline = (d: AppData): AppData =>
  !d.baseline || d.baseline.month === isoMonth() ? { ...d, baseline: makeBaseline(d) } : d;

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const d = upgrade({ ...empty(), ...JSON.parse(raw), strategy: 'snowball' });
    return d.baseline ? d : refreshBaseline(d);
  } catch {
    return empty();
  }
}

const noWealth = (): Wealth => ({ assets: [], history: [], plan: {} });

/** Save assets and note this month's total for the net worth chart. */
const withAssets = (d: AppData, assets: Asset[]): AppData => {
  const w = d.wealth ?? noWealth();
  const month = isoMonth();
  const point = { month, assets: sum(assets.map((a) => a.value)) };
  return { ...d, wealth: { ...w, assets, history: [...w.history.filter((p) => p.month !== month), point] } };
};

export const newId = () => crypto.randomUUID();

@Injectable({ providedIn: 'root' })
export class Store {
  private readonly data = signal<AppData>(load());

  readonly key = KEY;
  /** Everything as text, for syncing */
  readonly snapshot = computed(() => JSON.stringify(this.data()));
  readonly loans = computed(() => this.data().loans);
  readonly payments = computed(() => this.data().payments);
  readonly adjustments = computed(() => this.data().adjustments);
  readonly baseline = computed(() => this.data().baseline);
  readonly checkIns = computed(() => this.data().checkIns ?? []);
  readonly assets = computed(() => this.data().wealth?.assets ?? []);
  readonly assetHistory = computed(() => this.data().wealth?.history ?? []);
  readonly wealthPlan = computed<WealthPlan>(() => this.data().wealth?.plan ?? {});
  /** The user's estimates, with starting guesses for any not entered. */
  readonly wealthSettings = computed(() => ({ ...DEFAULTS, ...this.wealthPlan() }));
  readonly totalAssets = computed(() => sum(this.assets().map((a) => a.value)));
  readonly netWorth = computed(() => this.totalAssets() - this.totalOutstanding());
  readonly simLoans = computed(() =>
    this.activeLoans().map((l) => ({ id: l.id, balance: l.outstanding, annualRate: l.annualRate, emi: l.emi })),
  );
  /** Nothing entered yet on this device */
  readonly isEmpty = computed(() => !this.loans().length && !this.assets().length);
  readonly strategy = computed(() => this.data().strategy);
  readonly activeLoans = computed(() => this.loans().filter((l) => l.outstanding > 0.5));
  readonly totalOutstanding = computed(() => sum(this.loans().map((l) => l.outstanding)));
  readonly totalPrincipal = computed(() => sum(this.loans().map((l) => l.principal)));
  readonly totalEmi = computed(() => sum(this.activeLoans().map((l) => l.emi)));
  /** EMIs of closed loans, which keep going into the snowball. */
  readonly freedEmi = computed(() => sum(this.loans().map((l) => l.emi)) - this.totalEmi());
  /** What you put towards debt each month; defaults to all EMIs, including those of closed loans. */
  readonly monthlyBudget = computed(() => this.data().monthlyBudget ?? this.totalEmi() + this.freedEmi());
  /** Loans that were just closed, for the congratulations message. */
  readonly justClosed = signal<Loan[]>([]);
  /** Milestone (% repaid) just reached, for the congratulations message. */
  readonly justReached = signal<number | null>(null);
  /** Payments added by the last "Log all", while all of them still exist. */
  private readonly batch = signal<string[]>([]);
  readonly lastBatch = computed(() => {
    const ids = new Set(this.payments().map((p) => p.id));
    return this.batch().length && this.batch().every((id) => ids.has(id)) ? this.batch() : [];
  });
  readonly budgetIsCustom = computed(() => this.data().monthlyBudget !== null);
  /** Budget used for planning: never less than the EMIs you owe. */
  readonly effectiveBudget = computed(() => Math.max(this.monthlyBudget(), this.totalEmi()));
  /** Amount above EMIs that snowballs into the smallest loan. */
  readonly extraPayment = computed(() => Math.max(0, this.monthlyBudget() - this.totalEmi()));

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data()));
      } catch {
        /* storage full or blocked */
      }
    });
  }

  private patch(fn: (d: AppData) => Partial<AppData>) {
    this.data.update((d) => ({ ...d, ...fn(d) }));
  }

  /** Call after a balance goes down. */
  private checkMilestone(before: Loan[]) {
    const pct = crossed(before, this.loans());
    if (pct !== null) this.justReached.set(pct);
  }

  saveLoan(input: Loan) {
    const before = this.loans();
    const old = before.find((l) => l.id === input.id);
    const was = old?.outstanding ?? 0;
    if (was > 0.5 && input.outstanding <= 0.5) this.justClosed.update((x) => [...x, input]);
    this.data.update((d) => {
      const old = d.loans.find((l) => l.id === input.id);
      const loan: Loan = { ...input, addedOn: old?.addedOn ?? isoMonth() };
      if (!loan.dueDay) {
        loan.dueDay = null;
        delete loan.dueFrom;
        delete loan.settledMonths;
      } else {
        loan.dueFrom = old?.dueFrom ?? trackingStart();
      }
      const change = old ? loan.outstanding - old.outstanding : 0;
      return refreshBaseline({
        ...d,
        loans: old ? d.loans.map((l) => (l.id === loan.id ? loan : l)) : [...d.loans, loan],
        adjustments: change
          ? [...d.adjustments, { id: newId(), loanId: loan.id, date: isoDate(), change }]
          : d.adjustments,
      });
    });
    // Correcting the loan amount or adding a part-paid loan isn't progress.
    if (old && old.principal === input.principal) this.checkMilestone(before);
  }

  saveAsset(asset: Asset) {
    const list = this.assets();
    const known = list.some((a) => a.id === asset.id);
    this.data.update((d) => withAssets(d, known ? list.map((a) => (a.id === asset.id ? asset : a)) : [...list, asset]));
  }

  deleteAsset(id: string) {
    this.data.update((d) => withAssets(d, this.assets().filter((a) => a.id !== id)));
  }

  /** Confirm today's value of every asset, changing the ones given. */
  confirmAssets(values: Record<string, number>) {
    const updatedOn = isoDate();
    this.data.update((d) => withAssets(d, this.assets().map((a) => ({ ...a, value: values[a.id] ?? a.value, updatedOn }))));
  }

  setWealthPlan(change: WealthPlan) {
    this.patch((d) => {
      const w = d.wealth ?? noWealth();
      return { wealth: { ...w, plan: { ...w.plan, ...change } } };
    });
  }

  /** Set a loan's balance to the lender's figure. */
  correctBalance(loanId: string, balance: number, date: string) {
    const before = this.loans();
    const loan = before.find((l) => l.id === loanId);
    if (!loan || !(balance >= 0) || balance === loan.outstanding) return;
    if (loan.outstanding > 0.5 && balance <= 0.5) this.justClosed.update((x) => [...x, loan]);
    this.data.update((d) =>
      refreshBaseline({
        ...d,
        loans: d.loans.map((l) => (l.id === loanId ? { ...l, outstanding: balance } : l)),
        adjustments: [...d.adjustments, { id: newId(), loanId, date, change: balance - loan.outstanding }],
      }),
    );
    this.checkMilestone(before);
  }

  finishCheckIn(done: CheckIn) {
    this.patch((d) => ({ checkIns: [...(d.checkIns ?? []).filter((c) => c.month !== done.month), done] }));
  }

  /** Mark a month's EMI as already paid without touching the balance, or undo that. */
  setSettled(loanId: string, month: string, settled: boolean) {
    this.data.update((d) =>
      refreshBaseline({
        ...d,
        loans: d.loans.map((l) => {
          if (l.id !== loanId) return l;
          const others = (l.settledMonths ?? []).filter((m) => m !== month);
          return { ...l, settledMonths: settled ? [...others, month] : others };
        }),
      }),
    );
  }

  /** Start comparing against a fresh plan from today's balances. */
  resetBaseline() {
    this.patch((d) => ({ baseline: makeBaseline(d) }));
  }

  deleteLoan(id: string) {
    this.data.update((d) =>
      refreshBaseline({
        ...d,
        loans: d.loans.filter((l) => l.id !== id),
        payments: d.payments.filter((p) => p.loanId !== id),
        adjustments: d.adjustments.filter((a) => a.loanId !== id),
      }),
    );
  }

  /** Record a payment and reduce the loan's outstanding by its principal portion. */
  logPayment(loanId: string, date: string, amount: number, kind: Payment['kind']) {
    const before = this.loans();
    const loan = before.find((l) => l.id === loanId);
    if (!loan || amount <= 0) return;
    const interest = kind === 'emi' ? Math.min(amount, loan.outstanding * monthlyRate(loan.annualRate)) : 0;
    const principal = Math.min(loan.outstanding, amount - interest);
    if (loan.outstanding > 0.5 && loan.outstanding - principal <= 0.5) this.justClosed.update((x) => [...x, loan]);
    const payment: Payment = { id: newId(), loanId, date, amount, kind, interest, principal, emi: loan.emi };
    this.patch((d) => ({
      payments: [...d.payments, payment],
      loans: d.loans.map((l) => (l.id === loanId ? { ...l, outstanding: Math.max(0, l.outstanding - principal) } : l)),
    }));
    this.checkMilestone(before);
  }

  /** Log one EMI for several loans, so they can be undone together. */
  logEmis(items: { loanId: string; amount: number }[], date: string) {
    const before = this.payments().length;
    for (const i of items) this.logPayment(i.loanId, date, i.amount, 'emi');
    this.batch.set(this.payments().slice(before).map((p) => p.id));
  }

  undoBatch() {
    for (const id of this.lastBatch()) this.deletePayment(id);
    this.batch.set([]);
  }

  /** Undo a payment: delete it and add its principal back to the loan. */
  deletePayment(id: string) {
    const p = this.payments().find((x) => x.id === id);
    if (!p) return;
    this.patch((d) => ({
      payments: d.payments.filter((x) => x.id !== id),
      loans: d.loans.map((l) => (l.id === p.loanId ? { ...l, outstanding: l.outstanding + p.principal } : l)),
    }));
  }

  setBudget(budget: number | null) {
    this.data.update((d) => refreshBaseline({ ...d, monthlyBudget: budget }));
  }

  setStrategy(strategy: Strategy) {
    this.patch(() => ({ strategy }));
  }

  /** Read again after another tab changed the saved data. */
  reload() {
    this.data.set(load());
  }

  exportJson(): string {
    return JSON.stringify(this.data(), null, 2);
  }

  /** Replace everything with a backup already checked by parseBackup. */
  restore(parsed: ReturnType<typeof parseBackup>) {
    this.batch.set([]);
    const d = upgrade({ ...empty(), ...parsed });
    this.data.set(d.baseline ? d : refreshBaseline(d));
  }
}
