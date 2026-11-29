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
  where,
  writeBatch,
} from 'firebase/firestore';
import { Bell, Coins, Lock, ShieldCheck, Smartphone, Wallet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db, formatDateFr, formatFcfa, maskPhoneNumber } from '../lib/firebase';
import {
  AdminSettings,
  ArtistEarning,
  ArtistPayout,
  DtiNotification,
  DtmTransaction,
  DtmWallet,
  PaymentOperator,
  PaymentProfile,
} from '../types/dti';

interface WalletPageProps {
  adminSettings: AdminSettings | null;
}

export function WalletPage({ adminSettings }: WalletPageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();

  const [dtmWallet, setDtmWallet] = useState<DtmWallet | null>(null);
  const [dtmTxs, setDtmTxs] = useState<DtmTransaction[]>([]);
  const [earnings, setEarnings] = useState<ArtistEarning | null>(null);
  const [paymentProfile, setPaymentProfile] = useState<PaymentProfile | null>(null);
  const [payouts, setPayouts] = useState<ArtistPayout[]>([]);
  const [notifications, setNotifications] = useState<DtiNotification[]>([]);
  const [loading, setLoading] = useState(true);

  // Payment profile form state
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [operator, setOperator] = useState<PaymentOperator>('WAVE_CI');
  const [paymentNumber, setPaymentNumber] = useState('');
  const [confirmNumber, setConfirmNumber] = useState('');
  const [country, setCountry] = useState('Côte d’Ivoire');
  const [savingPayment, setSavingPayment] = useState(false);

  // Withdrawal form state
  const [withdrawAmount, setWithdrawAmount] = useState(1000);
  const [submittingPayout, setSubmittingPayout] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const loadWalletData = async () => {
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [wSnap, eSnap, pSnap] = await Promise.all([
        getDoc(doc(db, 'dtmWallets', firebaseUser.uid)),
        getDoc(doc(db, 'artistEarnings', firebaseUser.uid)),
        getDoc(doc(db, 'paymentProfiles', firebaseUser.uid)),
      ]);

      setDtmWallet(wSnap.exists() ? (wSnap.data() as DtmWallet) : null);
      setEarnings(eSnap.exists() ? (eSnap.data() as ArtistEarning) : null);
      if (pSnap.exists()) {
        const pp = pSnap.data() as PaymentProfile;
        setPaymentProfile(pp);
        setBeneficiaryName(pp.beneficiaryName);
        setOperator(pp.operator);
        setPaymentNumber(pp.paymentNumber);
        setConfirmNumber(pp.paymentNumber);
        setCountry(pp.country);
      }

      const txSnap = await getDocs(
        query(collection(db, 'dtmTransactions'), where('userId', '==', firebaseUser.uid), orderBy('createdAt', 'desc'))
      );
      setDtmTxs(txSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DtmTransaction, 'id'>) })));

      const paySnap = await getDocs(
        query(collection(db, 'artistPayouts'), where('userId', '==', firebaseUser.uid), orderBy('createdAt', 'desc'))
      );
      setPayouts(paySnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ArtistPayout, 'id'>) })));

      const notifSnap = await getDocs(
        query(collection(db, 'notifications'), where('userId', '==', firebaseUser.uid), orderBy('createdAt', 'desc'))
      );
      setNotifications(notifSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DtiNotification, 'id'>) })));
    } catch {
      // ignore empty index/query until records exist
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWalletData();
  }, [firebaseUser?.uid]);

  if (!firebaseUser) {
    return (
      <div className="max-w-2xl mx-auto p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-4 my-10">
        <Wallet className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
        <h1 className="text-xl font-bold text-[var(--text-primary)]">Portefeuille & Économie Artiste</h1>
        <p className="text-sm text-[var(--text-muted)]">
          Connectez-vous pour consulter vos points communautaires DTM, votre portefeuille financier FCFA et vos informations privées de paiement Wave.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-sm font-semibold text-white"
        >
          Se connecter / S’inscrire
        </button>
      </div>
    );
  }

  const handleSavePaymentProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    if (!isVerifiedMember) {
      setError('Votre compte doit être actif et vérifié avant d’enregistrer vos informations de paiement.');
      return;
    }
    if (paymentNumber.trim() !== confirmNumber.trim()) {
      setError('Le numéro de paiement et sa confirmation ne correspondent pas.');
      return;
    }
    if (paymentNumber.trim().length < 6) {
      setError('Veuillez saisir un numéro Wave ou Mobile Money valide.');
      return;
    }

    setSavingPayment(true);
    try {
      await setDoc(doc(db, 'paymentProfiles', firebaseUser.uid), {
        userId: firebaseUser.uid,
        beneficiaryName: clampStr(beneficiaryName, 100),
        operator,
        paymentNumber: clampStr(paymentNumber, 30),
        country: clampStr(country, 80),
        verificationStatus: 'PENDING',
        updatedAt: serverTimestamp(),
      });
      setFeedback('Informations de paiement enregistrées en mode privé et sécurisé.');
      await loadWalletData();
    } catch {
      setError('Erreur lors de la sauvegarde des informations de paiement.');
    } finally {
      setSavingPayment(false);
    }
  };

  const handleRequestWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');

    if (!profile?.isAdultEligible) {
      setError('Les retraits financiers sont réservés aux comptes majeurs légalement éligibles.');
      return;
    }
    if (!adminSettings?.remunerationActive) {
      setError('Les distributions et retraits sont temporairement suspendus par l’administration DTI.');
      return;
    }
    if (!paymentProfile) {
      setError('Veuillez d’abord enregistrer vos informations de paiement Wave / Mobile Money.');
      return;
    }
    const minPayout = adminSettings?.minPayoutFcfa || 1000;
    const available = earnings?.availableFcfa || 0;
    if (withdrawAmount < minPayout) {
      setError(`Le montant minimum de retrait est de ${formatFcfa(minPayout)}.`);
      return;
    }
    if (withdrawAmount > available) {
      setError('Votre solde disponible est insuffisant pour ce retrait.');
      return;
    }

    setSubmittingPayout(true);
    try {
      const payoutRef = await addDoc(collection(db, 'artistPayouts'), {
        userId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        amountFcfa: Number(withdrawAmount),
        operator: paymentProfile.operator,
        beneficiaryName: paymentProfile.beneficiaryName,
        maskedNumber: maskPhoneNumber(paymentProfile.paymentNumber),
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        userId: firebaseUser.uid,
        kind: 'COMMUNITY',
        title: 'Demande de retrait enregistrée',
        message: `Votre demande de retrait de ${formatFcfa(withdrawAmount)} via ${paymentProfile.operator} est en attente de vérification administrative manuelle.`,
        reference: payoutRef.id.slice(0, 12).toUpperCase(),
        read: false,
        createdAt: serverTimestamp(),
      });
      setFeedback('Demande de retrait transmise. Elle fera l’objet d’une vérification puis d’un paiement Wave manuel par un administrateur DTI.');
      await loadWalletData();
    } catch {
      setError('Impossible de soumettre la demande de retrait.');
    } finally {
      setSubmittingPayout(false);
    }
  };

  const handleSpendDtmBoost = async () => {
    if (!dtmWallet || dtmWallet.balance < 25) {
      setError('Il vous faut au moins 25 points DTM pour activer une mise en avant communautaire.');
      return;
    }
    setError('');
    setFeedback('');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'dtmWallets', firebaseUser.uid), {
        balance: dtmWallet.balance - 25,
        totalSpent: dtmWallet.totalSpent + 25,
        updatedAt: serverTimestamp(),
      });
      const txRef = doc(collection(db, 'dtmTransactions'));
      batch.set(txRef, {
        userId: firebaseUser.uid,
        type: 'SPEND',
        amount: 25,
        reason: 'Mise en avant profil communautaire DTI (outil interne)',
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      setFeedback('25 DTM utilisés pour valoriser votre profil dans la communauté DTI.');
      await loadWalletData();
    } catch {
      setError('Impossible d’effectuer cette dépense DTM.');
    }
  };

  const markNotificationRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-10 pb-4 min-w-0">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">Mon Portefeuille DTI</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Comptabilité strictement séparée entre points communautaires DTM et revenus financiers réels en FCFA.
          </p>
        </div>
        {adminSettings && !adminSettings.remunerationActive && (
          <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
            Suspension temporaire des distributions financières active
          </span>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Two strictly separated ledgers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. DTM Points Wallet */}
        <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-[var(--accent-text)]">Récompense communautaire non monétaire</p>
              <h2 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">Portefeuille DTM</h2>
            </div>
            <Coins className="w-5 h-5 text-[var(--accent-text)]" />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
              <p className="text-[11px] text-[var(--text-muted)]">Solde DTM</p>
              <p className="text-xl font-mono font-bold text-[var(--text-primary)] tabular-nums mt-1">
                {loading ? '...' : dtmWallet?.balance ?? 0}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
              <p className="text-[11px] text-[var(--text-muted)]">Total gagné</p>
              <p className="text-xl font-mono font-semibold text-[var(--accent-text)] tabular-nums mt-1">
                {loading ? '...' : dtmWallet?.totalEarned ?? 0}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
              <p className="text-[11px] text-[var(--text-muted)]">Utilisés</p>
              <p className="text-xl font-mono font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                {loading ? '...' : dtmWallet?.totalSpent ?? 0}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--border-faint)]">
            <p className="text-xs text-[var(--text-muted)]">
              Gagnez des DTM via les challenges internes et retours constructifs. Non convertible en argent.
            </p>
            <button
              type="button"
              onClick={handleSpendDtmBoost}
              className="px-3.5 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              Utiliser 25 DTM
            </button>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto">
            <p className="text-xs font-semibold text-[var(--text-primary)]">Historique DTM</p>
            {dtmTxs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucune transaction DTM enregistrée.</p>
            ) : (
              dtmTxs.map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between py-2 border-b border-[var(--border-faint)] text-xs"
                >
                  <div className="min-w-0 pr-3">
                    <p className="text-[var(--text-primary)] truncate">{tx.reason}</p>
                    <p className="text-[11px] text-[var(--text-muted)]">{formatDateFr(tx.createdAt)}</p>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-semibold shrink-0 ${
                      tx.type === 'SPEND' ? 'text-amber-700 dark:text-amber-300' : 'text-[var(--accent-text)]'
                    }`}
                  >
                    {tx.type === 'SPEND' ? `-${tx.amount}` : `+${tx.amount}`} DTM
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 2. Artist Financial Wallet (FCFA) */}
        <section className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-emerald-700 dark:text-emerald-400">Comptabilité financière réelle (FCFA)</p>
              <h2 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">Revenus Artistes & Retraits</h2>
            </div>
            <Wallet className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
              <p className="text-[11px] text-[var(--text-muted)]">Disponible</p>
              <p className="text-base font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                {formatFcfa(earnings?.availableFcfa ?? 0)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
              <p className="text-[11px] text-[var(--text-muted)]">En attente</p>
              <p className="text-base font-mono font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                {formatFcfa(earnings?.pendingFcfa ?? 0)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
              <p className="text-[11px] text-[var(--text-muted)]">Validés</p>
              <p className="text-base font-mono font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                {formatFcfa(earnings?.validatedFcfa ?? 0)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
              <p className="text-[11px] text-[var(--text-muted)]">Payés</p>
              <p className="text-base font-mono font-semibold text-[var(--accent-text)] tabular-nums mt-1">
                {formatFcfa(earnings?.paidFcfa ?? 0)}
              </p>
            </div>
          </div>

          {!profile?.isAdultEligible ? (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-800 dark:text-amber-200">
              Les retraits et fonctions financières sont restreints pour les comptes mineurs.
            </div>
          ) : (
            <form onSubmit={handleRequestWithdrawal} className="space-y-3 pt-2 border-t border-[var(--border-faint)]">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="number"
                  min={adminSettings?.minPayoutFcfa || 1000}
                  step={500}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  disabled={submittingPayout || (earnings?.availableFcfa || 0) < (adminSettings?.minPayoutFcfa || 1000)}
                  className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {submittingPayout ? 'Envoi...' : 'Demander un retrait Wave'}
                </button>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Seuil minimum : {formatFcfa(adminSettings?.minPayoutFcfa || 1000)}. Validation manuelle par l’administration DTI avant envoi Wave officiel.
              </p>
            </form>
          )}

          <div className="space-y-2 max-h-40 overflow-y-auto">
            <p className="text-xs font-semibold text-[var(--text-primary)]">Historique des retraits</p>
            {payouts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Aucune demande de retrait enregistrée.</p>
            ) : (
              payouts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between py-2 border-b border-[var(--border-faint)] text-xs"
                >
                  <div>
                    <p className="text-[var(--text-primary)] font-medium">
                      {formatFcfa(p.amountFcfa)} · {p.operator} ({p.maskedNumber})
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {formatDateFr(p.createdAt)} {p.transactionRef ? `· Réf: ${p.transactionRef}` : ''}
                    </p>
                  </div>
                  <span className="font-semibold text-[var(--accent-text)]">{p.status}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Private Wave / Mobile Money Payment Info */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-[var(--accent-text)]" />
                Mes Informations de Paiement (Wave & Mobile Money)
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                Données privées chiffrées par règles d’accès : jamais affichées publiquement.
              </p>
            </div>
            {paymentProfile && (
              <span className="text-xs font-medium text-[var(--accent-text)]">
                Statut : {paymentProfile.verificationStatus}
              </span>
            )}
          </div>

          <form onSubmit={handleSavePaymentProfile} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom complet du bénéficiaire *</label>
                <input
                  type="text"
                  required
                  value={beneficiaryName}
                  onChange={(e) => setBeneficiaryName(e.target.value)}
                  placeholder="Nom sur votre compte Wave"
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Opérateur de paiement *</label>
                <select
                  value={operator}
                  onChange={(e) => setOperator(e.target.value as PaymentOperator)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  <option value="WAVE_CI">Wave — Côte d’Ivoire</option>
                  <option value="WAVE_SN">Wave — Sénégal</option>
                  <option value="ORANGE_MONEY">Orange Money</option>
                  <option value="MTN_MOMO">MTN Mobile Money</option>
                  <option value="MOOV_MONEY">Moov Money</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Numéro de paiement *</label>
                <input
                  type="tel"
                  required
                  value={paymentNumber}
                  onChange={(e) => setPaymentNumber(e.target.value)}
                  placeholder="+225 07 00 00 00 00"
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Confirmation du numéro *</label>
                <input
                  type="tel"
                  required
                  value={confirmNumber}
                  onChange={(e) => setConfirmNumber(e.target.value)}
                  placeholder="Répétez le numéro"
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm font-mono text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Pays *</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                Traitement administratif vérifié sans simulation d’API
              </span>
              <button
                type="submit"
                disabled={savingPayment}
                className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                {savingPayment ? 'Sauvegarde...' : 'Enregistrer mes informations'}
              </button>
            </div>
          </form>
        </section>

        {/* Financial Notifications */}
        <section className="lg:col-span-5 p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[var(--accent-text)]" />
              Notifications Financières
            </h2>
            <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">{notifications.length}</span>
          </div>

          <div className="space-y-3 max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Aucune notification financière reçue. Les confirmations de paiement DTI-TRX s’afficheront ici uniquement après validation réelle.
              </p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => !n.read && markNotificationRead(n.id)}
                  className={`p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    n.read
                      ? 'bg-[var(--bg-canvas)] border-[var(--border-faint)]'
                      : 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">{n.title}</p>
                    <span className="text-[10px] text-[var(--text-muted)]">{formatDateFr(n.createdAt)}</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] whitespace-pre-line mt-1.5 leading-relaxed">
                    {n.message}
                  </p>
                  {n.reference && (
                    <p className="text-[11px] font-mono text-[var(--accent-text)] mt-1.5">Réf : {n.reference}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
