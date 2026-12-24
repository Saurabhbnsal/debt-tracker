import type { FirebaseOptions } from 'firebase/app';

/**
 * Web config from the Firebase console (Project settings > Your apps).
 * These values identify the project and are meant to be public; firestore.rules protects the data.
 * While this is null, cloud sync is hidden and the app works on this device only.
 */
export const firebaseConfig: FirebaseOptions | null = null;
