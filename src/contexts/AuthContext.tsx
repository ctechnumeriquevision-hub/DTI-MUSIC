import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { ensureUserOnboardingDocs, OnboardingInput } from '../lib/seedData';
import { UserPrivate, UserPublic } from '../types/dti';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserPublic | null;
  privateProfile: UserPrivate | null;
  isAdmin: boolean;
  loading: boolean;
  needsOnboarding: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, onboarding: OnboardingInput) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  completeOnboarding: (onboarding: OnboardingInput) => Promise<void>;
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

  const loadUserRecords = useCallback(async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setPrivateProfile(null);
      setIsAdmin(false);
      setNeedsOnboarding(false);
      setLoading(false);
      return;
    }

    try {
      const pubRef = doc(db, 'users', user.uid);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        setProfile(pubSnap.data() as UserPublic);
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
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void loadUserRecords(user);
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

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    await loadUserRecords(cred.user);
    const snap = await getDoc(doc(db, 'users', cred.user.uid));
    if (snap.exists()) {
      setAuthModalOpen(false);
    }
  }, [loadUserRecords]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await loadUserRecords(cred.user);
      setAuthModalOpen(false);
    },
    [loadUserRecords]
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, onboarding: OnboardingInput) => {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: onboarding.displayName });
      await sendEmailVerification(cred.user);
      if (cred.user.emailVerified) {
        await ensureUserOnboardingDocs(cred.user, onboarding);
      }
      await loadUserRecords(cred.user);
    },
    [loadUserRecords]
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const completeOnboarding = useCallback(
    async (onboarding: OnboardingInput) => {
      if (!auth.currentUser) throw new Error('Utilisateur non connecté.');
      await auth.currentUser.reload();
      if (!auth.currentUser.emailVerified) {
        throw new Error('Veuillez vérifier votre adresse email avant de finaliser votre profil.');
      }
      await ensureUserOnboardingDocs(auth.currentUser, onboarding);
      await loadUserRecords(auth.currentUser);
      setAuthModalOpen(false);
    },
    [loadUserRecords]
  );

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setPrivateProfile(null);
    setIsAdmin(false);
    setNeedsOnboarding(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        privateProfile,
        isAdmin,
        loading,
        needsOnboarding,
        authModalOpen,
        setAuthModalOpen,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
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
