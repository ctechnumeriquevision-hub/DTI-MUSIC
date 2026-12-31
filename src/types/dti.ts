import { STUDIO_ASSETS } from '../lib/assets';

export type AccountType = 'FAN' | 'ARTIST' | 'PRODUCER' | 'BEATMAKER' | 'MUSIC_PROFESSIONAL';
export type UserRole = 'MEMBER' | 'ARTIST' | 'PRODUCER' | 'MANAGER' | 'MODERATOR' | 'ADMIN' | 'SUPER_ADMIN';
export type ReleaseType = 'Single' | 'Album' | 'EP' | 'Mixtape' | 'Freestyle' | 'Demo';
export type ExternalPlatform = 'YOUTUBE' | 'SOUNDCLOUD' | 'AUDIOMACK' | 'TIKTOK' | 'FACEBOOK' | 'INSTAGRAM';
export type PaymentOperator = 'WAVE_CI' | 'WAVE_SN' | 'ORANGE_MONEY' | 'MTN_MOMO' | 'MOOV_MONEY';
export type PayoutStatus = 'PENDING' | 'VERIFYING' | 'APPROVED' | 'REJECTED' | 'PAID';

export type PrimaryRegistrationRole = 'ARTIST' | 'MANAGER' | 'FAN' | 'PRODUCER';

export type ProfessionCode =
  | 'ARTISTE'
  | 'MANAGER'
  | 'PRODUCTEUR'
  | 'BEATMAKER'
  | 'REALISATEUR'
  | 'CAMERAMAN_VIDEASTE'
  | 'PHOTOGRAPHE'
  | 'STYLISTE_MODE'
  | 'GRAPHISTE_DESIGNER'
  | 'DANSEUR_CHOREGRAPHE'
  | 'ACTEUR_MODELE'
  | 'COMMUNITY_MANAGER'
  | 'ORGANISATEUR_EVENEMENTS'
  | 'TECHNICIEN_SON'
  | 'COMPOSITEUR'
  | 'PROMOTEUR'
  | 'SOUTIEN_FAN'
  | 'AUTRE_PROFESSIONNEL';

export type AvailabilityStatus = 'DISPONIBLE' | 'EN_PROJET' | 'SUR_INVITATION' | 'INDISPONIBLE';
export type ExperienceLevel = 'DEBUTANT' | 'INTERMEDIAIRE' | 'CONFIRME' | 'EXPERT';

export type BadgeCode =
  | 'TALENT_EMERGENT'
  | 'PROJET_REMARQUABLE'
  | 'MANAGER_DE_CONFIANCE'
  | 'COLLABORATEUR_EXEMPLAIRE'
  | 'ARTISTE_EN_PROGRESSION'
  | 'CREATIF_DTI'
  | 'DOMINANT_DE_L_ANNEE'
  | 'SELECTION_DTI';

export interface ProfessionDefinition {
  code: ProfessionCode;
  label: string;
  shortDesc: string;
  accountType: AccountType;
  userRole: UserRole;
}

export const ALL_PROFESSIONS: ProfessionDefinition[] = [
  { code: 'ARTISTE', label: 'Artiste / Interprète', shortDesc: 'Chanteur, rappeur, auteur-interprète', accountType: 'ARTIST', userRole: 'ARTIST' },
  { code: 'MANAGER', label: 'Manager', shortDesc: 'Gestion de carrière, stratégie et coordination', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MANAGER' },
  { code: 'PRODUCTEUR', label: 'Producteur', shortDesc: 'Direction artistique, financement et studio', accountType: 'PRODUCER', userRole: 'PRODUCER' },
  { code: 'BEATMAKER', label: 'Beatmaker', shortDesc: 'Création d’instrumentales et sound design', accountType: 'BEATMAKER', userRole: 'ARTIST' },
  { code: 'REALISATEUR', label: 'Réalisateur', shortDesc: 'Réalisation de clips, courts et direction visuelle', accountType: 'MUSIC_PROFESSIONAL', userRole: 'PRODUCER' },
  { code: 'CAMERAMAN_VIDEASTE', label: 'Caméraman / Vidéaste', shortDesc: 'Captation vidéo, montage et étalonnage', accountType: 'MUSIC_PROFESSIONAL', userRole: 'PRODUCER' },
  { code: 'PHOTOGRAPHE', label: 'Photographe', shortDesc: 'Shooting pochette, presse et couverture scène', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MEMBER' },
  { code: 'STYLISTE_MODE', label: 'Styliste / Mode', shortDesc: 'Image artistique, tenues de scène et clips', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MEMBER' },
  { code: 'GRAPHISTE_DESIGNER', label: 'Graphiste / Designer', shortDesc: 'Pochettes, identité visuelle et motion design', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MEMBER' },
  { code: 'DANSEUR_CHOREGRAPHE', label: 'Danseur / Chorégraphe', shortDesc: 'Chorégraphie clips, concerts et direction scène', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MEMBER' },
  { code: 'ACTEUR_MODELE', label: 'Acteur / Modèle', shortDesc: 'Figuration, rôles principaux dans clips & visuels', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MEMBER' },
  { code: 'COMMUNITY_MANAGER', label: 'Community Manager', shortDesc: 'Animation communauté, sorties et contenus sociaux', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MEMBER' },
  { code: 'ORGANISATEUR_EVENEMENTS', label: 'Organisateur d’événements', shortDesc: 'Concerts, showcases, festivals et scènes', accountType: 'MUSIC_PROFESSIONAL', userRole: 'PRODUCER' },
  { code: 'TECHNICIEN_SON', label: 'Technicien son', shortDesc: 'Prise de voix, mixage, mastering et sonorisation', accountType: 'MUSIC_PROFESSIONAL', userRole: 'PRODUCER' },
  { code: 'COMPOSITEUR', label: 'Compositeur', shortDesc: 'Mélodies, arrangements et écriture musicale', accountType: 'ARTIST', userRole: 'ARTIST' },
  { code: 'PROMOTEUR', label: 'Promoteur', shortDesc: 'Diffusion médias, presse, radio et booking', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MANAGER' },
  { code: 'SOUTIEN_FAN', label: 'Soutien / Fan (Les Dominants)', shortDesc: 'Découverte, soutien actif, challenges et communauté', accountType: 'FAN', userRole: 'MEMBER' },
  { code: 'AUTRE_PROFESSIONNEL', label: 'Autre professionnel créatif', shortDesc: 'Métier connexe de l’industrie musicale', accountType: 'MUSIC_PROFESSIONAL', userRole: 'MEMBER' },
];

export const PRIMARY_REGISTRATION_CARDS: Array<{
  id: PrimaryRegistrationRole;
  profession: ProfessionCode;
  title: string;
  subtitle: string;
  perks: string;
}> = [
  {
    id: 'ARTIST',
    profession: 'ARTISTE',
    title: 'ARTISTE',
    subtitle: 'Chanteur, rappeur, beatmaker, créateur de musique',
    perks: 'Publie tes œuvres, intègre des projets et construis ton parcours',
  },
  {
    id: 'MANAGER',
    profession: 'MANAGER',
    title: 'MANAGER',
    subtitle: 'Gestionnaire de talents, promoteur, organisateur',
    perks: 'Lance des projets, recrute des profils et pilote des carrières',
  },
  {
    id: 'FAN',
    profession: 'SOUTIEN_FAN',
    title: 'SOUTIEN / FAN',
    subtitle: 'Passionné qui veut soutenir, découvrir et donner de la force',
    perks: 'Découvre les talents, vote aux challenges et participe à la communauté',
  },
  {
    id: 'PRODUCER',
    profession: 'PRODUCTEUR',
    title: 'PRODUCTEUR / PRO',
    subtitle: 'Producteur, réalisateur, vidéaste, photographe, styliste...',
    perks: 'Collabore sur des productions complètes et valorise ton portfolio',
  },
];

export const BADGE_DEFINITIONS: Record<BadgeCode, { label: string; description: string }> = {
  TALENT_EMERGENT: { label: 'Talent Émergent', description: 'Révélation repérée dans la communauté Les Dominants' },
  PROJET_REMARQUABLE: { label: 'Projet Remarquable', description: 'Projet musical salué pour sa direction et exécution' },
  MANAGER_DE_CONFIANCE: { label: 'Manager de Confiance', description: 'Pilotage rigoureux et collaborations vérifiées' },
  COLLABORATEUR_EXEMPLAIRE: { label: 'Collaborateur Exemplaire', description: 'Engagement et fiabilité reconnus par les équipes' },
  ARTISTE_EN_PROGRESSION: { label: 'Artiste en Progression', description: 'Évolution constante des écoutes et projets' },
  CREATIF_DTI: { label: 'Créatif DTI', description: 'Contribution technique ou visuelle majeure sur DTI MUSIC' },
  DOMINANT_DE_L_ANNEE: { label: 'Dominant de l’Année', description: 'Distinction majeure décernée par Dominant Technologie Innovation' },
  SELECTION_DTI: { label: 'Sélection DTI', description: 'Profil officiellement recommandé par l’équipe éditoriale DTI' },
};

export const EXPERIENCE_LABELS: Record<ExperienceLevel, string> = {
  DEBUTANT: 'Débutant (en lancement)',
  INTERMEDIAIRE: 'Intermédiaire',
  CONFIRME: 'Confirmé',
  EXPERT: 'Expert / Direction',
};

export const AVAILABILITY_LABELS: Record<AvailabilityStatus, string> = {
  DISPONIBLE: 'Disponible pour collaborer',
  EN_PROJET: 'Actuellement en projet',
  SUR_INVITATION: 'Disponible sur invitation',
  INDISPONIBLE: 'Indisponible temporairement',
};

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
  STUDIO_ASSETS.coverAfro,
  STUDIO_ASSETS.coverDrill,
  STUDIO_ASSETS.coverRnb,
  STUDIO_ASSETS.mediaEditorial,
] as const;

export interface UserPublic {
  uid: string;
  displayName: string;
  username: string;
  stageName?: string;
  accountType: AccountType;
  role: UserRole;
  profession?: ProfessionCode;
  skills?: string[];
  creativeDomains?: string[];
  experienceLevel?: ExperienceLevel;
  availability?: AvailabilityStatus;
  portfolioLinks?: string[];
  badges?: BadgeCode[];
  projectsCompletedCount?: number;
  averageRating?: number;
  reviewsCount?: number;
  city?: string;
  country: string;
  countryCode?: string;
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
  phoneNumber?: string;
  countryCode?: string;
  countryName?: string;
  recoveryEmail?: string;
  birthYear?: number;
  isMinor: boolean;
  parentalConsent?: boolean;
  termsAccepted: boolean;
  updatedAt?: unknown;
}

export type ProjectType =
  | 'Clip musical'
  | 'Single'
  | 'EP'
  | 'Album'
  | 'Campagne promotionnelle'
  | 'Concert / Showcase'
  | 'Direction artistique'
  | 'Création de contenu'
  | 'Production complète';

export type ProjectStatus = 'OUVERT' | 'RECRUTEMENT' | 'EN_COURS' | 'EN_PAUSE' | 'TERMINE' | 'ANNULE';
export type RecruitmentMode = 'PUBLIC' | 'INVITATION' | 'SELECTION';
export type ProjectTaskStatus = 'A_FAIRE' | 'EN_COURS' | 'EN_ATTENTE' | 'A_VALIDER' | 'TERMINE';

export interface Project {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerProfession?: string;
  title: string;
  coverUrl?: string;
  description: string;
  vision: string;
  objectives: string;
  projectType: ProjectType;
  genre: string;
  country: string;
  city?: string;
  startDate: string;
  endDate?: string;
  indicativeBudgetFcfa?: number;
  slotsNeeded: number;
  soughtProfessions: string[];
  requiredSkills: string[];
  milestones: string[];
  status: ProjectStatus;
  recruitmentMode: RecruitmentMode;
  visibility: 'PUBLIC' | 'PRIVATE';
  collaborationTerms?: string;
  membersCount: number;
  tasksTotal: number;
  tasksCompleted: number;
  isRemarkable?: boolean;
  dtiNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectMember {
  userId: string;
  projectId: string;
  userName: string;
  profession: string;
  projectRole: 'MANAGER' | 'MEMBRE' | 'DIRECTEUR_ARTISTIQUE' | 'OBSERVATEUR';
  joinedAt?: unknown;
}

export interface ProjectApplication {
  id: string;
  projectId: string;
  projectTitle: string;
  projectOwnerId: string;
  applicantId: string;
  applicantName: string;
  applicantProfession: string;
  desiredRole: string;
  motivation: string;
  portfolioUrl?: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'ON_HOLD' | 'INFO_REQUESTED';
  managerNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectInvitation {
  id: string;
  senderId: string;
  senderName: string;
  senderProfession?: string;
  recipientId: string;
  recipientName: string;
  kind: 'DIRECT_COLLAB' | 'PROJECT_INVITE';
  projectId?: string;
  projectTitle?: string;
  proposedRole: string;
  message: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  assigneeId?: string;
  assigneeName?: string;
  deadline?: string;
  priority: 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';
  status: ProjectTaskStatus;
  lastComment?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectMessage {
  id: string;
  projectId: string;
  authorId: string;
  authorName: string;
  authorProfession?: string;
  content: string;
  pinned: boolean;
  attachmentUrl?: string;
  createdAt?: unknown;
}

export interface ProjectFile {
  id: string;
  projectId: string;
  uploaderId: string;
  uploaderName: string;
  title: string;
  fileType: 'AUDIO_DEMO' | 'IMAGE_CONCEPT' | 'VIDEO_REF' | 'DOCUMENT' | 'LIEN_AUTORISE';
  url: string;
  notes?: string;
  rightsConfirmed: boolean;
  createdAt?: unknown;
}

export interface ProjectSupportRequest {
  id: string;
  projectId: string;
  projectTitle: string;
  requesterId: string;
  requesterName: string;
  needType: 'ORIENTATION_STRATEGIQUE' | 'DIRECTION_ARTISTIQUE' | 'PRODUCTION_STUDIO' | 'FINANCEMENT_SPONSORING' | 'MISE_EN_RESEAU';
  message: string;
  status: 'SUBMITTED' | 'IN_REVIEW' | 'ADVISED' | 'CLOSED';
  adminRecommendation?: string;
  reviewedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectReview {
  id: string;
  projectId: string;
  projectTitle: string;
  reviewerId: string;
  reviewerName: string;
  targetUserId: string;
  targetUserName: string;
  communicationScore: number;
  commitmentScore: number;
  creativityScore: number;
  professionalismScore: number;
  overallScore: number;
  comment: string;
  responseText?: string;
  reported: boolean;
  createdAt?: unknown;
}

export interface Achievement {
  id: string;
  userId: string;
  userName: string;
  badgeCode: BadgeCode;
  title: string;
  reason: string;
  awardedBy: string;
  createdAt?: unknown;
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

export interface ViewPointWallet {
  userId: string;
  balance: number;
  totalEarned: number;
  totalSpent: number;
  updatedAt?: unknown;
}

export interface VideoViewCampaign {
  id: string;
  artistId: string;
  artistName: string;
  youtubeId: string;
  originalUrl: string;
  title: string;
  thumbnailUrl?: string;
  targetViews: number;
  completedViews: number;
  status: 'ACTIVE' | 'COMPLETED';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClipViewReward {
  id: string;
  youtubeId: string;
  userId: string;
  watchSeconds: number;
  reason: 'WATCH_55S' | 'WATCH_40S' | 'VIDEO_ENDED';
  campaignId?: string;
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

export type NotificationKind =
  | 'PAYOUT_PENDING'
  | 'PAYOUT_APPROVED'
  | 'PAYOUT_PAID'
  | 'PAYOUT_REJECTED'
  | 'REMUNERATION_UPDATE'
  | 'COMMUNITY'
  | 'PROJECT_APPLICATION'
  | 'PROJECT_INVITE'
  | 'PROJECT_MESSAGE'
  | 'PROJECT_TASK'
  | 'PROJECT_SUPPORT'
  | 'EVALUATION'
  | 'BADGE_AWARDED'
  | 'SYSTEM';

export interface DtiNotification {
  id: string;
  userId: string;
  kind: NotificationKind;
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
  brandName?: string;
  brandLogoUrl?: string;
  androidApkUrl?: string;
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
  targetType: 'POST' | 'TRACK' | 'EXTERNAL_MEDIA' | 'USER' | 'COMMENT' | 'REVIEW' | 'PROJECT';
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

export type HeroSlideTarget = 'discovery' | 'clips' | 'campaigns' | 'projects' | 'community';

export interface HeroSlide {
  id: string;
  title: string;
  subtitle: string;
  imageUrl?: string;
  ctaLabel?: string;
  ctaTarget?: HeroSlideTarget;
  order: number;
  active: boolean;
  updatedAt?: unknown;
}

