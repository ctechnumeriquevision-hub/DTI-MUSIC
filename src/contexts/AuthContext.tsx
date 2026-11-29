import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ConfirmationResult,
  RecaptchaVerifier,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signOut,
  User,
  signInWithPhoneNumber,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { isPhoneAuthEmail } from '../lib/countries';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { ensureUserOnboardingDocs, OnboardingInput } from '../lib/seedData';
import { UserPrivate, UserPublic } from '../types/dti';

export function checkIsVerifiedMember(user: User | null): boolean {
  if (!user) return false;
  return Boolean(user.emailVerified || user.phoneNumber || isPhoneAuthEmail(user.email));
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserPublic | null;
  privateProfile: UserPrivate | null;
  isAdmin: boolean;
  isVerifiedMember: boolean;
  loading: boolean;
  needsOnboarding: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  lastSignedInProfile: UserPublic | null;
  requestPhoneOtp: (e164Phone: string, recaptchaVerifier: RecaptchaVerifier) => Promise<ConfirmationResult>;
  verifyAndSignInPhone: (confirmationResult: ConfirmationResult, otpCode: string, onboarding?: OnboardingInput) => Promise<UserPublic | null>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  completeOnboarding: (onboarding: OnboardingInput) => Promise<UserPublic | null>;
  signOutUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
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
      setLoading(false);
      return null;
    }

    let loadedProfile: UserPublic | null = null;
    try {
      const pubRef = doc(db, 'users', user.uid);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        loadedProfile = pubSnap.data() as UserPublic;
        setProfile(loadedProfile);
        setLastSignedInProfile(loadedProfile);
        setNeedsOnboarding(false);

        try {
          const privSnap = await getDoc(doc(db, 'users', user.uid, 'private', 'profile'));
          setPrivateProfile(privSnap.exists() ? (privSnap.data() as UserPrivate) : null);
        } catch {
          setPrivateProfile(null);
        }
      } else {
        setProfile(null);
        setPrivateProfile(null);
        setNeedsOnboarding(true);
      }

      let adminFlag =
        Boolean(user.emailVerified) &&
        user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

      if (!adminFlag && user.emailVerified) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', user.uid));
          if (adminSnap.exists()) {
            const role = adminSnap.data()?.role;
            if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
              adminFlag = true;
            }
          }
        } catch {
          adminFlag = false;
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
      setFirebaseUser({ ...auth.currentUser } as User);
      await loadUserRecords(auth.currentUser);
    }
  }, [loadUserRecords]);

  const requestPhoneOtp = useCallback(async (e164Phone: string, recaptchaVerifier: RecaptchaVerifier): Promise<ConfirmationResult> => {
    suppressAuthListenerRef.current = true;
    try {
      const confirmationResult = await signInWithPhoneNumber(auth, e164Phone, recaptchaVerifier);
      return confirmationResult;
    } finally {
      suppressAuthListenerRef.current = false;
    }
  }, []);

  const verifyAndSignInPhone = useCallback(
    async (confirmationResult: ConfirmationResult, otpCode: string, onboarding?: OnboardingInput): Promise<UserPublic | null> => {
      suppressAuthListenerRef.current = true;
      try {
        const cred = await confirmationResult.confirm(otpCode);
        setFirebaseUser(cred.user);

        let loaded: UserPublic | null = null;
        if (onboarding) {
          await ensureUserOnboardingDocs(cred.user, {
            ...onboarding,
            phoneNumber: cred.user.phoneNumber || onboarding.phoneNumber,
          });
          loaded = await loadUserRecords(cred.user);
        } else {
          loaded = await loadUserRecords(cred.user);
          if (!loaded) {
            setNeedsOnboarding(true);
          }
        }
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

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser) {
      // no-op for phone auth
    }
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
    setProfile(null);
    setPrivateProfile(null);
    setIsAdmin(false);
    setNeedsOnboarding(false);
    setLastSignedInProfile(null);
  }, []);

  const isVerifiedMember = checkIsVerifiedMember(firebaseUser);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateProfile,
        isAdmin,
        isVerifiedMember,
        loading,
        needsOnboarding,
        authModalOpen,
        setAuthModalOpen,
        lastSignedInProfile,
        requestPhoneOtp,
        verifyAndSignInPhone,
        resetPassword,
        resendVerification,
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
