import React, { useEffect, useRef, useState } from 'react';
import { Check, CheckCircle2, Clock, ExternalLink, Pause, Share2, ShieldCheck, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getYoutubeEmbedUrl } from '../lib/youtube';
import {
  hasUserClaimedVideoReward,
  hasUserViewedCampaign,
  recordQualifiedYoutubeView,
  REQUIRED_WATCH_SECONDS,
  WatchCompletionResult,
} from '../lib/viewCampaigns';

export interface WatchableYoutubeItem {
  id: string;
  youtubeId: string;
  title: string;
  artistId: string;
  artistName: string;
  originalUrl: string;
  campaignId?: string;
  completedViews?: number;
  targetViews?: number;
}

interface YoutubeWatchModalProps {
  item: WatchableYoutubeItem | null;
  onClose: () => void;
  onSelectArtist: (uid: string) => void;
  onRewarded?: (item: WatchableYoutubeItem, result: WatchCompletionResult) => void;
}

interface YTPlayerInstance {
  destroy?: () => void;
  getPlayerState?: () => number;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          width?: string | number;
          height?: string | number;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: () => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<boolean> | null = null;

function loadYoutubeIframeApi(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.YT?.Player) return Promise.resolve(true);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<boolean>((resolve) => {
    const timeout = window.setTimeout(() => resolve(false), 2500);
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (typeof prevCallback === 'function') prevCallback();
      resolve(Boolean(window.YT?.Player));
    };

    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        resolve(false);
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function YoutubeWatchModal({ item, onClose, onSelectArtist, onRewarded }: YoutubeWatchModalProps) {
  const { firebaseUser, isVerifiedMember, setAuthModalOpen } = useAuth();
  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const submittedRef = useRef(false);
  const watchedMsRef = useRef(0);
  const lastTickRef = useRef<number>(Date.now());
  const isPlayingRef = useRef(true);
  const alreadyClaimedRef = useRef(false);
  const onRewardedRef = useRef(onRewarded);
  onRewardedRef.current = onRewarded;

  const [useFallbackIframe, setUseFallbackIframe] = useState(false);
  const [watchedSeconds, setWatchedSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rewardState, setRewardState] = useState<
    | { kind: 'checking' }
    | { kind: 'counting' }
    | { kind: 'submitting' }
    | { kind: 'earned'; result: WatchCompletionResult }
    | { kind: 'already' }
    | { kind: 'own' }
    | { kind: 'guest' }
    | { kind: 'error'; message: string }
  >({ kind: 'checking' });

  const itemId = item?.id || '';
  const youtubeId = item?.youtubeId || '';
  const artistId = item?.artistId || '';
  const campaignId = item?.campaignId;
  const uid = firebaseUser?.uid || null;
  const isOwnClip = Boolean(uid && artistId && uid === artistId);

  // Reset state and run anti-fraud pre-check (already claimed for this video?)
  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    submittedRef.current = false;
    alreadyClaimedRef.current = false;
    watchedMsRef.current = 0;
    lastTickRef.current = Date.now();
    isPlayingRef.current = true;
    setWatchedSeconds(0);
    setIsPaused(false);
    setIsTabHidden(document.visibilityState !== 'visible');
    setUseFallbackIframe(false);
    setCopied(false);

    if (!uid) {
      setRewardState({ kind: 'guest' });
      return;
    }
    if (uid === artistId) {
      setRewardState({ kind: 'own' });
      return;
    }

    setRewardState({ kind: 'checking' });
    Promise.all([
      hasUserClaimedVideoReward(uid, youtubeId),
      campaignId ? hasUserViewedCampaign(uid, campaignId) : Promise.resolve(true),
    ]).then(([claimedReward, alreadyViewedCampaign]) => {
      if (cancelled) return;
      if (claimedReward && (!campaignId || alreadyViewedCampaign)) {
        alreadyClaimedRef.current = true;
        submittedRef.current = true;
        setRewardState({ kind: 'already' });
      } else {
        setRewardState({ kind: 'counting' });
        lastTickRef.current = Date.now();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [itemId, youtubeId, uid, artistId, campaignId, item]);

  // Listen to tab visibility for strict anti-fraud pause
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState !== 'visible';
      setIsTabHidden(hidden);
      lastTickRef.current = Date.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const triggerCompletion = async (reason: 'WATCH_40S' | 'VIDEO_ENDED', currentItem: WatchableYoutubeItem) => {
    if (submittedRef.current || alreadyClaimedRef.current) return;
    if (!uid || !isVerifiedMember) {
      setRewardState({ kind: 'guest' });
      return;
    }
    if (uid === currentItem.artistId) {
      setRewardState({ kind: 'own' });
      return;
    }
    submittedRef.current = true;
    setRewardState({ kind: 'submitting' });
    const actualSec = Math.max(1, Math.round(watchedMsRef.current / 1000));
    try {
      const result = await recordQualifiedYoutubeView({
        uid,
        youtubeId: currentItem.youtubeId,
        artistId: currentItem.artistId,
        watchSeconds: reason === 'VIDEO_ENDED' ? actualSec : Math.max(REQUIRED_WATCH_SECONDS, actualSec),
        reason,
        campaignId: currentItem.campaignId,
      });

      if (result.isOwnClip) {
        setRewardState({ kind: 'own' });
      } else if (result.pointEarned || result.campaignViewCounted) {
        setRewardState({ kind: 'earned', result });
        onRewardedRef.current?.(currentItem, result);
      } else {
        alreadyClaimedRef.current = true;
        setRewardState({ kind: 'already' });
      }
    } catch (err) {
      console.error('Failed to award watch point:', err);
      submittedRef.current = false;
      setRewardState({
        kind: 'error',
        message: 'Erreur de validation du point. Réessayez dans quelques instants.',
      });
    }
  };

  // Mount YouTube IFrame API (with automatic fallback iframe if slow/blocked)
  useEffect(() => {
    if (!item || !youtubeId) return;
    let cancelled = false;

    void loadYoutubeIframeApi().then((ready) => {
      if (cancelled) return;
      if (!ready || !playerMountRef.current || !window.YT?.Player) {
        setUseFallbackIframe(true);
        isPlayingRef.current = true;
        setIsPaused(false);
        return;
      }

      try {
        playerMountRef.current.innerHTML = '';
        const hostEl = document.createElement('div');
        playerMountRef.current.appendChild(hostEl);

        playerRef.current = new window.YT.Player(hostEl, {
          videoId: youtubeId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (!cancelled) {
                isPlayingRef.current = true;
                setIsPaused(false);
                lastTickRef.current = Date.now();
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const YTState = window.YT?.PlayerState;
              const ENDED = YTState ? YTState.ENDED : 0;
              const PLAYING = YTState ? YTState.PLAYING : 1;
              const PAUSED = YTState ? YTState.PAUSED : 2;
              if (event.data === PLAYING) {
                isPlayingRef.current = true;
                setIsPaused(false);
                lastTickRef.current = Date.now();
              } else if (event.data === PAUSED) {
                isPlayingRef.current = false;
                setIsPaused(true);
              } else if (event.data === ENDED) {
                isPlayingRef.current = false;
                watchedMsRef.current = Math.max(watchedMsRef.current, 1000);
                setWatchedSeconds(REQUIRED_WATCH_SECONDS);
                void triggerCompletion('VIDEO_ENDED', item);
              }
            },
            onError: () => {
              if (!cancelled) {
                setUseFallbackIframe(true);
              }
            },
          },
        });
      } catch {
        setUseFallbackIframe(true);
      }
    });

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy?.();
      } catch {
        // ignore destroy errors
      }
      playerRef.current = null;
    };
  }, [itemId, youtubeId]);

  // Real-time anti-fraud countdown timer (clamped Date.now delta <= 1500ms, active tab & playing only)
  useEffect(() => {
    if (!item || !uid || isOwnClip) return;
    lastTickRef.current = Date.now();

    const timer = window.setInterval(() => {
      const now = Date.now();
      const rawDelta = now - lastTickRef.current;
      lastTickRef.current = now;

      if (submittedRef.current || alreadyClaimedRef.current) return;
      if (document.visibilityState !== 'visible') return;
      if (!useFallbackIframe && !isPlayingRef.current) return;

      // Anti-fraud: cap each tick delta so accelerated timers / throttled tabs cannot spoof 40s instantly
      const safeDelta = Math.max(0, Math.min(rawDelta, 1500));
      watchedMsRef.current += safeDelta;
      const wholeSec = Math.min(REQUIRED_WATCH_SECONDS, Math.floor(watchedMsRef.current / 1000));
      setWatchedSeconds(wholeSec);

      if (wholeSec >= REQUIRED_WATCH_SECONDS) {
        void triggerCompletion('WATCH_40S', item);
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [itemId, uid, isOwnClip, useFallbackIframe, item]);

  if (!item) return null;

  const progressPct = Math.min(100, Math.round((watchedSeconds / REQUIRED_WATCH_SECONDS) * 100));
  const remainingSec = Math.max(0, REQUIRED_WATCH_SECONDS - watchedSeconds);
  const timerActive = rewardState.kind === 'counting' && !isTabHidden && (useFallbackIframe || !isPaused);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl">
        {/* Header with live countdown indicator */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <p className="text-[11px] text-[var(--accent-text)] truncate">
              {item.campaignId ? 'Campagne de visionnage YouTube' : 'Clip YouTube intégré'}
            </p>
            <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{item.title}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {rewardState.kind === 'counting' && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums font-semibold ${
                  timerActive
                    ? 'bg-[var(--bg-canvas)] border-[var(--accent-border)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{formatCountdown(remainingSec)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Video Container */}
        <div className="relative aspect-video bg-black w-full">
          {useFallbackIframe ? (
            <iframe
              src={getYoutubeEmbedUrl(item.youtubeId)}
              title={item.title}
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : (
            <div ref={playerMountRef} className="w-full h-full [&>iframe]:w-full [&>iframe]:h-full" />
          )}

          {/* Minimal floating countdown badge over video corner */}
          {rewardState.kind === 'counting' && (
            <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/80 border border-white/15 text-white text-[11px] font-mono tabular-nums flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${timerActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}
              />
              <span>{timerActive ? `${formatCountdown(remainingSec)} restant` : 'En pause'}</span>
            </div>
          )}
        </div>

        {/* Watch Progress & Anti-Fraud Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 space-y-2">
          {rewardState.kind === 'guest' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">
                Connectez-vous pour activer le compte à rebours et gagner 1 point après 40 secondes.
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setAuthModalOpen(true);
                }}
                className="px-3 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold shrink-0"
              >
                Se connecter
              </button>
            </div>
          )}

          {rewardState.kind === 'own' && (
            <p className="text-xs text-[var(--text-muted)]">
              Votre propre clip ne rapporte pas de points. Visionnez les clips d’autres artistes pour cumuler des points.
            </p>
          )}

          {rewardState.kind === 'checking' && (
            <p className="text-xs text-[var(--text-muted)]">Vérification de l’éligibilité anti-fraude...</p>
          )}

          {(rewardState.kind === 'counting' || rewardState.kind === 'submitting') && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-medium">
                  {isTabHidden ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-500" />
                      Onglet inactif — le compte à rebours reprend dès votre retour
                    </>
                  ) : isPaused && !useFallbackIframe ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-500" />
                      Lecture en pause — relancez la vidéo pour continuer
                    </>
                  ) : rewardState.kind === 'submitting' ? (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[var(--accent-text)] animate-spin" />
                      Validation sécurisée du point...
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      {formatCountdown(remainingSec)} avant validation de +1 point
                    </>
                  )}
                </span>
                <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                  {watchedSeconds}s / {REQUIRED_WATCH_SECONDS}s
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                Protection anti-fraude active · 1 point maximum par vidéo unique
              </p>
            </div>
          )}

          {rewardState.kind === 'earned' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {rewardState.result.pointEarned
                  ? '+1 point ajouté à votre solde en temps réel.'
                  : 'Vue de campagne enregistrée.'}
                {rewardState.result.campaignCompletedNow &&
                  ' Objectif atteint : la campagne est maintenant terminée.'}
              </span>
              {typeof rewardState.result.newBalance === 'number' && (
                <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                  Solde : {rewardState.result.newBalance} {rewardState.result.newBalance > 1 ? 'PTS' : 'PT'}
                </span>
              )}
            </div>
          )}

          {rewardState.kind === 'already' && (
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>
                Point déjà validé pour cette vidéo. Pour éviter les abus, chaque vidéo ne rapporte qu’un seul point par compte.
              </span>
            </div>
          )}

          {rewardState.kind === 'error' && (
            <p className="text-xs text-red-600 dark:text-red-400">{rewardState.message}</p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 bg-[var(--bg-surface)]">
          <button
            type="button"
            onClick={() => {
              const aid = item.artistId;
              onClose();
              onSelectArtist(aid);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors"
          >
            <Users className="w-3.5 h-3.5" />
            Soutenir {item.artistName}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(item.originalUrl);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" /> Lien copié
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" /> Partager
                </>
              )}
            </button>
            <a
              href={item.originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--accent-text)]"
            >
              YouTube <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
