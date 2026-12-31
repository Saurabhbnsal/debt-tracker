import { Component, computed, inject } from '@angular/core';
import { Store } from './store';
import { Ui } from './ui';
import { DueCard } from './due-card';
import { CheckInFlow } from './check-in';
import { checkInDue } from './review';
import { BalanceChart } from './balance-chart';
import { durationLabel, inr, monthLabel, simulate } from './finance';
import { isoMonth, ymLabel } from './dates';
import { buildHistory, latestGap } from './history';
import { buildMilestones, repaidPct } from './milestones';

@Component({
  selector: 'app-home',
  imports: [BalanceChart, CheckInFlow, DueCard],
  template: `
    @if (ui.checkingIn()) {
      <app-check-in />
    } @else if (!store.loans().length) {
      <section class="card empty">
        <h2>Welcome</h2>
        <p>Add your first loan to see when you'll be debt free.</p>
        <button class="primary" (click)="ui.openForm(null)">+ Add loan</button>
      </section>
    } @else {
      <section class="card headline">
        @if (store.activeLoans().length) {
          <span class="muted">Debt free by</span>
          <strong class="date">{{ plan().months === null ? 'Never at this pace' : monthLabel(plan().months!) }}</strong>
          @if (plan().months !== null) { <span class="muted small">{{ durationLabel(plan().months) }} to go</span> }
        } @else {
          <span class="muted">All loans closed</span>
          <strong class="date">Debt free!</strong>
        }
        <div class="progress"><div [style.width.%]="repaidPct()"></div></div>
        <div class="axis"><span>{{ repaidPct() }}% repaid</span><span>{{ inr(store.totalPrincipal()) }} borrowed</span></div>
        @if (milestone(); as m) { <p class="hint next-mark">{{ inr(m.toGo) }} more to reach {{ m.pct }}% repaid</p> }
        <dl class="stats three">
          <div><dt>Outstanding</dt><dd>{{ inr(store.totalOutstanding()) }}</dd></div>
          <div><dt>Monthly EMIs</dt><dd>{{ inr(store.totalEmi()) }}</dd></div>
          <div><dt>Interest left</dt><dd>{{ plan().months === null ? '—' : inr(plan().totalInterest) }}</dd></div>
        </dl>
      </section>

      @if (checkInDue()) {
        <section class="card">
          <h2>Monthly check-in</h2>
          <p class="muted small">{{ store.activeLoans().length ? 'Match your balances with your lenders, see how last month went and plan this one. About 2 minutes.' : 'Update the value of what you own.' }}</p>
          <button class="primary wide-btn" (click)="ui.startCheckIn()">Start {{ ymLabel(now) }} check-in</button>
        </section>
      }

      <app-due-card />

      <app-balance-chart />

      @if (next(); as n) {
        <button class="card nav-card" (click)="ui.go('plan')">
          <span><span class="muted small">Next loan to close</span><strong>{{ n.name }}</strong><span class="muted small">{{ inr(n.balance) }} left · {{ monthLabel(n.month) }}</span></span>
          <span class="chev" aria-hidden="true">›</span>
        </button>
      }
      <button class="card nav-card" (click)="ui.go('wealth')">
        <span>
          <span class="muted small">Net worth</span>
          @if (store.assets().length) {
            <strong>{{ inr(store.netWorth()) }}</strong>
            <span class="muted small">{{ inr(store.totalAssets()) }} owned</span>
          } @else {
            <strong>Add what you own</strong>
            <span class="muted small">Savings, PF, funds, gold or property</span>
          }
        </span>
        <span class="chev" aria-hidden="true">›</span>
      </button>
      <button class="card nav-card" (click)="ui.go('progress')">
        <span>
          <span class="muted small">Against your plan</span>
          @if (gap(); as g) {
            <strong>{{ g.amount < 1 ? 'On plan' : inr(g.amount) + (g.ahead ? ' ahead' : ' behind') }}</strong>
            <span class="muted small">At the end of {{ ymLabel(g.month) }}</span>
          } @else {
            <strong>Starts after this month</strong>
            <span class="muted small">Log your EMIs to see if you're ahead</span>
          }
        </span>
        <span class="chev" aria-hidden="true">›</span>
      </button>
    }
  `,
})
export class Home {
  protected readonly store = inject(Store);
  protected readonly ui = inject(Ui);
  protected readonly inr = inr;
  protected readonly durationLabel = durationLabel;
  protected readonly monthLabel = monthLabel;
  protected readonly ymLabel = ymLabel;

  protected readonly now = isoMonth();
  readonly checkInDue = computed(() => checkInDue(this.store.loans(), this.store.checkIns(), this.now, this.store.assets()));

  readonly plan = computed(() =>
    simulate(
      this.store.activeLoans().map((l) => ({ id: l.id, balance: l.outstanding, annualRate: l.annualRate, emi: l.emi })),
      this.store.effectiveBudget(),
      'snowball',
    ),
  );
  readonly repaidPct = computed(() => repaidPct(this.store.loans()));
  /** The next one to reach; the last stretch to debt free is already the headline. */
  readonly milestone = computed(() =>
    buildMilestones(this.store.loans(), this.store.payments(), this.store.adjustments(), this.store.effectiveBudget()).find(
      (m) => !m.reached && m.pct < 100,
    ),
  );
  readonly next = computed(() => {
    const close = this.plan().closeMonth;
    return this.store
      .activeLoans()
      .flatMap((l) => (close[l.id] ? [{ name: l.name, balance: l.outstanding, month: close[l.id]! }] : []))
      .sort((a, b) => a.month - b.month)
      .at(0);
  });
  readonly gap = computed(() =>
    latestGap(buildHistory(this.store.loans(), this.store.payments(), this.store.adjustments(), this.store.baseline())),
  );
}
