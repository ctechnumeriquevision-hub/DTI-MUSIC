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
    audio.src = track.audioUrl;
    audio.load();
    audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => setIsPlaying(false));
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
