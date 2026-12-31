import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
}

/**
 * Safely reads Vite client env vars without hardcoding any keys or crashing in Node/Vitest.
 */
export function getFirebaseEnvConfig(): FirebaseEnvConfig {
  const env =
    typeof import.meta !== "undefined"
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  return {
    apiKey: (env?.VITE_FIREBASE_API_KEY || "").trim(),
    authDomain: (env?.VITE_FIREBASE_AUTH_DOMAIN || "").trim(),
    projectId: (env?.VITE_FIREBASE_PROJECT_ID || "").trim(),
    storageBucket: (env?.VITE_FIREBASE_STORAGE_BUCKET || "").trim(),
    messagingSenderId: (env?.VITE_FIREBASE_MESSAGING_SENDER_ID || "").trim(),
    appId: (env?.VITE_FIREBASE_APP_ID || "").trim(),
    measurementId: (env?.VITE_FIREBASE_MEASUREMENT_ID || "").trim(),
  };
}

export function isFirebaseReady(): boolean {
  const cfg = getFirebaseEnvConfig();
  return Boolean(cfg.apiKey && cfg.projectId && cfg.authDomain && cfg.appId);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseReady()) return null;
  if (cachedApp) return cachedApp;
  const cfg = getFirebaseEnvConfig();
  cachedApp = getApps().length > 0 ? getApp() : initializeApp(cfg);
  return cachedApp;
}

export function getFirebaseAuth(): Auth | null {
  if (cachedAuth) return cachedAuth;
  const app = getFirebaseApp();
  if (!app) return null;
  cachedAuth = getAuth(app);
  return cachedAuth;
}

export function getFirebaseDb(): Firestore | null {
  if (cachedDb) return cachedDb;
  const app = getFirebaseApp();
  if (!app) return null;
  cachedDb = getFirestore(app);
  return cachedDb;
}
