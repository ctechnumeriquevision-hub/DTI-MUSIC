import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { Track } from '../types/dti';

export type RepeatMode = 'OFF' | 'ALL' | 'ONE';

interface PlayerContextValue {
  queue: Track[];
  currentTrack: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  playTrack: (track: Track, list?: Track[]) => void;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (sec: number) => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: Track) => void;
  clearPlayer: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const clientWavCache = new Map<string, string>();

function buildClientSynthWavUrl(slug: string): string {
  const existing = clientWavCache.get(slug);
  if (existing) return existing;

  const sampleRate = 22050;
  const durationSec = 14;
  const numSamples = sampleRate * durationSec;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const presets: Record<string, { bpm: number; root: number; scale: number[]; bassGain: number }> = {
    'afro-horizon': { bpm: 106, root: 146.83, scale: [1, 1.189, 1.335, 1.498, 1.782], bassGain: 0.34 },
    'abidjan-drill': { bpm: 138, root: 110.0, scale: [1, 1.122, 1.335, 1.498, 1.587], bassGain: 0.42 },
    'velvet-soul': { bpm: 92, root: 164.81, scale: [1, 1.189, 1.498, 1.682, 1.888], bassGain: 0.28 },
    'studio-freestyle': { bpm: 118, root: 130.81, scale: [1, 1.26, 1.498, 1.682, 1.999], bassGain: 0.36 },
  };
  const cfg = presets[slug] || presets['afro-horizon'];
  const beatDur = 60 / cfg.bpm;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatPos = (t % beatDur) / beatDur;
    const stepIndex = Math.floor(t / (beatDur / 2)) % 8;
    const barIndex = Math.floor(t / (beatDur * 4)) % 4;
    const kickEnv = Math.exp(-beatPos * 14);
    const kickFreq = 46 + 90 * Math.exp(-beatPos * 28);
    const kick = Math.sin(2 * Math.PI * kickFreq * t) * kickEnv * cfg.bassGain;
    const bassRatio = barIndex === 0 ? 1 : barIndex === 1 ? 0.891 : barIndex === 2 ? 0.749 : 0.841;
    const bass = Math.sin(2 * Math.PI * (cfg.root * 0.5 * bassRatio) * t) * 0.22 * (1 - 0.3 * beatPos);
    const noteRatio = cfg.scale[(stepIndex + barIndex) % cfg.scale.length];
    const stepPos = (t % (beatDur / 2)) / (beatDur / 2);
    const pluckEnv = Math.exp(-stepPos * 5.5);
    const melodyFreq = cfg.root * 2 * noteRatio;
    const melody =
      (Math.sin(2 * Math.PI * melodyFreq * t) * 0.7 +
        Math.sin(2 * Math.PI * melodyFreq * 1.5 * t) * 0.2 +
        Math.sin(2 * Math.PI * melodyFreq * 2 * t) * 0.1) *
      pluckEnv *
      0.24;
    const hatPos = ((t + beatDur * 0.5) % beatDur) / beatDur;
    const hatEnv = Math.exp(-hatPos * 35);
    const noise = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * hatEnv * 0.07;
    const edgeFade = Math.min(1, t / 0.15, (durationSec - t) / 0.2);
    const sample = Math.max(-0.95, Math.min(0.95, (kick + bass + melody + noise) * edgeFade));
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  const url = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  clientWavCache.set(slug, url);
  return url;
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { firebaseUser } = useAuth();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const qualifiedSessionTracks = useRef<Set<string>>(new Set());
  const listenedSecondsRef = useRef<number>(0);

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('OFF');

  useEffect(() => {
    const audio = new Audio();
    audio.volume = 0.8;
    audio.preload = 'metadata';
    audioRef.current = audio;

    return () => {
      audio.pause();
      audio.src = '';
    };
  }, []);

  const recordQualifiedListen = useCallback(
    async (track: Track) => {
      if (!firebaseUser?.emailVerified) return;
      if (qualifiedSessionTracks.current.has(track.id)) return;
      qualifiedSessionTracks.current.add(track.id);

      try {
        await updateDoc(doc(db, 'tracks', track.id), {
          totalPlays: track.totalPlays + 1,
          qualifiedPlays: track.qualifiedPlays + 1,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Silent fail if unauthenticated or track removed
      }
    },
    [firebaseUser]
  );

  const playTrack = useCallback((track: Track, list?: Track[]) => {
    const audio = audioRef.current;
    if (!audio) return;

    if (list && list.length > 0) {
      setQueue(list);
    } else {
      setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [track, ...prev]));
    }

    listenedSecondsRef.current = 0;
    setCurrentTrack(track);

    const startPlayback = (src: string) => {
      audio.src = src;
      audio.load();
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          if (track.audioUrl.startsWith('/api/audio/synth/')) {
            const slug = track.audioUrl.replace('/api/audio/synth/', '').split('?')[0];
            audio.src = buildClientSynthWavUrl(slug);
            audio.load();
            audio
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => setIsPlaying(false));
          } else {
            setIsPlaying(false);
          }
        });
    };

    startPlayback(track.audioUrl);
  }, []);

  const nextTrack = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    if (repeatMode === 'ONE') {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        void audio.play();
      }
      return;
    }

    let nextIndex = 0;
    if (shuffle && queue.length > 1) {
      const candidates = queue.filter((t) => t.id !== currentTrack.id);
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      if (chosen) {
        playTrack(chosen);
        return;
      }
    } else {
      const idx = queue.findIndex((t) => t.id === currentTrack.id);
      nextIndex = idx + 1;
      if (nextIndex >= queue.length) {
        if (repeatMode === 'ALL') {
          nextIndex = 0;
        } else {
          setIsPlaying(false);
          return;
        }
      }
    }
    const target = queue[nextIndex];
    if (target) playTrack(target);
  }, [currentTrack, queue, repeatMode, shuffle, playTrack]);

  const prevTrack = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx <= 0 ? queue.length - 1 : idx - 1;
    const target = queue[prevIdx];
    if (target) playTrack(target);
  }, [currentTrack, queue, playTrack]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime || 0);
      setDuration(audio.duration || currentTrack?.durationSec || 0);
      if (!audio.paused && currentTrack) {
        listenedSecondsRef.current += 0.25;
        if (listenedSecondsRef.current >= 6) {
          void recordQualifiedListen(currentTrack);
        }
      }
    };

    const onLoadedMeta = () => {
      setDuration(audio.duration || currentTrack?.durationSec || 0);
    };

    const onEnded = () => {
      nextTrack();
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('ended', onEnded);
    };
  }, [currentTrack, nextTrack, recordQualifiedListen]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [currentTrack]);

  const seekTo = useCallback((sec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, sec);
    setCurrentTime(audio.currentTime);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((m) => (m === 'OFF' ? 'ALL' : m === 'ALL' ? 'ONE' : 'OFF'));
  }, []);

  const addToQueue = useCallback((track: Track) => {
    setQueue((prev) => (prev.some((t) => t.id === track.id) ? prev : [...prev, track]));
  }, []);

  const clearPlayer = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.src = '';
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  return (
    <PlayerContext.Provider
      value={{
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
        addToQueue,
        clearPlayer,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
