import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Check, Megaphone, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db, formatDateFr, formatFcfa } from '../lib/firebase';
import { Campaign, CampaignPackage, GENERATED_COVERS, Track } from '../types/dti';

interface CampaignsPageProps {
  packages: CampaignPackage[];
  myCampaigns: Campaign[];
  myTracks: Track[];
  onRefresh: () => void;
}

export function CampaignsPage({ packages, myCampaigns, myTracks, onRefresh }: CampaignsPageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();
  const [selectedPkg, setSelectedPkg] = useState<CampaignPackage | null>(null);
  const [trackId, setTrackId] = useState('');
  const [trackTitle, setTrackTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState<string>(GENERATED_COVERS[0]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const handleOpenCreate = (pkg: CampaignPackage) => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    setSelectedPkg(pkg);
    setTrackId(myTracks[0]?.id || '');
    setTrackTitle(myTracks[0]?.title || '');
    setCoverUrl(myTracks[0]?.coverUrl || GENERATED_COVERS[0]);
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg || !isVerifiedMember || !firebaseUser || !profile) return;

    setBusy(true);
    setNotice('');
    try {
      const linkedTrack = myTracks.find((t) => t.id === trackId);
      const finalTitle = linkedTrack ? linkedTrack.title : trackTitle.trim();
      if (!finalTitle) {
        setNotice('Veuillez sélectionner ou saisir le titre de votre œuvre.');
        setBusy(false);
        return;
      }

      const payload: Record<string, unknown> = {
        artistId: firebaseUser.uid,
        artistName: clampStr(profile.stageName || profile.displayName, 100),
        trackTitle: clampStr(finalTitle, 140),
        coverUrl: clampStr(coverUrl, 500),
        description: clampStr(description, 600),
        packageCode: selectedPkg.code,
        packageName: selectedPkg.name,
        budgetFcfa: selectedPkg.priceFcfa,
        placements: selectedPkg.placements,
        paymentStatus: 'PENDING',
        status: 'PENDING_REVIEW',
        impressions: 0,
        clicks: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (linkedTrack) payload.trackId = linkedTrack.id;

      await addDoc(collection(db, 'campaigns'), payload);
      setSelectedPkg(null);
      setDescription('');
      setNotice('Campagne soumise avec succès. Elle sera activée après validation éditoriale et encaissement réel.');
      onRefresh();
    } catch {
      setNotice('Impossible de soumettre la campagne.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-10 pb-4 min-w-0">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">Boutique de Campagnes & Packs DTI</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1 max-w-2xl">
            Promouvez vos sorties directement auprès de la communauté DTI MUSIC grâce à des emplacements internes identifiés comme sponsorisés.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          <span>Aucune vente de vues, likes ou abonnements YouTube</span>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs text-[var(--accent-text)]">
          {notice}
        </div>
      )}

      {/* Packages Shop */}
      {packages.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
          Aucun pack promotionnel configuré. L’administrateur peut initialiser ou créer des packs depuis l’espace Administration.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {packages.map((pkg) => (
            <div
              key={pkg.id}
              className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div>
                  <p className="text-xs text-[var(--accent-text)]">Durée · {pkg.durationDays} jours</p>
                  <h2 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">{pkg.name}</h2>
                  <p className="text-2xl font-mono font-bold text-[var(--text-primary)] tabular-nums mt-2">
                    {formatFcfa(pkg.priceFcfa)}
                  </p>
                </div>

                <div className="space-y-2 pt-3 border-t border-[var(--border-faint)]">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Espaces internes DTI</p>
                  <p className="text-xs text-[var(--text-muted)]">{pkg.placements.join(' · ')}</p>
                </div>

                <ul className="space-y-2">
                  {pkg.benefits.map((b, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-[var(--text-muted)]">
                      <Check className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handleOpenCreate(pkg)}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors"
              >
                Lancer une campagne
              </button>
            </div>
          ))}
        </div>
      )}

      {/* My Campaigns Table */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-[var(--accent-text)]" />
          <h2 className="text-xl font-bold text-[var(--text-primary)]">Mes Campagnes Promotionnelles</h2>
        </div>

        {!firebaseUser ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
            Connectez-vous pour suivre vos campagnes promotionnelles et statistiques de diffusion interne.
          </div>
        ) : myCampaigns.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
            Vous n’avez pas encore lancé de campagne promotionnelle sur DTI MUSIC.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                  <th className="py-3 px-4 font-medium">Œuvre</th>
                  <th className="py-3 px-4 font-medium">Pack</th>
                  <th className="py-3 px-4 font-medium text-right">Budget</th>
                  <th className="py-3 px-4 font-medium">Paiement</th>
                  <th className="py-3 px-4 font-medium">Statut</th>
                  <th className="py-3 px-4 font-medium text-right">Impressions</th>
                  <th className="py-3 px-4 font-medium text-right">Clics</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-faint)] text-xs">
                {myCampaigns.map((c) => (
                  <tr key={c.id} className="hover:bg-[var(--bg-subtle)]">
                    <td className="py-3 px-4 font-medium text-[var(--text-primary)]">{c.trackTitle}</td>
                    <td className="py-3 px-4 text-[var(--text-muted)]">{c.packageName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-primary)]">{formatFcfa(c.budgetFcfa)}</td>
                    <td className="py-3 px-4 text-[var(--text-muted)]">{c.paymentStatus}</td>
                    <td className="py-3 px-4 text-[var(--accent-text)] font-medium">{c.status}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-primary)]">{c.impressions}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--text-primary)]">{c.clicks}</td>
                    <td className="py-3 px-4 text-[var(--text-muted)]">{formatDateFr(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Campaign Creation Modal */}
      {selectedPkg && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs text-[var(--accent-text)] truncate">{selectedPkg.name} · {formatFcfa(selectedPkg.priceFcfa)}</p>
                <h3 className="text-lg font-bold text-[var(--text-primary)]">Configurer la campagne</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPkg(null)}
                aria-label="Fermer"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateCampaign} className="space-y-3.5">
              {myTracks.length > 0 && (
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Sélectionner un de vos morceaux</label>
                  <select
                    value={trackId}
                    onChange={(e) => {
                      setTrackId(e.target.value);
                      const found = myTracks.find((t) => t.id === e.target.value);
                      if (found) {
                        setTrackTitle(found.title);
                        if (found.coverUrl) setCoverUrl(found.coverUrl);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  >
                    <option value="">Saisir un autre titre</option>
                    {myTracks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.genre})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {!trackId && (
                <div>
                  <label className="block text-xs text-[var(--text-muted)] mb-1">Titre du morceau / projet *</label>
                  <input
                    type="text"
                    required
                    value={trackTitle}
                    onChange={(e) => setTrackTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Message promotionnel (affiché avec mention Sponsorisé) *</label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={550}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Présentez votre sortie à la communauté DTI..."
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>

              <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-[11px] text-[var(--text-muted)]">
                Diffusion prévue : {selectedPkg.placements.join(', ')} pendant {selectedPkg.durationDays} jours. La campagne est activée après vérification des droits et validation de paiement par l’administration DTI.
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedPkg(null)}
                  className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)]"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                >
                  {busy ? 'Envoi...' : 'Soumettre la campagne'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
