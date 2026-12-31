import { Component, computed, inject } from '@angular/core';
import { Store } from './store';
import { Ui } from './ui';
import { inr, sum } from './finance';
import { KINDS, isInvestment, kindOf } from './wealth-maths';
import type { Asset } from './models';

@Component({
  selector: 'app-investments',
  template: `
    @if (!list().length) {
      <section class="card empty">
        <h2>Investments</h2>
        <p>Add your mutual funds, PF, FDs, gold or cash to see how they're split.</p>
        <button class="primary" (click)="ui.openAsset(null)">+ Add investment</button>
      </section>
    } @else {
      <section class="card headline">
        <span class="muted">Investments and savings</span>
        <strong class="date">{{ inr(total()) }}</strong>
        <dl class="stats two">
          <div><dt>Added each month</dt><dd>{{ inr(monthly()) }}</dd></div>
          @if (gain(); as g) {
            <div><dt>{{ g.amount < 0 ? 'Loss' : 'Gain' }} so far</dt><dd [class.ok]="g.amount > 0" [class.late]="g.amount < 0">{{ inr(abs(g.amount)) }} ({{ g.pct }}%)</dd></div>
          }
        </dl>
        @if (gain()?.partial) { <p class="hint">Gain covers only the ones where you entered the amount put in.</p> }
      </section>

      <section class="card">
        <h2>How it's split</h2>
        @for (s of split(); track s.id) {
          <div class="share">
            <div class="axis"><span>{{ s.label }}</span><span>{{ inr(s.total) }} · {{ s.pct }}%</span></div>
            <div class="progress"><div [style.width.%]="s.share"></div></div>
          </div>
        }
      </section>

      <section class="card">
        <div class="toolbar"><h2>Your investments</h2><button class="primary sm" (click)="ui.openAsset(null)">+ Add</button></div>
        @for (a of list(); track a.id) {
          <button class="asset" (click)="ui.openAsset(a)">
            <span class="col"><strong>{{ a.name }}</strong><span class="muted small">{{ kindOf(a.kind).label }}{{ a.monthly ? ' · ' + inr(a.monthly) + ' a month' : '' }}</span></span>
            <span class="col right"><span>{{ inr(a.value) }}</span>@if (a.invested) { <span class="small" [class.ok]="a.value >= a.invested" [class.late]="a.value < a.invested">{{ a.value >= a.invested ? '+' : '−' }}{{ pct(a) }}%</span> }</span>
          </button>
        }
      </section>
    }
  `,
})
export class Investments {
  private readonly store = inject(Store);
  protected readonly ui = inject(Ui);
  protected readonly inr = inr;
  protected readonly abs = Math.abs;
  protected readonly kindOf = kindOf;

  readonly list = computed(() => this.store.assets().filter(isInvestment).sort((a, b) => b.value - a.value));
  readonly total = computed(() => sum(this.list().map((a) => a.value)));
  readonly monthly = computed(() => sum(this.list().map((a) => a.monthly)));
  readonly gain = computed(() => {
    const known = this.list().filter((a) => a.invested);
    if (!known.length) return null;
    const put = sum(known.map((a) => a.invested!));
    const amount = sum(known.map((a) => a.value)) - put;
    return { amount, pct: Math.abs((amount / put) * 100).toFixed(1), partial: known.length < this.list().length };
  });
  readonly split = computed(() =>
    KINDS.flatMap((k) => {
      const total = sum(this.list().filter((a) => a.kind === k.id).map((a) => a.value));
      const share = this.total() ? (total / this.total()) * 100 : 0;
      return total > 0 ? [{ id: k.id, label: k.label, total, share, pct: share < 1 ? '<1' : Math.round(share) }] : [];
    }).sort((a, b) => b.total - a.total),
  );
  pct = (a: Asset) => Math.abs((a.value / a.invested! - 1) * 100).toFixed(1);
}
