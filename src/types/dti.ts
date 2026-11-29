export type AccountType = 'FAN' | 'ARTIST' | 'PRODUCER' | 'BEATMAKER' | 'MUSIC_PROFESSIONAL';
export type UserRole = 'MEMBER' | 'ARTIST' | 'PRODUCER' | 'MODERATOR' | 'ADMIN' | 'SUPER_ADMIN';
export type ReleaseType = 'Single' | 'Album' | 'EP' | 'Mixtape' | 'Freestyle' | 'Demo';
export type ExternalPlatform = 'YOUTUBE' | 'SOUNDCLOUD' | 'AUDIOMACK' | 'TIKTOK' | 'FACEBOOK' | 'INSTAGRAM';
export type PaymentOperator = 'WAVE_CI' | 'WAVE_SN' | 'ORANGE_MONEY' | 'MTN_MOMO' | 'MOOV_MONEY';
export type PayoutStatus = 'PENDING' | 'VERIFYING' | 'APPROVED' | 'REJECTED' | 'PAID';

export const MUSIC_GENRES = [
  'Rap',
  'Drill',
  'Afro',
  'R&B',
  'Gospel',
  'Pop',
  'Dancehall',
  'Reggae',
  'Musiques locales',
] as const;

export const APPLICATION_CATEGORIES = [
  'Artiste',
  'Rappeur',
  'Chanteur',
  'Producteur',
  'Beatmaker',
  'Auteur',
  'Compositeur',
  'Réalisateur',
  'Manager',
] as const;

export const GENERATED_COVERS = [
  '/src/assets/images/dti_cover_afro_1795960016340.jpg',
  '/src/assets/images/dti_cover_drill_1795960016726.jpg',
  '/src/assets/images/dti_cover_rnb_1795960016908.jpg',
  '/src/assets/images/dti_media_editorial_1795960018132.jpg',
] as const;

export interface UserPublic {
  uid: string;
  displayName: string;
  username: string;
  stageName?: string;
  accountType: AccountType;
  role: UserRole;
  city?: string;
  country: string;
  genre?: string;
  bio?: string;
  photoURL?: string;
  bannerURL?: string;
  youtubeUrl?: string;
  tiktokUrl?: string;
  facebookUrl?: string;
  instagramUrl?: string;
  followersCount: number;
  followingCount: number;
  isAdultEligible: boolean;
  verified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivate {
  uid: string;
  email: string;
  birthYear?: number;
  isMinor: boolean;
  parentalConsent?: boolean;
  termsAccepted: boolean;
  updatedAt?: unknown;
}

export interface Track {
  id: string;
  artistId: string;
  artistName: string;
  title: string;
  releaseType: ReleaseType;
  genre: string;
  coverUrl?: string;
  audioUrl: string;
  externalUrl?: string;
  description?: string;
  durationSec: number;
  tags?: string[];
  rightsConfirmed: boolean;
  visibility: 'PUBLIC' | 'UNLISTED' | 'DRAFT';
  status: 'PUBLISHED' | 'SUSPENDED';
  totalPlays: number;
  qualifiedPlays: number;
  likesCount: number;
  sharesCount: number;
  fundEligible: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExternalMedia {
  id: string;
  artistId: string;
  artistName: string;
  platform: ExternalPlatform;
  originalUrl: string;
  externalId?: string;
  title: string;
  channelName?: string;
  thumbnailUrl?: string;
  description?: string;
  publishedAt?: string;
  publicViewCount?: number;
  contentType: 'Clip' | 'Audio' | 'Live' | 'Short';
  createdAt?: unknown;
}

export interface Playlist {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description?: string;
  kind: 'PERSONAL' | 'PUBLIC' | 'ARTIST' | 'EDITORIAL';
  coverUrl?: string;
  trackIds: string[];
  followersCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorRole?: string;
  content: string;
  imageUrl?: string;
  attachedTrackId?: string;
  attachedTrackTitle?: string;
  attachedExternalUrl?: string;
  category: 'Sortie' | 'Studio' | 'Collaboration' | 'Discussion' | 'Freestyle';
  likesCount: number;
  commentsCount: number;
  status: 'ACTIVE' | 'HIDDEN';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  content: string;
  parentCommentId?: string;
  createdAt?: unknown;
}

export interface CampaignPackage {
  id: string;
  code: string;
  name: string;
  priceFcfa: number;
  durationDays: number;
  placements: string[];
  benefits: string[];
  conditions?: string;
  status: 'ACTIVE' | 'PAUSED';
  updatedAt?: unknown;
}

export interface Campaign {
  id: string;
  artistId: string;
  artistName: string;
  trackId?: string;
  trackTitle: string;
  coverUrl?: string;
  description: string;
  packageCode: string;
  packageName: string;
  budgetFcfa: number;
  placements: string[];
  paymentStatus: 'PENDING' | 'PAID' | 'REFUNDED';
  status: 'PENDING_REVIEW' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'REJECTED';
  impressions: number;
  clicks: number;
  startDate?: string;
  endDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Challenge {
  id: string;
  title: string;
  category: string;
  description: string;
  rules: string;
  rewardDtm: number;
  status: 'OPEN' | 'VOTING' | 'CLOSED';
  endDate: string;
  participantsCount: number;
  createdAt?: unknown;
}

export interface ChallengeSubmission {
  id: string;
  challengeId: string;
  userId: string;
  userName: string;
  trackTitle: string;
  trackId?: string;
  note?: string;
  status: 'SUBMITTED' | 'APPROVED' | 'WINNER';
  createdAt?: unknown;
}

export interface DtmWallet {
  userId: string;
  balance: number;
  totalEarned: number;
  totalSpent: number;
  updatedAt?: unknown;
}

export interface DtmTransaction {
  id: string;
  userId: string;
  type: 'EARN' | 'SPEND' | 'ADMIN_ADJUST';
  amount: number;
  reason: string;
  createdAt?: unknown;
}

export interface PaymentProfile {
  userId: string;
  beneficiaryName: string;
  operator: PaymentOperator;
  paymentNumber: string;
  country: string;
  verificationStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED';
  updatedAt?: unknown;
}

export interface ArtistEarning {
  userId: string;
  availableFcfa: number;
  pendingFcfa: number;
  validatedFcfa: number;
  paidFcfa: number;
  updatedAt?: unknown;
}

export interface ArtistPayout {
  id: string;
  userId: string;
  artistName: string;
  amountFcfa: number;
  operator: PaymentOperator;
  beneficiaryName: string;
  maskedNumber: string;
  status: PayoutStatus;
  transactionRef?: string;
  adminNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DtiNotification {
  id: string;
  userId: string;
  kind: 'PAYOUT_PENDING' | 'PAYOUT_APPROVED' | 'PAYOUT_PAID' | 'PAYOUT_REJECTED' | 'REMUNERATION_UPDATE' | 'COMMUNITY' | 'SYSTEM';
  title: string;
  message: string;
  reference?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface ArtistApplication {
  id: string;
  userId: string;
  fullName: string;
  stageName?: string;
  category: (typeof APPLICATION_CATEGORIES)[number];
  city?: string;
  country: string;
  portfolioUrl?: string;
  pitch: string;
  status: 'SUBMITTED' | 'REVIEWING' | 'SHORTLISTED' | 'ACCEPTED' | 'ARCHIVED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaArticle {
  id: string;
  title: string;
  category: 'Actualité' | 'Interview' | 'Portrait' | 'Sortie' | 'Communiqué' | 'Reportage';
  authorName: string;
  summary: string;
  body: string;
  coverUrl?: string;
  published: boolean;
  createdAt?: unknown;
}

export interface DtiEvent {
  id: string;
  title: string;
  eventType: 'Showcase' | 'Concert' | 'Concours' | 'Freestyle' | 'Audition' | 'Session studio' | 'Rencontre';
  description: string;
  location: string;
  eventDate: string;
  organizer: string;
  coverUrl?: string;
  status: 'UPCOMING' | 'OPEN' | 'COMPLETED' | 'CANCELLED';
  participantsCount: number;
  createdAt?: unknown;
}

export interface AdminSettings {
  artistFundPct: number;
  communityFundPct: number;
  operationsPct: number;
  marketingPct: number;
  reservePct: number;
  collectedRevenueFcfa: number;
  expensesFcfa: number;
  artistFundPoolFcfa: number;
  reservePoolFcfa: number;
  remunerationActive: boolean;
  minPayoutFcfa: number;
  remunerationRateNote?: string;
  updatedAt?: unknown;
}

export interface RevenueLedgerEntry {
  id: string;
  kind: 'REVENUE' | 'EXPENSE' | 'FUND_DISTRIBUTION';
  source: string;
  amountFcfa: number;
  note?: string;
  recordedBy: string;
  createdAt?: unknown;
}

export interface ContentReport {
  id: string;
  reporterId: string;
  targetType: 'POST' | 'TRACK' | 'EXTERNAL_MEDIA' | 'USER' | 'COMMENT';
  targetId: string;
  reason: string;
  status: 'OPEN' | 'REVIEWED' | 'RESOLVED' | 'DISMISSED';
  createdAt?: unknown;
}

export interface SystemLog {
  id: string;
  actorId: string;
  action: string;
  details: string;
  createdAt?: unknown;
}
