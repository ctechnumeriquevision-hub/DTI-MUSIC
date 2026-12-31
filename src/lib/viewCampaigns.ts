import {
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { clampStr, db } from './firebase';
import { VideoViewCampaign } from '../types/dti';

export const REQUIRED_WATCH_SECONDS = 55;

export interface WatchCompletionResult {
  pointEarned: boolean;
  alreadyRewarded: boolean;
  isOwnClip: boolean;
  campaignViewCounted: boolean;
  campaignCompletedNow: boolean;
  newBalance?: number;
  campaignCompletedViews?: number;
  campaignTargetViews?: number;
}

/**
 * Checks whether the current user has already claimed a watch point for this YouTube video ID.
 * Enforces 1 point max per unique video per user (anti-fraud).
 */
export async function hasUserClaimedVideoReward(uid: string, youtubeId: string): Promise<boolean> {
  try {
    const rewardSnap = await getDoc(doc(db, 'clipViewRewards', `${youtubeId}_${uid}`));
    return rewardSnap.exists();
  } catch {
    return false;
  }
}

/**
 * Checks whether the current user already completed a view for a specific campaign.
 */
export async function hasUserViewedCampaign(uid: string, campaignId: string): Promise<boolean> {
  try {
    const viewSnap = await getDoc(doc(db, 'videoViewCampaigns', campaignId, 'views', uid));
    return viewSnap.exists();
  } catch {
    return false;
  }
}

/**
 * Atomically records a qualified YouTube view (>= 55s watched or video ended):
 * - Awards +1 view point to the viewer once per unique youtubeId (if not their own clip)
 * - If watching an ACTIVE campaign from another artist, increments completedViews by +1
 *   and automatically marks status = 'COMPLETED' once completedViews >= targetViews.
 */
export async function recordQualifiedYoutubeView(params: {
  uid: string;
  youtubeId: string;
  artistId: string;
  watchSeconds: number;
  reason: 'WATCH_55S' | 'VIDEO_ENDED';
  campaignId?: string;
}): Promise<WatchCompletionResult> {
  const { uid, youtubeId, artistId, watchSeconds, reason, campaignId } = params;
  const clampedSeconds = Math.max(1, Math.min(7200, Math.round(watchSeconds)));

  if (artistId === uid) {
    return {
      pointEarned: false,
      alreadyRewarded: false,
      isOwnClip: true,
      campaignViewCounted: false,
      campaignCompletedNow: false,
    };
  }

  const walletRef = doc(db, 'viewPointWallets', uid);
  const rewardRef = doc(db, 'clipViewRewards', `${youtubeId}_${uid}`);
  const campaignRef = campaignId ? doc(db, 'videoViewCampaigns', campaignId) : null;
  const campaignViewRef = campaignId ? doc(db, 'videoViewCampaigns', campaignId, 'views', uid) : null;

  return runTransaction(db, async (tx) => {
    const [walletSnap, rewardSnap, campaignSnap, campaignViewSnap] = await Promise.all([
      tx.get(walletRef),
      tx.get(rewardRef),
      campaignRef ? tx.get(campaignRef) : Promise.resolve(null),
      campaignViewRef ? tx.get(campaignViewRef) : Promise.resolve(null),
    ]);

    let campaignViewCounted = false;
    let campaignCompletedNow = false;
    let campaignCompletedViews: number | undefined;
    let campaignTargetViews: number | undefined;

    if (campaignRef && campaignViewRef && campaignSnap && campaignSnap.exists() && campaignViewSnap) {
      const cData = campaignSnap.data() as Omit<VideoViewCampaign, 'id'>;
      campaignCompletedViews = cData.completedViews;
      campaignTargetViews = cData.targetViews;

      if (cData.status === 'ACTIVE' && cData.completedViews >= cData.targetViews) {
        campaignCompletedNow = true;
      } else if (
        cData.status === 'ACTIVE' &&
        cData.completedViews < cData.targetViews &&
        cData.artistId !== uid &&
        !campaignViewSnap.exists()
      ) {
        const nextCompleted = cData.completedViews + 1;
        const nextStatus: 'ACTIVE' | 'COMPLETED' = nextCompleted >= cData.targetViews ? 'COMPLETED' : 'ACTIVE';
        tx.set(campaignViewRef, {
          campaignId: campaignRef.id,
          viewerId: uid,
          watchSeconds: clampedSeconds,
          reason,
          createdAt: serverTimestamp(),
        });
        tx.update(campaignRef, {
          completedViews: nextCompleted,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        campaignViewCounted = true;
        campaignCompletedViews = nextCompleted;
        campaignCompletedNow = nextStatus === 'COMPLETED';
      } else if (cData.status === 'COMPLETED' || cData.completedViews >= cData.targetViews) {
        campaignCompletedNow = true;
      }
    }

    let pointEarned = false;
    const alreadyRewarded = rewardSnap.exists();
    let newBalance: number = walletSnap.exists()
      ? Number(walletSnap.data().balance) || 0
      : 0;

    if (!alreadyRewarded) {
      const rewardPayload: Record<string, unknown> = {
        youtubeId,
        userId: uid,
        watchSeconds: clampedSeconds,
        reason,
        createdAt: serverTimestamp(),
      };
      if (campaignId) {
        rewardPayload.campaignId = clampStr(campaignId, 128);
      }
      tx.set(rewardRef, rewardPayload);

      if (!walletSnap.exists()) {
        tx.set(walletRef, {
          userId: uid,
          balance: 1,
          totalEarned: 1,
          totalSpent: 0,
          updatedAt: serverTimestamp(),
        });
        newBalance = 1;
      } else {
        const wData = walletSnap.data();
        const nextBalance = (Number(wData.balance) || 0) + 1;
        const nextTotalEarned = (Number(wData.totalEarned) || 0) + 1;
        tx.update(walletRef, {
          balance: nextBalance,
          totalEarned: nextTotalEarned,
          updatedAt: serverTimestamp(),
        });
        newBalance = nextBalance;
      }
      pointEarned = true;
    }

    return {
      pointEarned,
      alreadyRewarded,
      isOwnClip: false,
      campaignViewCounted,
      campaignCompletedNow,
      newBalance,
      campaignCompletedViews,
      campaignTargetViews,
    };
  });
}

/**
 * Atomically deducts `targetViews` from the creator's viewPointWallets balance
 * and creates a new ACTIVE videoViewCampaign.
 */
export async function launchVideoViewCampaign(params: {
  uid: string;
  artistName: string;
  youtubeId: string;
  originalUrl: string;
  title: string;
  thumbnailUrl?: string;
  targetViews: number;
}): Promise<{ campaign: VideoViewCampaign; newBalance: number }> {
  const { uid, artistName, youtubeId, originalUrl, title, thumbnailUrl, targetViews } = params;
  const viewsInt = Math.floor(targetViews);
  if (!Number.isFinite(viewsInt) || viewsInt < 1) {
    throw new Error('Veuillez choisir au moins 1 vue demandée.');
  }

  const walletRef = doc(db, 'viewPointWallets', uid);
  const campaignRef = doc(collection(db, 'videoViewCampaigns'));

  const result = await runTransaction(db, async (tx) => {
    const walletSnap = await tx.get(walletRef);
    if (!walletSnap.exists()) {
      throw new Error('Vous avez 0 point de visionnage. Regardez un clip pendant au moins 55 secondes pour gagner votre premier point.');
    }
    const wData = walletSnap.data();
    const currentBalance = Number(wData.balance) || 0;
    const currentSpent = Number(wData.totalSpent) || 0;

    if (currentBalance < viewsInt) {
      throw new Error(
        `Solde insuffisant : vous avez ${currentBalance} point${currentBalance > 1 ? 's' : ''} de visionnage disponible${currentBalance > 1 ? 's' : ''}.`
      );
    }

    const nextBalance = currentBalance - viewsInt;
    const nextSpent = currentSpent + viewsInt;

    const cleanTitle = clampStr(title, 200) || 'Clip YouTube';
    const cleanArtist = clampStr(artistName, 100) || 'Artiste DTI';
    const cleanUrl = clampStr(originalUrl, 500);

    const payload: Record<string, unknown> = {
      artistId: uid,
      artistName: cleanArtist,
      youtubeId,
      originalUrl: cleanUrl,
      title: cleanTitle,
      targetViews: viewsInt,
      completedViews: 0,
      status: 'ACTIVE',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (thumbnailUrl) {
      payload.thumbnailUrl = clampStr(thumbnailUrl, 500);
    }

    tx.update(walletRef, {
      balance: nextBalance,
      totalSpent: nextSpent,
      updatedAt: serverTimestamp(),
    });
    tx.set(campaignRef, payload);

    return {
      newBalance: nextBalance,
      campaign: {
        id: campaignRef.id,
        artistId: uid,
        artistName: cleanArtist,
        youtubeId,
        originalUrl: cleanUrl,
        title: cleanTitle,
        thumbnailUrl: thumbnailUrl ? clampStr(thumbnailUrl, 500) : undefined,
        targetViews: viewsInt,
        completedViews: 0,
        status: 'ACTIVE' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    };
  });

  return result;
}
