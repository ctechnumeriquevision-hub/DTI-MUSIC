import { useCallback, useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, orderBy, query, where } from 'firebase/firestore';
import {
  Compass,
  Globe2,
  LogOut,
  Megaphone,
  Monitor,
  Moon,
  Shield,
  Sun,
  User as UserIcon,
  Users,
  Wallet,
} from 'lucide-react';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ImportExternalModal } from './components/ImportExternalModal';
import { PublishTrackModal } from './components/PublishTrackModal';
import { TrackDetailModal } from './components/TrackDetailModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PlayerProvider } from './contexts/PlayerContext';
import { ThemeMode, ThemeProvider, useTheme } from './contexts/ThemeContext';
import { db } from './lib/firebase';
import { AdminPage } from './pages/AdminPage';
import { ArtistProfilePage } from './pages/ArtistProfilePage';
import { CampaignsPage } from './pages/CampaignsPage';
import { CommunityPage } from './pages/CommunityPage';
import { DiscoveryPage } from './pages/DiscoveryPage';
import { EcosystemPage } from './pages/EcosystemPage';
import { WalletPage } from './pages/WalletPage';
import {
  AdminSettings,
  Campaign,
  CampaignPackage,
  Challenge,
  DtiEvent,
  ExternalMedia,
  MediaArticle,
  Playlist,
  Post,
  Track,
  UserPublic,
} from './types/dti';

type PageView = 'discovery' | 'community' | 'campaigns' | 'ecosystem' | 'wallet' | 'artist' | 'admin';

function DtiMusicShell() {
  const { firebaseUser, profile, isAdmin, setAuthModalOpen, signOutUser } = useAuth();
  const { mode, resolvedTheme, setMode } = useTheme();

  const [view, setView] = useState<PageView>('discovery');
  const [selectedArtistId, setSelectedArtistId] = useState<string>('');
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [externalMedia, setExternalMedia] = useState<ExternalMedia[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [artists, setArtists] = useState<UserPublic[]>([]);
  const [packages, setPackages] = useState<CampaignPackage[]>([]);
  const [activeCampaigns, setActiveCampaigns] = useState<Campaign[]>([]);
  const [myCampaigns, setMyCampaigns] = useState<Campaign[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [articles, setArticles] = useState<MediaArticle[]>([]);
  const [events, setEvents] = useState<DtiEvent[]>([]);
  const [adminSettings, setAdminSettings] = useState<AdminSettings | null>(null);

  const fetchPlatformData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        tracksSnap,
        mediaSnap,
        playlistsSnap,
        postsSnap,
        usersSnap,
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
        getDocs(query(collection(db, 'externalMedia'), orderBy('createdAt', 'desc'))).catch(() => null),
        getDocs(query(collection(db, 'playlists'), where('kind', 'in', ['PUBLIC', 'ARTIST', 'EDITORIAL']))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'posts'), where('status', '==', 'ACTIVE'), orderBy('createdAt', 'desc'))).catch(
          () => null
        ),
        getDocs(collection(db, 'users')).catch(() => null),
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
      if (mediaSnap) setExternalMedia(mediaSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExternalMedia, 'id'>) })));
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
      if (usersSnap) setArtists(usersSnap.docs.map((d) => d.data() as UserPublic));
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
      if (settingsSnap?.exists()) setAdminSettings(settingsSnap.data() as AdminSettings);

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

  const openArtistProfile = (uid: string) => {
    setSelectedArtistId(uid);
    setView('artist');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navItems: Array<{ id: PageView; label: string }> = [
    { id: 'discovery', label: 'Découverte' },
    { id: 'community', label: 'Communauté' },
    { id: 'campaigns', label: 'Campagnes' },
    { id: 'ecosystem', label: 'Écosystème' },
    { id: 'wallet', label: 'Portefeuille' },
  ];

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: 'light', label: 'Journée', icon: Sun },
    { id: 'dark', label: 'Nuit', icon: Moon },
    { id: 'auto', label: 'Auto', icon: Monitor },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col transition-colors duration-200">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-[var(--bg-header)] backdrop-blur-md border-b border-[var(--border-subtle)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Wordmark */}
          <button
            type="button"
            onClick={() => setView('discovery')}
            className="text-lg font-display font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] inline-block" />
            DTI MUSIC
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--text-muted)]">
            {navItems.map((item) => {
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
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
                onClick={() => setView('admin')}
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

          {/* Zone 3: Primary Action / Account */}
          <div className="flex items-center gap-2.5 shrink-0">
            {firebaseUser ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openArtistProfile(firebaseUser.uid)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span className="max-w-[110px] truncate">
                    {profile?.stageName || profile?.displayName || 'Mon profil'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => signOutUser()}
                  aria-label="Se déconnecter"
                  className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Connexion
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4">
        {/* Adaptive Day / Night / Auto Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-2 border-b border-[var(--border-faint)]">
          <p className="text-xs text-[var(--text-muted)] flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] inline-block" />
            <span>
              Ambiance active :{' '}
              <strong className="text-[var(--text-primary)] font-medium">
                {resolvedTheme === 'light' ? 'Journée' : 'Nuit'}
              </strong>
              {mode === 'auto' && ' (adaptatif selon votre appareil et l’heure)'}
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
            onSelectTrack={setSelectedTrack}
            onSelectArtist={openArtistProfile}
            onOpenPublish={() => setPublishOpen(true)}
            onOpenImport={() => setImportOpen(true)}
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
            onOpenPublish={() => setPublishOpen(true)}
            onOpenImport={() => setImportOpen(true)}
            onNavigateWallet={() => setView('wallet')}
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
          />
        )}
      </main>

      {/* Quiet Institutional Footer */}
      <footer className="border-t border-[var(--border-faint)] py-8 px-4 sm:px-6 mb-20 md:mb-16">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <p>Dominant Technologie Innovation (DTI) — DTI MUSIC · Discover. Connect. Create. Rise.</p>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setView('ecosystem')} className="hover:text-[var(--text-primary)]">
              DTI Production
            </button>
            <button type="button" onClick={() => setView('ecosystem')} className="hover:text-[var(--text-primary)]">
              DTI Media
            </button>
            <button type="button" onClick={() => setView('ecosystem')} className="hover:text-[var(--text-primary)]">
              DTI Events
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-[var(--bg-player)] backdrop-blur-md border-t border-[var(--border-subtle)] grid grid-cols-5 items-center">
        {[
          { id: 'discovery', label: 'Découverte', icon: Compass },
          { id: 'community', label: 'Social', icon: Users },
          { id: 'campaigns', label: 'Packs', icon: Megaphone },
          { id: 'ecosystem', label: 'DTI', icon: Globe2 },
          {
            id: isAdmin && view !== 'wallet' ? 'admin' : 'wallet',
            label: isAdmin && view !== 'wallet' ? 'Admin' : 'Wallet',
            icon: isAdmin && view !== 'wallet' ? Shield : Wallet,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = view === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id as PageView)}
              className={`flex flex-col items-center justify-center h-full text-[10px] font-medium transition-colors ${
                active ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Persistent Audio Player & Modals */}
      <AudioPlayerBar />
      <AuthModal />
      <PublishTrackModal
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onPublished={fetchPlatformData}
      />
      <ImportExternalModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={fetchPlatformData}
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
