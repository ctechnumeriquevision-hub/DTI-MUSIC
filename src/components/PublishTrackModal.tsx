import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Music, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { GENERATED_COVERS, MUSIC_GENRES, ReleaseType } from '../types/dti';

interface PublishTrackModalProps {
  open: boolean;
  onClose: () => void;
  onPublished?: () => void;
}

const STUDIO_STEMS = [
  { label: 'DTI Studio — Afro Horizon (WAV)', url: '/api/audio/synth/afro-horizon' },
  { label: 'DTI Studio — Abidjan Drill 808 (WAV)', url: '/api/audio/synth/abidjan-drill' },
  { label: 'DTI Studio — Velvet Soul R&B (WAV)', url: '/api/audio/synth/velvet-soul' },
  { label: 'DTI Studio — Freestyle BoomBap (WAV)', url: '/api/audio/synth/studio-freestyle' },
];

export function PublishTrackModal({ open, onClose, onPublished }: PublishTrackModalProps) {
  const { firebaseUser, profile, isVerifiedMember } = useAuth();
  const [title, setTitle] = useState('');
  const [releaseType, setReleaseType] = useState<ReleaseType>('Single');
  const [genre, setGenre] = useState<string>(MUSIC_GENRES[2]);
  const [coverUrl, setCoverUrl] = useState<string>(GENERATED_COVERS[0]);
  const [audioUrl, setAudioUrl] = useState<string>(STUDIO_STEMS[0].url);
  const [externalUrl, setExternalUrl] = useState('');
  const [durationSec, setDurationSec] = useState(14);
  const [tagsText, setTagsText] = useState('Indépendant, DTI');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'UNLISTED' | 'DRAFT'>('PUBLIC');
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) {
      setError('Connectez-vous pour publier un morceau.');
      return;
    }
    if (!isVerifiedMember) {
      setError('Veuillez vérifier votre compte avant de publier.');
      return;
    }
    if (!rightsConfirmed) {
      setError('Vous devez obligatoirement confirmer détenir les droits de publication sur ce morceau.');
      return;
    }
    if (!audioUrl.trim().startsWith('/api/audio/') && !audioUrl.trim().startsWith('https://')) {
      setError('L’URL du fichier audio autorisé doit commencer par https:// ou provenir du studio DTI.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const tags = tagsText
        .split(',')
        .map((t) => clampStr(t, 25))
        .filter(Boolean)
        .slice(0, 6);

      const payload: Record<string, unknown> = {
        artistId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        title: clampStr(title, 140),
        releaseType,
        genre: clampStr(genre, 50),
        coverUrl: clampStr(coverUrl, 500),
        audioUrl: clampStr(audioUrl, 600),
        durationSec: Math.max(5, Math.min(7200, Number(durationSec) || 14)),
        tags,
        rightsConfirmed: true,
        visibility,
        status: 'PUBLISHED',
        totalPlays: 0,
        qualifiedPlays: 0,
        likesCount: 0,
        sharesCount: 0,
        fundEligible: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (externalUrl.trim().startsWith('https://')) {
        payload.externalUrl = clampStr(externalUrl, 500);
      }
      if (description.trim()) {
        payload.description = clampStr(description, 1000);
      }

      await addDoc(collection(db, 'tracks'), payload);
      setTitle('');
      setDescription('');
      setRightsConfirmed(false);
      onPublished?.();
      onClose();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'tracks');
      } catch (wrapped) {
        setError(wrapped instanceof Error ? wrapped.message : 'Erreur lors de la publication.');
      }
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#DC2626]';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Music className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">Publier un morceau dans DTI MUSIC</h2>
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Titre de l’œuvre *</label>
              <input type="text" required maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Abidjan Rise" className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Format *</label>
                <select value={releaseType} onChange={(e) => setReleaseType(e.target.value as ReleaseType)} className={inputClass}>
                  <option value="Single">Single</option>
                  <option value="EP">EP</option>
                  <option value="Album">Album</option>
                  <option value="Mixtape">Mixtape</option>
                  <option value="Freestyle">Freestyle</option>
                  <option value="Demo">Démo</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Genre *</label>
                <select value={genre} onChange={(e) => setGenre(e.target.value)} className={inputClass}>
                  {MUSIC_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5">Pochette (Visuels DTI Studio ou URL HTTPS)</label>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              {GENERATED_COVERS.map((cov, idx) => (
                <button
                  key={cov}
                  type="button"
                  onClick={() => setCoverUrl(cov)}
                  className={`w-12 h-12 rounded-lg overflow-hidden border transition-all ${
                    coverUrl === cov ? 'border-[#DC2626] ring-2 ring-[#DC2626]/40' : 'border-[var(--border-subtle)] opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={cov} alt={`Pochette ${idx + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
            <input type="text" value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)} placeholder="https://... ou visuel DTI sélectionné" className={`${inputClass} text-xs`} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs text-[var(--text-muted)] mb-1">Source audio autorisée (URL HTTPS ou Stem Studio) *</label>
              <select
                value={STUDIO_STEMS.some((s) => s.url === audioUrl) ? audioUrl : 'custom'}
                onChange={(e) => {
                  if (e.target.value !== 'custom') setAudioUrl(e.target.value);
                  else setAudioUrl('https://');
                }}
                className={`${inputClass} text-xs mb-2`}
              >
                {STUDIO_STEMS.map((stem) => (
                  <option key={stem.url} value={stem.url}>
                    {stem.label}
                  </option>
                ))}
                <option value="custom">URL Audio HTTPS personnelle hébergée</option>
              </select>
              <input type="text" required value={audioUrl} onChange={(e) => setAudioUrl(e.target.value)} className={`${inputClass} text-xs`} />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Durée (sec) *</label>
              <input type="number" min={5} max={3600} value={durationSec} onChange={(e) => setDurationSec(Number(e.target.value))} className={`${inputClass} font-mono`} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs text-[var(--text-muted)] mb-1">Tags (séparés par des virgules)</label>
              <input type="text" value={tagsText} onChange={(e) => setTagsText(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Visibilité</label>
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'UNLISTED' | 'DRAFT')} className={inputClass}>
                <option value="PUBLIC">Publique</option>
                <option value="UNLISTED">Non répertoriée</option>
                <option value="DRAFT">Brouillon</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Lien externe officiel (facultatif)</label>
            <input type="url" value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} placeholder="https://youtube.com/watch?v=..." className={`${inputClass} text-xs`} />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Description / Crédits</label>
            <textarea rows={2} maxLength={900} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Auteur, compositeur, beatmaker, histoire du morceau..." className={inputClass} />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] cursor-pointer">
            <input type="checkbox" checked={rightsConfirmed} onChange={(e) => setRightsConfirmed(e.target.checked)} className="mt-0.5 accent-[#DC2626]" />
            <span className="text-xs text-[var(--text-muted)] leading-relaxed">
              <strong className="text-[var(--text-primary)] block mb-0.5 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--accent-text)]" /> Déclaration obligatoire de droits musicaux
              </strong>
              Je confirme détenir les droits nécessaires sur ce fichier audio ou disposer de toutes les autorisations requises pour sa diffusion interne dans DTI MUSIC.
            </span>
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-sm text-[var(--text-primary)]">
              Annuler
            </button>
            <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-sm font-semibold text-white">
              {busy ? 'Publication...' : 'Publier le morceau'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
