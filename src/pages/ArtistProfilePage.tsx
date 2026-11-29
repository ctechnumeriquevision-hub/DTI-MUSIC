import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Edit3, ExternalLink, Link2, MapPin, Music, Play, Upload, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { resolveAssetUrl, STUDIO_ASSETS } from '../lib/assets';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import { Campaign, ExternalMedia, GENERATED_COVERS, Post, Track, UserPublic } from '../types/dti';

interface ArtistProfilePageProps {
  artistId: string;
  tracks: Track[];
  externalMedia: ExternalMedia[];
  posts: Post[];
  campaigns: Campaign[];
  onOpenPublish: () => void;
  onOpenImport: () => void;
  onNavigateWallet: () => void;
  onSelectTrack: (track: Track) => void;
  onRefresh: () => void;
}

export function ArtistProfilePage({
  artistId,
  tracks,
  externalMedia,
  posts,
  campaigns,
  onOpenPublish,
  onOpenImport,
  onNavigateWallet,
  onSelectTrack,
  onRefresh,
}: ArtistProfilePageProps) {
  const { firebaseUser, refreshProfile } = useAuth();
  const { playTrack } = usePlayer();

  const [artist, setArtist] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'tracks' | 'clips' | 'posts' | 'campaigns'>('tracks');
  const [editOpen, setEditOpen] = useState(false);

  // Edit profile form
  const [stageName, setStageName] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [genre, setGenre] = useState('');
  const [bio, setBio] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [tiktokUrl, setTiktokUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const snap = await getDoc(doc(db, 'users', artistId));
        if (snap.exists()) {
          const data = snap.data() as UserPublic;
          setArtist(data);
          setStageName(data.stageName || '');
          setCity(data.city || '');
          setCountry(data.country || '');
          setGenre(data.genre || '');
          setBio(data.bio || '');
          setYoutubeUrl(data.youtubeUrl || '');
          setTiktokUrl(data.tiktokUrl || '');
          setInstagramUrl(data.instagramUrl || '');
          setFacebookUrl(data.facebookUrl || '');
        } else {
          setArtist(null);
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [artistId]);

  const isOwner = firebaseUser?.uid === artistId;
  const artistTracks = tracks.filter((t) => t.artistId === artistId);
  const artistClips = externalMedia.filter((m) => m.artistId === artistId);
  const artistPosts = posts.filter((p) => p.authorId === artistId);
  const artistCampaigns = campaigns.filter((c) => c.artistId === artistId);
  const totalPlays = artistTracks.reduce((acc, t) => acc + t.totalPlays, 0);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !artist) return;
    setSaving(true);
    try {
      const updatePayload: Record<string, unknown> = {
        country: clampStr(country, 80) || artist.country,
        updatedAt: serverTimestamp(),
      };
      if (stageName.trim()) updatePayload.stageName = clampStr(stageName, 80);
      if (city.trim()) updatePayload.city = clampStr(city, 80);
      if (genre.trim()) updatePayload.genre = clampStr(genre, 60);
      if (bio.trim()) updatePayload.bio = clampStr(bio, 600);
      if (youtubeUrl.trim().startsWith('https://')) updatePayload.youtubeUrl = clampStr(youtubeUrl, 300);
      if (tiktokUrl.trim().startsWith('https://')) updatePayload.tiktokUrl = clampStr(tiktokUrl, 300);
      if (instagramUrl.trim().startsWith('https://')) updatePayload.instagramUrl = clampStr(instagramUrl, 300);
      if (facebookUrl.trim().startsWith('https://')) updatePayload.facebookUrl = clampStr(facebookUrl, 300);

      await updateDoc(doc(db, 'users', artist.uid), updatePayload);
      await refreshProfile();
      const updated = await getDoc(doc(db, 'users', artist.uid));
      if (updated.exists()) setArtist(updated.data() as UserPublic);
      setEditOpen(false);
      onRefresh();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-64 rounded-2xl bg-[var(--bg-surface)] animate-pulse" />;
  }

  if (!artist) {
    return (
      <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
        Profil artiste introuvable.
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-4 min-w-0">
      {/* Banner & Identity */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="h-44 sm:h-56 relative bg-[var(--bg-elevated)]">
          <img
            src={resolveAssetUrl(artist.bannerURL, STUDIO_ASSETS.eventShowcase)}
            alt="Bannière artiste"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-surface)] via-[var(--bg-surface)]/35 to-transparent" />
        </div>

        <div className="px-6 pb-6 -mt-12 relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="w-24 h-24 rounded-2xl bg-[var(--bg-elevated)] border-2 border-[var(--bg-surface)] overflow-hidden shrink-0 flex items-center justify-center text-2xl font-bold text-[var(--accent-text)] shadow-sm">
              {artist.photoURL ? (
                <img src={artist.photoURL} alt={artist.displayName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                (artist.stageName || artist.displayName).slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="space-y-1">
              <p className="text-xs text-[var(--accent-text)]">
                {artist.accountType} · @{artist.username} · Membre depuis {formatDateFr(artist.createdAt)}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                {artist.stageName || artist.displayName}
              </h1>
              <p className="text-xs text-[var(--text-muted)] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                {artist.city ? `${artist.city}, ` : ''}{artist.country}
                {artist.genre ? ` · ${artist.genre}` : ''}
              </p>
            </div>
          </div>

          {isOwner && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
              >
                <Edit3 className="w-3.5 h-3.5" /> Modifier le profil
              </button>
              <button
                type="button"
                onClick={onOpenPublish}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                <Upload className="w-3.5 h-3.5" /> Ajouter un morceau
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
              >
                <Link2 className="w-3.5 h-3.5" /> Importer un clip
              </button>
              <button
                type="button"
                onClick={onNavigateWallet}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--accent-text)]"
              >
                Portefeuille
              </button>
            </div>
          )}
        </div>

        <div className="px-6 pb-6 space-y-4">
          {artist.bio && <p className="text-sm text-[var(--text-muted)] max-w-3xl leading-relaxed">{artist.bio}</p>}

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)]">
            {artist.youtubeUrl && (
              <a href={artist.youtubeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline">
                YouTube <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {artist.tiktokUrl && (
              <a href={artist.tiktokUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline">
                TikTok <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {artist.instagramUrl && (
              <a href={artist.instagramUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline">
                Instagram <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {artist.facebookUrl && (
              <a href={artist.facebookUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline">
                Facebook <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[var(--border-faint)]">
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Suiveurs DTI</p>
              <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">{artist.followersCount}</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Morceaux internes</p>
              <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">{artistTracks.length}</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Écoutes internes DTI</p>
              <p className="text-lg font-mono font-bold text-[var(--accent-text)] tabular-nums">{totalPlays}</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Clips externes</p>
              <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">{artistClips.length}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] w-fit overflow-x-auto max-w-full">
        {[
          { id: 'tracks', label: `Musiques (${artistTracks.length})` },
          { id: 'clips', label: `Clips externes (${artistClips.length})` },
          { id: 'posts', label: `Publications (${artistPosts.length})` },
          { id: 'campaigns', label: `Campagnes (${artistCampaigns.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'tracks' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {artistTracks.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
              <Music className="w-6 h-6 text-[var(--accent-text)] mx-auto mb-2" />
              Aucun morceau interne publié pour le moment.
            </div>
          ) : (
            artistTracks.map((tr) => (
              <div key={tr.id} className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center gap-4">
                <img
                  src={resolveAssetUrl(tr.coverUrl, GENERATED_COVERS[0])}
                  alt={tr.title}
                  className="w-16 h-16 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-[var(--accent-text)]">{tr.releaseType} · {tr.genre}</p>
                  <button
                    type="button"
                    onClick={() => onSelectTrack(tr)}
                    className="text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] truncate block w-full text-left"
                  >
                    {tr.title}
                  </button>
                  <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">{tr.totalPlays} écoutes</p>
                </div>
                <button
                  type="button"
                  onClick={() => playTrack(tr, artistTracks)}
                  className="w-10 h-10 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white flex items-center justify-center shrink-0"
                >
                  <Play className="w-4 h-4 ml-0.5" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'clips' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {artistClips.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
              Aucun clip externe importé.
            </div>
          ) : (
            artistClips.map((m) => (
              <a
                key={m.id}
                href={m.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent)] space-y-2 transition-colors"
              >
                <p className="text-xs text-[var(--accent-text)]">Externe · {m.platform}</p>
                <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{m.title}</h3>
                <p className="text-xs text-[var(--text-muted)] truncate">{m.channelName || m.originalUrl}</p>
              </a>
            ))
          )}
        </div>
      )}

      {tab === 'posts' && (
        <div className="space-y-3">
          {artistPosts.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
              <Users className="w-6 h-6 text-[var(--accent-text)] mx-auto mb-2" />
              Aucune publication communautaire.
            </div>
          ) : (
            artistPosts.map((p) => (
              <div key={p.id} className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1.5">
                <p className="text-xs text-[var(--accent-text)]">{p.category} · {formatDateFr(p.createdAt)}</p>
                <p className="text-sm text-[var(--text-secondary)]">{p.content}</p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'campaigns' && (
        <div className="space-y-3">
          {artistCampaigns.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
              Aucune campagne active pour cet artiste.
            </div>
          ) : (
            artistCampaigns.map((c) => (
              <div key={c.id} className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between">
                <div>
                  <p className="text-xs text-[var(--accent-text)]">{c.packageName} · {c.status}</p>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{c.trackTitle}</p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                  {c.impressions} impressions · {c.clicks} clics
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Modifier mon profil DTI</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Fermer"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom de scène</label>
                <input
                  type="text"
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Genre musical</label>
                <input
                  type="text"
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Ville</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Pays</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Biographie</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="url"
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="Lien YouTube (https://...)"
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="url"
                value={tiktokUrl}
                onChange={(e) => setTiktokUrl(e.target.value)}
                placeholder="Lien TikTok (https://...)"
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="url"
                value={instagramUrl}
                onChange={(e) => setInstagramUrl(e.target.value)}
                placeholder="Lien Instagram (https://...)"
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="url"
                value={facebookUrl}
                onChange={(e) => setFacebookUrl(e.target.value)}
                placeholder="Lien Facebook (https://...)"
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                {saving ? 'Enregistrement...' : 'Sauvegarder'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
