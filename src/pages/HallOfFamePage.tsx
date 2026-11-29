import { useMemo } from 'react';
import { Award, Crown, FolderKanban, Headphones, Sparkles, Star, Trophy, Users } from 'lucide-react';
import { resolveAssetUrl } from '../lib/assets';
import { COUNTRY_DIAL_OPTIONS } from '../lib/countries';
import { formatDateFr } from '../lib/firebase';
import {
  ALL_PROFESSIONS,
  Achievement,
  BADGE_DEFINITIONS,
  BadgeCode,
  GENERATED_COVERS,
  Project,
  Track,
  UserPublic,
} from '../types/dti';

interface HallOfFamePageProps {
  users: UserPublic[];
  tracks: Track[];
  projects: Project[];
  achievements: Achievement[];
  onSelectArtist: (uid: string) => void;
  onNavigateProjects?: () => void;
}

export function HallOfFamePage({
  users,
  tracks,
  projects,
  achievements,
  onSelectArtist,
  onNavigateProjects,
}: HallOfFamePageProps) {
  const resolveFlag = (user?: UserPublic): string => {
    if (!user) return '🌍';
    const match = COUNTRY_DIAL_OPTIONS.find(
      (c) =>
        (user.countryCode && c.code.toUpperCase() === user.countryCode.toUpperCase()) ||
        c.name.toLowerCase() === (user.country || '').toLowerCase()
    );
    return match ? match.flag : '🌍';
  };

  // Top artistes classés uniquement sur les écoutes internes DTI réelles
  const topArtistsByPlays = useMemo(() => {
    const playsMap = new Map<string, { plays: number; tracksCount: number; artistName: string }>();
    tracks.forEach((tr) => {
      const prev = playsMap.get(tr.artistId) || { plays: 0, tracksCount: 0, artistName: tr.artistName };
      playsMap.set(tr.artistId, {
        plays: prev.plays + (tr.totalPlays || 0),
        tracksCount: prev.tracksCount + 1,
        artistName: tr.artistName,
      });
    });

    return Array.from(playsMap.entries())
      .map(([uid, stats]) => ({
        uid,
        user: users.find((u) => u.uid === uid),
        ...stats,
      }))
      .sort((a, b) => b.plays - a.plays || b.tracksCount - a.tracksCount)
      .slice(0, 6);
  }, [tracks, users]);

  // Projets remarquables ou plus avancés (données réelles)
  const remarkableProjects = useMemo(() => {
    return [...projects]
      .filter((p) => p.isRemarkable || p.tasksCompleted > 0 || p.membersCount > 1)
      .sort((a, b) => {
        if (Boolean(a.isRemarkable) !== Boolean(b.isRemarkable)) return a.isRemarkable ? -1 : 1;
        return (b.tasksCompleted || 0) - (a.tasksCompleted || 0) || (b.membersCount || 0) - (a.membersCount || 0);
      })
      .slice(0, 6);
  }, [projects]);

  // Membres les plus actifs / collaboratifs (projets terminés, suiveurs, badges)
  const topCollaborators = useMemo(() => {
    return [...users]
      .sort((a, b) => {
        const scoreA = (a.projectsCompletedCount || 0) * 10 + (a.badges?.length || 0) * 5 + (a.followersCount || 0);
        const scoreB = (b.projectsCompletedCount || 0) * 10 + (b.badges?.length || 0) * 5 + (b.followersCount || 0);
        return scoreB - scoreA;
      })
      .slice(0, 6);
  }, [users]);

  return (
    <div className="space-y-8 pb-4 min-w-0">
      {/* Header Banner */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
            <Crown className="w-4 h-4" />
            <span>Les Dominants — Hall of Fame</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
            Talents, projets remarquables & distinctions DTI
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Classements authentiques calculés uniquement à partir de l’activité vérifiée sur DTI MUSIC : écoutes internes, projets menés à terme, collaborations validées et récompenses décernées par Dominant Technologie Innovation.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 shrink-0">
          <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-center">
            <p className="text-[11px] text-[var(--text-muted)]">Dominants</p>
            <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">{users.length}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-center">
            <p className="text-[11px] text-[var(--text-muted)]">Projets</p>
            <p className="text-lg font-mono font-bold text-[var(--accent-text)] tabular-nums">{projects.length}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-center">
            <p className="text-[11px] text-[var(--text-muted)]">Distinctions</p>
            <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">{achievements.length}</p>
          </div>
        </div>
      </section>

      {/* Top Artists + Top Collaborators */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Headphones className="w-4 h-4 text-[var(--accent-text)]" />
              Top artistes — Écoutes internes DTI
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">Données réelles</span>
          </div>

          {topArtistsByPlays.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Aucun morceau interne publié pour établir un classement d’écoute.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topArtistsByPlays.map((entry, idx) => (
                <button
                  key={entry.uid}
                  type="button"
                  onClick={() => onSelectArtist(entry.uid)}
                  className="w-full p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] hover:border-[var(--accent)] flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                        idx === 0
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {resolveFlag(entry.user)} {entry.user?.stageName || entry.user?.displayName || entry.artistName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {entry.tracksCount} morceau(x) · {entry.user?.genre || 'DTI MUSIC'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-mono font-bold text-[var(--accent-text)] tabular-nums">{entry.plays}</p>
                    <p className="text-[10px] text-[var(--text-muted)]">écoutes</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--accent-text)]" />
              Dominants les plus actifs & collaboratifs
            </h2>
            <span className="text-[11px] text-[var(--text-muted)]">Parcours vérifiés</span>
          </div>

          {topCollaborators.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Aucun membre inscrit pour le moment.
            </p>
          ) : (
            <div className="space-y-2.5">
              {topCollaborators.map((u, idx) => {
                const prof = ALL_PROFESSIONS.find((p) => p.code === u.profession)?.label || u.accountType;
                return (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => onSelectArtist(u.uid)}
                    className="w-full p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] hover:border-[var(--accent)] flex items-center justify-between gap-3 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono font-bold shrink-0 ${
                          idx === 0
                            ? 'bg-amber-500 text-white'
                            : 'bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {resolveFlag(u)} {u.stageName || u.displayName}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {prof} · {u.badges?.length || 0} badge(s)
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-mono font-bold text-[var(--text-primary)] tabular-nums">
                        {u.projectsCompletedCount || 0} projets · {u.followersCount} suiveurs
                      </p>
                      {typeof u.averageRating === 'number' && (u.reviewsCount || 0) > 0 && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 inline-flex items-center gap-1 justify-end">
                          <Star className="w-3 h-3 fill-current" /> {u.averageRating.toFixed(1)}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Projets remarquables */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
            <FolderKanban className="w-5 h-5 text-[var(--accent-text)]" />
            Projets remarquables & réalisations d’équipe
          </h2>
          {onNavigateProjects && (
            <button
              type="button"
              onClick={onNavigateProjects}
              className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
            >
              Voir tous les projets →
            </button>
          )}
        </div>

        {remarkableProjects.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
            Aucun projet remarquable distingué pour l’instant. Lancez un projet collaboratif et invitez des talents !
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {remarkableProjects.map((pr) => {
              const pct = pr.tasksTotal > 0 ? Math.round((pr.tasksCompleted / pr.tasksTotal) * 100) : 0;
              return (
                <div
                  key={pr.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden flex flex-col justify-between"
                >
                  <div className="h-36 relative bg-[var(--bg-elevated)]">
                    <img
                      src={resolveAssetUrl(pr.coverUrl, GENERATED_COVERS[0])}
                      alt={pr.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--accent)] text-white text-[10px] font-semibold">
                        {pr.projectType}
                      </span>
                      {pr.isRemarkable && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-semibold">
                          <Sparkles className="w-3 h-3" /> Sélection DTI
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="p-4 space-y-2">
                    <h3 className="text-sm font-bold text-[var(--text-primary)] line-clamp-1">{pr.title}</h3>
                    <button
                      type="button"
                      onClick={() => onSelectArtist(pr.ownerId)}
                      className="text-xs text-[var(--accent-text)] hover:underline block"
                    >
                      Porté par {pr.ownerName}
                    </button>
                    <p className="text-xs text-[var(--text-muted)] line-clamp-2">{pr.description}</p>
                    <div className="pt-2 border-t border-[var(--border-faint)] flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                      <span>{pr.membersCount} membre(s)</span>
                      <span>Avancement : {pct}%</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dernières distinctions officielles */}
      <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
        <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[var(--accent-text)]" />
          Dernières distinctions décernées (Cérémonie & Sélection DTI)
        </h2>

        {achievements.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            Les distinctions officielles attribuées par l’équipe éditoriale et la direction DTI apparaîtront ici en toute transparence.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {achievements.slice(0, 8).map((ach) => (
              <div
                key={ach.id}
                className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectArtist(ach.userId)}
                      className="text-xs font-bold text-[var(--text-primary)] hover:text-[var(--accent-text)] truncate"
                    >
                      {ach.userName}
                    </button>
                    <span className="text-[10px] text-[var(--text-muted)] shrink-0">{formatDateFr(ach.createdAt)}</span>
                  </div>
                  <p className="text-xs font-semibold text-[var(--accent-text)]">
                    {BADGE_DEFINITIONS[ach.badgeCode]?.label || ach.title}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">{ach.reason}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Grille des 8 badges officiels */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">Les 8 badges officiels Les Dominants</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(BADGE_DEFINITIONS) as BadgeCode[]).map((code) => {
            const def = BADGE_DEFINITIONS[code];
            return (
              <div
                key={code}
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1.5"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                  <Award className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span>{def.label}</span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{def.description}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
