import React, { useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { Handshake, Send, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { clampStr, db } from '../lib/firebase';
import { ALL_PROFESSIONS, Project, UserPublic } from '../types/dti';

interface CollaborateModalProps {
  recipient: UserPublic | null;
  myProjects: Project[];
  defaultMode?: 'DIRECT_COLLAB' | 'PROJECT_INVITE';
  onClose: () => void;
  onSent?: (msg: string) => void;
}

export function CollaborateModal({
  recipient,
  myProjects,
  defaultMode = 'DIRECT_COLLAB',
  onClose,
  onSent,
}: CollaborateModalProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();

  const [kind, setKind] = useState<'DIRECT_COLLAB' | 'PROJECT_INVITE'>(
    defaultMode === 'PROJECT_INVITE' && myProjects.length > 0 ? 'PROJECT_INVITE' : 'DIRECT_COLLAB'
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string>(myProjects[0]?.id || '');
  const [proposedRole, setProposedRole] = useState<string>(
    ALL_PROFESSIONS.find((p) => p.code === recipient?.profession)?.label || 'Collaborateur créatif'
  );
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!recipient) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (recipient.uid === firebaseUser.uid) {
      setError('Vous ne pouvez pas vous envoyer une invitation à vous-même.');
      return;
    }
    if (kind === 'PROJECT_INVITE' && !selectedProjectId) {
      setError('Sélectionnez l’un de vos projets ou choisissez une collaboration directe.');
      return;
    }
    if (message.trim().length < 5) {
      setError('Rédigez un message clair expliquant votre proposition (5 caractères min.).');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const selectedProject = myProjects.find((p) => p.id === selectedProjectId);
      const senderDisplayName = clampStr(profile.stageName || profile.displayName, 100);
      const payload: Record<string, unknown> = {
        senderId: firebaseUser.uid,
        senderName: senderDisplayName,
        senderProfession: profile.profession || profile.accountType,
        recipientId: recipient.uid,
        recipientName: clampStr(recipient.stageName || recipient.displayName, 100),
        kind,
        proposedRole: clampStr(proposedRole, 80),
        message: clampStr(message, 1000),
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (kind === 'PROJECT_INVITE' && selectedProject) {
        payload.projectId = selectedProject.id;
        payload.projectTitle = clampStr(selectedProject.title, 140);
      }

      await addDoc(collection(db, 'projectInvitations'), payload);

      await addDoc(collection(db, 'notifications'), {
        userId: recipient.uid,
        kind: 'PROJECT_INVITE',
        title:
          kind === 'PROJECT_INVITE' && selectedProject
            ? `Invitation au projet « ${selectedProject.title} »`
            : `Proposition de collaboration de ${senderDisplayName}`,
        message: `${senderDisplayName} te propose le rôle « ${proposedRole} » : ${clampStr(message, 250)}`,
        reference: selectedProject?.id || firebaseUser.uid,
        read: false,
        createdAt: serverTimestamp(),
      });

      onSent?.(`Invitation envoyée à ${recipient.stageName || recipient.displayName}. Acceptation explicite requise.`);
      onClose();
    } catch {
      setError('Impossible d’envoyer cette proposition pour le moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-y-contain app-scroll-region bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-4 sm:p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <Handshake className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--text-primary)] truncate">
                Collaborer avec {recipient.stageName || recipient.displayName}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Consentement mutuel requis · Les Dominants
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-600/10 border border-red-600/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setKind('DIRECT_COLLAB')}
            className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors ${
              kind === 'DIRECT_COLLAB' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'
            }`}
          >
            Collaboration directe
          </button>
          <button
            type="button"
            disabled={myProjects.length === 0}
            onClick={() => setKind('PROJECT_INVITE')}
            className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors disabled:opacity-40 ${
              kind === 'PROJECT_INVITE' ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'
            }`}
          >
            Inviter dans un projet ({myProjects.length})
          </button>
        </div>

        {kind === 'PROJECT_INVITE' && myProjects.length > 0 && (
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1">Projet concerné *</label>
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            >
              {myProjects.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.title} ({pr.projectType})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">Rôle proposé dans la collaboration *</label>
          <input
            type="text"
            required
            value={proposedRole}
            onChange={(e) => setProposedRole(e.target.value)}
            placeholder="Ex: Beatmaker principal, Réalisateur clip, Top-liner..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-muted)] mb-1">Message & conditions d’accord *</label>
          <textarea
            rows={4}
            required
            minLength={5}
            maxLength={950}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Présentez votre idée, la période souhaitée et ce que vous attendez de cette collaboration..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)]"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
          >
            <Send className="w-3.5 h-3.5" />
            {busy ? 'Envoi...' : 'Envoyer la proposition'}
          </button>
        </div>
      </form>
    </div>
  );
}
