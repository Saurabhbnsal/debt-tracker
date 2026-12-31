import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Store } from './store';
import { inr, inrShort, monthLabel, sum } from './finance';
import { FREED_SHARE, project, retirement } from './wealth-maths';
import type { WealthPlan } from './models';

@Component({
  selector: 'app-retirement',
  imports: [FormsModule],
  template: `
    @if (problem(); as p) {
      <section class="card hero"><span class="muted">Your retirement number</span><p>{{ p }}</p></section>
    } @else {
      @if (result(); as r) {
        <section class="card hero">
          <span class="muted">To retire at {{ s().retireAge }} you'd need about</span>
          <strong class="big">{{ inrShort(r.need) }}</strong>
          <span>in today's money</span>
          <span class="muted small">That's {{ inrShort(r.needThen) }} in actual rupees by then</span>
        </section>
        <section class="card">
          <h2>Are you on course?</h2>
          <div class="progress"><div [style.width.%]="pct()"></div></div>
          <div class="axis"><span>On course for {{ inrShort(r.have) }}</span><span>{{ pct() }}%</span></div>
          @if (r.gap < 1) {
            <p class="good">Yes, at these estimates.</p>
          } @else if (r.extraMonthly !== null) {
            <p class="hint">To close the gap, invest about <strong>{{ inrShort(r.extraMonthly) }}</strong> more a month from now until {{ s().retireAge }}. Starting later, such as after your loans are repaid, means a higher amount.</p>
          } @else {
            <p class="hint">You're {{ inrShort(r.gap) }} short at these estimates.</p>
          }
          <dl class="stats two">
            <div><dt>Earliest you could stop</dt><dd>{{ r.earliest === null ? 'Not on this path' : r.earliest === 0 ? 'Now' : 'Age ' + ageAt(r.earliest) + ' · ' + monthLabel(r.earliest) }}</dd></div>
            <div><dt>Saved for it today</dt><dd>{{ inr(saved()) }}</dd></div>
          </dl>
        </section>
      }
    }

    <section class="card">
      <h2>About you</h2>
      <div class="form"><div class="grid">
        <label>Your age<input type="number" inputmode="numeric" min="18" max="100" [ngModel]="age()" (ngModelChange)="setAge($event)" /></label>
        <label>Retire at<input type="number" inputmode="numeric" min="30" max="80" [ngModel]="s().retireAge" (ngModelChange)="set({ retireAge: $event })" /></label>
        <label class="wide">Monthly spending in retirement, at today's prices (₹)
          <input type="number" inputmode="decimal" min="0" step="1000" [ngModel]="store.wealthPlan().spend" (ngModelChange)="set({ spend: $event })" placeholder="e.g. 50000" />
          <small>Leave out EMIs. Include health costs.</small>
        </label>
      </div></div>
      <details>
        <summary>Estimates used</summary>
        <div class="form"><div class="grid">
          <label>Return until you retire (% a year)<input type="number" inputmode="decimal" min="0" max="30" step="0.5" [ngModel]="s().returnPct" (ngModelChange)="set({ returnPct: $event })" /></label>
          <label>Return after you retire (% a year)<input type="number" inputmode="decimal" min="0" max="30" step="0.5" [ngModel]="s().laterReturnPct" (ngModelChange)="set({ laterReturnPct: $event })" /></label>
          <label>Price rise (% a year)<input type="number" inputmode="decimal" min="0" max="20" step="0.5" [ngModel]="s().inflationPct" (ngModelChange)="set({ inflationPct: $event })" /></label>
          <label>Money should last until age<input type="number" inputmode="numeric" min="60" max="110" [ngModel]="s().liveTo" (ngModelChange)="set({ liveTo: $event })" /></label>
        </div></div>
      </details>
    </section>

    <section class="card">
      <h2>What's counted</h2>
      <ul class="payments">
        <li><span>Saved so far</span><strong>{{ inr(saved()) }}</strong></li>
        <li><span>Added each month now</span><strong>{{ inr(monthly()) }}</strong></li>
        @if (store.loans().length) { <li><span>Added each month once debt free</span><strong>{{ inr(afterDebt()) }}</strong></li> }
      </ul>
      <p class="hint">Only what you ticked "Count towards retirement". It assumes these amounts never rise and leaves out tax and pensions. It's a rough guide, not financial advice.</p>
    </section>
  `,
})
export class Retirement {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly inrShort = inrShort;
  protected readonly monthLabel = monthLabel;
  protected readonly s = this.store.wealthSettings;
  private readonly year = new Date().getFullYear();

  readonly age = computed(() => {
    const y = this.store.wealthPlan().birthYear;
    return y == null ? null : this.year - y;
  });
  private readonly counted = computed(() => this.store.assets().filter((a) => a.retire));
  readonly saved = computed(() => sum(this.counted().map((a) => a.value)));
  readonly monthly = computed(() => sum(this.counted().map((a) => a.monthly)));
  readonly afterDebt = computed(() =>
    this.store.loans().length ? (this.store.wealthPlan().investMonthly ?? Math.round(this.store.effectiveBudget())) : 0,
  );

  readonly problem = computed(() => {
    const age = this.age();
    const s = this.s();
    if (age === null || !(this.store.wealthPlan().spend! > 0)) return 'Enter your age and monthly spending below to see it.';
    if (s.retireAge < age) return 'Your retirement age needs to be your current age or later.';
    if (s.liveTo <= s.retireAge) return 'The age your money should last until needs to be after you retire.';
    return null;
  });
  readonly result = computed(() => {
    const age = this.age();
    if (this.problem() || age === null) return null;
    const s = this.s();
    const { values } = project({
      loans: this.store.simLoans(),
      budget: this.store.effectiveBudget(),
      freedShare: FREED_SHARE[s.freed],
      afterDebt: this.afterDebt(),
      start: this.saved(),
      monthly: this.monthly(),
      returnPct: s.returnPct,
      months: (s.liveTo - age) * 12,
    });
    return retirement({ ...s, age, spend: this.store.wealthPlan().spend!, values });
  });
  readonly pct = computed(() => {
    const r = this.result();
    return r && r.need > 0 ? Math.floor(Math.min(100, (r.have / r.need) * 100)) : 0;
  });
  ageAt = (months: number) => this.age()! + Math.floor(months / 12);

  setAge(v: number | null) {
    if (typeof v === 'number' && v >= 18 && v <= 100) this.store.setWealthPlan({ birthYear: this.year - Math.round(v) });
  }
  /** An emptied box keeps the last number, so it doesn't jump while typing. */
  set(change: Partial<Record<keyof WealthPlan, number | null>>) {
    if (Object.values(change).every((v) => typeof v === 'number' && v >= 0 && v < 1e10)) this.store.setWealthPlan(change as Partial<WealthPlan>);
  }
}
