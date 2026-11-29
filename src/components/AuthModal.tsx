import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Headphones,
  Mail,
  Mic2,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  COUNTRY_DIAL_OPTIONS,
  evaluatePasswordStrength,
  getCountryByCode,
  normalizePhoneE164,
} from '../lib/countries';
import {
  ALL_PROFESSIONS,
  MUSIC_GENRES,
  PRIMARY_REGISTRATION_CARDS,
  PrimaryRegistrationRole,
  ProfessionCode,
  UserPublic,
} from '../types/dti';

interface AuthModalProps {
  onSignedIn?: (profile: UserPublic | null) => void;
}

export function AuthModal({ onSignedIn }: AuthModalProps) {
  const {
    firebaseUser,
    isVerifiedMember,
    needsOnboarding,
    authModalOpen,
    setAuthModalOpen,
    signInWithEmail,
    signInWithPhone,
    signUpWithPhone,
    resetPassword,
    resendVerification,
    completeOnboarding,
    refreshProfile,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'welcome' | 'reset'>('register');
  const [loginMethod, setLoginMethod] = useState<'phone' | 'email'>('phone');

  // Shared Country + Phone
  const [countryCode, setCountryCode] = useState('CI');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [city, setCity] = useState('');

  // Passwords
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Email (fallback for Admin/recovery)
  const [email, setEmail] = useState('');

  // Profile details
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [stageName, setStageName] = useState('');
  const [selectedCard, setSelectedCard] = useState<PrimaryRegistrationRole>('ARTIST');
  const [profession, setProfession] = useState<ProfessionCode>('ARTISTE');
  const [genre, setGenre] = useState<string>(MUSIC_GENRES[2]);
  const [birthYear, setBirthYear] = useState(1999);
  const [parentalConsent, setParentalConsent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedCountry = useMemo(() => getCountryByCode(countryCode), [countryCode]);
  const pwEval = useMemo(() => evaluatePasswordStrength(password), [password]);
  const showOnboardingOnly = Boolean(firebaseUser && needsOnboarding);
  const isOpen = authModalOpen || showOnboardingOnly;

  if (!isOpen) return null;

  const currentYear = new Date().getFullYear();
  const isMinor = currentYear - birthYear < 18;

  const formatAuthErrorMessage = (err: unknown, context: 'login' | 'register' | 'reset'): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const lower = raw.toLowerCase();

    if (lower.includes('invalid-credential') || lower.includes('wrong-password') || lower.includes('user-not-found')) {
      return 'Numéro ou mot de passe incorrect. Vérifiez l’indicatif pays et vos identifiants.';
    }
    if (lower.includes('email-already-in-use')) {
      return 'Ce numéro de téléphone est déjà enregistré chez Les Dominants. Passez à l’onglet « SE CONNECTER ».';
    }
    if (lower.includes('operation-not-allowed')) {
      return 'Activez le fournisseur « Email/Mot de passe » (Email/Password) dans Firebase Console > Authentication > Sign-in method pour autoriser la création de compte.';
    }
    if (lower.includes('too-many-requests')) {
      return 'Trop de tentatives rapprochées. Patientez quelques instants avant de réessayer.';
    }
    if (
      lower.includes('failed to fetch') ||
      lower.includes('network-request-failed') ||
      lower.includes('networkerror') ||
      lower.includes('client is offline') ||
      lower.includes('unavailable')
    ) {
      return 'Connexion aux serveurs Firebase interrompue (erreur réseau). Vérifiez votre connexion Internet, désactivez tout bloqueur de publicités ou VPN bloquant googleapis.com, puis réessayez.';
    }

    // Parse structured FirestoreErrorInfo JSON if thrown by handleFirestoreError
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('permission-denied') || parsed.error.toLowerCase().includes('insufficient permissions')) {
          return 'Enregistrement refusé par les règles de sécurité Firestore. Vérifiez que tous les champs obligatoires sont valides.';
        }
        return `Enregistrement Firebase impossible (${parsed.path || 'profil'}) : ${parsed.error}`;
      }
    } catch {
      // plain string error
    }

    if (context === 'login') return raw || 'Connexion impossible.';
    if (context === 'reset') return raw || 'Impossible d’envoyer le lien de récupération.';
    return raw || 'Impossible de créer votre compte.';
  };

  const handleSelectRoleCard = (cardId: PrimaryRegistrationRole, defaultProf: ProfessionCode) => {
    setSelectedCard(cardId);
    setProfession(defaultProf);
  };

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (loginMethod === 'phone') {
        const e164 = normalizePhoneE164(selectedCountry.dialCode, phoneLocal);
        if (!e164) {
          setError('Veuillez saisir un numéro de téléphone valide avec votre indicatif pays.');
          setBusy(false);
          return;
        }
        const loaded = await signInWithPhone(e164, password);
        onSignedIn?.(loaded);
      } else {
        const loaded = await signInWithEmail(email.trim(), password);
        onSignedIn?.(loaded);
      }
    } catch (err: unknown) {
      setError(formatAuthErrorMessage(err, 'login'));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await resetPassword(email.trim());
      setNotice('Un lien de réinitialisation a été envoyé si cette adresse email de récupération est associée à un compte.');
    } catch (err) {
      setError(formatAuthErrorMessage(err, 'reset'));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!fullName.trim() || fullName.trim().length < 2) {
      setError('Veuillez saisir votre nom complet.');
      return;
    }

    const e164Phone = normalizePhoneE164(selectedCountry.dialCode, phoneLocal);
    if (!e164Phone) {
      setError(`Veuillez saisir un numéro de téléphone valide (${selectedCountry.flag} ${selectedCountry.dialCode}).`);
      return;
    }

    if (!Number.isFinite(birthYear) || birthYear < 1920 || birthYear > currentYear) {
      setError(`Veuillez saisir une année de naissance valide (entre 1920 et ${currentYear}).`);
      return;
    }

    if (!showOnboardingOnly) {
      if (!pwEval.valid) {
        setError('Le mot de passe doit contenir au moins 8 caractères avec des lettres et des chiffres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Les mots de passe ne correspondent pas.');
        return;
      }
    }

    if (!termsAccepted) {
      setError('Vous devez accepter la charte de la communauté Les Dominants.');
      return;
    }

    if (isMinor && !parentalConsent) {
      setError('Pour les comptes mineurs (< 18 ans), l’autorisation parentale est obligatoire.');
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
      const uniqueUsername = `${baseUsername || 'dominant'}_${e164Phone.slice(-4)}`;

      const onboardingPayload = {
        displayName: fullName.trim(),
        username: uniqueUsername,
        stageName: stageName.trim() || undefined,
        city: city.trim() || undefined,
        country: selectedCountry.name,
        countryCode: selectedCountry.code,
        phoneNumber: e164Phone,
        recoveryEmail: email.trim() || undefined,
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
        await signUpWithPhone(e164Phone, password, onboardingPayload);
        setPassword('');
        setConfirmPassword('');
        setMode('welcome');
      }
    } catch (err) {
      setError(formatAuthErrorMessage(err, 'register'));
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]';

  const cardIcons: Record<PrimaryRegistrationRole, typeof Mic2> = {
    ARTIST: Mic2,
    MANAGER: Users,
    FAN: Headphones,
    PRODUCER: Video,
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wider uppercase text-[var(--accent-text)]">
              Communauté officielle · LES DOMINANTS
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] mt-0.5">
              {showOnboardingOnly
                ? 'Finaliser votre profil Les Dominants'
                : mode === 'welcome'
                  ? 'Inscription validée'
                  : mode === 'login'
                    ? 'Connexion — Les Dominants'
                    : mode === 'register'
                      ? 'Rejoindre Les Dominants'
                      : 'Récupération du compte'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Découvrir les talents, rassembler les compétences et construire des carrières · DTI MUSIC
            </p>
          </div>
          {!showOnboardingOnly && (
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg shrink-0"
              aria-label="Fermer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Email verification prompt ONLY for real email signups */}
        {firebaseUser && !isVerifiedMember && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 text-sm font-semibold">
              <Mail className="w-4 h-4 shrink-0" />
              Vérification d’email requise
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Un lien a été envoyé à <span className="text-[var(--text-primary)] font-medium">{firebaseUser.email}</span>. Confirmez votre adresse puis actualisez.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await resendVerification();
                  setNotice('Email de vérification renvoyé.');
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--bg-subtle)] text-[var(--text-primary)]"
              >
                Renvoyer l’email
              </button>
              <button
                type="button"
                onClick={() => refreshProfile()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--accent)] text-white"
              >
                J’ai vérifié mon email
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* CONFIRMATION SCREEN AFTER REGISTRATION */}
        {mode === 'welcome' && !showOnboardingOnly && (
          <div className="py-6 px-4 sm:px-6 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--accent-border)] text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center mx-auto">
              <Sparkles className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
                BIENVENUE CHEZ LES DOMINANTS
              </h3>
              <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                Ton aventure musicale commence maintenant. Rejoins une communauté qui découvre, soutient et fait grandir les talents.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] max-w-md mx-auto">
              Compte créé pour <strong className="text-[var(--text-primary)]">{fullName}</strong> ({selectedCountry.flag}{' '}
              {selectedCountry.dialCode} {phoneLocal}). Ton numéro reste strictement privé.
            </div>
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('Saisis ton mot de passe pour te connecter à ton espace.');
                setLoginMethod('phone');
                setMode('login');
              }}
              className="w-full sm:w-auto px-8 py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors"
            >
              CONTINUER VERS LA CONNEXION
            </button>
          </div>
        )}

        {/* Mode Switch Tabs */}
        {!showOnboardingOnly && mode !== 'welcome' && (
          <div className="flex items-center gap-1 p-1 bg-[var(--bg-canvas)] rounded-xl border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('register');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              CRÉER UN COMPTE
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('login');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              SE CONNECTER
            </button>
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('reset');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'reset'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Mot de passe oublié
            </button>
          </div>
        )}

        {/* LOGIN FORM */}
        {!showOnboardingOnly && mode === 'login' && (
          <form onSubmit={handleSubmitLogin} className="space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)] font-medium">Méthode d’identification</span>
              <div className="flex items-center gap-1 bg-[var(--bg-canvas)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setLoginMethod('phone')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                    loginMethod === 'phone' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Téléphone
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMethod('email')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                    loginMethod === 'email' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'
                  }`}
                >
                  Email
                </button>
              </div>
            </div>

            {loginMethod === 'phone' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1.5">Pays & Indicatif téléphonique</label>
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className={inputClass}
                  >
                    {COUNTRY_DIAL_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name} ({c.dialCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1.5">Numéro de téléphone</label>
                  <div className="flex items-center gap-2">
                    <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0">
                      {selectedCountry.flag} {selectedCountry.dialCode}
                    </div>
                    <input
                      type="tel"
                      required
                      value={phoneLocal}
                      onChange={(e) => setPhoneLocal(e.target.value)}
                      placeholder={selectedCountry.placeholder}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1.5">Adresse email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="membre@dtimusic.com"
                  className={inputClass}
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5">Mot de passe</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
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
              className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors"
            >
              {busy ? 'Connexion en cours...' : 'SE CONNECTER'}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={() => setMode('reset')}
                className="text-[var(--text-muted)] hover:text-[var(--accent-text)]"
              >
                Mot de passe oublié ?
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className="text-[var(--accent-text)] font-semibold hover:underline"
              >
                CRÉER UN COMPTE
              </button>
            </div>
          </form>
        )}

        {/* RESET PASSWORD */}
        {!showOnboardingOnly && mode === 'reset' && (
          <form onSubmit={handleSubmitReset} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] leading-relaxed">
              Si vous avez renseigné un email de récupération, saisissez votre adresse email ci-dessous pour recevoir un lien sécurisé. Pour une assistance compte téléphone, contactez la direction DTI MUSIC.
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5">Email de récupération</label>
              <input
                type="email"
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
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
            >
              Envoyer le lien de récupération
            </button>
          </form>
        )}

        {/* REGISTRATION / ONBOARDING FORM */}
        {(showOnboardingOnly || mode === 'register') && (
          <form onSubmit={handleSubmitRegistration} className="space-y-4">
            {/* 1. Nom complet & Nom de scène */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom complet *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Kouamé Yao"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom de scène / Pseudo (facultatif)</label>
                <input
                  type="text"
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  placeholder="Ex: K-Yao Official"
                  className={inputClass}
                />
              </div>
            </div>

            {/* 2. Pays (drapeau + indicatif) & Numéro de téléphone */}
            <div className="p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Pays d’origine / résidence *</label>
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  >
                    {COUNTRY_DIAL_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name} ({c.dialCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Ville</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ex: Abidjan, Dakar, Paris..."
                    className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">
                  Numéro de téléphone * <span className="text-[11px] opacity-80">(confidentiel, jamais affiché publiquement)</span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="px-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm font-mono font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0">
                    {selectedCountry.flag} {selectedCountry.dialCode}
                  </div>
                  <input
                    type="tel"
                    required
                    value={phoneLocal}
                    onChange={(e) => setPhoneLocal(e.target.value)}
                    placeholder={selectedCountry.placeholder}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>
            </div>

            {/* 3. Choix du rôle par cartes visuelles interactives */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-[var(--text-primary)]">
                Quel rôle veux-tu occuper chez Les Dominants ? *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PRIMARY_REGISTRATION_CARDS.map((card) => {
                  const Icon = cardIcons[card.id];
                  const active = selectedCard === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelectRoleCard(card.id, card.profession)}
                      className={`text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                        active
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] ring-1 ring-[var(--accent)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] hover:border-[var(--accent-border)]'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          active ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-surface)] text-[var(--accent-text)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-primary)]">{card.title}</p>
                        <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">{card.subtitle}</p>
                        <p className="text-[10px] text-[var(--accent-text)] mt-1 leading-snug">{card.perks}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Spécialité exacte (18 métiers)</label>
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
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Univers musical dominant</label>
                  <select value={genre} onChange={(e) => setGenre(e.target.value)} className={inputClass}>
                    {MUSIC_GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* 4. Mot de passe & Confirmer le mot de passe */}
            {!showOnboardingOnly && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">Mot de passe *</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="8+ car. (lettres + chiffres)"
                        className={`${inputClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Afficher le mot de passe"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">Confirmer le mot de passe *</label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Retapez le mot de passe"
                        className={`${inputClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Afficher la confirmation"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Strength & match indicator */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className={pwEval.valid ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'}>
                    Sécurité : {pwEval.label}
                  </span>
                  {confirmPassword.length > 0 && password !== confirmPassword && (
                    <span className="text-red-600 dark:text-red-400 font-medium">
                      Les mots de passe ne correspondent pas.
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* 5. Année de naissance & Charte */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Année de naissance *</label>
                <input
                  type="number"
                  min={1920}
                  max={new Date().getFullYear()}
                  required
                  value={birthYear}
                  onChange={(e) => setBirthYear(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="sm:col-span-2 text-xs text-[var(--text-muted)] flex items-center gap-2 pt-3 sm:pt-4">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>
                  {isMinor
                    ? 'Compte mineur : accès créatif actif, fonctions financières et retraits réservés aux majeurs.'
                    : 'Éligible à l’ensemble des projets, collaborations et retraits vérifiés.'}
                </span>
              </div>
            </div>

            {isMinor && (
              <label className="flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={parentalConsent}
                  onChange={(e) => setParentalConsent(e.target.checked)}
                  className="mt-0.5 accent-[#DC2626]"
                />
                <span>Je confirme disposer de l’autorisation parentale requise pour rejoindre Les Dominants.</span>
              </label>
            )}

            <label className="flex items-start gap-2.5 text-xs text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-[#DC2626]"
              />
              <span>J’accepte la charte Les Dominants, la confidentialité des données et les règles DTI MUSIC.</span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors"
            >
              {busy ? 'Validation en cours...' : showOnboardingOnly ? 'FINALISER MON PROFIL' : 'CRÉER MON COMPTE'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
