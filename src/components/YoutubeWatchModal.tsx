import React, { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { Check, CheckCircle2, Clock, ExternalLink, Pause, Play, Share2, ShieldCheck, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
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
  getCurrentTime?: () => number;
  getDuration?: () => number;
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
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: () => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        UNSTARTED: number;
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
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
    const timeout = window.setTimeout(() => resolve(false), 8000);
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
        ytApiPromise = null;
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

type PlaybackPhase = 'waiting' | 'playing' | 'paused' | 'buffering' | 'ended';

export function YoutubeWatchModal({ item, onClose, onSelectArtist, onRewarded }: YoutubeWatchModalProps) {
  const { firebaseUser, isVerifiedMember, hasGoogleAccount, linkGoogleAccount, signInWithGoogle, setAuthModalOpen } = useAuth();
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [googleLinkError, setGoogleLinkError] = useState('');
  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const submittedRef = useRef(false);
  const watchedMsRef = useRef(0);
  const lastVideoTimeRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(Date.now());
  const playbackPhaseRef = useRef<PlaybackPhase>('waiting');
  const alreadyClaimedRef = useRef(false);
  const onRewardedRef = useRef(onRewarded);
  onRewardedRef.current = onRewarded;

  const [apiUnavailable, setApiUnavailable] = useState(false);
  const [watchedSeconds, setWatchedSeconds] = useState(0);
  const [playbackPhase, setPlaybackPhase] = useState<PlaybackPhase>('waiting');
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [seekWarning, setSeekWarning] = useState('');
  const [copied, setCopied] = useState(false);
  const [alreadyEarnedVideoPoint, setAlreadyEarnedVideoPoint] = useState(false);
  const [liveCampaign, setLiveCampaign] = useState<{
    completedViews: number;
    targetViews: number;
    status: 'ACTIVE' | 'COMPLETED';
  } | null>(null);
  const autoCloseTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [rewardState, setRewardState] = useState<
    | { kind: 'checking' }
    | { kind: 'counting' }
    | { kind: 'submitting' }
    | { kind: 'earned'; result: WatchCompletionResult }
    | { kind: 'campaign_completed' }
    | { kind: 'already' }
    | { kind: 'own' }
    | { kind: 'guest' }
    | { kind: 'needs_google' }
    | { kind: 'error'; message: string }
  >({ kind: 'checking' });

  const itemId = item?.id || '';
  const youtubeId = item?.youtubeId || '';
  const artistId = item?.artistId || '';
  const campaignId = item?.campaignId;
  const uid = firebaseUser?.uid || null;
  const isOwnClip = Boolean(uid && artistId && uid === artistId);

  const scheduleAutoClose = (delayMs = 1800) => {
    if (autoCloseTimerRef.current !== null) {
      window.clearTimeout(autoCloseTimerRef.current);
    }
    autoCloseTimerRef.current = window.setTimeout(() => {
      autoCloseTimerRef.current = null;
      onCloseRef.current();
    }, delayMs);
  };

  const setPhase = (next: PlaybackPhase) => {
    playbackPhaseRef.current = next;
    setPlaybackPhase(next);
  };

  // Real-time campaign completion listener: immediately stops & auto-closes if goal is reached
  useEffect(() => {
    if (!item || !campaignId) {
      setLiveCampaign(null);
      return;
    }
    setLiveCampaign(
      typeof item.targetViews === 'number'
        ? {
            completedViews: item.completedViews ?? 0,
            targetViews: item.targetViews,
            status: (item.completedViews ?? 0) >= item.targetViews ? 'COMPLETED' : 'ACTIVE',
          }
        : null
    );

    const unsub = onSnapshot(
      doc(db, 'videoViewCampaigns', campaignId),
      (snap) => {
        if (!snap.exists()) {
          setLiveCampaign(null);
          if (!submittedRef.current) {
            submittedRef.current = true;
            alreadyClaimedRef.current = true;
            setRewardState({ kind: 'campaign_completed' });
            scheduleAutoClose(1600);
          }
          return;
        }
        const data = snap.data() as { completedViews?: number; targetViews?: number; status?: 'ACTIVE' | 'COMPLETED' };
        const completed = Number(data.completedViews) || 0;
        const target = Math.max(1, Number(data.targetViews) || 1);
        const status: 'ACTIVE' | 'COMPLETED' = data.status === 'COMPLETED' || completed >= target ? 'COMPLETED' : 'ACTIVE';
        setLiveCampaign({ completedViews: completed, targetViews: target, status });

        if (status !== 'ACTIVE' || completed >= target) {
          if (!submittedRef.current) {
            submittedRef.current = true;
            alreadyClaimedRef.current = true;
            setRewardState({ kind: 'campaign_completed' });
            scheduleAutoClose(1800);
          }
        }
      },
      (err) => {
        console.error('Failed to sync campaign inside modal:', err);
      }
    );

    return () => {
      unsub();
    };
  }, [itemId, campaignId]);

  // Cleanup auto-close timer on unmount or item switch
  useEffect(() => {
    return () => {
      if (autoCloseTimerRef.current !== null) {
        window.clearTimeout(autoCloseTimerRef.current);
        autoCloseTimerRef.current = null;
      }
    };
  }, [itemId, campaignId]);

  // Reset state and run anti-fraud pre-check (already claimed for this video?)
  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    if (autoCloseTimerRef.current !== null) {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    submittedRef.current = false;
    alreadyClaimedRef.current = false;
    watchedMsRef.current = 0;
    lastVideoTimeRef.current = null;
    lastTickRef.current = Date.now();
    setPhase('waiting');
    setWatchedSeconds(0);
    setIsTabHidden(document.visibilityState !== 'visible');
    setApiUnavailable(false);
    setSeekWarning('');
    setGoogleLinkError('');
    setCopied(false);
    setAlreadyEarnedVideoPoint(false);

    if (!uid) {
      setRewardState({ kind: 'guest' });
      return;
    }
    if (!hasGoogleAccount) {
      setRewardState({ kind: 'needs_google' });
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
      setAlreadyEarnedVideoPoint(claimedReward);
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
  }, [itemId, youtubeId, uid, artistId, campaignId, hasGoogleAccount]);

  // Listen to tab visibility for strict anti-fraud pause
  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.visibilityState !== 'visible';
      setIsTabHidden(hidden);
      lastTickRef.current = Date.now();
      if (hidden) {
        lastVideoTimeRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const triggerCompletion = async (reason: 'WATCH_55S' | 'VIDEO_ENDED', currentItem: WatchableYoutubeItem) => {
    if (submittedRef.current || alreadyClaimedRef.current) return;
    if (!uid || !isVerifiedMember) {
      setRewardState({ kind: 'guest' });
      return;
    }
    if (!hasGoogleAccount) {
      setRewardState({ kind: 'needs_google' });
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
        if (result.campaignCompletedNow) {
          scheduleAutoClose(1800);
        }
      } else if (result.campaignCompletedNow) {
        alreadyClaimedRef.current = true;
        setRewardState({ kind: 'campaign_completed' });
        onRewardedRef.current?.(currentItem, result);
        scheduleAutoClose(1800);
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

  // Mount official YouTube IFrame API (NEVER auto-count without real playback events)
  useEffect(() => {
    if (!item || !youtubeId) return;
    let cancelled = false;

    void loadYoutubeIframeApi().then((ready) => {
      if (cancelled) return;
      if (!ready || !playerMountRef.current || !window.YT?.Player) {
        setApiUnavailable(true);
        setPhase('paused');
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
            autoplay: 0,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              // Never assume playback has started onReady — wait for PLAYING event
              const YTState = window.YT?.PlayerState;
              const currentState = event.target?.getPlayerState?.();
              if (currentState === (YTState ? YTState.PLAYING : 1)) {
                setPhase('playing');
                lastVideoTimeRef.current = event.target?.getCurrentTime?.() ?? null;
              } else {
                setPhase('waiting');
                lastVideoTimeRef.current = null;
              }
              lastTickRef.current = Date.now();
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const YTState = window.YT?.PlayerState;
              const ENDED = YTState ? YTState.ENDED : 0;
              const PLAYING = YTState ? YTState.PLAYING : 1;
              const PAUSED = YTState ? YTState.PAUSED : 2;
              const BUFFERING = YTState ? YTState.BUFFERING : 3;

              if (event.data === PLAYING) {
                setPhase('playing');
                setSeekWarning('');
                const ct = event.target?.getCurrentTime?.();
                lastVideoTimeRef.current = typeof ct === 'number' ? ct : null;
                lastTickRef.current = Date.now();
              } else if (event.data === PAUSED) {
                setPhase('paused');
                lastVideoTimeRef.current = null;
              } else if (event.data === BUFFERING) {
                setPhase('buffering');
                lastVideoTimeRef.current = null;
              } else if (event.data === ENDED) {
                setPhase('ended');
                lastVideoTimeRef.current = null;
                // Anti-fraud: prevent skipping straight to the end to trigger ENDED without watching
                const duration = event.target?.getDuration?.() ?? 0;
                const watchedSec = watchedMsRef.current / 1000;
                const minRequiredForEnd =
                  duration > 0 ? Math.min(REQUIRED_WATCH_SECONDS, Math.max(5, Math.floor(duration * 0.8))) : REQUIRED_WATCH_SECONDS;

                if (watchedSec >= minRequiredForEnd) {
                  setWatchedSeconds(REQUIRED_WATCH_SECONDS);
                  void triggerCompletion('VIDEO_ENDED', item);
                } else {
                  setSeekWarning(
                    'Avance rapide détectée : regardez réellement la vidéo (min. 55s ou 80% d’un clip court) pour valider le point.'
                  );
                }
              } else {
                setPhase('waiting');
                lastVideoTimeRef.current = null;
              }
            },
            onError: () => {
              if (!cancelled) {
                setApiUnavailable(true);
                setPhase('paused');
              }
            },
          },
        });
      } catch {
        setApiUnavailable(true);
        setPhase('paused');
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

  // Strict real-playback countdown timer:
  // ONLY counts when tab is visible AND YT player reports PLAYING AND video currentTime is truly advancing
  useEffect(() => {
    if (!item || !uid || !hasGoogleAccount || isOwnClip || apiUnavailable) return;
    lastTickRef.current = Date.now();

    const timer = window.setInterval(() => {
      const now = Date.now();
      const rawWallDelta = now - lastTickRef.current;
      lastTickRef.current = now;

      if (submittedRef.current || alreadyClaimedRef.current) return;
      if (document.visibilityState !== 'visible') return;

      const player = playerRef.current;
      if (!player || typeof player.getPlayerState !== 'function') return;

      const PLAYING = window.YT?.PlayerState ? window.YT.PlayerState.PLAYING : 1;
      const state = player.getPlayerState();
      if (state !== PLAYING) {
        if (state === 2 && playbackPhaseRef.current !== 'paused') setPhase('paused');
        else if (state === 3 && playbackPhaseRef.current !== 'buffering') setPhase('buffering');
        lastVideoTimeRef.current = null;
        return;
      }

      if (playbackPhaseRef.current !== 'playing') {
        setPhase('playing');
      }

      // Verify the actual video playback position advanced (rejects frozen/stalled frames & seek jumps)
      if (typeof player.getCurrentTime === 'function') {
        const currentTime = player.getCurrentTime();
        if (typeof currentTime === 'number' && Number.isFinite(currentTime)) {
          if (lastVideoTimeRef.current === null) {
            lastVideoTimeRef.current = currentTime;
            return;
          }
          const videoDeltaSec = currentTime - lastVideoTimeRef.current;
          lastVideoTimeRef.current = currentTime;

          // Ignore if video did not advance (paused/stalled) or user jumped forward/backward on seekbar
          if (videoDeltaSec <= 0.05 || videoDeltaSec > 2.5) {
            return;
          }

          // Count strictly the real played time (capped at 1.5s per tick)
          const countedMs = Math.min(videoDeltaSec * 1000, Math.min(rawWallDelta, 1500));
          watchedMsRef.current += Math.max(0, countedMs);
        } else {
          return;
        }
      } else {
        return;
      }

      const wholeSec = Math.min(REQUIRED_WATCH_SECONDS, Math.floor(watchedMsRef.current / 1000));
      setWatchedSeconds(wholeSec);

      if (wholeSec >= REQUIRED_WATCH_SECONDS) {
        void triggerCompletion('WATCH_55S', item);
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [itemId, uid, hasGoogleAccount, isOwnClip, apiUnavailable, item]);

  if (!item) return null;

  const progressPct = Math.min(100, Math.round((watchedSeconds / REQUIRED_WATCH_SECONDS) * 100));
  const remainingSec = Math.max(0, REQUIRED_WATCH_SECONDS - watchedSeconds);
  const timerActive = rewardState.kind === 'counting' && !apiUnavailable && !isTabHidden && playbackPhase === 'playing';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl">
        {/* Header with live countdown indicator */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <p className="text-[11px] text-[var(--accent-text)] truncate">
              {item.campaignId
                ? `Campagne de visionnage YouTube${
                    liveCampaign ? ` · ${liveCampaign.completedViews}/${liveCampaign.targetViews} vues` : ''
                  }`
                : 'Clip YouTube intégré'}
            </p>
            <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">{item.title}</h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {rewardState.kind === 'counting' && !apiUnavailable && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono tabular-nums font-semibold ${
                  timerActive
                    ? 'bg-[var(--bg-canvas)] border-[var(--accent-border)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {timerActive ? <Clock className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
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
          {apiUnavailable ? (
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
          {rewardState.kind === 'counting' && !apiUnavailable && (
            <div className="pointer-events-none absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/80 border border-white/15 text-white text-[11px] font-mono tabular-nums flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${timerActive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}
              />
              <span>
                {timerActive
                  ? `${formatCountdown(remainingSec)} restant`
                  : isTabHidden
                    ? 'Onglet inactif'
                    : playbackPhase === 'waiting'
                      ? 'En attente de lecture'
                      : playbackPhase === 'buffering'
                        ? 'Chargement...'
                        : 'En pause'}
              </span>
            </div>
          )}
        </div>

        {/* Watch Progress & Anti-Fraud Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 space-y-2">
          {rewardState.kind === 'guest' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-muted)]">
                Connectez-vous avec votre compte Google (YouTube) pour activer le compteur de vues.
              </span>
              <button
                type="button"
                onClick={async () => {
                  setGoogleLinkError('');
                  setLinkingGoogle(true);
                  try {
                    await signInWithGoogle();
                  } catch {
                    onClose();
                    setAuthModalOpen(true);
                  } finally {
                    setLinkingGoogle(false);
                  }
                }}
                disabled={linkingGoogle}
                className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold shrink-0 disabled:opacity-60"
              >
                {linkingGoogle ? 'Connexion...' : 'Continuer avec Google'}
              </button>
            </div>
          )}

          {rewardState.kind === 'needs_google' && (
            <div className="space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  Compte Google requis pour compter cette vue YouTube et gagner +1 point.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={linkingGoogle}
                    onClick={async () => {
                      setGoogleLinkError('');
                      setLinkingGoogle(true);
                      try {
                        await linkGoogleAccount();
                      } catch (err) {
                        const code = (err as { code?: string })?.code || '';
                        if (code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use') {
                          setGoogleLinkError('Ce compte Google est déjà utilisé sur un autre profil. Cliquez sur « Utiliser ce compte Google ».');
                        } else {
                          setGoogleLinkError('Association Google annulée ou bloquée par le navigateur.');
                        }
                      } finally {
                        setLinkingGoogle(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold disabled:opacity-60"
                  >
                    {linkingGoogle ? 'Association...' : 'Associer mon compte Google'}
                  </button>
                  {googleLinkError && (
                    <button
                      type="button"
                      disabled={linkingGoogle}
                      onClick={async () => {
                        setGoogleLinkError('');
                        setLinkingGoogle(true);
                        try {
                          await signInWithGoogle();
                        } catch {
                          setGoogleLinkError('Impossible de basculer sur le compte Google.');
                        } finally {
                          setLinkingGoogle(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)]"
                    >
                      Utiliser ce compte Google
                    </button>
                  )}
                </div>
              </div>
              {googleLinkError && (
                <p className="text-[11px] text-red-600 dark:text-red-400">{googleLinkError}</p>
              )}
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

          {rewardState.kind === 'counting' && apiUnavailable && (
            <p className="text-xs text-amber-700 dark:text-amber-300 leading-relaxed">
              Le suivi automatique de lecture YouTube est indisponible (script bloqué ou réseau restreint). Pour éviter les abus, le compteur ne tourne pas sans contrôle réel de lecture.
            </p>
          )}

          {((rewardState.kind === 'counting' && !apiUnavailable) || rewardState.kind === 'submitting') && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-medium">
                  {rewardState.kind === 'submitting' ? (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[var(--accent-text)] animate-spin" />
                      Validation sécurisée du point...
                    </>
                  ) : isTabHidden ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-500" />
                      Onglet inactif — le compteur est en pause
                    </>
                  ) : playbackPhase === 'waiting' ? (
                    <>
                      <Play className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      Lancez la vidéo pour démarrer le compte à rebours
                    </>
                  ) : playbackPhase === 'buffering' ? (
                    <>
                      <Clock className="w-3.5 h-3.5 text-amber-500" />
                      Chargement de la vidéo — compteur en pause
                    </>
                  ) : playbackPhase === 'paused' ? (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-500" />
                      Vidéo en pause — relancez la lecture pour continuer
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      {alreadyEarnedVideoPoint
                        ? `${formatCountdown(remainingSec)} pour valider cette vue de campagne`
                        : `${formatCountdown(remainingSec)} avant validation de +1 point`}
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
              {seekWarning && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">{seekWarning}</p>
              )}
              <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                Compteur lié à la lecture réelle · 1 point max par vidéo unique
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
                  ' Objectif atteint : la campagne est terminée et disparaît automatiquement.'}
              </span>
              {typeof rewardState.result.newBalance === 'number' && (
                <span className="font-mono tabular-nums px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                  Solde : {rewardState.result.newBalance} {rewardState.result.newBalance > 1 ? 'PTS' : 'PT'}
                </span>
              )}
            </div>
          )}

          {rewardState.kind === 'campaign_completed' && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Objectif atteint : cette campagne vient d’être complétée et retirée automatiquement.</span>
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
          {uid ? (
            <>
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
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                setAuthModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors"
            >
              <Users className="w-3.5 h-3.5" />
              Rejoindre l’écosystème pour découvrir l’artiste
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
