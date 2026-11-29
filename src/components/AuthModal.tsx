import React, { useMemo, useState, useEffect } from 'react';
import {
  CheckCircle2,
  Headphones,
  Mic2,
  Smartphone,
  Users,
  Video,
  X,
} from 'lucide-react';
import { ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';
import { useAuth } from '../contexts/AuthContext';
import {
  COUNTRY_DIAL_OPTIONS,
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
import { auth } from '../lib/firebase';

declare global {
  interface Window {
    recaptchaVerifier?: RecaptchaVerifier;
  }
}

interface AuthModalProps {
  onSignedIn?: (profile: UserPublic | null) => void;
}

export function AuthModal({ onSignedIn }: AuthModalProps) {
  const {
    firebaseUser,
    needsOnboarding,
    authModalOpen,
    setAuthModalOpen,
    requestPhoneOtp,
    verifyAndSignInPhone,
    resetPassword,
    completeOnboarding,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [step, setStep] = useState<'phone_input' | 'otp_input'>('phone_input');

  // Shared Country + Phone
  const [countryCode, setCountryCode] = useState('CI');
  const [phoneLocal, setPhoneLocal] = useState('');
  const [city, setCity] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);

  // Profile details (vrai nom, nom d'artiste, etc.)
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [stageName, setStageName] = useState('');
  const [selectedCard, setSelectedCard] = useState<PrimaryRegistrationRole>('ARTIST');
  const [profession, setProfession] = useState<ProfessionCode>('ARTISTE');
  const [genre, setGenre] = useState<string>(MUSIC_GENRES[2]);
  const [birthYear, setBirthYear] = useState(1999);
  const [parentalConsent, setParentalConsent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [email, setEmail] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedCountry = useMemo(() => getCountryByCode(countryCode), [countryCode]);
  const showOnboardingOnly = Boolean(firebaseUser && needsOnboarding);
  const isOpen = authModalOpen || showOnboardingOnly;

  // Initialize reCAPTCHA verifier
  useEffect(() => {
    if (isOpen && !window.recaptchaVerifier) {
      try {
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
          callback: () => {
            // reCAPTCHA solved
          },
        });
      } catch (e) {
        console.error('RecaptchaVerifier init error:', e);
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const currentYear = new Date().getFullYear();
  const isMinor = currentYear - birthYear < 18;

  const formatAuthErrorMessage = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const lower = raw.toLowerCase();

    if (lower.includes('invalid-verification-code') || lower.includes('code-expired')) {
      return 'Code de vérification SMS incorrect ou expiré. Veuillez réessayer.';
    }
    if (lower.includes('too-many-requests')) {
      return 'Trop de tentatives rapprochées. Patientez quelques instants avant de réessayer.';
    }
    if (lower.includes('quota-exceeded')) {
      return 'Quota SMS Firebase atteint pour aujourd’hui.';
    }
    if (lower.includes('network')) {
      return 'Problème de connexion réseau avec Firebase.';
    }
    return raw || 'Une erreur est survenue lors de l’authentification par téléphone.';
  };

  const handleSelectRoleCard = (cardId: PrimaryRegistrationRole, defaultProf: ProfessionCode) => {
    setSelectedCard(cardId);
    setProfession(defaultProf);
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const e164 = normalizePhoneE164(selectedCountry.dialCode, phoneLocal);
    if (!e164) {
      setError('Veuillez saisir un numéro de téléphone valide avec votre indicatif pays.');
      return;
    }

    if (mode === 'register') {
      if (!fullName.trim() || fullName.trim().length < 2) {
        setError('Veuillez saisir votre vrai nom complet.');
        return;
      }
      if (!termsAccepted) {
        setError('Vous devez accepter la charte de la communauté Les Dominants.');
        return;
      }
      if (isMinor && !parentalConsent) {
        setError('Pour les comptes mineurs (< 18 ans), l’autorisation parentale est obligatoire.');
        return;
      }
    }

    setBusy(true);
    try {
      const verifier = window.recaptchaVerifier || new RecaptchaVerifier(auth, 'recaptcha-container', { size: 'invisible' });
      window.recaptchaVerifier = verifier;

      const confRes = await requestPhoneOtp(e164, verifier);
      setConfirmationResult(confRes);
      setStep('otp_input');
      setNotice(`Un code de confirmation SMS a été envoyé au ${selectedCountry.dialCode} ${phoneLocal}.`);
    } catch (err: unknown) {
      setError(formatAuthErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    setError('');
    setNotice('');
    setBusy(true);

    try {
      const e164 = normalizePhoneE164(selectedCountry.dialCode, phoneLocal);
      const profDef = ALL_PROFESSIONS.find((p) => p.code === profession) || ALL_PROFESSIONS[0];
      const baseUsername = (fullName.trim() || phoneLocal)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 20);
      const uniqueUsername = `${baseUsername || 'dominant'}_${(e164 || phoneLocal).slice(-4)}`;

      const onboardingPayload = mode === 'register' || showOnboardingOnly ? {
        displayName: fullName.trim() || `Membre ${phoneLocal}`,
        username: uniqueUsername,
        stageName: stageName.trim() || undefined,
        city: city.trim() || undefined,
        country: selectedCountry.name,
        countryCode: selectedCountry.code,
        phoneNumber: e164 || undefined,
        accountType: profDef.accountType,
        role: profDef.userRole,
        profession: profDef.code,
        genre,
        birthYear: Number(birthYear),
        parentalConsent,
        termsAccepted,
      } : undefined;

      const loaded = await verifyAndSignInPhone(confirmationResult, otpCode.trim(), onboardingPayload);
      if (showOnboardingOnly && onboardingPayload) {
        await completeOnboarding(onboardingPayload);
      }
      onSignedIn?.(loaded);
    } catch (err: unknown) {
      setError(formatAuthErrorMessage(err));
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
      if (!email.trim()) {
        setError('Veuillez saisir votre email de récupération.');
        setBusy(false);
        return;
      }
      await resetPassword(email.trim());
      setNotice('Un lien de réinitialisation a été envoyé à votre email de récupération.');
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
              Authentification Téléphone · LES DOMINANTS
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] mt-0.5">
              {showOnboardingOnly
                ? 'Finaliser votre profil'
                : mode === 'login'
                  ? 'Connexion par Numéro'
                  : mode === 'register'
                    ? 'Création de Compte (Numéro)'
                    : 'Récupération de compte'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Connexion sécurisée par SMS Firebase · DTI MUSIC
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

        {/* Mode Switch Tabs */}
        {!showOnboardingOnly && (
          <div className="flex items-center gap-1 p-1 bg-[var(--bg-canvas)] rounded-xl border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                setError('');
                setNotice('');
                setMode('login');
                setStep('phone_input');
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
                setMode('register');
                setStep('phone_input');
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
                setMode('reset');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'reset'
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              Récupération
            </button>
          </div>
        )}

        {/* RESET PASSWORD */}
        {!showOnboardingOnly && mode === 'reset' && (
          <form onSubmit={handleSubmitReset} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] leading-relaxed">
              Saisissez votre email de récupération associé à votre compte téléphone.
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
            <button
              type="button"
              onClick={() => setMode('login')}
              className="w-full text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] text-center pt-2"
            >
              Retour à la connexion par téléphone
            </button>
          </form>
        )}

        {/* PHONE / OTP FLOW */}
        {mode !== 'reset' && (
          <div className="space-y-4">
            {step === 'phone_input' ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                {/* Registration fields if register mode */}
                {(mode === 'register' || showOnboardingOnly) && (
                  <div className="space-y-3 p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                    <p className="text-xs font-bold text-[var(--text-primary)] mb-1">Informations du compte</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-[var(--text-muted)] mb-1">Vrai nom *</label>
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
                        <label className="block text-xs text-[var(--text-muted)] mb-1">Vrai nom d'artiste / Pseudo *</label>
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-xs text-[var(--text-muted)] mb-1">Ville</label>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Ex: Abidjan, Dakar..."
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[var(--text-muted)] mb-1">Année de naissance</label>
                        <input
                          type="number"
                          value={birthYear}
                          onChange={(e) => setBirthYear(Number(e.target.value))}
                          className={`${inputClass} font-mono`}
                        />
                      </div>
                    </div>

                    {/* Rôle */}
                    <div className="pt-2">
                      <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2">
                        Rôle principal chez Les Dominants :
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {PRIMARY_REGISTRATION_CARDS.map((card) => {
                          const Icon = cardIcons[card.id];
                          const active = selectedCard === card.id;
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => handleSelectRoleCard(card.id, card.profession)}
                              className={`p-2.5 rounded-lg border text-left text-xs flex items-center gap-2 ${
                                active
                                  ? 'bg-[var(--accent-soft)] border-[var(--accent)] font-bold text-[var(--text-primary)]'
                                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0 text-[var(--accent-text)]" />
                              <span className="truncate">{card.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Country & Phone input */}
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
                    <label className="block text-xs text-[var(--text-muted)] mb-1.5">Numéro de téléphone *</label>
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

                {/* Terms / Consent */}
                {(mode === 'register' || showOnboardingOnly) && (
                  <div className="space-y-2 text-xs">
                    {isMinor && (
                      <label className="flex items-start gap-2 text-amber-700 dark:text-amber-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={parentalConsent}
                          onChange={(e) => setParentalConsent(e.target.checked)}
                          className="mt-0.5 accent-[#DC2626]"
                        />
                        <span>J'ai l'autorisation parentale requise.</span>
                      </label>
                    )}
                    <label className="flex items-start gap-2 text-[var(--text-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        className="mt-0.5 accent-[#DC2626]"
                      />
                      <span>J'accepte la charte et les conditions Les Dominants.</span>
                    </label>
                  </div>
                )}

                {/* Invisible reCAPTCHA container */}
                <div id="recaptcha-container"></div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-4 h-4" />
                  {busy ? 'Envoi du code SMS...' : 'RECEVOIR LE CODE SMS'}
                </button>
              </form>
            ) : (
              /* OTP VERIFICATION STEP */
              <form onSubmit={handleConfirmOtp} className="space-y-4">
                <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2 text-center">
                  <p className="text-xs text-[var(--text-muted)]">
                    Entrez le code à 6 chiffres reçu par SMS au <strong className="text-[var(--text-primary)]">{selectedCountry.dialCode} {phoneLocal}</strong>
                  </p>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                    className="w-48 mx-auto text-center px-4 py-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-2xl font-mono tracking-widest text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('phone_input')}
                    className="w-1/3 py-3 px-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Modifier le numéro
                  </button>
                  <button
                    type="submit"
                    disabled={busy || otpCode.trim().length < 6}
                    className="w-2/3 py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold transition-colors"
                  >
                    {busy ? 'Vérification...' : 'VALIDER ET ACCÉDER AU DASHBOARD'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
