import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { CheckCircle2, Database, DollarSign, Shield, Sparkles, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { STUDIO_ASSETS } from '../lib/assets';
import { clampStr, db, formatDateFr, formatFcfa } from '../lib/firebase';
import { seedDtiPlatformData } from '../lib/seedData';
import {
  AdminSettings,
  ArtistApplication,
  ArtistPayout,
  Campaign,
  CampaignPackage,
  ContentReport,
  GENERATED_COVERS,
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
}

export function AdminPage({
  users,
  tracks,
  packages,
  adminSettings,
  onRefresh,
}: AdminPageProps) {
  const { firebaseUser, profile, isAdmin } = useAuth();

  const [tab, setTab] = useState<'overview' | 'finance' | 'payouts' | 'campaigns' | 'editorial'>('overview');
  const [payouts, setPayouts] = useState<ArtistPayout[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [applications, setApplications] = useState<ArtistApplication[]>([]);
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [ledger, setLedger] = useState<RevenueLedgerEntry[]>([]);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);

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
    }
  }, [adminSettings]);

  const loadAdminCollections = async () => {
    if (!isAdmin) return;
    try {
      const [pSnap, cSnap, aSnap, rSnap, lSnap] = await Promise.all([
        getDocs(query(collection(db, 'artistPayouts'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'campaigns'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'artistApplications'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'reports'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'revenueLedger'), orderBy('createdAt', 'desc'))),
      ]);
      setPayouts(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ArtistPayout, 'id'>) })));
      setCampaigns(cSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Campaign, 'id'>) })));
      setApplications(aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ArtistApplication, 'id'>) })));
      setReports(rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ContentReport, 'id'>) })));
      setLedger(lSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RevenueLedgerEntry, 'id'>) })));
    } catch {
      // collections may be empty initially
    }
  };

  useEffect(() => {
    void loadAdminCollections();
  }, [isAdmin]);

  if (!isAdmin || !firebaseUser) {
    return (
      <div className="max-w-lg mx-auto p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-3 my-10">
        <Shield className="w-8 h-8 text-amber-600 dark:text-amber-400 mx-auto" />
        <h1 className="text-xl font-bold text-[var(--text-primary)]">Espace Administration Sécurisé</h1>
        <p className="text-xs text-[var(--text-muted)]">
          L’accès à la console d’administration DTI MUSIC est strictement réservé aux comptes administrateurs vérifiés.
        </p>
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
          <Sparkles className="w-4 h-4" />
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
          { id: 'finance', label: 'Fonds Artistes & Recettes' },
          { id: 'payouts', label: `Retraits Wave (${payouts.filter((p) => p.status === 'PENDING').length})` },
          { id: 'campaigns', label: `Campagnes (${campaigns.length})` },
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
              <Users className="w-4 h-4 text-[var(--accent-text)]" /> Derniers membres & artistes
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-4">Nom / Scène</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Pays</th>
                    <th className="py-2 pr-4">Éligibilité adulte</th>
                    <th className="py-2">Inscription</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-faint)]">
                  {users.slice(0, 10).map((u) => (
                    <tr key={u.uid}>
                      <td className="py-2.5 pr-4 font-medium text-[var(--text-primary)]">{u.stageName || u.displayName}</td>
                      <td className="py-2.5 pr-4 text-[var(--text-muted)]">{u.accountType}</td>
                      <td className="py-2.5 pr-4 text-[var(--text-muted)]">{u.country}</td>
                      <td className="py-2.5 pr-4 text-[var(--accent-text)]">{u.isAdultEligible ? 'Éligible' : 'Mineur'}</td>
                      <td className="py-2.5 text-[var(--text-muted)]">{formatDateFr(u.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
    </div>
  );
}
