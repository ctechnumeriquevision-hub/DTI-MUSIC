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
  LogOut,
  Monitor,
  Moon,
  Shield,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImportExternalModal } from './components/ImportExternalModal';
import { NotificationsModal } from './components/NotificationsModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeMode, ThemeProvider, useTheme } from './contexts/ThemeContext';
import { db } from './lib/firebase';
import { toTimestampMs } from './lib/youtube';
import { AdminPage } from './pages/AdminPage';
import { ArtistProfilePage } from './pages/ArtistProfilePage';
import { DiscoveryPage } from './pages/DiscoveryPage';
import {
  AdminSettings,
  CampaignPackage,
  DtiNotification,
  ExternalMedia,
  HeroSlide,
  HeroSlideTarget,
  Track,
  UserPublic,
  VideoViewCampaign,
} from './types/dti';

type PageView = 'discovery' | 'artist' | 'admin';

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
    const name =
      typeof parsed?.brandName === 'string' && parsed.brandName.trim()
        ? parsed.brandName.trim().slice(0, 60)
        : DEFAULT_BRAND_NAME;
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
  const { mode, setMode } = useTheme();

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const pendingAdminShortcutRef = useRef(false);
  const [view, setView] = useState<PageView>('discovery');
  const [selectedArtistId, setSelectedArtistId] = useState<string>('');
  const [importOpen, setImportOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [branding, setBranding] = useState<CachedBranding>(() => readCachedBranding());

  const [loading, setLoading] = useState(true);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [externalMedia, setExternalMedia] = useState<ExternalMedia[]>([]);
  const [artists, setArtists] = useState<UserPublic[]>([]);
  const [notifications, setNotifications] = useState<DtiNotification[]>([]);
  const [packages, setPackages] = useState<CampaignPackage[]>([]);
  const [adminSettings, setAdminSettings] = useState<AdminSettings | null>(null);
  const [viewPointsBalance, setViewPointsBalance] = useState<number>(0);
  const [activeViewCampaigns, setActiveViewCampaigns] = useState<VideoViewCampaign[]>([]);
  const [myViewCampaigns, setMyViewCampaigns] = useState<VideoViewCampaign[]>([]);
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);

  const fetchPlatformData = useCallback(async () => {
    setLoading(true);
    try {
      const [tracksSnap, mediaSnap, usersSnap, pkgSnap, settingsSnap] = await Promise.all([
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
        getDocs(collection(db, 'users')).catch(() => null),
        getDocs(query(collection(db, 'campaignPackages'), where('status', '==', 'ACTIVE'))).catch(() => null),
        getDoc(doc(db, 'adminSettings', 'global')).catch(() => null),
      ]);

      if (tracksSnap) {
        setTracks(tracksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Track, 'id'>) })));
      }
      if (mediaSnap) {
        const sortedMedia = mediaSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ExternalMedia, 'id'>) }))
          .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
        setExternalMedia(sortedMedia);
      }
      if (usersSnap) {
        const sortedUsers = usersSnap.docs
          .map((d) => d.data() as UserPublic)
          .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
        setArtists(sortedUsers);
      }
      if (pkgSnap) {
        setPackages(pkgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CampaignPackage, 'id'>) })));
      }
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
    } finally {
      setLoading(false);
    }
  }, []);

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
    const q = query(collection(db, 'videoViewCampaigns'), where('status', '==', 'ACTIVE'), limit(100));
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
    const q = query(collection(db, 'heroSlides'), where('active', '==', true), limit(10));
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
    const qMine = query(collection(db, 'videoViewCampaigns'), where('artistId', '==', firebaseUser.uid), limit(50));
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
    document.title = `${activeBrand} — Clips & Artistes`;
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

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const openArtistProfile = (uid: string) => {
    if (!uid || !firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    setSelectedArtistId(uid);
    setView('artist');
  };

  const openMyProfile = () => {
    const uid = firebaseUser?.uid || cachedUserHint?.uid;
    if (!uid) {
      setAuthModalOpen(true);
      return;
    }
    openArtistProfile(uid);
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
    if (signedProfile.role === 'ARTIST') {
      setSelectedArtistId(signedProfile.uid);
      setView('artist');
      return;
    }
    setView('discovery');
  };

  const cycleThemeMode = () => {
    const order: ThemeMode[] = ['light', 'dark', 'auto'];
    const idx = order.indexOf(mode);
    setMode(order[(idx + 1) % order.length]);
  };

  const ThemeIcon = mode === 'light' ? Sun : mode === 'dark' ? Moon : Monitor;
  const themeLabel = mode === 'light' ? 'Thème : Journée' : mode === 'dark' ? 'Thème : Nuit' : 'Thème : Auto';

  const activeBrand = branding.brandName || DEFAULT_BRAND_NAME;
  const activeUserUid = firebaseUser?.uid || cachedUserHint?.uid || '';
  const isViewingOwnProfile = view === 'artist' && Boolean(activeUserUid) && selectedArtistId === activeUserUid;

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col transition-colors duration-200">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="shrink-0 z-30 bg-[var(--bg-header)] backdrop-blur-md border-b border-[var(--border-subtle)] pt-[env(safe-area-inset-top)]">
        <div className="max-w-7xl mx-auto pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setView('discovery')}
            className="text-base sm:text-lg font-display font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 flex items-center gap-2 min-h-[40px] max-w-[165px] sm:max-w-[230px]"
          >
            <img
              src={branding.brandLogoUrl || `${import.meta.env.BASE_URL}icon.svg`}
              alt={`Logo ${activeBrand}`}
              className="w-8 h-8 rounded-lg shrink-0 object-cover bg-[#09090D]"
            />
            <span className="truncate">{activeBrand}</span>
          </button>

          {/* Zone 2: Minimal Desktop Nav — Découverte & Profil (+ Admin when authorized) */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[var(--text-muted)]">
            <button
              type="button"
              onClick={() => setView('discovery')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 ${
                view === 'discovery'
                  ? 'text-[var(--text-primary)] border-b-2 border-[var(--accent)]'
                  : 'hover:text-[var(--text-primary)]'
              }`}
            >
              Découverte
            </button>
            <button
              type="button"
              onClick={openMyProfile}
              className={`whitespace-nowrap shrink-0 transition-colors py-1 ${
                view === 'artist'
                  ? 'text-[var(--text-primary)] border-b-2 border-[var(--accent)]'
                  : 'hover:text-[var(--text-primary)]'
              }`}
            >
              Profil
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setView('admin')}
                title="Console Admin (Ctrl + Maj + A)"
                className={`whitespace-nowrap shrink-0 transition-colors py-1 inline-flex items-center gap-1.5 ${
                  view === 'admin'
                    ? 'text-[var(--accent-text)] border-b-2 border-[var(--accent)]'
                    : 'text-[var(--accent-text)] opacity-80 hover:opacity-100'
                }`}
              >
                <Shield className="w-3.5 h-3.5" /> Admin
              </button>
            )}
          </nav>

          {/* Zone 3: View Points, Notifications, PWA Install, Theme, Auth */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {firebaseUser || (authLoading && cachedUserHint) ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setView('discovery');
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

                <PWAInstallButton brandName={activeBrand} androidApkUrl={adminSettings?.androidApkUrl} compact />

                <button
                  type="button"
                  onClick={cycleThemeMode}
                  title={themeLabel}
                  aria-label={themeLabel}
                  className="min-w-[38px] min-h-[38px] hidden sm:flex items-center justify-center rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                >
                  <ThemeIcon className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => signOutUser()}
                  aria-label="Se déconnecter"
                  title="Se déconnecter"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : authLoading ? (
              <div
                aria-hidden="true"
                className="w-24 min-h-[38px] rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse shrink-0"
              />
            ) : (
              <>
                <PWAInstallButton brandName={activeBrand} androidApkUrl={adminSettings?.androidApkUrl} compact />
                <button
                  type="button"
                  onClick={cycleThemeMode}
                  title={themeLabel}
                  aria-label={themeLabel}
                  className="min-w-[38px] min-h-[38px] hidden sm:flex items-center justify-center rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors shrink-0"
                >
                  <ThemeIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="px-4 min-h-[38px] rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Connexion
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Sole Internal Scroll Viewport */}
      <main
        ref={mainScrollRef}
        className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden app-scroll-region"
      >
        <div className="max-w-7xl w-full mx-auto pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] sm:px-6 pt-4 sm:pt-6 pb-8">
          {view === 'discovery' && (
            <DiscoveryPage
              externalMedia={externalMedia}
              artists={artists}
              loading={loading}
              brandName={activeBrand}
              heroSlides={heroSlides}
              onHeroSlideAction={(target: HeroSlideTarget) => {
                setView('discovery');
                if (target === 'clips') {
                  window.setTimeout(() => {
                    document.getElementById('clips-youtube')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 120);
                }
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
              onSelectArtist={openArtistProfile}
              onOpenImport={() => setImportOpen(true)}
            />
          )}

          {view === 'artist' && selectedArtistId && (
            <ArtistProfilePage
              artistId={selectedArtistId}
              externalMedia={externalMedia}
              viewPointsBalance={viewPointsBalance}
              onOpenImport={() => setImportOpen(true)}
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

          {/* Quiet desktop-only footer (hidden on mobile) */}
          <footer className="hidden md:flex items-center justify-between border-t border-[var(--border-faint)] pt-5 mt-12 text-xs text-[var(--text-muted)]">
            <span>{activeBrand} · Les Dominants</span>
            <button
              type="button"
              onClick={cycleThemeMode}
              className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] py-1"
            >
              <ThemeIcon className="w-3.5 h-3.5" />
              <span>{themeLabel}</span>
            </button>
          </footer>
        </div>
      </main>

      {/* Slim Mobile Bottom Dock (Découverte / Profil / Admin?) */}
      <nav
        aria-label="Navigation principale mobile"
        className="lg:hidden shrink-0 z-30 bg-[var(--bg-player)] backdrop-blur-md border-t border-[var(--border-subtle)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      >
        <div className={`h-14 grid ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'} items-center`}>
          <button
            type="button"
            onClick={() => setView('discovery')}
            className={`flex flex-col items-center justify-center h-full min-h-[44px] text-[11px] font-medium transition-colors ${
              view === 'discovery' ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Compass className="w-4 h-4 mb-0.5" />
            <span>Découverte</span>
          </button>

          <button
            type="button"
            onClick={openMyProfile}
            className={`flex flex-col items-center justify-center h-full min-h-[44px] text-[11px] font-medium transition-colors ${
              isViewingOwnProfile || view === 'artist'
                ? 'text-[var(--accent-text)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <UserIcon className="w-4 h-4 mb-0.5" />
            <span>Profil</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setView('admin')}
              className={`flex flex-col items-center justify-center h-full min-h-[44px] text-[11px] font-medium transition-colors ${
                view === 'admin' ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Shield className="w-4 h-4 mb-0.5" />
              <span>Admin</span>
            </button>
          )}
        </div>
      </nav>

      {/* Modals */}
      <AuthModal onSignedIn={handlePostLoginRedirect} />
      <NotificationsModal
        open={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onNavigate={() => setView('discovery')}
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
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <DtiMusicShell />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
