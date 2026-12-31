import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Check, CheckCircle2, ExternalLink, Link2, Play, Plus, Share2, Users, Video, X } from 'lucide-react';
import { HeroCarousel } from '../components/HeroCarousel';
import { InitialClipDraft, LaunchViewCampaignModal } from '../components/LaunchViewCampaignModal';
import { WatchableYoutubeItem, YoutubeWatchModal } from '../components/YoutubeWatchModal';
import { useAuth } from '../contexts/AuthContext';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import { WatchCompletionResult } from '../lib/viewCampaigns';
import { ExternalMedia, HeroSlide, HeroSlideTarget, UserPublic, VideoViewCampaign } from '../types/dti';

interface DiscoveryPageProps {
  externalMedia: ExternalMedia[];
  artists: UserPublic[];
  loading: boolean;
  brandName?: string;
  heroSlides: HeroSlide[];
  onHeroSlideAction: (target: HeroSlideTarget) => void;
  viewPointsBalance: number;
  activeViewCampaigns: VideoViewCampaign[];
  myViewCampaigns: VideoViewCampaign[];
  onViewCampaignCreated: (campaign: VideoViewCampaign, newBalance: number) => void;
  onViewRewarded: (campaignId: string | undefined, result: WatchCompletionResult) => void;
  onSelectArtist: (uid: string) => void;
  onOpenImport: () => void;
}

export function DiscoveryPage({
  externalMedia,
  artists,
  loading,
  brandName = 'DTI MUSIC',
  heroSlides,
  onHeroSlideAction,
  viewPointsBalance,
  activeViewCampaigns,
  myViewCampaigns,
  onViewCampaignCreated,
  onViewRewarded,
  onSelectArtist,
  onOpenImport,
}: DiscoveryPageProps) {
  const { firebaseUser, setAuthModalOpen } = useAuth();
  const isAuthenticated = Boolean(firebaseUser);
  const [activeWatchItem, setActiveWatchItem] = useState<WatchableYoutubeItem | null>(null);
  const [launchCampaignOpen, setLaunchCampaignOpen] = useState(false);
  const [campaignDraftClip, setCampaignDraftClip] = useState<InitialClipDraft | null>(null);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [completedCampaignNotice, setCompletedCampaignNotice] = useState<InitialClipDraft | null>(null);
  const prevActiveOwnCampaignIdsRef = useRef<Set<string>>(new Set());

  const artistLookup = useMemo(() => {
    const map = new Map<string, UserPublic>();
    artists.forEach((a) => map.set(a.uid, a));
    return map;
  }, [artists]);

  const liveActiveCampaigns = useMemo(
    () => activeViewCampaigns.filter((c) => c.status === 'ACTIVE' && c.completedViews < c.targetViews),
    [activeViewCampaigns]
  );

  const myRecentClips = useMemo<InitialClipDraft[]>(() => {
    if (!firebaseUser) return [];
    const seen = new Set<string>();
    const list: InitialClipDraft[] = [];

    for (const c of myViewCampaigns) {
      if (!c.youtubeId || seen.has(c.youtubeId)) continue;
      seen.add(c.youtubeId);
      list.push({
        youtubeId: c.youtubeId,
        originalUrl: c.originalUrl,
        title: c.title,
        thumbnailUrl: getYoutubeThumbnailUrl(c.youtubeId, c.thumbnailUrl),
      });
    }

    for (const m of externalMedia) {
      if (m.artistId !== firebaseUser.uid || m.platform !== 'YOUTUBE') continue;
      const ytId = m.externalId || extractYoutubeVideoId(m.originalUrl);
      if (!ytId || seen.has(ytId)) continue;
      seen.add(ytId);
      list.push({
        youtubeId: ytId,
        originalUrl: m.originalUrl,
        title: m.title,
        thumbnailUrl: getYoutubeThumbnailUrl(ytId, m.thumbnailUrl),
      });
    }
    return list;
  }, [firebaseUser, myViewCampaigns, externalMedia]);

  // Detect in real time when one of the signed-in artist's own active campaigns completes and disappears
  useEffect(() => {
    if (!firebaseUser) {
      prevActiveOwnCampaignIdsRef.current = new Set();
      setCompletedCampaignNotice(null);
      return;
    }

    const currentActiveIds = new Set(
      myViewCampaigns.filter((c) => c.status === 'ACTIVE' && c.completedViews < c.targetViews).map((c) => c.id)
    );

    if (prevActiveOwnCampaignIdsRef.current.size > 0) {
      const newlyCompleted = myViewCampaigns.find(
        (c) =>
          prevActiveOwnCampaignIdsRef.current.has(c.id) &&
          (c.status === 'COMPLETED' || c.completedViews >= c.targetViews)
      );
      if (newlyCompleted) {
        setCompletedCampaignNotice({
          youtubeId: newlyCompleted.youtubeId,
          originalUrl: newlyCompleted.originalUrl,
          title: newlyCompleted.title,
          thumbnailUrl: getYoutubeThumbnailUrl(newlyCompleted.youtubeId, newlyCompleted.thumbnailUrl),
        });
      }
    }

    prevActiveOwnCampaignIdsRef.current = currentActiveIds;
  }, [firebaseUser, myViewCampaigns]);

  const youtubeClips = useMemo<ExternalMedia[]>(() => {
    const seenYtIds = new Set<string>();
    const list: ExternalMedia[] = [];

    for (const m of externalMedia) {
      if (m.platform !== 'YOUTUBE') continue;
      const ytId = m.externalId || extractYoutubeVideoId(m.originalUrl);
      if (!ytId || seenYtIds.has(ytId)) continue;
      seenYtIds.add(ytId);
      list.push({
        ...m,
        externalId: ytId,
        thumbnailUrl: getYoutubeThumbnailUrl(ytId, m.thumbnailUrl),
      });
    }
    return list;
  }, [externalMedia]);

  const openCampaignModal = (draft?: InitialClipDraft) => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    setCampaignDraftClip(draft || null);
    setLaunchCampaignOpen(true);
  };

  return (
    <div className="space-y-8 sm:space-y-10 pb-4 min-w-0">
      {/* Responsive 3-slide hero carousel */}
      <HeroCarousel slides={heroSlides} brandName={brandName} onAction={onHeroSlideAction} />

      {/* Focused primary action row */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => (firebaseUser ? onOpenImport() : setAuthModalOpen(true))}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Link2 className="w-4 h-4" />
          Ajouter mon clip
        </button>
        <button
          type="button"
          onClick={() => openCampaignModal()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-[var(--accent-text)]" />
          Lancer une campagne
          {firebaseUser && (
            <span className="font-mono tabular-nums text-[11px] text-[var(--accent-text)] font-bold">
              · {viewPointsBalance} {viewPointsBalance > 1 ? 'PTS' : 'PT'}
            </span>
          )}
        </button>
      </div>

      {/* Active View Campaigns */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Video className="w-5 h-5 text-[var(--accent-text)]" />
            Campagnes de visionnage ({liveActiveCampaigns.length})
          </h2>
          <span className="text-xs text-[var(--text-muted)]">55s Google = +1 pt</span>
        </div>

        {completedCampaignNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-medium min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Objectif atteint : votre campagne « {completedCampaignNotice.title} » est terminée et a été retirée.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {viewPointsBalance > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const draft = completedCampaignNotice;
                    setCompletedCampaignNotice(null);
                    openCampaignModal(draft);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold"
                >
                  Relancer ({viewPointsBalance} pt{viewPointsBalance > 1 ? 's' : ''})
                </button>
              )}
              <button
                type="button"
                onClick={() => setCompletedCampaignNotice(null)}
                aria-label="Fermer la notification"
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {liveActiveCampaigns.length === 0 ? (
          <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-dashed border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
            <span>Aucune campagne active pour le moment.</span>
            {firebaseUser && viewPointsBalance > 0 && (
              <button
                type="button"
                onClick={() => openCampaignModal()}
                className="px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold shrink-0"
              >
                Lancer ({viewPointsBalance} pt{viewPointsBalance > 1 ? 's' : ''})
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {liveActiveCampaigns.map((camp) => {
              const thumb = getYoutubeThumbnailUrl(camp.youtubeId, camp.thumbnailUrl);
              const pct = Math.min(100, Math.round((camp.completedViews / Math.max(1, camp.targetViews)) * 100));
              const remaining = Math.max(0, camp.targetViews - camp.completedViews);
              const isOwn = firebaseUser?.uid === camp.artistId;
              const artistObj = artistLookup.get(camp.artistId);
              const isCertified = Boolean(
                artistObj?.verified || artistObj?.accountType === 'ARTIST' || artistObj?.role === 'ARTIST'
              );

              return (
                <div
                  key={camp.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent-border)] overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-video bg-[var(--bg-elevated)]">
                    <img
                      src={thumb}
                      alt={camp.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                    <button
                      type="button"
                      onClick={() =>
                        setActiveWatchItem({
                          id: `camp-${camp.id}`,
                          youtubeId: camp.youtubeId,
                          title: camp.title,
                          artistId: camp.artistId,
                          artistName: camp.artistName,
                          originalUrl: camp.originalUrl,
                          campaignId: camp.id,
                          completedViews: camp.completedViews,
                          targetViews: camp.targetViews,
                        })
                      }
                      className="absolute inset-0 flex items-center justify-center"
                      aria-label={`Regarder ${camp.title}`}
                    >
                      <span className="px-4 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-lg transition-transform active:scale-95">
                        <Play className="w-3.5 h-3.5" />
                        {isOwn ? 'Voir ma campagne' : 'Regarder (+1 pt)'}
                      </span>
                    </button>
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-mono tabular-nums text-white">
                      {remaining} restante{remaining > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="p-3.5 space-y-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{camp.title}</h3>
                      {isAuthenticated ? (
                        <button
                          type="button"
                          onClick={() => onSelectArtist(camp.artistId)}
                          className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] max-w-full"
                        >
                          <span className="truncate">{camp.artistName}</span>
                          {isCertified && (
                            <BadgeCheck
                              className="w-3.5 h-3.5 text-sky-500 shrink-0"
                              aria-label="Artiste certifié"
                            />
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen(true)}
                          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          Artiste masqué · Se connecter
                        </button>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className="text-[var(--accent-text)] font-semibold">
                          {camp.completedViews} / {camp.targetViews} vues
                        </span>
                        <span className="text-[var(--text-muted)]">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Active user's ongoing campaigns only (completed ones disappear once done) */}
        {firebaseUser && myViewCampaigns.some((c) => c.status === 'ACTIVE' && c.completedViews < c.targetViews) && (
          <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2">
            <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">
              Mes campagnes en cours
            </p>
            <div className="divide-y divide-[var(--border-faint)]">
              {myViewCampaigns
                .filter((mc) => mc.status === 'ACTIVE' && mc.completedViews < mc.targetViews)
                .slice(0, 5)
                .map((mc) => (
                  <div key={mc.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)] truncate min-w-0 flex-1">{mc.title}</span>
                    <span className="font-mono tabular-nums text-[var(--accent-text)] font-semibold shrink-0">
                      {mc.completedViews}/{mc.targetViews} vues
                    </span>
                  </div>
                ))}
            </div>
          </div>
        )}
      </section>

      {/* Certified Artist Showcase */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Users className="w-5 h-5 text-[var(--accent-text)]" />
            Artistes ({artists.length})
          </h2>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-faint)] animate-pulse" />
            ))}
          </div>
        ) : artists.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
            Aucun artiste inscrit pour l’instant.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {artists.slice(0, 12).map((artist) => {
              const displayName = artist.stageName || artist.displayName;
              const isCertified = Boolean(
                artist.verified || artist.accountType === 'ARTIST' || artist.role === 'ARTIST'
              );
              return (
                <button
                  key={artist.uid}
                  type="button"
                  onClick={() => (isAuthenticated ? onSelectArtist(artist.uid) : setAuthModalOpen(true))}
                  className="text-left p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors flex items-center gap-3.5 min-w-0"
                >
                  <div className="w-13 h-13 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-[var(--accent-text)]">
                    {artist.photoURL ? (
                      <img
                        src={artist.photoURL}
                        alt={isAuthenticated ? displayName : 'Artiste DTI'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      isAuthenticated ? displayName.slice(0, 2).toUpperCase() : 'DTI'
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {isAuthenticated ? displayName : 'Artiste DTI'}
                      </h3>
                      {isCertified && (
                        <BadgeCheck
                          className="w-4 h-4 text-sky-500 shrink-0"
                          aria-label="Artiste certifié"
                        />
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {artist.genre ? `${artist.genre} · ` : ''}
                      {artist.country}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono tabular-nums">
                      {isAuthenticated
                        ? `${artist.followersCount} abonné${artist.followersCount > 1 ? 's' : ''}`
                        : 'Connectez-vous pour découvrir'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Shared YouTube Clips Feed */}
      <section id="clips-youtube" className="space-y-4 scroll-mt-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Video className="w-5 h-5 text-[var(--accent-text)]" />
            Clips YouTube ({youtubeClips.length})
          </h2>
          <button
            type="button"
            onClick={() => (firebaseUser ? onOpenImport() : setAuthModalOpen(true))}
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline shrink-0"
          >
            + Ajouter un clip
          </button>
        </div>

        {youtubeClips.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-3">
            <p className="text-xs text-[var(--text-muted)]">Aucun clip YouTube partagé pour l’instant.</p>
            <button
              type="button"
              onClick={() => (firebaseUser ? onOpenImport() : setAuthModalOpen(true))}
              className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white transition-colors"
            >
              Ajouter mon clip YouTube
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {youtubeClips.map((media) => {
              const ytId = media.externalId || extractYoutubeVideoId(media.originalUrl);
              const thumb = ytId ? getYoutubeThumbnailUrl(ytId, media.thumbnailUrl) : media.thumbnailUrl;
              const isOwn = firebaseUser?.uid === media.artistId;
              const artistObj = artistLookup.get(media.artistId);
              const isCertified = Boolean(
                artistObj?.verified || artistObj?.accountType === 'ARTIST' || artistObj?.role === 'ARTIST'
              );

              return (
                <div
                  key={media.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-video bg-[var(--bg-elevated)]">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={media.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    {ytId && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveWatchItem({
                            id: media.id,
                            youtubeId: ytId,
                            title: media.title,
                            artistId: media.artistId,
                            artistName: media.artistName,
                            originalUrl: media.originalUrl,
                          })
                        }
                        className="absolute inset-0 flex items-center justify-center"
                        aria-label={`Regarder le clip ${media.title}`}
                      >
                        <span className="px-4 py-2 rounded-full bg-black/80 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:bg-[var(--accent)] transition-colors">
                          <Play className="w-3.5 h-3.5" /> {isOwn ? 'Lire le clip' : 'Regarder (+1 pt)'}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{media.title}</h3>
                      {isAuthenticated ? (
                        <button
                          type="button"
                          onClick={() => onSelectArtist(media.artistId)}
                          className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] mt-0.5 max-w-full"
                        >
                          <span className="truncate">{media.artistName}</span>
                          {isCertified && (
                            <BadgeCheck
                              className="w-3.5 h-3.5 text-sky-500 shrink-0"
                              aria-label="Artiste certifié"
                            />
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen(true)}
                          className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] mt-0.5 transition-colors"
                        >
                          Artiste masqué · Se connecter
                        </button>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[var(--border-faint)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      {isOwn && ytId ? (
                        <button
                          type="button"
                          onClick={() =>
                            openCampaignModal({
                              youtubeId: ytId,
                              originalUrl: media.originalUrl,
                              title: media.title,
                              thumbnailUrl: thumb,
                            })
                          }
                          className="inline-flex items-center gap-1 text-[var(--accent-text)] font-semibold hover:underline"
                        >
                          <Plus className="w-3 h-3" /> Booster ce clip
                        </button>
                      ) : (
                        <span>{media.contentType}</span>
                      )}

                      {isAuthenticated && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(media.originalUrl);
                              setCopiedClipId(media.id);
                              window.setTimeout(() => setCopiedClipId((prev) => (prev === media.id ? null : prev)), 2000);
                            }}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                          >
                            {copiedClipId === media.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" /> Copié
                              </>
                            ) : (
                              <>
                                <Share2 className="w-3 h-3" /> Partager
                              </>
                            )}
                          </button>
                          <a
                            href={media.originalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                          >
                            YouTube <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <YoutubeWatchModal
        item={activeWatchItem}
        onClose={() => setActiveWatchItem(null)}
        onSelectArtist={onSelectArtist}
        onRewarded={(watchItem, result) => {
          onViewRewarded(watchItem.campaignId, result);
        }}
      />

      <LaunchViewCampaignModal
        open={launchCampaignOpen}
        viewPointsBalance={viewPointsBalance}
        initialClip={campaignDraftClip}
        recentClips={myRecentClips}
        onClose={() => {
          setLaunchCampaignOpen(false);
          setCampaignDraftClip(null);
        }}
        onCreated={onViewCampaignCreated}
      />
    </div>
  );
}
