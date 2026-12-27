import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Award,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Flag,
  FolderKanban,
  Handshake,
  Link2,
  MapPin,
  MessageSquare,
  Music,
  Play,
  Plus,
  Send,
  Share2,
  Star,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { CollaborateModal } from '../components/CollaborateModal';
import { YoutubeWatchModal } from '../components/YoutubeWatchModal';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { resolveAssetUrl, STUDIO_ASSETS } from '../lib/assets';
import { COUNTRY_DIAL_OPTIONS } from '../lib/countries';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import { compressImageToDataUrl, isSafeImageUrl } from '../lib/imageUpload';
import { extractYoutubeVideoId, getYoutubeThumbnailUrl } from '../lib/youtube';
import {
  ALL_PROFESSIONS,
  AVAILABILITY_LABELS,
  Achievement,
  AvailabilityStatus,
  BADGE_DEFINITIONS,
  Campaign,
  EXPERIENCE_LABELS,
  ExperienceLevel,
  ExternalMedia,
  GENERATED_COVERS,
  Post,
  ProfessionCode,
  Project,
  ProjectReview,
  Track,
  UserPublic,
} from '../types/dti';

interface ArtistProfilePageProps {
  artistId: string;
  tracks: Track[];
  externalMedia: ExternalMedia[];
  posts: Post[];
  campaigns: Campaign[];
  projects: Project[];
  myProjects: Project[];
  achievements: Achievement[];
  onOpenPublish: () => void;
  onOpenImport: () => void;
  onNavigateWallet: () => void;
  onNavigateProjects?: () => void;
  onSelectTrack: (track: Track) => void;
  onRefresh: () => void;
}

export function ArtistProfilePage({
  artistId,
  tracks,
  externalMedia,
  posts,
  campaigns,
  projects,
  myProjects,
  achievements,
  onOpenPublish,
  onOpenImport,
  onNavigateWallet,
  onNavigateProjects,
  onSelectTrack,
  onRefresh,
}: ArtistProfilePageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen, refreshProfile } = useAuth();
  const { playTrack } = usePlayer();

  const [artist, setArtist] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'parcours' | 'tracks' | 'clips' | 'posts' | 'campaigns'>('parcours');
  const [editOpen, setEditOpen] = useState(false);
  const [activeYoutubeClip, setActiveYoutubeClip] = useState<ExternalMedia | null>(null);
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);

  // Social / Collab state
  const [followed, setFollowed] = useState(false);
  const [collabMode, setCollabMode] = useState<'DIRECT_COLLAB' | 'PROJECT_INVITE' | null>(null);
  const [notice, setNotice] = useState('');

  // Parcours data: reviews & member projects
  const [reviews, setReviews] = useState<ProjectReview[]>([]);
  const [participatedProjects, setParticipatedProjects] = useState<Project[]>([]);
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [savingReplyId, setSavingReplyId] = useState<string | null>(null);

  // Edit profile form
  const [stageName, setStageName] = useState('');
  const [profession, setProfession] = useState<ProfessionCode>('ARTISTE');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('INTERMEDIAIRE');
  const [availability, setAvailability] = useState<AvailabilityStatus>('DISPONIBLE');
  const [skillsList, setSkillsList] = useState<string[]>([]);
  const [skillDraft, setSkillDraft] = useState('');
  const [portfolioDraft, setPortfolioDraft] = useState('');
  const [portfolioLinks, setPortfolioLinks] = useState<string[]>([]);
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

  const loadArtistAndParcours = async () => {
    setLoading(true);
    try {
      const snap = await getDoc(doc(db, 'users', artistId));
      if (snap.exists()) {
        const data = snap.data() as UserPublic;
        setArtist(data);
        setStageName(data.stageName || '');
        setProfession((data.profession as ProfessionCode) || 'ARTISTE');
        setExperienceLevel(data.experienceLevel || 'INTERMEDIAIRE');
        setAvailability(data.availability || 'DISPONIBLE');
        setSkillsList(data.skills || []);
        setPortfolioLinks(data.portfolioLinks || []);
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

      // Load verified peer reviews
      const revSnap = await getDocs(
        query(collection(db, 'projectReviews'), where('targetUserId', '==', artistId))
      ).catch(() => null);
      if (revSnap) {
        setReviews(revSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectReview, 'id'>) })));
      } else {
        setReviews([]);
      }

      // Check follow status
      if (firebaseUser && firebaseUser.uid !== artistId) {
        const fSnap = await getDoc(doc(db, 'follows', `${firebaseUser.uid}_${artistId}`)).catch(() => null);
        setFollowed(Boolean(fSnap?.exists()));
      } else {
        setFollowed(false);
      }

      // Determine participated projects (owner or member)
      const memberChecks = await Promise.all(
        projects.map(async (pr) => {
          if (pr.ownerId === artistId) return pr;
          const mSnap = await getDoc(doc(db, 'projects', pr.id, 'members', artistId)).catch(() => null);
          return mSnap?.exists() ? pr : null;
        })
      );
      setParticipatedProjects(memberChecks.filter((p): p is Project => p !== null));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadArtistAndParcours();
  }, [artistId, firebaseUser?.uid, projects.length]);

  const isOwner = firebaseUser?.uid === artistId;
  const artistTracks = tracks.filter((t) => t.artistId === artistId);
  const artistClips = (() => {
    const seenYtIds = new Set<string>();
    const list: ExternalMedia[] = [];
    for (const m of externalMedia.filter((item) => item.artistId === artistId)) {
      const ytId = m.platform === 'YOUTUBE' ? m.externalId || extractYoutubeVideoId(m.originalUrl) : null;
      if (ytId) {
        if (seenYtIds.has(ytId)) continue;
        seenYtIds.add(ytId);
        list.push({ ...m, externalId: ytId, thumbnailUrl: getYoutubeThumbnailUrl(ytId, m.thumbnailUrl) });
      } else {
        list.push(m);
      }
    }
    for (const t of artistTracks) {
      const ytId = extractYoutubeVideoId(t.externalUrl);
      if (ytId && !seenYtIds.has(ytId)) {
        seenYtIds.add(ytId);
        list.push({
          id: `track-yt-${t.id}`,
          artistId: t.artistId,
          artistName: t.artistName,
          platform: 'YOUTUBE',
          originalUrl: t.externalUrl || `https://www.youtube.com/watch?v=${ytId}`,
          externalId: ytId,
          title: t.title,
          channelName: t.artistName,
          thumbnailUrl: getYoutubeThumbnailUrl(ytId),
          contentType: 'Clip',
          createdAt: t.createdAt,
        });
      }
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
  const artistPosts = posts.filter((p) => p.authorId === artistId);
  const artistCampaigns = campaigns.filter((c) => c.artistId === artistId);
  const artistAchievements = achievements.filter((a) => a.userId === artistId);
  const totalPlays = artistTracks.reduce((acc, t) => acc + t.totalPlays, 0);

  const computedReviewAvg =
    reviews.length > 0
      ? reviews.reduce((acc, r) => acc + r.overallScore, 0) / reviews.length
      : artist?.averageRating || 0;
  const computedReviewCount = reviews.length > 0 ? reviews.length : artist?.reviewsCount || 0;

  const resolveFlag = (user: UserPublic): string => {
    const match = COUNTRY_DIAL_OPTIONS.find(
      (c) =>
        (user.countryCode && c.code.toUpperCase() === user.countryCode.toUpperCase()) ||
        c.name.toLowerCase() === (user.country || '').toLowerCase()
    );
    return match ? match.flag : '🌍';
  };

  const resolveProfessionLabel = (user: UserPublic): string => {
    const found = ALL_PROFESSIONS.find((p) => p.code === user.profession);
    return found ? found.label : user.accountType;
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
      const [targetSnap, actorSnap] = await Promise.all([
        getDoc(targetRef),
        getDoc(actorRef),
      ]);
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
          title: 'Nouveau suiveur Les Dominants',
          message: `${actorName} suit désormais ton parcours professionnel.`,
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

  const handleAddSkill = () => {
    const clean = clampStr(skillDraft, 40);
    if (!clean) return;
    if (skillsList.length >= 20 || skillsList.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkillDraft('');
      return;
    }
    setSkillsList((prev) => [...prev, clean]);
    setSkillDraft('');
  };

  const handleAddPortfolioLink = () => {
    const clean = clampStr(portfolioDraft, 300);
    if (!clean.startsWith('https://')) {
      setEditError('Chaque lien de portfolio doit commencer par https://');
      return;
    }
    if (portfolioLinks.length >= 8) return;
    setEditError('');
    setPortfolioLinks((prev) => [...prev, clean]);
    setPortfolioDraft('');
  };

  const handleUploadProfilePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditError('');
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 280,
        maxHeight: 280,
        maxLength: 60000,
        quality: 0.84,
      });
      setPhotoURLDraft(dataUrl);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors du chargement de la photo de profil.');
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
        maxWidth: 1200,
        maxHeight: 420,
        maxLength: 170000,
        quality: 0.82,
      });
      setBannerURLDraft(dataUrl);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erreur lors du chargement de la photo de couverture.');
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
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
        setEditError('Photo de profil invalide (importez une image ou une URL https:// valide).');
        setSaving(false);
        return;
      }
      if (!isSafeImageUrl(cleanBanner, 180000)) {
        setEditError('Photo de couverture invalide (importez une image ou une URL https:// valide).');
        setSaving(false);
        return;
      }

      const profDef = ALL_PROFESSIONS.find((p) => p.code === profession);
      const keepPrivilegedRole = ['ADMIN', 'SUPER_ADMIN', 'MODERATOR'].includes(artist.role);

      const updatePayload: Record<string, unknown> = {
        country: clampStr(country, 80) || artist.country,
        profession,
        accountType: profDef ? profDef.accountType : artist.accountType,
        role: keepPrivilegedRole ? artist.role : profDef ? profDef.userRole : artist.role,
        experienceLevel,
        availability,
        skills: skillsList.slice(0, 20),
        portfolioLinks: portfolioLinks.slice(0, 8),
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
      setNotice('Profil professionnel Les Dominants mis à jour.');
      onRefresh();
    } catch {
      setEditError('Impossible de sauvegarder vos modifications.');
    } finally {
      setSaving(false);
    }
  };

  const handleReplyReview = async (review: ProjectReview) => {
    const text = clampStr(replyTexts[review.id] || '', 600);
    if (!isOwner || !text) return;
    setSavingReplyId(review.id);
    try {
      await updateDoc(doc(db, 'projectReviews', review.id), {
        responseText: text,
      });
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, responseText: text } : r)));
      setReplyTexts((prev) => ({ ...prev, [review.id]: '' }));
    } finally {
      setSavingReplyId(null);
    }
  };

  const handleReportReview = async (review: ProjectReview) => {
    if (!isVerifiedMember || !firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    try {
      await updateDoc(doc(db, 'projectReviews', review.id), { reported: true });
      await addDoc(collection(db, 'reports'), {
        reporterId: firebaseUser.uid,
        targetType: 'REVIEW',
        targetId: review.id,
        reason: `Signalement d’une évaluation sur le projet ${review.projectTitle}`.slice(0, 480),
        status: 'OPEN',
        createdAt: serverTimestamp(),
      });
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, reported: true } : r)));
      setNotice('Évaluation signalée aux modérateurs DTI.');
    } catch {
      setNotice('Impossible de signaler cet avis.');
    }
  };

  if (loading) {
    return <div className="h-64 rounded-2xl bg-[var(--bg-surface)] animate-pulse" />;
  }

  if (!artist) {
    return (
      <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
        Profil membre introuvable.
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-4 min-w-0">
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Banner & Identity */}
      <section className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden">
        <div className="h-44 sm:h-56 relative bg-[var(--bg-elevated)]">
          <img
            src={resolveAssetUrl(artist.bannerURL, STUDIO_ASSETS.eventShowcase)}
            alt="Bannière membre Les Dominants"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-surface)] via-[var(--bg-surface)]/35 to-transparent" />
        </div>

        <div className="px-5 sm:px-6 pb-6 -mt-12 relative flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-4">
            <div className="w-24 h-24 rounded-2xl bg-[var(--bg-elevated)] border-2 border-[var(--bg-surface)] overflow-hidden shrink-0 flex items-center justify-center text-2xl font-bold text-[var(--accent-text)] shadow-sm">
              {artist.photoURL ? (
                <img src={artist.photoURL} alt={artist.displayName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
              ) : (
                (artist.stageName || artist.displayName).slice(0, 2).toUpperCase()
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-[var(--accent-text)]">{resolveProfessionLabel(artist)}</span>
                <span className="text-[var(--text-muted)]">· @{artist.username} · Les Dominants</span>
                {artist.availability && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                      artist.availability === 'DISPONIBLE'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    }`}
                  >
                    {AVAILABILITY_LABELS[artist.availability]}
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                {artist.stageName || artist.displayName}
              </h1>
              <p className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-1.5">
                <span>{resolveFlag(artist)}</span>
                <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>
                  {artist.city ? `${artist.city}, ` : ''}
                  {artist.country}
                </span>
                {artist.genre ? ` · ${artist.genre}` : ''}
                {artist.experienceLevel ? ` · ${EXPERIENCE_LABELS[artist.experienceLevel]}` : ''}
                <span className="opacity-70">· Membre depuis {formatDateFr(artist.createdAt)}</span>
              </p>
            </div>
          </div>

          {isOwner ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
              >
                <Edit3 className="w-3.5 h-3.5" /> Modifier profil & rôle
              </button>
              <button
                type="button"
                onClick={onOpenPublish}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                <Upload className="w-3.5 h-3.5" /> Publier un son
              </button>
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
              >
                <Link2 className="w-3.5 h-3.5" /> Importer clip
              </button>
              <button
                type="button"
                onClick={onNavigateWallet}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--accent-text)]"
              >
                Portefeuille
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleFollow}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  followed
                    ? 'bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                    : 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-white'
                }`}
              >
                {followed ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                {followed ? 'Suivi' : 'Suivre'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isVerifiedMember) {
                    setAuthModalOpen(true);
                    return;
                  }
                  setCollabMode('DIRECT_COLLAB');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                <Handshake className="w-3.5 h-3.5" /> Collaborer
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isVerifiedMember) {
                    setAuthModalOpen(true);
                    return;
                  }
                  setCollabMode('PROJECT_INVITE');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
              >
                <Send className="w-3.5 h-3.5 text-[var(--accent-text)]" /> Inviter dans un projet
              </button>
            </div>
          )}
        </div>

        <div className="px-5 sm:px-6 pb-6 space-y-4">
          {artist.bio && <p className="text-sm text-[var(--text-muted)] max-w-3xl leading-relaxed">{artist.bio}</p>}

          {/* Skills & Badges */}
          {(artist.skills?.length || 0) > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(artist.skills || []).map((skill) => (
                <span
                  key={skill}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-xs text-[var(--text-secondary)]"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          {(artist.badges?.length || 0) > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {(artist.badges || []).map((b) => (
                <span
                  key={b}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-semibold"
                >
                  <Award className="w-3.5 h-3.5" />
                  {BADGE_DEFINITIONS[b]?.label || b}
                </span>
              ))}
            </div>
          )}

          {/* External & Portfolio Links */}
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
            {(artist.portfolioLinks || []).map((link, idx) => (
              <a
                key={`${link}_${idx}`}
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
              >
                Portfolio #{idx + 1} <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-[var(--border-faint)]">
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Suiveurs DTI</p>
              <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">{artist.followersCount}</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Projets collaboratifs</p>
              <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">
                {participatedProjects.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Écoutes internes</p>
              <p className="text-lg font-mono font-bold text-[var(--accent-text)] tabular-nums">{totalPlays}</p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Morceaux / Clips</p>
              <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums">
                {artistTracks.length} / {artistClips.length}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-muted)]">Évaluations vérifiées</p>
              <p className="text-lg font-mono font-bold text-[var(--text-primary)] tabular-nums flex items-center gap-1">
                {computedReviewCount > 0 ? (
                  <>
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    {computedReviewAvg.toFixed(1)} ({computedReviewCount})
                  </>
                ) : (
                  '—'
                )}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] w-fit overflow-x-auto max-w-full">
        {[
          { id: 'parcours', label: `Mon Parcours (${participatedProjects.length})` },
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

      {/* MON PARCOURS */}
      {tab === 'parcours' && (
        <div className="space-y-6">
          {/* Projets participés */}
          <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <FolderKanban className="w-4 h-4 text-[var(--accent-text)]" />
                Projets & Collaborations vérifiés ({participatedProjects.length})
              </h2>
              {onNavigateProjects && (
                <button
                  type="button"
                  onClick={onNavigateProjects}
                  className="text-xs font-semibold text-[var(--accent-text)] hover:underline"
                >
                  Explorer les projets →
                </button>
              )}
            </div>

            {participatedProjects.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Aucun projet collaboratif enregistré pour l’instant. Rejoignez un projet ou lancez le vôtre depuis l’onglet Projets.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {participatedProjects.map((pr) => {
                  const pct = pr.tasksTotal > 0 ? Math.round((pr.tasksCompleted / pr.tasksTotal) * 100) : 0;
                  return (
                    <div
                      key={pr.id}
                      className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--accent-text)]">
                          {pr.projectType} · {pr.status}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          {pr.ownerId === artistId ? 'Porteur / Manager' : 'Collaborateur'}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">{pr.title}</h3>
                      <p className="text-xs text-[var(--text-muted)] line-clamp-2">{pr.description}</p>
                      <div className="pt-1 flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                        <span>{pr.membersCount} membre(s)</span>
                        <span>Progression : {pct}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Distinctions */}
          <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Award className="w-4 h-4 text-[var(--accent-text)]" />
              Badges & Distinctions officielles ({artistAchievements.length})
            </h2>
            {artistAchievements.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Aucune distinction officielle décernée pour le moment. Participez aux projets et aux challenges pour débloquer des badges Les Dominants.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {artistAchievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] flex items-start gap-3"
                  >
                    <Award className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-[var(--text-primary)]">
                        {BADGE_DEFINITIONS[ach.badgeCode]?.label || ach.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">{ach.reason}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">{formatDateFr(ach.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Évaluations vérifiées post-projet */}
          <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[var(--accent-text)]" />
              Évaluations de collaborateurs ({reviews.length})
            </h2>

            {reviews.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Aucune évaluation vérifiée reçue pour le moment. Les avis ne peuvent être publiés que par des membres ayant collaboré sur un même projet.
              </p>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[var(--text-primary)]">
                          {rev.reviewerName} · <span className="text-[var(--accent-text)]">{rev.projectTitle}</span>
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">{formatDateFr(rev.createdAt)}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono font-bold text-[var(--text-primary)]">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          {rev.overallScore.toFixed(1)} / 5
                        </span>
                        {!rev.reported && (
                          <button
                            type="button"
                            onClick={() => handleReportReview(rev)}
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-text)]"
                          >
                            <Flag className="w-3 h-3" /> Signaler
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>Communication : {rev.communicationScore}/5</span>
                      <span>Engagement : {rev.commitmentScore}/5</span>
                      <span>Créativité : {rev.creativityScore}/5</span>
                      <span>Sérieux : {rev.professionalismScore}/5</span>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{rev.comment}</p>

                    {rev.responseText ? (
                      <div className="p-3 rounded-lg bg-[var(--bg-surface)] border-l-2 border-[var(--accent)] text-xs">
                        <p className="font-semibold text-[var(--text-primary)]">Réponse de {artist.stageName || artist.displayName} :</p>
                        <p className="text-[var(--text-muted)] mt-0.5">{rev.responseText}</p>
                      </div>
                    ) : (
                      isOwner && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={replyTexts[rev.id] || ''}
                            onChange={(e) => setReplyTexts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                            placeholder="Répondre avec courtoisie à cet avis..."
                            className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                          />
                          <button
                            type="button"
                            disabled={savingReplyId === rev.id}
                            onClick={() => handleReplyReview(rev)}
                            className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                          >
                            {savingReplyId === rev.id ? '...' : 'Répondre'}
                          </button>
                        </div>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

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
        <div className="space-y-4">
          {firebaseUser?.uid === artistId && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors"
              >
                <Video className="w-4 h-4" />
                Ajouter un lien YouTube
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {artistClips.length === 0 ? (
              <div className="sm:col-span-2 lg:col-span-3 p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)] space-y-2">
                <Video className="w-6 h-6 text-[var(--accent-text)] mx-auto" />
                <p>Aucun clip externe importé pour l’instant.</p>
                {firebaseUser?.uid === artistId && (
                  <p>Collez le lien de votre musique YouTube pour la rendre visible et visionnable directement sur la plateforme.</p>
                )}
              </div>
            ) : (
              artistClips.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-video bg-[var(--bg-elevated)]">
                    {m.thumbnailUrl ? (
                      <img
                        src={m.thumbnailUrl}
                        alt={m.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                        {m.platform}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                    {m.platform === 'YOUTUBE' && m.externalId ? (
                      <button
                        type="button"
                        onClick={() => setActiveYoutubeClip(m)}
                        aria-label={`Regarder ${m.title}`}
                        className="absolute inset-0 flex items-center justify-center"
                      >
                        <span className="px-4 py-2 rounded-full bg-black/80 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:bg-[var(--accent)] transition-colors">
                          <Play className="w-3.5 h-3.5" /> Regarder le clip
                        </span>
                      </button>
                    ) : (
                      <a
                        href={m.originalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="absolute inset-0 flex items-center justify-center"
                      >
                        <span className="px-4 py-2 rounded-full bg-black/80 border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:bg-[var(--accent)] transition-colors">
                          <ExternalLink className="w-3.5 h-3.5" /> Ouvrir
                        </span>
                      </a>
                    )}
                  </div>
                  <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <p className="text-[11px] text-[var(--accent-text)]">Clip {m.platform} · {m.contentType}</p>
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] line-clamp-1 mt-0.5">{m.title}</h3>
                      <p className="text-xs text-[var(--text-muted)] truncate">{m.channelName || m.originalUrl}</p>
                    </div>
                    <div className="pt-2 border-t border-[var(--border-faint)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span>{formatDateFr(m.createdAt)}</span>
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

          <YoutubeWatchModal
            item={
              activeYoutubeClip && activeYoutubeClip.externalId
                ? {
                    id: activeYoutubeClip.id,
                    youtubeId: activeYoutubeClip.externalId,
                    title: activeYoutubeClip.title,
                    artistId: activeYoutubeClip.artistId,
                    artistName: activeYoutubeClip.artistName,
                    originalUrl: activeYoutubeClip.originalUrl,
                  }
                : null
            }
            onClose={() => setActiveYoutubeClip(null)}
            onSelectArtist={() => setActiveYoutubeClip(null)}
            onRewarded={() => {
              onRefresh();
            }}
          />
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
              Aucune campagne active pour ce profil.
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

      {/* Enhanced Edit Profile & Career Evolution Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">Mon profil professionnel Les Dominants</h2>
                <p className="text-xs text-[var(--text-muted)]">Faites évoluer votre rôle, vos compétences et votre disponibilité sans perdre votre historique.</p>
              </div>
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

            {/* Photo de couverture & photo de profil */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden">
              <div className="relative h-28 sm:h-32 bg-[var(--bg-elevated)]">
                <img
                  src={resolveAssetUrl(bannerURLDraft, STUDIO_ASSETS.eventShowcase)}
                  alt="Aperçu de la couverture"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-black/35 flex items-center justify-center gap-2 p-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/70 hover:bg-black/85 border border-white/20 text-[11px] font-semibold text-white cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingBanner ? 'Chargement...' : 'Changer la couverture'}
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

              <div className="px-4 pb-4 -mt-8 relative flex flex-wrap items-end justify-between gap-3">
                <div className="flex items-end gap-3">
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
                <p className="text-[10px] text-[var(--text-muted)] pb-1">PNG, JPG ou WebP — optimisé automatiquement</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom de scène / Signature</label>
                <input
                  type="text"
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Métier principal (18 rôles)</label>
                <select
                  value={profession}
                  onChange={(e) => setProfession(e.target.value as ProfessionCode)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {ALL_PROFESSIONS.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Disponibilité</label>
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as AvailabilityStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {(Object.keys(AVAILABILITY_LABELS) as AvailabilityStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {AVAILABILITY_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Niveau d’expérience</label>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {(Object.keys(EXPERIENCE_LABELS) as ExperienceLevel[]).map((k) => (
                    <option key={k} value={k}>
                      {EXPERIENCE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Genre musical principal</label>
                <input
                  type="text"
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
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
            </div>

            {/* Compétences */}
            <div className="space-y-2">
              <label className="block text-xs text-[var(--text-muted)]">Compétences clés ({skillsList.length}/20)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={skillDraft}
                  onChange={(e) => setSkillDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSkill();
                    }
                  }}
                  placeholder="Ex: Mixage voix, Montage clip, Toplining, Direction artistique..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleAddSkill}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Ajouter
                </button>
              </div>
              {skillsList.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {skillsList.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-xs text-[var(--text-primary)]"
                    >
                      {s}
                      <button
                        type="button"
                        onClick={() => setSkillsList((prev) => prev.filter((item) => item !== s))}
                        className="text-[var(--text-muted)] hover:text-[var(--accent-text)]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Portfolio Links */}
            <div className="space-y-2">
              <label className="block text-xs text-[var(--text-muted)]">Liens Portfolio / Réalisations (HTTPS, max 8)</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={portfolioDraft}
                  onChange={(e) => setPortfolioDraft(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleAddPortfolioLink}
                  className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
                >
                  Ajouter lien
                </button>
              </div>
              {portfolioLinks.length > 0 && (
                <div className="space-y-1">
                  {portfolioLinks.map((lnk, i) => (
                    <div key={`${lnk}_${i}`} className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-xs">
                      <span className="truncate text-[var(--accent-text)]">{lnk}</span>
                      <button
                        type="button"
                        onClick={() => setPortfolioLinks((prev) => prev.filter((_, idx) => idx !== i))}
                        className="text-[var(--text-muted)] hover:text-red-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Biographie & Présentation</label>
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

      {collabMode && (
        <CollaborateModal
          recipient={artist}
          myProjects={myProjects}
          defaultMode={collabMode}
          onClose={() => setCollabMode(null)}
          onSent={(msg) => setNotice(msg)}
        />
      )}
    </div>
  );
}
