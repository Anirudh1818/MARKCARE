import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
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
import {
  publicDoctorToListing,
  upsertDoctorDirectoryCloud,
  type PublicDoctorDirectoryEntry,
} from "./firestoreSync";
import type { ClinicianListing } from "../types/mark2";

export type AuthRole = "patient" | "doctor";
export type AuthProviderKind = "local" | "firebase";
export type DoctorConsultMode = "Telehealth" | "In-person" | "Both";

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  role: AuthRole;
  specialty?: string;
  clinicName?: string;
  licenseNumber?: string;
  city?: string;
  state?: string;
  zip?: string;
  consultationMode?: DoctorConsultMode;
  emailVerified?: boolean;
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
export const REGISTERED_DOCTORS_CACHE_KEY = "markcare:directory:doctors_cache:v2";
const LEGACY_DOCTORS_CACHE_KEY = "mark2_registered_doctors_v1";
const LAST_KNOWN_ROLE_KEY = "markcare:auth:last_role_v1";

/**
 * Pure helper resolving an account's role on session hydration so a failed or
 * delayed `users/{uid}` read NEVER silently downgrades a Doctor account to Patient.
 */
export function resolveHydratedRole(opts: {
  remoteRole?: string | null;
  doctorDocExists: boolean;
  cachedRole?: AuthRole | null;
}): AuthRole {
  if (opts.remoteRole === "doctor") return "doctor";
  if (opts.remoteRole === "patient") return "patient";
  if (opts.doctorDocExists) return "doctor";
  if (opts.cachedRole === "doctor") return "doctor";
  return "patient";
}

export type RoleGateDecision =
  | { allow: true; role: AuthRole; needsDoctorRegistration: boolean }
  | { allow: false; error: string; conflictRole: AuthRole };

/**
 * Pure strict portal role-enforcement check used for both Email/Password AND
 * Google sign-in across Firebase and local modes.
 */
export function evaluatePortalRoleGate(
  expectedRole: AuthRole | undefined,
  existingRole: AuthRole | null,
  doctorDocExists: boolean,
  isNewGoogleUser = false
): RoleGateDecision {
  const actualRole: AuthRole | null =
    existingRole === "doctor" || existingRole === "patient"
      ? existingRole
      : doctorDocExists
      ? "doctor"
      : null;

  if (expectedRole === "doctor") {
    if (actualRole === "patient") {
      return {
        allow: false,
        conflictRole: "patient",
        error:
          "This email is already registered as a Patient account. Doctor Login only accepts Doctor accounts — please use a separate email to create a Doctor account, or sign in via Patient Sign In.",
      };
    }
    if (actualRole === "doctor") {
      return { allow: true, role: "doctor", needsDoctorRegistration: false };
    }
    return { allow: true, role: "doctor", needsDoctorRegistration: isNewGoogleUser };
  }

  if (expectedRole === "patient") {
    if (actualRole === "doctor") {
      return {
        allow: false,
        conflictRole: "doctor",
        error: "This email is registered as a Doctor account — please use Doctor Login.",
      };
    }
    return { allow: true, role: "patient", needsDoctorRegistration: false };
  }

  return { allow: true, role: actualRole ?? "patient", needsDoctorRegistration: false };
}

function readLastKnownRoleMap(storage: StorageLike | null): Record<string, AuthRole> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(LAST_KNOWN_ROLE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, AuthRole>) : {};
  } catch {
    return {};
  }
}

export function rememberUserRole(
  uid: string,
  role: AuthRole,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage || !uid) return;
  try {
    const map = readLastKnownRoleMap(storage);
    map[uid] = role;
    storage.setItem(LAST_KNOWN_ROLE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function getLastKnownRole(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): AuthRole | null {
  if (!storage || !uid) return null;
  const val = readLastKnownRoleMap(storage)[uid];
  return val === "doctor" || val === "patient" ? val : null;
}

/**
 * Explicit in-flight auth transaction lock preventing `onAuthStateChanged` from
 * prematurely hydrating a brand-new Doctor as `"patient"` before `users/{uid}`
 * and `doctors/{uid}` finish writing.
 */
let authTransactionInProgress = false;
let pendingGoogleDoctorUid: string | null = null;

export function isAuthTransactionLocked(): boolean {
  return authTransactionInProgress || pendingGoogleDoctorUid !== null;
}

export function setAuthTransactionLockForTest(locked: boolean): void {
  authTransactionInProgress = locked;
  if (!locked) pendingGoogleDoctorUid = null;
}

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
  const suffix = code ? ` (${code})` : "";
  if (code.includes("email-already-in-use")) {
    return `An account with this email already exists. Please sign in instead.${suffix}`;
  }
  if (code.includes("invalid-email")) {
    return `Please enter a valid email address.${suffix}`;
  }
  if (code.includes("weak-password")) {
    return `Password must be at least 6 characters.${suffix}`;
  }
  if (code.includes("user-not-found") || code.includes("invalid-credential") || code.includes("wrong-password")) {
    return `Incorrect email or password. Please try again.${suffix}`;
  }
  if (code.includes("unauthorized-domain")) {
    return `This domain is not authorized in Firebase Authentication Settings.${suffix}`;
  }
  if (code.includes("popup-closed-by-user")) {
    return `Google sign-in popup was closed before completing.${suffix}`;
  }
  if (code.includes("popup-blocked")) {
    return `Browser blocked the Google sign-in popup. Please allow popups for this site.${suffix}`;
  }
  if (code.includes("operation-not-allowed")) {
    return `This sign-in method isn't enabled in Firebase Console yet.${suffix}`;
  }
  if (code.includes("permission-denied")) {
    return `Permission denied by Firestore rules. Confirm the latest rules are published.${suffix}`;
  }
  return err instanceof Error ? `${err.message}${suffix}` : `Authentication failed. Please try again.${suffix}`;
}

async function upsertFirestoreUserProfile(
  user: AuthUser
): Promise<{ ok: boolean; publishedDoctor: boolean; error?: string }> {
  // Always keep public cache updated when user is a doctor (strictly WITHOUT email/credentials)
  if (user.role === "doctor") {
    cacheRegisteredDoctorLocally(user);
  }
  const db = getFirebaseDb();
  if (!db) {
    return { ok: true, publishedDoctor: user.role === "doctor" };
  }
  try {
    const clean = JSON.parse(
      JSON.stringify({
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        ...(user.specialty ? { specialty: user.specialty } : {}),
        ...(user.clinicName ? { clinicName: user.clinicName } : {}),
        ...(user.licenseNumber ? { licenseNumber: user.licenseNumber } : {}),
        ...(user.city ? { city: user.city } : {}),
        ...(user.state ? { state: user.state } : {}),
        ...(user.zip ? { zip: user.zip } : {}),
        ...(user.consultationMode ? { consultationMode: user.consultationMode } : {}),
        createdAt: user.createdAt,
        updatedAt: new Date().toISOString(),
      })
    ) as Record<string, unknown>;
    // Always remember last-known role for this UID locally to guard reload hydration
    rememberUserRole(user.id, user.role);
    // Sequential write: ALWAYS write private users/{uid} FIRST, then public doctors/{uid} SECOND (ZERO email)
    await setDoc(doc(db, "users", user.id), clean, { merge: true });

    if (user.role === "doctor") {
      const pubRes = await upsertDoctorDirectoryCloud({
        id: user.id,
        uid: user.id,
        doctorUid: user.id,
        name: user.fullName,
        fullName: user.fullName,
        specialty: user.specialty || "Internal Medicine",
        clinicName: user.clinicName,
        licenseNumber: user.licenseNumber,
        city: user.city,
        state: user.state,
        zip: user.zip,
        consultationMode: user.consultationMode || "Both",
        updatedAt: new Date().toISOString(),
      });
      if (!pubRes.ok) {
        return { ok: false, publishedDoctor: false, error: pubRes.error };
      }
      return { ok: true, publishedDoctor: true };
    }
    return { ok: true, publishedDoctor: false };
  } catch (err) {
    return {
      ok: false,
      publishedDoctor: false,
      error: err instanceof Error ? err.message : "Could not save user profile to Firestore.",
    };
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

async function loadFirestoreDoctorDoc(uid: string): Promise<Partial<AuthUser> | null> {
  const db = getFirebaseDb();
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, "doctors", uid));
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
    licenseNumber: rec.licenseNumber,
    city: rec.city,
    state: rec.state,
    zip: rec.zip,
    consultationMode: rec.consultationMode,
    createdAt: rec.createdAt,
    authProvider: rec.authProvider,
  };
}

function readDoctorDirectoryCache(storage: StorageLike | null): PublicDoctorDirectoryEntry[] {
  if (!storage) return [];
  try {
    const raw =
      storage.getItem(REGISTERED_DOCTORS_CACHE_KEY) ||
      storage.getItem(LEGACY_DOCTORS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Sanitize legacy cached entries so no login email or auth fields ever leak into memory/UI
    return parsed.map((item) => {
      const rec = item as Record<string, unknown>;
      const uid = String(rec.doctorUid || rec.uid || rec.id || "").trim();
      return {
        id: uid,
        uid,
        doctorUid: uid,
        name: typeof rec.name === "string" ? rec.name : undefined,
        fullName: String(rec.fullName || rec.name || "").trim(),
        specialty: String(rec.specialty || "Internal Medicine"),
        clinicName: typeof rec.clinicName === "string" ? rec.clinicName : undefined,
        licenseNumber: typeof rec.licenseNumber === "string" ? rec.licenseNumber : undefined,
        city: typeof rec.city === "string" ? rec.city : undefined,
        state: typeof rec.state === "string" ? rec.state : undefined,
        zip: typeof rec.zip === "string" ? rec.zip : undefined,
        consultationMode:
          rec.consultationMode === "Telehealth" || rec.consultationMode === "In-person"
            ? rec.consultationMode
            : "Both",
        updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : undefined,
      };
    });
  } catch {
    return [];
  }
}

export function cacheRegisteredDoctorLocally(
  user: AuthUser,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage || user.role !== "doctor" || !user.fullName.trim()) return;
  try {
    const entry: PublicDoctorDirectoryEntry = {
      id: user.id,
      uid: user.id,
      doctorUid: user.id,
      name: user.fullName.trim(),
      fullName: user.fullName.trim(),
      specialty: user.specialty?.trim() || "Internal Medicine",
      clinicName: user.clinicName?.trim() || undefined,
      licenseNumber: user.licenseNumber?.trim() || undefined,
      city: user.city?.trim() || undefined,
      state: user.state?.trim().toUpperCase() || undefined,
      zip: user.zip?.trim() || undefined,
      consultationMode: user.consultationMode || "Both",
      updatedAt: new Date().toISOString(),
    };
    const existing = readDoctorDirectoryCache(storage).filter(
      (d) => d.id !== entry.id && d.doctorUid !== entry.id
    );
    storage.setItem(REGISTERED_DOCTORS_CACHE_KEY, JSON.stringify([entry, ...existing]));
  } catch {
    // ignore storage errors
  }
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
  licenseNumber?: string;
  city?: string;
  state?: string;
  zip?: string;
  consultationMode?: DoctorConsultMode;
}

export interface PendingDoctorGoogleProfile {
  uid: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface CompleteGoogleDoctorInput {
  fullName: string;
  specialty: string;
  licenseNumber: string;
  city: string;
  state: string;
  zip?: string;
  clinicName?: string;
  consultationMode: DoctorConsultMode;
}

export interface AuthResult {
  ok: boolean;
  user?: AuthUser;
  error?: string;
  conflictRole?: AuthRole;
  needsDoctorRegistration?: boolean;
  pendingDoctorGoogle?: PendingDoctorGoogleProfile;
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
    licenseNumber: input.role === "doctor" ? input.licenseNumber?.trim() || undefined : undefined,
    city: input.role === "doctor" ? input.city?.trim() || undefined : undefined,
    state: input.role === "doctor" ? input.state?.trim().toUpperCase() || undefined : undefined,
    zip: input.role === "doctor" ? input.zip?.trim() || undefined : undefined,
    consultationMode: input.role === "doctor" ? input.consultationMode || "Both" : undefined,
    createdAt: new Date().toISOString(),
    authProvider: "local",
    passwordSalt,
    passwordHash,
  };

  writeAccounts(storage, [...accounts, record]);
  const pub = toPublicUser(record);
  rememberUserRole(pub.id, pub.role, storage);
  if (pub.role === "doctor") {
    cacheRegisteredDoctorLocally(pub, storage);
  }
  writeSession(storage, pub);
  return { ok: true, user: pub };
}

export async function signInLocalAccount(
  emailInput: string,
  password: string,
  storage: StorageLike | null = getDefaultStorage(),
  expectedRole?: AuthRole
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

  const gate = evaluatePortalRoleGate(expectedRole, match.role, match.role === "doctor", false);
  if (!gate.allow) {
    return { ok: false, error: gate.error, conflictRole: gate.conflictRole };
  }

  const pub = toPublicUser(match);
  rememberUserRole(pub.id, pub.role, storage);
  writeSession(storage, pub);
  return { ok: true, user: pub };
}

export function updateLocalAccount(
  userId: string,
  patch: Partial<
    Pick<
      AuthUser,
      | "fullName"
      | "role"
      | "specialty"
      | "clinicName"
      | "licenseNumber"
      | "city"
      | "state"
      | "zip"
      | "consultationMode"
    >
  >,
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
    licenseNumber: nextRole === "doctor" ? (patch.licenseNumber ?? current.licenseNumber) : undefined,
    city: nextRole === "doctor" ? (patch.city ?? current.city) : undefined,
    state: nextRole === "doctor" ? (patch.state ?? current.state)?.toUpperCase() : undefined,
    zip: nextRole === "doctor" ? (patch.zip ?? current.zip) : undefined,
    consultationMode: nextRole === "doctor" ? (patch.consultationMode ?? current.consultationMode ?? "Both") : undefined,
  };
  const nextAccounts = accounts.map((a, i) => (i === idx ? updated : a));
  writeAccounts(storage, nextAccounts);
  const pub = toPublicUser(updated);
  if (pub.role === "doctor") {
    cacheRegisteredDoctorLocally(pub, storage);
  }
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
 * Strict access guard for the Clinician Portal.
 * Returns true ONLY for authenticated Doctor accounts (never guests or patients).
 */
export function canAccessClinicianPortal(user: AuthUser | null): boolean {
  if (!user || user.role !== "doctor") return false;
  return true;
}

/**
 * Converts all locally registered Doctor accounts into public ClinicianListing cards
 * (STRICTLY never exposes email, password hash, or salt) so patients can immediately find newly created doctors.
 */
export function getRegisteredDoctorListings(
  storage: StorageLike | null = getDefaultStorage()
): ClinicianListing[] {
  const fromAccounts = readAccounts(storage)
    .filter((a) => a.role === "doctor" && a.fullName.trim().length > 0)
    .map((docAcct) =>
      publicDoctorToListing({
        id: docAcct.id,
        uid: docAcct.id,
        doctorUid: docAcct.id,
        fullName: docAcct.fullName,
        specialty: docAcct.specialty || "Internal Medicine",
        clinicName: docAcct.clinicName,
        licenseNumber: docAcct.licenseNumber,
        city: docAcct.city,
        state: docAcct.state,
        zip: docAcct.zip,
        consultationMode: docAcct.consultationMode || "Both",
      })
    );
  const fromCache = readDoctorDirectoryCache(storage).map(publicDoctorToListing);
  const seen = new Set<string>();
  const out: ClinicianListing[] = [];
  for (const d of [...fromCache, ...fromAccounts]) {
    const key = (d.doctorUid || d.id).trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

export interface AuthModalState {
  open: boolean;
  tab: "signin" | "signup";
  defaultRole: AuthRole;
  lockRole?: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  firebaseConfigured: boolean;
  authModal: AuthModalState;
  authToast: string;
  clearAuthToast: () => void;
  openAuthModal: (tab?: "signin" | "signup", defaultRole?: AuthRole, lockRole?: boolean) => void;
  closeAuthModal: () => void;
  createAccount: (input: CreateAccountInput) => Promise<AuthResult>;
  signIn: (email: string, password: string, expectedRole?: AuthRole) => Promise<AuthResult>;
  signInWithGoogle: (expectedRole?: AuthRole) => Promise<AuthResult>;
  completePendingGoogleDoctor: (
    pending: PendingDoctorGoogleProfile,
    details: CompleteGoogleDoctorInput
  ) => Promise<AuthResult>;
  cancelPendingGoogleDoctor: () => Promise<void>;
  resendVerificationEmail: () => Promise<{ ok: boolean; message: string }>;
  refreshEmailVerification: () => Promise<{ ok: boolean; verified: boolean; message: string }>;
  publishDoctorToDirectory: () => Promise<{ ok: boolean; error?: string }>;
  updateAccount: (
    patch: Partial<
      Pick<
        AuthUser,
        | "fullName"
        | "role"
        | "specialty"
        | "clinicName"
        | "licenseNumber"
        | "city"
        | "state"
        | "zip"
        | "consultationMode"
      >
    >
  ) => AuthResult;
  signOut: () => void;
  signOutAsync: () => Promise<void>;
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
      // CRITICAL: Never run premature hydration while sign-up / sign-in / Google registration is in flight
      if (isAuthTransactionLocked()) {
        return;
      }
      if (!fbUser) {
        setUser(null);
        return;
      }
      const remote = await loadFirestoreUserProfile(fbUser.uid);
      if (isAuthTransactionLocked()) {
        return;
      }
      // If users/{uid} is missing or failed to load, check public doctors/{uid} & cached role
      const doctorDoc =
        remote?.role === "doctor" || remote?.role === "patient"
          ? null
          : await loadFirestoreDoctorDoc(fbUser.uid);
      if (isAuthTransactionLocked()) {
        return;
      }
      const cachedRole = getLastKnownRole(fbUser.uid);
      const role = resolveHydratedRole({
        remoteRole: remote?.role ?? null,
        doctorDocExists: Boolean(doctorDoc),
        cachedRole,
      });

      const mapped: AuthUser = {
        id: fbUser.uid,
        fullName:
          remote?.fullName ||
          doctorDoc?.fullName ||
          fbUser.displayName ||
          fbUser.email?.split("@")[0] ||
          "MarkCare User",
        email: fbUser.email || remote?.email || "",
        role,
        specialty: remote?.specialty || doctorDoc?.specialty,
        clinicName: remote?.clinicName || doctorDoc?.clinicName,
        licenseNumber: remote?.licenseNumber || doctorDoc?.licenseNumber,
        city: remote?.city || doctorDoc?.city,
        state: remote?.state || doctorDoc?.state,
        zip: remote?.zip || doctorDoc?.zip,
        consultationMode: remote?.consultationMode || doctorDoc?.consultationMode,
        emailVerified: fbUser.emailVerified,
        createdAt: remote?.createdAt || fbUser.metadata.creationTime || new Date().toISOString(),
        authProvider: "firebase",
      };
      rememberUserRole(mapped.id, mapped.role);
      if (mapped.role === "doctor") {
        // Auto-heal users/{uid} (if missing) & backfill public doctors/{uid} (ZERO email)
        void upsertFirestoreUserProfile(mapped);
      }
      setUser(mapped);
    });
    return () => unsub();
  }, [firebaseConfigured]);

  useEffect(() => {
    if (!authToast) return;
    const t = window.setTimeout(() => setAuthToast(""), 4200);
    return () => window.clearTimeout(t);
  }, [authToast]);

  const openAuthModal = useCallback(
    (tab: "signin" | "signup" = "signin", defaultRole: AuthRole = "patient", lockRole = false) => {
      setAuthModal({ open: true, tab, defaultRole, lockRole });
    },
    []
  );

  const closeAuthModal = useCallback(() => {
    setAuthModal((prev) => ({ ...prev, open: false }));
  }, []);

  const createAccount = useCallback(async (input: CreateAccountInput): Promise<AuthResult> => {
    if (firebaseConfigured) {
      const auth = getFirebaseAuth();
      if (!auth) {
        return {
          ok: false,
          error: "Firebase Auth failed to initialize. Check your browser settings and reload.",
        };
      }
      authTransactionInProgress = true;
      try {
        const fullName = input.fullName.trim();
        const email = normalizeEmail(input.email);
        if (fullName.length < 2) return { ok: false, error: "Please enter your full name." };
        if (!isValidEmail(email)) return { ok: false, error: "Please enter a valid email address." };
        if (input.password.length < 6) return { ok: false, error: "Password must be at least 6 characters." };

        const cred = await createUserWithEmailAndPassword(auth, email, input.password);
        await firebaseUpdateProfile(cred.user, { displayName: fullName });
        if (input.role === "doctor") {
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // Non-blocking if email rate-limited
          }
        }
        const newUser: AuthUser = {
          id: cred.user.uid,
          fullName,
          email,
          role: input.role,
          specialty: input.role === "doctor" ? input.specialty?.trim() || "Internal Medicine" : undefined,
          clinicName: input.role === "doctor" ? input.clinicName?.trim() || undefined : undefined,
          licenseNumber: input.role === "doctor" ? input.licenseNumber?.trim() || undefined : undefined,
          city: input.role === "doctor" ? input.city?.trim() || undefined : undefined,
          state: input.role === "doctor" ? input.state?.trim().toUpperCase() || undefined : undefined,
          zip: input.role === "doctor" ? input.zip?.trim() || undefined : undefined,
          consultationMode: input.role === "doctor" ? input.consultationMode || "Both" : undefined,
          emailVerified: cred.user.emailVerified,
          createdAt: new Date().toISOString(),
          authProvider: "firebase",
        };
        // Persist users/{uid} FIRST, doctors/{uid} SECOND (zero email), THEN commit React state
        rememberUserRole(newUser.id, newUser.role);
        const profileRes = await upsertFirestoreUserProfile(newUser);
        setUser(newUser);
        if (!profileRes.ok) {
          setAuthToast(
            `Account created in Firebase Auth, but profile sync returned: ${profileRes.error}`
          );
        } else {
          setAuthToast(
            newUser.role === "doctor"
              ? `Welcome, ${newUser.fullName.split(" ")[0]}! Your Doctor Portal & Find a Doctor listing are live.`
              : `Welcome, ${newUser.fullName.split(" ")[0]}! Signed in as Patient.`
          );
        }
        return { ok: true, user: newUser };
      } catch (err) {
        return { ok: false, error: friendlyFirebaseAuthError(err) };
      } finally {
        authTransactionInProgress = false;
      }
    }
    const res = await createLocalAccount(input);
    if (res.ok && res.user) {
      setUser(res.user);
      setAuthToast(`Welcome, ${res.user.fullName.split(" ")[0]}! Signed in as ${res.user.role === "doctor" ? "Doctor" : "Patient"}.`);
    }
    return res;
  }, [firebaseConfigured]);

  const signIn = useCallback(async (email: string, password: string, expectedRole?: AuthRole): Promise<AuthResult> => {
    if (firebaseConfigured) {
      const auth = getFirebaseAuth();
      if (!auth) {
        return {
          ok: false,
          error: "Firebase Auth failed to initialize. Check your browser settings and reload.",
        };
      }
      authTransactionInProgress = true;
      try {
        const cleanEmail = normalizeEmail(email);
        if (!isValidEmail(cleanEmail)) return { ok: false, error: "Please enter a valid email address." };
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        const remote = await loadFirestoreUserProfile(cred.user.uid);
        const doctorDoc =
          remote?.role === "doctor" || remote?.role === "patient"
            ? null
            : await loadFirestoreDoctorDoc(cred.user.uid);
        const existingRole: AuthRole | null =
          remote?.role === "doctor" || remote?.role === "patient" ? remote.role : null;

        const gate = evaluatePortalRoleGate(expectedRole, existingRole, Boolean(doctorDoc), false);
        if (!gate.allow) {
          try {
            await firebaseSignOut(auth);
          } catch {
            // ignore
          }
          setUser(null);
          return { ok: false, error: gate.error, conflictRole: gate.conflictRole };
        }

        const resolvedRole = gate.role;
        const mapped: AuthUser = {
          id: cred.user.uid,
          fullName:
            remote?.fullName ||
            doctorDoc?.fullName ||
            cred.user.displayName ||
            cleanEmail.split("@")[0],
          email: cred.user.email || cleanEmail,
          role: resolvedRole,
          specialty: remote?.specialty || doctorDoc?.specialty,
          clinicName: remote?.clinicName || doctorDoc?.clinicName,
          licenseNumber: remote?.licenseNumber || doctorDoc?.licenseNumber,
          city: remote?.city || doctorDoc?.city,
          state: remote?.state || doctorDoc?.state,
          zip: remote?.zip || doctorDoc?.zip,
          consultationMode: remote?.consultationMode || doctorDoc?.consultationMode,
          emailVerified: cred.user.emailVerified,
          createdAt: remote?.createdAt || new Date().toISOString(),
          authProvider: "firebase",
        };
        rememberUserRole(mapped.id, mapped.role);
        if (mapped.role === "doctor") {
          const syncRes = await upsertFirestoreUserProfile(mapped);
          setUser(mapped);
          if (!syncRes.ok) {
            setAuthToast(`Signed in, but directory sync reported: ${syncRes.error}`);
            return { ok: true, user: mapped };
          }
        } else {
          setUser(mapped);
        }
        setAuthToast(`Welcome back, ${mapped.fullName.split(" ")[0]}!`);
        return { ok: true, user: mapped };
      } catch (err) {
        return { ok: false, error: friendlyFirebaseAuthError(err) };
      } finally {
        authTransactionInProgress = false;
      }
    }
    const res = await signInLocalAccount(email, password, getDefaultStorage(), expectedRole);
    if (res.ok && res.user) {
      setUser(res.user);
      setAuthToast(`Welcome back, ${res.user.fullName.split(" ")[0]}!`);
    }
    return res;
  }, [firebaseConfigured]);

  const signInWithGoogle = useCallback(async (expectedRole: AuthRole = "patient"): Promise<AuthResult> => {
    const auth = getFirebaseAuth();
    if (!firebaseConfigured || !auth) {
      return { ok: false, error: "Google sign-in requires Firebase configuration." };
    }
    authTransactionInProgress = true;
    try {
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      const remote = await loadFirestoreUserProfile(cred.user.uid);
      const doctorDoc =
        remote?.role === "doctor" || remote?.role === "patient"
          ? null
          : await loadFirestoreDoctorDoc(cred.user.uid);
      const existingRole: AuthRole | null =
        remote?.role === "doctor" || remote?.role === "patient" ? remote.role : null;
      const isNewGoogleUser = !remote && !doctorDoc;

      const gate = evaluatePortalRoleGate(
        expectedRole,
        existingRole,
        Boolean(doctorDoc),
        isNewGoogleUser
      );

      if (!gate.allow) {
        try {
          await firebaseSignOut(auth);
        } catch {
          // ignore
        }
        setUser(null);
        return { ok: false, error: gate.error, conflictRole: gate.conflictRole };
      }

      if (gate.needsDoctorRegistration) {
        const pending: PendingDoctorGoogleProfile = {
          uid: cred.user.uid,
          fullName: cred.user.displayName || cred.user.email?.split("@")[0] || "",
          email: cred.user.email || "",
          emailVerified: cred.user.emailVerified,
          createdAt: new Date().toISOString(),
        };
        // Hold lock so onAuthStateChanged NEVER emits `"patient"` while Doctor completes registration
        pendingGoogleDoctorUid = cred.user.uid;
        return { ok: true, needsDoctorRegistration: true, pendingDoctorGoogle: pending };
      }

      const mapped: AuthUser = {
        id: cred.user.uid,
        fullName:
          remote?.fullName ||
          doctorDoc?.fullName ||
          cred.user.displayName ||
          cred.user.email?.split("@")[0] ||
          "MarkCare User",
        email: cred.user.email || "",
        role: gate.role,
        specialty: remote?.specialty || doctorDoc?.specialty,
        clinicName: remote?.clinicName || doctorDoc?.clinicName,
        licenseNumber: remote?.licenseNumber || doctorDoc?.licenseNumber,
        city: remote?.city || doctorDoc?.city,
        state: remote?.state || doctorDoc?.state,
        zip: remote?.zip || doctorDoc?.zip,
        consultationMode: remote?.consultationMode || doctorDoc?.consultationMode,
        emailVerified: cred.user.emailVerified,
        createdAt: remote?.createdAt || new Date().toISOString(),
        authProvider: "firebase",
      };
      rememberUserRole(mapped.id, mapped.role);
      if (!remote || mapped.role === "doctor") {
        await upsertFirestoreUserProfile(mapped);
      }
      setUser(mapped);
      setAuthToast(`Welcome, ${mapped.fullName.split(" ")[0]}!`);
      return { ok: true, user: mapped };
    } catch (err) {
      return { ok: false, error: friendlyFirebaseAuthError(err) };
    } finally {
      authTransactionInProgress = false;
    }
  }, [firebaseConfigured]);

  const completePendingGoogleDoctor = useCallback(
    async (
      pending: PendingDoctorGoogleProfile,
      details: CompleteGoogleDoctorInput
    ): Promise<AuthResult> => {
      authTransactionInProgress = true;
      try {
        const cleanName = details.fullName.trim();
        if (cleanName.length < 2) {
          return { ok: false, error: "Please enter your full name." };
        }
        if (details.licenseNumber.trim().length < 4) {
          return {
            ok: false,
            error: "Please enter your Medical License or NPI number (at least 4 characters).",
          };
        }
        if (details.city.trim().length < 2) {
          return { ok: false, error: "Please enter your practice city so patients can find you." };
        }
        const newDoctor: AuthUser = {
          id: pending.uid,
          fullName: cleanName,
          email: pending.email,
          role: "doctor",
          specialty: details.specialty.trim() || "Internal Medicine",
          licenseNumber: details.licenseNumber.trim(),
          city: details.city.trim(),
          state: details.state.trim().toUpperCase(),
          zip: details.zip?.trim() || undefined,
          clinicName: details.clinicName?.trim() || undefined,
          consultationMode: details.consultationMode || "Both",
          emailVerified: pending.emailVerified,
          createdAt: pending.createdAt,
          authProvider: "firebase",
        };
        rememberUserRole(newDoctor.id, "doctor");
        const res = await upsertFirestoreUserProfile(newDoctor);
        pendingGoogleDoctorUid = null;
        setUser(newDoctor);
        if (!res.ok) {
          setAuthToast(`Doctor account ready, but directory sync returned: ${res.error}`);
        } else {
          setAuthToast(
            `Welcome, ${newDoctor.fullName.split(" ")[0]}! Your Doctor Portal & Find a Doctor listing are live.`
          );
        }
        return { ok: true, user: newDoctor };
      } catch (err) {
        return { ok: false, error: friendlyFirebaseAuthError(err) };
      } finally {
        authTransactionInProgress = false;
      }
    },
    []
  );

  const cancelPendingGoogleDoctor = useCallback(async () => {
    pendingGoogleDoctorUid = null;
    if (firebaseConfigured) {
      const auth = getFirebaseAuth();
      if (auth) {
        try {
          await firebaseSignOut(auth);
        } catch {
          // ignore
        }
      }
    }
    setUser(null);
  }, [firebaseConfigured]);

  const updateAccount = useCallback(
    (
      patch: Partial<
        Pick<
          AuthUser,
          | "fullName"
          | "role"
          | "specialty"
          | "clinicName"
          | "licenseNumber"
          | "city"
          | "state"
          | "zip"
          | "consultationMode"
        >
      >
    ): AuthResult => {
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
          licenseNumber: nextRole === "doctor" ? patch.licenseNumber ?? user.licenseNumber : undefined,
          city: nextRole === "doctor" ? patch.city ?? user.city : undefined,
          state: nextRole === "doctor" ? (patch.state ?? user.state)?.toUpperCase() : undefined,
          zip: nextRole === "doctor" ? patch.zip ?? user.zip : undefined,
          consultationMode: nextRole === "doctor" ? patch.consultationMode ?? user.consultationMode ?? "Both" : undefined,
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

  const signOutAsync = useCallback(async () => {
    pendingGoogleDoctorUid = null;
    if (firebaseConfigured) {
      const auth = getFirebaseAuth();
      if (auth) {
        try {
          await firebaseSignOut(auth);
        } catch {
          // ignore sign-out error and still clear local state
        }
      }
    }
    signOutLocalSession();
    setUser(null);
  }, [firebaseConfigured]);

  const signOut = useCallback(() => {
    void signOutAsync();
    setAuthToast("Signed out safely. Your saved lab reports and charts remain on this device.");
  }, [signOutAsync]);

  const resendVerificationEmail = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const auth = getFirebaseAuth();
    if (!firebaseConfigured || !auth?.currentUser) {
      return { ok: false, message: "No active Firebase session found." };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      return {
        ok: true,
        message: `Verification email sent to ${auth.currentUser.email}. Check your inbox and spam folder.`,
      };
    } catch (err) {
      return { ok: false, message: friendlyFirebaseAuthError(err) };
    }
  }, [firebaseConfigured]);

  const refreshEmailVerification = useCallback(async (): Promise<{
    ok: boolean;
    verified: boolean;
    message: string;
  }> => {
    const auth = getFirebaseAuth();
    if (!firebaseConfigured || !auth?.currentUser) {
      return { ok: false, verified: false, message: "No active Firebase session found." };
    }
    try {
      await auth.currentUser.reload();
      // Force-refresh ID token so Firestore rules immediately see email_verified == true
      await auth.currentUser.getIdToken(true);
      const verified = Boolean(auth.currentUser.emailVerified);
      if (user) {
        const updated: AuthUser = { ...user, emailVerified: verified };
        setUser(updated);
        if (verified && updated.role === "doctor") {
          const pubRes = await upsertFirestoreUserProfile(updated);
          if (!pubRes.ok) {
            return {
              ok: false,
              verified: true,
              message: `Email verified, but publishing to Find a Doctor failed: ${pubRes.error}`,
            };
          }
          setAuthToast("Email verified! Your Doctor Portal & Find a Doctor listing are now live.");
        }
      }
      return {
        ok: true,
        verified,
        message: verified
          ? "Email verified! Your Doctor listing is live in Find a Doctor."
          : "Still not verified yet. Please click the link in your email inbox first, then refresh.",
      };
    } catch (err) {
      return { ok: false, verified: false, message: friendlyFirebaseAuthError(err) };
    }
  }, [firebaseConfigured, user]);

  const publishDoctorToDirectory = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!user || user.role !== "doctor") {
      return { ok: false, error: "Only doctor accounts can publish to Find a Doctor." };
    }
    const res = await upsertFirestoreUserProfile(user);
    if (res.ok) {
      setAuthToast("Published live in Find a Doctor!");
    }
    return { ok: res.ok, error: res.error };
  }, [user]);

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
        completePendingGoogleDoctor,
        cancelPendingGoogleDoctor,
        resendVerificationEmail,
        refreshEmailVerification,
        publishDoctorToDirectory,
        updateAccount,
        signOut,
        signOutAsync,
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
