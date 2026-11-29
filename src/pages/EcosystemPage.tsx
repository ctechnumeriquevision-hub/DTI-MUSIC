import React, { useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Award, Calendar, CheckCircle2, FileText, MapPin, Mic2, Newspaper, Trophy } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { resolveAssetUrl, STUDIO_ASSETS } from '../lib/assets';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import {
  APPLICATION_CATEGORIES,
  Challenge,
  DtiEvent,
  MediaArticle,
  Track,
} from '../types/dti';

interface EcosystemPageProps {
  challenges: Challenge[];
  articles: MediaArticle[];
  events: DtiEvent[];
  myTracks: Track[];
  onRefresh: () => void;
  onNavigateHallOfFame?: () => void;
  onNavigateProjects?: () => void;
}

export function EcosystemPage({
  challenges,
  articles,
  events,
  myTracks,
  onRefresh,
  onNavigateHallOfFame,
  onNavigateProjects,
}: EcosystemPageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();
  const [branch, setBranch] = useState<'challenges' | 'production' | 'media' | 'events'>('challenges');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Challenge submission
  const [activeChallenge, setActiveChallenge] = useState<Challenge | null>(null);
  const [subTrackTitle, setSubTrackTitle] = useState('');
  const [subTrackId, setSubTrackId] = useState('');
  const [subNote, setSubNote] = useState('');
  const [submittingChallenge, setSubmittingChallenge] = useState(false);

  // DTI Production application
  const [appFullName, setAppFullName] = useState(profile?.displayName || '');
  const [appStageName, setAppStageName] = useState(profile?.stageName || '');
  const [appCategory, setAppCategory] = useState<(typeof APPLICATION_CATEGORIES)[number]>('Artiste');
  const [appCity, setAppCity] = useState(profile?.city || 'Abidjan');
  const [appCountry, setAppCountry] = useState(profile?.country || 'Côte d’Ivoire');
  const [appPortfolio, setAppPortfolio] = useState('');
  const [appPitch, setAppPitch] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);

  // Selected Media Article
  const [selectedArticle, setSelectedArticle] = useState<MediaArticle | null>(null);

  const handleJoinChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallenge || !isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }

    setSubmittingChallenge(true);
    setError('');
    setFeedback('');
    try {
      const linked = myTracks.find((t) => t.id === subTrackId);
      const title = linked ? linked.title : subTrackTitle.trim();
      if (!title) {
        setError('Veuillez indiquer le titre de votre participation.');
        setSubmittingChallenge(false);
        return;
      }

      const subId = `${activeChallenge.id}_${firebaseUser.uid}`;
      const subRef = doc(db, 'challenges', activeChallenge.id, 'submissions', subId);
      const existingSub = await getDoc(subRef);
      if (existingSub.exists()) {
        setError('Vous avez déjà soumis une participation pour ce challenge.');
        setSubmittingChallenge(false);
        return;
      }

      const reward = Math.min(50, Math.max(0, activeChallenge.rewardDtm));
      const walletRef = doc(db, 'dtmWallets', firebaseUser.uid);
      const walletSnap = await getDoc(walletRef);
      const batch = writeBatch(db);

      const subPayload: Record<string, unknown> = {
        challengeId: activeChallenge.id,
        userId: firebaseUser.uid,
        userName: clampStr(profile.stageName || profile.displayName, 100),
        trackTitle: clampStr(title, 140),
        status: 'SUBMITTED',
        createdAt: serverTimestamp(),
      };
      if (linked) subPayload.trackId = linked.id;
      if (subNote.trim()) subPayload.note = clampStr(subNote, 500);

      batch.set(subRef, subPayload);
      batch.update(doc(db, 'challenges', activeChallenge.id), {
        participantsCount: activeChallenge.participantsCount + 1,
      });

      if (walletSnap.exists() && reward > 0) {
        const w = walletSnap.data();
        batch.update(walletRef, {
          balance: Number(w.balance || 0) + reward,
          totalEarned: Number(w.totalEarned || 0) + reward,
          updatedAt: serverTimestamp(),
        });
        const txRef = doc(collection(db, 'dtmTransactions'));
        batch.set(txRef, {
          userId: firebaseUser.uid,
          type: 'EARN',
          amount: reward,
          reason: `Participation challenge : ${activeChallenge.title}`.slice(0, 190),
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();
      setActiveChallenge(null);
      setSubTrackTitle('');
      setSubNote('');
      setFeedback(`Participation enregistrée ! +${reward} points DTM crédités sur votre portefeuille communautaire.`);
      onRefresh();
    } catch {
      setError('Impossible d’enregistrer votre participation.');
    } finally {
      setSubmittingChallenge(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedMember || !firebaseUser) {
      setAuthModalOpen(true);
      return;
    }

    setSubmittingApp(true);
    setError('');
    setFeedback('');
    try {
      const payload: Record<string, unknown> = {
        userId: firebaseUser.uid,
        fullName: clampStr(appFullName || profile?.displayName || 'Candidat', 100),
        category: appCategory,
        country: clampStr(appCountry || 'Côte d’Ivoire', 80),
        pitch: clampStr(appPitch, 1500),
        status: 'SUBMITTED',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (appStageName.trim()) payload.stageName = clampStr(appStageName, 80);
      if (appCity.trim()) payload.city = clampStr(appCity, 80);
      if (appPortfolio.trim()) payload.portfolioUrl = clampStr(appPortfolio, 500);

      await addDoc(collection(db, 'artistApplications'), payload);
      setAppPitch('');
      setAppPortfolio('');
      setFeedback('Candidature transmise à DTI Production. L’équipe éditoriale examinera votre dossier.');
      onRefresh();
    } catch {
      setError('Erreur lors de l’envoi de votre candidature.');
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleRegisterEvent = async (ev: DtiEvent) => {
    if (!isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }
    setError('');
    setFeedback('');
    try {
      const regRef = doc(db, 'events', ev.id, 'registrations', firebaseUser.uid);
      const existing = await getDoc(regRef);
      if (existing.exists()) {
        setFeedback('Vous êtes déjà inscrit à cet événement DTI.');
        return;
      }
      await setDoc(regRef, {
        eventId: ev.id,
        userId: firebaseUser.uid,
        userName: clampStr(profile.stageName || profile.displayName, 100),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'events', ev.id), {
        participantsCount: ev.participantsCount + 1,
      });
      setFeedback(`Inscription confirmée pour « ${ev.title} ».`);
      onRefresh();
    } catch {
      setError('Impossible de finaliser l’inscription.');
    }
  };

  return (
    <div className="space-y-8 pb-4 min-w-0">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">Écosystème Dominant Technologie Innovation</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Challenges musicaux, DTI Production, DTI Media et DTI Events.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] overflow-x-auto max-w-full min-w-0">
          {[
            { id: 'challenges', label: 'Challenges', icon: Trophy },
            { id: 'production', label: 'DTI Production', icon: Mic2 },
            { id: 'media', label: 'DTI Media', icon: Newspaper },
            { id: 'events', label: 'DTI Events', icon: Calendar },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = branch === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBranch(tab.id as typeof branch)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {(onNavigateHallOfFame || onNavigateProjects) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {onNavigateProjects && (
            <button
              type="button"
              onClick={onNavigateProjects}
              className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-left flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-xs font-semibold text-[var(--accent-text)]">Collaboration & Carrières</p>
                <p className="text-sm font-bold text-[var(--text-primary)] mt-0.5">Projets & Collaborations Les Dominants</p>
                <p className="text-xs text-[var(--text-muted)]">Recrutez une équipe, travaillez en espace privé et sollicitez DTI.</p>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold shrink-0">Ouvrir</span>
            </button>
          )}
          {onNavigateHallOfFame && (
            <button
              type="button"
              onClick={onNavigateHallOfFame}
              className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] text-left flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-xs font-semibold text-[var(--accent-text)]">Reconnaissance DTI</p>
                <p className="text-sm font-bold text-[var(--text-primary)] mt-0.5">Les Dominants — Hall of Fame</p>
                <p className="text-xs text-[var(--text-muted)]">Classements vérifiés, projets remarquables et 8 badges officiels.</p>
              </div>
              <span className="px-3 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-semibold shrink-0">Voir</span>
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* CHALLENGES */}
      {branch === 'challenges' && (
        <div className="space-y-6">
          {challenges.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
              Aucun challenge actif pour le moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {challenges.map((ch) => (
                <div
                  key={ch.id}
                  className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <p className="text-xs text-[var(--accent-text)]">
                      {ch.category} · {ch.status} · Clôture {ch.endDate}
                    </p>
                    <h2 className="text-lg font-bold text-[var(--text-primary)]">{ch.title}</h2>
                    <p className="text-sm text-[var(--text-muted)] leading-relaxed">{ch.description}</p>
                    <p className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-faint)]">
                      Règlement : {ch.rules}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2">
                    <div className="text-xs font-mono tabular-nums text-[var(--text-primary)]">
                      <span className="text-[var(--accent-text)] font-semibold">+{ch.rewardDtm} DTM</span> ·{' '}
                      {ch.participantsCount} participants
                    </div>
                    <button
                      type="button"
                      disabled={ch.status !== 'OPEN'}
                      onClick={() => {
                        if (!firebaseUser) {
                          setAuthModalOpen(true);
                          return;
                        }
                        setActiveChallenge(ch);
                        setSubTrackId(myTracks[0]?.id || '');
                        setSubTrackTitle(myTracks[0]?.title || '');
                      }}
                      className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-xs font-semibold text-white"
                    >
                      Participer
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeChallenge && (
            <form
              onSubmit={handleJoinChallenge}
              className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent-border)] space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  Soumettre une création — {activeChallenge.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveChallenge(null)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Annuler
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {myTracks.length > 0 && (
                  <select
                    value={subTrackId}
                    onChange={(e) => {
                      setSubTrackId(e.target.value);
                      const found = myTracks.find((t) => t.id === e.target.value);
                      if (found) setSubTrackTitle(found.title);
                    }}
                    className="px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  >
                    <option value="">Choisir un morceau publié</option>
                    {myTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  required={!subTrackId}
                  value={subTrackTitle}
                  onChange={(e) => setSubTrackTitle(e.target.value)}
                  placeholder="Titre de votre participation"
                  className="px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <textarea
                rows={2}
                value={subNote}
                onChange={(e) => setSubNote(e.target.value)}
                placeholder="Note d’intention artistique ou crédits..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
              <button
                type="submit"
                disabled={submittingChallenge}
                className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                {submittingChallenge ? 'Soumission...' : 'Valider ma participation'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* DTI PRODUCTION */}
      {branch === 'production' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
              <Award className="w-6 h-6 text-[var(--accent-text)]" />
              <h2 className="text-xl font-bold text-[var(--text-primary)]">DTI Production — Label & Studio</h2>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                Branche de production et d’accompagnement artistique de Dominant Technologie Innovation. DTI Production structure les projets prometteurs : direction artistique, enregistrement, mixage, distribution et stratégie de sortie.
              </p>
              <div className="space-y-2 pt-3 border-t border-[var(--border-faint)] text-xs text-[var(--text-muted)]">
                <p className="text-[var(--text-primary)] font-semibold">Services & Opportunités</p>
                <p>01. Production instrumentale et direction musicale</p>
                <p>02. Accompagnement éditorial & structuration de carrière</p>
                <p>03. Collaborations artistes, beatmakers et réalisateurs</p>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSubmitApplication}
            className="lg:col-span-7 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-[var(--accent-text)]" />
              <h3 className="text-lg font-bold text-[var(--text-primary)]">Candidature DTI Production</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom complet *</label>
                <input
                  type="text"
                  required
                  value={appFullName}
                  onChange={(e) => setAppFullName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom de scène</label>
                <input
                  type="text"
                  value={appStageName}
                  onChange={(e) => setAppStageName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Catégorie *</label>
                <select
                  value={appCategory}
                  onChange={(e) => setAppCategory(e.target.value as (typeof APPLICATION_CATEGORIES)[number])}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {APPLICATION_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Ville</label>
                <input
                  type="text"
                  value={appCity}
                  onChange={(e) => setAppCity(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Pays *</label>
                <input
                  type="text"
                  required
                  value={appCountry}
                  onChange={(e) => setAppCountry(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Lien démo / portfolio (HTTPS)</label>
              <input
                type="url"
                value={appPortfolio}
                onChange={(e) => setAppPortfolio(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Présentation du projet artistique *</label>
              <textarea
                rows={4}
                required
                minLength={10}
                maxLength={1400}
                value={appPitch}
                onChange={(e) => setAppPitch(e.target.value)}
                placeholder="Décrivez votre parcours, vos objectifs et vos besoins d’accompagnement..."
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <button
              type="submit"
              disabled={submittingApp}
              className="px-6 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white"
            >
              {submittingApp ? 'Envoi...' : 'Envoyer ma candidature'}
            </button>
          </form>
        </div>
      )}

      {/* DTI MEDIA */}
      {branch === 'media' && (
        <div className="space-y-6">
          {selectedArticle ? (
            <article className="p-6 sm:p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-5">
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="text-xs text-[var(--accent-text)] hover:underline"
              >
                ← Retour aux articles DTI Media
              </button>
              <div className="space-y-2">
                <p className="text-xs text-[var(--text-muted)]">
                  {selectedArticle.category} · {selectedArticle.authorName} · {formatDateFr(selectedArticle.createdAt)}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">{selectedArticle.title}</h2>
              </div>
              {selectedArticle.coverUrl && (
                <img
                  src={resolveAssetUrl(selectedArticle.coverUrl, STUDIO_ASSETS.mediaEditorial)}
                  alt={selectedArticle.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-96 object-cover rounded-xl border border-[var(--border-subtle)]"
                />
              )}
              <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">
                {selectedArticle.body}
              </p>
            </article>
          ) : articles.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
              Aucun article publié pour le moment.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {articles.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelectedArticle(art)}
                  className="text-left rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] overflow-hidden flex flex-col transition-colors"
                >
                  {art.coverUrl && (
                    <img
                      src={resolveAssetUrl(art.coverUrl, STUDIO_ASSETS.mediaEditorial)}
                      alt={art.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-44 object-cover"
                    />
                  )}
                  <div className="p-5 space-y-2">
                    <p className="text-xs text-[var(--accent-text)]">
                      {art.category} · {formatDateFr(art.createdAt)}
                    </p>
                    <h3 className="text-base font-bold text-[var(--text-primary)] line-clamp-2">{art.title}</h3>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-3">{art.summary}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DTI EVENTS */}
      {branch === 'events' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.length === 0 ? (
            <div className="md:col-span-2 p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
              Aucun événement programmé pour l’instant.
            </div>
          ) : (
            events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden flex flex-col justify-between"
              >
                {ev.coverUrl && (
                  <img
                    src={resolveAssetUrl(ev.coverUrl, STUDIO_ASSETS.eventShowcase)}
                    alt={ev.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-48 object-cover"
                  />
                )}
                <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-2">
                    <p className="text-xs text-[var(--accent-text)]">
                      {ev.eventType} · {ev.status} · {ev.eventDate}
                    </p>
                    <h2 className="text-lg font-bold text-[var(--text-primary)]">{ev.title}</h2>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">{ev.description}</p>
                  </div>
                  <div className="pt-3 border-t border-[var(--border-faint)] flex items-center justify-between gap-3">
                    <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                      <span className="truncate">{ev.location}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRegisterEvent(ev)}
                      className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
                    >
                      S’inscrire ({ev.participantsCount})
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
