import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Store } from './store';
import { Loan, Payment } from './models';
import { durationLabel, inr, monthLabel, monthlyRate, monthsToClose, simulate, sum } from './finance';
import { LoanForm } from './loan-form';
import { Ui } from './ui';
import { NgTemplateOutlet } from '@angular/common';
import { isoDate } from './dates';

interface LoanView {
  loan: Loan;
  paidPct: number;
  months: number | null;
  interestLeft: number;
  payments: Payment[];
  emiTooLow: boolean;
  isClosed: boolean;
}

@Component({
  selector: 'app-loans',
  imports: [FormsModule, LoanForm, NgTemplateOutlet],
  template: `
    @if (ui.editing() !== undefined) {
      <app-loan-form [loan]="ui.editing()!" (saved)="save($event)" (cancel)="ui.closeForm()" (remove)="remove(ui.editing()!)" />
    } @else {
      <div class="toolbar">
        <h2>Your loans</h2>
        <button class="primary sm" (click)="ui.openForm(null)">+ Add loan</button>
      </div>

      @if (!views().length) {
        <div class="card empty"><p>No loans yet. Add your first loan to see when you'll be debt free.</p></div>
      }

      <div class="loan-list">
        @for (v of active(); track v.loan.id) { <ng-container [ngTemplateOutlet]="card" [ngTemplateOutletContext]="{ $implicit: v }" /> }
      </div>

      @if (closed().length) {
        <details class="closed-loans">
          <summary>Closed loans ({{ closed().length }})</summary>
          <div class="loan-list">
            @for (v of closed(); track v.loan.id) { <ng-container [ngTemplateOutlet]="card" [ngTemplateOutletContext]="{ $implicit: v }" /> }
          </div>
        </details>
      }
    }

    <ng-template #card let-v>
      <article class="card loan">
        <button class="loan-head" [attr.aria-expanded]="openId() === v.loan.id" (click)="toggleOpen(v.loan.id)">
          <span class="due-row">
            <span class="col"><strong>{{ v.loan.name }}</strong><span class="muted small">{{ v.loan.lender }}{{ v.loan.lender ? ' · ' : '' }}{{ v.loan.annualRate }}%</span></span>
            <span class="col right"><strong>{{ inr(v.loan.outstanding) }}</strong><span class="muted small">{{ v.isClosed ? 'Closed' : 'EMI ' + inr(v.loan.emi) }}</span></span>
          </span>
          <span class="progress"><span [style.width.%]="v.paidPct"></span></span>
          <span class="axis"><span>{{ v.paidPct }}% repaid</span><span>{{ openId() === v.loan.id ? 'Less ▴' : 'More ▾' }}</span></span>
        </button>

        @if (v.emiTooLow) {
          <p class="warn">The EMI doesn't cover the monthly interest of {{ inr(v.loan.outstanding * monthlyRate(v.loan.annualRate)) }}, so this loan will never close.</p>
        }

        @if (openId() === v.loan.id) {
          <dl class="stats">
            <div><dt>Loan amount</dt><dd>{{ inr(v.loan.principal) }}</dd></div>
            <div><dt>EMI due day</dt><dd>{{ v.loan.dueDay || 'Not set' }}</dd></div>
            <div><dt>Time to close</dt><dd>{{ durationLabel(v.months) }}</dd></div>
            <div><dt>Closes</dt><dd>{{ v.months === null ? '—' : v.months === 0 ? 'Done' : monthLabel(v.months) }}</dd></div>
            <div><dt>Interest left</dt><dd>{{ v.months === null ? '—' : inr(v.interestLeft) }}</dd></div>
          </dl>
          <p class="hint">Dates here assume you pay only this loan's EMI.</p>
          @if (v.loan.notes) { <p class="hint">{{ v.loan.notes }}</p> }

          <div class="row-actions">
            @if (!v.isClosed) { <button class="ghost sm" (click)="togglePay(v.loan.id)">Log payment</button> }
            <button class="ghost sm" (click)="ui.openForm(v.loan)">Edit</button>
          </div>

          @if (payingId() === v.loan.id) {
            <form class="pay" (ngSubmit)="logPayment(v.loan)">
              <label>Date <input type="date" name="d" [(ngModel)]="payDate" required /></label>
              <label>Amount (₹) <input type="number" inputmode="decimal" name="a" min="1" [(ngModel)]="payAmount" required /></label>
              <label>Type
                <select name="k" [(ngModel)]="payKind">
                  <option value="emi">Regular EMI (part interest)</option>
                  <option value="prepayment">Prepayment (all principal)</option>
                </select>
              </label>
              <button class="primary sm" type="submit">Save</button>
            </form>
          }

          @if (v.payments.length) {
            <details>
              <summary>{{ v.payments.length }} payment{{ v.payments.length > 1 ? 's' : '' }} · {{ inr(sumPaid(v.payments)) }} paid</summary>
              <ul class="payments">
                @for (p of v.payments; track p.id) {
                  <li>
                    <div>
                      <strong>{{ inr(p.amount) }}</strong>
                      <span class="muted small">{{ p.date }} · {{ p.kind === 'emi' ? 'EMI' : 'Prepayment' }}</span>
                      <span class="muted small">Principal {{ inr(p.principal) }} · Interest {{ inr(p.interest) }}</span>
                    </div>
                    <button class="link danger" (click)="store.deletePayment(p.id)">Undo</button>
                  </li>
                }
              </ul>
            </details>
          }
        }
      </article>
    </ng-template>
  `,
})
export class Loans {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly durationLabel = durationLabel;
  protected readonly monthLabel = monthLabel;
  protected readonly monthlyRate = monthlyRate;

  protected readonly ui = inject(Ui);
  readonly openId = signal<string | null>(null);
  readonly payingId = signal<string | null>(null);
  payDate = '';
  payAmount: number | null = null;
  payKind: Payment['kind'] = 'emi';

  readonly views = computed<LoanView[]>(() => {
    const payments = this.store.payments();
    return this.store.loans().map((loan) => {
      const months = monthsToClose(loan.outstanding, loan.annualRate, loan.emi);
      const sim = simulate([{ id: loan.id, balance: loan.outstanding, annualRate: loan.annualRate, emi: loan.emi }], null, 'avalanche');
      const paidPct = loan.principal > 0 ? Math.round(Math.min(100, Math.max(0, (1 - loan.outstanding / loan.principal) * 100))) : 0;
      return {
        loan,
        paidPct,
        months,
        interestLeft: sim.totalInterest,
        payments: payments.filter((p) => p.loanId === loan.id).sort((a, b) => b.date.localeCompare(a.date)),
        isClosed: loan.outstanding <= 0.5,
        emiTooLow: months === null && loan.outstanding > 0.5,
      };
    });
  });

  readonly active = computed(() => this.views().filter((v) => !v.isClosed));
  readonly closed = computed(() => this.views().filter((v) => v.isClosed));

  sumPaid = (ps: Payment[]) => sum(ps.map((p) => p.amount));

  save(loan: Loan) {
    this.store.saveLoan(loan);
    this.ui.closeForm();
  }

  remove(loan: Loan) {
    if (!confirm(`Delete "${loan.name}" and its payment history?`)) return;
    this.store.deleteLoan(loan.id);
    this.ui.closeForm();
  }

  toggleOpen(id: string) {
    this.openId.set(this.openId() === id ? null : id);
    this.payingId.set(null);
  }

  togglePay(id: string) {
    if (this.payingId() === id) {
      this.payingId.set(null);
      return;
    }
    const loan = this.store.loans().find((l) => l.id === id);
    this.payDate = isoDate();
    this.payAmount = loan ? Math.round(Math.min(loan.emi, loan.outstanding * (1 + monthlyRate(loan.annualRate)))) : null;
    this.payKind = 'emi';
    this.payingId.set(id);
  }

  logPayment(loan: Loan) {
    if (!this.payAmount || !this.payDate) return;
    this.store.logPayment(loan.id, this.payDate, this.payAmount, this.payKind);
    this.payingId.set(null);
  }
}
