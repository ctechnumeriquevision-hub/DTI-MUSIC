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
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { Flag, Heart, MessageCircle, Play, Send, ShieldCheck, UserCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayer } from '../contexts/PlayerContext';
import { clampStr, db, formatDateFr } from '../lib/firebase';
import { Comment, Post, Track } from '../types/dti';

interface CommunityPageProps {
  posts: Post[];
  tracks: Track[];
  onSelectArtist: (uid: string) => void;
  onRefresh: () => void;
}

export function CommunityPage({ posts, tracks, onSelectArtist, onRefresh }: CommunityPageProps) {
  const { firebaseUser, profile, isVerifiedMember, setAuthModalOpen } = useAuth();
  const { playTrack } = usePlayer();

  const [content, setContent] = useState('');
  const [category, setCategory] = useState<Post['category']>('Sortie');
  const [attachedTrackId, setAttachedTrackId] = useState('');
  const [attachedExternalUrl, setAttachedExternalUrl] = useState('');
  const [posting, setPosting] = useState(false);

  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, Comment[]>>({});
  const [commentText, setCommentText] = useState('');
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!firebaseUser) return;
    const loadRelations = async () => {
      try {
        const likesSnap = await getDocs(collection(db, 'postLikes'));
        const liked = new Set<string>();
        likesSnap.forEach((d) => {
          const data = d.data();
          if (data.userId === firebaseUser.uid) liked.add(data.postId);
        });
        setLikedPostIds(liked);

        const followSnap = await getDocs(collection(db, 'follows'));
        const followed = new Set<string>();
        followSnap.forEach((d) => {
          const data = d.data();
          if (data.followerId === firebaseUser.uid) followed.add(data.artistId);
        });
        setFollowedIds(followed);
      } catch {
        // ignore if empty
      }
    };
    void loadRelations();
  }, [firebaseUser, posts.length]);

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (!content.trim()) return;

    setPosting(true);
    setNotice('');
    try {
      const selectedTrack = tracks.find((t) => t.id === attachedTrackId);
      const payload: Record<string, unknown> = {
        authorId: firebaseUser.uid,
        authorName: clampStr(profile.stageName || profile.displayName, 100),
        authorRole: profile.accountType,
        content: clampStr(content, 1500),
        category,
        likesCount: 0,
        commentsCount: 0,
        status: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (profile.photoURL) payload.authorAvatar = clampStr(profile.photoURL, 500);
      if (selectedTrack) {
        payload.attachedTrackId = selectedTrack.id;
        payload.attachedTrackTitle = selectedTrack.title;
      }
      if (attachedExternalUrl.trim().startsWith('https://')) {
        payload.attachedExternalUrl = clampStr(attachedExternalUrl, 500);
      }

      await addDoc(collection(db, 'posts'), payload);
      setContent('');
      setAttachedTrackId('');
      setAttachedExternalUrl('');
      onRefresh();
    } catch {
      setNotice('Impossible de publier pour le moment.');
    } finally {
      setPosting(false);
    }
  };

  const toggleLike = async (post: Post) => {
    if (!isVerifiedMember || !firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    const likeId = `${post.id}_${firebaseUser.uid}`;
    const likeRef = doc(db, 'postLikes', likeId);
    const postRef = doc(db, 'posts', post.id);
    const alreadyLiked = likedPostIds.has(post.id);

    try {
      const batch = writeBatch(db);
      if (alreadyLiked) {
        batch.delete(likeRef);
        batch.update(postRef, {
          likesCount: Math.max(0, post.likesCount - 1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(likeRef, {
          postId: post.id,
          userId: firebaseUser.uid,
          createdAt: serverTimestamp(),
        });
        batch.update(postRef, {
          likesCount: post.likesCount + 1,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      if (!alreadyLiked && post.authorId !== firebaseUser.uid && profile) {
        const actorName = clampStr(profile.stageName || profile.displayName, 80);
        await addDoc(collection(db, 'notifications'), {
          userId: post.authorId,
          kind: 'COMMUNITY',
          title: 'Nouvelle réaction sur ta publication',
          message: `${actorName} a aimé ta publication (${post.category}).`,
          reference: clampStr(post.id, 80),
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => null);
      }
      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (alreadyLiked) next.delete(post.id);
        else next.add(post.id);
        return next;
      });
      onRefresh();
    } catch {
      setNotice('Erreur lors de la réaction.');
    }
  };

  const toggleFollow = async (artistId: string) => {
    if (!isVerifiedMember || !firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    if (artistId === firebaseUser.uid) return;
    const followId = `${firebaseUser.uid}_${artistId}`;
    const followRef = doc(db, 'follows', followId);
    const artistRef = doc(db, 'users', artistId);
    const already = followedIds.has(artistId);

    try {
      const artistSnap = await getDoc(artistRef);
      const currentFollowers = artistSnap.exists() ? Number(artistSnap.data()?.followersCount || 0) : 0;
      const batch = writeBatch(db);
      if (already) {
        batch.delete(followRef);
        if (artistSnap.exists()) {
          batch.update(artistRef, {
            followersCount: Math.max(0, currentFollowers - 1),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        batch.set(followRef, {
          followerId: firebaseUser.uid,
          artistId,
          createdAt: serverTimestamp(),
        });
        if (artistSnap.exists()) {
          batch.update(artistRef, {
            followersCount: currentFollowers + 1,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      if (!already && profile) {
        const actorName = clampStr(profile.stageName || profile.displayName, 80);
        await addDoc(collection(db, 'notifications'), {
          userId: artistId,
          kind: 'COMMUNITY',
          title: 'Nouveau membre qui te suit',
          message: `${actorName} te suit désormais dans la communauté Les Dominants.`,
          reference: clampStr(firebaseUser.uid, 80),
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => null);
      }
      setFollowedIds((prev) => {
        const next = new Set(prev);
        if (already) next.delete(artistId);
        else next.add(artistId);
        return next;
      });
    } catch {
      setNotice('Impossible de modifier le suivi.');
    }
  };

  const loadComments = async (postId: string) => {
    if (expandedPostId === postId) {
      setExpandedPostId(null);
      return;
    }
    setExpandedPostId(postId);
    try {
      const q = query(collection(db, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'));
      const snap = await getDocs(q);
      const list: Comment[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Comment, 'id'>) }));
      setCommentsMap((prev) => ({ ...prev, [postId]: list }));
    } catch {
      setCommentsMap((prev) => ({ ...prev, [postId]: [] }));
    }
  };

  const handleAddComment = async (post: Post) => {
    if (!isVerifiedMember || !firebaseUser || !profile) {
      setAuthModalOpen(true);
      return;
    }
    if (!commentText.trim()) return;
    try {
      await addDoc(collection(db, 'posts', post.id, 'comments'), {
        postId: post.id,
        authorId: firebaseUser.uid,
        authorName: clampStr(profile.stageName || profile.displayName, 100),
        content: clampStr(commentText, 600),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', post.id), {
        commentsCount: post.commentsCount + 1,
        updatedAt: serverTimestamp(),
      });
      if (post.authorId !== firebaseUser.uid) {
        const actorName = clampStr(profile.stageName || profile.displayName, 80);
        await addDoc(collection(db, 'notifications'), {
          userId: post.authorId,
          kind: 'COMMUNITY',
          title: 'Nouveau commentaire sur ta publication',
          message: `${actorName} a commenté : « ${clampStr(commentText, 120)} »`,
          reference: clampStr(post.id, 80),
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => null);
      }
      setCommentText('');
      const q = query(collection(db, 'posts', post.id, 'comments'), orderBy('createdAt', 'asc'));
      const snap = await getDocs(q);
      setCommentsMap((prev) => ({
        ...prev,
        [post.id]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Comment, 'id'>) })),
      }));
      onRefresh();
    } catch {
      setNotice('Impossible d’ajouter le commentaire.');
    }
  };

  const handleReportPost = async (postId: string) => {
    if (!isVerifiedMember || !firebaseUser || !reportReason.trim()) return;
    try {
      await addDoc(collection(db, 'reports'), {
        reporterId: firebaseUser.uid,
        targetType: 'POST',
        targetId: postId,
        reason: clampStr(reportReason, 500),
        status: 'OPEN',
        createdAt: serverTimestamp(),
      });
      setReportingPostId(null);
      setReportReason('');
      setNotice('Signalement transmis aux modérateurs DTI.');
    } catch {
      setNotice('Erreur lors du signalement.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-4 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">DTI Community</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Échanges authentiques entre artistes, beatmakers, producteurs et auditeurs.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          <span>Aucune obligation de likes ou vues externes</span>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs text-[var(--accent-text)]">
          {notice}
        </div>
      )}

      {/* Post Composer */}
      <form
        onSubmit={handlePublishPost}
        className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[var(--text-primary)]">
            {profile ? `Publier en tant que ${profile.stageName || profile.displayName}` : 'Partager avec la communauté'}
          </span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Post['category'])}
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="Sortie">Sortie</option>
            <option value="Studio">Studio</option>
            <option value="Collaboration">Collaboration</option>
            <option value="Freestyle">Freestyle</option>
            <option value="Discussion">Discussion</option>
          </select>
        </div>

        <textarea
          rows={3}
          maxLength={1400}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Annoncez une sortie, cherchez un beatmaker ou partagez un extrait studio..."
          className="w-full px-3.5 py-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select
            value={attachedTrackId}
            onChange={(e) => setAttachedTrackId(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
          >
            <option value="">Joindre un morceau interne DTI (facultatif)</option>
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} — {t.artistName}
              </option>
            ))}
          </select>
          <input
            type="url"
            value={attachedExternalUrl}
            onChange={(e) => setAttachedExternalUrl(e.target.value)}
            placeholder="Lien externe YouTube / SoundCloud (facultatif)"
            className="px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={posting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
          >
            <Send className="w-4 h-4" />
            {posting ? 'Publication...' : 'Publier'}
          </button>
        </div>
      </form>

      {/* Feed */}
      {posts.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center text-sm text-[var(--text-muted)]">
          Aucune publication pour le moment. Soyez le premier à lancer une discussion ou partager une sortie musicale.
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const liked = likedPostIds.has(post.id);
            const followed = followedIds.has(post.authorId);
            const attachedTrack = post.attachedTrackId
              ? tracks.find((t) => t.id === post.attachedTrackId)
              : undefined;

            return (
              <article
                key={post.id}
                className="p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectArtist(post.authorId)}
                      className="w-10 h-10 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold text-[var(--accent-text)]"
                    >
                      {post.authorAvatar ? (
                        <img src={post.authorAvatar} alt={post.authorName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      ) : (
                        post.authorName.slice(0, 2).toUpperCase()
                      )}
                    </button>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectArtist(post.authorId)}
                        className="text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)] truncate block"
                      >
                        {post.authorName}
                      </button>
                      <p className="text-xs text-[var(--text-muted)]">
                        {post.category} · {post.authorRole || 'MEMBRE'} · {formatDateFr(post.createdAt)}
                      </p>
                    </div>
                  </div>

                  {firebaseUser?.uid !== post.authorId && (
                    <button
                      type="button"
                      onClick={() => toggleFollow(post.authorId)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors shrink-0 ${
                        followed
                          ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-white'
                      }`}
                    >
                      {followed ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      {followed ? 'Suivi' : 'Suivre'}
                    </button>
                  )}
                </div>

                <p className="text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-line">{post.content}</p>

                {attachedTrack && (
                  <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-[var(--accent-text)]">Morceau interne DTI</p>
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">{attachedTrack.title}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => playTrack(attachedTrack, tracks)}
                      className="px-3.5 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Play className="w-3.5 h-3.5" /> Écouter
                    </button>
                  </div>
                )}

                {post.attachedExternalUrl && (
                  <a
                    href={post.attachedExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)] text-xs text-[var(--accent-text)] hover:underline truncate"
                  >
                    Lien externe partagé : {post.attachedExternalUrl}
                  </a>
                )}

                <div className="pt-3 border-t border-[var(--border-faint)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => toggleLike(post)}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                        liked ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                      <span className="font-mono tabular-nums">{post.likesCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => loadComments(post.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span className="font-mono tabular-nums">{post.commentsCount}</span>
                      <span>Commentaires</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setReportingPostId((prev) => (prev === post.id ? null : post.id))}
                    className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--accent-text)]"
                  >
                    <Flag className="w-3.5 h-3.5" /> Signaler
                  </button>
                </div>

                {reportingPostId === post.id && (
                  <div className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--accent-border)] flex gap-2">
                    <input
                      type="text"
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      placeholder="Motif du signalement..."
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={() => handleReportPost(post.id)}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-medium text-white"
                    >
                      Envoyer
                    </button>
                  </div>
                )}

                {expandedPostId === post.id && (
                  <div className="pt-3 border-t border-[var(--border-faint)] space-y-3">
                    <div className="space-y-2">
                      {(commentsMap[post.id] || []).length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)]">Aucun commentaire pour l’instant.</p>
                      ) : (
                        (commentsMap[post.id] || []).map((c) => (
                          <div key={c.id} className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-faint)]">
                            <p className="text-xs font-semibold text-[var(--text-primary)]">
                              {c.authorName}{' '}
                              <span className="font-normal text-[var(--text-muted)]">· {formatDateFr(c.createdAt)}</span>
                            </p>
                            <p className="text-xs text-[var(--text-muted)] mt-1">{c.content}</p>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Écrire une réponse constructive..."
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddComment(post)}
                        className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white"
                      >
                        Répondre
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
