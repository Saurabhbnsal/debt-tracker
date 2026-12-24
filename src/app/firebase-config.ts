import type { FirebaseOptions } from 'firebase/app';

/**
 * Web config from the Firebase console (Project settings > Your apps).
 * These values identify the project and are meant to be public; firestore.rules protects the data.
 * Set this to null to hide cloud sync and use the app on one device only.
 */
export const firebaseConfig: FirebaseOptions | null = {
  apiKey: 'AIzaSyAQOfc01LYsi-cJXZO_0pxdCAOsd9rLQ3A',
  authDomain: 'fin-view-e91df.firebaseapp.com',
  projectId: 'fin-view-e91df',
  storageBucket: 'fin-view-e91df.firebasestorage.app',
  messagingSenderId: '570670056171',
  appId: '1:570670056171:web:5aaa084dd114800850f4ae',
};
