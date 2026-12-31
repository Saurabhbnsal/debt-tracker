import { Component, computed, inject, signal } from '@angular/core';
import { Store } from './store';
import { inr, sum } from './finance';
import { addMonths, dayLabel, isoMonth, monthsBetween, ymLabel } from './dates';
import { Yearly } from './yearly';
import { MilestoneCard } from './milestone-card';
import { buildHistory, closedLoans, latestGap, planAt, totalDrop } from './history';

const W = 320;
const LOOKAHEAD = 6;

@Component({
  selector: 'app-progress',
  imports: [MilestoneCard, Yearly],
  template: `
    @if (!store.loans().length) {
      <div class="card empty"><p>Add a loan to start tracking your progress.</p></div>
    } @else {
      <section class="card hero">
        @if (gap(); as g) {
          <span class="muted">At the end of {{ ymLabel(g.month) }}</span>
          <strong class="big">{{ g.amount < 1 ? 'On plan' : inr(g.amount) }}</strong>
          @if (g.amount >= 1) { <span>{{ g.ahead ? 'ahead of your plan' : 'behind your plan' }}</span> }
        } @else {
          <span class="muted">Actual vs plan</span>
          <strong>First comparison after {{ ymLabel(store.baseline()?.month ?? now) }} ends</strong>
          <span class="muted small">Log your EMIs and this will show if you're ahead or behind.</span>
        }
      </section>

      <app-milestone-card />

      <section class="card">
        <h2>Actual balance vs plan</h2>
        @if (drop(); as d) { <p class="good drop">Down {{ inr(d.amount) }} since {{ ymLabel(d.since) }}</p> }
        <div class="readout" aria-live="polite">
          <strong>{{ shown().label }}</strong>
          @if (shown().actual !== null) { <span>Actual {{ inr(shown().actual!) }}</span> }
          @if (shown().plan !== null) { <span class="muted">Plan {{ inr(shown().plan!) }}</span> }
        </div>
        <svg class="chart tap" viewBox="0 0 320 150" preserveAspectRatio="none" role="img" aria-label="Actual balance compared with plan. Values are in the table below." (pointerdown)="pick($event)" (pointermove)="pick($event)">
          <polyline class="mark" points="0,145 320,145" />
          <polyline class="cursor" [attr.points]="cursor()" />
          <polyline class="base" [attr.points]="planLine()" />
          <polyline class="line" [attr.points]="actualLine()" />
        </svg>
        <div class="axis"><span>{{ ymLabel(first()) }}</span><span>{{ ymLabel(last()) }}</span></div>
        <div class="legend">
          <span><i class="sw line"></i>Actual</span>
          <span><i class="sw base"></i>Plan</span>
          <span class="muted">Tap the chart for a month</span>
        </div>
        @if (stale()) {
          <p class="warn">Your loans have changed since this plan was saved. Update it to compare fairly.</p>
        }
        @if (store.activeLoans().length && store.baseline()?.month !== now) {
          <button class="ghost sm" (click)="resetPlan()">Restart plan from today</button>
        }
      </section>

      <section class="card">
        <h2>Paid so far</h2>
        <dl class="stats two">
          <div><dt>Total paid</dt><dd>{{ inr(totals().paid) }}</dd></div>
          <div><dt>Balance reduced by</dt><dd>{{ inr(totals().principal) }}</dd></div>
          <div><dt>Interest paid</dt><dd>{{ inr(totals().interest) }}</dd></div>
          <div><dt>Of which prepayments</dt><dd>{{ inr(totals().extra) }}</dd></div>
        </dl>
        <p class="hint">Counts only payments logged in this app.</p>
      </section>

      <app-yearly />

      <section class="card">
        <h2>Loans closed</h2>
        @if (closed().length) {
          <ul class="payments">
            @for (c of closed(); track c.id) {
              <li><strong>✓ {{ c.name }}</strong><span class="muted small">{{ c.date ? dayLabel(c.date) + ' ' + c.date.slice(0, 4) : '' }}</span></li>
            }
          </ul>
        } @else {
          <p class="hint">None yet. Each loan you close will show here with its date.</p>
        }
      </section>

      @if (checkIns().length) {
        <section class="card">
          <h2>Monthly check-ins</h2>
          <ul class="payments">
            @for (c of checkIns(); track c.month) {
              <li><div><strong>✓ {{ ymLabel(c.month) }}</strong><span class="muted small">{{ inr(c.extra) }} extra a month</span></div><span>{{ inr(c.outstanding) }} left</span></li>
            }
          </ul>
        </section>
      }

      <section class="card">
        <h2>Month by month</h2>
        <table class="history">
          <thead><tr><th>Month</th><th>Paid</th><th>Balance</th><th>Plan</th></tr></thead>
          <tbody>
            @for (p of rows(); track p.month) {
              <tr><td>{{ ymLabel(p.month) }}</td><td>{{ inr(p.paid) }}</td><td>{{ inr(p.balance) }}</td><td>{{ p.plan === null ? '–' : inr(p.plan) }}</td></tr>
            }
          </tbody>
        </table>
      </section>
    }
  `,
})
export class Progress {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly ymLabel = ymLabel;
  protected readonly dayLabel = dayLabel;
  protected readonly now = isoMonth();

  readonly points = computed(() =>
    buildHistory(this.store.loans(), this.store.payments(), this.store.adjustments(), this.store.baseline(), this.now),
  );
  readonly checkIns = computed(() => [...this.store.checkIns()].sort((a, b) => b.month.localeCompare(a.month)));
  readonly drop = computed(() => totalDrop(this.points()));
  readonly rows = computed(() => [...this.points()].reverse());
  readonly closed = computed(() => closedLoans(this.store.loans(), this.store.payments(), this.store.adjustments()));

  readonly totals = computed(() => {
    const ps = this.store.payments();
    return {
      paid: sum(ps.map((p) => p.amount)),
      interest: sum(ps.map((p) => p.interest)),
      principal: sum(ps.map((p) => p.principal)),
      extra: sum(ps.filter((p) => p.kind === 'prepayment').map((p) => p.amount)),
    };
  });

  readonly gap = computed(() => latestGap(this.points(), this.now));

  readonly stale = computed(() => {
    const b = this.store.baseline();
    if (!b || b.month === this.now) return false;
    const ids = new Set(this.store.loans().map((l) => l.id));
    return this.store.activeLoans().some((l) => !b.loanIds.includes(l.id)) || b.loanIds.some((id) => !ids.has(id));
  });

  // ---- chart ----
  readonly first = computed(() => this.points()[0]?.month ?? this.now);
  readonly last = computed(() => addMonths(this.now, LOOKAHEAD));
  private readonly span = computed(() => monthsBetween(this.first(), this.last()));
  private readonly months = computed(() => Array.from({ length: this.span() + 1 }, (_, i) => addMonths(this.first(), i)));
  private readonly peak = computed(() =>
    Math.max(1, ...this.points().map((p) => p.balance), ...this.months().map((m) => planAt(this.store.baseline(), m) ?? 0)),
  );
  private readonly picked = signal<string | null>(null);

  private x = (month: string) => (monthsBetween(this.first(), month) / this.span()) * W;
  private xy = (month: string, v: number) => `${this.x(month).toFixed(1)},${(145 - (v / this.peak()) * 140).toFixed(1)}`;

  readonly actualLine = computed(() => {
    const pts = this.points().map((p) => this.xy(p.month, p.balance));
    // One month of history would be an invisible dot, so draw a short dash.
    if (pts.length === 1) pts.push(`6,${pts[0].split(',')[1]}`);
    return pts.join(' ');
  });
  readonly planLine = computed(() =>
    this.months()
      .flatMap((m) => {
        const v = planAt(this.store.baseline(), m);
        return v === null ? [] : [this.xy(m, v)];
      })
      .join(' '),
  );
  readonly shown = computed(() => {
    const month = this.picked() ?? this.now;
    return {
      month,
      label: month === this.now ? 'Today' : ymLabel(month),
      actual: this.points().find((p) => p.month === month)?.balance ?? null,
      plan: planAt(this.store.baseline(), month),
    };
  });
  readonly cursor = computed(() => {
    const x = this.x(this.shown().month).toFixed(1);
    return `${x},5 ${x},145`;
  });

  pick(ev: PointerEvent) {
    const box = (ev.currentTarget as Element).getBoundingClientRect();
    const i = Math.round(((ev.clientX - box.left) / box.width) * this.span());
    this.picked.set(this.months()[Math.min(this.span(), Math.max(0, i))]);
  }

  resetPlan() {
    if (confirm('Replace the saved plan with a new one from today’s balances?')) this.store.resetBaseline();
  }
}
