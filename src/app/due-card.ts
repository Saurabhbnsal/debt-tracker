import { Component, computed, inject, output } from '@angular/core';
import { Store } from './store';
import { Loan, Payment } from './models';
import { inr, monthlyRate, sum } from './finance';
import { dayLabel, isoDate, ymLabel } from './dates';
import { DueInfo, dueInfo } from './due';

interface Row {
  loan: Loan;
  due: DueInfo;
  /** What's still to pay for the oldest unpaid EMI */
  amount: number;
  closed: boolean;
  /** Latest EMI logged this month, for undo */
  lastPayment: Payment | null;
  settledNow: boolean;
}

@Component({
  selector: 'app-due-card',
  template: `
    <section class="card">
      <h2>EMIs this month</h2>
      @if (rows().length) {
        <span class="muted small">{{ summary() }}</span>
        @if (open().length > 1) {
          <button class="primary wide-btn" (click)="payAll()">Log all {{ open().length }} EMIs · {{ inr(openTotal()) }}</button>
        }
        @if (store.lastBatch().length) {
          <div class="batch"><span class="ok small">✓ {{ store.lastBatch().length }} EMIs logged</span><button class="link" (click)="store.undoBatch()">Undo all</button></div>
        }
        <ul class="due-list">
          @for (r of rows(); track r.loan.id) {
            <li>
              <div class="due-row">
                <div>
                  <strong>{{ r.loan.name }}</strong>
                  <span class="small" [class.late]="isLate(r)" [class.ok]="isDone(r)" [class.muted]="!isLate(r) && !isDone(r)">{{ status(r) }}</span>
                </div>
                <div>
                  @if (isDone(r)) {
                    @if (r.lastPayment; as p) {
                      <button class="link" (click)="store.deletePayment(p.id)" [attr.aria-label]="'Undo ' + r.loan.name + ' payment'">Undo {{ inr(p.amount) }}</button>
                    } @else if (r.settledNow) {
                      <button class="link" (click)="store.setSettled(r.loan.id, month, false)" [attr.aria-label]="'Undo ' + r.loan.name + ' marked as paid'">Undo</button>
                    }
                  } @else {
                    <strong>{{ inr(r.amount) }}</strong>
                    @if (r.due.partPaid > 0) { <span class="muted small">left to pay</span> }
                  }
                </div>
              </div>
              @if (!isDone(r)) {
                <div class="due-actions">
                  <button class="primary sm" (click)="pay(r)">Log {{ inr(r.amount) }} paid</button>
                  <button class="link" (click)="store.setSettled(r.loan.id, r.due.month, true)">Balance already includes it</button>
                </div>
              }
            </li>
          }
        </ul>
      }
      @if (untracked().length) {
        <p class="hint">Add a due day to see when each EMI is due:</p>
        <div class="chips">
          @for (l of untracked(); track l.id) {
            <button class="chip" (click)="edit.emit(l)">{{ l.name }}</button>
          }
        </div>
      }
    </section>
  `,
})
export class DueCard {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  readonly edit = output<Loan>();

  private readonly today = isoDate();
  protected readonly month = this.today.slice(0, 7);

  readonly untracked = computed(() => this.store.activeLoans().filter((l) => !l.dueDay));

  readonly rows = computed<Row[]>(() => {
    const payments = this.store.payments();
    return this.store
      .loans()
      .flatMap((loan) => {
        const due = dueInfo(loan, payments, this.today);
        if (!due) return [];
        const lastPayment =
          payments.filter((p) => p.loanId === loan.id && p.kind === 'emi' && p.date.startsWith(this.month)).at(-1) ?? null;
        const closed = loan.outstanding <= 0.5;
        if (closed && !lastPayment) return [];
        const payoff = loan.outstanding * (1 + monthlyRate(loan.annualRate));
        const amount = Math.max(1, Math.round(Math.min(loan.emi * (1 - due.partPaid), payoff)));
        const settledNow = (loan.settledMonths ?? []).includes(this.month);
        return [{ loan, due, amount, closed, lastPayment, settledNow }];
      })
      .sort((a, b) => Number(this.isDone(a)) - Number(this.isDone(b)) || a.due.dueDate.localeCompare(b.due.dueDate));
  });

  readonly open = computed(() => this.rows().filter((r) => !this.isDone(r)));
  /** One EMI per loan, even if a loan is several behind */
  readonly openTotal = computed(() => sum(this.open().map((r) => r.amount)));

  readonly summary = computed(() => {
    const rows = this.rows();
    const open = this.open();
    if (!open.length) return 'All paid for this month';
    return `${rows.length - open.length} of ${rows.length} paid · ${inr(sum(open.map((r) => r.amount + r.loan.emi * this.laterUnpaid(r))))} to go`;
  });

  isDone = (r: Row) => r.closed || r.due.paidThisMonth;
  isLate = (r: Row) => !this.isDone(r) && r.due.daysLeft < 0;

  /** Unpaid EMIs after the oldest one, up to this month. */
  private laterUnpaid(r: Row): number {
    const [y, m] = r.due.month.split('-').map(Number);
    const [ty, tm] = this.month.split('-').map(Number);
    const span = (ty - y) * 12 + tm - m;
    const settled = (r.loan.settledMonths ?? []).filter((x) => x > r.due.month && x <= this.month).length;
    return Math.max(0, span - settled);
  }

  status(r: Row): string {
    if (r.closed) return '✓ Loan closed';
    const { due } = r;
    if (!due.started && due.paidThisMonth) return `First EMI due ${dayLabel(due.dueDate)}`;
    if (due.paidThisMonth) return `✓ Paid · next due ${dayLabel(due.dueDate)}`;
    if (due.daysLeft < 0) {
      const days = -due.daysLeft;
      const late = `${days} day${days > 1 ? 's' : ''} overdue`;
      return due.overdueCount > 1
        ? `${due.overdueCount} EMIs overdue, oldest ${ymLabel(due.month)}`
        : `Due ${dayLabel(due.dueDate)} · ${late}`;
    }
    if (due.daysLeft === 0) return 'Due today';
    if (due.daysLeft === 1) return 'Due tomorrow';
    return `Due ${dayLabel(due.dueDate)} · in ${due.daysLeft} days`;
  }

  payAll() {
    const rows = this.open();
    const lines = rows.map((r) => {
      const older = r.due.month < this.month ? ` (for ${ymLabel(r.due.month)})` : '';
      return `${r.loan.name}: ${inr(r.amount)}${older}`;
    });
    const skipped = this.untracked().length;
    const note = skipped ? `\n\nNot included (no due day): ${this.untracked().map((l) => l.name).join(', ')}` : '';
    const ask = `Log ${rows.length} EMIs, ${inr(this.openTotal())}, as paid today?\n\n${lines.join('\n')}${note}`;
    if (confirm(ask)) this.store.logEmis(rows.map((r) => ({ loanId: r.loan.id, amount: r.amount })), isoDate());
  }

  pay(r: Row) {
    this.store.logPayment(r.loan.id, isoDate(), r.amount, 'emi');
  }
}
