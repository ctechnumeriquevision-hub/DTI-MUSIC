import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { ExternalLink, Link2, Loader2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ExternalPlatform } from '../types/dti';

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
  onImported?: () => void;
}

export function ImportExternalModal({ open, onClose, onImported }: ImportExternalModalProps) {
  const { firebaseUser, profile } = useAuth();
  const [url, setUrl] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleImportPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPreview(null);
    setLoadingPreview(true);

    try {
      const resp = await fetch('/api/youtube/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: url.trim() }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data?.error || 'Impossible d’analyser ce lien.');
        return;
      }
      setPreview(data as ImportPreview);
    } catch {
      setError('Erreur réseau lors de la vérification du lien.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!preview || !firebaseUser || !profile) return;
    if (!firebaseUser.emailVerified) {
      setError('Veuillez vérifier votre email avant d’enregistrer un média externe.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        artistId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        platform: preview.platform,
        originalUrl: clampStr(preview.originalUrl, 500),
        title: clampStr(preview.title, 200),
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

      await addDoc(collection(db, 'externalMedia'), payload);
      setUrl('');
      setPreview(null);
      onImported?.();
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
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-5 h-5 text-[var(--accent-text)]" />
            <h2 className="text-lg font-bold text-[var(--text-primary)]">Importer un lien musical externe</h2>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg">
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

            <div className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-faint)] flex items-center justify-between gap-2">
              <span>Les lectures externes ne sont jamais comptabilisées comme écoutes internes rémunérables.</span>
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
                {saving ? 'Enregistrement...' : 'Valider et ajouter à mon profil'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
