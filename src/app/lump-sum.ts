import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Store } from './store';
import { compareLumpSum, durationLabel, inr, monthLabel } from './finance';

@Component({
  selector: 'app-lump-sum',
  imports: [FormsModule],
  template: `
    <section class="card">
      <h2>Got a lump sum?</h2>
      <p class="muted small">Enter a bonus or extra cash to see which loan to put it on. This is only a calculator; it doesn't change your loans.</p>
      <label class="budget">
        <span>₹</span>
        <input type="number" inputmode="decimal" min="0" step="1000" placeholder="50000" aria-label="Lump sum amount" [ngModel]="amount()" (ngModelChange)="amount.set($event)" />
      </label>
      @if (value() > 0) {
        @if (value() >= store.totalOutstanding()) {
          <p class="good">This clears all your loans today{{ leftover() >= 1 ? ', with ' + inr(leftover()) + ' left over' : '' }}.</p>
        } @else {
          <ul class="options">
            @for (o of options(); track o.id; let first = $first) {
              <li [class.on]="first && canRank()">
                <div class="due-row">
                  <div>
                    <strong>{{ o.name }}</strong>
                    <span class="muted small">{{ o.rate }}% · {{ o.closesLoan ? 'closes this loan' : inr(o.balance - o.used) + ' left' }}</span>
                  </div>
                  @if (first && canRank()) { <div><span class="tag">Saves most interest</span></div> }
                </div>
                @if (o.interestSaved !== null) {
                  <div class="small">Saves <strong>{{ inr(o.interestSaved) }}</strong> interest · {{ o.monthsSaved! > 0 ? durationLabel(o.monthsSaved) + ' sooner' : 'same debt-free month' }}@if (o.months) { ({{ monthLabel(o.months) }}) }</div>
                } @else {
                  <div class="small">{{ o.months === null ? 'Your loans still never close at this budget.' : 'Your loans would now close by ' + monthLabel(o.months) + '.' }}</div>
                }
                @if (o.spill >= 1) { <div class="muted small">The other {{ inr(o.spill) }} goes to your next smallest loan.</div> }
              </li>
            }
          </ul>
          <p class="hint">Assumes you keep paying {{ inr(store.effectiveBudget()) }} a month. Prepayment charges aren't included, so check with your lender first.</p>
        }
      }
    </section>
  `,
})
export class LumpSum {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly durationLabel = durationLabel;
  protected readonly monthLabel = monthLabel;

  readonly amount = signal<number | null>(null);
  readonly value = computed(() => Math.max(0, Number(this.amount()) || 0));
  readonly leftover = computed(() => this.value() - this.store.totalOutstanding());

  readonly options = computed(() => {
    const loans = this.store.activeLoans();
    return compareLumpSum(
      loans.map((l) => ({ id: l.id, balance: l.outstanding, annualRate: l.annualRate, emi: l.emi })),
      this.store.effectiveBudget(),
      this.value(),
    ).map((o) => {
      const l = loans.find((x) => x.id === o.id)!;
      return { ...o, name: l.name, rate: l.annualRate, balance: l.outstanding };
    });
  });

  /** Only name a winner when it's really ahead of the others. */
  readonly canRank = computed(() => {
    const [a, b] = this.options();
    return !!b && a.interestSaved !== null && a.interestSaved - (b.interestSaved ?? 0) >= 1;
  });
}
