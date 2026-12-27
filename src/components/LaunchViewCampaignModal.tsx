import React, { useEffect, useState } from 'react';
import { Loader2, Video, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import { launchVideoViewCampaign } from '../lib/viewCampaigns';
import { VideoViewCampaign } from '../types/dti';

interface LaunchViewCampaignModalProps {
  open: boolean;
  viewPointsBalance: number;
  onClose: () => void;
  onCreated: (campaign: VideoViewCampaign, newBalance: number) => void;
}

interface PreviewData {
  youtubeId: string;
  originalUrl: string;
  title: string;
  thumbnailUrl: string;
}

export function LaunchViewCampaignModal({
  open,
  viewPointsBalance,
  onClose,
  onCreated,
}: LaunchViewCampaignModalProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();
  const [url, setUrl] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [targetViews, setTargetViews] = useState<number>(Math.max(1, Math.min(viewPointsBalance || 1, 5)));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setTargetViews(viewPointsBalance > 0 ? Math.min(viewPointsBalance, 5) : 0);
  }, [open, viewPointsBalance]);

  if (!open) return null;

  const canLaunch = viewPointsBalance > 0;

  const handlePreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPreview(null);

    const ytId = extractYoutubeVideoId(url);
    if (!ytId) {
      setError('Veuillez coller un lien YouTube valide (youtube.com/watch?v=..., youtu.be/..., ou Shorts).');
      return;
    }

    setLoadingPreview(true);
    const canonical = `https://www.youtube.com/watch?v=${ytId}`;
    try {
      const resp = await fetch('/api/youtube/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: canonical }),
      }).catch(() => null);

      if (resp && resp.ok && resp.headers.get('content-type')?.includes('application/json')) {
        const data = (await resp.json()) as { title?: string; thumbnailUrl?: string };
        const nextPreview: PreviewData = {
          youtubeId: ytId,
          originalUrl: canonical,
          title: data.title || 'Mon clip YouTube',
          thumbnailUrl: getYoutubeThumbnailUrl(ytId, data.thumbnailUrl),
        };
        setPreview(nextPreview);
        setCustomTitle(nextPreview.title);
        return;
      }

      const fallbackPreview: PreviewData = {
        youtubeId: ytId,
        originalUrl: canonical,
        title: 'Mon clip YouTube',
        thumbnailUrl: getYoutubeThumbnailUrl(ytId),
      };
      setPreview(fallbackPreview);
      setCustomTitle(fallbackPreview.title);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSubmitCampaign = async () => {
    if (!firebaseUser || !profile) {
      onClose();
      setAuthModalOpen(true);
      return;
    }
    if (!isVerifiedMember) {
      setError('Veuillez vérifier votre compte avant de lancer une campagne.');
      return;
    }
    if (!canLaunch) {
      setError('Vous devez avoir au moins 1 point de visionnage pour lancer une campagne.');
      return;
    }
    if (!preview) {
      setError('Vérifiez d’abord votre lien YouTube.');
      return;
    }

    const viewsInt = Math.floor(targetViews);
    if (viewsInt < 1 || viewsInt > viewPointsBalance) {
      setError(`Choisissez entre 1 et ${viewPointsBalance} vue${viewPointsBalance > 1 ? 's' : ''}.`);
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const { campaign, newBalance } = await launchVideoViewCampaign({
        uid: firebaseUser.uid,
        artistName: profile.stageName || profile.displayName,
        youtubeId: preview.youtubeId,
        originalUrl: preview.originalUrl,
        title: customTitle.trim() || preview.title,
        thumbnailUrl: preview.thumbnailUrl,
        targetViews: viewsInt,
      });
      setUrl('');
      setPreview(null);
      setCustomTitle('');
      onCreated(campaign, newBalance);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du lancement de la campagne.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Video className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
              Lancer une campagne de visionnage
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

        {/* Wallet Summary */}
        <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--text-muted)]">
            1 point de visionnage = 1 vue garantie (min. 40s ou fin du clip)
          </span>
          <span className="inline-flex items-baseline gap-1 font-mono tabular-nums text-sm font-bold text-[var(--text-primary)] shrink-0">
            <span>{viewPointsBalance}</span>
            <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)]">
              {viewPointsBalance > 1 ? 'PTS' : 'PT'}
            </span>
          </span>
        </div>

        {!canLaunch && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
            Vous n’avez aucun point de visionnage pour le moment. Regardez au moins un clip d’un autre artiste pendant 40 secondes (ou jusqu’à la fin) pour gagner automatiquement votre premier point et lancer votre campagne.
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handlePreview} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            required
            disabled={!canLaunch}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!canLaunch || loadingPreview}
            className="px-4 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap shrink-0 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loadingPreview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Vérifier le lien
          </button>
        </form>

        {preview && canLaunch && (
          <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-4">
            <div className="flex items-start gap-3.5">
              <img
                src={preview.thumbnailUrl}
                alt={preview.title}
                referrerPolicy="no-referrer"
                className="w-28 h-20 object-cover rounded-lg border border-[var(--border-subtle)] shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <label htmlFor="dti-camp-title" className="block text-[11px] text-[var(--text-muted)]">
                  Titre du clip
                </label>
                <input
                  id="dti-camp-title"
                  type="text"
                  maxLength={200}
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="dti-camp-views" className="text-[var(--text-primary)] font-medium">
                  Nombre de vues souhaitées (max. {viewPointsBalance})
                </label>
                <span className="font-mono tabular-nums text-[var(--accent-text)] font-semibold">
                  Coût : {targetViews} pt{targetViews > 1 ? 's' : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="dti-camp-views"
                  type="number"
                  min={1}
                  max={viewPointsBalance}
                  value={targetViews}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    if (Number.isNaN(n)) setTargetViews(1);
                    else setTargetViews(Math.max(1, Math.min(viewPointsBalance, n)));
                  }}
                  className="w-24 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm font-mono tabular-nums text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[1, 5, 10, viewPointsBalance]
                    .filter((v, idx, arr) => v >= 1 && v <= viewPointsBalance && arr.indexOf(v) === idx)
                    .map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTargetViews(preset)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          targetViews === preset
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {preset === viewPointsBalance && preset > 1 ? `Tout (${preset})` : preset}
                      </button>
                    ))}
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Dès que {targetViews} utilisateur{targetViews > 1 ? 's' : ''} auront regardé votre clip, la campagne se terminera et disparaîtra automatiquement du fil de visionnage.
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-[var(--border-faint)]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--text-primary)]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={submitting || !canLaunch}
                onClick={handleSubmitCampaign}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Lancer la campagne ({targetViews} pt{targetViews > 1 ? 's' : ''})
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
