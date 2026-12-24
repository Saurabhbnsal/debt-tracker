import { Component, computed, inject, signal } from '@angular/core';
import { Store } from './store';
import { inr, sum } from './finance';
import { isoDate } from './dates';

/** Starting year of the April to March financial year a date falls in. */
export const fyOf = (iso: string) => Number(iso.slice(0, 4)) - (iso.slice(5, 7) < '04' ? 1 : 0);
const fyLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, '0')}`;

@Component({
  selector: 'app-yearly',
  template: `
    <section class="card">
      <h2>Yearly summary</h2>
      <div class="chips">
        @for (y of years(); track y) {
          <button class="chip" [class.on]="y === year()" [attr.aria-pressed]="y === year()" (click)="picked.set(y)">{{ fyLabel(y) }}</button>
        }
      </div>
      @if (rows().length) {
        <table class="history">
          <thead><tr><th>Apr {{ year() }} – Mar {{ year() + 1 }}</th><th>Interest</th><th>Principal</th></tr></thead>
          <tbody>
            @for (r of rows(); track r.id) {
              <tr><td>{{ r.name }}</td><td>{{ inr(r.interest) }}</td><td>{{ inr(r.principal) }}</td></tr>
            }
          </tbody>
          <tfoot><tr><td>Total</td><td>{{ inr(total().interest) }}</td><td>{{ inr(total().principal) }}</td></tr></tfoot>
        </table>
      } @else {
        <p class="hint">No payments logged in this year.</p>
      }
      <p class="hint">Estimated from payments logged here. For tax, use the interest certificate from your lender.</p>
    </section>
  `,
})
export class Yearly {
  private readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly fyLabel = fyLabel;
  readonly picked = signal<number | null>(null);

  readonly years = computed(() =>
    [...new Set([fyOf(isoDate()), ...this.store.payments().map((p) => fyOf(p.date))])].sort((a, b) => b - a),
  );
  readonly year = computed(() => {
    const y = this.picked();
    return y !== null && this.years().includes(y) ? y : fyOf(isoDate());
  });
  readonly rows = computed(() => {
    const ps = this.store.payments().filter((p) => fyOf(p.date) === this.year());
    return this.store.loans().flatMap((l) => {
      const mine = ps.filter((p) => p.loanId === l.id);
      if (!mine.length) return [];
      return [{ id: l.id, name: l.name, interest: sum(mine.map((p) => p.interest)), principal: sum(mine.map((p) => p.principal)) }];
    });
  });
  readonly total = computed(() => ({
    interest: sum(this.rows().map((r) => r.interest)),
    principal: sum(this.rows().map((r) => r.principal)),
  }));
}
