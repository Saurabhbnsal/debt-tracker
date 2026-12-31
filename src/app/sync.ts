import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Store } from './store';
import { Ui } from './ui';
import { parseBackup } from './backup';
import { Cloud, CloudCopy, CloudUser, cloudConfigured, connectCloud } from './cloud';

const META = 'debt-tracker:sync';
const PREVIOUS = 'debt-tracker:before-sync';
const SAVE_DELAY = 1500;

/** What this device last had in common with the online copy. */
interface Meta {
  uid: string;
  rev: number;
  /** Fingerprint of the data at that point; differs from now = unsaved changes */
  base: string;
}

export interface Conflict {
  copy: CloudCopy;
  here: string;
  online: string;
}

type Status = 'connecting' | 'idle' | 'saving' | 'saved' | 'offline' | 'error';

/** Short fingerprint, only used to notice changes. */
function fingerprint(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${s.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** More than a single entry, so losing it would hurt */
const hasSomething = (d: { loans: unknown[]; wealth?: { assets: unknown[] } }) => d.loans.length + (d.wealth?.assets.length ?? 0) > 1;

function describe(d: { loans: unknown[]; payments: unknown[]; wealth?: { assets: unknown[] } }): string {
  const n = (x: unknown[], word: string) => `${x.length} ${word}${x.length === 1 ? '' : 's'}`;
  const own = d.wealth?.assets.length ? `, ${n(d.wealth.assets, 'asset')}` : '';
  return `${n(d.loans, 'loan')}, ${n(d.payments, 'payment')}${own}`;
}

/**
 * Keeps this device and the online copy the same.
 * If only one side changed, it wins. If both changed, nothing is overwritten until the user chooses.
 */
@Injectable({ providedIn: 'root' })
export class Sync {
  private readonly store = inject(Store);
  private readonly ui = inject(Ui);

  readonly available = cloudConfigured;
  readonly ready = signal(false);
  readonly user = signal<CloudUser | null>(null);
  readonly status = signal<Status>('connecting');
  readonly error = signal('');
  readonly conflict = signal<Conflict | null>(null);
  readonly hasPrevious = signal(readLocal(PREVIOUS) !== null);

  readonly label = computed(() => {
    if (this.conflict()) return 'Waiting for you to choose a copy';
    switch (this.status()) {
      case 'saved': return 'All changes saved online';
      case 'saving': return 'Saving…';
      case 'offline': return 'No internet. Changes will save when you’re back online.';
      case 'error': return this.error();
      default: return 'Checking…';
    }
  });

  private cloud: Cloud | null = null;
  private meta: Meta | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    if (!this.available) return;
    try {
      this.meta = JSON.parse(readLocal(META) ?? 'null');
    } catch {
      this.meta = null;
    }
    void this.connect();

    // Save shortly after every change, and catch up when a form closes.
    effect(() => {
      this.store.snapshot();
      this.ui.busy();
      untracked(() => this.schedule());
    });
    document.addEventListener('visibilitychange', () => void this.syncNow());
    window.addEventListener('online', () => void (this.cloud ? this.syncNow() : this.connect()));
    window.addEventListener('offline', () => this.user() && this.status.set('offline'));
    // Another tab on this device changed something: follow it instead of saving stale data over it.
    window.addEventListener('storage', (e) => {
      if (e.key === META) this.meta = e.newValue ? JSON.parse(e.newValue) : null;
      if (e.key === this.store.key) this.store.reload();
    });
  }

  private async connect() {
    try {
      this.cloud = await connectCloud();
      this.cloud.onUser((u) => {
        this.user.set(u);
        this.conflict.set(null);
        this.ready.set(true);
        if (u) void this.syncNow();
      });
    } catch {
      this.status.set(navigator.onLine ? 'error' : 'offline');
      this.error.set('Couldn’t reach the sync service. Your data is still saved on this device.');
    }
  }

  async signIn() {
    this.error.set('');
    try {
      await this.cloud!.signIn();
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
      this.error.set(
        code === 'auth/popup-blocked'
          ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'
          : `Couldn’t sign in${code ? ` (${code})` : ''}. Please try again.`,
      );
    }
  }

  /** Data stays on this device and online. */
  async signOut() {
    await this.syncNow();
    await this.cloud!.signOut();
    this.setMeta(null);
  }

  async deleteOnline() {
    const u = this.user();
    if (!u) return;
    clearTimeout(this.timer);
    await this.queue;
    try {
      await this.cloud!.remove(u.uid);
      await this.cloud!.signOut();
      this.setMeta(null);
    } catch {
      this.status.set('error');
      this.error.set('Couldn’t delete the online copy. Please try again.');
    }
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), SAVE_DELAY);
  }

  /** One sync at a time, in order. */
  syncNow(): Promise<void> {
    clearTimeout(this.timer);
    this.queue = this.queue.then(() => this.run());
    return this.queue;
  }

  private async run() {
    const user = this.user();
    if (!user || !this.cloud || this.conflict()) return;
    try {
      const known = this.meta?.uid === user.uid ? this.meta : null;
      const copy = await this.cloud.read(user.uid);
      const changed = () => !known || fingerprint(this.store.snapshot()) !== known.base;

      if (!copy && known) {
        // Deleted from another device: respect that instead of uploading it again.
        this.setMeta(null);
        await this.cloud.signOut();
        this.error.set('The online copy was deleted, so this device was signed out. Its data is still here.');
      } else if (!copy) {
        await this.push(user.uid, 0);
      } else if (known && copy.rev === known.rev) {
        if (!changed()) this.status.set('saved');
        // An emptied device must never silently erase the online copy.
        else if (this.store.isEmpty() && hasSomething(parseBackup(copy.json))) this.ask(copy);
        else await this.push(user.uid, copy.rev);
      } else if (this.ui.busy()) {
        return; // don't swap data under an open form; runs again when it closes
      } else if (known ? !changed() : this.store.isEmpty()) {
        this.take(user.uid, copy);
      } else if (this.same(copy)) {
        this.mark(user.uid, copy.rev);
      } else {
        this.ask(copy);
      }
    } catch (e) {
      const offline = !navigator.onLine;
      this.status.set(offline ? 'offline' : 'error');
      const code = (e as { code?: string }).code ?? '';
      this.error.set(
        code === 'permission-denied'
          ? 'The online database refused access. Check its security rules.'
          : 'Couldn’t sync just now. Your data is safe on this device, and it will try again.',
      );
    }
  }

  private async push(uid: string, rev: number) {
    this.status.set('saving');
    const json = this.store.snapshot();
    const next = await this.cloud!.write(uid, json, rev);
    if (next === null) {
      // Another device saved first; look again.
      const copy = await this.cloud!.read(uid);
      if (copy) this.ask(copy);
      return;
    }
    this.mark(uid, next, json);
    if (this.store.snapshot() !== json) this.schedule();
  }

  private take(uid: string, copy: CloudCopy) {
    this.store.restore(parseBackup(copy.json));
    this.mark(uid, copy.rev);
  }

  private same(copy: CloudCopy): boolean {
    return copy.json === this.store.snapshot();
  }

  private ask(copy: CloudCopy) {
    const online = parseBackup(copy.json);
    this.conflict.set({
      copy,
      here: describe({ loans: this.store.loans(), payments: this.store.payments(), wealth: { assets: this.store.assets() } }),
      online: describe(online),
    });
  }

  /** Keep one copy; the other is kept on this device in case it's needed. */
  async resolve(keep: 'here' | 'online') {
    const c = this.conflict();
    const u = this.user();
    if (!c || !u) return;
    this.keepPrevious(keep === 'here' ? c.copy.json : this.store.snapshot());
    this.conflict.set(null);
    if (keep === 'online') {
      this.take(u.uid, c.copy);
    } else {
      // Treat the online copy as seen, so this device's version is saved over it.
      this.setMeta({ uid: u.uid, rev: c.copy.rev, base: 'replace' });
      this.queue = this.queue.then(async () => {
        try {
          await this.push(u.uid, c.copy.rev);
        } catch {
          this.status.set(navigator.onLine ? 'error' : 'offline');
          this.error.set('Couldn’t sync just now. It will try again.');
        }
      });
      await this.queue;
    }
  }

  private keepPrevious(json: string) {
    try {
      localStorage.setItem(PREVIOUS, json);
      this.hasPrevious.set(true);
    } catch {
      /* storage full or blocked */
    }
  }

  /** Swap back to the copy that wasn't chosen. Swapping again undoes it. */
  restorePrevious() {
    const json = readLocal(PREVIOUS);
    if (!json) return;
    const now = this.store.snapshot();
    this.store.restore(parseBackup(json));
    this.keepPrevious(now);
  }

  private mark(uid: string, rev: number, json = this.store.snapshot()) {
    this.setMeta({ uid, rev, base: fingerprint(json) });
    this.status.set('saved');
  }

  private setMeta(meta: Meta | null) {
    this.meta = meta;
    try {
      if (meta) localStorage.setItem(META, JSON.stringify(meta));
      else localStorage.removeItem(META);
    } catch {
      /* storage full or blocked */
    }
  }
}
