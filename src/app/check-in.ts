import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Store } from './store';
import { Ui } from './ui';
import { durationLabel, inr, monthLabel, simulate, sum } from './finance';
import { dayLabel, isoDate, ymLabel } from './dates';
import { MissingEmi, correctionDate, missingEmis, monthReview } from './review';

const LABELS = { emis: 'EMIs', balances: 'Balances', assets: 'What you own', review: 'Last month', extra: 'This month' };
type Step = keyof typeof LABELS;

@Component({
  selector: 'app-check-in',
  imports: [FormsModule],
  template: `
    <section class="card">
      <div class="due-row">
        <h2>{{ ymLabel(now) }} check-in</h2>
        <button class="link" (click)="close()">Finish later</button>
      </div>
      <div class="steps" aria-hidden="true">
        @for (s of steps; track s; let i = $index) { <i [class.on]="i <= step()"></i> }
      </div>
      <p class="muted small">Step {{ step() + 1 }} of {{ steps.length }}: {{ labels[current()] }}</p>

      @switch (current()) {
        @case ('emis') {
          <h3>Any EMIs you haven't logged?</h3>
          @if (missing().length) {
            <ul class="payments">
              @for (m of missing(); track m.loanId + m.month) {
                <li class="stacked">
                  <div class="due-row wide-row">
                    <div><strong>{{ m.name }}</strong><span class="muted small">{{ m.tracked ? 'Due ' + dayLabel(m.date) : ymLabel(m.month) }}</span></div>
                    <div><strong>{{ inr(m.amount) }}</strong></div>
                  </div>
                  <div class="row-actions">
                    <button class="primary sm" (click)="log(m)">I paid this</button>
                    <button class="ghost sm" (click)="skip(m)">{{ m.tracked ? 'Paid, already in balance' : 'Skip' }}</button>
                  </div>
                </li>
              }
            </ul>
            <p class="hint">Not paid yet? Leave it here and carry on.</p>
          } @else {
            <p class="good">All EMIs due so far are logged.</p>
          }
          @for (d of done(); track d.key) {
            <div class="batch"><span class="ok small">✓ {{ d.label }}</span><button class="link" (click)="undo(d.key)">Undo</button></div>
          }
        }
        @case ('balances') {
          <h3>Do these match your lender?</h3>
          <p class="muted small">Look up the <strong>principal outstanding</strong> in each lender's app and change any that differ.</p>
          <ul class="payments">
            @for (r of balances(); track r.id) {
              <li class="stacked">
                <label>{{ r.name }}{{ r.lender ? ' · ' + r.lender : '' }}
                  <input type="number" inputmode="decimal" min="0" [ngModel]="r.value" (ngModelChange)="type(r.id, $event)" />
                </label>
                @if (r.diff) {
                  <span class="small" [class.warn]="r.big">{{ inr(abs(r.diff)) }} {{ r.diff > 0 ? 'higher' : 'lower' }} than the app's {{ inr(r.shown) }}{{ r.big ? '. That’s a big change, so please check the figure.' : '' }}</span>
                }
              </li>
            }
          </ul>
        }
        @case ('assets') {
          <h3>What are these worth now?</h3>
          <ul class="payments">
            @for (a of store.assets(); track a.id) {
              <li class="stacked"><label>{{ a.name }}<input type="number" inputmode="decimal" min="0" [ngModel]="a.value" (ngModelChange)="worth(a.id, $event)" /></label></li>
            }
          </ul>
        }
        @case ('review') {
          <h3>How {{ ymLabel(review().month) }} went</h3>
          <dl class="stats two">
            <div><dt>{{ review().reduced < 0 ? 'Debt went up by' : 'Debt reduced by' }}</dt><dd>{{ inr(abs(review().reduced)) }}</dd></div>
            <div><dt>Interest paid</dt><dd>{{ inr(review().interest) }}</dd></div>
            <div><dt>Total paid</dt><dd>{{ inr(review().paid) }}</dd></div>
            <div><dt>Paid extra</dt><dd>{{ inr(review().extra) }}</dd></div>
          </dl>
          @if (review().gap; as g) {
            <p [class.good]="g.ahead || g.amount < 1" [class.hint]="!g.ahead && g.amount >= 1">{{ g.amount < 1 ? 'Right on your plan' : inr(g.amount) + (g.ahead ? ' ahead of your plan' : ' behind your plan') }}</p>
          }
          @if (review().milestone; as m) { <p class="good">✓ You reached {{ m }}% repaid</p> }
        }
        @case ('extra') {
          <h3>How much extra can you pay?</h3>
          <p class="muted small">Each month, on top of your {{ inr(store.totalEmi()) }} EMIs. It goes to {{ target()?.name }}, your smallest loan.</p>
          <label class="budget"><span>₹</span>
            <input type="number" inputmode="decimal" min="0" step="1000" aria-label="Extra each month" [ngModel]="extra()" (ngModelChange)="extra.set($event)" />
          </label>
          <div class="chips">
            @for (x of [0, 2000, 5000, 10000]; track x) { <button class="chip" [class.on]="extraValue() === x" (click)="extra.set(x)">{{ inr(x) }}</button> }
          </div>
          <p [class.good]="after().months !== null" [class.warn]="after().months === null">{{ after().months === null ? 'Your loans never close at this pace.' : 'Debt free by ' + monthLabel(after().months!) + shift() }}</p>
          @if (extraValue() > 0) { <p class="hint">When you pay it, log it on {{ target()?.name }} as a prepayment.</p> }
        }
      }

      <div class="actions">
        @if (step() > 0) { <button class="ghost" (click)="go(-1)">Back</button> }
        <button class="primary" (click)="next()">{{ nextLabel() }}</button>
      </div>
    </section>
  `,
})
export class CheckInFlow {
  protected readonly store = inject(Store);
  private readonly ui = inject(Ui);
  protected readonly inr = inr;
  protected readonly ymLabel = ymLabel;
  protected readonly dayLabel = dayLabel;
  protected readonly monthLabel = monthLabel;
  protected readonly abs = Math.abs;
  protected readonly labels = LABELS;
  private readonly today = isoDate();
  protected readonly now = this.today.slice(0, 7);
  readonly step = signal(0);
  /** Decided once, so the steps don't shift if a loan closes along the way */
  protected readonly steps: Step[] = [
    ...(this.store.activeLoans().length ? (['emis', 'balances'] as const) : []),
    ...(this.store.assets().length ? (['assets'] as const) : []),
    ...(this.store.activeLoans().length ? (['review', 'extra'] as const) : []),
  ];
  readonly current = computed(() => this.steps[this.step()]);

  // ---- 1. EMIs ----
  readonly done = signal<{ key: string; label: string; undo: () => void }[]>([]);
  private readonly skipped = signal<string[]>([]);
  readonly missing = computed(() =>
    missingEmis(this.store.loans(), this.store.payments(), this.today).filter((m) => !this.skipped().includes(m.loanId + m.month)),
  );

  log(m: MissingEmi) {
    this.store.logPayment(m.loanId, m.date, m.amount, 'emi');
    const id = this.store.payments().at(-1)!.id;
    this.add(m, `${inr(m.amount)} logged`, () => this.store.deletePayment(id));
  }

  skip(m: MissingEmi) {
    const key = m.loanId + m.month;
    if (m.tracked) {
      this.store.setSettled(m.loanId, m.month, true);
      this.add(m, 'already in balance', () => this.store.setSettled(m.loanId, m.month, false));
    } else {
      this.skipped.update((x) => [...x, key]);
      this.add(m, 'skipped', () => this.skipped.update((x) => x.filter((k) => k !== key)));
    }
  }

  private add(m: MissingEmi, what: string, undo: () => void) {
    this.done.update((d) => [...d, { key: m.loanId + m.month, label: `${m.name}, ${ymLabel(m.month)}: ${what}`, undo }]);
  }

  undo(key: string) {
    this.done().find((d) => d.key === key)?.undo();
    this.done.update((d) => d.filter((x) => x.key !== key));
  }

  // ---- 2. Balances ----
  private readonly typed = signal<Record<string, number | null>>({});
  readonly balances = computed(() =>
    this.store.activeLoans().map((l) => {
      const shown = Math.round(l.outstanding);
      const typed = this.typed()[l.id];
      const value = l.id in this.typed() ? typed : shown;
      const diff = typeof typed === 'number' && typed >= 0 ? typed - shown : 0;
      return { id: l.id, name: l.name, lender: l.lender, shown, value, diff, big: Math.abs(diff) > Math.max(1000, shown * 0.1) };
    }),
  );
  readonly changes = computed(() => this.balances().filter((b) => b.diff !== 0));

  type(id: string, v: number | null) {
    this.typed.update((t) => ({ ...t, [id]: v }));
  }

  private saveBalances() {
    for (const c of this.changes()) {
      const loan = this.store.loans().find((l) => l.id === c.id)!;
      this.store.correctBalance(c.id, c.shown + c.diff, correctionDate(loan, this.today));
    }
    this.typed.set({});
  }

  // ---- What you own ----
  private readonly worths = signal<Record<string, number>>({});

  worth(id: string, v: number | null) {
    if (typeof v === 'number' && v >= 0) this.worths.update((w) => ({ ...w, [id]: v }));
  }

  // ---- 3. Last month ----
  readonly review = computed(() =>
    monthReview(
      this.store.loans(),
      this.store.payments(),
      this.store.adjustments(),
      this.store.baseline(),
      this.store.effectiveBudget(),
      this.now,
    ),
  );

  // ---- 4. This month ----
  readonly extra = signal<number | null>(null);
  readonly extraValue = computed(() => Math.max(0, Number(this.extra()) || 0));
  readonly target = computed(() => [...this.store.activeLoans()].sort((a, b) => a.outstanding - b.outstanding)[0]);
  private plan(budget: number) {
    const loans = this.store.activeLoans().map((l) => ({ id: l.id, balance: l.outstanding, annualRate: l.annualRate, emi: l.emi }));
    return simulate(loans, budget, 'snowball');
  }
  readonly before = computed(() => this.plan(this.store.effectiveBudget()));
  readonly after = computed(() => this.plan(this.store.totalEmi() + this.extraValue()));
  readonly shift = computed(() => {
    const a = this.before().months;
    const b = this.after().months;
    if (a === null || b === null || a === b) return '';
    return `, ${durationLabel(Math.abs(a - b))} ${b < a ? 'sooner' : 'later'}`;
  });

  readonly nextLabel = computed(() => {
    if (this.step() === this.steps.length - 1) return 'Finish';
    if (this.current() !== 'balances') return 'Next';
    const n = this.changes().length;
    return n ? `Update ${n}` : 'They match';
  });

  next() {
    if (this.current() === 'balances') this.saveBalances();
    if (this.current() === 'assets') {
      this.store.confirmAssets(this.worths());
      this.worths.set({});
    }
    const following = this.steps[this.step() + 1];
    // If the last loan just closed, there's nothing left to review or plan.
    if (!following || (following !== 'assets' && !this.store.activeLoans().length)) return this.finish();
    this.go(1);
  }

  go(by: number) {
    this.step.update((s) => s + by);
    if (this.current() === 'extra') this.extra.set(Math.round(this.store.extraPayment()));
    window.scrollTo(0, 0);
  }

  private finish() {
    // Leave the budget alone unless the amount was really changed.
    if (this.current() === 'extra' && this.extraValue() !== Math.round(this.store.extraPayment())) {
      this.store.setBudget(this.store.totalEmi() + this.extraValue());
    }
    this.store.finishCheckIn({
      month: this.now,
      date: this.today,
      outstanding: Math.round(sum(this.store.loans().map((l) => l.outstanding))),
      extra: Math.round(this.store.extraPayment()),
    });
    this.close();
  }

  close() {
    this.ui.go('home');
  }
}
