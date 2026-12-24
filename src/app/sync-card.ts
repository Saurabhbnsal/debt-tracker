import { Component, inject } from '@angular/core';
import { Sync } from './sync';

@Component({
  selector: 'app-sync-card',
  template: `
    @if (sync.available) {
      <section class="card">
        <h2>Cloud sync</h2>
        @if (sync.user(); as u) {
          <p class="muted small">Signed in as {{ u.email }}</p>
          <p class="small" role="status" [class.ok]="sync.status() === 'saved' && !sync.conflict()" [class.late]="sync.status() === 'error'">{{ sync.label() }}</p>
          <div class="row-actions">
            <button class="ghost sm" (click)="sync.syncNow()">Sync now</button>
            <button class="ghost sm" (click)="sync.signOut()">Sign out</button>
          </div>
          <button class="link danger" (click)="deleteOnline()">Delete online copy</button>
        } @else {
          <p class="muted small">Save your loans to your own private space online, so they're safe if you lose this phone and open on any device.</p>
          <button class="primary wide-btn" [disabled]="!sync.ready()" (click)="sync.signIn()">Sign in with Google</button>
          @if (sync.error()) { <p class="warn">{{ sync.error() }}</p> }
        }
        @if (sync.hasPrevious()) {
          <button class="link" (click)="swap()">Switch back to the copy you didn't keep</button>
        }
      </section>
    }
  `,
})
export class SyncCard {
  protected readonly sync = inject(Sync);

  deleteOnline() {
    if (confirm('Delete your data from the cloud and sign out? This device keeps its copy. This can’t be undone.')) void this.sync.deleteOnline();
  }

  swap() {
    if (confirm('Replace the current data with the copy you didn’t keep? You can switch back again.')) this.sync.restorePrevious();
  }
}
