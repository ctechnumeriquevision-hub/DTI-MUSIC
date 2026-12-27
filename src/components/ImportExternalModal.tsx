import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { ExternalLink, Link2, Loader2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import { ExternalMedia, ExternalPlatform } from '../types/dti';

interface ImportPreview {
  platform: ExternalPlatform;
  externalId?: string;
  originalUrl: string;
  title: string;
  channelName?: string;
  thumbnailUrl?: string;
  description?: string;
  publishedAt?: string;
  publicViewCount?: number;
  contentType: 'Clip' | 'Audio' | 'Live' | 'Short';
  apiSource: string;
}

interface ImportExternalModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: (created?: ExternalMedia) => void;
}

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
  'soundcloud.com',
  'www.soundcloud.com',
  'audiomack.com',
  'www.audiomack.com',
  'tiktok.com',
  'www.tiktok.com',
  'facebook.com',
  'www.facebook.com',
  'instagram.com',
  'www.instagram.com',
]);

async function fallbackStaticImport(rawUrl: string): Promise<ImportPreview> {
  const trimmed = rawUrl.trim();
  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/^http:\/\//i, 'https://')
    : `https://${trimmed}`;

  const directYtId = extractYoutubeVideoId(normalized);
  if (directYtId) {
    const canonical = `https://www.youtube.com/watch?v=${directYtId}`;
    const isShort = normalized.toLowerCase().includes('/shorts/');
    try {
      const oembedResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`
      );
      if (oembedResp.ok) {
        const data = (await oembedResp.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
        return {
          platform: 'YOUTUBE',
          externalId: directYtId,
          originalUrl: canonical,
          title: data.title || 'Clip YouTube',
          channelName: data.author_name || 'Chaîne YouTube',
          thumbnailUrl: getYoutubeThumbnailUrl(directYtId, data.thumbnail_url),
          contentType: isShort ? 'Short' : 'Clip',
          apiSource: 'youtube_oembed_client',
        };
      }
    } catch {
      // ignore network/CORS errors and use deterministic YouTube thumbnail
    }
    return {
      platform: 'YOUTUBE',
      externalId: directYtId,
      originalUrl: canonical,
      title: 'Mon clip YouTube',
      channelName: 'YouTube',
      thumbnailUrl: getYoutubeThumbnailUrl(directYtId),
      contentType: isShort ? 'Short' : 'Clip',
      apiSource: 'youtube_static_fallback',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('Format d’URL invalide.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new Error('Seules les URL HTTPS sécurisées sont autorisées.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_EXTERNAL_HOSTS.has(host)) {
    throw new Error(
      'Domaine non autorisé. Plateformes acceptées : YouTube, SoundCloud, Audiomack, TikTok, Facebook, Instagram.'
    );
  }

  const platform: ExternalPlatform = host.includes('soundcloud.com')
    ? 'SOUNDCLOUD'
    : host.includes('audiomack.com')
      ? 'AUDIOMACK'
      : host.includes('tiktok.com')
        ? 'TIKTOK'
        : host.includes('facebook.com')
          ? 'FACEBOOK'
          : 'INSTAGRAM';

  const slugTitle = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || platform)
    .replace(/[-_]+/g, ' ')
    .slice(0, 120);

  return {
    platform,
    externalId: parsed.pathname.slice(0, 100),
    originalUrl: parsed.toString(),
    title: slugTitle || `Contenu externe ${platform}`,
    channelName: parsed.hostname,
    contentType: platform === 'AUDIOMACK' || platform === 'SOUNDCLOUD' ? 'Audio' : 'Clip',
    apiSource: 'validated_external_link',
  };
}

export function ImportExternalModal({ open, onClose, onImported }: ImportExternalModalProps) {
  const { firebaseUser, profile, isVerifiedMember } = useAuth();
  const [url, setUrl] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const handleImportPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPreview(null);
    setLoadingPreview(true);

    try {
      const trimmed = url.trim();
      const resp = await fetch('/api/youtube/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      }).catch(() => null);

      if (resp && resp.ok && resp.headers.get('content-type')?.includes('application/json')) {
        const data = (await resp.json()) as ImportPreview;
        setPreview(data);
        setCustomTitle(data.title || 'Clip YouTube');
        return;
      }

      const fallback = await fallbackStaticImport(trimmed);
      setPreview(fallback);
      setCustomTitle(fallback.title || 'Clip YouTube');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau lors de la vérification du lien.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!preview || !firebaseUser || !profile) return;
    if (!isVerifiedMember) {
      setError('Veuillez vérifier votre compte avant d’enregistrer un média externe.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const finalTitle = clampStr(customTitle.trim() || preview.title || 'Clip YouTube', 200);
      const payload: Record<string, unknown> = {
        artistId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        platform: preview.platform,
        originalUrl: clampStr(preview.originalUrl, 500),
        title: finalTitle,
        contentType: preview.contentType,
        createdAt: serverTimestamp(),
      };
      if (preview.externalId) payload.externalId = clampStr(preview.externalId, 120);
      if (preview.channelName) payload.channelName = clampStr(preview.channelName, 120);
      if (preview.thumbnailUrl) payload.thumbnailUrl = clampStr(preview.thumbnailUrl, 500);
      if (preview.description) payload.description = clampStr(preview.description, 1000);
      if (preview.publishedAt) payload.publishedAt = clampStr(preview.publishedAt, 60);
      if (typeof preview.publicViewCount === 'number' && !Number.isNaN(preview.publicViewCount)) {
        payload.publicViewCount = preview.publicViewCount;
      }

      const ref = await addDoc(collection(db, 'externalMedia'), payload);
      const optimisticClip: ExternalMedia = {
        id: ref.id,
        artistId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        platform: preview.platform,
        originalUrl: clampStr(preview.originalUrl, 500),
        externalId: preview.externalId ? clampStr(preview.externalId, 120) : undefined,
        title: finalTitle,
        channelName: preview.channelName ? clampStr(preview.channelName, 120) : undefined,
        thumbnailUrl: preview.thumbnailUrl ? clampStr(preview.thumbnailUrl, 500) : undefined,
        description: preview.description ? clampStr(preview.description, 1000) : undefined,
        publishedAt: preview.publishedAt ? clampStr(preview.publishedAt, 60) : undefined,
        publicViewCount:
          typeof preview.publicViewCount === 'number' && !Number.isNaN(preview.publicViewCount)
            ? preview.publicViewCount
            : undefined,
        contentType: preview.contentType,
        createdAt: new Date().toISOString(),
      };
      setUrl('');
      setCustomTitle('');
      setPreview(null);
      onImported?.(optimisticClip);
      onClose();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'externalMedia');
      } catch (wrapped) {
        setError(wrapped instanceof Error ? wrapped.message : 'Erreur d’enregistrement.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link2 className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">Importer un lien musical externe</h2>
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

        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Collez le lien de votre clip ou morceau déjà publié sur YouTube, SoundCloud, Audiomack, TikTok, Facebook ou Instagram. DTI MUSIC récupère les métadonnées publiques officielles sans télécharger ni republier le fichier protégé.
        </p>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleImportPreview} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#DC2626]"
          />
          <button
            type="submit"
            disabled={loadingPreview}
            className="px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-2"
          >
            {loadingPreview && <Loader2 className="w-4 h-4 animate-spin" />}
            IMPORTER
          </button>
        </form>

        {preview && (
          <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-4">
            <div className="flex items-start gap-4">
              {preview.thumbnailUrl ? (
                <img
                  src={preview.thumbnailUrl}
                  alt={preview.title}
                  referrerPolicy="no-referrer"
                  className="w-28 h-20 object-cover rounded-lg border border-[var(--border-subtle)] shrink-0"
                />
              ) : (
                <div className="w-28 h-20 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-xs text-[var(--text-muted)] shrink-0">
                  {preview.platform}
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs text-[var(--accent-text)] font-medium">
                  Contenu externe · {preview.platform} · {preview.contentType}
                </p>
                <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-2">{preview.title}</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {preview.channelName || 'Chaîne externe'}
                  {typeof preview.publicViewCount === 'number'
                    ? ` · ${new Intl.NumberFormat('fr-FR').format(preview.publicViewCount)} vues publiques`
                    : ''}
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="dti-clip-title" className="block text-[11px] text-[var(--text-muted)] mb-1">
                Titre affiché sur la plateforme
              </label>
              <input
                id="dti-clip-title"
                type="text"
                maxLength={200}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Ex : Mon nouveau clip officiel"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#DC2626]"
              />
            </div>

            <div className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-faint)] flex items-center justify-between gap-2">
              <span>Le clip sera visible et visionnable directement dans Découverte et sur votre profil.</span>
              <a
                href={preview.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline shrink-0"
              >
                Lien source <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-xs font-medium text-[var(--text-primary)]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmSave}
                className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-semibold text-white"
              >
                {saving ? 'Publication...' : 'Publier sur mon profil & Découverte'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
