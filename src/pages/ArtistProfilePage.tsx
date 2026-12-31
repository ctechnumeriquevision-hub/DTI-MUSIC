import React, { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import {
  BadgeCheck,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Link2,
  Loader2,
  MapPin,
  Play,
  Plus,
  Share2,
  Upload,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { InitialClipDraft, LaunchViewCampaignModal } from '../components/LaunchViewCampaignModal';
import { WatchableYoutubeItem, YoutubeWatchModal } from '../components/YoutubeWatchModal';
import { useAuth } from '../contexts/AuthContext';
import { resolveAssetUrl, STUDIO_ASSETS } from '../lib/assets';
import { COUNTRY_DIAL_OPTIONS } from '../lib/countries';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import { compressImageToDataUrl, isSafeImageUrl } from '../lib/imageUpload';
import { WatchCompletionResult } from '../lib/viewCampaigns';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import { ExternalMedia, UserPublic, VideoViewCampaign } from '../types/dti';

interface ArtistProfilePageProps {
  artistId: string;
  externalMedia: ExternalMedia[];
  viewPointsBalance: number;
  onOpenImport: () => void;
  onViewCampaignCreated: (campaign: VideoViewCampaign, newBalance: number) => void;
  onViewRewarded: (campaignId: string | undefined, result: WatchCompletionResult) => void;
  onRefresh: () => void;
}

export function ArtistProfilePage({
  artistId,
  externalMedia,
  viewPointsBalance,
  onOpenImport,
  onViewCampaignCreated,
  onViewRewarded,
  onRefresh,
}: ArtistProfilePageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen, refreshProfile } = useAuth();

  const [artist, setArtist] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'clips' | 'about'>('clips');
  const [editOpen, setEditOpen] = useState(false);
  const [activeWatchItem, setActiveWatchItem] = useState<WatchableYoutubeItem | null>(null);
  const [launchCampaignOpen, setLaunchCampaignOpen] = useState(false);
  const [campaignDraftClip, setCampaignDraftClip] = useState<InitialClipDraft | null>(null);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);

  const [followed, setFollowed] = useState(false);
  const [notice, setNotice] = useState('');

  // Quick inline image upload states
  const [uploadingQuickPhoto, setUploadingQuickPhoto] = useState(false);
  const [uploadingQuickBanner, setUploadingQuickBanner] = useState(false);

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
  const [photoURLDraft, setPhotoURLDraft] = useState('');
  const [bannerURLDraft, setBannerURLDraft] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const loadArtist = async () => {
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, 'users', artistId));
      if (snap.exists()) {
        const data = snap.data() as UserPublic;
        setArtist(data);
        setStageName(data.stageName || data.displayName || '');
        setCity(data.city || '');
        setCountry(data.country || '');
        setGenre(data.genre || '');
        setBio(data.bio || '');
        setYoutubeUrl(data.youtubeUrl || '');
        setTiktokUrl(data.tiktokUrl || '');
        setInstagramUrl(data.instagramUrl || '');
        setFacebookUrl(data.facebookUrl || '');
        setPhotoURLDraft(data.photoURL || '');
        setBannerURLDraft(data.bannerURL || '');
      } else {
        setArtist(null);
      }

      if (firebaseUser && firebaseUser.uid !== artistId) {
        const fSnap = await getDoc(doc(db, 'follows', `${firebaseUser.uid}_${artistId}`)).catch(() => null);
        setFollowed(Boolean(fSnap?.exists()));
      } else {
        setFollowed(false);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadArtist();
  }, [artistId, firebaseUser?.uid]);

  const isOwner = firebaseUser?.uid === artistId;

  const artistClips = (() => {
    const seenYtIds = new Set<string>();
    const list: ExternalMedia[] = [];
    for (const m of externalMedia.filter((item) => item.artistId === artistId && item.platform === 'YOUTUBE')) {
      const ytId = m.externalId || extractYoutubeVideoId(m.originalUrl);
      if (!ytId || seenYtIds.has(ytId)) continue;
      seenYtIds.add(ytId);
      list.push({ ...m, externalId: ytId, thumbnailUrl: getYoutubeThumbnailUrl(ytId, m.thumbnailUrl) });
    }
    if (artist?.youtubeUrl) {
      const ytId = extractYoutubeVideoId(artist.youtubeUrl);
      if (ytId && !seenYtIds.has(ytId)) {
        seenYtIds.add(ytId);
        list.push({
          id: `profile-yt-${artist.uid}`,
          artistId: artist.uid,
          artistName: artist.stageName || artist.displayName,
          platform: 'YOUTUBE',
          originalUrl: artist.youtubeUrl,
          externalId: ytId,
          title: `Clip YouTube — ${artist.stageName || artist.displayName}`,
          channelName: artist.stageName || artist.displayName,
          thumbnailUrl: getYoutubeThumbnailUrl(ytId),
          contentType: 'Clip',
          createdAt: artist.updatedAt || artist.createdAt,
        });
      }
    }
    return list;
  })();

  const resolveFlag = (user: UserPublic): string => {
    const match = COUNTRY_DIAL_OPTIONS.find(
      (c) =>
        (user.countryCode && c.code.toUpperCase() === user.countryCode.toUpperCase()) ||
        c.name.toLowerCase() === (user.country || '').toLowerCase()
    );
    return match ? match.flag : '🌍';
  };

  const handleQuickUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isOwner || !artist) return;
    setUploadingQuickPhoto(true);
    setNotice('');
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 320,
        maxHeight: 320,
        maxLength: 60000,
        quality: 0.85,
      });
      await updateDoc(doc(db, 'users', artist.uid), {
        photoURL: dataUrl,
        updatedAt: serverTimestamp(),
      });
      setPhotoURLDraft(dataUrl);
      setArtist((prev) => (prev ? { ...prev, photoURL: dataUrl } : prev));
      await refreshProfile();
      setNotice('Photo de profil mise à jour.');
      onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur lors du chargement de la photo.');
    } finally {
      setUploadingQuickPhoto(false);
      e.target.value = '';
    }
  };

  const handleQuickUploadBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !isOwner || !artist) return;
    setUploadingQuickBanner(true);
    setNotice('');
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 1280,
        maxHeight: 460,
        maxLength: 170000,
        quality: 0.82,
      });
      await updateDoc(doc(db, 'users', artist.uid), {
        bannerURL: dataUrl,
        updatedAt: serverTimestamp(),
      });
      setBannerURLDraft(dataUrl);
      setArtist((prev) => (prev ? { ...prev, bannerURL: dataUrl } : prev));
      await refreshProfile();
      setNotice('Photo de couverture mise à jour.');
      onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur lors du chargement de la couverture.');
    } finally {
      setUploadingQuickBanner(false);
      e.target.value = '';
    }
  };

  const handleUploadProfilePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditError('');
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 320,
        maxHeight: 320,
        maxLength: 60000,
        quality: 0.85,
      });
      setPhotoURLDraft(dataUrl);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors du chargement de la photo.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleUploadCoverBanner = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditError('');
    setUploadingBanner(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 1280,
        maxHeight: 460,
        maxLength: 170000,
        quality: 0.82,
      });
      setBannerURLDraft(dataUrl);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors du chargement de la couverture.');
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
    }
  };

  const handleToggleFollow = async () => {
    if (!isVerifiedMember || !firebaseUser || !profile || !artist) {
      setAuthModalOpen(true);
      return;
    }
    if (isOwner) return;

    const followRef = doc(db, 'follows', `${firebaseUser.uid}_${artist.uid}`);
    const targetRef = doc(db, 'users', artist.uid);
    const actorRef = doc(db, 'users', firebaseUser.uid);
    try {
      const [targetSnap, actorSnap] = await Promise.all([getDoc(targetRef), getDoc(actorRef)]);
      const currentFollowers = targetSnap.exists() ? Number(targetSnap.data()?.followersCount || 0) : artist.followersCount;
      const currentFollowing = actorSnap.exists() ? Number(actorSnap.data()?.followingCount || 0) : 0;
      const batch = writeBatch(db);
      if (followed) {
        batch.delete(followRef);
        batch.update(targetRef, {
          followersCount: Math.max(0, currentFollowers - 1),
          updatedAt: serverTimestamp(),
        });
        if (currentFollowing > 0) {
          batch.update(actorRef, {
            followingCount: currentFollowing - 1,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        batch.set(followRef, {
          followerId: firebaseUser.uid,
          artistId: artist.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(targetRef, {
          followersCount: currentFollowers + 1,
          updatedAt: serverTimestamp(),
        });
        batch.update(actorRef, {
          followingCount: currentFollowing + 1,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();

      if (!followed) {
        const actorName = clampStr(profile.stageName || profile.displayName, 80);
        await addDoc(collection(db, 'notifications'), {
          userId: artist.uid,
          kind: 'COMMUNITY',
          title: 'Nouvel abonné',
          message: `${actorName} vous suit désormais.`,
          reference: clampStr(firebaseUser.uid, 80),
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => null);
      }

      setFollowed(!followed);
      setArtist((prev) =>
        prev
          ? {
              ...prev,
              followersCount: followed ? Math.max(0, prev.followersCount - 1) : prev.followersCount + 1,
            }
          : prev
      );
      onRefresh();
    } catch {
      setNotice('Impossible de modifier le suivi.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !artist) return;
    setSaving(true);
    setEditError('');
    try {
      const cleanPhoto = photoURLDraft.trim();
      const cleanBanner = bannerURLDraft.trim();
      if (!isSafeImageUrl(cleanPhoto, 65000)) {
        setEditError('Photo de profil invalide.');
        setSaving(false);
        return;
      }
      if (!isSafeImageUrl(cleanBanner, 180000)) {
        setEditError('Photo de couverture invalide.');
        setSaving(false);
        return;
      }

      const updatePayload: Record<string, unknown> = {
        country: clampStr(country, 80) || artist.country,
        photoURL: cleanPhoto,
        bannerURL: cleanBanner,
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
      setNotice('Profil artiste mis à jour.');
      onRefresh();
    } catch {
      setEditError('Impossible de sauvegarder vos modifications.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-72 rounded-2xl bg-[var(--bg-surface)] animate-pulse" />;
  }

  if (!artist) {
    return (
      <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
        Profil introuvable.
      </div>
    );
  }

  const displayName = artist.stageName || artist.displayName;
  const isCertified = Boolean(artist.verified || artist.accountType === 'ARTIST' || artist.role === 'ARTIST');

  return (
    <div className="space-y-8 pb-4 min-w-0">
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Cover Banner + Face Avatar + Certified Artist Identity */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="h-48 sm:h-64 relative bg-[var(--bg-elevated)]">
          <img
            src={resolveAssetUrl(artist.bannerURL, STUDIO_ASSETS.eventShowcase)}
            alt={`Couverture de ${displayName}`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-surface)] via-[var(--bg-surface)]/30 to-black/20" />

          {isOwner && (
            <label className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/65 hover:bg-black/85 border border-white/20 text-xs font-semibold text-white cursor-pointer backdrop-blur-sm transition-colors">
              {uploadingQuickBanner ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
              <span>Couverture</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleQuickUploadBanner}
                className="hidden"
              />
            </label>
          )}
        </div>

        <div className="px-5 sm:px-6 pb-6 -mt-14 relative flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            {/* Prominent Artist Face Photo */}
            <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-[var(--bg-elevated)] border-4 border-[var(--bg-surface)] overflow-hidden shrink-0 flex items-center justify-center text-3xl font-bold text-[var(--accent-text)] shadow-lg">
              {artist.photoURL ? (
                <img
                  src={artist.photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                displayName.slice(0, 2).toUpperCase()
              )}

              {isOwner && (
                <label
                  title="Changer la photo de profil"
                  aria-label="Changer la photo de profil"
                  className="absolute bottom-1.5 right-1.5 w-8 h-8 rounded-full bg-black/75 hover:bg-[var(--accent)] border border-white/25 text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  {uploadingQuickPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleQuickUploadPhoto}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] truncate">
                  {displayName}
                </h1>
                {isCertified && (
                  <span
                    className="inline-flex items-center gap-1 text-sky-500 shrink-0"
                    title="Artiste certifié"
                  >
                    <BadgeCheck className="w-6 h-6" aria-label="Artiste certifié" />
                  </span>
                )}
              </div>

              <p className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-1.5">
                <span>{resolveFlag(artist)}</span>
                <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>
                  {artist.city ? `${artist.city}, ` : ''}
                  {artist.country}
                </span>
                {artist.genre ? ` · ${artist.genre}` : ''}
                <span>
                  · <strong className="text-[var(--text-primary)] font-mono tabular-nums">{artist.followersCount}</strong>{' '}
                  abonné{artist.followersCount > 1 ? 's' : ''}
                </span>
              </p>
            </div>
          </div>

          {isOwner ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
              >
                <Edit3 className="w-3.5 h-3.5" /> Modifier profil
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                <Link2 className="w-3.5 h-3.5" /> Ajouter un clip
              </button>
              <button
                type="button"
                onClick={() => {
                  setCampaignDraftClip(null);
                  setLaunchCampaignOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--accent-text)]"
              >
                <Plus className="w-3.5 h-3.5" /> Campagne ({viewPointsBalance} pt{viewPointsBalance > 1 ? 's' : ''})
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleToggleFollow}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                followed
                  ? 'bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                  : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
              }`}
            >
              {followed ? <UserCheck className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              {followed ? 'Suivi' : 'Suivre'}
            </button>
          )}
        </div>
      </section>

      {/* Clean 2-tab Bar */}
      <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] w-fit">
        <button
          type="button"
          onClick={() => setTab('clips')}
          className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
            tab === 'clips' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          Clips YouTube ({artistClips.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('about')}
          className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
            tab === 'about' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          À propos
        </button>
      </div>

      {/* Clips YouTube Tab */}
      {tab === 'clips' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {artistClips.length === 0 ? (
            <div className="sm:col-span-2 lg:col-span-3 p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)] space-y-3">
              <Video className="w-6 h-6 text-[var(--accent-text)] mx-auto" />
              <p>Aucun clip YouTube ajouté.</p>
              {isOwner && (
                <button
                  type="button"
                  onClick={onOpenImport}
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold"
                >
                  Ajouter mon premier clip
                </button>
              )}
            </div>
          ) : (
            artistClips.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden flex flex-col"
              >
                <div className="relative aspect-video bg-[var(--bg-elevated)]">
                  {m.thumbnailUrl && (
                    <img
                      src={m.thumbnailUrl}
                      alt={m.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  {m.externalId && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveWatchItem({
                          id: m.id,
                          youtubeId: m.externalId!,
                          title: m.title,
                          artistId: m.artistId,
                          artistName: m.artistName,
                          originalUrl: m.originalUrl,
                        })
                      }
                      aria-label={`Regarder ${m.title}`}
                      className="absolute inset-0 flex items-center justify-center"
                    >
                      <span className="px-4 py-2 rounded-full bg-black/80 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:bg-[var(--accent)] transition-colors">
                        <Play className="w-3.5 h-3.5" /> {isOwner ? 'Lire le clip' : 'Regarder (+1 pt)'}
                      </span>
                    </button>
                  )}
                </div>

                <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1">{m.title}</h3>
                    <p className="text-xs text-[var(--text-muted)]">{formatDateFr(m.createdAt)}</p>
                  </div>
                  <div className="pt-2 border-t border-[var(--border-faint)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    {isOwner && m.externalId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCampaignDraftClip({
                            youtubeId: m.externalId!,
                            originalUrl: m.originalUrl,
                            title: m.title,
                            thumbnailUrl: m.thumbnailUrl,
                          });
                          setLaunchCampaignOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-[var(--accent-text)] font-semibold hover:underline"
                      >
                        <Plus className="w-3 h-3" /> Campagne
                      </button>
                    ) : (
                      <span>{m.contentType}</span>
                    )}

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(m.originalUrl);
                          setCopiedClipId(m.id);
                          window.setTimeout(() => setCopiedClipId((prev) => (prev === m.id ? null : prev)), 2000);
                        }}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                      >
                        {copiedClipId === m.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-500" /> Copié
                          </>
                        ) : (
                          <>
                            <Share2 className="w-3 h-3" /> Partager
                          </>
                        )}
                      </button>
                      <a
                        href={m.originalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                      >
                        YouTube <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* À propos Tab */}
      {tab === 'about' && (
        <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
          {artist.bio ? (
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed max-w-3xl">{artist.bio}</p>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">Aucune biographie ajoutée.</p>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[var(--border-faint)] text-xs text-[var(--text-muted)]">
            <span>Membre depuis {formatDateFr(artist.createdAt)}</span>
            {artist.youtubeUrl && (
              <a
                href={artist.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
              >
                YouTube <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {artist.tiktokUrl && (
              <a
                href={artist.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
              >
                TikTok <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {artist.instagramUrl && (
              <a
                href={artist.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
              >
                Instagram <ExternalLink className="w-3 h-3" />
              </a>
            )}
            {artist.facebookUrl && (
              <a
                href={artist.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
              >
                Facebook <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Watch & Campaign Modals */}
      <YoutubeWatchModal
        item={activeWatchItem}
        onClose={() => setActiveWatchItem(null)}
        onSelectArtist={() => setActiveWatchItem(null)}
        onRewarded={(watchItem, result) => {
          onViewRewarded(watchItem.campaignId, result);
          onRefresh();
        }}
      />

      <LaunchViewCampaignModal
        open={launchCampaignOpen}
        viewPointsBalance={viewPointsBalance}
        initialClip={campaignDraftClip}
        recentClips={
          isOwner
            ? artistClips
                .filter((m) => Boolean(m.externalId))
                .map((m) => ({
                  youtubeId: m.externalId!,
                  originalUrl: m.originalUrl,
                  title: m.title,
                  thumbnailUrl: m.thumbnailUrl,
                }))
            : []
        }
        onClose={() => {
          setLaunchCampaignOpen(false);
          setCampaignDraftClip(null);
        }}
        onCreated={onViewCampaignCreated}
      />

      {/* Simplified Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">Modifier mon profil</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Fermer"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300">
                {editError}
              </div>
            )}

            {/* Cover & Profile Photo Uploaders */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden">
              <div className="relative h-28 bg-[var(--bg-elevated)]">
                <img
                  src={resolveAssetUrl(bannerURLDraft, STUDIO_ASSETS.eventShowcase)}
                  alt="Aperçu de la couverture"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-black/35 flex items-center justify-center gap-2 p-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/70 hover:bg-black/85 border border-white/20 text-[11px] font-semibold text-white cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingBanner ? 'Chargement...' : 'Couverture'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadCoverBanner}
                      className="hidden"
                    />
                  </label>
                  {bannerURLDraft && (
                    <button
                      type="button"
                      onClick={() => setBannerURLDraft('')}
                      className="px-2.5 py-1.5 rounded-lg bg-black/70 hover:bg-black/85 border border-white/20 text-[11px] text-white/90"
                    >
                      Retirer
                    </button>
                  )}
                </div>
              </div>

              <div className="px-4 pb-4 -mt-8 relative flex flex-wrap items-end gap-3">
                <div className="w-16 h-16 rounded-xl bg-[var(--bg-elevated)] border-2 border-[var(--bg-canvas)] overflow-hidden shrink-0 flex items-center justify-center text-lg font-bold text-[var(--accent-text)]">
                  {photoURLDraft ? (
                    <img
                      src={photoURLDraft}
                      alt="Aperçu photo de profil"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (stageName || artist.displayName).slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-primary)] cursor-pointer">
                    <Upload className="w-3 h-3 text-[var(--accent-text)]" />
                    {uploadingPhoto ? 'Chargement...' : 'Photo de profil'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadProfilePhoto}
                      className="hidden"
                    />
                  </label>
                  {photoURLDraft && (
                    <button
                      type="button"
                      onClick={() => setPhotoURLDraft('')}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Retirer
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom d’artiste *</label>
                <input
                  type="text"
                  required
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
                  placeholder="Afrobeats, Rap, Gospel..."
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
                <label className="block text-xs text-[var(--text-muted)] mb-1">Pays *</label>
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
                placeholder="Chaîne ou clip YouTube (https://...)"
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="url"
                value={instagramUrl}
                onChange={(e) => setInstagramUrl(e.target.value)}
                placeholder="Instagram (https://...)"
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="url"
                value={tiktokUrl}
                onChange={(e) => setTiktokUrl(e.target.value)}
                placeholder="TikTok (https://...)"
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="url"
                value={facebookUrl}
                onChange={(e) => setFacebookUrl(e.target.value)}
                placeholder="Facebook (https://...)"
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
