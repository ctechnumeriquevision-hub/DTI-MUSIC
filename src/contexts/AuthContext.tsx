import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  deleteUser,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { isPhoneAuthEmail } from '../lib/countries';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { encryptEmailForPhone, hashPhoneE164 } from '../lib/phoneCrypto';
import { ensureUserOnboardingDocs, OnboardingInput } from '../lib/seedData';
import { UserPrivate, UserPublic } from '../types/dti';

export function checkIsVerifiedMember(user: User | null): boolean {
  if (!user) return false;
  const isPasswordProvider = user.providerData?.some((p) => p.providerId === 'password');
  return Boolean(user.emailVerified || user.phoneNumber || isPasswordProvider || isPhoneAuthEmail(user.email));
}

export function checkHasGoogleAccount(user: User | null): boolean {
  if (!user) return false;
  const hasGoogleProvider = user.providerData?.some((p) => p.providerId === 'google.com');
  return Boolean(hasGoogleProvider && user.emailVerified);
}

const AUTH_UI_HINT_KEY = 'dti_auth_ui_hint_v1';

export interface AuthUiHint {
  uid: string;
  label: string;
}

function readCachedAuthHint(): AuthUiHint | null {
  try {
    const raw = window.localStorage.getItem(AUTH_UI_HINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthUiHint>;
    if (typeof parsed?.uid === 'string' && typeof parsed?.label === 'string' && parsed.uid && parsed.label) {
      return { uid: parsed.uid, label: parsed.label };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedAuthHint(hint: AuthUiHint | null): void {
  try {
    if (!hint) {
      window.localStorage.removeItem(AUTH_UI_HINT_KEY);
    } else {
      window.localStorage.setItem(AUTH_UI_HINT_KEY, JSON.stringify(hint));
    }
  } catch {
    // ignore storage errors
  }
}

export interface SignUpAccountInput {
  email: string;
  e164Phone?: string;
  password: string;
  onboarding: OnboardingInput;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserPublic | null;
  privateProfile: UserPrivate | null;
  cachedUserHint: AuthUiHint | null;
  isAdmin: boolean;
  isVerifiedMember: boolean;
  hasGoogleAccount: boolean;
  loading: boolean;
  needsOnboarding: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  lastSignedInProfile: UserPublic | null;
  signInWithEmail: (email: string, password: string) => Promise<UserPublic | null>;
  signInWithGoogle: () => Promise<UserPublic | null>;
  linkGoogleAccount: () => Promise<void>;
  signUpWithAccount: (input: SignUpAccountInput) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  completeOnboarding: (onboarding: OnboardingInput) => Promise<UserPublic | null>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [cachedUserHint, setCachedUserHint] = useState<AuthUiHint | null>(() => readCachedAuthHint());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublic | null>(null);
  const [privateProfile, setPrivateProfile] = useState<UserPrivate | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [lastSignedInProfile, setLastSignedInProfile] = useState<UserPublic | null>(null);
  const suppressAuthListenerRef = useRef(false);

  const loadUserRecords = useCallback(async (user: User | null): Promise<UserPublic | null> => {
    if (!user) {
      setProfile(null);
      setPrivateProfile(null);
      setIsAdmin(false);
      setNeedsOnboarding(false);
      setCachedUserHint(null);
      writeCachedAuthHint(null);
      setLoading(false);
      return null;
    }

    let loadedProfile: UserPublic | null = null;
    try {
      const checkAdminDoc =
        Boolean(user.emailVerified) &&
        user.email?.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

      const [pubSnap, privSnap, adminSnap] = await Promise.all([
        getDoc(doc(db, 'users', user.uid)),
        getDoc(doc(db, 'users', user.uid, 'private', 'profile')).catch(() => null),
        checkAdminDoc ? getDoc(doc(db, 'admins', user.uid)).catch(() => null) : Promise.resolve(null),
      ]);

      if (pubSnap.exists()) {
        loadedProfile = pubSnap.data() as UserPublic;
        setProfile(loadedProfile);
        setLastSignedInProfile(loadedProfile);
        setNeedsOnboarding(false);
        setPrivateProfile(privSnap?.exists() ? (privSnap.data() as UserPrivate) : null);

        const nextHint: AuthUiHint = {
          uid: user.uid,
          label: loadedProfile.stageName || loadedProfile.displayName || user.displayName || 'Mon profil',
        };
        setCachedUserHint(nextHint);
        writeCachedAuthHint(nextHint);
      } else {
        setProfile(null);
        setPrivateProfile(null);
        setNeedsOnboarding(true);
        setCachedUserHint(null);
        writeCachedAuthHint(null);
      }

      let adminFlag =
        Boolean(user.emailVerified) &&
        user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

      if (!adminFlag && adminSnap?.exists()) {
        const role = adminSnap.data()?.role;
        if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
          adminFlag = true;
        }
      }
      setIsAdmin(adminFlag);
      return loadedProfile;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (suppressAuthListenerRef.current) return;
      setFirebaseUser(user);
      void loadUserRecords(user).catch((err) => {
        console.error('Auth listener record load error:', err);
      });
    });
    return () => unsub();
  }, [loadUserRecords]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setFirebaseUser(auth.currentUser);
      await loadUserRecords(auth.currentUser);
    }
  }, [loadUserRecords]);

  const syncPhoneAuthLink = useCallback(
    async (uid: string, e164Phone: string, password: string, email: string) => {
      const phoneHash = await hashPhoneE164(e164Phone);
      const { cipherEmail, iv } = await encryptEmailForPhone(e164Phone, password, email);
      await setDoc(doc(db, 'phoneAuthLinks', phoneHash), {
        uid,
        cipherEmail,
        iv,
        updatedAt: serverTimestamp(),
      });
    },
    []
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      suppressAuthListenerRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        setFirebaseUser(cred.user);
        const loaded = await loadUserRecords(cred.user);

        if (loaded) {
          setAuthModalOpen(false);
        }
        return loaded;
      } finally {
        suppressAuthListenerRef.current = false;
      }
    },
    [loadUserRecords]
  );

  const signInWithGoogle = useCallback(async () => {
    suppressAuthListenerRef.current = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account', hl: 'fr' });
      const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      await cred.user.getIdToken(true).catch(() => undefined);
      setFirebaseUser(cred.user);
      const loaded = await loadUserRecords(cred.user);
      if (loaded) {
        setAuthModalOpen(false);
      }
      return loaded;
    } finally {
      suppressAuthListenerRef.current = false;
    }
  }, [loadUserRecords]);

  const linkGoogleAccount = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) throw new Error('Utilisateur non connecté.');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account', hl: 'fr' });
    suppressAuthListenerRef.current = true;
    try {
      const result = await linkWithPopup(current, provider, browserPopupRedirectResolver);
      await result.user.reload().catch(() => undefined);
      await result.user.getIdToken(true).catch(() => undefined);
      setFirebaseUser(auth.currentUser);
      await loadUserRecords(auth.currentUser);
    } finally {
      suppressAuthListenerRef.current = false;
    }
  }, [loadUserRecords]);

  const signUpWithAccount = useCallback(
    async ({ email, e164Phone, password, onboarding }: SignUpAccountInput) => {
      const cleanEmail = email.trim().toLowerCase();
      const cleanPhone = e164Phone?.trim();

      if (cleanPhone) {
        const phoneHash = await hashPhoneE164(cleanPhone);
        const existingLink = await getDoc(doc(db, 'phoneAuthLinks', phoneHash)).catch(() => null);
        if (existingLink?.exists()) {
          throw new Error('auth/phone-already-in-use');
        }
      }

      suppressAuthListenerRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await cred.user.getIdToken().catch(() => undefined);
        try {
          await updateProfile(cred.user, { displayName: onboarding.displayName }).catch(() => undefined);
          await ensureUserOnboardingDocs(cred.user, {
            ...onboarding,
            ...(cleanPhone ? { phoneNumber: cleanPhone } : {}),
            recoveryEmail: cleanEmail,
          });
          if (cleanPhone) {
            await syncPhoneAuthLink(cred.user.uid, cleanPhone, password, cleanEmail);
          }
        } catch (writeErr) {
          await deleteUser(cred.user).catch(() => undefined);
          throw writeErr;
        }
        await signOut(auth);
        setFirebaseUser(null);
        setProfile(null);
        setPrivateProfile(null);
        setNeedsOnboarding(false);
      } finally {
        suppressAuthListenerRef.current = false;
      }
    },
    [syncPhoneAuthLink]
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
  }, []);

  const completeOnboarding = useCallback(
    async (onboarding: OnboardingInput) => {
      if (!auth.currentUser) throw new Error('Utilisateur non connecté.');
      await auth.currentUser.reload();
      await ensureUserOnboardingDocs(auth.currentUser, onboarding);
      const loaded = await loadUserRecords(auth.currentUser);
      setAuthModalOpen(false);
      return loaded;
    },
    [loadUserRecords]
  );

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setProfile(null);
    setPrivateProfile(null);
    setIsAdmin(false);
    setNeedsOnboarding(false);
    setLastSignedInProfile(null);
    setCachedUserHint(null);
    writeCachedAuthHint(null);
  }, []);

  const isVerifiedMember = checkIsVerifiedMember(firebaseUser);
  const hasGoogleAccount = checkHasGoogleAccount(firebaseUser);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateProfile,
        cachedUserHint,
        isAdmin,
        isVerifiedMember,
        hasGoogleAccount,
        loading,
        needsOnboarding,
        authModalOpen,
        setAuthModalOpen,
        lastSignedInProfile,
        signInWithEmail,
        signInWithGoogle,
        linkGoogleAccount,
        signUpWithAccount,
        resetPassword,
        completeOnboarding,
        signOutUser,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
