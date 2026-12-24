import { firebaseConfig } from './firebase-config';

export interface CloudUser {
  uid: string;
  email: string;
}

export interface CloudCopy {
  json: string;
  /** Goes up by one with every save */
  rev: number;
}

/** The online store. Kept small so the sync logic doesn't depend on Firebase. */
export interface Cloud {
  onUser(cb: (user: CloudUser | null) => void): void;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  read(uid: string): Promise<CloudCopy | null>;
  /** Saves only if the online copy is still at `rev` (0 = none yet). Returns the new rev, or null if it moved on. */
  write(uid: string, json: string, rev: number): Promise<number | null>;
  remove(uid: string): Promise<void>;
}

export const cloudConfigured = firebaseConfig !== null;

/** Firebase is loaded separately so it doesn't slow down opening the app. */
export async function connectCloud(): Promise<Cloud> {
  const [{ initializeApp }, auth, db] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/firestore/lite'),
  ]);
  const app = initializeApp(firebaseConfig!);
  const session = auth.getAuth(app);
  const store = db.getFirestore(app);
  const ref = (uid: string) => db.doc(store, 'users', uid);

  return {
    onUser: (cb) => void auth.onAuthStateChanged(session, (u) => cb(u && { uid: u.uid, email: u.email ?? '' })),
    signIn: async () => {
      const google = new auth.GoogleAuthProvider();
      google.setCustomParameters({ prompt: 'select_account' });
      await auth.signInWithPopup(session, google);
    },
    signOut: () => auth.signOut(session),
    read: async (uid) => {
      const snap = await db.getDoc(ref(uid));
      if (!snap.exists()) return null;
      const d = snap.data();
      return { json: String(d['json']), rev: Number(d['rev']) };
    },
    write: (uid, json, rev) =>
      db.runTransaction(store, async (tx) => {
        const snap = await tx.get(ref(uid));
        const current = snap.exists() ? Number(snap.data()['rev']) : 0;
        if (current !== rev) return null;
        tx.set(ref(uid), { json, rev: rev + 1, savedAt: db.serverTimestamp() });
        return rev + 1;
      }),
    remove: (uid) => db.deleteDoc(ref(uid)),
  };
}
