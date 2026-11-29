import { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Award,
  CheckCircle2,
  Handshake,
  MapPin,
  Search,
  Send,
  Star,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { CollaborateModal } from '../components/CollaborateModal';
import { useAuth } from '../contexts/AuthContext';
import { COUNTRY_DIAL_OPTIONS } from '../lib/countries';
import { clampStr, db } from '../lib/firebase';
import {
  ALL_PROFESSIONS,
  AVAILABILITY_LABELS,
  AvailabilityStatus,
  BADGE_DEFINITIONS,
  BadgeCode,
  EXPERIENCE_LABELS,
  ExperienceLevel,
  MUSIC_GENRES,
  Project,
  UserPublic,
} from '../types/dti';

interface TalentsPageProps {
  talents: UserPublic[];
  myProjects: Project[];
  onSelectArtist: (uid: string) => void;
  onRefresh: () => void;
}

export function TalentsPage({ talents, myProjects, onSelectArtist, onRefresh }: TalentsPageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterProfession, setFilterProfession] = useState('TOUS');
  const [filterCountry, setFilterCountry] = useState('TOUS');
  const [filterAvailability, setFilterAvailability] = useState('TOUS');
  const [filterExperience, setFilterExperience] = useState('TOUS');
  const [filterBadge, setFilterBadge] = useState('TOUS');
  const [filterGenre, setFilterGenre] = useState('TOUS');

  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [collabTarget, setCollabTarget] = useState<UserPublic | null>(null);
  const [collabDefaultMode, setCollabDefaultMode] = useState<'DIRECT_COLLAB' | 'PROJECT_INVITE'>('DIRECT_COLLAB');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!firebaseUser) {
      setFollowedIds(new Set());
      return;
    }
    const loadFollows = async () => {
      try {
        const snap = await getDocs(collection(db, 'follows'));
        const next = new Set<string>();
        snap.forEach((d) => {
          const data = d.data();
          if (data.followerId === firebaseUser.uid && typeof data.artistId === 'string') {
            next.add(data.artistId);
          }
        });
        setFollowedIds(next);
      } catch {
        // ignore if empty
      }
    };
    void loadFollows();
  }, [firebaseUser, talents.length]);

  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    talents.forEach((t) => {
      if (t.country?.trim()) set.add(t.country.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [talents]);

  const filteredTalents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return talents.filter((t) => {
      if (q) {
        const hay = [
          t.displayName,
          t.stageName,
          t.username,
          t.city,
          t.country,
          t.genre,
          t.bio,
          ...(t.skills || []),
          ALL_PROFESSIONS.find((p) => p.code === t.profession)?.label || '',
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filterProfession !== 'TOUS' && t.profession !== filterProfession) return false;
      if (filterCountry !== 'TOUS' && t.country !== filterCountry) return false;
      if (filterAvailability !== 'TOUS' && t.availability !== filterAvailability) return false;
      if (filterExperience !== 'TOUS' && t.experienceLevel !== filterExperience) return false;
      if (filterBadge !== 'TOUS' && !(t.badges || []).includes(filterBadge as BadgeCode)) return false;
      if (filterGenre !== 'TOUS' && t.genre !== filterGenre) return false;
      return true;
    });
  }, [
    talents,
    searchQuery,
    filterProfession,
    filterCountry,
    filterAvailability,
    filterExperience,
    filterBadge,
    filterGenre,
  ]);

  const toggleFollow = async (target: UserPublic) => {
    if (!isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (target.uid === firebaseUser.uid) return;

    const followId = `${firebaseUser.uid}_${target.uid}`;
    const followRef = doc(db, 'follows', followId);
    const targetRef = doc(db, 'users', target.uid);
    const already = followedIds.has(target.uid);

    try {
      const targetSnap = await getDoc(targetRef);
      const currentFollowers = targetSnap.exists() ? Number(targetSnap.data()?.followersCount || 0) : 0;
      const batch = writeBatch(db);
      if (already) {
        batch.delete(followRef);
        if (targetSnap.exists()) {
          batch.update(targetRef, {
            followersCount: Math.max(0, currentFollowers - 1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        batch.set(followRef, {
          followerId: firebaseUser.uid,
          artistId: target.uid,
          createdAt: serverTimestamp(),
        });
        if (targetSnap.exists()) {
          batch.update(targetRef, {
            followersCount: currentFollowers + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();

      if (!already) {
        const actorName = clampStr(profile.stageName || profile.displayName, 80);
        await addDoc(collection(db, 'notifications'), {
          userId: target.uid,
          kind: 'COMMUNITY',
          title: 'Nouveau membre qui te suit',
          message: `${actorName} suit désormais ton parcours dans la communauté Les Dominants.`,
          reference: clampStr(firebaseUser.uid, 80),
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => null);
      }

      setFollowedIds((prev) => {
        const next = new Set(prev);
        if (already) next.delete(target.uid);
        else next.add(target.uid);
        return next;
      });
      onRefresh();
    } catch {
      setNotice('Impossible de mettre à jour le suivi pour le moment.');
    }
  };

  const resolveFlag = (user: UserPublic): string => {
    const match = COUNTRY_DIAL_OPTIONS.find(
      (c) =>
        (user.countryCode && c.code.toUpperCase() === user.countryCode.toUpperCase()) ||
        c.name.toLowerCase() === (user.country || '').toLowerCase()
    );
    return match ? match.flag : '🌍';
  };

  const resolveProfessionLabel = (user: UserPublic): string => {
    const found = ALL_PROFESSIONS.find((p) => p.code === user.profession);
    if (found) return found.label;
    return user.accountType;
  };

  const resetFilters = () => {
    setSearchQuery('');
    setFilterProfession('TOUS');
    setFilterCountry('TOUS');
    setFilterAvailability('TOUS');
    setFilterExperience('TOUS');
    setFilterBadge('TOUS');
    setFilterGenre('TOUS');
  };

  return (
    <div className="space-y-6 pb-4 min-w-0">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            Réseau Les Dominants · 18 métiers créatifs
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] mt-0.5">
            Trouver un talent
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Découvrez des artistes, managers, beatmakers, réalisateurs, vidéastes, stylistes et techniciens prêts à collaborer.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] shrink-0">
          <Users className="w-4 h-4 text-[var(--accent-text)]" />
          <span>
            <strong className="text-[var(--text-primary)] font-mono tabular-nums">{filteredTalents.length}</strong> profil(s) affiché(s)
          </span>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Multi-Filter Bar */}
      <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par nom, métier, compétence (ex: mixage, clip, topliner), ville ou pays..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <select
            value={filterProfession}
            onChange={(e) => setFilterProfession(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="TOUS">Tous les métiers</option>
            {ALL_PROFESSIONS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </select>

          <select
            value={filterCountry}
            onChange={(e) => setFilterCountry(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="TOUS">Tous les pays</option>
            {availableCountries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={filterAvailability}
            onChange={(e) => setFilterAvailability(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="TOUS">Toute disponibilité</option>
            {(Object.keys(AVAILABILITY_LABELS) as AvailabilityStatus[]).map((k) => (
              <option key={k} value={k}>
                {AVAILABILITY_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            value={filterExperience}
            onChange={(e) => setFilterExperience(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="TOUS">Tout niveau</option>
            {(Object.keys(EXPERIENCE_LABELS) as ExperienceLevel[]).map((k) => (
              <option key={k} value={k}>
                {EXPERIENCE_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            value={filterGenre}
            onChange={(e) => setFilterGenre(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="TOUS">Tous les genres</option>
            {MUSIC_GENRES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={filterBadge}
            onChange={(e) => setFilterBadge(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="TOUS">Tous les badges</option>
            {(Object.keys(BADGE_DEFINITIONS) as BadgeCode[]).map((b) => (
              <option key={b} value={b}>
                {BADGE_DEFINITIONS[b].label}
              </option>
            ))}
          </select>
        </div>

        {(searchQuery ||
          filterProfession !== 'TOUS' ||
          filterCountry !== 'TOUS' ||
          filterAvailability !== 'TOUS' ||
          filterExperience !== 'TOUS' ||
          filterBadge !== 'TOUS' ||
          filterGenre !== 'TOUS') && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-[var(--accent-text)] hover:underline"
            >
              Réinitialiser les filtres
            </button>
          </div>
        )}
      </div>

      {/* Talents Grid */}
      {filteredTalents.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-2">
          <Users className="w-7 h-7 text-[var(--accent-text)] mx-auto" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">Aucun talent ne correspond à ces critères</p>
          <p className="text-xs text-[var(--text-muted)]">
            Élargissez votre recherche ou réinitialisez les filtres pour explorer toute la communauté Les Dominants.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTalents.map((t) => {
            const isSelf = firebaseUser?.uid === t.uid;
            const isFollowed = followedIds.has(t.uid);
            const displayName = t.stageName || t.displayName;
            const flag = resolveFlag(t);
            const profLabel = resolveProfessionLabel(t);
            const badges = t.badges || [];
            const skills = t.skills || [];

            return (
              <article
                key={t.uid}
                className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-border)] transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectArtist(t.uid)}
                      className="flex items-center gap-3 min-w-0 text-left group"
                    >
                      <div className="w-12 h-12 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-[var(--accent-text)]">
                        {t.photoURL ? (
                          <img
                            src={t.photoURL}
                            alt={displayName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          displayName.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] truncate">
                          {displayName}
                        </h2>
                        <p className="text-xs font-medium text-[var(--accent-text)] truncate">{profLabel}</p>
                        <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1 truncate mt-0.5">
                          <span>{flag}</span>
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {t.city ? `${t.city}, ` : ''}
                            {t.country}
                          </span>
                        </p>
                      </div>
                    </button>

                    {typeof t.averageRating === 'number' && (t.reviewsCount || 0) > 0 && (
                      <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-[11px] font-mono text-[var(--text-primary)] shrink-0">
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                        <span>{t.averageRating.toFixed(1)}</span>
                      </div>
                    )}
                  </div>

                  {/* Availability + Experience */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {t.availability && (
                      <span
                        className={`px-2 py-0.5 rounded-md font-medium ${
                          t.availability === 'DISPONIBLE'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : t.availability === 'INDISPONIBLE'
                              ? 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                              : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        }`}
                      >
                        {AVAILABILITY_LABELS[t.availability]}
                      </span>
                    )}
                    {t.experienceLevel && (
                      <span className="px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-[var(--text-muted)]">
                        {EXPERIENCE_LABELS[t.experienceLevel]}
                      </span>
                    )}
                    {t.genre && (
                      <span className="px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-[var(--text-muted)]">
                        {t.genre}
                      </span>
                    )}
                  </div>

                  {t.bio && <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">{t.bio}</p>}

                  {skills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {skills.slice(0, 3).map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-[11px] text-[var(--text-secondary)]"
                        >
                          {s}
                        </span>
                      ))}
                      {skills.length > 3 && (
                        <span className="text-[11px] text-[var(--text-muted)] px-1">+{skills.length - 3}</span>
                      )}
                    </div>
                  )}

                  {badges.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {badges.slice(0, 2).map((code) => (
                        <span
                          key={code}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold"
                        >
                          <Award className="w-3 h-3" />
                          {BADGE_DEFINITIONS[code]?.label || code}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Stats + Actions */}
                <div className="pt-3 border-t border-[var(--border-faint)] space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                    <span>{t.followersCount} suiveur(s)</span>
                    <span>{t.projectsCompletedCount || 0} projet(s) validé(s)</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectArtist(t.uid)}
                      className="px-3 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
                    >
                      Voir le profil
                    </button>

                    {!isSelf ? (
                      <button
                        type="button"
                        onClick={() => toggleFollow(t)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                          isFollowed
                            ? 'bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                            : 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-white'
                        }`}
                      >
                        {isFollowed ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                        {isFollowed ? 'Suivi' : 'Suivre'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center justify-center px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-[11px] text-[var(--text-muted)]">
                        Mon profil
                      </span>
                    )}
                  </div>

                  {!isSelf && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!isVerifiedMember) {
                            setAuthModalOpen(true);
                            return;
                          }
                          setCollabDefaultMode('DIRECT_COLLAB');
                          setCollabTarget(t);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                      >
                        <Handshake className="w-3.5 h-3.5" />
                        Collaborer
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!isVerifiedMember) {
                            setAuthModalOpen(true);
                            return;
                          }
                          setCollabDefaultMode('PROJECT_INVITE');
                          setCollabTarget(t);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
                      >
                        <Send className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        Inviter projet
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <CollaborateModal
        recipient={collabTarget}
        myProjects={myProjects}
        defaultMode={collabDefaultMode}
        onClose={() => setCollabTarget(null)}
        onSent={(msg) => setNotice(msg)}
      />
    </div>
  );
}
