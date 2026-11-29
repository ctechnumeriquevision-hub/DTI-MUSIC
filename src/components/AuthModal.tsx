import React, { useState } from 'react';
import { CheckCircle2, Mail, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { AccountType, MUSIC_GENRES } from '../types/dti';

export function AuthModal() {
  const {
    firebaseUser,
    needsOnboarding,
    authModalOpen,
    setAuthModalOpen,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    resendVerification,
    completeOnboarding,
    refreshProfile,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(firebaseUser?.displayName || '');
  const [username, setUsername] = useState('');
  const [stageName, setStageName] = useState('');
  const [city, setCity] = useState('Abidjan');
  const [country, setCountry] = useState('Côte d’Ivoire');
  const [accountType, setAccountType] = useState<AccountType>('ARTIST');
  const [genre, setGenre] = useState<string>(MUSIC_GENRES[2]);
  const [bio, setBio] = useState('');
  const [birthYear, setBirthYear] = useState(1999);
  const [parentalConsent, setParentalConsent] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const showOnboardingOnly = Boolean(firebaseUser && needsOnboarding);
  const isOpen = authModalOpen || showOnboardingOnly;

  if (!isOpen) return null;

  const isMinor = new Date().getFullYear() - birthYear < 18;

  const handleGoogle = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la connexion Google.';
      if (msg.includes('unauthorized-domain')) {
        setError(
          `Ce domaine (${window.location.hostname}) n’est pas encore autorisé dans Firebase Console > Authentication > Settings > Authorized domains. Ajoutez-le puis réessayez.`
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await signInWithEmail(email.trim(), password);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Connexion impossible.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'La connexion par email/mot de passe n’est pas encore activée dans votre console Firebase (Authentication > Sign-in method). Utilisez Google Sign-In ci-dessous.'
        );
      } else {
        setError(msg);
      }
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
      setNotice('Un email de réinitialisation a été envoyé si ce compte existe.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’envoyer l’email.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitOnboardingOrRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!termsAccepted) {
      setError('Vous devez accepter les conditions d’utilisation de DTI MUSIC.');
      return;
    }
    if (isMinor && !parentalConsent) {
      setError('Pour les comptes mineurs (< 18 ans), l’autorisation parentale est requise et les retraits financiers sont bloqués.');
      return;
    }
    if (!displayName.trim() || !username.trim()) {
      setError('Veuillez renseigner votre nom complet et votre nom d’utilisateur.');
      return;
    }

    setBusy(true);
    try {
      const onboardingPayload = {
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        stageName: stageName.trim(),
        city: city.trim(),
        country: country.trim(),
        accountType,
        genre,
        bio: bio.trim(),
        birthYear: Number(birthYear),
        parentalConsent,
        termsAccepted,
      };

      if (showOnboardingOnly) {
        await completeOnboarding(onboardingPayload);
      } else {
        await signUpWithEmail(email.trim(), password, onboardingPayload);
        setNotice('Compte créé ! Vérifiez votre boîte mail pour confirmer votre adresse.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Impossible de finaliser l’inscription.';
      if (msg.includes('operation-not-allowed')) {
        setError(
          'L’inscription par email/mot de passe doit être activée dans Firebase Console > Authentication > Sign-in method. Vous pouvez vous connecter immédiatement avec Google.'
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#DC2626]';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)]">
              {showOnboardingOnly
                ? 'Finaliser votre profil DTI MUSIC'
                : mode === 'login'
                  ? 'Connexion à DTI MUSIC'
                  : mode === 'register'
                    ? 'Créer un compte DTI MUSIC'
                    : 'Récupération de compte'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Écosystème musical indépendant — Dominant Technologie Innovation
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

        {firebaseUser && !firebaseUser.emailVerified && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-3">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 text-sm font-semibold">
              <Mail className="w-4 h-4 shrink-0" />
              Vérification d’email requise
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Un lien de confirmation a été envoyé à <span className="text-[var(--text-primary)] font-medium">{firebaseUser.email}</span>. Confirmez votre email puis cliquez sur actualiser pour activer la publication et votre portefeuille.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await resendVerification();
                  setNotice('Email de vérification renvoyé.');
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[var(--text-primary)]"
              >
                Renvoyer l’email
              </button>
              <button
                type="button"
                onClick={() => refreshProfile()}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white"
              >
                J’ai vérifié mon email
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {!showOnboardingOnly && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--text-primary)] text-[var(--bg-surface)] hover:opacity-90 font-semibold text-sm transition-opacity flex items-center justify-center gap-2"
            >
              Continuer avec Google
            </button>

            <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
              <div className="flex-1 h-px bg-[var(--border-subtle)]" />
              <span>ou avec votre email</span>
              <div className="flex-1 h-px bg-[var(--border-subtle)]" />
            </div>

            <div className="flex items-center gap-1 p-1 bg-[var(--bg-canvas)] rounded-lg border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'login' ? 'bg-[#DC2626] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Connexion
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'register' ? 'bg-[#DC2626] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Inscription
              </button>
              <button
                type="button"
                onClick={() => setMode('reset')}
                className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'reset' ? 'bg-[#DC2626] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Mot de passe oublié
              </button>
            </div>
          </>
        )}

        {!showOnboardingOnly && mode === 'login' && (
          <form onSubmit={handleSubmitLogin} className="space-y-4">
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="artiste@dtimusic.com"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5">Mot de passe</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={inputClass}
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors"
            >
              {busy ? 'Connexion...' : 'Se connecter'}
            </button>
          </form>
        )}

        {!showOnboardingOnly && mode === 'reset' && (
          <form onSubmit={handleSubmitReset} className="space-y-4">
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5">Adresse email du compte</label>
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
              className="w-full py-2.5 px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors"
            >
              Envoyer le lien de récupération
            </button>
          </form>
        )}

        {(showOnboardingOnly || mode === 'register') && (
          <form onSubmit={handleSubmitOnboardingOrRegister} className="space-y-3.5">
            {!showOnboardingOnly && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Email *</label>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
                </div>
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Mot de passe (6+ car.) *</label>
                  <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom complet *</label>
                <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Ex: Kouamé Yao" className={inputClass} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom d’utilisateur *</label>
                <input type="text" required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="ex: kouame_music" className={inputClass} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Type de compte *</label>
                <select value={accountType} onChange={(e) => setAccountType(e.target.value as AccountType)} className={inputClass}>
                  <option value="ARTIST">ARTIST (Artiste)</option>
                  <option value="BEATMAKER">BEATMAKER</option>
                  <option value="PRODUCER">PRODUCER (Producteur)</option>
                  <option value="MUSIC_PROFESSIONAL">MUSIC PROFESSIONAL</option>
                  <option value="FAN">FAN</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom de scène (si artiste)</label>
                <input type="text" value={stageName} onChange={(e) => setStageName(e.target.value)} placeholder="Nom d’artiste" className={inputClass} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Ville</label>
                <input type="text" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Pays *</label>
                <input type="text" required value={country} onChange={(e) => setCountry(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Genre musical</label>
                <select value={genre} onChange={(e) => setGenre(e.target.value)} className={inputClass}>
                  {MUSIC_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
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
              <div className="sm:col-span-2 text-xs text-[var(--text-muted)] flex items-center gap-2 pb-2">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                <span>
                  {isMinor
                    ? 'Compte mineur : fonctions financières et retraits restreints jusqu’à la majorité.'
                    : 'Compte majeur éligible aux vérifications contractuelles et paiements.'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Biographie (facultative)</label>
              <textarea
                rows={2}
                maxLength={550}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Présentez votre univers musical ou vos projets..."
                className={inputClass}
              />
            </div>

            {isMinor && (
              <label className="flex items-start gap-2.5 text-xs text-amber-700 dark:text-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={parentalConsent}
                  onChange={(e) => setParentalConsent(e.target.checked)}
                  className="mt-0.5 accent-[#DC2626]"
                />
                <span>Je confirme disposer du consentement parental pour créer un profil communautaire sur DTI MUSIC.</span>
              </label>
            )}

            <label className="flex items-start gap-2.5 text-xs text-[var(--text-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-[#DC2626]"
              />
              <span>J’accepte la charte des droits musicaux, la politique de confidentialité et les règles DTI MUSIC.</span>
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors"
            >
              {busy ? 'Enregistrement...' : showOnboardingOnly ? 'Enregistrer mon profil DTI' : 'Créer mon compte'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
