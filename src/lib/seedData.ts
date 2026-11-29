import { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { STUDIO_ASSETS } from './assets';
import { clampStr, db, handleFirestoreError, OperationType } from './firebase';
import { AccountType, GENERATED_COVERS } from '../types/dti';

export interface OnboardingInput {
  displayName: string;
  username: string;
  stageName?: string;
  city?: string;
  country: string;
  accountType: AccountType;
  genre?: string;
  bio?: string;
  birthYear: number;
  parentalConsent: boolean;
  termsAccepted: boolean;
}

export async function ensureUserOnboardingDocs(user: User, input: OnboardingInput) {
  const currentYear = new Date().getFullYear();
  const age = currentYear - input.birthYear;
  const isMinor = age < 18;
  const isAdultEligible = age >= 18;

  const role =
    input.accountType === 'ARTIST' || input.accountType === 'BEATMAKER'
      ? 'ARTIST'
      : input.accountType === 'PRODUCER' || input.accountType === 'MUSIC_PROFESSIONAL'
        ? 'PRODUCER'
        : 'MEMBER';

  const batch = writeBatch(db);

  const publicRef = doc(db, 'users', user.uid);
  const publicPayload: Record<string, unknown> = {
    uid: user.uid,
    displayName: clampStr(input.displayName, 80) || 'Membre DTI',
    username: clampStr(input.username.replace(/[^a-zA-Z0-9_.-]/g, ''), 40) || `dti_${user.uid.slice(0, 6)}`,
    accountType: input.accountType,
    role,
    country: clampStr(input.country, 80) || 'Côte d’Ivoire',
    followersCount: 0,
    followingCount: 0,
    isAdultEligible,
    verified: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.stageName?.trim()) publicPayload.stageName = clampStr(input.stageName, 80);
  if (input.city?.trim()) publicPayload.city = clampStr(input.city, 80);
  if (input.genre?.trim()) publicPayload.genre = clampStr(input.genre, 60);
  if (input.bio?.trim()) publicPayload.bio = clampStr(input.bio, 600);
  if (user.photoURL) publicPayload.photoURL = clampStr(user.photoURL, 500);

  batch.set(publicRef, publicPayload);

  const privateRef = doc(db, 'users', user.uid, 'private', 'profile');
  batch.set(privateRef, {
    uid: user.uid,
    email: clampStr(user.email || '', 200),
    birthYear: input.birthYear,
    isMinor,
    parentalConsent: Boolean(input.parentalConsent),
    termsAccepted: Boolean(input.termsAccepted),
    updatedAt: serverTimestamp(),
  });

  const dtmWalletRef = doc(db, 'dtmWallets', user.uid);
  batch.set(dtmWalletRef, {
    userId: user.uid,
    balance: 0,
    totalEarned: 0,
    totalSpent: 0,
    updatedAt: serverTimestamp(),
  });

  const earningRef = doc(db, 'artistEarnings', user.uid);
  batch.set(earningRef, {
    userId: user.uid,
    availableFcfa: 0,
    pendingFcfa: 0,
    validatedFcfa: 0,
    paidFcfa: 0,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function seedDtiPlatformData(adminUid: string, adminName: string): Promise<{ created: number }> {
  let created = 0;

  try {
    // 1. Admin Settings (zero fake revenue!)
    const settingsRef = doc(db, 'adminSettings', 'global');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        artistFundPct: 35,
        communityFundPct: 15,
        operationsPct: 25,
        marketingPct: 15,
        reservePct: 10,
        collectedRevenueFcfa: 0,
        expensesFcfa: 0,
        artistFundPoolFcfa: 0,
        reservePoolFcfa: 0,
        remunerationActive: true,
        minPayoutFcfa: 1000,
        remunerationRateNote:
          'Distribution basée exclusivement sur les recettes commerciales réellement encaissées, après déduction des frais et réserves.',
        updatedAt: serverTimestamp(),
      });
      created++;
    }

    // 2. Official Promotional Packages
    const packages = [
      {
        id: 'pack_starter',
        code: 'STARTER',
        name: 'PACK STARTER',
        priceFcfa: 5000,
        durationDays: 7,
        placements: ['Découverte DTI', 'Section Nouveautés'],
        benefits: [
          'Mise en avant temporaire dans DTI Discovery',
          'Badge Sponsorisé transparent pendant 7 jours',
          'Statistiques d’impressions et clics internes DTI',
        ],
        conditions: 'Réservé aux œuvres autorisées dans DTI MUSIC. Aucune garantie de vues externes.',
        status: 'ACTIVE',
      },
      {
        id: 'pack_discovery',
        code: 'DISCOVERY',
        name: 'PACK DISCOVERY',
        priceFcfa: 15000,
        durationDays: 14,
        placements: ['Accueil DTI', 'Découverte DTI', 'Pages de Genres'],
        benefits: [
          'Recommandation éditoriale interne pendant 14 jours',
          'Présence dans les sélections par genre musical',
          'Rapport détaillé des écoutes qualifiées DTI',
        ],
        conditions: 'Campagne interne soumise à vérification éditoriale DTI.',
        status: 'ACTIVE',
      },
      {
        id: 'pack_boost',
        code: 'BOOST',
        name: 'PACK BOOST',
        priceFcfa: 35000,
        durationDays: 21,
        placements: ['Bannière Accueil', 'Découverte', 'Suggestions', 'Playlist Éditoriale'],
        benefits: [
          'Diffusion multi-emplacements dans DTI MUSIC',
          'Bannière promotionnelle dédiée pendant 21 jours',
          'Mise en avant dans une playlist éditoriale DTI',
        ],
        conditions: 'Contenu musical conforme aux droits d’auteur et charte DTI.',
        status: 'ACTIVE',
      },
      {
        id: 'pack_premium_release',
        code: 'PREMIUM_RELEASE',
        name: 'PACK PREMIUM RELEASE',
        priceFcfa: 75000,
        durationDays: 30,
        placements: ['Bannière Principale', 'DTI Media Article', 'Playlists Éditoriales', 'Suggestions'],
        benefits: [
          'Campagne de sortie complète sur 30 jours',
          'Article ou portrait dans DTI Media selon disponibilité',
          'Accompagnement stratégique DTI Production',
        ],
        conditions: 'Validation préalable par l’équipe éditoriale DTI MUSIC.',
        status: 'ACTIVE',
      },
    ];

    for (const pkg of packages) {
      const ref = doc(db, 'campaignPackages', pkg.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          code: pkg.code,
          name: pkg.name,
          priceFcfa: pkg.priceFcfa,
          durationDays: pkg.durationDays,
          placements: pkg.placements,
          benefits: pkg.benefits,
          conditions: pkg.conditions,
          status: pkg.status,
          updatedAt: serverTimestamp(),
        });
        created++;
      }
    }

    // 3. Initial Internal Audio Tracks (copyright-free DTI Studio audio stems served from /api/audio/synth)
    const demoTracks = [
      {
        id: 'dti_track_afro_horizon',
        title: 'Lagune Horizon (Studio Stem)',
        artistName: adminName || 'DTI Studio Collective',
        releaseType: 'Single',
        genre: 'Afro',
        coverUrl: GENERATED_COVERS[0],
        audioUrl: '/api/audio/synth/afro-horizon',
        description: 'Instrumental Afro-fusion produit au studio DTI pour les créateurs de la communauté.',
        durationSec: 14,
        tags: ['Afro', 'Abidjan', 'DTI Studio'],
      },
      {
        id: 'dti_track_abidjan_drill',
        title: 'Plateau Midnight 808',
        artistName: adminName || 'DTI Beatlab',
        releaseType: 'Freestyle',
        genre: 'Drill',
        coverUrl: GENERATED_COVERS[1],
        audioUrl: '/api/audio/synth/abidjan-drill',
        description: 'Production Drill urbaine dédiée aux freestyles et challenges internes DTI MUSIC.',
        durationSec: 14,
        tags: ['Drill', 'Rap', 'Freestyle'],
      },
      {
        id: 'dti_track_velvet_soul',
        title: 'Nuit d’Ébène (Vocal Session)',
        artistName: adminName || 'DTI Production',
        releaseType: 'EP',
        genre: 'R&B',
        coverUrl: GENERATED_COVERS[2],
        audioUrl: '/api/audio/synth/velvet-soul',
        description: 'Nappe R&B analogique enregistrée dans les studios partenaires Dominant Technologie Innovation.',
        durationSec: 14,
        tags: ['R&B', 'Soul', 'Studio'],
      },
      {
        id: 'dti_track_studio_freestyle',
        title: 'Rise Anthem (Instrumental)',
        artistName: adminName || 'DTI Collective',
        releaseType: 'Demo',
        genre: 'Rap',
        coverUrl: GENERATED_COVERS[3],
        audioUrl: '/api/audio/synth/studio-freestyle',
        description: 'Boucle rap boom-bap moderne ouverte aux auteurs et rappeurs du challenge hebdomadaire.',
        durationSec: 14,
        tags: ['Rap', 'BoomBap', 'Challenge'],
      },
    ];

    for (const tr of demoTracks) {
      const ref = doc(db, 'tracks', tr.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          artistId: adminUid,
          artistName: tr.artistName,
          title: tr.title,
          releaseType: tr.releaseType,
          genre: tr.genre,
          coverUrl: tr.coverUrl,
          audioUrl: tr.audioUrl,
          description: tr.description,
          durationSec: tr.durationSec,
          tags: tr.tags,
          rightsConfirmed: true,
          visibility: 'PUBLIC',
          status: 'PUBLISHED',
          totalPlays: 0,
          qualifiedPlays: 0,
          likesCount: 0,
          sharesCount: 0,
          fundEligible: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created++;
      }
    }

    // 4. Editorial Playlists
    const editorialPlaylists = [
      {
        id: 'dti_playlist_emergence',
        title: 'Sélection Émergence DTI',
        description: 'Les nouvelles sonorités Afro, Rap et R&B sélectionnées par l’équipe éditoriale DTI MUSIC.',
        kind: 'EDITORIAL',
        coverUrl: GENERATED_COVERS[0],
        trackIds: ['dti_track_afro_horizon', 'dti_track_abidjan_drill', 'dti_track_velvet_soul'],
      },
      {
        id: 'dti_playlist_freestyle',
        title: 'Laboratoire Freestyle & Beats',
        description: 'Instrumentaux et démos ouverts à la communauté des rappeurs et beatmakers.',
        kind: 'EDITORIAL',
        coverUrl: GENERATED_COVERS[1],
        trackIds: ['dti_track_abidjan_drill', 'dti_track_studio_freestyle'],
      },
    ];

    for (const pl of editorialPlaylists) {
      const ref = doc(db, 'playlists', pl.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: adminUid,
          ownerName: 'Équipe Éditoriale DTI',
          title: pl.title,
          description: pl.description,
          kind: pl.kind,
          coverUrl: pl.coverUrl,
          trackIds: pl.trackIds,
          followersCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created++;
      }
    }

    // 5. Challenges
    const challenges = [
      {
        id: 'dti_challenge_freestyle_1',
        title: 'Freestyle de la Semaine — Abidjan & Diaspora',
        category: 'Freestyle',
        description: 'Enregistrez un couplet de 16 mesures sur une production originale DTI et partagez votre morceau dans l’écosystème.',
        rules: 'Œuvre originale obligatoire. Aucune incitation aux likes ou vues externes. Validation éditoriale requise.',
        rewardDtm: 40,
        status: 'OPEN',
        endDate: '2026-12-20',
      },
      {
        id: 'dti_challenge_ecriture_2',
        title: 'Challenge Écriture & Storytelling',
        category: 'Écriture',
        description: 'Composez un morceau acoustique ou R&B racontant le parcours d’un créateur indépendant.',
        rules: 'Droits d’auteur confirmés lors de la publication interne sur DTI MUSIC.',
        rewardDtm: 50,
        status: 'OPEN',
        endDate: '2026-12-31',
      },
    ];

    for (const ch of challenges) {
      const ref = doc(db, 'challenges', ch.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...ch,
          participantsCount: 0,
          createdAt: serverTimestamp(),
        });
        created++;
      }
    }

    // 6. DTI Media Articles
    const articles = [
      {
        id: 'dti_article_launch',
        title: 'Dominant Technologie Innovation lance l’écosystème DTI MUSIC',
        category: 'Communiqué',
        authorName: 'Rédaction DTI Media',
        summary: 'Une infrastructure technologique dédiée aux artistes indépendants, beatmakers et professionnels de la musique.',
        body: 'DTI MUSIC réunit la découverte musicale, les échanges communautaires authentiques, les campagnes promotionnelles transparentes en FCFA et une économie artistique gouvernée par des recettes réelles. Chaque artiste conserve la maîtrise de ses droits et bénéficie d’outils concrets pour structurer sa carrière.',
        coverUrl: GENERATED_COVERS[3],
        published: true,
      },
      {
        id: 'dti_article_economy',
        title: 'Comprendre la différence entre points DTM et revenus artistes FCFA',
        category: 'Actualité',
        authorName: 'Équipe Économie DTI',
        summary: 'Transparence totale sur le fonctionnement du portefeuille communautaire et du Fonds Artistes.',
        body: 'Sur DTI MUSIC, les points communautaires DTM récompensent l’engagement créatif interne (challenges, retours constructifs, événements) et ne sont jamais convertibles en argent. Le Fonds Artistes en FCFA provient exclusivement des recettes commerciales réellement encaissées et fait l’objet d’une comptabilité séparée avec retraits vérifiés.',
        coverUrl: GENERATED_COVERS[0],
        published: true,
      },
    ];

    for (const art of articles) {
      const ref = doc(db, 'mediaArticles', art.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...art,
          createdAt: serverTimestamp(),
        });
        created++;
      }
    }

    // 7. DTI Events
    const events = [
      {
        id: 'dti_event_showcase_abidjan',
        title: 'DTI Live Showcase — Scène Indépendante',
        eventType: 'Showcase',
        description: 'Soirée de présentation des talents émergents sélectionnés par DTI Production avec session d’écoute et networking.',
        location: 'Abidjan, Plateau — Espace DTI',
        eventDate: '2026-12-18',
        organizer: 'DTI Events',
        coverUrl: STUDIO_ASSETS.eventShowcase,
        status: 'OPEN',
        participantsCount: 0,
      },
      {
        id: 'dti_event_audition_beatmakers',
        title: 'Session Studio & Audition Beatmakers',
        eventType: 'Session studio',
        description: 'Rencontre technique entre producteurs, ingénieurs du son et chanteurs pour préparer les prochaines sorties DTI.',
        location: 'En ligne & Studio DTI',
        eventDate: '2026-12-27',
        organizer: 'DTI Production',
        coverUrl: GENERATED_COVERS[3],
        status: 'UPCOMING',
        participantsCount: 0,
      },
    ];

    for (const ev of events) {
      const ref = doc(db, 'events', ev.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...ev,
          createdAt: serverTimestamp(),
        });
        created++;
      }
    }

    return { created };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedDtiPlatformData');
  }
}
