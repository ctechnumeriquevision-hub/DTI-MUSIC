import { useState } from 'react';
import { doc, updateDoc, writeBatch } from 'firebase/firestore';
import { Award, Bell, Briefcase, Check, CheckCheck, Heart, MessageSquare, Sparkles, X } from 'lucide-react';
import { db, formatDateFr } from '../lib/firebase';
import { DtiNotification } from '../types/dti';

interface NotificationsModalProps {
  open: boolean;
  notifications: DtiNotification[];
  onClose: () => void;
  onNavigate?: (target: 'projects' | 'community' | 'wallet' | 'halloffame') => void;
}

export function NotificationsModal({
  open,
  notifications,
  onClose,
  onNavigate,
}: NotificationsModalProps) {
  const [markingAll, setMarkingAll] = useState(false);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkRead = async (notif: DtiNotification) => {
    if (!notif.read) {
      await updateDoc(doc(db, 'notifications', notif.id), { read: true }).catch(() => null);
    }
    if (onNavigate) {
      if (
        notif.kind === 'PROJECT_APPLICATION' ||
        notif.kind === 'PROJECT_INVITE' ||
        notif.kind === 'PROJECT_MESSAGE' ||
        notif.kind === 'PROJECT_TASK' ||
        notif.kind === 'PROJECT_SUPPORT' ||
        notif.kind === 'EVALUATION'
      ) {
        onNavigate('projects');
        onClose();
      } else if (notif.kind === 'BADGE_AWARDED') {
        onNavigate('halloffame');
        onClose();
      } else if (notif.kind === 'COMMUNITY') {
        onNavigate('community');
        onClose();
      } else if (notif.kind.startsWith('PAYOUT_') || notif.kind === 'REMUNERATION_UPDATE') {
        onNavigate('wallet');
        onClose();
      }
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    setMarkingAll(true);
    try {
      const batch = writeBatch(db);
      unread.slice(0, 50).forEach((n) => {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      });
      await batch.commit();
    } finally {
      setMarkingAll(false);
    }
  };

  const getIcon = (kind: DtiNotification['kind']) => {
    if (kind === 'BADGE_AWARDED') return Award;
    if (kind === 'COMMUNITY') return Heart;
    if (kind === 'PROJECT_MESSAGE') return MessageSquare;
    if (kind.startsWith('PROJECT_') || kind === 'EVALUATION') return Briefcase;
    return Sparkles;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-lg max-h-[88dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden shadow-2xl">
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--text-primary)] truncate">Centre de notifications</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {unreadCount > 0 ? `${unreadCount} non lue(s)` : 'Tout est à jour'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--bg-subtle-hover)] text-[11px] font-medium text-[var(--text-primary)]"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                Tout lire
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain app-scroll-region p-3 sm:p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)] space-y-2">
              <Bell className="w-7 h-7 text-[var(--accent-text)] mx-auto opacity-70" />
              <p>Aucune notification pour le moment.</p>
            </div>
          ) : (
            notifications.map((n) => {
              const Icon = getIcon(n.kind);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => handleMarkRead(n)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                    n.read
                      ? 'bg-[var(--bg-canvas)] border-[var(--border-faint)] opacity-80'
                      : 'bg-[var(--accent-soft)]/50 border-[var(--accent-border)]'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--accent-text)] flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[var(--text-primary)]">{n.title}</p>
                      {!n.read && <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0 mt-1" />}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed whitespace-pre-line">{n.message}</p>
                    <p className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 pt-0.5">
                      <Check className="w-3 h-3" /> {formatDateFr(n.createdAt)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
