import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateProfile,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  getFirebaseEnvConfig,
  isFirebaseReady,
  type FirebaseEnvConfig,
} from "./firebase";
import { publicDoctorToListing, upsertDoctorDirectoryCloud } from "./firestoreSync";
import type { ClinicianListing } from "../types/mark2";

export type AuthRole = "patient" | "doctor";
export type AuthProviderKind = "local" | "firebase";

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: AuthRole;
  specialty?: string;
  clinicName?: string;
  createdAt: string;
  authProvider: AuthProviderKind;
}

interface StoredAccountRecord extends AuthUser {
  passwordSalt: string;
  passwordHash: string;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export const AUTH_ACCOUNTS_KEY = "mark2_auth_accounts_v1";
export const AUTH_SESSION_KEY = "mark2_auth_session_v1";

export const MARK2_AUTH_SPECIALTIES = [
  "Internal Medicine",
  "Family Medicine",
  "Obesity Medicine",
  "Endocrinology",
  "Cardiology",
  "Gastroenterology",
  "Nephrology",
  "Urology",
  "Hematology",
  "Oncology",
  "Pulmonology",
  "Rheumatology",
  "Neurology",
  "Psychiatry",
  "Dermatology",
  "Orthopedics",
  "OB-GYN",
  "Pediatrics",
  "Ophthalmology",
  "ENT",
  "Allergy & Immunology",
  "Infectious Disease",
  "General Surgery",
  "Dentistry",
  "Registered Dietitian",
] as const;

export type FirebaseClientConfig = FirebaseEnvConfig;

export function getFirebaseConfig(): FirebaseClientConfig {
  return getFirebaseEnvConfig();
}

export function isFirebaseConfigured(): boolean {
  return isFirebaseReady();
}

function friendlyFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === "object" && "code" in err ? String((err as { code: unknown }).code) : "";
  if (code.includes("email-already-in-use")) return "An account with this email already exists. Please sign in instead.";
  if (code.includes("invalid-email")) return "Please enter a valid email address.";
  if (code.includes("weak-password")) return "Password must be at least 6 characters.";
  if (code.includes("user-not-found") || code.includes("invalid-credential") || code.includes("wrong-password")) {
    return "Incorrect email or password. Please try again.";
  }
  if (code.includes("popup-closed-by-user")) return "Google sign-in popup was closed before completing.";
  if (code.includes("popup-blocked")) return "Browser blocked the Google sign-in popup. Please allow popups for this site.";
  if (code.includes("operation-not-allowed")) return "This sign-in method isn't enabled in Firebase Console yet.";
  return err instanceof Error ? err.message : "Authentication failed. Please try again.";
}

async function upsertFirestoreUserProfile(user: AuthUser): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  try {
    const clean = JSON.parse(
      JSON.stringify({
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        ...(user.specialty ? { specialty: user.specialty } : {}),
        ...(user.clinicName ? { clinicName: user.clinicName } : {}),
        createdAt: user.createdAt,
      })
    ) as Record<string, unknown>;
    await setDoc(doc(db, "users", user.id), clean, { merge: true });
    if (user.role === "doctor") {
      await upsertDoctorDirectoryCloud({
        id: user.id,
        fullName: user.fullName,
        specialty: user.specialty || "Internal Medicine",
        clinicName: user.clinicName,
        doctorEmail: user.email,
        consultationMode: "Both",
        createdAt: user.createdAt,
      });
    }
  } catch {
    // Non-blocking if Firestore rules/DB are still initializing
  }
}

async function loadFirestoreUserProfile(uid: string): Promise<Partial<AuthUser> | null> {
  const db = getFirebaseDb();
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) return null;
    return snap.data() as Partial<AuthUser>;
  } catch {
    return null;
  }
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function toPublicUser(rec: StoredAccountRecord): AuthUser {
  return {
    id: rec.id,
    fullName: rec.fullName,
    email: rec.email,
    role: rec.role,
    specialty: rec.specialty,
    clinicName: rec.clinicName,
    createdAt: rec.createdAt,
    authProvider: rec.authProvider,
  };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(email));
}

function deterministicFallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `fb-${(h2 >>> 0).toString(16).padStart(8, "0")}${(h1 >>> 0).toString(16).padStart(8, "0")}`;
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  const material = `${salt}::mark2-care::${password}`;
  try {
    if (typeof globalThis.crypto?.subtle?.digest === "function") {
      const encoded = new TextEncoder().encode(material);
      const buf = await globalThis.crypto.subtle.digest("SHA-256", encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Fall back safely on restricted non-HTTPS contexts
  }
  return deterministicFallbackHash(material);
}

function makeSalt(): string {
  try {
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      const bytes = new Uint8Array(12);
      globalThis.crypto.getRandomValues(bytes);
      return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // ignore
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
}

function readAccounts(storage: StorageLike | null): StoredAccountRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(AUTH_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAccountRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAccounts(storage: StorageLike | null, accounts: StoredAccountRecord[]): void {
  if (!storage) return;
  try {
    storage.setItem(AUTH_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore quota issues
  }
}

function writeSession(storage: StorageLike | null, user: AuthUser | null): void {
  if (!storage) return;
  try {
    if (user) storage.setItem(AUTH_SESSION_KEY, JSON.stringify({ userId: user.id, role: user.role }));
    else storage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // ignore
  }
}

export function loadSessionUser(storage: StorageLike | null = getDefaultStorage()): AuthUser | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as { userId?: string };
    if (!session?.userId) return null;
    const account = readAccounts(storage).find((a) => a.id === session.userId);
    return account ? toPublicUser(account) : null;
  } catch {
    return null;
  }
}

export interface CreateAccountInput {
  fullName: string;
  email: string;
  password: string;
  role: AuthRole;
  specialty?: string;
  clinicName?: string;
}

export interface AuthResult {
  ok: boolean;
  user?: AuthUser;
  error?: string;
}

export async function createLocalAccount(
  input: CreateAccountInput,
  storage: StorageLike | null = getDefaultStorage()
): Promise<AuthResult> {
  const fullName = input.fullName.trim();
  const email = normalizeEmail(input.email);
  const password = input.password;

  if (fullName.length < 2) {
    return { ok: false, error: "Please enter your full name." };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters." };
  }

  const accounts = readAccounts(storage);
  if (accounts.some((a) => normalizeEmail(a.email) === email)) {
    return { ok: false, error: "An account with this email already exists. Please sign in instead." };
  }

  const passwordSalt = makeSalt();
  const passwordHash = await hashPassword(password, passwordSalt);
  const record: StoredAccountRecord = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fullName,
    email,
    role: input.role,
    specialty: input.role === "doctor" ? input.specialty?.trim() || "Internal Medicine" : undefined,
    clinicName: input.role === "doctor" ? input.clinicName?.trim() || undefined : undefined,
    createdAt: new Date().toISOString(),
    authProvider: "local",
    passwordSalt,
    passwordHash,
  };

  writeAccounts(storage, [...accounts, record]);
  const pub = toPublicUser(record);
  writeSession(storage, pub);
  return { ok: true, user: pub };
}

export async function signInLocalAccount(
  emailInput: string,
  password: string,
  storage: StorageLike | null = getDefaultStorage()
): Promise<AuthResult> {
  const email = normalizeEmail(emailInput);
  if (!isValidEmail(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!password) {
    return { ok: false, error: "Please enter your password." };
  }

  const accounts = readAccounts(storage);
  const match = accounts.find((a) => normalizeEmail(a.email) === email);
  if (!match) {
    return { ok: false, error: "No account found for that email. Try creating an account first." };
  }

  const candidateHash = await hashPassword(password, match.passwordSalt);
  if (candidateHash !== match.passwordHash) {
    return { ok: false, error: "Incorrect password. Please try again." };
  }

  const pub = toPublicUser(match);
  writeSession(storage, pub);
  return { ok: true, user: pub };
}

export function updateLocalAccount(
  userId: string,
  patch: Partial<Pick<AuthUser, "fullName" | "role" | "specialty" | "clinicName">>,
  storage: StorageLike | null = getDefaultStorage()
): AuthResult {
  const accounts = readAccounts(storage);
  const idx = accounts.findIndex((a) => a.id === userId);
  if (idx < 0) return { ok: false, error: "Account not found." };

  const current = accounts[idx];
  const nextRole = patch.role ?? current.role;
  const nextFullName = patch.fullName !== undefined ? patch.fullName.trim() : current.fullName;
  if (nextFullName.length < 2) {
    return { ok: false, error: "Full name must be at least 2 characters." };
  }

  const updated: StoredAccountRecord = {
    ...current,
    fullName: nextFullName,
    role: nextRole,
    specialty:
      nextRole === "doctor" ? (patch.specialty ?? current.specialty ?? "Internal Medicine") : undefined,
    clinicName: nextRole === "doctor" ? (patch.clinicName ?? current.clinicName) : undefined,
  };
  const nextAccounts = accounts.map((a, i) => (i === idx ? updated : a));
  writeAccounts(storage, nextAccounts);
  const pub = toPublicUser(updated);
  writeSession(storage, pub);
  return { ok: true, user: pub };
}

export function signOutLocalSession(storage: StorageLike | null = getDefaultStorage()): void {
  writeSession(storage, null);
}

export function getUserInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "GU";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Converts all locally registered Doctor accounts into public ClinicianListing cards
 * (never exposes password hash or salt) so patients can immediately find newly created doctors.
 */
export function getRegisteredDoctorListings(
  storage: StorageLike | null = getDefaultStorage()
): ClinicianListing[] {
  return readAccounts(storage)
    .filter((a) => a.role === "doctor" && a.fullName.trim().length > 0)
    .map((docAcct) =>
      publicDoctorToListing({
        id: docAcct.id,
        fullName: docAcct.fullName,
        specialty: docAcct.specialty || "Internal Medicine",
        clinicName: docAcct.clinicName,
        doctorEmail: docAcct.email,
        consultationMode: "Both",
        createdAt: docAcct.createdAt,
      })
    );
}

export interface AuthModalState {
  open: boolean;
  tab: "signin" | "signup";
  defaultRole: AuthRole;
}

interface AuthContextValue {
  user: AuthUser | null;
  firebaseConfigured: boolean;
  authModal: AuthModalState;
  authToast: string;
  clearAuthToast: () => void;
  openAuthModal: (tab?: "signin" | "signup", defaultRole?: AuthRole) => void;
  closeAuthModal: () => void;
  createAccount: (input: CreateAccountInput) => Promise<AuthResult>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signInWithGoogle: (defaultRole?: AuthRole) => Promise<AuthResult>;
  updateAccount: (
    patch: Partial<Pick<AuthUser, "fullName" | "role" | "specialty" | "clinicName">>
  ) => AuthResult;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const firebaseConfigured = isFirebaseConfigured();
  const [user, setUser] = useState<AuthUser | null>(() =>
    firebaseConfigured ? null : loadSessionUser()
  );
  const [authModal, setAuthModal] = useState<AuthModalState>({
    open: false,
    tab: "signin",
    defaultRole: "patient",
  });
  const [authToast, setAuthToast] = useState("");

  // Subscribe to Firebase Auth state when configured
  useEffect(() => {
    if (!firebaseConfigured) return;
    const auth = getFirebaseAuth();
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        return;
      }
      const remote = await loadFirestoreUserProfile(fbUser.uid);
      const role: AuthRole = remote?.role === "doctor" ? "doctor" : "patient";
      const mapped: AuthUser = {
        id: fbUser.uid,
        fullName: remote?.fullName || fbUser.displayName || fbUser.email?.split("@")[0] || "MarkCare User",
        email: fbUser.email || remote?.email || "",
        role,
        specialty: remote?.specialty,
        clinicName: remote?.clinicName,
        createdAt: remote?.createdAt || fbUser.metadata.creationTime || new Date().toISOString(),
        authProvider: "firebase",
      };
      setUser(mapped);
    });
    return () => unsub();
  }, [firebaseConfigured]);

  useEffect(() => {
    if (!authToast) return;
    const t = window.setTimeout(() => setAuthToast(""), 4200);
    return () => window.clearTimeout(t);
  }, [authToast]);

  const openAuthModal = useCallback((tab: "signin" | "signup" = "signin", defaultRole: AuthRole = "patient") => {
    setAuthModal({ open: true, tab, defaultRole });
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModal((prev) => ({ ...prev, open: false }));
  }, []);

  const createAccount = useCallback(async (input: CreateAccountInput): Promise<AuthResult> => {
    if (firebaseConfigured) {
      const auth = getFirebaseAuth();
      if (auth) {
        try {
          const fullName = input.fullName.trim();
          const email = normalizeEmail(input.email);
          if (fullName.length < 2) return { ok: false, error: "Please enter your full name." };
          if (!isValidEmail(email)) return { ok: false, error: "Please enter a valid email address." };
          if (input.password.length < 6) return { ok: false, error: "Password must be at least 6 characters." };

          const cred = await createUserWithEmailAndPassword(auth, email, input.password);
          await firebaseUpdateProfile(cred.user, { displayName: fullName });
          const newUser: AuthUser = {
            id: cred.user.uid,
            fullName,
            email,
            role: input.role,
            specialty: input.role === "doctor" ? input.specialty?.trim() || "Internal Medicine" : undefined,
            clinicName: input.role === "doctor" ? input.clinicName?.trim() || undefined : undefined,
            createdAt: new Date().toISOString(),
            authProvider: "firebase",
          };
          await upsertFirestoreUserProfile(newUser);
          setUser(newUser);
          setAuthToast(`Welcome, ${newUser.fullName.split(" ")[0]}! Signed in as ${newUser.role === "doctor" ? "Doctor" : "Patient"}.`);
          return { ok: true, user: newUser };
        } catch (err) {
          return { ok: false, error: friendlyFirebaseAuthError(err) };
        }
      }
    }
    const res = await createLocalAccount(input);
    if (res.ok && res.user) {
      setUser(res.user);
      setAuthToast(`Welcome, ${res.user.fullName.split(" ")[0]}! Signed in as ${res.user.role === "doctor" ? "Doctor" : "Patient"}.`);
    }
    return res;
  }, [firebaseConfigured]);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (firebaseConfigured) {
      const auth = getFirebaseAuth();
      if (auth) {
        try {
          const cleanEmail = normalizeEmail(email);
          if (!isValidEmail(cleanEmail)) return { ok: false, error: "Please enter a valid email address." };
          const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
          const remote = await loadFirestoreUserProfile(cred.user.uid);
          const mapped: AuthUser = {
            id: cred.user.uid,
            fullName: remote?.fullName || cred.user.displayName || cleanEmail.split("@")[0],
            email: cred.user.email || cleanEmail,
            role: remote?.role === "doctor" ? "doctor" : "patient",
            specialty: remote?.specialty,
            clinicName: remote?.clinicName,
            createdAt: remote?.createdAt || new Date().toISOString(),
            authProvider: "firebase",
          };
          setUser(mapped);
          if (mapped.role === "doctor") {
            void upsertDoctorDirectoryCloud({
              id: mapped.id,
              fullName: mapped.fullName,
              specialty: mapped.specialty || "Internal Medicine",
              clinicName: mapped.clinicName,
              doctorEmail: mapped.email,
              consultationMode: "Both",
              createdAt: mapped.createdAt,
            });
          }
          setAuthToast(`Welcome back, ${mapped.fullName.split(" ")[0]}!`);
          return { ok: true, user: mapped };
        } catch (err) {
          return { ok: false, error: friendlyFirebaseAuthError(err) };
        }
      }
    }
    const res = await signInLocalAccount(email, password);
    if (res.ok && res.user) {
      setUser(res.user);
      setAuthToast(`Welcome back, ${res.user.fullName.split(" ")[0]}!`);
    }
    return res;
  }, [firebaseConfigured]);

  const signInWithGoogle = useCallback(async (defaultRole: AuthRole = "patient"): Promise<AuthResult> => {
    const auth = getFirebaseAuth();
    if (!firebaseConfigured || !auth) {
      return { ok: false, error: "Google sign-in requires Firebase configuration." };
    }
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const remote = await loadFirestoreUserProfile(cred.user.uid);
      const mapped: AuthUser = {
        id: cred.user.uid,
        fullName: remote?.fullName || cred.user.displayName || cred.user.email?.split("@")[0] || "MarkCare User",
        email: cred.user.email || "",
        role: remote?.role === "doctor" ? "doctor" : defaultRole,
        specialty: remote?.specialty,
        clinicName: remote?.clinicName,
        createdAt: remote?.createdAt || new Date().toISOString(),
        authProvider: "firebase",
      };
      if (!remote || mapped.role === "doctor") {
        await upsertFirestoreUserProfile(mapped);
      }
      setUser(mapped);
      setAuthToast(`Welcome, ${mapped.fullName.split(" ")[0]}!`);
      return { ok: true, user: mapped };
    } catch (err) {
      return { ok: false, error: friendlyFirebaseAuthError(err) };
    }
  }, [firebaseConfigured]);

  const updateAccount = useCallback(
    (patch: Partial<Pick<AuthUser, "fullName" | "role" | "specialty" | "clinicName">>): AuthResult => {
      if (!user) return { ok: false, error: "Not signed in." };
      if (user.authProvider === "firebase") {
        const nextRole = patch.role ?? user.role;
        const nextName = patch.fullName !== undefined ? patch.fullName.trim() : user.fullName;
        if (nextName.length < 2) return { ok: false, error: "Full name must be at least 2 characters." };
        const updated: AuthUser = {
          ...user,
          fullName: nextName,
          role: nextRole,
          specialty: nextRole === "doctor" ? patch.specialty ?? user.specialty ?? "Internal Medicine" : undefined,
          clinicName: nextRole === "doctor" ? patch.clinicName ?? user.clinicName : undefined,
        };
        setUser(updated);
        void upsertFirestoreUserProfile(updated);
        setAuthToast("Account details updated.");
        return { ok: true, user: updated };
      }
      const res = updateLocalAccount(user.id, patch);
      if (res.ok && res.user) {
        setUser(res.user);
        setAuthToast("Account details updated.");
      }
      return res;
    },
    [user]
  );

  const signOut = useCallback(() => {
    if (firebaseConfigured) {
      const auth = getFirebaseAuth();
      if (auth) void firebaseSignOut(auth);
    }
    signOutLocalSession();
    setUser(null);
    setAuthToast("Signed out safely. Your saved lab reports and charts remain on this device.");
  }, [firebaseConfigured]);

  const clearAuthToast = useCallback(() => setAuthToast(""), []);

  return React.createElement(
    AuthContext.Provider,
    {
      value: {
        user,
        firebaseConfigured,
        authModal,
        authToast,
        clearAuthToast,
        openAuthModal,
        closeAuthModal,
        createAccount,
        signIn,
        signInWithGoogle,
        updateAccount,
        signOut,
      },
    },
    children
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
