import React, { useEffect, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Loader2, Video, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import { ExternalMedia } from '../types/dti';

interface ImportExternalModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: (created?: ExternalMedia) => void;
}

type ClipFormat = 'Clip' | 'Short' | 'Live';

export function ImportExternalModal({ open, onClose, onImported }: ImportExternalModalProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [contentType, setContentType] = useState<ClipFormat>('Clip');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [channelName, setChannelName] = useState('');
  const [loadingMeta, setLoadingMeta] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const ytId = extractYoutubeVideoId(url);

  useEffect(() => {
    if (!open) {
      setError('');
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!ytId) {
      setThumbnailUrl('');
      setChannelName('');
      return;
    }

    const isShort = url.toLowerCase().includes('/shorts/');
    setContentType(isShort ? 'Short' : 'Clip');
    setThumbnailUrl(getYoutubeThumbnailUrl(ytId));

    let cancelled = false;
    const canonical = `https://www.youtube.com/watch?v=${ytId}`;
    setLoadingMeta(true);

    fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { title?: string; author_name?: string; thumbnail_url?: string } | null) => {
        if (cancelled || !data) return;
        if (data.title) {
          setTitle((prev) => (prev.trim() ? prev : data.title || ''));
        }
        if (data.author_name) setChannelName(data.author_name);
        setThumbnailUrl(getYoutubeThumbnailUrl(ytId, data.thumbnail_url));
      })
      .catch(() => {
        // fallback deterministic thumbnail already set
      })
      .finally(() => {
        if (!cancelled) setLoadingMeta(false);
      });

    return () => {
      cancelled = true;
    };
  }, [ytId, url]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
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
    if (!ytId) {
      setError('Collez un lien YouTube valide.');
      return;
    }

    const cleanTitle = clampStr(title.trim() || 'Clip YouTube', 200);
    const canonical = `https://www.youtube.com/watch?v=${ytId}`;
    const thumb = getYoutubeThumbnailUrl(ytId, thumbnailUrl);

    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        artistId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        platform: 'YOUTUBE',
        originalUrl: clampStr(canonical, 500),
        externalId: clampStr(ytId, 120),
        title: cleanTitle,
        thumbnailUrl: clampStr(thumb, 500),
        contentType,
        createdAt: serverTimestamp(),
      };
      if (channelName) payload.channelName = clampStr(channelName, 120);

      const ref = await addDoc(collection(db, 'externalMedia'), payload);
      const optimisticClip: ExternalMedia = {
        id: ref.id,
        artistId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        platform: 'YOUTUBE',
        originalUrl: clampStr(canonical, 500),
        externalId: clampStr(ytId, 120),
        title: cleanTitle,
        channelName: channelName ? clampStr(channelName, 120) : undefined,
        thumbnailUrl: clampStr(thumb, 500),
        contentType,
        createdAt: new Date().toISOString(),
      };

      setUrl('');
      setTitle('');
      setContentType('Clip');
      setThumbnailUrl('');
      setChannelName('');
      onImported?.(optimisticClip);
      onClose();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'externalMedia');
      } catch (wrapped) {
        setError(wrapped instanceof Error ? wrapped.message : 'Erreur lors de la publication.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Video className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
              Ajouter un clip YouTube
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

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* 1. Lien YouTube */}
        <div>
          <label htmlFor="dti-clip-url" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Lien YouTube *
          </label>
          <input
            id="dti-clip-url"
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* Instant preview */}
        {ytId && (
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
            <img
              src={thumbnailUrl || getYoutubeThumbnailUrl(ytId)}
              alt="Aperçu YouTube"
              referrerPolicy="no-referrer"
              className="w-24 h-14 object-cover rounded-lg border border-[var(--border-subtle)] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                Vidéo YouTube détectée
              </p>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {loadingMeta ? 'Chargement des infos...' : channelName || 'Prêt à publier'}
              </p>
            </div>
          </div>
        )}

        {/* 2. Titre du clip */}
        <div>
          <label htmlFor="dti-clip-title" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Titre du clip *
          </label>
          <input
            id="dti-clip-title"
            type="text"
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex : Mon nouveau clip officiel"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* 3. Format */}
        <div>
          <label htmlFor="dti-clip-format" className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
            Format
          </label>
          <select
            id="dti-clip-format"
            value={contentType}
            onChange={(e) => setContentType(e.target.value as ClipFormat)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="Clip">Clip officiel</option>
            <option value="Short">YouTube Short</option>
            <option value="Live">Session Live</option>
          </select>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--text-primary)]"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving || !ytId}
            className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Publier le clip
          </button>
        </div>
      </form>
    </div>
  );
}
