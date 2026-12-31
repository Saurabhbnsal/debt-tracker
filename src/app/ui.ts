import { Injectable, computed, signal } from '@angular/core';
import { Loan } from './models';

export type Tab = 'home' | 'loans' | 'plan' | 'progress' | 'backup';

/** What's on screen; not saved. */
@Injectable({ providedIn: 'root' })
export class Ui {
  readonly tab = signal<Tab>('home');
  /** undefined = no form; null = new loan; Loan = editing that loan */
  readonly editing = signal<Loan | null | undefined>(undefined);

  /** The monthly check-in is open */
  readonly checkingIn = signal(false);
  /** Something is half-filled, so the data under it mustn't be swapped */
  readonly busy = computed(() => this.editing() !== undefined || this.checkingIn());

  startCheckIn() {
    this.go('home');
    this.checkingIn.set(true);
  }

  go(tab: Tab) {
    this.editing.set(undefined);
    this.checkingIn.set(false);
    this.tab.set(tab);
    window.scrollTo(0, 0);
  }

  openForm(loan: Loan | null) {
    this.checkingIn.set(false);
    this.tab.set('loans');
    this.editing.set(loan);
    window.scrollTo(0, 0);
  }

  closeForm() {
    this.editing.set(undefined);
    window.scrollTo(0, 0);
  }
}
