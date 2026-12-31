import { Component, computed, inject, signal } from '@angular/core';
import { Store } from './store';
import { Home } from './home';
import { Ui } from './ui';
import { Sync } from './sync';
import { SyncCard } from './sync-card';
import { Loans } from './loans';
import { Plan } from './plan';
import { Progress } from './progress';
import { Wealth } from './wealth';
import { parseBackup } from './backup';
import { isoDate } from './dates';
import { inr } from './finance';
import { MILESTONES } from './milestones';

@Component({
  selector: 'app-root',
  imports: [Home, Loans, Plan, Progress, SyncCard, Wealth],
  templateUrl: './app.html',
})
export class App {
  protected readonly store = inject(Store);
  protected readonly inr = inr;
  protected readonly ui = inject(Ui);
  protected readonly sync = inject(Sync);
  protected readonly titles = { home: 'Debt Tracker', loans: 'Loans', plan: 'Plan', progress: 'Progress', wealth: 'Wealth', backup: 'Backup' };
  protected readonly confetti = Array.from({ length: 24 }, (_, i) => i);
  readonly message = signal('');

  /** Where the closed loans' EMIs go next in the snowball. */
  readonly nextTarget = computed(() => [...this.store.activeLoans()].sort((a, b) => a.outstanding - b.outstanding)[0]);
  readonly closedNames = computed(() => this.store.justClosed().map((l) => l.name).join(' and '));

  readonly nextMark = computed(() => MILESTONES.find((p) => p > (this.store.justReached() ?? 100)));

  closeParty() {
    this.store.justClosed.set([]);
    this.store.justReached.set(null);
  }

  exportData() {
    const blob = new Blob([this.store.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `debt-tracker-backup-${isoDate()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    this.message.set('Backup downloaded.');
  }

  async importData(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      // Check the file fully before touching current data.
      const backup = parseBackup(await file.text());
      const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
      const summary = (loans: number, payments: number, assets: number) =>
        [count(loans, 'loan'), count(payments, 'payment'), ...(assets ? [count(assets, 'asset')] : [])].join(', ');
      const now = summary(this.store.loans().length, this.store.payments().length, this.store.assets().length);
      const next = summary(backup.loans.length, backup.payments.length, backup.wealth?.assets.length ?? 0);
      if (confirm(`Replace your current data (${now}) with this backup (${next})?`)) {
        this.store.restore(backup);
        this.message.set('Backup restored.');
      }
    } catch (e) {
      this.message.set(`Nothing was changed. ${(e as Error).message}`);
    }
    (ev.target as HTMLInputElement).value = '';
  }
}
