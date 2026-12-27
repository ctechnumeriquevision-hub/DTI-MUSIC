import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Compass,
  Crown,
  FolderKanban,
  Globe2,
  LogOut,
  Megaphone,
  Menu,
  Monitor,
  Moon,
  Shield,
  Sun,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImportExternalModal } from './components/ImportExternalModal';
import { NotificationsModal } from './components/NotificationsModal';
import { PublishTrackModal } from './components/PublishTrackModal';
import { TrackDetailModal } from './components/TrackDetailModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PlayerProvider } from './contexts/PlayerContext';
import { ThemeMode, ThemeProvider, useTheme } from './contexts/ThemeContext';
import { db } from './lib/firebase';
import { toTimestampMs } from './lib/youtube';
import { AdminPage } from './pages/AdminPage';
import { ArtistProfilePage } from './pages/ArtistProfilePage';
import { CampaignsPage } from './pages/CampaignsPage';
import { CommunityPage } from './pages/CommunityPage';
import { DiscoveryPage } from './pages/DiscoveryPage';
import { EcosystemPage } from './pages/EcosystemPage';
import { HallOfFamePage } from './pages/HallOfFamePage';
import { ProjectsPage } from './pages/ProjectsPage';
import { TalentsPage } from './pages/TalentsPage';
import { WalletPage } from './pages/WalletPage';
import {
  Achievement,
  AdminSettings,
  Campaign,
  CampaignPackage,
  Challenge,
  DtiEvent,
  DtiNotification,
  ExternalMedia,
  HeroSlide,
  HeroSlideTarget,
  MediaArticle,
  Playlist,
  Post,
  Project,
  Track,
  UserPublic,
  VideoViewCampaign,
} from './types/dti';

type PageView =
  | 'discovery'
  | 'projects'
  | 'talents'
  | 'community'
  | 'campaigns'
  | 'ecosystem'
  | 'halloffame'
  | 'wallet'
  | 'artist'
  | 'admin';

const DEFAULT_BRAND_NAME = 'DTI MUSIC';
const BRANDING_CACHE_KEY = 'dti_branding_cache_v1';

interface CachedBranding {
  brandName: string;
  brandLogoUrl: string;
}

function readCachedBranding(): CachedBranding {
  try {
    const raw = window.localStorage.getItem(BRANDING_CACHE_KEY);
    if (!raw) return { brandName: DEFAULT_BRAND_NAME, brandLogoUrl: '' };
    const parsed = JSON.parse(raw) as Partial<CachedBranding>;
    const name = typeof parsed?.brandName === 'string' && parsed.brandName.trim() ? parsed.brandName.trim().slice(0, 60) : DEFAULT_BRAND_NAME;
    const logo = typeof parsed?.brandLogoUrl === 'string' ? parsed.brandLogoUrl.trim() : '';
    const safeLogo =
      !logo ||
      logo.length > 180000 ||
      !(
        /^https:\/\/.+/.test(logo) ||
        /^\.\/.+/.test(logo) ||
        /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo)
      )
        ? ''
        : logo;
    return { brandName: name, brandLogoUrl: safeLogo };
  } catch {
    return { brandName: DEFAULT_BRAND_NAME, brandLogoUrl: '' };
  }
}

function writeCachedBranding(branding: CachedBranding): void {
  try {
    window.localStorage.setItem(BRANDING_CACHE_KEY, JSON.stringify(branding));
  } catch {
    // ignore storage errors
  }
}

function DtiMusicShell() {
  const {
    firebaseUser,
    profile,
    cachedUserHint,
    loading: authLoading,
    isAdmin,
    setAuthModalOpen,
    signOutUser,
  } = useAuth();
  const { mode, resolvedTheme, setMode } = useTheme();

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const pendingAdminShortcutRef = useRef(false);
  const [view, setView] = useState<PageView>('discovery');
  const [selectedArtistId, setSelectedArtistId] = useState<string>('');
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [branding, setBranding] = useState<CachedBranding>(() => readCachedBranding());

  const [loading, setLoading] = useState(true);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [externalMedia, setExternalMedia] = useState<ExternalMedia[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [artists, setArtists] = useState<UserPublic[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [notifications, setNotifications] = useState<DtiNotification[]>([]);
  const [packages, setPackages] = useState<CampaignPackage[]>([]);
  const [activeCampaigns, setActiveCampaigns] = useState<Campaign[]>([]);
  const [myCampaigns, setMyCampaigns] = useState<Campaign[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [articles, setArticles] = useState<MediaArticle[]>([]);
  const [events, setEvents] = useState<DtiEvent[]>([]);
  const [adminSettings, setAdminSettings] = useState<AdminSettings | null>(null);
  const [viewPointsBalance, setViewPointsBalance] = useState<number>(0);
  const [activeViewCampaigns, setActiveViewCampaigns] = useState<VideoViewCampaign[]>([]);
  const [myViewCampaigns, setMyViewCampaigns] = useState<VideoViewCampaign[]>([]);
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);

  const fetchPlatformData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        tracksSnap,
        mediaSnap,
        playlistsSnap,
        postsSnap,
        usersSnap,
        publicProjectsSnap,
        achievementsSnap,
        pkgSnap,
        activeCampSnap,
        challengesSnap,
        articlesSnap,
        eventsSnap,
        settingsSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'tracks'), where('visibility', '==', 'PUBLIC'), orderBy('createdAt', 'desc'))).catch(
          () => null
        ),
        getDocs(
          query(
            collection(db, 'externalMedia'),
            where('platform', 'in', ['YOUTUBE', 'SOUNDCLOUD', 'AUDIOMACK', 'TIKTOK', 'FACEBOOK', 'INSTAGRAM']),
            limit(100)
          )
        ).catch((err) => {
          console.error('Failed to load externalMedia:', err);
          return null;
        }),
        getDocs(query(collection(db, 'playlists'), where('kind', 'in', ['PUBLIC', 'ARTIST', 'EDITORIAL']))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'posts'), where('status', '==', 'ACTIVE'), orderBy('createdAt', 'desc'))).catch(
          () => null
        ),
        getDocs(collection(db, 'users')).catch(() => null),
        getDocs(query(collection(db, 'projects'), where('visibility', '==', 'PUBLIC'), orderBy('createdAt', 'desc'))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'achievements'), orderBy('createdAt', 'desc'))).catch(() => null),
        getDocs(query(collection(db, 'campaignPackages'), where('status', '==', 'ACTIVE'))).catch(() => null),
        getDocs(query(collection(db, 'campaigns'), where('status', '==', 'ACTIVE'))).catch(() => null),
        getDocs(query(collection(db, 'challenges'), orderBy('createdAt', 'desc'))).catch(() => null),
        getDocs(query(collection(db, 'mediaArticles'), where('published', '==', true), orderBy('createdAt', 'desc'))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'events'), orderBy('createdAt', 'desc'))).catch(() => null),
        getDoc(doc(db, 'adminSettings', 'global')).catch(() => null),
      ]);

      if (tracksSnap) setTracks(tracksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Track, 'id'>) })));
      if (mediaSnap) {
        const sortedMedia = mediaSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ExternalMedia, 'id'>) }))
          .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
        setExternalMedia(sortedMedia);
      }
      if (playlistsSnap) {
        const publicPl = playlistsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Playlist, 'id'>) }));
        if (firebaseUser) {
          const personalSnap = await getDocs(
            query(collection(db, 'playlists'), where('ownerId', '==', firebaseUser.uid))
          ).catch(() => null);
          if (personalSnap) {
            const merged = new Map<string, Playlist>();
            publicPl.forEach((p) => merged.set(p.id, p));
            personalSnap.docs.forEach((d) => merged.set(d.id, { id: d.id, ...(d.data() as Omit<Playlist, 'id'>) }));
            setPlaylists(Array.from(merged.values()));
          } else {
            setPlaylists(publicPl);
          }
        } else {
          setPlaylists(publicPl);
        }
      }
      if (postsSnap) setPosts(postsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) })));
      if (usersSnap) {
        const sortedUsers = usersSnap.docs
          .map((d) => d.data() as UserPublic)
          .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
        setArtists(sortedUsers);
      }
      if (achievementsSnap) {
        setAchievements(achievementsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Achievement, 'id'>) })));
      }

      // Merge public projects + user-owned private projects
      const mergedProjects = new Map<string, Project>();
      if (publicProjectsSnap) {
        publicProjectsSnap.docs.forEach((d) =>
          mergedProjects.set(d.id, { id: d.id, ...(d.data() as Omit<Project, 'id'>) })
        );
      }
      if (firebaseUser) {
        const myProjectsSnap = await getDocs(
          query(collection(db, 'projects'), where('ownerId', '==', firebaseUser.uid))
        ).catch(() => null);
        if (myProjectsSnap) {
          myProjectsSnap.docs.forEach((d) =>
            mergedProjects.set(d.id, { id: d.id, ...(d.data() as Omit<Project, 'id'>) })
          );
        }
      }
      setProjects(Array.from(mergedProjects.values()));

      if (pkgSnap) setPackages(pkgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CampaignPackage, 'id'>) })));
      if (activeCampSnap) {
        setActiveCampaigns(activeCampSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Campaign, 'id'>) })));
      }
      if (challengesSnap) {
        setChallenges(challengesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Challenge, 'id'>) })));
      }
      if (articlesSnap) {
        setArticles(articlesSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MediaArticle, 'id'>) })));
      }
      if (eventsSnap) setEvents(eventsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DtiEvent, 'id'>) })));
      if (settingsSnap?.exists()) {
        const loadedSettings = settingsSnap.data() as AdminSettings;
        setAdminSettings(loadedSettings);
        const nextBranding: CachedBranding = {
          brandName: (loadedSettings.brandName || '').trim() || DEFAULT_BRAND_NAME,
          brandLogoUrl: (loadedSettings.brandLogoUrl || '').trim(),
        };
        setBranding(nextBranding);
        writeCachedBranding(nextBranding);
      }

      if (firebaseUser) {
        const myCampSnap = await getDocs(
          query(collection(db, 'campaigns'), where('artistId', '==', firebaseUser.uid))
        ).catch(() => null);
        if (myCampSnap) {
          setMyCampaigns(myCampSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Campaign, 'id'>) })));
        }
      } else {
        setMyCampaigns([]);
      }
    } finally {
      setLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    void fetchPlatformData();
  }, [fetchPlatformData]);

  // Real-time notifications listener for signed-in users
  useEffect(() => {
    if (!firebaseUser) {
      setNotifications([]);
      return;
    }
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', firebaseUser.uid),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setNotifications(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DtiNotification, 'id'>) })));
      },
      () => {
        setNotifications([]);
      }
    );
    return () => unsub();
  }, [firebaseUser]);

  // Real-time active YouTube view campaigns listener (live progress & auto-removal on completion)
  useEffect(() => {
    const q = query(
      collection(db, 'videoViewCampaigns'),
      where('status', '==', 'ACTIVE'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const live = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<VideoViewCampaign, 'id'>) }))
          .filter((c) => c.status === 'ACTIVE' && c.completedViews < c.targetViews)
          .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
        setActiveViewCampaigns(live);
      },
      (err) => {
        console.error('Failed to sync active videoViewCampaigns:', err);
      }
    );
    return () => unsub();
  }, []);

  // Real-time active homepage announcement slides
  useEffect(() => {
    const q = query(
      collection(db, 'heroSlides'),
      where('active', '==', true),
      limit(10)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const live = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<HeroSlide, 'id'>) }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setHeroSlides(live);
      },
      () => {
        setHeroSlides([]);
      }
    );
    return () => unsub();
  }, []);

  // Real-time user view-points wallet & own campaigns listeners
  useEffect(() => {
    if (!firebaseUser) {
      setViewPointsBalance(0);
      setMyViewCampaigns([]);
      return;
    }
    const unsubWallet = onSnapshot(
      doc(db, 'viewPointWallets', firebaseUser.uid),
      (snap) => {
        setViewPointsBalance(snap.exists() ? Number(snap.data().balance) || 0 : 0);
      },
      (err) => {
        console.error('Failed to sync viewPointWallets:', err);
      }
    );
    const qMine = query(
      collection(db, 'videoViewCampaigns'),
      where('artistId', '==', firebaseUser.uid),
      limit(50)
    );
    const unsubMine = onSnapshot(
      qMine,
      (snap) => {
        const sortedMine = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<VideoViewCampaign, 'id'>) }))
          .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
        setMyViewCampaigns(sortedMine);
      },
      (err) => {
        console.error('Failed to sync my videoViewCampaigns:', err);
      }
    );
    return () => {
      unsubWallet();
      unsubMine();
    };
  }, [firebaseUser]);

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [view, selectedArtistId]);

  useEffect(() => {
    const activeBrand = branding.brandName || DEFAULT_BRAND_NAME;
    document.title = `${activeBrand} — Discover. Connect. Create. Rise.`;
  }, [branding.brandName]);

  // Global keyboard shortcut to jump straight to Admin Console:
  // Ctrl+Shift+A / Cmd+Shift+A or Alt+Shift+A
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      const key = e.key.toLowerCase();
      const isAdminShortcut =
        ((e.ctrlKey || e.metaKey) && e.shiftKey && key === 'a') ||
        (e.altKey && e.shiftKey && key === 'a');

      if (!isAdminShortcut) return;
      e.preventDefault();
      setMobileMenuOpen(false);
      pendingAdminShortcutRef.current = false;
      setView('admin');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleBrandingUpdated = useCallback((brandName: string, brandLogoUrl: string) => {
    const next: CachedBranding = {
      brandName: brandName.trim() || DEFAULT_BRAND_NAME,
      brandLogoUrl: brandLogoUrl.trim(),
    };
    setBranding(next);
    writeCachedBranding(next);
  }, []);

  const myProjects = useMemo(
    () => (firebaseUser ? projects.filter((p) => p.ownerId === firebaseUser.uid) : []),
    [projects, firebaseUser]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const openArtistProfile = (uid: string) => {
    setSelectedArtistId(uid);
    setView('artist');
    setMobileMenuOpen(false);
  };

  const navigateTo = (nextView: PageView) => {
    setView(nextView);
    setMobileMenuOpen(false);
  };

  const handlePostLoginRedirect = (signedProfile: UserPublic | null) => {
    if (pendingAdminShortcutRef.current) {
      pendingAdminShortcutRef.current = false;
      setView('admin');
      return;
    }
    if (!signedProfile) return;
    if ((signedProfile.role === 'ADMIN' || signedProfile.role === 'SUPER_ADMIN') && firebaseUser?.emailVerified) {
      setView('admin');
      return;
    }
    if (signedProfile.role === 'MANAGER' || signedProfile.role === 'PRODUCER') {
      setView('projects');
      return;
    }
    if (signedProfile.role === 'ARTIST') {
      setSelectedArtistId(signedProfile.uid);
      setView('artist');
      return;
    }
    setView('discovery');
  };

  const desktopNavItems: Array<{ id: PageView; label: string }> = [
    { id: 'discovery', label: 'Découverte' },
    { id: 'projects', label: 'Projets' },
    { id: 'community', label: 'Social' },
    { id: 'ecosystem', label: 'Écosystème' },
    { id: 'halloffame', label: 'Hall of Fame' },
    { id: 'campaigns', label: 'Campagnes' },
    { id: 'wallet', label: 'Portefeuille' },
  ];

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: 'light', label: 'Journée', icon: Sun },
    { id: 'dark', label: 'Nuit', icon: Moon },
    { id: 'auto', label: 'Auto', icon: Monitor },
  ];

  const isSecondaryView =
    view === 'campaigns' ||
    view === 'ecosystem' ||
    view === 'halloffame' ||
    view === 'wallet' ||
    view === 'artist' ||
    view === 'admin';

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col transition-colors duration-200">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="shrink-0 z-30 bg-[var(--bg-header)] backdrop-blur-md border-b border-[var(--border-subtle)] pt-[env(safe-area-inset-top)]">
        <div className="max-w-7xl mx-auto pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 h-13 sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Single-element Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('discovery')}
            className="text-base sm:text-lg font-display font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 flex items-center gap-2 min-h-[40px] max-w-[180px] sm:max-w-[240px]"
          >
            <img
              src={branding.brandLogoUrl || `${import.meta.env.BASE_URL}icon.svg`}
              alt={`Logo ${branding.brandName || DEFAULT_BRAND_NAME}`}
              className="w-8 h-8 rounded-lg shrink-0 object-cover bg-[#09090D]"
            />
            <span className="truncate">{branding.brandName || DEFAULT_BRAND_NAME}</span>
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden lg:flex items-center gap-4 xl:gap-5 text-xs xl:text-sm font-medium text-[var(--text-muted)]">
            {desktopNavItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`whitespace-nowrap shrink-0 transition-colors py-1 ${
                    active
                      ? 'text-[var(--text-primary)] border-b-2 border-[var(--accent)]'
                      : 'hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                title="Console Admin (Ctrl + Maj + A)"
                className={`whitespace-nowrap shrink-0 transition-colors py-1 inline-flex items-center gap-1 ${
                  view === 'admin'
                    ? 'text-[var(--accent-text)] border-b-2 border-[var(--accent)]'
                    : 'text-[var(--accent-text)] opacity-80 hover:opacity-100'
                }`}
              >
                <Shield className="w-3.5 h-3.5" /> Admin
              </button>
            )}
          </nav>

          {/* Zone 3: Primary Action / Notifications / Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {firebaseUser || (authLoading && cachedUserHint) ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    navigateTo('discovery');
                    window.setTimeout(() => {
                      document.getElementById('clips-youtube')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 120);
                  }}
                  title="Solde de points de visionnage"
                  aria-label={`Solde : ${viewPointsBalance} point${viewPointsBalance > 1 ? 's' : ''}`}
                  className="inline-flex items-baseline gap-1 px-2.5 sm:px-3 min-h-[38px] items-center rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
                >
                  <span className="font-mono tabular-nums text-xs sm:text-sm font-bold leading-none">
                    {viewPointsBalance}
                  </span>
                  <span className="text-[10px] font-semibold tracking-wider text-[var(--text-muted)] leading-none">
                    {viewPointsBalance > 1 ? 'PTS' : 'PT'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setNotificationsOpen(true)}
                  aria-label="Notifications"
                  className="relative min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors shrink-0"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => openArtistProfile(firebaseUser?.uid || cachedUserHint?.uid || '')}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                  <span className="max-w-[84px] sm:max-w-[115px] truncate">
                    {profile?.stageName ||
                      profile?.displayName ||
                      firebaseUser?.displayName ||
                      cachedUserHint?.label ||
                      'Mon profil'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => signOutUser()}
                  aria-label="Se déconnecter"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : authLoading ? (
              <div
                aria-hidden="true"
                className="w-24 min-h-[38px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse shrink-0"
              />
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 min-h-[38px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Connexion
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sole Internal Scroll Viewport */}
      <main
        ref={mainScrollRef}
        className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden app-scroll-region"
      >
        <div className="max-w-7xl w-full mx-auto pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 pt-3 sm:pt-4 pb-6">
          {/* Adaptive Day / Night / Auto Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 mb-3 border-b border-[var(--border-faint)]">
            <p className="text-xs text-[var(--text-muted)] flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] inline-block shrink-0" />
              <span>
                <span className="hidden sm:inline">Les Dominants · Ambiance active : </span>
                <strong className="text-[var(--text-primary)] font-medium">
                  {resolvedTheme === 'light' ? 'Journée' : 'Nuit'}
                </strong>
                {mode === 'auto' && (
                  <span className="hidden sm:inline"> (adaptatif selon votre appareil et l’heure)</span>
                )}
              </span>
            </p>

            <div
              role="group"
              aria-label="Sélecteur de thème Journée et Nuit"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
            >
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const selected = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMode(opt.id)}
                    aria-pressed={selected}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {view === 'discovery' && (
            <DiscoveryPage
              tracks={tracks}
              externalMedia={externalMedia}
              playlists={playlists}
              artists={artists}
              activeCampaigns={activeCampaigns}
              loading={loading}
              brandName={branding.brandName || DEFAULT_BRAND_NAME}
              heroSlides={heroSlides}
              onHeroSlideAction={(target: HeroSlideTarget) => {
                if (target === 'clips') {
                  setView('discovery');
                  window.setTimeout(() => {
                    document.getElementById('clips-youtube')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 120);
                  return;
                }
                navigateTo(target);
              }}
              viewPointsBalance={viewPointsBalance}
              activeViewCampaigns={activeViewCampaigns}
              myViewCampaigns={myViewCampaigns}
              onViewCampaignCreated={(created, newBalance) => {
                setViewPointsBalance(newBalance);
                setActiveViewCampaigns((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
                setMyViewCampaigns((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
              }}
              onViewRewarded={(campaignId, result) => {
                if (typeof result.newBalance === 'number') {
                  setViewPointsBalance(result.newBalance);
                }
                if (campaignId && result.campaignViewCounted) {
                  setActiveViewCampaigns((prev) =>
                    prev
                      .map((c) =>
                        c.id === campaignId
                          ? {
                              ...c,
                              completedViews: result.campaignCompletedViews ?? c.completedViews + 1,
                              status: (result.campaignCompletedNow ? 'COMPLETED' : 'ACTIVE') as 'ACTIVE' | 'COMPLETED',
                            }
                          : c
                      )
                      .filter((c) => c.status === 'ACTIVE' && c.completedViews < c.targetViews)
                  );
                }
              }}
              onSelectTrack={setSelectedTrack}
              onSelectArtist={openArtistProfile}
              onOpenPublish={() => setPublishOpen(true)}
              onOpenImport={() => setImportOpen(true)}
              onRefresh={fetchPlatformData}
            />
          )}

          {view === 'projects' && (
            <ProjectsPage
              projects={projects}
              onSelectArtist={openArtistProfile}
              onRefresh={fetchPlatformData}
            />
          )}

          {view === 'talents' && (
            <TalentsPage
              talents={artists}
              myProjects={myProjects}
              onSelectArtist={openArtistProfile}
              onRefresh={fetchPlatformData}
            />
          )}

          {view === 'community' && (
            <CommunityPage
              posts={posts}
              tracks={tracks}
              onSelectArtist={openArtistProfile}
              onRefresh={fetchPlatformData}
            />
          )}

          {view === 'campaigns' && (
            <CampaignsPage
              packages={packages}
              myCampaigns={myCampaigns}
              myTracks={tracks.filter((t) => t.artistId === firebaseUser?.uid)}
              onRefresh={fetchPlatformData}
            />
          )}

          {view === 'ecosystem' && (
            <EcosystemPage
              challenges={challenges}
              articles={articles}
              events={events}
              myTracks={tracks.filter((t) => t.artistId === firebaseUser?.uid)}
              onRefresh={fetchPlatformData}
              onNavigateHallOfFame={() => navigateTo('halloffame')}
              onNavigateProjects={() => navigateTo('projects')}
            />
          )}

          {view === 'halloffame' && (
            <HallOfFamePage
              users={artists}
              tracks={tracks}
              projects={projects}
              achievements={achievements}
              onSelectArtist={openArtistProfile}
              onNavigateProjects={() => navigateTo('projects')}
            />
          )}

          {view === 'wallet' && <WalletPage adminSettings={adminSettings} />}

          {view === 'artist' && selectedArtistId && (
            <ArtistProfilePage
              artistId={selectedArtistId}
              tracks={tracks}
              externalMedia={externalMedia}
              posts={posts}
              campaigns={activeCampaigns}
              projects={projects}
              myProjects={myProjects}
              achievements={achievements}
              onOpenPublish={() => setPublishOpen(true)}
              onOpenImport={() => setImportOpen(true)}
              onNavigateWallet={() => navigateTo('wallet')}
              onNavigateProjects={() => navigateTo('projects')}
              onSelectTrack={setSelectedTrack}
              onRefresh={fetchPlatformData}
            />
          )}

          {view === 'admin' && (
            <AdminPage
              users={artists}
              tracks={tracks}
              packages={packages}
              adminSettings={adminSettings}
              onRefresh={fetchPlatformData}
              onBrandingUpdated={handleBrandingUpdated}
            />
          )}

          {/* Quiet Institutional Footer (hidden on mobile) */}
          <footer className="hidden md:block border-t border-[var(--border-faint)] pt-6 mt-10 pb-2">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-muted)] text-center sm:text-left">
              <p>Dominant Technologie Innovation (DTI) — {branding.brandName || DEFAULT_BRAND_NAME} · Les Dominants · Discover. Connect. Create. Rise.</p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <button type="button" onClick={() => navigateTo('projects')} className="hover:text-[var(--text-primary)] py-1">
                  Projets & Collabs
                </button>
                <button type="button" onClick={() => navigateTo('halloffame')} className="hover:text-[var(--text-primary)] py-1">
                  Hall of Fame
                </button>
                <button type="button" onClick={() => navigateTo('ecosystem')} className="hover:text-[var(--text-primary)] py-1">
                  DTI Production / Media / Events
                </button>
              </div>
            </div>
          </footer>
        </div>
      </main>

      {/* Mobile Menu Sheet (fixed shell safe) */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end justify-center">
          <div className="w-full bg-[var(--bg-surface)] border-t border-[var(--border-subtle)] rounded-t-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4 shadow-2xl max-h-[82dvh] overflow-y-auto app-scroll-region">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-[var(--accent-text)]">Les Dominants</p>
                <h2 className="text-base font-bold text-[var(--text-primary)]">Menu complet {branding.brandName || DEFAULT_BRAND_NAME}</h2>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fermer le menu"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'halloffame' as PageView, label: 'Hall of Fame', icon: Crown },
                { id: 'ecosystem' as PageView, label: 'Écosystème DTI', icon: Globe2 },
                { id: 'campaigns' as PageView, label: 'Campagnes', icon: Megaphone },
                { id: 'wallet' as PageView, label: 'Portefeuille', icon: Wallet },
              ].map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`p-3.5 rounded-xl border text-left flex items-center gap-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[var(--accent-text)]'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              {(firebaseUser || (authLoading && cachedUserHint)) && (
                <button
                  type="button"
                  onClick={() => openArtistProfile(firebaseUser?.uid || cachedUserHint?.uid || '')}
                  className="p-3.5 rounded-xl border bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-left flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)]"
                >
                  <UserIcon className="w-4 h-4 shrink-0 text-[var(--accent-text)]" />
                  <span>Mon Parcours</span>
                </button>
              )}

              {firebaseUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setNotificationsOpen(true);
                  }}
                  className="p-3.5 rounded-xl border bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-left flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell className="w-4 h-4 shrink-0 text-[var(--accent-text)]" />
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-white text-[10px] font-mono">
                      {unreadCount}
                    </span>
                  )}
                </button>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigateTo('admin')}
                  className="col-span-2 p-3.5 rounded-xl border bg-[var(--accent-soft)] border-[var(--accent-border)] text-left flex items-center gap-2.5 text-xs font-semibold text-[var(--accent-text)]"
                >
                  <Shield className="w-4 h-4 shrink-0" />
                  <span>Console Administration DTI</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom App Dock (Player + Mobile Tab Bar) */}
      <div className="shrink-0 z-30 flex flex-col">
        <AudioPlayerBar />

        <nav
          aria-label="Navigation principale mobile"
          className="lg:hidden bg-[var(--bg-player)] backdrop-blur-md border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
        >
          <div className="h-14 grid grid-cols-4 items-center">
            {[
              { id: 'discovery', label: 'Découverte', icon: Compass },
              { id: 'projects', label: 'Projets', icon: FolderKanban },
              { id: 'community', label: 'Social', icon: Globe2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = view === tab.id && !mobileMenuOpen;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateTo(tab.id as PageView)}
                  className={`flex flex-col items-center justify-center h-full min-h-[44px] text-[10px] font-medium transition-colors ${
                    active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Icon className="w-4 h-4 mb-0.5" />
                  <span className="truncate max-w-full px-1">{tab.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className={`relative flex flex-col items-center justify-center h-full min-h-[44px] text-[10px] font-medium transition-colors ${
                mobileMenuOpen || isSecondaryView ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Menu className="w-4 h-4 mb-0.5" />
              <span className="truncate max-w-full px-1">Plus</span>
              {unreadCount > 0 && (
                <span className="absolute top-2 right-5 w-2 h-2 rounded-full bg-[var(--accent)]" />
              )}
            </button>
          </div>
        </nav>
      </div>

      {/* Modals */}
      <AuthModal onSignedIn={handlePostLoginRedirect} />
      <NotificationsModal
        open={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onNavigate={(target) => navigateTo(target)}
      />
      <PublishTrackModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onPublished={fetchPlatformData}
      />
      <ImportExternalModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(created) => {
          if (created) {
            setExternalMedia((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
          }
          if (view !== 'discovery' && view !== 'artist') {
            setView('discovery');
          }
          void fetchPlatformData();
          window.setTimeout(() => {
            document.getElementById('clips-youtube')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 150);
        }}
      />
      <TrackDetailModal
        track={selectedTrack}
        playlists={playlists}
        onClose={() => setSelectedTrack(null)}
        onRefresh={fetchPlatformData}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <PlayerProvider>
            <DtiMusicShell />
          </PlayerProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
