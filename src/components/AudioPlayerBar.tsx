import { useState } from 'react';
import {
  ChevronUp,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import { usePlayer } from '../contexts/PlayerContext';
import { resolveAssetUrl } from '../lib/assets';

function formatSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function AudioPlayerBar() {
  const {
    queue,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    shuffle,
    repeatMode,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    clearPlayer,
  } = usePlayer();

  const [queueOpen, setQueueOpen] = useState(false);

  if (!currentTrack) return null;

  const safeDuration = duration > 0 ? duration : currentTrack.durationSec || 14;
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  return (
    <div className="relative shrink-0 z-30 bg-[var(--bg-player)] backdrop-blur-md border-t border-[var(--border-subtle)] md:pb-[env(safe-area-inset-bottom)]">
      {/* Slim mobile progress indicator */}
      <div className="md:hidden h-0.5 w-full bg-[var(--bg-subtle)]">
        <div
          className="h-full bg-[#DC2626] transition-[width] duration-150"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {queueOpen && (
        <div className="absolute bottom-full left-0 right-0 z-40 bg-[var(--bg-player)] backdrop-blur-md border-t border-b border-[var(--border-subtle)] shadow-2xl max-h-[55dvh] overflow-y-auto app-scroll-region">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-semibold text-[var(--text-primary)]">File d’écoute DTI ({queue.length})</h4>
              <button
                type="button"
                onClick={() => setQueueOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg"
                aria-label="Fermer la file d’écoute"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {queue.map((item) => {
                const active = item.id === currentTrack.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => playTrack(item)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left text-sm transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'hover:bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-3">
                      <span className="font-medium truncate text-[var(--text-primary)]">{item.title}</span>
                      <span className="text-xs text-[var(--text-muted)] truncate">{item.artistName}</span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0 ml-3">
                      {formatSec(item.durationSec)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="max-w-7xl mx-auto pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-6">
        {/* Track Info */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 md:flex-initial md:w-64">
          <div className="w-10 h-10 rounded-lg overflow-hidden bg-[var(--bg-canvas)] border border-[var(--border-subtle)] shrink-0">
            {currentTrack.coverUrl ? (
              <img
                src={resolveAssetUrl(currentTrack.coverUrl)}
                alt={currentTrack.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs font-semibold text-[var(--accent-text)]">
                DTI
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">{currentTrack.title}</p>
            <p className="text-[11px] sm:text-xs text-[var(--text-muted)] truncate">{currentTrack.artistName}</p>
          </div>
        </div>

        {/* Center Controls & Progress */}
        <div className="flex flex-col items-center gap-1 shrink-0 md:flex-1 md:max-w-xl">
          <div className="flex items-center gap-0.5 sm:gap-2.5">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Lecture aléatoire"
              className={`hidden sm:flex min-w-[36px] min-h-[36px] items-center justify-center rounded-lg transition-colors ${
                shuffle ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={prevTrack}
              aria-label="Piste précédente"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Lecture'}
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] text-white flex items-center justify-center transition-colors shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              aria-label="Piste suivante"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={cycleRepeat}
              aria-label="Mode répétition"
              className={`hidden sm:flex min-w-[36px] min-h-[36px] items-center justify-center rounded-lg transition-colors ${
                repeatMode !== 'OFF' ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {repeatMode === 'ONE' ? <Repeat1 className="w-4 h-4" /> : <Repeat className="w-4 h-4" />}
            </button>
          </div>

          <div className="hidden md:flex items-center gap-2.5 w-full">
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-9 text-right">
              {formatSec(currentTime)}
            </span>
            <div className="relative flex-1 h-1.5 bg-[var(--bg-subtle-hover)] rounded-full overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-[#DC2626] rounded-full"
                style={{ width: `${progressPct}%` }}
              />
              <input
                type="range"
                min={0}
                max={safeDuration}
                step={0.1}
                value={currentTime}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="Progression audio"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-9">
              {formatSec(safeDuration)}
            </span>
          </div>
        </div>

        {/* Right Volume & Queue */}
        <div className="flex items-center gap-0.5 sm:gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-2 w-24">
            <Volume2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Volume"
              className="w-full accent-[#DC2626] cursor-pointer"
            />
          </div>
          <button
            type="button"
            onClick={() => setQueueOpen((v) => !v)}
            aria-label="Afficher la file d’écoute"
            className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg transition-colors ${
              queueOpen
                ? 'text-[var(--accent-text)] bg-[var(--bg-subtle)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {queueOpen ? <ChevronUp className="w-4 h-4" /> : <ListMusic className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={clearPlayer}
            aria-label="Fermer le lecteur"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
