import { Component, computed, inject } from '@angular/core';
import { Store } from './store';
import { inr, monthLabel } from './finance';
import { ymLabel } from './dates';
import { Milestone, buildMilestones, interestSaved } from './milestones';

@Component({
  selector: 'app-milestone-card',
  template: `
    <section class="card">
      <h2>Milestones</h2>
      <ul class="payments">
        @for (m of milestones(); track m.pct) {
          <li>
            <div>
              <strong [class.ok]="m.reached"
                >{{ m.reached ? '✓ ' : ''
                }}{{ m.pct === 100 ? 'Debt free' : m.pct + '% repaid' }}</strong
              >
              @if (!m.reached) {
                <span class="muted small">{{ inr(m.toGo) }} to go</span>
              }
            </div>
            <span class="muted small">{{ when(m) }}</span>
          </li>
        }
      </ul>
      @if (saved(); as s) {
        @if (s >= 1) {
          <p class="good">{{ inr(s) }} interest saved by paying extra</p>
          <p class="hint">
            Estimated from your logged prepayments, compared with paying only EMIs.
          </p>
        }
      } @else {
        <p class="hint">Log a prepayment on any loan to see how much interest it saves you.</p>
      }
    </section>
  `,
})
export class MilestoneCard {
  private readonly store = inject(Store);
  protected readonly inr = inr;

  readonly milestones = computed(() =>
    buildMilestones(
      this.store.loans(),
      this.store.payments(),
      this.store.adjustments(),
      this.store.effectiveBudget(),
    ),
  );
  readonly saved = computed(() => interestSaved(this.store.loans(), this.store.payments()));

  when(m: Milestone): string {
    if (m.reached) return m.month ? ymLabel(m.month) : 'Already at the start';
    return m.inMonths === null ? 'Not at this pace' : `Expected ${monthLabel(m.inMonths)}`;
  }
}
