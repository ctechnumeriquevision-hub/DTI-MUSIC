import { useState } from 'react';
import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ExternalLink, Flag, Heart, ListPlus, Pause, Play, Share2, Video, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { resolveAssetUrl } from '../lib/assets';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import { extractYoutubeVideoId, getYoutubeEmbedUrl } from '../lib/youtube';
import { Playlist, Track } from '../types/dti';

interface TrackDetailModalProps {
  track: Track | null;
  playlists: Playlist[];
  onClose: () => void;
  onRefresh?: () => void;
}

export function TrackDetailModal({ track, playlists, onClose, onRefresh }: TrackDetailModalProps) {
  const { firebaseUser, isVerifiedMember } = useAuth();
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [reportReason, setReportReason] = useState('');
  const [showReport, setShowReport] = useState(false);
  const [showYoutubePlayer, setShowYoutubePlayer] = useState(false);

  if (!track) return null;

  const isCurrent = currentTrack?.id === track.id;
  const youtubeVideoId = extractYoutubeVideoId(track.externalUrl);

  const handleLikeTrack = async () => {
    if (!isVerifiedMember || !firebaseUser) {
      setFeedback('Connectez-vous pour aimer ce morceau.');
      return;
    }
    try {
      await updateDoc(doc(db, 'tracks', track.id), {
        likesCount: track.likesCount + 1,
        updatedAt: serverTimestamp(),
      });
      setFeedback('Ajouté aux favoris internes.');
      onRefresh?.();
    } catch {
      setFeedback('Action indisponible pour le moment.');
    }
  };

  const handleShareTrack = async () => {
    try {
      await navigator.clipboard?.writeText(`${window.location.origin}/?track=${track.id}`);
      if (isVerifiedMember) {
        await updateDoc(doc(db, 'tracks', track.id), {
          sharesCount: track.sharesCount + 1,
          updatedAt: serverTimestamp(),
        });
      }
      setFeedback('Lien du morceau copié dans le presse-papiers.');
      onRefresh?.();
    } catch {
      setFeedback('Lien prêt à être partagé.');
    }
  };

  const handleAddToPlaylist = async () => {
    if (!selectedPlaylistId || !isVerifiedMember) return;
    const pl = playlists.find((p) => p.id === selectedPlaylistId);
    if (!pl) return;
    if (pl.trackIds.includes(track.id)) {
      setFeedback('Ce morceau figure déjà dans cette playlist.');
      return;
    }
    try {
      await updateDoc(doc(db, 'playlists', pl.id), {
        trackIds: [...pl.trackIds, track.id],
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Ajouté à « ${pl.title} ».`);
      onRefresh?.();
    } catch {
      setFeedback('Impossible de modifier cette playlist.');
    }
  };

  const handleReport = async () => {
    if (!isVerifiedMember || !firebaseUser || !reportReason.trim()) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: firebaseUser.uid,
        targetType: 'TRACK',
        targetId: track.id,
        reason: clampStr(reportReason, 500),
        status: 'OPEN',
        createdAt: serverTimestamp(),
      });
      setShowReport(false);
      setReportReason('');
      setFeedback('Signalement transmis à la modération DTI.');
    } catch {
      setFeedback('Impossible d’envoyer le signalement.');
    }
  };

  const ownPlaylists = playlists.filter((p) => p.ownerId === firebaseUser?.uid);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <img
              src={resolveAssetUrl(track.coverUrl)}
              alt={track.title}
              referrerPolicy="no-referrer"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-[var(--border-subtle)] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-xs text-[var(--accent-text)] truncate">
                {track.releaseType} · {track.genre} · {formatDateFr(track.createdAt)}
              </p>
              <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] truncate mt-0.5">{track.title}</h2>
              <p className="text-sm text-[var(--text-muted)] truncate">{track.artistName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {track.description && (
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">{track.description}</p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-faint)]">
          <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
            <p className="text-[11px] text-[var(--text-muted)]">Écoutes totales</p>
            <p className="text-lg font-mono font-semibold text-[var(--text-primary)] tabular-nums mt-0.5">{track.totalPlays}</p>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
            <p className="text-[11px] text-[var(--text-muted)]">Écoutes qualifiées</p>
            <p className="text-lg font-mono font-semibold text-[var(--accent-text)] tabular-nums mt-0.5">{track.qualifiedPlays}</p>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
            <p className="text-[11px] text-[var(--text-muted)]">Favoris internes</p>
            <p className="text-lg font-mono font-semibold text-[var(--text-primary)] tabular-nums mt-0.5">{track.likesCount}</p>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
            <p className="text-[11px] text-[var(--text-muted)]">Éligibilité fonds</p>
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
              {track.fundEligible && track.rightsConfirmed ? 'Éligible DTI' : 'Non éligible'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => (isCurrent ? togglePlay() : playTrack(track))}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold transition-colors"
          >
            {isCurrent && isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            {isCurrent && isPlaying ? 'Mettre en pause' : 'Écouter sur DTI'}
          </button>
          <button
            type="button"
            onClick={handleLikeTrack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--text-primary)]"
          >
            <Heart className="w-4 h-4 text-[var(--accent-text)]" /> Favori
          </button>
          <button
            type="button"
            onClick={handleShareTrack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--text-primary)]"
          >
            <Share2 className="w-4 h-4" /> Partager
          </button>
          {youtubeVideoId && (
            <button
              type="button"
              onClick={() => setShowYoutubePlayer((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--accent-soft)] hover:bg-[var(--accent)] border border-[var(--accent-border)] text-xs font-semibold text-[var(--accent-text)] hover:text-white transition-colors"
            >
              <Video className="w-4 h-4" />
              {showYoutubePlayer ? 'Masquer le clip' : 'Regarder le clip YouTube'}
            </button>
          )}
          {track.externalUrl && (
            <a
              href={track.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--accent-text)]"
            >
              Lien externe <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={() => setShowReport((v) => !v)}
            className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[var(--text-muted)] hover:text-red-600 dark:hover:text-red-300"
          >
            <Flag className="w-3.5 h-3.5" /> Signaler
          </button>
        </div>

        {youtubeVideoId && showYoutubePlayer && (
          <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-[var(--border-subtle)]">
            <iframe
              src={getYoutubeEmbedUrl(youtubeVideoId)}
              title={track.title}
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          </div>
        )}

        {ownPlaylists.length > 0 && (
          <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-faint)]">
            <ListPlus className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <select
              value={selectedPlaylistId}
              onChange={(e) => setSelectedPlaylistId(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="">Ajouter à une de mes playlists...</option>
              {ownPlaylists.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddToPlaylist}
              disabled={!selectedPlaylistId}
              className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-40"
            >
              Ajouter
            </button>
          </div>
        )}

        {showReport && (
          <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-red-500/20 space-y-2">
            <input
              type="text"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Motif du signalement (droits d’auteur, contenu inapproprié)..."
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            />
            <button type="button" onClick={handleReport} className="px-3 py-1.5 rounded-lg bg-[#DC2626] text-xs font-medium text-white">
              Envoyer le signalement
            </button>
          </div>
        )}

        {feedback && <p className="text-xs text-[var(--accent-text)]">{feedback}</p>}
      </div>
    </div>
  );
}
