import { Component, computed, inject, signal } from '@angular/core';
import { Store } from './store';
import { Ui } from './ui';
import { inr, sum } from './finance';
import { dayLabel, daysBetween, isoDate, isoMonth, ymLabel } from './dates';
import { buildHistory } from './history';
import { KINDS, kindOf, netWorthHistory } from './wealth-maths';
import { AssetForm } from './asset-form';
import { Investments } from './investments';
import { AfterDebt } from './after-debt';
import { Retirement } from './retirement';
import type { Asset } from './models';

type View = 'net' | 'invest' | 'after' | 'retire';

@Component({
  selector: 'app-wealth',
  imports: [AssetForm, Investments, AfterDebt, Retirement],
  template: `
    @if (ui.editingAsset() !== undefined) {
      <app-asset-form [asset]="ui.editingAsset()!" (saved)="save($event)" (cancel)="ui.closeAsset()" (remove)="remove(ui.editingAsset()!)" />
    } @else {
      <div class="chips views">
        @for (v of views; track v.id) {
          <button class="chip" [class.on]="view() === v.id" [attr.aria-pressed]="view() === v.id" (click)="view.set(v.id)">{{ v.label }}</button>
        }
      </div>
      @switch (view()) {
        @case ('invest') { <app-investments /> }
        @case ('after') { <app-after-debt /> }
        @case ('retire') { <app-retirement /> }
        @default {
          <section class="card headline">
            <span class="muted">Net worth</span>
            <strong class="date">{{ inr(store.netWorth()) }}</strong>
            @if (change(); as c) {
              <span [class.ok]="c.amount > 0" [class.muted]="c.amount < 0">{{ c.amount > 0 ? 'Up' : 'Down' }} {{ inr(abs(c.amount)) }} since {{ ymLabel(c.since) }}</span>
            }
            <dl class="stats two">
              <div><dt>You own</dt><dd>{{ inr(store.totalAssets()) }}</dd></div>
              <div><dt>You owe</dt><dd>{{ inr(store.totalOutstanding()) }}</dd></div>
            </dl>
            @if (store.netWorth() < 0 && store.assets().length) {
              <p class="hint">Below zero is common while repaying loans. It rises as you repay what you've borrowed.</p>
            }
          </section>

          <section class="card">
            <div class="toolbar"><h2>What you own</h2><button class="primary sm" (click)="ui.openAsset(null)">+ Add</button></div>
            @if (!store.assets().length) {
              <p class="hint">Add your bank balance, PF, mutual funds, gold or property. Your loans are already counted.</p>
            }
            @for (g of groups(); track g.id) {
              <div class="group"><span>{{ g.label }}</span><span>{{ inr(g.total) }}</span></div>
              @for (a of g.assets; track a.id) {
                <button class="asset" (click)="ui.openAsset(a)">
                  <span class="col"><strong>{{ a.name }}</strong><span class="small" [class.late]="isOld(a)" [class.muted]="!isOld(a)">Updated {{ dayLabel(a.updatedOn) }}{{ isOld(a) ? ', may be out of date' : '' }}</span></span>
                  <span>{{ inr(a.value) }} <span class="muted" aria-hidden="true">›</span></span>
                </button>
              }
            }
          </section>

          @if (points().length > 1) {
            <section class="card">
              <h2>Net worth over time</h2>
              <div class="readout" aria-live="polite"><strong>{{ ymLabel(shown().month) }}</strong><span>{{ inr(shown().net) }}</span><span class="muted">Own {{ inr(shown().assets) }} · Owe {{ inr(shown().debts) }}</span></div>
              <svg class="chart tap" viewBox="0 0 320 150" preserveAspectRatio="none" role="img" aria-label="Net worth by month. Values are in the table below." (pointerdown)="pick($event)" (pointermove)="pick($event)">
                <polyline class="mark" [attr.points]="'0,' + y(0) + ' 320,' + y(0)" />
                <polyline class="cursor" [attr.points]="x(shown().month) + ',5 ' + x(shown().month) + ',145'" />
                <polyline class="line" [attr.points]="line()" />
              </svg>
              <div class="axis"><span>{{ ymLabel(points()[0].month) }}</span><span>Line marks ₹0</span><span>{{ ymLabel(points().at(-1)!.month) }}</span></div>
              <details>
                <summary>Month by month</summary>
                <table class="history">
                  <thead><tr><th>Month</th><th>Own</th><th>Owe</th><th>Net</th></tr></thead>
                  <tbody>
                    @for (p of rows(); track p.month) { <tr><td>{{ ymLabel(p.month) }}</td><td>{{ inr(p.assets) }}</td><td>{{ inr(p.debts) }}</td><td>{{ inr(p.net) }}</td></tr> }
                  </tbody>
                </table>
              </details>
            </section>
          } @else if (store.assets().length) {
            <p class="hint">Your net worth chart starts next month. Update these values in each monthly check-in.</p>
          }
        }
      }
    }
  `,
})
export class Wealth {
  protected readonly store = inject(Store);
  protected readonly ui = inject(Ui);
  protected readonly inr = inr;
  protected readonly ymLabel = ymLabel;
  protected readonly dayLabel = dayLabel;
  protected readonly abs = Math.abs;
  private readonly today = isoDate();
  protected readonly views: { id: View; label: string }[] = [
    { id: 'net', label: 'Net worth' },
    { id: 'invest', label: 'Investments' },
    { id: 'after', label: 'After debt' },
    { id: 'retire', label: 'Retirement' },
  ];
  readonly view = signal<View>('net');

  readonly groups = computed(() =>
    KINDS.map((k) => {
      const assets = this.store.assets().filter((a) => kindOf(a.kind).id === k.id);
      return { ...k, assets, total: sum(assets.map((a) => a.value)) };
    }).filter((g) => g.assets.length),
  );
  isOld = (a: Asset) => daysBetween(a.updatedOn, this.today) > 45;

  readonly points = computed(() =>
    netWorthHistory(
      this.store.assetHistory(),
      buildHistory(this.store.loans(), this.store.payments(), this.store.adjustments(), null),
      isoMonth(),
    ),
  );
  readonly rows = computed(() => [...this.points()].reverse());
  readonly change = computed(() => {
    const p = this.points();
    if (p.length < 2) return null;
    const amount = p.at(-1)!.net - p[0].net;
    return Math.abs(amount) < 1 ? null : { amount, since: p[0].month };
  });

  // ---- chart ----
  private readonly picked = signal<string | null>(null);
  readonly shown = computed(() => this.points().find((p) => p.month === this.picked()) ?? this.points().at(-1)!);
  private readonly range = computed(() => {
    const v = this.points().map((p) => p.net);
    const low = Math.min(0, ...v);
    return { low, span: Math.max(1, Math.max(0, ...v) - low) };
  });
  y = (v: number) => (145 - ((v - this.range().low) / this.range().span) * 140).toFixed(1);
  x = (month: string) => ((this.points().findIndex((p) => p.month === month) / (this.points().length - 1)) * 320).toFixed(1);
  readonly line = computed(() => this.points().map((p) => `${this.x(p.month)},${this.y(p.net)}`).join(' '));

  pick(ev: PointerEvent) {
    const box = (ev.currentTarget as Element).getBoundingClientRect();
    const last = this.points().length - 1;
    const i = Math.round(((ev.clientX - box.left) / box.width) * last);
    this.picked.set(this.points()[Math.min(last, Math.max(0, i))].month);
  }

  save(a: Asset) {
    this.store.saveAsset(a);
    this.ui.closeAsset();
  }

  remove(a: Asset) {
    if (!confirm(`Delete "${a.name}"?`)) return;
    this.store.deleteAsset(a.id);
    this.ui.closeAsset();
  }
}
