import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  COUNTRY_DIAL_OPTIONS,
  evaluatePasswordStrength,
  getCountryByCode,
} from '../lib/countries';
import {
  ALL_PROFESSIONS,
  MUSIC_GENRES,
  ProfessionCode,
  UserPublic,
} from '../types/dti';
import firebaseConfig from '../../firebase-applet-config.json';

interface AuthModalProps {
  onSignedIn?: (profile: UserPublic | null) => void;
}

export function AuthModal({ onSignedIn }: AuthModalProps) {
  const {
    firebaseUser,
    needsOnboarding,
    authModalOpen,
    setAuthModalOpen,
    signInWithEmail,
    signInWithGoogle,
    signUpWithAccount,
    resetPassword,
    completeOnboarding,
    signOutUser,
  } = useAuth();

  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'register' | 'login' | 'reset'>('register');

  // Credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Registration details
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [stageName, setStageName] = useState('');
  const [profession, setProfession] = useState<ProfessionCode>('ARTISTE');
  const [genre, setGenre] = useState<string>(MUSIC_GENRES[2]);
  const [countryCode, setCountryCode] = useState('CI');
  const [city, setCity] = useState('');
  const [birthYear, setBirthYear] = useState(1999);
  const [parentalConsent, setParentalConsent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);
  const [notice, setNotice] = useState('');
  // TEMPORARY TEST ACCOUNT TEMPLATE (remove once feature testing is complete)
  const [testCreds, setTestCreds] = useState<{ email: string; password: string } | null>(null);
  const [copiedTestCreds, setCopiedTestCreds] = useState(false);

  const selectedCountry = useMemo(() => getCountryByCode(countryCode), [countryCode]);
  const pwEval = useMemo(() => evaluatePasswordStrength(password), [password]);
  const showOnboardingOnly = Boolean(firebaseUser && needsOnboarding);
  const isOpen = authModalOpen || showOnboardingOnly;

  useEffect(() => {
    if (!showOnboardingOnly || !firebaseUser) return;
    if (firebaseUser.displayName && !fullName) {
      setFullName(firebaseUser.displayName);
      if (!stageName) setStageName(firebaseUser.displayName);
    }
    if (firebaseUser.email && !email) {
      setEmail(firebaseUser.email);
    }
  }, [showOnboardingOnly, firebaseUser]);

  if (!isOpen) return null;

  const currentYear = new Date().getFullYear();
  const isMinor = currentYear - birthYear < 18;
  const providersConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const switchMode = (nextMode: 'register' | 'login' | 'reset') => {
    setError('');
    setNotice('');
    setNeedsConsoleEnable(false);
    setMode(nextMode);
    modalScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // TEMPORARY TEST ACCOUNT TEMPLATE — creates normal Firebase member accounts for testing
  const fillTestAccountTemplate = (kind: 'ARTISTE' | 'AUDITEUR') => {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const isArtist = kind === 'ARTISTE';
    const nextEmail = isArtist
      ? `test.artiste.${suffix}@dti-test.com`
      : `test.auditeur.${suffix}@dti-test.com`;
    const nextPassword = `DtiTest#${suffix}`;
    const validProf = isArtist
      ? ALL_PROFESSIONS.find((p) => p.code === 'ARTISTE')?.code || ALL_PROFESSIONS[0].code
      : ALL_PROFESSIONS.find((p) => p.accountType === 'FAN')?.code || ALL_PROFESSIONS[0].code;

    setFullName(isArtist ? `Artiste Test ${suffix}` : `Auditeur Test ${suffix}`);
    setStageName(isArtist ? `TestStar ${suffix}` : `Listener ${suffix}`);
    setEmail(nextEmail);
    setPassword(nextPassword);
    setConfirmPassword(nextPassword);
    setProfession(validProf);
    setGenre(MUSIC_GENRES[0] || 'Afrobeat');
    setCountryCode('CI');
    setCity('Abidjan');
    setBirthYear(1998);
    setParentalConsent(false);
    setTermsAccepted(true);
    setError('');
    setCopiedTestCreds(false);
    setTestCreds({ email: nextEmail, password: nextPassword });
    setNotice(
      'Modèle de compte test rempli. Cliquez sur « Créer mon compte » puis « Se connecter » pour accéder à l’interface.'
    );
  };

  const formatAuthErrorMessage = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const lower = raw.toLowerCase();

    if (lower.includes('operation-not-allowed')) {
      setNeedsConsoleEnable(true);
      return 'Le fournisseur « Adresse e-mail / Mot de passe » est désactivé dans Firebase Console.';
    }
    setNeedsConsoleEnable(false);

    if (
      lower.includes('invalid-credential') ||
      lower.includes('invalid-login-credentials') ||
      lower.includes('wrong-password') ||
      lower.includes('user-not-found')
    ) {
      return 'Adresse email ou mot de passe incorrect.';
    }
    if (lower.includes('email-already-in-use')) {
      return 'Cette adresse email est déjà utilisée. Passez sur « Se connecter ».';
    }
    if (lower.includes('invalid-email')) {
      return 'Veuillez saisir une adresse email valide.';
    }
    if (lower.includes('weak-password')) {
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    }
    if (lower.includes('too-many-requests')) {
      return 'Trop de tentatives. Patientez quelques instants avant de réessayer.';
    }
    if (lower.includes('network-request-failed') || lower.includes('failed to fetch')) {
      return 'Erreur réseau. Vérifiez votre connexion Internet.';
    }

    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed?.error) {
        if (
          parsed.error.toLowerCase().includes('permission-denied') ||
          parsed.error.toLowerCase().includes('insufficient permissions')
        ) {
          return 'Enregistrement refusé par Firestore. Vérifiez que tous les champs sont valides.';
        }
        return `Erreur (${parsed.path || 'profil'}) : ${parsed.error}`;
      }
    } catch {
      // plain text error
    }

    if (lower.includes('popup-closed-by-user') || lower.includes('cancelled-popup-request')) {
      return 'Connexion Google annulée.';
    }
    if (lower.includes('popup-blocked')) {
      return 'La fenêtre Google a été bloquée par le navigateur. Autorisez les pop-ups puis réessayez.';
    }
    if (lower.includes('unauthorized-domain')) {
      return 'Ce domaine n’est pas encore autorisé dans Firebase Authentication.';
    }
    if (lower.includes('account-exists-with-different-credential')) {
      return 'Cet email existe déjà avec mot de passe. Connectez-vous d’abord par email puis associez votre compte Google.';
    }

    return raw || 'Une erreur est survenue.';
  };

  const handleGoogleContinue = async () => {
    setError('');
    setNotice('');
    setNeedsConsoleEnable(false);
    setBusy(true);
    try {
      const loaded = await signInWithGoogle();
      if (loaded) {
        onSignedIn?.(loaded);
      }
    } catch (err) {
      setError(formatAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setNeedsConsoleEnable(false);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Veuillez saisir une adresse email valide.');
      return;
    }
    if (!password) {
      setError('Veuillez saisir votre mot de passe.');
      return;
    }

    setBusy(true);
    try {
      const loaded = await signInWithEmail(cleanEmail, password);
      setPassword('');
      setConfirmPassword('');
      setNotice('');
      onSignedIn?.(loaded);
    } catch (err: unknown) {
      setError(formatAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setNeedsConsoleEnable(false);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Veuillez saisir l’adresse email utilisée lors de l’inscription.');
      return;
    }

    setBusy(true);
    try {
      await resetPassword(cleanEmail);
      setNotice(
        'Un lien de réinitialisation vient d’être envoyé à votre adresse email. Changez votre mot de passe puis connectez-vous.'
      );
    } catch (err) {
      setError(formatAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setNeedsConsoleEnable(false);

    if (!fullName.trim() || fullName.trim().length < 2) {
      setError('Veuillez saisir votre nom complet.');
      return;
    }
    if (!stageName.trim() || stageName.trim().length < 2) {
      setError('Veuillez saisir votre nom d’artiste.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Veuillez saisir une adresse email valide.');
      return;
    }

    if (!Number.isFinite(birthYear) || birthYear < 1920 || birthYear > currentYear) {
      setError(`Veuillez saisir une année de naissance valide (1920 à ${currentYear}).`);
      return;
    }

    if (!showOnboardingOnly) {
      if (!pwEval.valid) {
        setError('Le mot de passe doit contenir au moins 6 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Les deux mots de passe ne correspondent pas.');
        return;
      }
    }

    if (!termsAccepted) {
      setError('Veuillez accepter la charte Les Dominants.');
      return;
    }

    if (isMinor && !parentalConsent) {
      setError('Pour les mineurs, l’autorisation parentale est requise.');
      return;
    }

    setBusy(true);
    try {
      const profDef = ALL_PROFESSIONS.find((p) => p.code === profession) || ALL_PROFESSIONS[0];
      const baseUsername = fullName
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 20);
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const uniqueUsername = `${baseUsername || 'dominant'}_${randomSuffix}`;

      const onboardingPayload = {
        displayName: fullName.trim(),
        username: uniqueUsername,
        stageName: stageName.trim(),
        city: city.trim() || undefined,
        country: selectedCountry.name,
        countryCode: selectedCountry.code,
        recoveryEmail: cleanEmail,
        accountType: profDef.accountType,
        role: profDef.userRole,
        profession: profDef.code,
        genre,
        birthYear: Number(birthYear),
        parentalConsent,
        termsAccepted,
      };

      if (showOnboardingOnly) {
        const loaded = await completeOnboarding(onboardingPayload);
        onSignedIn?.(loaded);
      } else {
        await signUpWithAccount({
          email: cleanEmail,
          password,
          onboarding: onboardingPayload,
        });
        setEmail(cleanEmail);
        setConfirmPassword('');
        setMode('login');
        setNotice(
          'Compte créé ! Votre email et votre mot de passe sont déjà remplis : cliquez sur « Se connecter ».'
        );
        modalScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setError(formatAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors';

  const labelClass = 'block text-xs font-medium text-[var(--text-secondary)] mb-1.5';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div
        ref={modalScrollRef}
        className="w-full max-w-lg max-h-[92dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-7 space-y-5 shadow-2xl"
      >
        {/* Clean Minimal Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--accent-text)]">Les Dominants · DTI MUSIC</p>
            <h2 className="text-xl sm:text-2xl font-display font-bold text-[var(--text-primary)] mt-1">
              {showOnboardingOnly
                ? 'Finaliser votre profil'
                : mode === 'register'
                  ? 'Créer un compte'
                  : mode === 'login'
                    ? 'Se connecter'
                    : 'Mot de passe oublié'}
            </h2>
          </div>
          {showOnboardingOnly ? (
            <button
              type="button"
              onClick={() => signOutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Changer de compte
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-xl shrink-0"
              aria-label="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* 3-Tab Switch: 1. Créer un compte | 2. Se connecter (Middle) | 3. Mot de passe oublié */}
        {!showOnboardingOnly && (
          <div
            role="tablist"
            aria-label="Actions du compte"
            className="grid grid-cols-3 gap-1 p-1 bg-[var(--bg-canvas)] rounded-xl border border-[var(--border-subtle)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
                mode === 'register'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Créer un compte
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
                mode === 'login'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Se connecter
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'reset'}
              onClick={() => switchMode('reset')}
              className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
                mode === 'reset'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Mot de passe oublié
            </button>
          </div>
        )}

        {/* Feedback Banners */}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{error}</p>
            </div>
            {needsConsoleEnable && (
              <a
                href={providersConsoleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
              >
                Ouvrir Firebase Console
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}

        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{notice}</span>
          </div>
        )}

        {!showOnboardingOnly && mode !== 'reset' && (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleContinue}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-50 border border-neutral-300 text-sm font-semibold text-neutral-900 transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              <span>Continuer avec Google (YouTube)</span>
            </button>
            <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              <div className="flex-1 h-px bg-[var(--border-faint)]" />
              <span>ou avec votre email</span>
              <div className="flex-1 h-px bg-[var(--border-faint)]" />
            </div>
          </div>
        )}

        {/* 1. REGISTRATION FORM (First Tab) */}
        {(showOnboardingOnly || mode === 'register') && (
          <form onSubmit={handleSubmitRegistration} className="space-y-4">
            {/* TEMPORARY TEST ACCOUNT TEMPLATE (remove once feature testing is complete) */}
            {!showOnboardingOnly && (
              <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-dashed border-[var(--border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Accès rapide — Compte de test (temporaire)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fillTestAccountTemplate('ARTISTE')}
                    className="py-2 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] transition-colors"
                  >
                    Modèle Artiste test
                  </button>
                  <button
                    type="button"
                    onClick={() => fillTestAccountTemplate('AUDITEUR')}
                    className="py-2 px-3 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] transition-colors"
                  >
                    Modèle Auditeur test
                  </button>
                </div>
                {testCreds && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border-faint)] text-[11px] font-mono text-[var(--text-secondary)]">
                    <span className="truncate">
                      {testCreds.email} · {testCreds.password}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          `Email: ${testCreds.email}\nMot de passe: ${testCreds.password}`
                        );
                        setCopiedTestCreds(true);
                        window.setTimeout(() => setCopiedTestCreds(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-sans text-[10px] font-semibold text-[var(--text-primary)] shrink-0"
                    >
                      {copiedTestCreds ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" /> Copié
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copier
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelClass}>Nom complet *</label>
                <input
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Kouamé Yao"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Nom d’artiste *</label>
                <input
                  type="text"
                  required
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  placeholder="Ex: K-Yao"
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Adresse email *</label>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="votre@email.com"
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelClass}>Rôle / Spécialité *</label>
                <select
                  value={profession}
                  onChange={(e) => setProfession(e.target.value as ProfessionCode)}
                  className={inputClass}
                >
                  {ALL_PROFESSIONS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Style musical *</label>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className={inputClass}
                >
                  {MUSIC_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className={labelClass}>Pays *</label>
                <select
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className={inputClass}
                >
                  {COUNTRY_DIAL_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Ville</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Abidjan, Paris..."
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Année de naissance *</label>
                <input
                  type="number"
                  min={1920}
                  max={currentYear}
                  required
                  value={birthYear}
                  onChange={(e) => setBirthYear(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            {!showOnboardingOnly && (
              <div className="space-y-2 pt-1 border-t border-[var(--border-faint)]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                  <div>
                    <label className={labelClass}>Mot de passe *</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="6 caractères minimum"
                        className={`${inputClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Afficher le mot de passe"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Confirmer le mot de passe *</label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Répéter le mot de passe"
                        className={`${inputClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Afficher la confirmation"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className={pwEval.valid ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                    Sécurité : {pwEval.label}
                  </span>
                  {confirmPassword.length > 0 && password !== confirmPassword && (
                    <span className="text-red-600 dark:text-red-400 font-medium">
                      Les mots de passe ne correspondent pas
                    </span>
                  )}
                </div>
              </div>
            )}

            {isMinor && (
              <label className="flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={parentalConsent}
                  onChange={(e) => setParentalConsent(e.target.checked)}
                  className="mt-0.5 accent-[#DC2626]"
                />
                <span>Je confirme disposer de l’autorisation parentale requise.</span>
              </label>
            )}

            <label className="flex items-start gap-2.5 text-xs text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-[#DC2626]"
              />
              <span>J’accepte la charte Les Dominants et les règles DTI MUSIC.</span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
            >
              {busy
                ? 'Création en cours...'
                : showOnboardingOnly
                  ? 'Finaliser mon profil'
                  : 'Créer mon compte'}
            </button>

            {!showOnboardingOnly && (
              <p className="text-center text-xs text-[var(--text-muted)] pt-1">
                Déjà inscrit ?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-[var(--accent-text)] font-semibold hover:underline"
                >
                  Se connecter
                </button>
              </p>
            )}
          </form>
        )}

        {/* 2. LOGIN FORM (Middle Tab — Email & Password strictly) */}
        {!showOnboardingOnly && mode === 'login' && (
          <form onSubmit={handleSubmitLogin} className="space-y-4">
            <div>
              <label className={labelClass}>Adresse email</label>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="votre@email.com"
                className={inputClass}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Mot de passe</label>
                <button
                  type="button"
                  onClick={() => switchMode('reset')}
                  className="text-xs text-[var(--accent-text)] hover:underline font-medium"
                >
                  Mot de passe oublié ?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Votre mot de passe"
                  className={`${inputClass} pr-11`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="Afficher ou masquer le mot de passe"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
            >
              {busy ? 'Connexion en cours...' : 'Se connecter'}
            </button>

            <p className="text-center text-xs text-[var(--text-muted)] pt-1">
              Pas encore de compte ?{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="text-[var(--accent-text)] font-semibold hover:underline"
              >
                Créer un compte
              </button>
            </p>
          </form>
        )}

        {/* 3. RESET PASSWORD FORM (Right Tab) */}
        {!showOnboardingOnly && mode === 'reset' && (
          <form onSubmit={handleSubmitReset} className="space-y-4">
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Saisissez l’adresse email de votre compte pour recevoir un lien de réinitialisation de mot de passe.
            </p>

            <div>
              <label className={labelClass}>Adresse email</label>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="votre@email.com"
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
            >
              {busy ? 'Envoi en cours...' : 'Envoyer le lien'}
            </button>

            <p className="text-center text-xs text-[var(--text-muted)] pt-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-[var(--accent-text)] font-semibold hover:underline"
              >
                Retour à Se connecter
              </button>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
