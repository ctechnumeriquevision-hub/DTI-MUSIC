import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { Award, BadgeCheck, CheckCircle2, Database, DollarSign, FolderKanban, Image as ImageIcon, Keyboard, Layers, Plus, RotateCcw, Shield, Smartphone, Star, Trash2, Upload, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { STUDIO_ASSETS } from '../lib/assets';
import { auth, BOOTSTRAP_ADMIN_EMAIL, clampStr, db, formatDateFr, formatFcfa } from '../lib/firebase';
import { compressImageToDataUrl, isSafeImageUrl } from '../lib/imageUpload';
import { seedDtiPlatformData } from '../lib/seedData';
import {
  AdminSettings,
  ArtistApplication,
  ArtistPayout,
  BADGE_DEFINITIONS,
  BadgeCode,
  Campaign,
  CampaignPackage,
  ContentReport,
  GENERATED_COVERS,
  HeroSlide,
  HeroSlideTarget,
  Project,
  ProjectReview,
  ProjectSupportRequest,
  RevenueLedgerEntry,
  Track,
  UserPublic,
} from '../types/dti';

interface AdminPageProps {
  users: UserPublic[];
  tracks: Track[];
  packages: CampaignPackage[];
  adminSettings: AdminSettings | null;
  onRefresh: () => void;
  onBrandingUpdated?: (brandName: string, brandLogoUrl: string) => void;
}

const DEFAULT_BRAND_NAME = 'DTI MUSIC';

const SLIDE_TARGET_OPTIONS: Array<{ value: HeroSlideTarget; label: string }> = [
  { value: 'clips', label: 'Clips & Campagnes YouTube' },
  { value: 'discovery', label: 'Découverte' },
];

const DEFAULT_ADMIN_SLIDES: HeroSlide[] = [
  {
    id: 'slide-1',
    title: 'DTI MUSIC — Vos clips en lumière',
    subtitle: 'Partagez votre lien YouTube et faites découvrir votre univers.',
    imageUrl: '',
    ctaLabel: 'Voir les clips',
    ctaTarget: 'clips',
    order: 0,
    active: true,
  },
  {
    id: 'slide-2',
    title: '1 visionnage Google = 1 point',
    subtitle: 'Regardez 55 secondes avec votre compte Google et lancez votre campagne.',
    imageUrl: '',
    ctaLabel: 'Explorer les campagnes',
    ctaTarget: 'clips',
    order: 1,
    active: true,
  },
  {
    id: 'slide-3',
    title: 'Profil artiste certifié',
    subtitle: 'Ajoutez votre photo, votre couverture et rassemblez vos abonnés.',
    imageUrl: '',
    ctaLabel: 'Découvrir',
    ctaTarget: 'discovery',
    order: 2,
    active: true,
  },
];

export function AdminPage({
  users,
  tracks,
  packages,
  adminSettings,
  onRefresh,
  onBrandingUpdated,
}: AdminPageProps) {
  const { firebaseUser, profile, isAdmin, refreshProfile } = useAuth();

  const [tab, setTab] = useState<'overview' | 'branding' | 'slides' | 'finance' | 'payouts' | 'campaigns' | 'projects' | 'dominants' | 'editorial'>('overview');
  const [adminAuthLoading, setAdminAuthLoading] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState('');
  const [slidesDraft, setSlidesDraft] = useState<HeroSlide[]>(DEFAULT_ADMIN_SLIDES);
  const [savingSlideId, setSavingSlideId] = useState<string | null>(null);
  const [payouts, setPayouts] = useState<ArtistPayout[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [applications, setApplications] = useState<ArtistApplication[]>([]);
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [ledger, setLedger] = useState<RevenueLedgerEntry[]>([]);
  const [allProjects, setAllProjects] = useState<Project[]>([]);
  const [supportRequests, setSupportRequests] = useState<ProjectSupportRequest[]>([]);
  const [reportedReviews, setReportedReviews] = useState<ProjectReview[]>([]);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Admin Projects & Badges forms
  const [projectNotesDraft, setProjectNotesDraft] = useState<Record<string, string>>({});
  const [supportAdvicesDraft, setSupportAdvicesDraft] = useState<Record<string, string>>({});
  const [awardUserId, setAwardUserId] = useState('');
  const [awardBadgeCode, setAwardBadgeCode] = useState<BadgeCode>('TALENT_EMERGENT');
  const [awardTitle, setAwardTitle] = useState('');
  const [awardReason, setAwardReason] = useState('');

  // Split allocation config
  const [artistPct, setArtistPct] = useState(adminSettings?.artistFundPct ?? 35);
  const [communityPct, setCommunityPct] = useState(adminSettings?.communityFundPct ?? 15);
  const [opsPct, setOpsPct] = useState(adminSettings?.operationsPct ?? 25);
  const [mktPct, setMktPct] = useState(adminSettings?.marketingPct ?? 15);
  const [resPct, setResPct] = useState(adminSettings?.reservePct ?? 10);
  const [remunerationActive, setRemunerationActive] = useState(adminSettings?.remunerationActive ?? true);

  // Real revenue/expense entry
  const [ledgerKind, setLedgerKind] = useState<'REVENUE' | 'EXPENSE'>('REVENUE');
  const [ledgerSource, setLedgerSource] = useState('Pack Promotionnel DTI');
  const [ledgerAmount, setLedgerAmount] = useState(15000);
  const [ledgerNote, setLedgerNote] = useState('');

  // Credit artist from available Artist Fund
  const [creditArtistId, setCreditArtistId] = useState('');
  const [creditAmountFcfa, setCreditAmountFcfa] = useState(500);

  // Payout reference inputs
  const [trxRefs, setTrxRefs] = useState<Record<string, string>>({});

  // Branding & Android app download config
  const [brandNameDraft, setBrandNameDraft] = useState(adminSettings?.brandName || DEFAULT_BRAND_NAME);
  const [brandLogoDraft, setBrandLogoDraft] = useState(adminSettings?.brandLogoUrl || '');
  const [androidApkUrlDraft, setAndroidApkUrlDraft] = useState(adminSettings?.androidApkUrl || '');
  const [savingBranding, setSavingBranding] = useState(false);

  // Editorial forms
  const [articleTitle, setArticleTitle] = useState('');
  const [articleSummary, setArticleSummary] = useState('');
  const [articleBody, setArticleBody] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventLocation, setEventLocation] = useState('Abidjan, Plateau');
  const [eventDate, setEventDate] = useState('2026-12-30');
  const [eventDesc, setEventDesc] = useState('');

  useEffect(() => {
    if (adminSettings) {
      setArtistPct(adminSettings.artistFundPct);
      setCommunityPct(adminSettings.communityFundPct);
      setOpsPct(adminSettings.operationsPct);
      setMktPct(adminSettings.marketingPct);
      setResPct(adminSettings.reservePct);
      setRemunerationActive(adminSettings.remunerationActive);
      setBrandNameDraft(adminSettings.brandName || DEFAULT_BRAND_NAME);
      setBrandLogoDraft(adminSettings.brandLogoUrl || '');
      setAndroidApkUrlDraft(adminSettings.androidApkUrl || '');
    }
  }, [adminSettings]);

  const loadAdminCollections = async () => {
    if (!isAdmin) return;
    try {
      const [pSnap, cSnap, aSnap, rSnap, lSnap, prSnap, repRevSnap, slidesSnap] = await Promise.all([
        getDocs(query(collection(db, 'artistPayouts'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'campaigns'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'artistApplications'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'reports'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'revenueLedger'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'projects'), orderBy('createdAt', 'desc'))).catch(() => null),
        getDocs(query(collection(db, 'projectReviews'), where('reported', '==', true))).catch(() => null),
        getDocs(collection(db, 'heroSlides')).catch(() => null),
      ]);
      setPayouts(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ArtistPayout, 'id'>) })));
      setCampaigns(cSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Campaign, 'id'>) })));
      setApplications(aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ArtistApplication, 'id'>) })));
      setReports(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContentReport, 'id'>) })));
      setLedger(lSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RevenueLedgerEntry, 'id'>) })));

      if (slidesSnap && !slidesSnap.empty) {
        const loadedSlides = slidesSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<HeroSlide, 'id'>) }))
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        setSlidesDraft(loadedSlides);
      }

      if (prSnap) {
        const loadedProjects = prSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Project, 'id'>) }));
        setAllProjects(loadedProjects);

        const reqBatches = await Promise.all(
          loadedProjects.map(async (pr) => {
            const sSnap = await getDocs(collection(db, 'projects', pr.id, 'supportRequests')).catch(() => null);
            return sSnap ? sSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectSupportRequest, 'id'>) })) : [];
          })
        );
        setSupportRequests(reqBatches.flat());
      }

      if (repRevSnap) {
        setReportedReviews(repRevSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectReview, 'id'>) })));
      }
    } catch {
      // collections may be empty initially
    }
  };

  useEffect(() => {
    void loadAdminCollections();
  }, [isAdmin]);

  const handleAdminGoogleSignIn = async () => {
    setAdminAuthError('');
    setAdminAuthLoading(true);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({
        prompt: 'select_account',
        hl: 'fr',
      });
      const cred = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      const email = cred.user.email?.toLowerCase() || '';
      if (!cred.user.emailVerified || email !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
        await signOut(auth);
        setAdminAuthError(
          'Accès refusé : cette connexion Google est réservée uniquement au compte administrateur principal de la plateforme.'
        );
        return;
      }
      await cred.user.getIdToken(true);
      await refreshProfile();
      onRefresh();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      console.error('Admin Google sign-in error:', code, err);
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAdminAuthError('Connexion Google annulée.');
      } else if (code === 'auth/popup-blocked') {
        setAdminAuthError('La fenêtre Google a été bloquée par le navigateur. Autorisez les pop-ups puis réessayez.');
      } else if (code === 'auth/unauthorized-domain') {
        setAdminAuthError(
          'Ce domaine n’est pas encore autorisé dans Firebase Authentication (Domaine autorisé).'
        );
      } else if (code === 'auth/operation-not-allowed') {
        setAdminAuthError(
          'La connexion Google n’est pas activée dans la console Firebase Authentication.'
        );
      } else if (code === 'auth/account-exists-with-different-credential') {
        setAdminAuthError(
          'Cet email existe déjà avec une autre méthode de connexion (email/mot de passe).'
        );
      } else if (code === 'auth/network-request-failed') {
        setAdminAuthError('Erreur réseau. Vérifiez votre connexion Internet et réessayez.');
      } else {
        setAdminAuthError(
          code
            ? `Impossible de vérifier la connexion Google administrateur (${code}).`
            : 'Impossible de vérifier la connexion Google administrateur.'
        );
      }
    } finally {
      setAdminAuthLoading(false);
    }
  };

  if (!isAdmin || !firebaseUser) {
    return (
      <div className="max-w-md mx-auto p-6 sm:p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-5 my-10">
        <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center mx-auto">
          <Shield className="w-6 h-6 text-[var(--accent-text)]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-bold text-[var(--text-primary)]">Espace Administration</h1>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Réservé à l’administrateur principal titulaire de l’adresse email fondatrice de DTI MUSIC.
          </p>
        </div>

        {adminAuthError && (
          <div className="p-3 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300 text-left">
            {adminAuthError}
          </div>
        )}

        <button
          type="button"
          onClick={handleAdminGoogleSignIn}
          disabled={adminAuthLoading}
          className="w-full inline-flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-white hover:bg-neutral-50 border border-neutral-300 text-sm font-semibold text-neutral-900 transition-colors disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          {adminAuthLoading ? 'Vérification...' : 'Continuer avec Google'}
        </button>

        {firebaseUser && !isAdmin && (
          <p className="text-[11px] text-[var(--text-muted)]">
            Session actuelle ({firebaseUser.email || 'utilisateur'}) non autorisée pour l’administration.
          </p>
        )}
      </div>
    );
  }

  const handleSeedPlatform = async () => {
    setSeeding(true);
    setError('');
    setFeedback('');
    try {
      const res = await seedDtiPlatformData(
        firebaseUser.uid,
        profile?.stageName || profile?.displayName || 'DTI Studio'
      );
      setFeedback(`Initialisation terminée : ${res.created} éléments officiels ajoutés dans Firestore (revenus initiaux à 0 FCFA).`);
      onRefresh();
      await loadAdminCollections();
    } catch {
      setError('Erreur lors de l’initialisation des données.');
    } finally {
      setSeeding(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const total = Number(artistPct) + Number(communityPct) + Number(opsPct) + Number(mktPct) + Number(resPct);
    if (total !== 100) {
      setError(`La somme des pourcentages doit être égale à 100% (actuellement ${total}%).`);
      return;
    }

    try {
      await setDoc(doc(db, 'adminSettings', 'global'), {
        artistFundPct: Number(artistPct),
        communityFundPct: Number(communityPct),
        operationsPct: Number(opsPct),
        marketingPct: Number(mktPct),
        reservePct: Number(resPct),
        collectedRevenueFcfa: adminSettings?.collectedRevenueFcfa ?? 0,
        expensesFcfa: adminSettings?.expensesFcfa ?? 0,
        artistFundPoolFcfa: adminSettings?.artistFundPoolFcfa ?? 0,
        reservePoolFcfa: adminSettings?.reservePoolFcfa ?? 0,
        remunerationActive,
        minPayoutFcfa: adminSettings?.minPayoutFcfa ?? 1000,
        remunerationRateNote:
          adminSettings?.remunerationRateNote ||
          'Répartition configurée par la direction DTI sur recettes réelles.',
        brandName: clampStr(adminSettings?.brandName || DEFAULT_BRAND_NAME, 60) || DEFAULT_BRAND_NAME,
        brandLogoUrl: adminSettings?.brandLogoUrl || '',
        androidApkUrl: adminSettings?.androidApkUrl || '',
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'systemLogs'), {
        actorId: firebaseUser.uid,
        action: 'UPDATE_ECONOMY_SPLIT',
        details: `Fonds artistes: ${artistPct}%, Rémunération active: ${remunerationActive}`,
        createdAt: serverTimestamp(),
      });
      setFeedback('Configuration financière et statut des rémunérations enregistrés.');
      onRefresh();
    } catch {
      setError('Impossible de sauvegarder la configuration.');
    }
  };

  const handleUploadBrandLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 192,
        maxHeight: 192,
        maxLength: 170000,
        quality: 0.88,
        preferPng: true,
      });
      setBrandLogoDraft(dataUrl);
      setFeedback('Aperçu du nouveau logo chargé. Cliquez sur « Enregistrer l’identité » pour publier.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement du logo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const cleanName = clampStr(brandNameDraft, 60);
    const cleanLogo = brandLogoDraft.trim();
    const cleanApkUrl = clampStr(androidApkUrlDraft, 500);
    if (!cleanName) {
      setError('Le nom affiché à côté du logo ne peut pas être vide.');
      return;
    }
    if (!isSafeImageUrl(cleanLogo, 180000)) {
      setError('URL de logo invalide. Importez une image (PNG/JPG/WebP) ou saisissez une URL https://.');
      return;
    }
    if (cleanApkUrl && !/^https:\/\/.+/.test(cleanApkUrl)) {
      setError('Le lien de téléchargement Android (.apk) doit commencer par https://.');
      return;
    }

    setSavingBranding(true);
    try {
      await setDoc(doc(db, 'adminSettings', 'global'), {
        artistFundPct: adminSettings?.artistFundPct ?? artistPct,
        communityFundPct: adminSettings?.communityFundPct ?? communityPct,
        operationsPct: adminSettings?.operationsPct ?? opsPct,
        marketingPct: adminSettings?.marketingPct ?? mktPct,
        reservePct: adminSettings?.reservePct ?? resPct,
        collectedRevenueFcfa: adminSettings?.collectedRevenueFcfa ?? 0,
        expensesFcfa: adminSettings?.expensesFcfa ?? 0,
        artistFundPoolFcfa: adminSettings?.artistFundPoolFcfa ?? 0,
        reservePoolFcfa: adminSettings?.reservePoolFcfa ?? 0,
        remunerationActive: adminSettings?.remunerationActive ?? remunerationActive,
        minPayoutFcfa: adminSettings?.minPayoutFcfa ?? 1000,
        remunerationRateNote:
          adminSettings?.remunerationRateNote ||
          'Répartition configurée par la direction DTI sur recettes réelles.',
        brandName: cleanName,
        brandLogoUrl: cleanLogo,
        androidApkUrl: cleanApkUrl,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'systemLogs'), {
        actorId: firebaseUser.uid,
        action: 'UPDATE_BRANDING',
        details: `Nom: ${cleanName} · Logo personnalisé: ${cleanLogo ? 'oui' : 'défaut'} · APK Android: ${cleanApkUrl ? 'configuré' : 'PWA'}`,
        createdAt: serverTimestamp(),
      });
      onBrandingUpdated?.(cleanName, cleanLogo);
      setFeedback(`Identité et lien Android enregistrés : « ${cleanName} » est à jour.`);
      onRefresh();
    } catch {
      setError('Impossible de sauvegarder le logo, le nom ou le lien APK. Vérifiez que votre compte admin est bien vérifié.');
    } finally {
      setSavingBranding(false);
    }
  };

  const handleResetBranding = async () => {
    setBrandNameDraft(DEFAULT_BRAND_NAME);
    setBrandLogoDraft('');
    setError('');
    setFeedback('');
    setSavingBranding(true);
    try {
      await setDoc(doc(db, 'adminSettings', 'global'), {
        artistFundPct: adminSettings?.artistFundPct ?? artistPct,
        communityFundPct: adminSettings?.communityFundPct ?? communityPct,
        operationsPct: adminSettings?.operationsPct ?? opsPct,
        marketingPct: adminSettings?.marketingPct ?? mktPct,
        reservePct: adminSettings?.reservePct ?? resPct,
        collectedRevenueFcfa: adminSettings?.collectedRevenueFcfa ?? 0,
        expensesFcfa: adminSettings?.expensesFcfa ?? 0,
        artistFundPoolFcfa: adminSettings?.artistFundPoolFcfa ?? 0,
        reservePoolFcfa: adminSettings?.reservePoolFcfa ?? 0,
        remunerationActive: adminSettings?.remunerationActive ?? remunerationActive,
        minPayoutFcfa: adminSettings?.minPayoutFcfa ?? 1000,
        remunerationRateNote:
          adminSettings?.remunerationRateNote ||
          'Répartition configurée par la direction DTI sur recettes réelles.',
        brandName: DEFAULT_BRAND_NAME,
        brandLogoUrl: '',
        androidApkUrl: adminSettings?.androidApkUrl || '',
        updatedAt: serverTimestamp(),
      });
      onBrandingUpdated?.(DEFAULT_BRAND_NAME, '');
      setFeedback('Logo et nom réinitialisés par défaut (DTI MUSIC).');
      onRefresh();
    } catch {
      setError('Impossible de réinitialiser l’identité.');
    } finally {
      setSavingBranding(false);
    }
  };

  const updateSlideField = <K extends keyof HeroSlide>(id: string, key: K, value: HeroSlide[K]) => {
    setSlidesDraft((prev) => prev.map((s) => (s.id === id ? { ...s, [key]: value } : s)));
  };

  const handleAddSlideSlot = () => {
    if (slidesDraft.length >= 5) return;
    const nextOrder = slidesDraft.length;
    setSlidesDraft((prev) => [
      ...prev,
      {
        id: `slide-${Date.now()}`,
        title: `Affiche ${nextOrder + 1}`,
        subtitle: 'Ajoutez un message clair et une vraie photo haute qualité.',
        imageUrl: '',
        ctaLabel: 'Découvrir',
        ctaTarget: 'discovery',
        order: nextOrder,
        active: true,
      },
    ]);
  };

  const handleUploadSlideImage = async (slideId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxWidth: 1280,
        maxHeight: 540,
        maxLength: 170000,
        quality: 0.84,
      });
      updateSlideField(slideId, 'imageUrl', dataUrl);
      setFeedback('Image chargée et optimisée. Cliquez sur « Publier cette affiche » pour l’enregistrer.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement de l’affiche.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveSlide = async (slide: HeroSlide) => {
    setError('');
    setFeedback('');
    const title = clampStr(slide.title, 100);
    const subtitle = clampStr(slide.subtitle || '', 220);
    const imageUrl = (slide.imageUrl || '').trim();
    const ctaLabel = clampStr(slide.ctaLabel || '', 40);
    const ctaTarget: HeroSlideTarget = slide.ctaTarget || 'discovery';
    const order = Math.max(0, Math.min(50, Math.round(Number(slide.order) || 0)));

    if (title.length < 2) {
      setError('Le titre de l’affiche doit contenir au moins 2 caractères.');
      return;
    }
    if (!isSafeImageUrl(imageUrl, 180000)) {
      setError('Image invalide : importez un fichier image ou collez un lien https:// valide.');
      return;
    }

    setSavingSlideId(slide.id);
    try {
      await setDoc(doc(db, 'heroSlides', slide.id), {
        title,
        subtitle,
        imageUrl,
        ctaLabel,
        ctaTarget,
        order,
        active: Boolean(slide.active),
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Affiche « ${title} » enregistrée et publiée sur l’accueil.`);
      onRefresh();
    } catch {
      setError('Impossible d’enregistrer cette affiche. Vérifiez vos droits administrateur.');
    } finally {
      setSavingSlideId(null);
    }
  };

  const handleDeleteSlide = async (slideId: string) => {
    setError('');
    setFeedback('');
    setSavingSlideId(slideId);
    try {
      await deleteDoc(doc(db, 'heroSlides', slideId)).catch(() => null);
      setSlidesDraft((prev) => prev.filter((s) => s.id !== slideId));
      setFeedback('Affiche supprimée.');
      onRefresh();
    } catch {
      setError('Impossible de supprimer cette affiche.');
    } finally {
      setSavingSlideId(null);
    }
  };

  const handleRecordLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const amt = Number(ledgerAmount);
    if (amt <= 0) return;

    try {
      await addDoc(collection(db, 'revenueLedger'), {
        kind: ledgerKind,
        source: clampStr(ledgerSource, 100),
        amountFcfa: amt,
        note: clampStr(ledgerNote, 400),
        recordedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
      });

      const currentRev = adminSettings?.collectedRevenueFcfa ?? 0;
      const currentExp = adminSettings?.expensesFcfa ?? 0;
      const currentArtistPool = adminSettings?.artistFundPoolFcfa ?? 0;
      const currentReserve = adminSettings?.reservePoolFcfa ?? 0;

      const addedArtistShare = ledgerKind === 'REVENUE' ? Math.round((amt * artistPct) / 100) : 0;
      const addedReserveShare = ledgerKind === 'REVENUE' ? Math.round((amt * resPct) / 100) : 0;

      await setDoc(doc(db, 'adminSettings', 'global'), {
        artistFundPct: artistPct,
        communityFundPct: communityPct,
        operationsPct: opsPct,
        marketingPct: mktPct,
        reservePct: resPct,
        collectedRevenueFcfa: ledgerKind === 'REVENUE' ? currentRev + amt : currentRev,
        expensesFcfa: ledgerKind === 'EXPENSE' ? currentExp + amt : currentExp,
        artistFundPoolFcfa: currentArtistPool + addedArtistShare,
        reservePoolFcfa: currentReserve + addedReserveShare,
        remunerationActive,
        minPayoutFcfa: adminSettings?.minPayoutFcfa ?? 1000,
        remunerationRateNote:
          adminSettings?.remunerationRateNote ||
          'Répartition configurée par la direction DTI sur recettes réelles.',
        brandName: clampStr(adminSettings?.brandName || DEFAULT_BRAND_NAME, 60) || DEFAULT_BRAND_NAME,
        brandLogoUrl: adminSettings?.brandLogoUrl || '',
        androidApkUrl: adminSettings?.androidApkUrl || '',
        updatedAt: serverTimestamp(),
      });

      setLedgerNote('');
      setFeedback(
        ledgerKind === 'REVENUE'
          ? `Recette réelle de ${formatFcfa(amt)} enregistrée (+${formatFcfa(addedArtistShare)} alloués au Fonds Artistes).`
          : `Dépense de ${formatFcfa(amt)} enregistrée.`
      );
      onRefresh();
      await loadAdminCollections();
    } catch {
      setError('Erreur lors de l’écriture comptable.');
    }
  };

  const handleCreditArtistFromPool = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    const amt = Number(creditAmountFcfa);
    const pool = adminSettings?.artistFundPoolFcfa ?? 0;
    if (!creditArtistId || amt <= 0) return;
    if (amt > pool) {
      setError('Montant supérieur au Fonds Artistes réellement disponible. Aucun revenu fictif autorisé.');
      return;
    }

    try {
      const earningRef = doc(db, 'artistEarnings', creditArtistId);
      const earningSnap = await getDoc(earningRef);
      const prev = earningSnap.exists()
        ? (earningSnap.data() as { availableFcfa: number; pendingFcfa: number; validatedFcfa: number; paidFcfa: number })
        : { availableFcfa: 0, pendingFcfa: 0, validatedFcfa: 0, paidFcfa: 0 };

      await setDoc(earningRef, {
        userId: creditArtistId,
        availableFcfa: prev.availableFcfa + amt,
        pendingFcfa: prev.pendingFcfa,
        validatedFcfa: prev.validatedFcfa + amt,
        paidFcfa: prev.paidFcfa,
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'adminSettings', 'global'), {
        artistFundPoolFcfa: pool - amt,
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'revenueLedger'), {
        kind: 'FUND_DISTRIBUTION',
        source: `Distribution Fonds Artiste (${creditArtistId.slice(0, 8)})`,
        amountFcfa: amt,
        recordedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'notifications'), {
        userId: creditArtistId,
        kind: 'REMUNERATION_UPDATE',
        title: 'Revenu validé sur votre portefeuille DTI',
        message: `Un montant de ${formatFcfa(amt)} issu du Fonds Artistes réel a été validé sur votre solde disponible.`,
        read: false,
        createdAt: serverTimestamp(),
      });

      setFeedback(`${formatFcfa(amt)} distribués depuis le Fonds Artistes vers l’artiste.`);
      onRefresh();
      await loadAdminCollections();
    } catch {
      setError('Impossible de distribuer ce montant.');
    }
  };

  const handleConfirmWavePayout = async (payout: ArtistPayout, newStatus: 'PAID' | 'REJECTED' | 'VERIFYING') => {
    setError('');
    setFeedback('');
    const refCode =
      (trxRefs[payout.id] || '').trim() ||
      `DTI-TRX-2026-${String(Math.floor(100000 + Math.random() * 899999))}`;

    try {
      await updateDoc(doc(db, 'artistPayouts', payout.id), {
        status: newStatus,
        transactionRef: newStatus === 'PAID' ? refCode : '',
        updatedAt: serverTimestamp(),
      });

      if (newStatus === 'PAID') {
        const earningRef = doc(db, 'artistEarnings', payout.userId);
        const earningSnap = await getDoc(earningRef);
        if (earningSnap.exists()) {
          const eData = earningSnap.data();
          await updateDoc(earningRef, {
            availableFcfa: Math.max(0, Number(eData.availableFcfa || 0) - payout.amountFcfa),
            paidFcfa: Number(eData.paidFcfa || 0) + payout.amountFcfa,
            updatedAt: serverTimestamp(),
          });
        }

        await addDoc(collection(db, 'notifications'), {
          userId: payout.userId,
          kind: 'PAYOUT_PAID',
          title: 'DTI MUSIC — Paiement Wave confirmé',
          message:
            `DTI MUSIC — Félicitations !\n\nVotre contribution et votre participation à l'écosystème DTI MUSIC ont été reconnues.\n\nUn paiement de ${formatFcfa(payout.amountFcfa)} a été validé et enregistré sur votre portefeuille.\n\nRéférence : ${refCode}\n\nMerci de participer au développement de la musique indépendante.\n\nDTI MUSIC — Discover. Connect. Create. Rise.`,
          reference: refCode,
          read: false,
          createdAt: serverTimestamp(),
        });
      } else if (newStatus === 'REJECTED') {
        await addDoc(collection(db, 'notifications'), {
          userId: payout.userId,
          kind: 'PAYOUT_REJECTED',
          title: 'Demande de retrait refusée',
          message: `Votre demande de retrait de ${formatFcfa(payout.amountFcfa)} n’a pas pu être validée. Vérifiez vos informations Wave dans Mon Portefeuille.`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      setFeedback(`Statut du retrait mis à jour : ${newStatus}.`);
      await loadAdminCollections();
    } catch {
      setError('Erreur lors de la mise à jour du retrait.');
    }
  };

  const handleActivateCampaign = async (camp: Campaign, approve: boolean) => {
    try {
      await updateDoc(doc(db, 'campaigns', camp.id), {
        status: approve ? 'ACTIVE' : 'REJECTED',
        paymentStatus: approve ? 'PAID' : 'REFUNDED',
        startDate: new Date().toISOString().slice(0, 10),
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Campagne « ${camp.trackTitle} » marquée ${approve ? 'ACTIVE' : 'REJECTED'}.`);
      await loadAdminCollections();
      onRefresh();
    } catch {
      setError('Impossible de modifier la campagne.');
    }
  };

  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!articleTitle.trim() || !articleBody.trim()) return;
    await addDoc(collection(db, 'mediaArticles'), {
      title: clampStr(articleTitle, 180),
      category: 'Actualité',
      authorName: clampStr(profile?.displayName || 'Rédaction DTI', 80),
      summary: clampStr(articleSummary || articleBody.slice(0, 140), 400),
      body: clampStr(articleBody, 4000),
      coverUrl: GENERATED_COVERS[3],
      published: true,
      createdAt: serverTimestamp(),
    });
    setArticleTitle('');
    setArticleSummary('');
    setArticleBody('');
    setFeedback('Article DTI Media publié.');
    onRefresh();
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !eventDesc.trim()) return;
    await addDoc(collection(db, 'events'), {
      title: clampStr(eventTitle, 140),
      eventType: 'Showcase',
      description: clampStr(eventDesc, 1200),
      location: clampStr(eventLocation, 160),
      eventDate: clampStr(eventDate, 60),
      organizer: 'DTI Events',
      coverUrl: STUDIO_ASSETS.eventShowcase,
      status: 'OPEN',
      participantsCount: 0,
      createdAt: serverTimestamp(),
    });
    setEventTitle('');
    setEventDesc('');
    setFeedback('Événement DTI Events créé.');
    onRefresh();
  };

  const handleUpdateProjectRemarkable = async (pr: Project, nextRemarkable: boolean) => {
    setError('');
    setFeedback('');
    try {
      const note = (projectNotesDraft[pr.id] ?? pr.dtiNote ?? '').trim();
      const payload: Record<string, unknown> = {
        isRemarkable: nextRemarkable,
        updatedAt: serverTimestamp(),
      };
      if (note) payload.dtiNote = clampStr(note, 800);
      await updateDoc(doc(db, 'projects', pr.id), payload);
      setFeedback(`Projet « ${pr.title} » mis à jour (${nextRemarkable ? 'Sélection Remarquable DTI' : 'Standard'}).`);
      await loadAdminCollections();
      onRefresh();
    } catch {
      setError('Impossible de mettre à jour ce projet.');
    }
  };

  const handleUpdateSupportRequest = async (
    reqItem: ProjectSupportRequest,
    nextStatus: ProjectSupportRequest['status']
  ) => {
    setError('');
    setFeedback('');
    try {
      const recommendation = (supportAdvicesDraft[reqItem.id] ?? reqItem.adminRecommendation ?? '').trim();
      const payload: Record<string, unknown> = {
        status: nextStatus,
        reviewedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      if (recommendation) payload.adminRecommendation = clampStr(recommendation, 1500);

      await updateDoc(doc(db, 'projects', reqItem.projectId, 'supportRequests', reqItem.id), payload);

      await addDoc(collection(db, 'notifications'), {
        userId: reqItem.requesterId,
        kind: 'PROJECT_SUPPORT',
        title: `Suivi DTI — ${clampStr(reqItem.projectTitle, 90)}`,
        message: recommendation
          ? `Statut : ${nextStatus}. Recommandation DTI : ${clampStr(recommendation, 350)}`
          : `Votre demande d’accompagnement DTI est passée au statut : ${nextStatus}.`,
        reference: clampStr(reqItem.projectId, 80),
        read: false,
        createdAt: serverTimestamp(),
      });

      setFeedback(`Demande d’accompagnement mise à jour (${nextStatus}).`);
      await loadAdminCollections();
    } catch {
      setError('Impossible de répondre à cette demande d’accompagnement.');
    }
  };

  const handleAwardBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    if (!awardUserId || awardReason.trim().length < 5) {
      setError('Sélectionnez un membre et saisissez un motif clair (5 caractères minimum).');
      return;
    }
    try {
      const targetUser = users.find((u) => u.uid === awardUserId);
      if (!targetUser) return;

      const userName = clampStr(targetUser.stageName || targetUser.displayName, 100);
      const badgeDef = BADGE_DEFINITIONS[awardBadgeCode];
      const finalTitle = clampStr(awardTitle.trim() || badgeDef.label, 120);
      const finalReason = clampStr(awardReason, 400);

      await addDoc(collection(db, 'achievements'), {
        userId: targetUser.uid,
        userName,
        badgeCode: awardBadgeCode,
        title: finalTitle,
        reason: finalReason,
        awardedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
      });

      const currentBadges = Array.isArray(targetUser.badges) ? targetUser.badges : [];
      const nextBadges = Array.from(new Set([...currentBadges, awardBadgeCode])).slice(0, 12);
      await updateDoc(doc(db, 'users', targetUser.uid), {
        badges: nextBadges,
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'notifications'), {
        userId: targetUser.uid,
        kind: 'BADGE_AWARDED',
        title: `Distinction Les Dominants : ${finalTitle}`,
        message: `Félicitations ${userName} ! DTI vous a décerné le badge « ${badgeDef.label} » : ${finalReason}`,
        reference: clampStr(targetUser.uid, 80),
        read: false,
        createdAt: serverTimestamp(),
      });

      setAwardTitle('');
      setAwardReason('');
      setFeedback(`Badge « ${badgeDef.label} » décerné à ${userName}.`);
      await loadAdminCollections();
      onRefresh();
    } catch {
      setError('Erreur lors de l’attribution du badge.');
    }
  };

  return (
    <div className="space-y-8 pb-4 min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">Administration DTI MUSIC</h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Gouvernance économique, validation manuelle Wave, campagnes et modération.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSeedPlatform}
          disabled={seeding}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white whitespace-nowrap shrink-0"
        >
          <Database className="w-4 h-4" />
          {seeding ? 'Initialisation...' : 'Initialiser catalogue & packs DTI'}
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] overflow-x-auto max-w-full min-w-0">
        {[
          { id: 'overview', label: 'Vue générale' },
          { id: 'branding', label: 'Logo & Nom' },
          { id: 'slides', label: `Affiches (${slidesDraft.length})` },
          { id: 'finance', label: 'Fonds Artistes & Recettes' },
          { id: 'payouts', label: `Retraits Wave (${payouts.filter((p) => p.status === 'PENDING').length})` },
          { id: 'campaigns', label: `Campagnes (${campaigns.length})` },
          { id: 'projects', label: `Projets & Accompagnement (${supportRequests.filter((s) => s.status === 'SUBMITTED').length})` },
          { id: 'dominants', label: `Badges & Avis (${reportedReviews.length})` },
          { id: 'editorial', label: 'Production / Média / Modération' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === t.id
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Membres inscrits</p>
              <p className="text-2xl font-mono font-bold text-[var(--text-primary)] tabular-nums mt-1">{users.length}</p>
            </div>
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Morceaux internes</p>
              <p className="text-2xl font-mono font-bold text-[var(--text-primary)] tabular-nums mt-1">{tracks.length}</p>
            </div>
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Recettes encaissées</p>
              <p className="text-2xl font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {formatFcfa(adminSettings?.collectedRevenueFcfa ?? 0)}
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Fonds Artistes disponible</p>
              <p className="text-2xl font-mono font-bold text-[var(--accent-text)] tabular-nums mt-1">
                {formatFcfa(adminSettings?.artistFundPoolFcfa ?? 0)}
              </p>
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--accent-text)]" /> Artistes & Certifications ({users.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-4">Nom / Scène</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Pays</th>
                    <th className="py-2 pr-4">Certification</th>
                    <th className="py-2">Inscription</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-faint)]">
                  {users.slice(0, 20).map((u) => (
                    <tr key={u.uid}>
                      <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">
                        <span className="inline-flex items-center gap-1.5">
                          {u.stageName || u.displayName}
                          {u.verified && <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-[var(--text-muted)]">{u.accountType}</td>
                      <td className="py-2.5 pr-4 text-[var(--text-muted)]">{u.country}</td>
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updateDoc(doc(db, 'users', u.uid), {
                                verified: !u.verified,
                                updatedAt: serverTimestamp(),
                              });
                              setFeedback(
                                `${u.stageName || u.displayName} : certification ${!u.verified ? 'activée' : 'retirée'}.`
                              );
                              onRefresh();
                            } catch {
                              setError('Impossible de modifier la certification.');
                            }
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                            u.verified
                              ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 hover:bg-sky-500/25'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <BadgeCheck className="w-3 h-3" />
                          {u.verified ? 'Certifié' : 'Certifier'}
                        </button>
                      </td>
                      <td className="py-2.5 text-[var(--text-muted)]">{formatDateFr(u.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* BRANDING: LOGO, NAME & KEYBOARD SHORTCUT */}
      {tab === 'branding' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveBranding}
            className="lg:col-span-7 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-5"
          >
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-[var(--accent-text)]" />
                Logo principal & nom de la plateforme
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Modifiez le logo et le texte affiché à côté (actuellement « {adminSettings?.brandName || DEFAULT_BRAND_NAME} »). Les changements s’appliquent immédiatement à l’en-tête pour tous les visiteurs.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={brandLogoDraft.trim() || `${import.meta.env.BASE_URL}icon.svg`}
                  alt="Aperçu du logo"
                  className="w-11 h-11 rounded-xl object-cover shrink-0 border border-[var(--border-subtle)] bg-[#09090D]"
                />
                <div className="min-w-0">
                  <p className="text-[11px] text-[var(--text-muted)]">Aperçu en direct</p>
                  <p className="text-lg font-display font-bold tracking-tight text-[var(--text-primary)] truncate">
                    {brandNameDraft.trim() || DEFAULT_BRAND_NAME}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetBranding}
                disabled={savingBranding}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Par défaut
              </button>
            </div>

            <div>
              <label htmlFor="dti-brand-name" className="block text-xs font-medium text-[var(--text-primary)] mb-1.5">
                Nom affiché à côté du logo *
              </label>
              <input
                id="dti-brand-name"
                type="text"
                required
                maxLength={60}
                value={brandNameDraft}
                onChange={(e) => setBrandNameDraft(e.target.value)}
                placeholder="Ex : DTI MUSIC"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-[var(--text-primary)]">
                Image du logo principal
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-[var(--accent-text)]" />
                  Importer depuis mon appareil
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadBrandLogo}
                    className="hidden"
                  />
                </label>
                {brandLogoDraft && (
                  <button
                    type="button"
                    onClick={() => setBrandLogoDraft('')}
                    className="px-3 py-2 rounded-xl text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                  >
                    Retirer l’image
                  </button>
                )}
              </div>
              <input
                type="text"
                value={brandLogoDraft.startsWith('data:') ? '' : brandLogoDraft}
                onChange={(e) => setBrandLogoDraft(e.target.value)}
                placeholder="Ou collez une URL d’image https://..."
                className="w-full px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              {brandLogoDraft.startsWith('data:') && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  Image locale prête ({Math.round(brandLogoDraft.length / 1024)} Ko — optimisée pour le web et GitHub Pages).
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-[var(--border-faint)] space-y-2">
              <label htmlFor="dti-android-apk-url" className="block text-xs font-medium text-[var(--text-primary)]">
                Lien APK Android officiel (optionnel, https://...)
              </label>
              <input
                id="dti-android-apk-url"
                type="url"
                maxLength={500}
                value={androidApkUrlDraft}
                onChange={(e) => setAndroidApkUrlDraft(e.target.value)}
                placeholder="https://github.com/.../releases/download/.../dti-music.apk"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                Lorsque ce lien est renseigné, les utilisateurs Android qui appuient sur la flèche de téléchargement téléchargent directement le fichier <span className="font-mono">.apk</span>. S’il est vide, la flèche installe la version Web Android. Sur iPhone, les utilisateurs restent automatiquement sur la version Web.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={savingBranding}
                className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white disabled:opacity-60"
              >
                {savingBranding ? 'Enregistrement...' : 'Enregistrer l’identité'}
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 space-y-5">
            <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
              <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Keyboard className="w-5 h-5 text-[var(--accent-text)]" />
                Raccourci clavier Console Admin
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Ouvrez directement cet espace d’administration depuis n’importe quelle page de la plateforme sans passer par les menus.
              </p>
              <div className="space-y-3 pt-1">
                <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-muted)]">Windows / Linux</span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-primary)]">
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">Ctrl</kbd>
                    <span>+</span>
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">Maj</kbd>
                    <span>+</span>
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">A</kbd>
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-muted)]">Mac</span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-primary)]">
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">⌘</kbd>
                    <span>+</span>
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">Maj</kbd>
                    <span>+</span>
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">A</kbd>
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <span className="text-xs text-[var(--text-muted)]">Alternative rapide</span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--text-primary)]">
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">Alt</kbd>
                    <span>+</span>
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">Maj</kbd>
                    <span>+</span>
                    <kbd className="px-2 py-1 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)]">A</kbd>
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Le raccourci est automatiquement désactivé lorsque vous tapez dans un champ texte ou formulaire.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
              <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[var(--accent-text)]" />
                Connexion base de données Android
              </h2>
              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Pour que votre application Android native partage exactement les mêmes comptes, clips, points et profils, utilisez ces identifiants Firebase :
              </p>
              <div className="space-y-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-muted)] block">Projet Firebase</span>
                  <code className="font-mono text-[var(--text-primary)] select-all">gen-lang-client-0832174179</code>
                </div>
                <div className="p-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                  <span className="text-[var(--text-muted)] block">Base Firestore partagée</span>
                  <code className="font-mono text-[var(--text-primary)] break-all select-all">ai-studio-fb09dacb-009b-44d3-a0c0-5265b41b8413</code>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* HERO SLIDES CAROUSEL MANAGER */}
      {tab === 'slides' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Layers className="w-5 h-5 text-[var(--accent-text)]" />
                Affiches défilantes (Slider d’accueil)
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Importez vos propres affiches authentiques (PNG, JPG ou WebP) pour informer la communauté. Recommandé : 1280×480 px (format paysage).
              </p>
            </div>
            {slidesDraft.length < 5 && (
              <button
                type="button"
                onClick={handleAddSlideSlot}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)]"
              >
                <Plus className="w-4 h-4 text-[var(--accent-text)]" />
                Ajouter une affiche
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5">
            {slidesDraft.map((slide, idx) => (
              <div
                key={slide.id}
                className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-[var(--accent-text)]">
                      #{idx + 1}
                    </span>
                    <span className="text-sm font-bold text-[var(--text-primary)]">
                      {slide.title || `Affiche ${idx + 1}`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={slide.active !== false}
                        onChange={(e) => updateSlideField(slide.id, 'active', e.target.checked)}
                        className="rounded border-[var(--border-subtle)]"
                      />
                      Visible
                    </label>
                    <button
                      type="button"
                      onClick={() => handleDeleteSlide(slide.id)}
                      disabled={savingSlideId === slide.id}
                      className="p-2 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10"
                      aria-label="Supprimer l’affiche"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Live compact preview */}
                <div className="relative aspect-[16/9] sm:aspect-[21/7] max-h-[200px] w-full rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[#14141a]">
                  {slide.imageUrl ? (
                    <>
                      <img
                        src={slide.imageUrl}
                        alt={slide.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
                    </>
                  ) : null}
                  <div className="relative z-10 h-full flex flex-col justify-end p-4">
                    <p className="text-sm sm:text-base font-bold text-white line-clamp-1">{slide.title}</p>
                    {slide.subtitle && (
                      <p className="text-[11px] text-white/80 line-clamp-1 mt-0.5">{slide.subtitle}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Titre *</label>
                    <input
                      type="text"
                      maxLength={100}
                      value={slide.title}
                      onChange={(e) => updateSlideField(slide.id, 'title', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">Destination du bouton</label>
                      <select
                        value={slide.ctaTarget || 'discovery'}
                        onChange={(e) => updateSlideField(slide.id, 'ctaTarget', e.target.value as HeroSlideTarget)}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      >
                        {SLIDE_TARGET_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">Ordre</label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={slide.order}
                        onChange={(e) => updateSlideField(slide.id, 'order', Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Texte descriptif</label>
                    <input
                      type="text"
                      maxLength={220}
                      value={slide.subtitle}
                      onChange={(e) => updateSlideField(slide.id, 'subtitle', e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Libellé du bouton</label>
                    <input
                      type="text"
                      maxLength={40}
                      value={slide.ctaLabel || ''}
                      onChange={(e) => updateSlideField(slide.id, 'ctaLabel', e.target.value)}
                      placeholder="Ex : Voir les clips"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Image réelle (upload ou URL https://)</label>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0">
                        <Upload className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                        Importer
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleUploadSlideImage(slide.id, e)}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="text"
                        value={slide.imageUrl?.startsWith('data:') ? '' : slide.imageUrl || ''}
                        onChange={(e) => updateSlideField(slide.id, 'imageUrl', e.target.value)}
                        placeholder={slide.imageUrl?.startsWith('data:') ? 'Image locale prête' : 'https://...'}
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                      {slide.imageUrl && (
                        <button
                          type="button"
                          onClick={() => updateSlideField(slide.id, 'imageUrl', '')}
                          className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                        >
                          Retirer
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => handleSaveSlide(slide)}
                    disabled={savingSlideId === slide.id}
                    className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold disabled:opacity-60"
                  >
                    {savingSlideId === slide.id ? 'Enregistrement...' : 'Publier cette affiche'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FINANCE & ARTIST FUND */}
      {tab === 'finance' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-6 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
          >
            <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Database className="w-5 h-5 text-[var(--accent-text)]" /> Répartition des Recettes Réelles (Total = 100%)
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { label: 'Fonds Artistes (%)', val: artistPct, set: setArtistPct },
                { label: 'Fonds Communauté (%)', val: communityPct, set: setCommunityPct },
                { label: 'Fonctionnement (%)', val: opsPct, set: setOpsPct },
                { label: 'Marketing (%)', val: mktPct, set: setMktPct },
                { label: 'Réserve Sécurité (%)', val: resPct, set: setResPct },
              ].map((item) => (
                <div key={item.label}>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">{item.label}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={item.val}
                    onChange={(e) => item.set(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono text-[var(--text-primary)]"
                  />
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={remunerationActive}
                onChange={(e) => setRemunerationActive(e.target.checked)}
                className="accent-[#DC2626]"
              />
              <span>Activer les distributions et demandes de retrait artistes</span>
            </label>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
            >
              Enregistrer la répartition
            </button>
          </form>

          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleRecordLedger}
              className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
            >
              <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-700 dark:text-emerald-400" /> Enregistrer une recette réelle ou dépense
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={ledgerKind}
                  onChange={(e) => setLedgerKind(e.target.value as 'REVENUE' | 'EXPENSE')}
                  className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                >
                  <option value="REVENUE">Recette encaissée (+)</option>
                  <option value="EXPENSE">Dépense réelle (-)</option>
                </select>
                <input
                  type="text"
                  required
                  value={ledgerSource}
                  onChange={(e) => setLedgerSource(e.target.value)}
                  placeholder="Source (Packs, Sponsoring...)"
                  className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
                <input
                  type="number"
                  min={100}
                  step={500}
                  value={ledgerAmount}
                  onChange={(e) => setLedgerAmount(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)]"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
              >
                Enregistrer au grand livre
              </button>
            </form>

            <form
              onSubmit={handleCreditArtistFromPool}
              className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3"
            >
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                Distribuer depuis le Fonds Artistes ({formatFcfa(adminSettings?.artistFundPoolFcfa ?? 0)} dispo.)
              </h3>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <select
                  required
                  value={creditArtistId}
                  onChange={(e) => setCreditArtistId(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                >
                  <option value="">Sélectionner un artiste éligible...</option>
                  {users
                    .filter((u) => u.isAdultEligible)
                    .map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.stageName || u.displayName} (@{u.username})
                      </option>
                    ))}
                </select>
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={creditAmountFcfa}
                  onChange={(e) => setCreditAmountFcfa(Number(e.target.value))}
                  className="w-full sm:w-36 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white whitespace-nowrap"
                >
                  Valider
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-12 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
            <h3 className="text-base font-bold text-[var(--text-primary)]">Journal comptable réel (FCFA)</h3>
            {ledger.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucune écriture comptable enregistrée.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {ledger.map((item) => (
                  <div key={item.id} className="flex items-center justify-between py-2 border-b border-[var(--border-faint)] text-xs">
                    <div>
                      <span className="text-[var(--text-primary)] font-medium">{item.source}</span>
                      <span className="text-[var(--text-muted)] ml-2">· {item.kind} · {formatDateFr(item.createdAt)}</span>
                    </div>
                    <span className="font-mono tabular-nums text-[var(--text-primary)]">{formatFcfa(item.amountFcfa)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* WAVE PAYOUTS */}
      {tab === 'payouts' && (
        <div className="space-y-4">
          {payouts.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
              Aucune demande de retrait Wave en cours.
            </div>
          ) : (
            payouts.map((p) => (
              <div
                key={p.id}
                className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-xs text-[var(--accent-text)]">{p.status} · {p.operator} · {formatDateFr(p.createdAt)}</p>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    {p.artistName} — {formatFcfa(p.amountFcfa)}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Bénéficiaire : {p.beneficiaryName} ({p.maskedNumber})
                    {p.transactionRef ? ` · Réf: ${p.transactionRef}` : ''}
                  </p>
                </div>

                {p.status !== 'PAID' && p.status !== 'REJECTED' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={trxRefs[p.id] || ''}
                      onChange={(e) => setTrxRefs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder="Réf Wave (ex: DTI-TRX-2026-...)"
                      className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => handleConfirmWavePayout(p, 'PAID')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                    >
                      Confirmer Paiement
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmWavePayout(p, 'REJECTED')}
                      className="px-3 py-2 rounded-xl bg-red-600/15 hover:bg-red-600/25 text-xs font-medium text-red-700 dark:text-red-300"
                    >
                      Rejeter
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* CAMPAIGNS & PACKS */}
      {tab === 'campaigns' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">Validation des Campagnes Artistes</h2>
            {campaigns.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucune campagne soumise.</p>
            ) : (
              campaigns.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-xs text-[var(--accent-text)]">{c.packageName} · {c.status} · Paiement: {c.paymentStatus}</p>
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">{c.trackTitle} — {c.artistName}</h3>
                    <p className="text-xs text-[var(--text-muted)]">{formatFcfa(c.budgetFcfa)}</p>
                  </div>
                  {c.status === 'PENDING_REVIEW' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleActivateCampaign(c, true)}
                        className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                      >
                        Activer & Valider Paiement
                      </button>
                      <button
                        type="button"
                        onClick={() => handleActivateCampaign(c, false)}
                        className="px-3 py-2 rounded-xl bg-red-600/15 hover:bg-red-600/25 text-xs text-red-700 dark:text-red-300"
                      >
                        Refuser
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">Packs configurés ({packages.length})</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {packages.map((pk) => (
                <div key={pk.id} className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-between">
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">{pk.name}</p>
                    <p className="text-xs text-[var(--text-muted)]">{formatFcfa(pk.priceFcfa)} · {pk.durationDays} jours</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateDoc(doc(db, 'campaignPackages', pk.id), {
                        status: pk.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE',
                        updatedAt: serverTimestamp(),
                      });
                      onRefresh();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                  >
                    {pk.status === 'ACTIVE' ? 'Suspendre' : 'Activer'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* EDITORIAL, APPLICATIONS & MODERATION */}
      {tab === 'editorial' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleCreateArticle} className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Publier un article DTI Media</h2>
            <input
              type="text"
              required
              value={articleTitle}
              onChange={(e) => setArticleTitle(e.target.value)}
              placeholder="Titre de l’article ou interview"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
            <input
              type="text"
              value={articleSummary}
              onChange={(e) => setArticleSummary(e.target.value)}
              placeholder="Résumé court"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            />
            <textarea
              rows={3}
              required
              value={articleBody}
              onChange={(e) => setArticleBody(e.target.value)}
              placeholder="Contenu complet..."
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white">
              Publier l’article
            </button>
          </form>

          <form onSubmit={handleCreateEvent} className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Créer un événement DTI Events</h2>
            <input
              type="text"
              required
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              placeholder="Titre du showcase / concert / audition"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <textarea
              rows={3}
              required
              value={eventDesc}
              onChange={(e) => setEventDesc(e.target.value)}
              placeholder="Programme et conditions..."
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white">
              Créer l’événement
            </button>
          </form>

          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Candidatures DTI Production ({applications.length})</h2>
            {applications.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucune candidature reçue.</p>
            ) : (
              applications.map((app) => (
                <div key={app.id} className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {app.stageName || app.fullName} · {app.category}
                    </p>
                    <select
                      value={app.status}
                      onChange={async (e) => {
                        await updateDoc(doc(db, 'artistApplications', app.id), {
                          status: e.target.value,
                          updatedAt: serverTimestamp(),
                        });
                        await loadAdminCollections();
                      }}
                      className="px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] text-[var(--accent-text)]"
                    >
                      <option value="SUBMITTED">SUBMITTED</option>
                      <option value="REVIEWING">REVIEWING</option>
                      <option value="SHORTLISTED">SHORTLISTED</option>
                      <option value="ACCEPTED">ACCEPTED</option>
                      <option value="ARCHIVED">ARCHIVED</option>
                    </select>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{app.pitch}</p>
                </div>
              ))
            )}
          </div>

          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3">
            <h2 className="text-base font-bold text-[var(--text-primary)]">Signalements & Modération ({reports.length})</h2>
            {reports.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucun signalement ouvert.</p>
            ) : (
              reports.map((rep) => (
                <div key={rep.id} className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{rep.targetType} · {rep.status}</p>
                    <p className="text-xs text-[var(--text-muted)] truncate">{rep.reason}</p>
                  </div>
                  {rep.status === 'OPEN' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateDoc(doc(db, 'reports', rep.id), { status: 'RESOLVED' });
                        await loadAdminCollections();
                      }}
                      className="px-3 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[11px] font-semibold text-white shrink-0"
                    >
                      Résoudre
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* PROJECTS & DTI ACCOMPAGNEMENT */}
      {tab === 'projects' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
              <FolderKanban className="w-5 h-5 text-[var(--accent-text)]" />
              Demandes d’Accompagnement DTI ({supportRequests.length})
            </h2>
            {supportRequests.length === 0 ? (
              <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                Aucune demande d’accompagnement DTI soumise pour l’instant.
              </div>
            ) : (
              <div className="space-y-3">
                {supportRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[var(--accent-text)]">
                          {req.needType} · {req.status}
                        </p>
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">
                          {req.projectTitle} — par {req.requesterName}
                        </h3>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)]">{formatDateFr(req.createdAt)}</span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{req.message}</p>

                    <textarea
                      rows={2}
                      value={supportAdvicesDraft[req.id] ?? req.adminRecommendation ?? ''}
                      onChange={(e) => setSupportAdvicesDraft((prev) => ({ ...prev, [req.id]: e.target.value }))}
                      placeholder="Rédiger la recommandation stratégique ou réponse officielle DTI..."
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      {(['IN_REVIEW', 'ADVISED', 'CLOSED'] as ProjectSupportRequest['status'][]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleUpdateSupportRequest(req, st)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            st === 'ADVISED'
                              ? 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
                              : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                          }`}
                        >
                          Marquer : {st}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Projets Collaboratifs Les Dominants ({allProjects.length})
            </h2>
            {allProjects.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucun projet enregistré.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {allProjects.map((pr) => (
                  <div
                    key={pr.id}
                    className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-[var(--accent-text)]">
                          {pr.projectType} · {pr.status} · {pr.membersCount} membre(s)
                        </p>
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">{pr.title}</h3>
                        <p className="text-[11px] text-[var(--text-muted)]">Porteur : {pr.ownerName}</p>
                      </div>
                      {pr.isRemarkable && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-semibold">
                          Remarquable
                        </span>
                      )}
                    </div>

                    <input
                      type="text"
                      value={projectNotesDraft[pr.id] ?? pr.dtiNote ?? ''}
                      onChange={(e) => setProjectNotesDraft((prev) => ({ ...prev, [pr.id]: e.target.value }))}
                      placeholder="Note éditoriale DTI visible sur le projet..."
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleUpdateProjectRemarkable(pr, !pr.isRemarkable)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                      >
                        {pr.isRemarkable ? 'Retirer du Hall of Fame' : 'Distinguer « Projet Remarquable »'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BADGES LES DOMINANTS & MODERATION AVIS */}
      {tab === 'dominants' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleAwardBadge}
            className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
          >
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Award className="w-5 h-5 text-[var(--accent-text)]" />
              Décerner un badge officiel Les Dominants
            </h2>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Membre destinataire *</label>
              <select
                required
                value={awardUserId}
                onChange={(e) => setAwardUserId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                <option value="">Sélectionner un membre...</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.stageName || u.displayName} (@{u.username}) — {u.profession || u.accountType}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Badge officiel *</label>
              <select
                value={awardBadgeCode}
                onChange={(e) => setAwardBadgeCode(e.target.value as BadgeCode)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              >
                {(Object.keys(BADGE_DEFINITIONS) as BadgeCode[]).map((code) => (
                  <option key={code} value={code}>
                    {BADGE_DEFINITIONS[code].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Intitulé personnalisé (facultatif)</label>
              <input
                type="text"
                value={awardTitle}
                onChange={(e) => setAwardTitle(e.target.value)}
                placeholder={BADGE_DEFINITIONS[awardBadgeCode].label}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Motif officiel de la distinction *</label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={awardReason}
                onChange={(e) => setAwardReason(e.target.value)}
                placeholder="Ex: Direction artistique exemplaire sur l’EP Horizon & implication communautaire..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
            >
              Attribuer le badge & notifier
            </button>
          </form>

          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
            <h2 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Star className="w-5 h-5 text-[var(--accent-text)]" />
              Modération des évaluations signalées ({reportedReviews.length})
            </h2>

            {reportedReviews.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucune évaluation signalée en attente.</p>
            ) : (
              <div className="space-y-3">
                {reportedReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[var(--text-primary)]">
                        {rev.reviewerName} → {rev.targetUserName} ({rev.overallScore.toFixed(1)}/5)
                      </p>
                      <span className="text-[10px] text-[var(--accent-text)]">{rev.projectTitle}</span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">{rev.comment}</p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateDoc(doc(db, 'projectReviews', rev.id), { reported: false });
                          setFeedback('Évaluation maintenue (signalement levé).');
                          await loadAdminCollections();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      >
                        Maintenir l’avis
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteDoc(doc(db, 'projectReviews', rev.id));
                          setFeedback('Évaluation supprimée.');
                          await loadAdminCollections();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600/15 text-xs font-medium text-red-700 dark:text-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Supprimer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
