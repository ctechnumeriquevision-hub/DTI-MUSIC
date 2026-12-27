import React, { useMemo, useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Check, CheckCircle2, ExternalLink, Headphones, Link2, ListMusic, Pause, Play, Plus, Search, Share2, Upload, Users, Video } from 'lucide-react';
import { LaunchViewCampaignModal } from '../components/LaunchViewCampaignModal';
import { WatchableYoutubeItem, YoutubeWatchModal } from '../components/YoutubeWatchModal';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { resolveAssetUrl, STUDIO_ASSETS } from '../lib/assets';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import { WatchCompletionResult } from '../lib/viewCampaigns';
import {
  Campaign,
  ExternalMedia,
  GENERATED_COVERS,
  MUSIC_GENRES,
  Playlist,
  Track,
  UserPublic,
  VideoViewCampaign,
} from '../types/dti';

interface DiscoveryPageProps {
  tracks: Track[];
  externalMedia: ExternalMedia[];
  playlists: Playlist[];
  artists: UserPublic[];
  activeCampaigns: Campaign[];
  loading: boolean;
  brandName?: string;
  viewPointsBalance: number;
  activeViewCampaigns: VideoViewCampaign[];
  myViewCampaigns: VideoViewCampaign[];
  onViewCampaignCreated: (campaign: VideoViewCampaign, newBalance: number) => void;
  onViewRewarded: (campaignId: string | undefined, result: WatchCompletionResult) => void;
  onSelectTrack: (track: Track) => void;
  onSelectArtist: (uid: string) => void;
  onOpenPublish: () => void;
  onOpenImport: () => void;
  onRefresh: () => void;
}

export function DiscoveryPage({
  tracks,
  externalMedia,
  playlists,
  artists,
  activeCampaigns,
  loading,
  brandName = 'DTI MUSIC',
  viewPointsBalance,
  activeViewCampaigns,
  myViewCampaigns,
  onViewCampaignCreated,
  onViewRewarded,
  onSelectTrack,
  onSelectArtist,
  onOpenPublish,
  onOpenImport,
  onRefresh,
}: DiscoveryPageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();

  const [selectedGenre, setSelectedGenre] = useState<string>('Tous');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeWatchItem, setActiveWatchItem] = useState<WatchableYoutubeItem | null>(null);
  const [launchCampaignOpen, setLaunchCampaignOpen] = useState(false);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [playlistTitle, setPlaylistTitle] = useState('');
  const [playlistDesc, setPlaylistDesc] = useState('');
  const [playlistKind, setPlaylistKind] = useState<'PERSONAL' | 'PUBLIC'>('PUBLIC');

  const combinedClips = useMemo<ExternalMedia[]>(() => {
    const seenYtIds = new Set<string>();
    const list: ExternalMedia[] = [];

    for (const m of externalMedia) {
      const ytId = m.platform === 'YOUTUBE' ? m.externalId || extractYoutubeVideoId(m.originalUrl) : null;
      if (ytId) {
        if (seenYtIds.has(ytId)) continue;
        seenYtIds.add(ytId);
        list.push({
          ...m,
          externalId: ytId,
          thumbnailUrl: getYoutubeThumbnailUrl(ytId, m.thumbnailUrl),
        });
      } else {
        list.push(m);
      }
    }

    for (const t of tracks) {
      const ytId = extractYoutubeVideoId(t.externalUrl);
      if (ytId && !seenYtIds.has(ytId)) {
        seenYtIds.add(ytId);
        list.push({
          id: `track-yt-${t.id}`,
          artistId: t.artistId,
          artistName: t.artistName,
          platform: 'YOUTUBE',
          originalUrl: t.externalUrl || `https://www.youtube.com/watch?v=${ytId}`,
          externalId: ytId,
          title: t.title,
          channelName: t.artistName,
          thumbnailUrl: getYoutubeThumbnailUrl(ytId),
          contentType: 'Clip',
          createdAt: t.createdAt,
        });
      }
    }

    return list;
  }, [externalMedia, tracks]);

  const filteredTracks = useMemo(() => {
    return tracks.filter((t) => {
      if (selectedGenre !== 'Tous' && t.genre.toLowerCase() !== selectedGenre.toLowerCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.artistName.toLowerCase().includes(q) ||
          t.genre.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tracks, selectedGenre, searchQuery]);

  const handleCampaignClick = async (campaign: Campaign) => {
    try {
      if (isVerifiedMember) {
        await updateDoc(doc(db, 'campaigns', campaign.id), {
          clicks: campaign.clicks + 1,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // non-blocking telemetry
    }
    if (campaign.trackId) {
      const found = tracks.find((t) => t.id === campaign.trackId);
      if (found) {
        playTrack(found, tracks);
        return;
      }
    }
    onSelectArtist(campaign.artistId);
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedMember || !firebaseUser || !profile || !playlistTitle.trim()) return;
    await addDoc(collection(db, 'playlists'), {
      ownerId: firebaseUser.uid,
      ownerName: clampStr(profile.stageName || profile.displayName, 100),
      title: clampStr(playlistTitle, 120),
      description: clampStr(playlistDesc, 500),
      kind: playlistKind,
      coverUrl: GENERATED_COVERS[0],
      trackIds: filteredTracks.slice(0, 2).map((t) => t.id),
      followersCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setPlaylistTitle('');
    setPlaylistDesc('');
    setShowNewPlaylist(false);
    onRefresh();
  };

  const playPlaylist = (pl: Playlist) => {
    const list = pl.trackIds
      .map((id) => tracks.find((t) => t.id === id))
      .filter((t): t is Track => Boolean(t));
    if (list.length > 0) {
      playTrack(list[0], list);
    }
  };

  return (
    <div className="space-y-10 sm:space-y-12 pb-4 min-w-0">
      {/* Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-[var(--accent-text)]">
                Dominant Technologie Innovation · {brandName}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[var(--text-primary)] leading-[1.1]">
                Découvrez, créez et propulsez la musique indépendante.
              </h1>
              <p className="text-sm sm:text-base text-[var(--text-muted)] max-w-2xl leading-relaxed">
                Un écosystème complet réunissant artistes, beatmakers, producteurs et fans autour d’une découverte authentique, de campagnes internes transparentes et d’une économie créative vérifiable.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => (firebaseUser ? onOpenPublish() : setAuthModalOpen(true))}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4" />
                Publier un morceau
              </button>
              <button
                type="button"
                onClick={() => (firebaseUser ? onOpenImport() : setAuthModalOpen(true))}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Link2 className="w-4 h-4 text-[var(--accent-text)]" />
                Partager un lien YouTube
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-full">
            <img
              src={STUDIO_ASSETS.heroStudio}
              alt="Studio d’enregistrement DTI MUSIC"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-surface)]/90 via-transparent to-transparent lg:bg-gradient-to-r lg:from-[var(--bg-surface)] lg:via-transparent lg:to-transparent" />
          </div>
        </div>
      </section>

      {/* Newly Registered Artists — Les Dominants */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Users className="w-5 h-5 text-[var(--accent-text)]" />
              Nouveaux artistes — Les Dominants
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Découvrez les derniers talents inscrits sur la plateforme et donnez-leur de la force
            </p>
          </div>
          <button
            type="button"
            onClick={() => (firebaseUser ? onOpenImport() : setAuthModalOpen(true))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-text)] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Video className="w-3.5 h-3.5" />
            Ajouter mon clip YouTube
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-faint)] animate-pulse" />
            ))}
          </div>
        ) : artists.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
            Aucun artiste inscrit pour l’instant. Créez votre compte pour apparaître ici !
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {artists.slice(0, 8).map((artist, idx) => (
              <button
                key={artist.uid}
                type="button"
                onClick={() => onSelectArtist(artist.uid)}
                className="text-left p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors flex items-center gap-3.5 min-w-0"
              >
                <div className="w-12 h-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-[var(--accent-text)]">
                  {artist.photoURL ? (
                    <img src={artist.photoURL} alt={artist.displayName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    (artist.stageName || artist.displayName).slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {artist.stageName || artist.displayName}
                    </h3>
                    {idx < 3 && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] text-[10px] font-semibold shrink-0">
                        Nouveau
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] truncate">
                    {artist.profession || artist.accountType} · {artist.country}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                    <span className="text-[var(--accent-text)] font-mono tabular-nums">{artist.followersCount}</span> abonnés · {formatDateFr(artist.createdAt)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Clips & Vidéos YouTube + Automated View Campaigns */}
      <section id="clips-youtube" className="space-y-5 scroll-mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Video className="w-5 h-5 text-[var(--accent-text)]" />
              Clips & Vidéos YouTube ({combinedClips.length})
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Regardez un clip pendant 40s (ou jusqu’à la fin) pour gagner automatiquement +1 point de visionnage et propulser vos propres clips
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => (firebaseUser ? setLaunchCampaignOpen(true) : setAuthModalOpen(true))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Lancer une campagne
            </button>
            <button
              type="button"
              onClick={() => (firebaseUser ? onOpenImport() : setAuthModalOpen(true))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              Ajouter mon clip
            </button>
          </div>
        </div>

        {/* Active View-Exchange Campaigns */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Campagnes de visionnage actives ({activeViewCampaigns.length})
            </h3>
            <span className="text-[11px] text-[var(--text-muted)]">
              Chaque campagne disparaît automatiquement dès que son objectif de vues est atteint
            </span>
          </div>

          {activeViewCampaigns.length === 0 ? (
            <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-dashed border-[var(--border-subtle)] text-xs text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-3">
              <span>
                Aucune campagne active pour le moment. Regardez un clip ci-dessous (40s) pour gagner des points et lancer la vôtre !
              </span>
              {firebaseUser && viewPointsBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setLaunchCampaignOpen(true)}
                  className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold shrink-0"
                >
                  Utiliser mes {viewPointsBalance} pt{viewPointsBalance > 1 ? 's' : ''}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeViewCampaigns.map((camp) => {
                const thumb = getYoutubeThumbnailUrl(camp.youtubeId, camp.thumbnailUrl);
                const pct = Math.min(100, Math.round((camp.completedViews / Math.max(1, camp.targetViews)) * 100));
                const remaining = Math.max(0, camp.targetViews - camp.completedViews);
                const isOwn = firebaseUser?.uid === camp.artistId;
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
                        aria-label={`Regarder la campagne ${camp.title}`}
                      >
                        <span className="px-4 py-2 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-lg transition-transform active:scale-95">
                          <Play className="w-3.5 h-3.5" />
                          {isOwn ? 'Voir ma campagne' : 'Regarder (+1 pt)'}
                        </span>
                      </button>
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[10px] font-mono tabular-nums text-white">
                        Encore {remaining} vue{remaining > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="p-3.5 space-y-2">
                      <div>
                        <h4 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{camp.title}</h4>
                        <button
                          type="button"
                          onClick={() => onSelectArtist(camp.artistId)}
                          className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {camp.artistName}
                        </button>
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

          {/* Creator's own campaign history */}
          {firebaseUser && myViewCampaigns.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-2">
              <p className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wide">
                Mes campagnes de visionnage ({myViewCampaigns.length})
              </p>
              <div className="divide-y divide-[var(--border-faint)]">
                {myViewCampaigns.slice(0, 5).map((mc) => (
                  <div key={mc.id} className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-primary)] truncate min-w-0 flex-1">{mc.title}</span>
                    <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                      <span className="text-[var(--text-muted)]">
                        {mc.completedViews}/{mc.targetViews} vues
                      </span>
                      {mc.status === 'COMPLETED' || mc.completedViews >= mc.targetViews ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-sans text-[10px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Terminée
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] font-sans text-[10px] font-semibold">
                          En cours
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* All Shared Artist Clips */}
        {combinedClips.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-2">
            <p className="text-xs text-[var(--text-muted)]">
              Aucun clip YouTube partagé pour l’instant. Collez le lien de votre musique YouTube pour qu’elle s’affiche et se lance ici !
            </p>
            <button
              type="button"
              onClick={() => (firebaseUser ? onOpenImport() : setAuthModalOpen(true))}
              className="px-4 py-2 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-text)] hover:text-white transition-colors"
            >
              Partager un clip YouTube
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {combinedClips.map((media) => {
              const ytId = media.platform === 'YOUTUBE' ? media.externalId || extractYoutubeVideoId(media.originalUrl) : null;
              const thumb = ytId ? getYoutubeThumbnailUrl(ytId, media.thumbnailUrl) : media.thumbnailUrl;
              const isOwn = firebaseUser?.uid === media.artistId;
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
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                        {media.platform}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    {ytId ? (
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
                          <Play className="w-3.5 h-3.5" /> {isOwn ? 'Regarder le clip' : 'Regarder (+1 pt)'}
                        </span>
                      </button>
                    ) : (
                      <a
                        href={media.originalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="absolute inset-0 flex items-center justify-center"
                      >
                        <span className="px-4 py-2 rounded-full bg-black/80 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:bg-[var(--accent)] transition-colors">
                          <ExternalLink className="w-3.5 h-3.5" /> Ouvrir
                        </span>
                      </a>
                    )}
                  </div>
                  <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-[11px] text-[var(--accent-text)]">
                        Clip {media.platform} · {media.contentType}
                      </p>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1 mt-0.5">{media.title}</h3>
                      <button
                        type="button"
                        onClick={() => onSelectArtist(media.artistId)}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {media.artistName}
                      </button>
                    </div>
                    <div className="pt-2 border-t border-[var(--border-faint)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>{formatDateFr(media.createdAt)}</span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(media.originalUrl);
                            setCopiedClipId(media.id);
                            window.setTimeout(() => setCopiedClipId((prev) => (prev === media.id ? null : prev)), 2000);
                          }}
                          className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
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
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Sponsored Internal Campaigns */}
      {activeCampaigns.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-[var(--text-primary)]">Sélections sponsorisées DTI</h2>
            <span className="text-xs text-[var(--text-muted)]">Diffusion interne transparente</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeCampaigns.map((camp) => (
              <button
                key={camp.id}
                type="button"
                onClick={() => handleCampaignClick(camp)}
                className="text-left p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--accent-border)] hover:border-[var(--accent)] transition-colors flex items-start gap-4"
              >
                <img
                  src={resolveAssetUrl(camp.coverUrl, GENERATED_COVERS[0])}
                  alt={camp.trackTitle}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[var(--border-subtle)]"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[11px] text-[var(--accent-text)]">
                    Sponsorisé · {camp.packageName}
                  </p>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{camp.trackTitle}</h3>
                  <p className="text-xs text-[var(--text-muted)] truncate">{camp.artistName}</p>
                  <p className="text-xs text-[var(--text-muted)] line-clamp-2">{camp.description}</p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Search & Genre Filters */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold text-[var(--text-primary)]">Nouveautés & Découverte DTI</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Écoutes audio internes protégées · {tracks.length} œuvres publiées
            </p>
          </div>
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un titre, artiste, genre..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-2">
          {['Tous', ...MUSIC_GENRES].map((genre) => {
            const active = selectedGenre === genre;
            return (
              <button
                key={genre}
                type="button"
                onClick={() => setSelectedGenre(genre)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--accent)] text-white'
                    : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-64 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-faint)] animate-pulse" />
            ))}
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-3">
            <Headphones className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
            <h3 className="text-base font-semibold text-[var(--text-primary)]">Aucun morceau trouvé dans cette sélection</h3>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              Publiez votre premier morceau avec confirmation des droits ou initialisez le catalogue de démonstration depuis l’espace Administration.
            </p>
            <button
              type="button"
              onClick={() => (firebaseUser ? onOpenPublish() : setAuthModalOpen(true))}
              className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
            >
              Publier un morceau
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredTracks.map((track) => {
              const isCurrent = currentTrack?.id === track.id;
              return (
                <div
                  key={track.id}
                  className="group rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-square bg-[var(--bg-elevated)]">
                    <img
                      src={resolveAssetUrl(track.coverUrl, GENERATED_COVERS[0])}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    <button
                      type="button"
                      onClick={() => (isCurrent ? togglePlay() : playTrack(track, filteredTracks))}
                      aria-label={`Lire ${track.title}`}
                      className="absolute bottom-3 right-3 w-11 h-11 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
                    >
                      {isCurrent && isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
                    </button>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                    <div>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {track.releaseType} · {track.genre}
                      </p>
                      <button
                        type="button"
                        onClick={() => onSelectTrack(track)}
                        className="text-left text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] transition-colors line-clamp-1 mt-0.5 block w-full"
                      >
                        {track.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectArtist(track.artistId)}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] truncate block mt-0.5"
                      >
                        {track.artistName}
                      </button>
                    </div>

                    <div className="pt-2 border-t border-[var(--border-faint)] flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                      <span>{track.totalPlays} écoutes</span>
                      <span>{track.likesCount} favoris</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Playlists Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">Playlists Éditoriales & Communautaires</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Uniquement des morceaux autorisés pour l’écoute interne DTI
            </p>
          </div>
          {isVerifiedMember && (
            <button
              type="button"
              onClick={() => setShowNewPlaylist((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 text-[var(--accent-text)]" />
              Créer une playlist
            </button>
          )}
        </div>

        {showNewPlaylist && (
          <form
            onSubmit={handleCreatePlaylist}
            className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Titre de la playlist *</label>
              <input
                type="text"
                required
                value={playlistTitle}
                onChange={(e) => setPlaylistTitle(e.target.value)}
                placeholder="Ex: Afro Nocturne"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Description</label>
              <input
                type="text"
                value={playlistDesc}
                onChange={(e) => setPlaylistDesc(e.target.value)}
                placeholder="Ambiance et sélection..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Visibilité</label>
              <select
                value={playlistKind}
                onChange={(e) => setPlaylistKind(e.target.value as 'PERSONAL' | 'PUBLIC')}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="PUBLIC">Publique</option>
                <option value="PERSONAL">Personnelle</option>
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white"
            >
              Enregistrer
            </button>
          </form>
        )}

        {playlists.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Aucune playlist disponible pour le moment.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {playlists.map((pl) => (
              <div
                key={pl.id}
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-14 h-14 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center">
                    {pl.coverUrl ? (
                      <img src={resolveAssetUrl(pl.coverUrl, GENERATED_COVERS[0])} alt={pl.title} className="w-full h-full object-cover" />
                    ) : (
                      <ListMusic className="w-5 h-5 text-[var(--accent-text)]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-[var(--accent-text)]">
                      {pl.kind === 'EDITORIAL' ? 'Éditoriale DTI' : pl.kind === 'PERSONAL' ? 'Personnelle' : 'Communautaire'} ·{' '}
                      {pl.trackIds.length} titres
                    </p>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{pl.title}</h3>
                    <p className="text-xs text-[var(--text-muted)] truncate">{pl.ownerName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => playPlaylist(pl)}
                  disabled={pl.trackIds.length === 0}
                  aria-label={`Lire la playlist ${pl.title}`}
                  className="w-10 h-10 rounded-full bg-[var(--accent-soft)] hover:bg-[var(--accent)] text-[var(--accent-text)] hover:text-white flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
                >
                  <Play className="w-4 h-4 ml-0.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* All Artists Directory (if more than 8) */}
      {artists.length > 8 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-[var(--text-primary)]">Tous les créateurs & artistes</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {artists.length} membres actifs sur {brandName}
              </p>
            </div>
            <Users className="w-5 h-5 text-[var(--accent-text)]" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {artists.slice(8, 20).map((artist) => (
              <button
                key={artist.uid}
                type="button"
                onClick={() => onSelectArtist(artist.uid)}
                className="text-left p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] transition-colors flex items-center gap-3.5"
              >
                <div className="w-12 h-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center text-sm font-bold text-[var(--accent-text)]">
                  {artist.photoURL ? (
                    <img src={artist.photoURL} alt={artist.displayName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    (artist.stageName || artist.displayName).slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {artist.stageName || artist.displayName}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] truncate">
                    {artist.accountType} · {artist.country}
                  </p>
                  <p className="text-[11px] text-[var(--accent-text)] font-mono tabular-nums mt-0.5">
                    {artist.followersCount} abonnés DTI
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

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
        onClose={() => setLaunchCampaignOpen(false)}
        onCreated={onViewCampaignCreated}
      />
    </div>
  );
}
