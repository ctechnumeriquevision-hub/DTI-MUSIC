import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Headphones,
  LogOut,
  Mic2,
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
    signInWithPhone,
    signUpWithPhone,
    signInWithGoogle,
    completeOnboarding,
    signOutUser,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('register');

  // Shared Country + Phone
  const [countryCode, setCountryCode] = useState('CI');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [city, setCity] = useState('');

  // Passwords (confirmed twice in registration)
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Profile details (Vrai nom, vrai nom d'artiste)
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [stageName, setStageName] = useState('');
  const [selectedCard, setSelectedCard] = useState<PrimaryRegistrationRole>('ARTIST');
  const [profession, setProfession] = useState<ProfessionCode>('ARTISTE');
  const [genre] = useState<string>(MUSIC_GENRES[2]);
  const [birthYear] = useState(1999);
  const [parentalConsent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);
  const [notice, setNotice] = useState('');

  const selectedCountry = useMemo(() => getCountryByCode(countryCode), [countryCode]);
  const pwEval = useMemo(() => evaluatePasswordStrength(password), [password]);
  const showOnboardingOnly = Boolean(firebaseUser && needsOnboarding);
  const isOpen = authModalOpen || showOnboardingOnly;

  if (!isOpen) return null;

  const currentYear = new Date().getFullYear();
  const isMinor = currentYear - birthYear < 18;
  const providersConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const formatAuthErrorMessage = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const lower = raw.toLowerCase();

    if (lower.includes('operation-not-allowed')) {
      setNeedsConsoleEnable(true);
      return 'Le fournisseur « Adresse e-mail/Mot de passe » est encore désactivé dans votre Firebase Console. Activez-le en 10 secondes via le lien ci-dessous pour autoriser la création de compte par numéro et mot de passe, ou connectez-vous immédiatement avec Google.';
    }
    setNeedsConsoleEnable(false);

    if (lower.includes('invalid-credential') || lower.includes('wrong-password') || lower.includes('user-not-found')) {
      return 'Numéro ou mot de passe incorrect. Vérifiez l’indicatif pays et vos identifiants.';
    }
    if (lower.includes('email-already-in-use')) {
      return 'Ce numéro de téléphone est déjà enregistré chez Les Dominants. Passez à l’onglet « SE CONNECTER ».';
    }
    if (lower.includes('weak-password')) {
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    }
    if (lower.includes('popup-closed-by-user')) {
      return 'La fenêtre Google a été fermée avant la fin de la connexion.';
    }
    if (lower.includes('too-many-requests')) {
      return 'Trop de tentatives rapprochées. Patientez quelques instants avant de réessayer.';
    }
    if (lower.includes('network-request-failed') || lower.includes('failed to fetch')) {
      return 'Erreur réseau lors de la connexion à Firebase. Vérifiez votre connexion Internet.';
    }

    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed?.error) {
        if (parsed.error.toLowerCase().includes('permission-denied') || parsed.error.toLowerCase().includes('insufficient permissions')) {
          return 'Enregistrement refusé par les règles de sécurité Firestore. Vérifiez que tous les champs obligatoires sont valides.';
        }
        return `Erreur Firestore (${parsed.path || 'profil'}) : ${parsed.error}`;
      }
    } catch {
      // plain string
    }

    return raw || 'Une erreur est survenue.';
  };

  const handleSelectRoleCard = (cardId: PrimaryRegistrationRole, defaultProf: ProfessionCode) => {
    setSelectedCard(cardId);
    setProfession(defaultProf);
  };

  const handleGoogleLogin = async () => {
    setError('');
    setNotice('');
    setNeedsConsoleEnable(false);
    setBusy(true);
    try {
      const loaded = await signInWithGoogle();
      if (loaded) {
        onSignedIn?.(loaded);
      } else {
        setNotice('Compte Google connecté ! Complétez votre vrai nom, nom d’artiste et numéro ci-dessous.');
      }
    } catch (err: unknown) {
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
    setBusy(true);
    try {
      const e164 = normalizePhoneE164(selectedCountry.dialCode, phoneLocal);
      if (!e164) {
        setError('Veuillez saisir un numéro de téléphone valide.');
        setBusy(false);
        return;
      }
      const loaded = await signInWithPhone(e164, password);
      onSignedIn?.(loaded);
    } catch (err: unknown) {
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
      setError('Veuillez saisir votre vrai nom complet.');
      return;
    }
    if (!stageName.trim() || stageName.trim().length < 2) {
      setError('Veuillez saisir votre vrai nom d’artiste.');
      return;
    }

    const e164Phone = normalizePhoneE164(selectedCountry.dialCode, phoneLocal);
    if (!e164Phone) {
      setError(`Veuillez saisir un numéro de téléphone valide (${selectedCountry.flag} ${selectedCountry.dialCode}).`);
      return;
    }

    if (!showOnboardingOnly) {
      if (!pwEval.valid) {
        setError('Le mot de passe doit contenir au moins 6 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Les mots de passe ne correspondent pas (veuillez confirmer deux fois).');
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
        stageName: stageName.trim(),
        city: city.trim() || undefined,
        country: selectedCountry.name,
        countryCode: selectedCountry.code,
        phoneNumber: e164Phone,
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
        setNotice('Compte créé avec succès ! Connectez-vous ci-dessous avec votre numéro et votre mot de passe.');
        setMode('login');
      }
    } catch (err) {
      setError(formatAuthErrorMessage(err));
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
                : mode === 'login'
                  ? 'Connexion par Numéro et Mot de passe'
                  : 'Création de Compte (Vrai nom, Nom d’artiste, Numéro)'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Accès direct à votre espace dashboard · DTI MUSIC
            </p>
          </div>
          {showOnboardingOnly ? (
            <button
              type="button"
              onClick={() => signOutUser()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Changer de compte
            </button>
          ) : (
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

        {error && (
          <div className="p-3.5 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300 space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{error}</p>
            </div>
            {needsConsoleEnable && (
              <div className="pl-6 space-y-2">
                <ol className="list-decimal list-inside space-y-1 text-[11px] opacity-90">
                  <li>Ouvrez la page Fournisseurs de connexion Firebase Console ci-dessous.</li>
                  <li>Cliquez sur <strong>Adresse e-mail/Mot de passe</strong>, activez le premier interrupteur, puis cliquez sur <strong>Enregistrer</strong>.</li>
                </ol>
                <a
                  href={providersConsoleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 transition-colors"
                >
                  Ouvrir Firebase Console (Sign-in method)
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        )}

        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Mode Switch Tabs */}
        {!showOnboardingOnly && (
          <div className="flex items-center gap-1 p-1 bg-[var(--bg-canvas)] rounded-xl border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setNeedsConsoleEnable(false);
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
                setNeedsConsoleEnable(false);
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
          </div>
        )}

        {/* LOGIN FORM */}
        {!showOnboardingOnly && mode === 'login' && (
          <form onSubmit={handleSubmitLogin} className="space-y-4">
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1.5">Pays & Indicatif</label>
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
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors shadow-lg"
            >
              {busy ? 'Connexion en cours...' : 'SE CONNECTER (OUVRIR LE DASHBOARD)'}
            </button>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[var(--border-subtle)]" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase">
                <span className="bg-[var(--bg-surface)] px-2 text-[var(--text-muted)]">ou connexion rapide</span>
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleLogin}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
            >
              Continuer avec Google
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setMode('register')}
                className="text-xs text-[var(--accent-text)] font-semibold hover:underline"
              >
                Pas encore de compte ? Créer un compte
              </button>
            </div>
          </form>
        )}

        {/* REGISTRATION / ONBOARDING FORM */}
        {(showOnboardingOnly || mode === 'register') && (
          <form onSubmit={handleSubmitRegistration} className="space-y-4">
            {/* Vrai nom & Vrai nom d'artiste */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Vrai nom complet *</label>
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
                <label className="block text-xs text-[var(--text-muted)] mb-1">Vrai nom d’artiste *</label>
                <input
                  type="text"
                  required
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  placeholder="Ex: K-Yao Official"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Pays & Numéro de téléphone */}
            <div className="p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Pays *</label>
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
                    placeholder="Ex: Abidjan, Dakar..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Numéro de téléphone *</label>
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

            {/* Rôle */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[var(--text-primary)]">
                Rôle chez Les Dominants *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PRIMARY_REGISTRATION_CARDS.map((card) => {
                  const Icon = cardIcons[card.id];
                  const active = selectedCard === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => handleSelectRoleCard(card.id, card.profession)}
                      className={`text-left p-3 rounded-xl border transition-all flex items-center gap-3 ${
                        active
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] ring-1 ring-[var(--accent)]'
                          : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)]'
                      }`}
                    >
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${active ? 'bg-[var(--accent)] text-white' : 'bg-[var(--bg-surface)] text-[var(--accent-text)]'}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-primary)]">{card.title}</p>
                        <p className="text-[10px] text-[var(--text-muted)] truncate">{card.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mots de passe confirmés deux fois */}
            {!showOnboardingOnly && (
              <div className="space-y-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                <p className="text-xs font-bold text-[var(--text-primary)]">Mot de passe (à confirmer deux fois) *</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">Mot de passe</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="6+ caractères"
                        className={`${inputClass} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[var(--text-muted)] mb-1">Confirmer le mot de passe</label>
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
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)]"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className={pwEval.valid ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'}>
                    Sécurité : {pwEval.label}
                  </span>
                  {confirmPassword.length > 0 && password !== confirmPassword && (
                    <span className="text-red-600 font-medium">Les mots de passe ne correspondent pas.</span>
                  )}
                </div>
              </div>
            )}

            <label className="flex items-start gap-2.5 text-xs text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-[#DC2626]"
              />
              <span>J’accepte la charte et les conditions Les Dominants.</span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors shadow-lg"
            >
              {busy ? 'Création en cours...' : showOnboardingOnly ? 'FINALISER MON PROFIL' : 'CRÉER MON COMPTE'}
            </button>

            {!showOnboardingOnly && (
              <>
                <div className="relative py-1">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[var(--border-subtle)]" />
                  </div>
                  <div className="relative flex justify-center text-[11px] uppercase">
                    <span className="bg-[var(--bg-surface)] px-2 text-[var(--text-muted)]">ou inscription rapide</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleLogin}
                  className="w-full py-2.5 px-4 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
                >
                  Continuer avec Google
                </button>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="text-xs text-[var(--accent-text)] font-semibold hover:underline"
                  >
                    Déjà un compte ? Se connecter
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
