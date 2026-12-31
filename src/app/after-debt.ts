import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Store } from './store';
import { inr, inrShort, monthLabel } from './finance';
import { FREED_SHARE, inTodaysMoney, project } from './wealth-maths';
import type { WealthPlan } from './models';

const OPTIONS: { id: NonNullable<WealthPlan['freed']>; label: string; about: string }[] = [
  { id: 'loans', label: 'Next loan', about: 'Your snowball: invest only once debt free' },
  { id: 'split', label: 'Half and half', about: 'Half to the next loan, half invested' },
  { id: 'invest', label: 'Invest it', about: 'Each freed EMI is invested straight away' },
];

@Component({
  selector: 'app-after-debt',
  imports: [FormsModule],
  template: `
    @if (!store.loans().length) {
      <section class="card empty"><p>Add your loans to see what their EMIs could become once they're repaid.</p></section>
    } @else {
      <section class="card hero">
        <span class="muted">Your EMIs could become</span>
        <strong class="big">{{ inrShort(picked().value) }}</strong>
        <span>in {{ plan().years }} years, or {{ inrShort(picked().today) }} in today's money</span>
        <p class="hint">You'd put in {{ inrShort(picked().invested) }}. The rest is growth at {{ plan().returnPct }}% a year, which is a guess and not guaranteed.</p>
      </section>

      <section class="card">
        <h2>When a loan closes, its EMI goes to</h2>
        <ul class="options">
          @for (o of options(); track o.id) {
            <li [class.on]="o.id === plan().freed">
              <button class="asset" [attr.aria-pressed]="o.id === plan().freed" (click)="store.setWealthPlan({ freed: o.id })">
                <span class="col"><strong>{{ o.label }}</strong><span class="muted small">{{ o.about }}</span></span>
                <span class="col right"><strong>{{ inrShort(o.value) }}</strong><span class="muted small">{{ o.debtFree === null ? 'Not debt free in ' + plan().years + ' yr' : o.debtFree === 0 ? 'Debt free' : 'Debt free ' + monthLabel(o.debtFree) }}</span></span>
              </button>
            </li>
          }
        </ul>
        <p class="hint">Paying a loan early saves its interest for certain. Investing might earn more or less. This choice is used in your retirement estimate; your Plan tab stays on snowball.</p>
      </section>

      <section class="card">
        <h2>Change the numbers</h2>
        <div class="form"><div class="grid">
          <label>Invest each month once debt free (₹)
            <input type="number" inputmode="decimal" min="0" step="1000" [ngModel]="afterDebt()" (ngModelChange)="set({ investMonthly: $event })" />
            @if (store.wealthPlan().investMonthly != null) { <button type="button" class="link" (click)="store.setWealthPlan({ investMonthly: null })">Use my full monthly amount, {{ inr(store.effectiveBudget()) }}</button> }
            @else { <small>All of what you now pay towards loans.</small> }
          </label>
          <label>Expected return (% a year)
            <input type="number" inputmode="decimal" min="0" max="30" step="0.5" [ngModel]="plan().returnPct" (ngModelChange)="set({ returnPct: $event })" />
          </label>
        </div></div>
        <div class="chips">
          @for (y of [5, 10, 15, 20, 25]; track y) { <button class="chip" [class.on]="plan().years === y" (click)="store.setWealthPlan({ years: y })">{{ y }} yr</button> }
        </div>
        <p class="hint">Counted from today, with prices rising {{ plan().inflationPct }}% a year. Leaves out taxes, fund charges and your other investments.</p>
      </section>
    }
  `,
})
export class AfterDebt {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly inrShort = inrShort;
  protected readonly monthLabel = monthLabel;
  protected readonly plan = this.store.wealthSettings;
  readonly afterDebt = computed(() => this.store.wealthPlan().investMonthly ?? Math.round(this.store.effectiveBudget()));

  readonly options = computed(() => {
    const p = this.plan();
    const months = p.years * 12;
    return OPTIONS.map((o) => {
      const r = project({
        loans: this.store.simLoans(),
        budget: this.store.effectiveBudget(),
        freedShare: FREED_SHARE[o.id],
        afterDebt: this.afterDebt(),
        start: 0,
        monthly: 0,
        returnPct: p.returnPct,
        months,
      });
      const value = r.values[months];
      return { ...o, debtFree: r.debtFree, invested: r.invested, value, today: inTodaysMoney(value, p.inflationPct, months) };
    });
  });
  readonly picked = computed(() => this.options().find((o) => o.id === this.plan().freed)!);

  /** An emptied box keeps the last number, so it doesn't jump while typing. */
  set(change: Partial<Record<keyof WealthPlan, number | null>>) {
    if (Object.values(change).every((v) => typeof v === 'number' && v >= 0)) this.store.setWealthPlan(change as Partial<WealthPlan>);
  }
}
