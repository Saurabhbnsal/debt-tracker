import { Component, computed, inject, signal } from '@angular/core';
import { Store } from './store';
import { durationLabel, inr, monthLabel, simulate } from './finance';

@Component({
  selector: 'app-pay-more',
  template: `
    <section class="card">
      <h2>What if I pay more?</h2>
      <div class="due-row">
        <div><strong class="mid">+{{ inr(extra()) }}</strong><span class="muted small">a month, on top of {{ inr(store.effectiveBudget()) }}</span></div>
        <div><strong class="mid">{{ after().months === null ? 'Never' : monthLabel(after().months!) }}</strong><span class="muted small">debt free</span></div>
      </div>
      <input class="slider" type="range" min="0" max="20000" step="1000" aria-label="Extra payment each month" [attr.aria-valuetext]="inr(extra())" [value]="extra()" (input)="extra.set(+$any($event.target).value)" />
      <div class="axis"><span>₹0</span><span>₹20,000</span></div>
      @if (extra() > 0) {
        @if (before().months !== null && after().months !== null) {
          <p class="good">{{ monthsSaved() > 0 ? durationLabel(monthsSaved()) + ' sooner' : 'Same month' }} · saves {{ inr(before().totalInterest - after().totalInterest) }} interest</p>
        } @else if (after().months !== null) {
          <p class="good">Your loans would now close.</p>
        }
        <button class="ghost apply" (click)="apply()">Plan with {{ inr(store.effectiveBudget() + extra()) }} a month</button>
      } @else {
        <p class="hint">Drag to try an amount. Nothing changes until you choose to use it.</p>
      }
    </section>
  `,
})
export class PayMore {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly durationLabel = durationLabel;
  protected readonly monthLabel = monthLabel;
  readonly extra = signal(0);

  private readonly loans = computed(() =>
    this.store.activeLoans().map((l) => ({ id: l.id, balance: l.outstanding, annualRate: l.annualRate, emi: l.emi })),
  );
  readonly before = computed(() => simulate(this.loans(), this.store.effectiveBudget(), 'snowball'));
  readonly after = computed(() => simulate(this.loans(), this.store.effectiveBudget() + this.extra(), 'snowball'));
  readonly monthsSaved = computed(() => (this.before().months ?? 0) - (this.after().months ?? 0));

  apply() {
    this.store.setBudget(this.store.effectiveBudget() + this.extra());
    this.extra.set(0);
  }
}
