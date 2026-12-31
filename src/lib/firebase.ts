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
 * Public Firebase Web App config for `markcare-69e63`.
 * (Firebase Web config is public client-side config — security is enforced by
 * `firestore.rules`, email verification, and Firebase Auth Authorized Domains.)
 * Used strictly as a fallback when Vercel/local build env vars are omitted, and
 * NEVER used inside Vitest (`MODE === "test"`).
 */
const DEFAULT_PUBLIC_FIREBASE_CONFIG: FirebaseEnvConfig = {
  apiKey: "AIzaSyDZT5ZkN4zch31J1-KUIfy8kCoZHrt9_Y4",
  authDomain: "markcare-69e63.firebaseapp.com",
  projectId: "markcare-69e63",
  storageBucket: "markcare-69e63.firebasestorage.app",
  messagingSenderId: "28180155438",
  appId: "1:28180155438:web:f541bf9d5161d373a7a3bf",
  measurementId: "G-F4H0R8CJC3",
};

function isTestMode(): boolean {
  try {
    const env =
      typeof import.meta !== "undefined"
        ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        : undefined;
    if (env?.MODE === "test" || env?.VITEST) return true;
  } catch {
    // ignore
  }
  try {
    if (typeof process !== "undefined" && (process.env?.VITEST || process.env?.NODE_ENV === "test")) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Reads Vite `VITE_FIREBASE_*` build env vars first, falling back to the public
 * `markcare-69e63` Web App config in browser/production builds so Vercel never
 * silently drops into offline local-only mode.
 */
export function getFirebaseEnvConfig(): FirebaseEnvConfig {
  const env =
    typeof import.meta !== "undefined"
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;

  const fromEnv: FirebaseEnvConfig = {
    apiKey: (env?.VITE_FIREBASE_API_KEY || "").trim(),
    authDomain: (env?.VITE_FIREBASE_AUTH_DOMAIN || "").trim(),
    projectId: (env?.VITE_FIREBASE_PROJECT_ID || "").trim(),
    storageBucket: (env?.VITE_FIREBASE_STORAGE_BUCKET || "").trim(),
    messagingSenderId: (env?.VITE_FIREBASE_MESSAGING_SENDER_ID || "").trim(),
    appId: (env?.VITE_FIREBASE_APP_ID || "").trim(),
    measurementId: (env?.VITE_FIREBASE_MEASUREMENT_ID || "").trim(),
  };

  if (fromEnv.apiKey && fromEnv.projectId && fromEnv.authDomain && fromEnv.appId) {
    return fromEnv;
  }

  if (isTestMode()) {
    return fromEnv;
  }

  return {
    apiKey: fromEnv.apiKey || DEFAULT_PUBLIC_FIREBASE_CONFIG.apiKey,
    authDomain: fromEnv.authDomain || DEFAULT_PUBLIC_FIREBASE_CONFIG.authDomain,
    projectId: fromEnv.projectId || DEFAULT_PUBLIC_FIREBASE_CONFIG.projectId,
    storageBucket: fromEnv.storageBucket || DEFAULT_PUBLIC_FIREBASE_CONFIG.storageBucket,
    messagingSenderId:
      fromEnv.messagingSenderId || DEFAULT_PUBLIC_FIREBASE_CONFIG.messagingSenderId,
    appId: fromEnv.appId || DEFAULT_PUBLIC_FIREBASE_CONFIG.appId,
    measurementId: fromEnv.measurementId || DEFAULT_PUBLIC_FIREBASE_CONFIG.measurementId,
  };
}

export function isFirebaseReady(): boolean {
  if (isTestMode()) return false;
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
