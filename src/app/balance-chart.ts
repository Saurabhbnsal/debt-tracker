import { Component, computed, inject, signal } from '@angular/core';
import { Store } from './store';
import { inr, simulate } from './finance';
import { addMonths, isoMonth, ymLabel } from './dates';
import { buildHistory, totalDrop } from './history';

/** Bars on screen, and the most of them that can be past months. */
const BARS = 12;
const MAX_PAST = 8;

interface Bar {
  month: string;
  balance: number;
  expected: boolean;
}

@Component({
  selector: 'app-balance-chart',
  template: `
    @if (bars().length > 1) {
      <section class="card">
        <h2>Balance month by month</h2>
        @if (drop(); as d) {
          <p class="good drop">Down {{ inr(d.amount) }} since {{ ymLabel(d.since) }}</p>
        }
        <div class="readout" aria-live="polite">
          <strong>{{ shown().month === now ? 'Today' : ymLabel(shown().month) }}</strong>
          <span>{{ inr(shown().balance) }}{{ shown().expected ? ' expected' : ' left' }}</span>
          @if (change(); as c) {
            <span class="muted">{{ inr(c.amount) }} {{ c.less ? 'less' : 'more' }} than {{ ymLabel(c.month) }}</span>
          }
        </div>
        <div class="bars">
          @for (b of bars(); track b.month) {
            <button [class.on]="b.month === shown().month" [attr.aria-pressed]="b.month === shown().month" [attr.aria-label]="ymLabel(b.month) + ', ' + inr(b.balance) + (b.expected ? ' expected' : ' left')" (click)="picked.set(b.month)">
              <span class="plot"><i [class.expected]="b.expected" [style.height.%]="(b.balance / peak()) * 100"></i></span>
              <span class="tag-month">{{ ymLabel(b.month).slice(0, 3) }}</span>
            </button>
          }
        </div>
        <div class="legend">
          <span><i class="sw box"></i>Actual</span>
          @if (hasExpected()) { <span><i class="sw box expected"></i>Expected on your plan</span> }
        </div>
      </section>
    }
  `,
})
export class BalanceChart {
  private readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly ymLabel = ymLabel;
  protected readonly now = isoMonth();
  protected readonly picked = signal<string | null>(null);

  private readonly history = computed(() =>
    buildHistory(this.store.loans(), this.store.payments(), this.store.adjustments(), null, this.now),
  );
  /** Real progress only; expected months don't count. */
  readonly drop = computed(() => totalDrop(this.history()));
  readonly bars = computed<Bar[]>(() => {
    const past = this.history()
      .slice(-MAX_PAST)
      .map((p) => ({ month: p.month, balance: p.balance, expected: false }));
    const loans = this.store.activeLoans().map((l) => ({ id: l.id, balance: l.outstanding, annualRate: l.annualRate, emi: l.emi }));
    if (!loans.length) return past;
    // balances[0] is today, already shown as this month's bar
    const ahead = simulate(loans, this.store.effectiveBudget(), 'snowball')
      .balances.slice(1, 1 + BARS - past.length)
      .map((balance, i) => ({ month: addMonths(this.now, i + 1), balance, expected: true }));
    return [...past, ...ahead];
  });
  readonly peak = computed(() => Math.max(1, ...this.bars().map((b) => b.balance)));
  readonly hasExpected = computed(() => this.bars().some((b) => b.expected));

  private readonly index = computed(() => {
    const at = (m: string | null) => this.bars().findIndex((b) => b.month === m);
    const i = at(this.picked());
    return i >= 0 ? i : at(this.now);
  });
  readonly shown = computed(() => this.bars()[this.index()]);
  readonly change = computed(() => {
    const prev = this.bars()[this.index() - 1];
    if (!prev) return null;
    const diff = prev.balance - this.shown().balance;
    return Math.abs(diff) < 1 ? null : { amount: Math.abs(diff), less: diff > 0, month: prev.month };
  });
}
