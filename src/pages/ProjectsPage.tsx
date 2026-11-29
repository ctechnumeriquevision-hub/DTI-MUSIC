import React, { useEffect, useMemo, useState } from 'react';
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
} from 'firebase/firestore';
import {
  Briefcase,
  Check,
  CheckCircle2,
  FolderKanban,
  Handshake,
  MapPin,
  Plus,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ProjectWorkspaceModal } from '../components/ProjectWorkspaceModal';
import { useAuth } from '../contexts/AuthContext';
import { resolveAssetUrl } from '../lib/assets';
import { COUNTRY_DIAL_OPTIONS } from '../lib/countries';
import { clampStr, db, formatDateFr, formatFcfa } from '../lib/firebase';
import {
  ALL_PROFESSIONS,
  GENERATED_COVERS,
  MUSIC_GENRES,
  Project,
  ProjectApplication,
  ProjectInvitation,
  ProjectType,
  RecruitmentMode,
} from '../types/dti';

interface ProjectsPageProps {
  projects: Project[];
  onSelectArtist: (uid: string) => void;
  onRefresh: () => void;
}

const PROJECT_TYPES: ProjectType[] = [
  'Single',
  'EP',
  'Album',
  'Clip musical',
  'Campagne promotionnelle',
  'Concert / Showcase',
  'Direction artistique',
  'Création de contenu',
  'Production complète',
];

export function ProjectsPage({ projects, onSelectArtist, onRefresh }: ProjectsPageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();

  const [tab, setTab] = useState<'discover' | 'mine' | 'invitations'>('discover');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterProfession, setFilterProfession] = useState('TOUS');
  const [filterGenre, setFilterGenre] = useState('TOUS');
  const [filterType, setFilterType] = useState('TOUS');
  const [filterStatus, setFilterStatus] = useState('TOUS');

  // Modals / Drawers
  const [createOpen, setCreateOpen] = useState(false);
  const [detailProject, setDetailProject] = useState<Project | null>(null);
  const [applyProject, setApplyProject] = useState<Project | null>(null);
  const [workspaceProject, setWorkspaceProject] = useState<Project | null>(null);

  // User-specific collections
  const [myApplications, setMyApplications] = useState<ProjectApplication[]>([]);
  const [receivedApplications, setReceivedApplications] = useState<ProjectApplication[]>([]);
  const [invitations, setInvitations] = useState<ProjectInvitation[]>([]);
  const [joinedProjectIds, setJoinedProjectIds] = useState<Set<string>>(new Set());

  // Create Project Form
  const [title, setTitle] = useState('');
  const [projectType, setProjectType] = useState<ProjectType>('EP');
  const [genre, setGenre] = useState<string>(MUSIC_GENRES[2]);
  const [country, setCountry] = useState(profile?.country || 'Côte d’Ivoire');
  const [city, setCity] = useState(profile?.city || 'Abidjan');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [slotsNeeded, setSlotsNeeded] = useState(4);
  const [budgetFcfa, setBudgetFcfa] = useState('');
  const [soughtProfessions, setSoughtProfessions] = useState<string[]>(['ARTISTE', 'BEATMAKER']);
  const [skillsInput, setSkillsInput] = useState('Composition, Mixage voix, Scénario clip');
  const [milestonesInput, setMilestonesInput] = useState('Pré-production, Enregistrement, Finalisation, Sortie');
  const [description, setDescription] = useState('');
  const [vision, setVision] = useState('');
  const [objectives, setObjectives] = useState('');
  const [collaborationTerms, setCollaborationTerms] = useState('');
  const [recruitmentMode, setRecruitmentMode] = useState<RecruitmentMode>('PUBLIC');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  const [coverUrl, setCoverUrl] = useState<string>(GENERATED_COVERS[0]);

  // Apply form
  const [desiredRole, setDesiredRole] = useState('');
  const [motivation, setMotivation] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const loadUserProjectData = async () => {
    if (!firebaseUser) {
      setMyApplications([]);
      setReceivedApplications([]);
      setInvitations([]);
      setJoinedProjectIds(new Set());
      return;
    }
    try {
      const [myAppsSnap, recAppsSnap, recInvSnap, sentInvSnap] = await Promise.all([
        getDocs(query(collection(db, 'projectApplications'), where('applicantId', '==', firebaseUser.uid))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'projectApplications'), where('projectOwnerId', '==', firebaseUser.uid))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'projectInvitations'), where('recipientId', '==', firebaseUser.uid))).catch(
          () => null
        ),
        getDocs(query(collection(db, 'projectInvitations'), where('senderId', '==', firebaseUser.uid))).catch(
          () => null
        ),
      ]);

      if (myAppsSnap) {
        setMyApplications(
          myAppsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectApplication, 'id'>) }))
        );
      }
      if (recAppsSnap) {
        setReceivedApplications(
          recAppsSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectApplication, 'id'>) }))
        );
      }
      const invMap = new Map<string, ProjectInvitation>();
      recInvSnap?.docs.forEach((d) => invMap.set(d.id, { id: d.id, ...(d.data() as Omit<ProjectInvitation, 'id'>) }));
      sentInvSnap?.docs.forEach((d) => invMap.set(d.id, { id: d.id, ...(d.data() as Omit<ProjectInvitation, 'id'>) }));
      setInvitations(Array.from(invMap.values()));

      // Determine confirmed membership on listed projects
      const memberChecks = await Promise.all(
        projects.map(async (p) => {
          if (p.ownerId === firebaseUser.uid) return p.id;
          const snap = await getDoc(doc(db, 'projects', p.id, 'members', firebaseUser.uid)).catch(() => null);
          return snap?.exists() ? p.id : null;
        })
      );
      setJoinedProjectIds(new Set(memberChecks.filter((id): id is string => Boolean(id))));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadUserProjectData();
  }, [firebaseUser, projects]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (filterProfession !== 'TOUS' && !p.soughtProfessions.includes(filterProfession)) return false;
      if (filterGenre !== 'TOUS' && p.genre !== filterGenre) return false;
      if (filterType !== 'TOUS' && p.projectType !== filterType) return false;
      if (filterStatus !== 'TOUS' && p.status !== filterStatus) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.ownerName.toLowerCase().includes(q) ||
          p.country.toLowerCase().includes(q) ||
          p.requiredSkills.some((s) => s.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [projects, filterProfession, filterGenre, filterType, filterStatus, searchQuery]);

  const myProjects = useMemo(
    () => projects.filter((p) => firebaseUser && (p.ownerId === firebaseUser.uid || joinedProjectIds.has(p.id))),
    [projects, firebaseUser, joinedProjectIds]
  );

  const incomingInvitations = useMemo(
    () => invitations.filter((i) => firebaseUser && i.recipientId === firebaseUser.uid),
    [invitations, firebaseUser]
  );

  const toggleSoughtProf = (code: string) => {
    setSoughtProfessions((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : prev.length < 12 ? [...prev, code] : prev
    );
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (title.trim().length < 3 || description.trim().length < 10) {
      setError('Renseignez un titre (3+ car.) et une description détaillée (10+ car.).');
      return;
    }

    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const skillsArr = skillsInput
        .split(',')
        .map((s) => clampStr(s, 40))
        .filter(Boolean)
        .slice(0, 12);
      const milestonesArr = milestonesInput
        .split(',')
        .map((m) => clampStr(m, 80))
        .filter(Boolean)
        .slice(0, 10);

      const payload: Record<string, unknown> = {
        ownerId: firebaseUser.uid,
        ownerName: clampStr(profile.stageName || profile.displayName, 100),
        ownerProfession: profile.profession || profile.accountType,
        title: clampStr(title, 140),
        coverUrl: clampStr(coverUrl, 500),
        description: clampStr(description, 2000),
        vision: clampStr(vision || description, 1000),
        objectives: clampStr(objectives || 'Construire une production collective de qualité.', 1000),
        projectType,
        genre,
        country: clampStr(country, 80) || 'Côte d’Ivoire',
        startDate: clampStr(startDate, 40),
        slotsNeeded: Math.max(1, Math.min(50, Number(slotsNeeded) || 3)),
        soughtProfessions: soughtProfessions.length > 0 ? soughtProfessions : ['ARTISTE'],
        requiredSkills: skillsArr,
        milestones: milestonesArr,
        status: 'RECRUTEMENT',
        recruitmentMode,
        visibility,
        membersCount: 1,
        tasksTotal: 0,
        tasksCompleted: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (city.trim()) payload.city = clampStr(city, 80);
      if (endDate) payload.endDate = clampStr(endDate, 40);
      if (budgetFcfa && Number(budgetFcfa) > 0) payload.indicativeBudgetFcfa = Number(budgetFcfa);
      if (collaborationTerms.trim()) payload.collaborationTerms = clampStr(collaborationTerms, 800);

      const projRef = await addDoc(collection(db, 'projects'), payload);
      await setDoc(doc(db, 'projects', projRef.id, 'members', firebaseUser.uid), {
        userId: firebaseUser.uid,
        projectId: projRef.id,
        userName: clampStr(profile.stageName || profile.displayName, 100),
        profession: profile.profession || 'MANAGER',
        projectRole: 'MANAGER',
        joinedAt: serverTimestamp(),
      });

      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setVision('');
      setObjectives('');
      setFeedback('Projet publié ! Tu peux maintenant recruter des talents et ouvrir ton espace de travail.');
      onRefresh();
      await loadUserProjectData();
    } catch {
      setError('Impossible de créer ce projet.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyToProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyProject || !isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (motivation.trim().length < 5) {
      setError('Expliquez votre motivation et ce que vous apportez au projet.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const appId = `${applyProject.id}_${firebaseUser.uid}`;
      const myProfLabel =
        ALL_PROFESSIONS.find((p) => p.code === profile.profession)?.label || profile.accountType;
      const payload: Record<string, unknown> = {
        projectId: applyProject.id,
        projectTitle: clampStr(applyProject.title, 140),
        projectOwnerId: applyProject.ownerId,
        applicantId: firebaseUser.uid,
        applicantName: clampStr(profile.stageName || profile.displayName, 100),
        applicantProfession: clampStr(profile.profession || profile.accountType, 60),
        desiredRole: clampStr(desiredRole || myProfLabel, 80),
        motivation: clampStr(motivation, 1200),
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (portfolioUrl.trim().startsWith('https://')) {
        payload.portfolioUrl = clampStr(portfolioUrl, 500);
      }

      await setDoc(doc(db, 'projectApplications', appId), payload);

      await addDoc(collection(db, 'notifications'), {
        userId: applyProject.ownerId,
        kind: 'PROJECT_APPLICATION',
        title: `Nouvelle candidature sur « ${applyProject.title} »`,
        message: `${profile.stageName || profile.displayName} (${myProfLabel}) souhaite rejoindre le projet en tant que ${desiredRole || myProfLabel}.`,
        reference: applyProject.id,
        read: false,
        createdAt: serverTimestamp(),
      });

      setApplyProject(null);
      setMotivation('');
      setPortfolioUrl('');
      setFeedback('Candidature transmise au porteur du projet !');
      await loadUserProjectData();
    } catch {
      setError('Candidature impossible (vous avez peut-être déjà candidaté à ce projet).');
    } finally {
      setBusy(false);
    }
  };

  const handleApplicationDecision = async (
    app: ProjectApplication,
    decision: 'ACCEPTED' | 'REJECTED' | 'ON_HOLD' | 'INFO_REQUESTED'
  ) => {
    if (!firebaseUser) return;
    setBusy(true);
    setError('');
    try {
      await updateDoc(doc(db, 'projectApplications', app.id), {
        status: decision,
        updatedAt: serverTimestamp(),
      });

      if (decision === 'ACCEPTED') {
        await setDoc(doc(db, 'projects', app.projectId, 'members', app.applicantId), {
          userId: app.applicantId,
          projectId: app.projectId,
          userName: clampStr(app.applicantName, 100),
          profession: clampStr(app.applicantProfession, 60),
          projectRole: 'MEMBRE',
          joinedAt: serverTimestamp(),
        });
        const targetProj = projects.find((p) => p.id === app.projectId);
        if (targetProj) {
          await updateDoc(doc(db, 'projects', app.projectId), {
            membersCount: targetProj.membersCount + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const notifMsg =
        decision === 'ACCEPTED'
          ? `Félicitations ! Ta candidature pour « ${app.projectTitle} » a été acceptée. Ouvre l’espace de travail privé du projet.`
          : decision === 'REJECTED'
            ? `Ta candidature sur « ${app.projectTitle} » n’a pas été retenue pour cette session.`
            : decision === 'ON_HOLD'
              ? `Ta candidature sur « ${app.projectTitle} » est mise en attente par le porteur de projet.`
              : `Le porteur du projet « ${app.projectTitle} » souhaite plus d’informations sur ton profil.`;

      await addDoc(collection(db, 'notifications'), {
        userId: app.applicantId,
        kind: 'PROJECT_APPLICATION',
        title: `Mise à jour candidature — ${app.projectTitle}`,
        message: notifMsg,
        reference: app.projectId,
        read: false,
        createdAt: serverTimestamp(),
      });

      setFeedback(`Candidature de ${app.applicantName} mise à jour (${decision}).`);
      onRefresh();
      await loadUserProjectData();
    } catch {
      setError('Erreur lors du traitement de la candidature.');
    } finally {
      setBusy(false);
    }
  };

  const handleRespondInvitation = async (inv: ProjectInvitation, accept: boolean) => {
    if (!firebaseUser || !profile) return;
    setBusy(true);
    setError('');
    try {
      await updateDoc(doc(db, 'projectInvitations', inv.id), {
        status: accept ? 'ACCEPTED' : 'DECLINED',
        updatedAt: serverTimestamp(),
      });

      if (accept && inv.kind === 'PROJECT_INVITE' && inv.projectId) {
        await setDoc(doc(db, 'projects', inv.projectId, 'members', firebaseUser.uid), {
          userId: firebaseUser.uid,
          projectId: inv.projectId,
          userName: clampStr(profile.stageName || profile.displayName, 100),
          profession: profile.profession || profile.accountType,
          projectRole: 'MEMBRE',
          joinedAt: serverTimestamp(),
        });
        const targetProj = projects.find((p) => p.id === inv.projectId);
        if (targetProj) {
          await updateDoc(doc(db, 'projects', inv.projectId), {
            membersCount: targetProj.membersCount + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }

      await addDoc(collection(db, 'notifications'), {
        userId: inv.senderId,
        kind: 'PROJECT_INVITE',
        title: accept
          ? `${profile.stageName || profile.displayName} a accepté ton invitation`
          : `${profile.stageName || profile.displayName} a décliné l’invitation`,
        message: inv.projectTitle
          ? `Réponse concernant le projet « ${inv.projectTitle} » (${inv.proposedRole}).`
          : `Réponse concernant ta proposition de collaboration (${inv.proposedRole}).`,
        reference: inv.projectId || inv.id,
        read: false,
        createdAt: serverTimestamp(),
      });

      setFeedback(accept ? 'Invitation acceptée avec succès !' : 'Invitation refusée.');
      onRefresh();
      await loadUserProjectData();
    } catch {
      setError('Impossible de répondre à cette invitation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 pb-4 min-w-0">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--accent-text)] uppercase tracking-wider">
            Les Dominants · Moteur de Projets
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] mt-0.5">
            Projets & Collaborations
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Lance des projets musicaux ou créatifs, recrute des compétences complémentaires et collabore dans un espace structuré.
          </p>
        </div>

        <button
          type="button"
          onClick={() => (isVerifiedMember ? setCreateOpen(true) : setAuthModalOpen(true))}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Lancer un projet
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

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-subtle)] overflow-x-auto max-w-full">
        <button
          type="button"
          onClick={() => setTab('discover')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            tab === 'discover' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          TROUVER UN PROJET ({filteredProjects.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('mine')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            tab === 'mine' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          MES PROJETS & RECRUTEMENT ({myProjects.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('invitations')}
          className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            tab === 'invitations' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          INVITATIONS ({incomingInvitations.filter((i) => i.status === 'PENDING').length})
        </button>
      </div>

      {/* TAB 1: DISCOVER PROJECTS */}
      {tab === 'discover' && (
        <div className="space-y-5">
          {/* Search & Multi-filters */}
          <div className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative sm:col-span-2 lg:col-span-1">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Mot-clé, ville, compétence..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <select
              value={filterProfession}
              onChange={(e) => setFilterProfession(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="TOUS">Tous les métiers recherchés</option>
              {ALL_PROFESSIONS.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="TOUS">Tous types de projet</option>
              {PROJECT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>

            <select
              value={filterGenre}
              onChange={(e) => setFilterGenre(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="TOUS">Tous genres musicaux</option>
              {MUSIC_GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="TOUS">Tous statuts</option>
              <option value="RECRUTEMENT">En recrutement</option>
              <option value="OUVERT">Ouvert</option>
              <option value="EN_COURS">En cours</option>
              <option value="TERMINE">Terminé</option>
            </select>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-3">
              <Briefcase className="w-8 h-8 text-[var(--accent-text)] mx-auto" />
              <h3 className="text-base font-bold text-[var(--text-primary)]">Aucun projet correspondant</h3>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Sois le premier à créer un projet musical ou créatif dans cette catégorie pour réunir ton équipe Les Dominants.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProjects.map((p) => {
                const isMember = joinedProjectIds.has(p.id);
                const alreadyApplied = myApplications.some((a) => a.projectId === p.id);

                return (
                  <article
                    key={p.id}
                    className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-36 relative bg-[var(--bg-elevated)]">
                        <img
                          src={resolveAssetUrl(p.coverUrl, GENERATED_COVERS[0])}
                          alt={p.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] text-white">
                          <span className="font-semibold">{p.projectType} · {p.genre}</span>
                          <span className="font-mono px-2 py-0.5 rounded bg-black/60">{p.status}</span>
                        </div>
                      </div>

                      <div className="p-4 space-y-2.5">
                        {p.isRemarkable && (
                          <p className="text-[11px] font-semibold text-[var(--accent-text)] flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" /> Projet Remarquable DTI
                          </p>
                        )}
                        <h2 className="text-base font-bold text-[var(--text-primary)] line-clamp-1">{p.title}</h2>
                        <button
                          type="button"
                          onClick={() => onSelectArtist(p.ownerId)}
                          className="text-xs text-[var(--accent-text)] hover:underline block text-left"
                        >
                          Porté par {p.ownerName}
                        </button>
                        <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">{p.description}</p>

                        <div className="text-[11px] text-[var(--text-muted)] space-y-1 pt-1">
                          <p className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                            <span>{p.city ? `${p.city}, ` : ''}{p.country}</span>
                          </p>
                          <p className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                            <span>
                              Équipe {p.membersCount}/{p.slotsNeeded} · Recherche :{' '}
                              {p.soughtProfessions
                                .slice(0, 2)
                                .map((code) => ALL_PROFESSIONS.find((pr) => pr.code === code)?.label.split('/')[0] || code)
                                .join(', ')}
                            </span>
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 pt-0 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDetailProject(p)}
                        className="flex-1 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]"
                      >
                        Détails
                      </button>
                      {isMember ? (
                        <button
                          type="button"
                          onClick={() => setWorkspaceProject(p)}
                          className="flex-1 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                        >
                          Espace de travail
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={alreadyApplied || p.status === 'TERMINE' || p.status === 'ANNULE'}
                          onClick={() => {
                            if (!isVerifiedMember) {
                              setAuthModalOpen(true);
                              return;
                            }
                            setDesiredRole(
                              ALL_PROFESSIONS.find((pr) => pr.code === profile?.profession)?.label || ''
                            );
                            setApplyProject(p);
                          }}
                          className="flex-1 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-xs font-semibold text-white"
                        >
                          {alreadyApplied ? 'Candidature envoyée' : 'Candidater'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MY PROJECTS & RECRUITMENT CONSOLE */}
      {tab === 'mine' && (
        <div className="space-y-8">
          {!firebaseUser ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center space-y-3">
              <p className="text-sm text-[var(--text-muted)]">Connectez-vous pour gérer vos projets et candidatures.</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-xs font-semibold text-white"
              >
                Se connecter
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                <h2 className="text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <FolderKanban className="w-5 h-5 text-[var(--accent-text)]" />
                  Mes espaces de travail ({myProjects.length})
                </h2>
                {myProjects.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Tu ne participes encore à aucun projet. Lance un projet ou candidate à un projet ouvert !
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {myProjects.map((p) => (
                      <div
                        key={p.id}
                        className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] text-[var(--accent-text)] font-mono">
                            <span>{p.ownerId === firebaseUser.uid ? 'PORTEUR DE PROJET' : 'MEMBRE VALIDÉ'}</span>
                            <span>{p.status}</span>
                          </div>
                          <h3 className="text-base font-bold text-[var(--text-primary)]">{p.title}</h3>
                          <p className="text-xs text-[var(--text-muted)]">
                            {p.membersCount} membre(s) · {p.tasksCompleted}/{p.tasksTotal} tâches terminées
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setWorkspaceProject(p)}
                          className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                        >
                          Ouvrir l’espace de travail privé
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Received Applications (Manager Console) */}
              <div className="space-y-3">
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  Candidatures reçues sur mes projets ({receivedApplications.length})
                </h2>
                {receivedApplications.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Aucune candidature reçue pour le moment.</p>
                ) : (
                  <div className="space-y-3">
                    {receivedApplications.map((app) => (
                      <div
                        key={app.id}
                        className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <p className="text-xs text-[var(--accent-text)] font-medium">
                            {app.projectTitle} · Rôle souhaité : {app.desiredRole} ·{' '}
                            <span className="font-mono">{app.status}</span>
                          </p>
                          <button
                            type="button"
                            onClick={() => onSelectArtist(app.applicantId)}
                            className="text-sm font-bold text-[var(--text-primary)] hover:text-[var(--accent-text)] text-left"
                          >
                            {app.applicantName} ({app.applicantProfession})
                          </button>
                          <p className="text-xs text-[var(--text-muted)] leading-relaxed">{app.motivation}</p>
                          {app.portfolioUrl && (
                            <a
                              href={app.portfolioUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block text-xs text-[var(--accent-text)] hover:underline"
                            >
                              Portfolio : {app.portfolioUrl}
                            </a>
                          )}
                        </div>

                        {app.status !== 'ACCEPTED' && app.status !== 'REJECTED' && (
                          <div className="flex flex-wrap gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApplicationDecision(app, 'ACCEPTED')}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                            >
                              Accepter
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApplicationDecision(app, 'INFO_REQUESTED')}
                              className="px-3 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)]"
                            >
                              + d’infos
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApplicationDecision(app, 'REJECTED')}
                              className="px-3 py-2 rounded-xl bg-red-600/15 text-xs text-red-700 dark:text-red-300"
                            >
                              Refuser
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* My Sent Applications */}
              {myApplications.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Mes candidatures envoyées ({myApplications.length})
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {myApplications.map((app) => (
                      <div
                        key={app.id}
                        className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[var(--text-primary)]">{app.projectTitle}</span>
                          <span className="font-mono text-[var(--accent-text)]">{app.status}</span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)]">Rôle : {app.desiredRole}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: DIRECT COLLABORATIONS & INVITATIONS */}
      {tab === 'invitations' && (
        <div className="space-y-4">
          {!firebaseUser ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-xs font-semibold text-white"
              >
                Connectez-vous pour consulter vos invitations
              </button>
            </div>
          ) : invitations.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)] space-y-2">
              <Handshake className="w-7 h-7 text-[var(--accent-text)] mx-auto" />
              <p>Aucune proposition de collaboration ou invitation pour le moment.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {invitations.map((inv) => {
                const isRecipient = inv.recipientId === firebaseUser.uid;
                return (
                  <div
                    key={inv.id}
                    className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <p className="text-xs text-[var(--accent-text)] font-medium">
                        {inv.kind === 'PROJECT_INVITE' ? `Invitation projet : ${inv.projectTitle}` : 'Collaboration directe'}{' '}
                        · <span className="font-mono">{inv.status}</span>
                      </p>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {isRecipient ? `De ${inv.senderName}` : `Envoyée à ${inv.recipientName}`} — Rôle : {inv.proposedRole}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)]">{inv.message}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">{formatDateFr(inv.createdAt)}</p>
                    </div>

                    {isRecipient && inv.status === 'PENDING' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespondInvitation(inv, true)}
                          className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                        >
                          <Check className="w-3.5 h-3.5" /> Accepter
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRespondInvitation(inv, false)}
                          className="px-3.5 py-2 rounded-xl bg-red-600/15 text-xs font-medium text-red-700 dark:text-red-300"
                        >
                          Décliner
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CREATE PROJECT MODAL */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleCreateProject}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">Créer un projet Les Dominants</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Définis ta vision et recrute les talents complémentaires.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Nom du projet *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: EP Renaissance Afro-Soul"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Type de projet *</label>
                <select
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value as ProjectType)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {PROJECT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Genre / Univers</label>
                <select
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                >
                  {MUSIC_GENRES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Pays</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                >
                  {COUNTRY_DIAL_OPTIONS.map((c) => (
                    <option key={c.code} value={c.name}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Ville</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Date début</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Fin estimée</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Places équipe</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={slotsNeeded}
                  onChange={(e) => setSlotsNeeded(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Budget indicatif (FCFA)</label>
                <input
                  type="number"
                  min={0}
                  value={budgetFcfa}
                  onChange={(e) => setBudgetFcfa(e.target.value)}
                  placeholder="Optionnel"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1.5">
                Profils & Métiers recherchés (clique pour sélectionner)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_PROFESSIONS.filter((pr) => pr.code !== 'SOUTIEN_FAN').map((pr) => {
                  const selected = soughtProfessions.includes(pr.code);
                  return (
                    <button
                      key={pr.code}
                      type="button"
                      onClick={() => toggleSoughtProf(pr.code)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                        selected
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] border-[var(--border-subtle)]'
                      }`}
                    >
                      {pr.label.split('/')[0].trim()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Description détaillée *</label>
              <textarea
                rows={3}
                required
                minLength={10}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Décris le concept du projet, le style recherché et l’ambition..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Vision artistique</label>
                <input
                  type="text"
                  value={vision}
                  onChange={(e) => setVision(e.target.value)}
                  placeholder="Ce que tu veux accomplir artistiquement"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Objectifs concrets</label>
                <input
                  type="text"
                  value={objectives}
                  onChange={(e) => setObjectives(e.target.value)}
                  placeholder="Ex: 3 titres finis + 1 clip"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Compétences requises (virgules)</label>
                <input
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Étapes prévues (virgules)</label>
                <input
                  type="text"
                  value={milestonesInput}
                  onChange={(e) => setMilestonesInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Mode de recrutement</label>
                <select
                  value={recruitmentMode}
                  onChange={(e) => setRecruitmentMode(e.target.value as RecruitmentMode)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                >
                  <option value="PUBLIC">Ouvert aux candidatures</option>
                  <option value="SELECTION">Sur sélection dossier</option>
                  <option value="INVITATION">Sur invitation</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Visibilité</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                >
                  <option value="PUBLIC">Public (catalogue projets)</option>
                  <option value="PRIVATE">Privé (équipe uniquement)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-muted)] mb-1">Couverture studio</label>
                <select
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                >
                  {GENERATED_COVERS.map((c, idx) => (
                    <option key={c} value={c}>
                      Visuel DTI Studio #{idx + 1}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Conditions de collaboration</label>
              <input
                type="text"
                value={collaborationTerms}
                onChange={(e) => setCollaborationTerms(e.target.value)}
                placeholder="Ex: Partage de crédits officiels, respect des délais..."
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-bold text-white"
              >
                {busy ? 'Création...' : 'Publier le projet'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PROJECT DETAIL MODAL */}
      {detailProject && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[var(--accent-text)] font-medium">
                  {detailProject.projectType} · {detailProject.genre} · {detailProject.status}
                </p>
                <h2 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">{detailProject.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setDetailProject(null)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--text-muted)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{detailProject.description}</p>
            <div className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2 text-xs">
              <p>
                <strong className="text-[var(--text-primary)]">Vision :</strong>{' '}
                <span className="text-[var(--text-muted)]">{detailProject.vision}</span>
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">Objectifs :</strong>{' '}
                <span className="text-[var(--text-muted)]">{detailProject.objectives}</span>
              </p>
              {detailProject.indicativeBudgetFcfa && (
                <p>
                  <strong className="text-[var(--text-primary)]">Budget indicatif :</strong>{' '}
                  <span className="text-[var(--accent-text)] font-mono">
                    {formatFcfa(detailProject.indicativeBudgetFcfa)}
                  </span>
                </p>
              )}
              {detailProject.collaborationTerms && (
                <p>
                  <strong className="text-[var(--text-primary)]">Conditions :</strong>{' '}
                  <span className="text-[var(--text-muted)]">{detailProject.collaborationTerms}</span>
                </p>
              )}
            </div>

            <div>
              <p className="text-xs font-bold text-[var(--text-primary)] mb-1.5">Métiers recherchés</p>
              <div className="flex flex-wrap gap-1.5">
                {detailProject.soughtProfessions.map((code) => (
                  <span
                    key={code}
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)] text-xs font-medium"
                  >
                    {ALL_PROFESSIONS.find((pr) => pr.code === code)?.label || code}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {joinedProjectIds.has(detailProject.id) ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailProject;
                    setDetailProject(null);
                    setWorkspaceProject(target);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-xs font-semibold text-white"
                >
                  Ouvrir l’espace de travail
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailProject;
                    setDetailProject(null);
                    if (!isVerifiedMember) {
                      setAuthModalOpen(true);
                      return;
                    }
                    setApplyProject(target);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-xs font-semibold text-white"
                >
                  CANDIDATER AU PROJET
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* APPLY TO PROJECT MODAL */}
      {applyProject && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleApplyToProject}
            className="w-full max-w-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Candidater — {applyProject.title}
                </h2>
                <p className="text-xs text-[var(--text-muted)]">Présente ton profil et ta valeur ajoutée.</p>
              </div>
              <button
                type="button"
                onClick={() => setApplyProject(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Rôle visé dans ce projet *</label>
              <input
                type="text"
                required
                value={desiredRole}
                onChange={(e) => setDesiredRole(e.target.value)}
                placeholder="Ex: Beatmaker, Chanteur refrain, Vidéaste..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Motivation & expérience *</label>
              <textarea
                rows={4}
                required
                minLength={5}
                value={motivation}
                onChange={(e) => setMotivation(e.target.value)}
                placeholder="Explique pourquoi tu es le bon talent pour ce projet..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--text-muted)] mb-1">Lien portfolio / démo (HTTPS, facultatif)</label>
              <input
                type="url"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApplyProject(null)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs text-[var(--text-primary)]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
              >
                <UserCheck className="w-4 h-4" />
                {busy ? 'Envoi...' : 'Envoyer ma candidature'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PRIVATE PROJECT WORKSPACE */}
      <ProjectWorkspaceModal
        project={workspaceProject}
        onClose={() => setWorkspaceProject(null)}
        onRefresh={onRefresh}
      />
    </div>
  );
}
