import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  ClipboardList,
  FolderOpen,
  LifeBuoy,
  MessageSquare,
  Pin,
  Plus,
  Send,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import {
  ALL_PROFESSIONS,
  Project,
  ProjectFile,
  ProjectMember,
  ProjectMessage,
  ProjectReview,
  ProjectStatus,
  ProjectSupportRequest,
  ProjectTask,
  ProjectTaskStatus,
} from '../types/dti';

interface ProjectWorkspaceModalProps {
  project: Project | null;
  onClose: () => void;
  onRefresh: () => void;
}

const TASK_STATUS_LABELS: Record<ProjectTaskStatus, string> = {
  A_FAIRE: 'À faire',
  EN_COURS: 'En cours',
  EN_ATTENTE: 'En attente',
  A_VALIDER: 'À valider',
  TERMINE: 'Terminé',
};

const NEED_LABELS: Record<ProjectSupportRequest['needType'], string> = {
  ORIENTATION_STRATEGIQUE: 'Orientation stratégique',
  DIRECTION_ARTISTIQUE: 'Direction artistique',
  PRODUCTION_STUDIO: 'Production & Studio',
  FINANCEMENT_SPONSORING: 'Accompagnement / Sponsoring',
  MISE_EN_RESEAU: 'Mise en réseau professionnels',
};

export function ProjectWorkspaceModal({ project, onClose, onRefresh }: ProjectWorkspaceModalProps) {
  const { firebaseUser, profile, isAdmin } = useAuth();

  const [tab, setTab] = useState<'overview' | 'chat' | 'tasks' | 'files' | 'support' | 'reviews'>('overview');
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [messages, setMessages] = useState<ProjectMessage[]>([]);
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [supportReqs, setSupportReqs] = useState<ProjectSupportRequest[]>([]);
  const [reviews, setReviews] = useState<ProjectReview[]>([]);
  const [accessDenied, setAccessDenied] = useState(false);

  // Chat state
  const [msgText, setMsgText] = useState('');
  const [msgAttach, setMsgAttach] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState('');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [taskPriority, setTaskPriority] = useState<ProjectTask['priority']>('NORMALE');

  // File form
  const [fileTitle, setFileTitle] = useState('');
  const [fileType, setFileType] = useState<ProjectFile['fileType']>('AUDIO_DEMO');
  const [fileUrl, setFileUrl] = useState('');
  const [fileNotes, setFileNotes] = useState('');
  const [fileRights, setFileRights] = useState(false);

  // DTI Support Request form
  const [needType, setNeedType] = useState<ProjectSupportRequest['needType']>('DIRECTION_ARTISTIQUE');
  const [supportMsg, setSupportMsg] = useState('');

  // Evaluation form
  const [targetMemberId, setTargetMemberId] = useState('');
  const [commScore, setCommScore] = useState(5);
  const [commitScore, setCommitScore] = useState(5);
  const [creaScore, setCreaScore] = useState(5);
  const [proScore, setProScore] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const projectId = project?.id || '';
  const isOwner = Boolean(firebaseUser && project && project.ownerId === firebaseUser.uid);

  useEffect(() => {
    if (!projectId || !firebaseUser) return;
    setAccessDenied(false);

    const loadStaticAndSubscribe = () => {
      const unsubMembers = onSnapshot(
        collection(db, 'projects', projectId, 'members'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as ProjectMember);
          setMembers(list);
          const amMember = list.some((m) => m.userId === firebaseUser.uid) || isOwner || isAdmin;
          setAccessDenied(!amMember);
        },
        () => {
          if (!isOwner && !isAdmin) setAccessDenied(true);
        }
      );

      const unsubMessages = onSnapshot(
        query(collection(db, 'projects', projectId, 'messages'), orderBy('createdAt', 'asc')),
        (snap) => {
          setMessages(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectMessage, 'id'>) })));
        },
        () => null
      );

      const unsubTasks = onSnapshot(
        query(collection(db, 'projects', projectId, 'tasks'), orderBy('createdAt', 'desc')),
        (snap) => {
          setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectTask, 'id'>) })));
        },
        () => null
      );

      const unsubFiles = onSnapshot(
        query(collection(db, 'projects', projectId, 'files'), orderBy('createdAt', 'desc')),
        (snap) => {
          setFiles(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectFile, 'id'>) })));
        },
        () => null
      );

      const unsubSupport = onSnapshot(
        query(collection(db, 'projects', projectId, 'supportRequests'), orderBy('createdAt', 'desc')),
        (snap) => {
          setSupportReqs(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectSupportRequest, 'id'>) }))
          );
        },
        () => null
      );

      getDocs(query(collection(db, 'projectReviews'), where('projectId', '==', projectId)))
        .then((snap) => {
          setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectReview, 'id'>) })));
        })
        .catch(() => null);

      return () => {
        unsubMembers();
        unsubMessages();
        unsubTasks();
        unsubFiles();
        unsubSupport();
      };
    };

    const cleanup = loadStaticAndSubscribe();
    return () => cleanup?.();
  }, [projectId, firebaseUser, isOwner, isAdmin]);

  if (!project) return null;

  const progressPct =
    tasks.length > 0
      ? Math.round((tasks.filter((t) => t.status === 'TERMINE').length / tasks.length) * 100)
      : project.status === 'TERMINE'
        ? 100
        : 0;

  const syncTaskCountsOnProject = async (nextTasks: ProjectTask[]) => {
    const completed = nextTasks.filter((t) => t.status === 'TERMINE').length;
    await updateDoc(doc(db, 'projects', project.id), {
      tasksTotal: nextTasks.length,
      tasksCompleted: completed,
      updatedAt: serverTimestamp(),
    }).catch(() => null);
  };

  const handleUpdateProjectStatus = async (status: ProjectStatus) => {
    if (!isOwner && !isAdmin) return;
    await updateDoc(doc(db, 'projects', project.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    setFeedback(`Statut du projet mis à jour : ${status}.`);
    onRefresh();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !msgText.trim()) return;
    setSendingMsg(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        projectId: project.id,
        authorId: firebaseUser.uid,
        authorName: clampStr(profile.stageName || profile.displayName, 100),
        authorProfession: ALL_PROFESSIONS.find((p) => p.code === profile.profession)?.label || profile.accountType,
        content: clampStr(msgText, 1500),
        pinned: false,
        createdAt: serverTimestamp(),
      };
      if (msgAttach.trim().startsWith('https://')) {
        payload.attachmentUrl = clampStr(msgAttach, 500);
      }
      await addDoc(collection(db, 'projects', project.id, 'messages'), payload);
      setMsgText('');
      setMsgAttach('');
    } catch {
      setError('Impossible d’envoyer le message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleTogglePin = async (msg: ProjectMessage) => {
    await updateDoc(doc(db, 'projects', project.id, 'messages', msg.id), {
      pinned: !msg.pinned,
    }).catch(() => null);
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !taskTitle.trim()) return;
    setError('');
    setFeedback('');
    try {
      const assignee = members.find((m) => m.userId === taskAssigneeId);
      const payload: Record<string, unknown> = {
        projectId: project.id,
        title: clampStr(taskTitle, 140),
        priority: taskPriority,
        status: 'A_FAIRE',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (taskDesc.trim()) payload.description = clampStr(taskDesc, 800);
      if (assignee) {
        payload.assigneeId = assignee.userId;
        payload.assigneeName = clampStr(assignee.userName, 100);
      }
      if (taskDeadline) payload.deadline = clampStr(taskDeadline, 40);

      const addedRef = await addDoc(collection(db, 'projects', project.id, 'tasks'), payload);
      const nextTasks: ProjectTask[] = [
        {
          id: addedRef.id,
          projectId: project.id,
          title: taskTitle.trim(),
          priority: taskPriority,
          status: 'A_FAIRE',
          createdBy: firebaseUser.uid,
        },
        ...tasks,
      ];
      await syncTaskCountsOnProject(nextTasks);

      if (assignee && assignee.userId !== firebaseUser.uid) {
        await addDoc(collection(db, 'notifications'), {
          userId: assignee.userId,
          kind: 'PROJECT_TASK',
          title: `Nouvelle tâche sur « ${project.title} »`,
          message: `Une tâche t’a été attribuée : ${clampStr(taskTitle, 140)}`,
          reference: project.id,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => null);
      }

      setTaskTitle('');
      setTaskDesc('');
      setTaskDeadline('');
      setFeedback('Tâche ajoutée à l’espace de travail.');
      onRefresh();
    } catch {
      setError('Impossible de créer la tâche.');
    }
  };

  const handleUpdateTaskStatus = async (task: ProjectTask, nextStatus: ProjectTaskStatus) => {
    try {
      await updateDoc(doc(db, 'projects', project.id, 'tasks', task.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      const nextTasks = tasks.map((t) => (t.id === task.id ? { ...t, status: nextStatus } : t));
      await syncTaskCountsOnProject(nextTasks);
      onRefresh();
    } catch {
      setError('Impossible de mettre à jour cette tâche.');
    }
  };

  const handleAddFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (!fileRights) {
      setError('Confirmez que ce lien ou fichier respecte les droits d’auteur et les accords de l’équipe.');
      return;
    }
    if (!fileUrl.trim().startsWith('https://') && !fileUrl.trim().startsWith('/api/audio/')) {
      setError('Utilisez un lien HTTPS autorisé ou une piste DTI Studio.');
      return;
    }
    setError('');
    try {
      const payload: Record<string, unknown> = {
        projectId: project.id,
        uploaderId: firebaseUser.uid,
        uploaderName: clampStr(profile.stageName || profile.displayName, 100),
        title: clampStr(fileTitle, 140),
        fileType,
        url: clampStr(fileUrl, 600),
        rightsConfirmed: true,
        createdAt: serverTimestamp(),
      };
      if (fileNotes.trim()) payload.notes = clampStr(fileNotes, 500);
      await addDoc(collection(db, 'projects', project.id, 'files'), payload);
      setFileTitle('');
      setFileUrl('');
      setFileNotes('');
      setFileRights(false);
      setFeedback('Référence ajoutée dans l’espace fichiers.');
    } catch {
      setError('Erreur lors de l’ajout du fichier.');
    }
  };

  const handleSubmitSupportRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || supportMsg.trim().length < 10) {
      setError('Décrivez votre besoin d’accompagnement (10 caractères min.).');
      return;
    }
    setError('');
    try {
      await addDoc(collection(db, 'projects', project.id, 'supportRequests'), {
        projectId: project.id,
        projectTitle: clampStr(project.title, 140),
        requesterId: firebaseUser.uid,
        requesterName: clampStr(profile.stageName || profile.displayName, 100),
        needType,
        message: clampStr(supportMsg, 1500),
        status: 'SUBMITTED',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSupportMsg('');
      setFeedback('Demande d’accompagnement transmise à la direction DTI.');
    } catch {
      setError('Impossible d’envoyer la demande.');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !targetMemberId) return;
    const target = members.find((m) => m.userId === targetMemberId);
    if (!target || target.userId === firebaseUser.uid) return;
    if (reviewComment.trim().length < 5) {
      setError('Rédigez un commentaire constructif (5 caractères min.).');
      return;
    }

    setError('');
    try {
      const reviewId = `${project.id}_${firebaseUser.uid}_${target.userId}`;
      const overall = Number(((commScore + commitScore + creaScore + proScore) / 4).toFixed(2));
      await setDoc(doc(db, 'projectReviews', reviewId), {
        projectId: project.id,
        projectTitle: clampStr(project.title, 140),
        reviewerId: firebaseUser.uid,
        reviewerName: clampStr(profile.stageName || profile.displayName, 100),
        targetUserId: target.userId,
        targetUserName: clampStr(target.userName, 100),
        communicationScore: commScore,
        commitmentScore: commitScore,
        creativityScore: creaScore,
        professionalismScore: proScore,
        overallScore: overall,
        comment: clampStr(reviewComment, 800),
        reported: false,
        createdAt: serverTimestamp(),
      });

      // Notify evaluated member
      await addDoc(collection(db, 'notifications'), {
        userId: target.userId,
        kind: 'EVALUATION',
        title: `Évaluation reçue sur « ${project.title} »`,
        message: `${profile.stageName || profile.displayName} a publié une évaluation vérifiée (${overall}/5) suite à votre collaboration.`,
        reference: project.id,
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => null);

      const snap = await getDocs(query(collection(db, 'projectReviews'), where('projectId', '==', project.id)));
      setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectReview, 'id'>) })));
      setReviewComment('');
      setTargetMemberId('');
      setFeedback(`Évaluation vérifiée publiée pour ${target.userName}.`);
    } catch {
      setError('Vous avez peut-être déjà évalué ce collaborateur sur ce projet.');
    }
  };

  const peersForReview = members.filter((m) => m.userId !== firebaseUser?.uid);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-5xl h-[92dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 shrink-0 bg-[var(--bg-header)]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--accent-text)] font-medium">
              <span>Espace de travail privé</span>
              <span>·</span>
              <span>{project.projectType}</span>
              <span>·</span>
              <span className="font-mono">{project.status}</span>
            </div>
            <h2 className="text-base sm:text-xl font-bold text-[var(--text-primary)] truncate mt-0.5">
              {project.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’espace projet"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {accessDenied ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <ShieldCheck className="w-10 h-10 text-[var(--accent-text)]" />
            <h3 className="text-lg font-bold text-[var(--text-primary)]">Accès réservé aux membres du projet</h3>
            <p className="text-xs text-[var(--text-muted)] max-w-md">
              Seuls les participants validés sur ce projet et la direction DTI MUSIC peuvent consulter la messagerie, les tâches et les fichiers internes.
            </p>
          </div>
        ) : (
          <>
            {/* Navigation Subtabs */}
            <div className="px-4 py-2.5 border-b border-[var(--border-faint)] bg-[var(--bg-canvas)] flex items-center gap-1.5 overflow-x-auto shrink-0">
              {[
                { id: 'overview', label: 'Présentation', icon: Users },
                { id: 'chat', label: `Messagerie (${messages.length})`, icon: MessageSquare },
                { id: 'tasks', label: `Tâches (${tasks.length})`, icon: ClipboardList },
                { id: 'files', label: `Fichiers (${files.length})`, icon: FolderOpen },
                { id: 'support', label: 'Accompagnement DTI', icon: LifeBuoy },
                { id: 'reviews', label: `Évaluations (${reviews.length})`, icon: Star },
              ].map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id as typeof tab)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {(error || feedback) && (
              <div className="px-4 pt-3 shrink-0">
                {error && (
                  <div className="p-3 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}
                {feedback && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{feedback}</span>
                  </div>
                )}
              </div>
            )}

            {/* Main Scroll Area */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain app-scroll-region p-4 sm:p-6 space-y-6">
              {/* TAB A: OVERVIEW & PROGRESS */}
              {tab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 space-y-5">
                    <div className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">Progression du projet</h3>
                        <span className="text-sm font-mono font-bold text-[var(--accent-text)] tabular-nums">
                          {progressPct}%
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[var(--bg-surface)] overflow-hidden border border-[var(--border-faint)]">
                        <div
                          className="h-full bg-[var(--accent)] transition-all duration-300"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        {tasks.filter((t) => t.status === 'TERMINE').length} tâche(s) terminée(s) sur {tasks.length} · Début le {project.startDate}
                      </p>
                    </div>

                    <div className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">Vision & Objectifs</h3>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{project.description}</p>
                      <div className="pt-2 border-t border-[var(--border-faint)] space-y-2 text-xs">
                        <p className="text-[var(--text-muted)]">
                          <strong className="text-[var(--text-primary)]">Vision :</strong> {project.vision}
                        </p>
                        <p className="text-[var(--text-muted)]">
                          <strong className="text-[var(--text-primary)]">Objectifs :</strong> {project.objectives}
                        </p>
                      </div>
                    </div>

                    {project.milestones.length > 0 && (
                      <div className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2.5">
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">Étapes prévues</h3>
                        <ol className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                          {project.milestones.map((m, i) => (
                            <li key={i} className="flex items-center gap-2">
                              <span className="font-mono text-[var(--accent-text)] font-semibold">
                                0{i + 1}.
                              </span>
                              <span>{m}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5 space-y-5">
                    {(isOwner || isAdmin) && (
                      <div className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">Piloter le statut</h3>
                        <select
                          value={project.status}
                          onChange={(e) => handleUpdateProjectStatus(e.target.value as ProjectStatus)}
                          className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                        >
                          <option value="OUVERT">Ouvert</option>
                          <option value="RECRUTEMENT">En recrutement</option>
                          <option value="EN_COURS">En cours de production</option>
                          <option value="EN_PAUSE">En pause</option>
                          <option value="TERMINE">Terminé (ouvre les évaluations)</option>
                          <option value="ANNULE">Annulé</option>
                        </select>
                      </div>
                    )}

                    <div className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        Équipe du projet ({members.length})
                      </h3>
                      <div className="space-y-2">
                        {members.map((m) => (
                          <div
                            key={m.userId}
                            className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-faint)] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[var(--text-primary)] truncate">{m.userName}</p>
                              <p className="text-[11px] text-[var(--text-muted)] truncate">
                                {ALL_PROFESSIONS.find((p) => p.code === m.profession)?.label || m.profession}
                              </p>
                            </div>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] shrink-0">
                              {m.projectRole}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {project.dtiNote && (
                      <div className="p-4 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-border)] space-y-1">
                        <p className="text-[11px] font-bold text-[var(--accent-text)]">Note officielle DTI MUSIC</p>
                        <p className="text-xs text-[var(--text-primary)]">{project.dtiNote}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB B: REAL-TIME TEAM CHAT */}
              {tab === 'chat' && (
                <div className="space-y-4">
                  <div className="space-y-2.5 max-h-[48dvh] overflow-y-auto pr-1">
                    {messages.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] text-center py-8">
                        Aucun message encore. Lance la coordination avec l’équipe !
                      </p>
                    ) : (
                      messages.map((m) => {
                        const mine = m.authorId === firebaseUser?.uid;
                        return (
                          <div
                            key={m.id}
                            className={`p-3.5 rounded-2xl border space-y-1.5 ${
                              m.pinned
                                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                                : mine
                                  ? 'bg-[var(--bg-canvas)] border-[var(--border-subtle)]'
                                  : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold text-[var(--text-primary)]">
                                {m.authorName}{' '}
                                <span className="font-normal text-[var(--accent-text)]">
                                  · {m.authorProfession || 'Membre'}
                                </span>{' '}
                                <span className="font-normal text-[var(--text-muted)]">· {formatDateFr(m.createdAt)}</span>
                              </p>
                              <button
                                type="button"
                                onClick={() => handleTogglePin(m)}
                                className={`p-1 rounded ${
                                  m.pinned ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                }`}
                                title="Épingler ce message"
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <p className="text-xs sm:text-sm text-[var(--text-secondary)] whitespace-pre-line">{m.content}</p>
                            {m.attachmentUrl && (
                              <a
                                href={m.attachmentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-block text-[11px] text-[var(--accent-text)] hover:underline truncate max-w-full"
                              >
                                Pièce jointe : {m.attachmentUrl}
                              </a>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form
                    onSubmit={handleSendMessage}
                    className="p-3.5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2.5"
                  >
                    <textarea
                      rows={2}
                      required
                      value={msgText}
                      onChange={(e) => setMsgText(e.target.value)}
                      placeholder="Écris un message à l’équipe du projet..."
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={msgAttach}
                        onChange={(e) => setMsgAttach(e.target.value)}
                        placeholder="Lien de référence HTTPS (facultatif)"
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        disabled={sendingMsg}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Envoyer
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB C: TASKS */}
              {tab === 'tasks' && (
                <div className="space-y-5">
                  <form
                    onSubmit={handleAddTask}
                    className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3"
                  >
                    <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                      <Plus className="w-4 h-4 text-[var(--accent-text)]" /> Ajouter une tâche
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <input
                        type="text"
                        required
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        placeholder="Titre de la tâche *"
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                      <select
                        value={taskAssigneeId}
                        onChange={(e) => setTaskAssigneeId(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      >
                        <option value="">Attribuer à (facultatif)</option>
                        {members.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.userName}
                          </option>
                        ))}
                      </select>
                      <select
                        value={taskPriority}
                        onChange={(e) => setTaskPriority(e.target.value as ProjectTask['priority'])}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      >
                        <option value="BASSE">Priorité Basse</option>
                        <option value="NORMALE">Priorité Normale</option>
                        <option value="HAUTE">Priorité Haute</option>
                        <option value="URGENTE">Urgente</option>
                      </select>
                      <input
                        type="date"
                        value={taskDeadline}
                        onChange={(e) => setTaskDeadline(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={taskDesc}
                        onChange={(e) => setTaskDesc(e.target.value)}
                        placeholder="Détails ou consignes..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white shrink-0"
                      >
                        Créer la tâche
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2.5">
                    {tasks.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] text-center py-6">
                        Aucune tâche créée pour ce projet.
                      </p>
                    ) : (
                      tasks.map((t) => (
                        <div
                          key={t.id}
                          className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="font-mono text-[var(--accent-text)] font-semibold">{t.priority}</span>
                              {t.assigneeName && <span className="text-[var(--text-muted)]">· {t.assigneeName}</span>}
                              {t.deadline && <span className="text-[var(--text-muted)]">· Échéance {t.deadline}</span>}
                            </div>
                            <p className="text-sm font-bold text-[var(--text-primary)]">{t.title}</p>
                            {t.description && <p className="text-xs text-[var(--text-muted)]">{t.description}</p>}
                          </div>

                          <select
                            value={t.status}
                            onChange={(e) => handleUpdateTaskStatus(t, e.target.value as ProjectTaskStatus)}
                            className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] shrink-0"
                          >
                            {Object.entries(TASK_STATUS_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB D: AUTHORIZED FILES */}
              {tab === 'files' && (
                <div className="space-y-5">
                  <form
                    onSubmit={handleAddFile}
                    className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3"
                  >
                    <h3 className="text-xs font-bold text-[var(--text-primary)]">
                      Partager une référence ou démo autorisée
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        value={fileTitle}
                        onChange={(e) => setFileTitle(e.target.value)}
                        placeholder="Nom du fichier ou lien *"
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                      <select
                        value={fileType}
                        onChange={(e) => setFileType(e.target.value as ProjectFile['fileType'])}
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      >
                        <option value="AUDIO_DEMO">Démo Audio / Beat</option>
                        <option value="IMAGE_CONCEPT">Image / Moodboard</option>
                        <option value="VIDEO_REF">Référence Vidéo</option>
                        <option value="DOCUMENT">Document / Paroles</option>
                        <option value="LIEN_AUTORISE">Lien externe autorisé</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={fileUrl}
                        onChange={(e) => setFileUrl(e.target.value)}
                        placeholder="https://... ou /api/audio/..."
                        className="px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                    </div>
                    <input
                      type="text"
                      value={fileNotes}
                      onChange={(e) => setFileNotes(e.target.value)}
                      placeholder="Notes de session ou crédits (facultatif)"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />
                    <label className="flex items-start gap-2 text-xs text-[var(--text-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fileRights}
                        onChange={(e) => setFileRights(e.target.checked)}
                        className="mt-0.5 accent-[#DC2626]"
                      />
                      <span>Je confirme disposer des droits de partage interne pour ce document dans l’espace projet.</span>
                    </label>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                    >
                      Ajouter à l’espace fichiers
                    </button>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {files.length === 0 ? (
                      <p className="sm:col-span-2 text-xs text-[var(--text-muted)] text-center py-6">
                        Aucune référence partagée pour le moment.
                      </p>
                    ) : (
                      files.map((f) => (
                        <a
                          key={f.id}
                          href={f.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--accent)] space-y-1.5 transition-colors"
                        >
                          <p className="text-[11px] font-mono text-[var(--accent-text)]">
                            {f.fileType} · {f.uploaderName}
                          </p>
                          <p className="text-sm font-bold text-[var(--text-primary)] truncate">{f.title}</p>
                          {f.notes && <p className="text-xs text-[var(--text-muted)] line-clamp-2">{f.notes}</p>}
                          <p className="text-[11px] text-[var(--text-muted)] truncate">{f.url}</p>
                        </a>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB E: ACCOMPAGNEMENT DTI */}
              {tab === 'support' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={handleSubmitSupportRequest}
                    className="lg:col-span-5 p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3 h-fit"
                  >
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Solliciter un accompagnement DTI
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      Demandez l’avis stratégique, la direction artistique ou le soutien de l’administration DTI MUSIC pour propulser ce projet.
                    </p>
                    <select
                      value={needType}
                      onChange={(e) => setNeedType(e.target.value as ProjectSupportRequest['needType'])}
                      className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    >
                      {Object.entries(NEED_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={4}
                      required
                      minLength={10}
                      value={supportMsg}
                      onChange={(e) => setSupportMsg(e.target.value)}
                      placeholder="Expliquez où en est le projet et ce que vous attendez de DTI..."
                      className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                    >
                      Transmettre à DTI MUSIC
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-3">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Suivi & Recommandations DTI ({supportReqs.length})
                    </h3>
                    {supportReqs.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] text-center">
                        Aucune demande d’accompagnement envoyée pour ce projet.
                      </div>
                    ) : (
                      supportReqs.map((sr) => (
                        <div
                          key={sr.id}
                          className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[var(--accent-text)]">
                              {NEED_LABELS[sr.needType]}
                            </span>
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">{sr.status}</span>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)]">{sr.message}</p>
                          {sr.adminRecommendation && (
                            <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] space-y-1">
                              <p className="text-[11px] font-bold text-[var(--accent-text)]">
                                Recommandation officielle DTI
                              </p>
                              <p className="text-xs text-[var(--text-primary)] whitespace-pre-line">
                                {sr.adminRecommendation}
                              </p>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB F: POST-PROJECT REVIEWS */}
              {tab === 'reviews' && (
                <div className="space-y-6">
                  <div className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                    Les évaluations sont réservées aux participants vérifiés du projet (1 évaluation par collaborateur sur ce projet). Elles nourrissent la réputation professionnelle réelle dans « Mon Parcours ».
                  </div>

                  {peersForReview.length > 0 && (
                    <form
                      onSubmit={handleSubmitReview}
                      className="p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-4"
                    >
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">Évaluer un collaborateur du projet</h3>
                      <select
                        required
                        value={targetMemberId}
                        onChange={(e) => setTargetMemberId(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      >
                        <option value="">Sélectionner un membre de l’équipe...</option>
                        {peersForReview.map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.userName} ({m.projectRole})
                          </option>
                        ))}
                      </select>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {[
                          { label: 'Communication', val: commScore, set: setCommScore },
                          { label: 'Respect délais', val: commitScore, set: setCommitScore },
                          { label: 'Créativité', val: creaScore, set: setCreaScore },
                          { label: 'Professionnalisme', val: proScore, set: setProScore },
                        ].map((crit) => (
                          <div key={crit.label}>
                            <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                              {crit.label} ({crit.val}/5)
                            </label>
                            <input
                              type="range"
                              min={1}
                              max={5}
                              value={crit.val}
                              onChange={(e) => crit.set(Number(e.target.value))}
                              className="w-full accent-[#DC2626]"
                            />
                          </div>
                        ))}
                      </div>

                      <textarea
                        rows={3}
                        required
                        minLength={5}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder="Retour constructif sur la collaboration..."
                        className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />

                      <button
                        type="submit"
                        className="px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                      >
                        Publier l’évaluation vérifiée
                      </button>
                    </form>
                  )}

                  <div className="space-y-3">
                    {reviews.map((rv) => (
                      <div
                        key={rv.id}
                        className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[var(--text-primary)]">
                            {rv.reviewerName} → {rv.targetUserName}
                          </p>
                          <span className="text-xs font-mono font-bold text-[var(--accent-text)]">
                            {rv.overallScore.toFixed(1)} / 5
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">{rv.comment}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Communication {rv.communicationScore}/5 · Délais {rv.commitmentScore}/5 · Créativité {rv.creativityScore}/5 · Pro {rv.professionalismScore}/5
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
