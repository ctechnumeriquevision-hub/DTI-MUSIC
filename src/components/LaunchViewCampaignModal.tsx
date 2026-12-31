import React, { useEffect, useState } from 'react';
import { Loader2, Video, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import { launchVideoViewCampaign } from '../lib/viewCampaigns';
import { VideoViewCampaign } from '../types/dti';

export interface InitialClipDraft {
  youtubeId: string;
  originalUrl: string;
  title: string;
  thumbnailUrl?: string;
}

interface LaunchViewCampaignModalProps {
  open: boolean;
  viewPointsBalance: number;
  initialClip?: InitialClipDraft | null;
  recentClips?: InitialClipDraft[];
  onClose: () => void;
  onCreated: (campaign: VideoViewCampaign, newBalance: number) => void;
}

export function LaunchViewCampaignModal({
  open,
  viewPointsBalance,
  initialClip,
  recentClips = [],
  onClose,
  onCreated,
}: LaunchViewCampaignModalProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [targetViews, setTargetViews] = useState<number>(Math.max(1, Math.min(viewPointsBalance || 1, 2)));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setTargetViews(viewPointsBalance > 0 ? Math.min(viewPointsBalance, 2) : 0);
    if (initialClip) {
      setUrl(initialClip.originalUrl || `https://www.youtube.com/watch?v=${initialClip.youtubeId}`);
      setTitle(initialClip.title || '');
      setThumbnailUrl(getYoutubeThumbnailUrl(initialClip.youtubeId, initialClip.thumbnailUrl));
    } else {
      setUrl('');
      setTitle('');
      setThumbnailUrl('');
    }
  }, [open, initialClip, viewPointsBalance]);

  const ytId = extractYoutubeVideoId(url);

  useEffect(() => {
    if (!open || !ytId) return;
    const canonical = `https://www.youtube.com/watch?v=${ytId}`;
    setThumbnailUrl((prev) => prev || getYoutubeThumbnailUrl(ytId));

    let cancelled = false;
    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { title?: string; thumbnail_url?: string } | null) => {
        if (cancelled || !data) return;
        if (data.title) {
          setTitle((prev) => (prev.trim() ? prev : data.title || ''));
        }
        setThumbnailUrl(getYoutubeThumbnailUrl(ytId, data.thumbnail_url));
      })
      .catch(() => {
        // deterministic fallback thumbnail already set
      });

    return () => {
      cancelled = true;
    };
  }, [open, ytId]);

  if (!open) return null;

  const canLaunch = viewPointsBalance > 0;

  const handleSubmitCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) {
      onClose();
      setAuthModalOpen(true);
      return;
    }
    if (!isVerifiedMember) {
      setError('Compte non vérifié.');
      return;
    }
    if (!canLaunch) {
      setError('Gagnez d’abord au moins 1 point en regardant un clip.');
      return;
    }
    if (!ytId) {
      setError('Lien YouTube invalide.');
      return;
    }

    const viewsInt = Math.floor(targetViews);
    if (viewsInt < 1 || viewsInt > viewPointsBalance) {
      setError(`Choisissez entre 1 et ${viewPointsBalance} vue${viewPointsBalance > 1 ? 's' : ''}.`);
      return;
    }

    const canonical = `https://www.youtube.com/watch?v=${ytId}`;
    const thumb = getYoutubeThumbnailUrl(ytId, thumbnailUrl);

    setSubmitting(true);
    setError('');
    try {
      const { campaign, newBalance } = await launchVideoViewCampaign({
        uid: firebaseUser.uid,
        artistName: profile.stageName || profile.displayName,
        youtubeId: ytId,
        originalUrl: canonical,
        title: title.trim() || 'Mon clip YouTube',
        thumbnailUrl: thumb,
        targetViews: viewsInt,
      });
      setUrl('');
      setTitle('');
      setThumbnailUrl('');
      onCreated(campaign, newBalance);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du lancement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <form
        onSubmit={handleSubmitCampaign}
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Video className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
              Lancer une campagne de vues
            </h2>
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

        {/* Compact balance bar */}
        <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--text-muted)]">1 point = 1 vue réelle</span>
          <span className="inline-flex items-baseline gap-1 font-mono tabular-nums text-sm font-bold text-[var(--text-primary)] shrink-0">
            <span>{viewPointsBalance}</span>
            <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)]">
              {viewPointsBalance > 1 ? 'PTS' : 'PT'}
            </span>
          </span>
        </div>

        {!canLaunch && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
            Solde insuffisant. Regardez un clip pendant 55s avec votre compte Google pour gagner des points.
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {canLaunch && recentClips.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[var(--text-muted)]">
              Relancer un de vos clips (ou coller un autre lien)
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {recentClips.slice(0, 6).map((clip) => {
                const selected = ytId === clip.youtubeId;
                return (
                  <button
                    key={clip.youtubeId}
                    type="button"
                    onClick={() => {
                      setUrl(clip.originalUrl || `https://www.youtube.com/watch?v=${clip.youtubeId}`);
                      setTitle(clip.title || '');
                      setThumbnailUrl(getYoutubeThumbnailUrl(clip.youtubeId, clip.thumbnailUrl));
                    }}
                    className={`flex items-center gap-2 p-1.5 pr-2.5 rounded-xl border text-left shrink-0 max-w-[210px] transition-colors ${
                      selected
                        ? 'bg-[var(--accent)]/12 border-[var(--accent)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <img
                      src={getYoutubeThumbnailUrl(clip.youtubeId, clip.thumbnailUrl)}
                      alt={clip.title}
                      referrerPolicy="no-referrer"
                      className="w-12 h-8 rounded-lg object-cover shrink-0"
                    />
                    <span className="text-[11px] font-medium line-clamp-2 leading-tight">{clip.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 1. Lien YouTube */}
        <div>
          <label htmlFor="dti-camp-url" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Lien YouTube *
          </label>
          <input
            id="dti-camp-url"
            type="url"
            required
            disabled={!canLaunch}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50"
          />
        </div>

        {ytId && (
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <img
              src={thumbnailUrl || getYoutubeThumbnailUrl(ytId)}
              alt="Aperçu du clip"
              referrerPolicy="no-referrer"
              className="w-24 h-14 object-cover rounded-lg border border-[var(--border-subtle)] shrink-0"
            />
            <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Clip prêt pour la campagne
            </span>
          </div>
        )}

        {/* 2. Titre du clip */}
        <div>
          <label htmlFor="dti-camp-title" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Titre du clip *
          </label>
          <input
            id="dti-camp-title"
            type="text"
            required
            disabled={!canLaunch}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex : Mon clip officiel"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50"
          />
        </div>

        {/* 3. Nombre de vues */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="dti-camp-views" className="text-[var(--text-muted)] font-medium">
              Vues souhaitées (max. {viewPointsBalance}) *
            </label>
            <span className="font-mono tabular-nums text-[var(--accent-text)] font-semibold">
              {targetViews} pt{targetViews > 1 ? 's' : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="dti-camp-views"
              type="number"
              disabled={!canLaunch}
              min={1}
              max={Math.max(1, viewPointsBalance)}
              value={targetViews}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                if (Number.isNaN(n)) setTargetViews(1);
                else setTargetViews(Math.max(1, Math.min(viewPointsBalance, n)));
              }}
              className="w-24 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50"
            />
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 5, viewPointsBalance]
                .filter((v, idx, arr) => v >= 1 && v <= viewPointsBalance && arr.indexOf(v) === idx)
                .map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!canLaunch}
                    onClick={() => setTargetViews(preset)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      targetViews === preset
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset === viewPointsBalance && preset > 1 ? `Tout (${preset})` : preset}
                  </button>
                ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--border-faint)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--text-primary)]"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={submitting || !canLaunch || !ytId}
            className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Publier la campagne
          </button>
        </div>
      </form>
    </div>
  );
}
