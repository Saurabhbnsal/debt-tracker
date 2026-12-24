import { Injectable, signal } from '@angular/core';
import { Loan } from './models';

export type Tab = 'home' | 'loans' | 'plan' | 'progress' | 'backup';

/** What's on screen; not saved. */
@Injectable({ providedIn: 'root' })
export class Ui {
  readonly tab = signal<Tab>('home');
  /** undefined = no form; null = new loan; Loan = editing that loan */
  readonly editing = signal<Loan | null | undefined>(undefined);

  go(tab: Tab) {
    this.editing.set(undefined);
    this.tab.set(tab);
    window.scrollTo(0, 0);
  }

  openForm(loan: Loan | null) {
    this.tab.set('loans');
    this.editing.set(loan);
    window.scrollTo(0, 0);
  }

  closeForm() {
    this.editing.set(undefined);
    window.scrollTo(0, 0);
  }
}
