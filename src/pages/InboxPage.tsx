import React, { useState, useEffect, useMemo } from 'react';
import {
  Send,
  Bot,
  User as UserIcon,
  ShieldAlert,
  PhoneCall,
  AlertTriangle,
  UserCheck,
  RotateCcw,
  MoreVertical,
  EyeOff,
  X,
  MessageCircle,
  MessagesSquare,
  ExternalLink,
  Globe,
  Mail,
  Trash2,
  Reply,
  AtSign,
  Eye,
  Tag,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { ChannelIcon } from '../components/ChannelIcon';
import { ChatMessage, Conversation, ConversationStatus, PlatformType } from '../types';
import { apiFetch } from '../lib/api';
import {
  deleteSupabaseCommentReply,
  setSupabaseCommentHidden,
  listInstagramTaggedPosts,
  InstagramTaggedPost,
} from '../lib/supabaseService';
import { AgentResponseRating } from '../components/AgentResponseRating';
import { TakeoverSlider } from '../components/TakeoverSlider';
import {
  HiddenConversationsMap,
  applyHiddenConversationsFilter,
  getHiddenConversationsMap,
  hideConversationInInbox,
} from '../lib/hiddenInboxConversations';
import { getHiddenMessageIds, hideMessageInInbox } from '../lib/hiddenInboxMessages';

interface InboxPageProps {
  workspaceId?: string | null;
  conversations: Conversation[];
  onUpdateConversation: (updated: Conversation) => void;
  onHideConversation?: (conversationId: string) => void;
}

type InboxFilterType = 'all' | 'unread' | 'human_needed' | 'human_handling';
type InboxViewType = 'chats' | 'comments' | 'tagged';

// Comments tab: comments on your posts ('comment') and @mentions of your account ('tag')
const isCommentConversation = (conv?: Conversation | null) =>
  conv?.surface === 'comment' || conv?.surface === 'tag';
const isMentionConversation = (conv?: Conversation | null) => conv?.surface === 'tag';

const FRONTEND_CONVERSATION_STATUS_STORAGE_KEY = 'zivofly_inbox_conv_status_overrides_v1';

export function renderConversationStatusBadge(status: ConversationStatus) {
  switch (status) {
    case 'human_needed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 border border-orange-500/35 px-2 py-0.5 text-[10px] font-bold text-orange-700 dark:text-orange-300 shrink-0">
          <span className="size-1.5 rounded-full bg-orange-500 animate-pulse" />
          <span>Human Needed</span>
        </span>
      );
    case 'human_takeover':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 shrink-0">
          <span className="size-1.5 rounded-full bg-blue-500" />
          <span>Human Handling</span>
        </span>
      );
    case 'resolved':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-neutral-500/10 border border-neutral-500/25 px-2 py-0.5 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300 shrink-0">
          <span className="size-1.5 rounded-full bg-neutral-400" />
          <span>Resolved</span>
        </span>
      );
    case 'agent_active':
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          <span>AI Handling</span>
        </span>
      );
  }
}

export const InboxPage: React.FC<InboxPageProps> = ({
  workspaceId,
  conversations,
  onUpdateConversation,
  onHideConversation,
}) => {
  const [hiddenConvMap, setHiddenConvMap] = useState<HiddenConversationsMap>(() =>
    getHiddenConversationsMap(workspaceId)
  );
  const [openMenuConvId, setOpenMenuConvId] = useState<string | null>(null);
  const [convPendingRemoval, setConvPendingRemoval] = useState<Conversation | null>(
    null
  );

  // Sync hidden conversation cutoffs when switching workspaces
  useEffect(() => {
    setHiddenConvMap(getHiddenConversationsMap(workspaceId));
    setOpenMenuConvId(null);
    setConvPendingRemoval(null);
  }, [workspaceId]);

  // Close open conversation dropdown menu or confirmation modal on Escape / outside click
  useEffect(() => {
    if (!openMenuConvId && !convPendingRemoval) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (!openMenuConvId) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-inbox-conv-menu]')) return;
      setOpenMenuConvId(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuConvId(null);
        setConvPendingRemoval(null);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuConvId, convPendingRemoval]);

  // Frontend status/unread/reason overrides so status transitions work seamlessly
  const [statusOverrides, setStatusOverrides] = useState<
    Record<
      string,
      {
        status?: ConversationStatus;
        handoffReason?: string;
        unread?: boolean;
      }
    >
  >(() => {
    try {
      const raw = localStorage.getItem(FRONTEND_CONVERSATION_STATUS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Exclude messages sent on/before removal cutoff; reopen conversation if newer messages arrive
  const displayConversations = useMemo(() => {
    const baseList = applyHiddenConversationsFilter(
      conversations || [],
      hiddenConvMap
    );

    return baseList
      .map((conv) => {
        const override = statusOverrides[conv.id];
        if (!override) return conv;
        return {
          ...conv,
          status: override.status ?? conv.status,
          handoffReason:
            override.handoffReason !== undefined
              ? override.handoffReason
              : conv.handoffReason,
          unread: override.unread !== undefined ? override.unread : conv.unread,
        };
      })
      .sort((a, b) => {
        const aMs = new Date(a.lastMessageTime).getTime();
        const bMs = new Date(b.lastMessageTime).getTime();
        return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
      });
  }, [conversations, statusOverrides, hiddenConvMap]);

  const [activeView, setActiveView] = useState<InboxViewType>('chats');
  const [activeFilter, setActiveFilter] = useState<InboxFilterType>('all');
  const [selectedConvId, setSelectedConvId] = useState<string>(
    displayConversations[0]?.id || ''
  );
  const [messageText, setMessageText] = useState('');
  // Comments: a human reply goes either publicly under the comment or as a private DM (one at a time)
  const [commentReplyMode, setCommentReplyMode] = useState<'public' | 'dm'>('public');
  // Comments: the specific comment staff chose to reply to (null = the latest comment)
  const [replyTarget, setReplyTarget] = useState<{ commentId: string; text: string } | null>(null);
  const [replyPendingPlatformDelete, setReplyPendingPlatformDelete] = useState<string | null>(null);
  const [deletingReplyId, setDeletingReplyId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // Comments: hide / unhide a customer's comment on Instagram
  const [hidingCommentId, setHidingCommentId] = useState<string | null>(null);
  // Tagged: posts where your Instagram account was photo-tagged (loaded when the tab opens)
  const [taggedPosts, setTaggedPosts] = useState<InstagramTaggedPost[] | null>(null);
  const [taggedLoading, setTaggedLoading] = useState(false);
  const [taggedError, setTaggedError] = useState<string | null>(null);

  const loadTaggedPosts = async () => {
    setTaggedLoading(true);
    setTaggedError(null);
    try {
      const { tags, warning } = await listInstagramTaggedPosts();
      setTaggedPosts(tags);
      if (warning) setTaggedError(warning);
    } catch (err: any) {
      setTaggedError(err?.message || 'Could not load tagged posts.');
      setTaggedPosts((cur) => cur ?? []);
    } finally {
      setTaggedLoading(false);
    }
  };

  useEffect(() => {
    if (activeView === 'tagged' && taggedPosts === null && !taggedLoading) loadTaggedPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView]);

  // Chats (DMs, calls) and Comments (replies to comments on posts) are shown separately
  const chatConversations = useMemo(
    () => displayConversations.filter((c) => !isCommentConversation(c)),
    [displayConversations]
  );
  const commentConversations = useMemo(
    () => displayConversations.filter((c) => isCommentConversation(c)),
    [displayConversations]
  );
  const viewConversations =
    activeView === 'comments' ? commentConversations : activeView === 'chats' ? chatConversations : [];

  // Live filter counts
  const unreadCount = useMemo(
    () => viewConversations.filter((c) => c.unread).length,
    [viewConversations]
  );
  const humanNeededCount = useMemo(
    () => viewConversations.filter((c) => c.status === 'human_needed').length,
    [viewConversations]
  );
  const humanHandlingCount = useMemo(
    () => viewConversations.filter((c) => c.status === 'human_takeover').length,
    [viewConversations]
  );

  // Filtered conversations list
  const filteredConversations = useMemo(() => {
    return viewConversations.filter((conv) => {
      if (activeFilter === 'unread') return conv.unread;
      if (activeFilter === 'human_needed') return conv.status === 'human_needed';
      if (activeFilter === 'human_handling') return conv.status === 'human_takeover';
      return true;
    });
  }, [viewConversations, activeFilter]);

  const [hiddenMsgIds, setHiddenMsgIds] = useState<Set<string>>(() => getHiddenMessageIds(workspaceId));
  const [msgPendingDelete, setMsgPendingDelete] = useState<string | null>(null);

  useEffect(() => {
    setHiddenMsgIds(getHiddenMessageIds(workspaceId));
  }, [workspaceId]);

  const handleDeleteMessage = (messageId: string) => {
    if (msgPendingDelete !== messageId) {
      setMsgPendingDelete(messageId);
      return;
    }
    setHiddenMsgIds(hideMessageInInbox(workspaceId, messageId));
    setMsgPendingDelete(null);
    toast.success('Deleted from Inbox.');
  };

  const renderMessageText = (m: ChatMessage) =>
    m.unsent ? (
      <p className="italic opacity-70">This message was unsent by the customer.</p>
    ) : (
      <p className="whitespace-pre-line">{m.text}</p>
    );

  // On comments: the customer's comment and public replies (staff or AI) are deleted on Instagram/Facebook.
  // Everything else (DMs, already-deleted comments) can only be removed from the Inbox view.
  const canDeleteOnPlatform = (m: ChatMessage) =>
    activeIsComment &&
    !m.publicReplyDeleted &&
    !m.unsent &&
    // A mention is on someone else's post: Instagram only lets you delete your own replies there
    ((m.sender === 'customer' && !!m.comment?.commentId && !m.comment?.isMention) ||
      (m.sender !== 'customer' && (m.replyKind === 'public' || m.replyKind === 'both')));

  const renderDeleteButton = (m: ChatMessage) => {
    const messageId = m.id;
    if (canDeleteOnPlatform(m)) {
      const pending = replyPendingPlatformDelete === messageId;
      const busy = deletingReplyId === messageId;
      const what = m.sender === 'customer' ? 'comment' : 'reply';
      return (
        <button
          type="button"
          onClick={() => handleDeletePublicReply(messageId)}
          onMouseLeave={() => setReplyPendingPlatformDelete((cur) => (cur === messageId ? null : cur))}
          disabled={busy}
          title={`Delete this ${what} from ${platformLabel} and the Inbox`}
          aria-label={`Delete this ${what} from ${platformLabel} and the Inbox`}
          className={`self-center shrink-0 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10px] font-semibold transition-opacity cursor-pointer disabled:opacity-60 ${
            pending || busy
              ? 'opacity-100 bg-red-600 text-white'
              : 'opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-600'
          }`}
        >
          <Trash2 className="size-3.5" />
          {busy ? <span>Deleting...</span> : pending && <span>Delete everywhere?</span>}
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => handleDeleteMessage(messageId)}
        onMouseLeave={() => setMsgPendingDelete((cur) => (cur === messageId ? null : cur))}
        title={
          m.publicReplyDeleted
            ? 'Delete from Inbox (already deleted on the platform)'
            : `Delete from Inbox (${platformLabel} does not allow apps to delete this)`
        }
        aria-label="Delete message from Inbox"
        className={`self-center shrink-0 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10px] font-semibold transition-opacity cursor-pointer ${
          msgPendingDelete === messageId
            ? 'opacity-100 bg-red-600 text-white'
            : 'opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-600'
        }`}
      >
        <Trash2 className="size-3.5" />
        {msgPendingDelete === messageId && <span>{m.publicReplyDeleted ? 'Delete?' : 'Delete from Inbox?'}</span>}
      </button>
    );
  };

  const activeConv =
    filteredConversations.find((c) => c.id === selectedConvId) ||
    viewConversations.find((c) => c.id === selectedConvId) ||
    filteredConversations[0] ||
    viewConversations[0];
  const activeIsComment = isCommentConversation(activeConv);
  const activeIsMention = isMentionConversation(activeConv);

  // Every comment conversation starts on Public reply
  useEffect(() => {
    setCommentReplyMode('public');
    setReplyTarget(null);
    setReplyPendingPlatformDelete(null);
  }, [activeConv?.id]);

  // Text of a customer comment, by its Instagram/Facebook comment id
  const commentTextById = useMemo(() => {
    const map = new Map<string, string>();
    (activeConv?.messages || []).forEach((m) => {
      if (m.sender === 'customer' && m.comment?.commentId) map.set(m.comment.commentId, m.text);
    });
    return map;
  }, [activeConv?.messages]);

  const platformLabel = activeConv?.platform === 'messenger' ? 'Facebook' : 'Instagram';

  // Delete a public comment reply (staff or AI) from Instagram/Facebook; it stays in the Inbox, marked deleted
  const handleDeletePublicReply = async (messageId: string) => {
    if (!activeConv || deletingReplyId) return;
    if (replyPendingPlatformDelete !== messageId) {
      setReplyPendingPlatformDelete(messageId);
      return;
    }
    setDeletingReplyId(messageId);
    try {
      const relatedIds = await deleteSupabaseCommentReply(activeConv.id, messageId);
      // One delete: gone on Instagram/Facebook AND from the Inbox. Deleting a customer's comment
      // also deletes the replies under it on the platform, so remove those from the Inbox too.
      const target = activeConv.messages.find((m) => m.id === messageId);
      const parentCommentId = target?.sender === 'customer' ? target.comment?.commentId : undefined;
      const toHide = new Set<string>([messageId, ...relatedIds]);
      if (parentCommentId) {
        activeConv.messages.forEach((m) => {
          if (m.sender !== 'customer' && m.replyToCommentId === parentCommentId) toHide.add(m.id);
        });
      }
      let hidden = hiddenMsgIds;
      toHide.forEach((id) => {
        hidden = hideMessageInInbox(workspaceId, id);
      });
      setHiddenMsgIds(hidden);
      applyConversationUpdate({
        ...activeConv,
        messages: activeConv.messages.map((m) =>
          toHide.has(m.id) ? { ...m, publicReplyDeleted: true } : m
        ),
      });
      if (replyTarget && parentCommentId === replyTarget.commentId) setReplyTarget(null);
      toast.success(
        parentCommentId
          ? `Comment and its replies deleted from ${platformLabel} and the Inbox.`
          : `Deleted from ${platformLabel} and the Inbox.`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Could not delete it. Please try again.');
    } finally {
      setDeletingReplyId(null);
      setReplyPendingPlatformDelete(null);
    }
  };

  // Hide or unhide a customer's comment on Instagram (hidden comments stay visible only to the commenter)
  const handleToggleHidden = async (m: ChatMessage) => {
    if (!activeConv || hidingCommentId) return;
    const hide = !m.comment?.hidden;
    setHidingCommentId(m.id);
    try {
      await setSupabaseCommentHidden(activeConv.id, m.id, hide);
      applyConversationUpdate({
        ...activeConv,
        messages: activeConv.messages.map((x) =>
          x.id === m.id ? { ...x, comment: { ...(x.comment || {}), hidden: hide } } : x
        ),
      });
      toast.success(hide ? 'Comment hidden on Instagram.' : 'Comment is visible on Instagram again.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not change the comment. Please try again.');
    } finally {
      setHidingCommentId(null);
    }
  };

  // Keep selectedConvId valid when switching filters or hiding conversations
  useEffect(() => {
    if (filteredConversations.length === 0) {
      if (selectedConvId) {
        setSelectedConvId('');
      }
      return;
    }
    if (!filteredConversations.some((c) => c.id === selectedConvId)) {
      setSelectedConvId(filteredConversations[0].id);
    }
  }, [activeView, activeFilter, filteredConversations, selectedConvId]);

  const saveOverride = (
    convId: string,
    patch: { status?: ConversationStatus; handoffReason?: string; unread?: boolean }
  ) => {
    setStatusOverrides((prev) => {
      const next = {
        ...prev,
        [convId]: {
          ...(prev[convId] || {}),
          ...patch,
        },
      };
      try {
        localStorage.setItem(FRONTEND_CONVERSATION_STATUS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  };

  const applyConversationUpdate = (updated: Conversation) => {
    saveOverride(updated.id, {
      status: updated.status,
      handoffReason: updated.handoffReason,
      unread: updated.unread,
    });
    onUpdateConversation(updated);
  };

  const handleSelectConversation = (conv: Conversation) => {
    setOpenMenuConvId(null);
    setSelectedConvId(conv.id);
    if (conv.unread) {
      applyConversationUpdate({ ...conv, unread: false });
    }
  };

  const handleConfirmRemoveFromInbox = () => {
    if (!convPendingRemoval) return;

    const targetId = convPendingRemoval.id;
    const nextHiddenMap = hideConversationInInbox(workspaceId, convPendingRemoval);
    setHiddenConvMap(nextHiddenMap);
    onHideConversation?.(targetId);

    if (selectedConvId === targetId) {
      const nextRemaining = filteredConversations.find((c) => c.id !== targetId);
      setSelectedConvId(nextRemaining?.id || '');
    }

    setConvPendingRemoval(null);
    setOpenMenuConvId(null);
    toast.success('Conversation removed from Inbox.');
  };

  const handleStatusChange = async (
    nextStatus: ConversationStatus,
    reason?: string
  ) => {
    if (!activeConv) return;

    const nextHandoffReason =
      nextStatus === 'human_needed'
        ? reason ||
          activeConv.handoffReason ||
          'AI agent flagged this conversation for human review.'
        : activeConv.handoffReason;

    const optimisticConv: Conversation = {
      ...activeConv,
      status: nextStatus,
      handoffReason: nextHandoffReason,
      unread: false,
    };

    // Update frontend state immediately
    applyConversationUpdate(optimisticConv);

    try {
      const res = await apiFetch(`/api/conversations/${activeConv.id}/takeover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: nextStatus,
          handoffReason: nextHandoffReason,
          conversation: optimisticConv,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.conversation) {
          applyConversationUpdate({
            ...optimisticConv,
            ...data.conversation,
            status: nextStatus,
            handoffReason: nextHandoffReason,
          });
        }
      }
    } catch {
      // Frontend state is already updated
    }

    if (nextStatus === 'human_takeover') {
      toast.success('Conversation status updated to Human Handling. AI auto-replies are paused.');
    } else if (nextStatus === 'agent_active') {
      toast.success('Conversation returned to AI Handling. Automatic replies resumed.');
    } else if (nextStatus === 'human_needed') {
      toast.warning('Conversation flagged as Human Needed. AI auto-replies paused.');
    } else if (nextStatus === 'resolved') {
      toast.info('Conversation marked as Resolved.');
    }
  };

  const handleTakeoverSwitch = async (target: 'human' | 'agent') => {
    await handleStatusChange(target === 'human' ? 'human_takeover' : 'agent_active');
  };

  const handleMessageFeedback = async (
    messageId: string,
    rating: number,
    feedback: string,
    tags: string[] = []
  ): Promise<void> => {
    if (!activeConv) {
      throw new Error('No active conversation selected.');
    }

    const targetMsg = activeConv.messages.find((m) => m.id === messageId);

    const res = await apiFetch(`/api/conversations/${activeConv.id}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agentId: activeConv.agentId || null,
        messageId,
        feedbackId: targetMsg?.feedbackId || null,
        rating,
        feedbackComment: feedback,
        tags,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(
        data?.error || `Failed to save feedback (HTTP ${res.status}).`
      );
    }

    if (data?.conversation) {
      applyConversationUpdate(data.conversation);
      return;
    }

    const savedFb = data?.feedback;
    const updatedMessages = activeConv.messages.map((m) =>
      m.id === messageId
        ? {
            ...m,
            rating: savedFb?.rating ?? rating,
            feedback: savedFb?.comment ?? feedback,
            feedbackTags: Array.isArray(savedFb?.tags) ? savedFb.tags : tags,
            feedbackId: savedFb?.id ?? m.feedbackId,
            feedbackCreatedAt: savedFb?.created_at ?? new Date().toISOString(),
          }
        : m
    );

    applyConversationUpdate({
      ...activeConv,
      messages: updatedMessages,
    });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() || !activeConv || sending) return;

    const content = messageText.trim();
    setMessageText('');
    setSending(true);

    const nowIso = new Date().toISOString();
    // Inbox replies always go out as the business's human staff
    const effectiveSender = 'human' as const;
    const newMsg = {
      id: `msg_${Date.now()}`,
      sender: effectiveSender,
      text: content,
      timestamp: nowIso,
    };

    try {
      const res = await apiFetch(`/api/conversations/${activeConv.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: effectiveSender,
          sender: effectiveSender,
          content,
          text: content,
          ...(activeIsComment && effectiveSender === 'human' ? { reply_mode: commentReplyMode } : {}),
          ...(activeIsComment && replyTarget ? { comment_id: replyTarget.commentId } : {}),
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data?.conversation) {
          applyConversationUpdate({
            ...data.conversation,
            status: activeConv.status,
            handoffReason: activeConv.handoffReason,
          });
          setSending(false);
          return;
        }
        if (data?.message) {
          const savedMsg = {
            ...newMsg,
            ...data.message,
          };
          setReplyTarget(null);
          applyConversationUpdate({
            ...activeConv,
            messages: [...activeConv.messages, savedMsg],
            lastMessageText: savedMsg.text || content,
            lastMessageTime: savedMsg.timestamp || nowIso,
          });
          setSending(false);
          return;
        }
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData?.error || 'Failed to send message.');
        setSending(false);
        return;
      }
    } catch {
      // Fallback to local message append for frontend-only conversations
    }

    const nextMessages = [...activeConv.messages, newMsg];

    applyConversationUpdate({
      ...activeConv,
      messages: nextMessages,
      lastMessageText: content,
      lastMessageTime: nowIso,
    });
    setSending(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-normal tracking-tight text-foreground">
            Inbox
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every conversation your agent handled, across all channels.
          </p>
        </div>
      </div>

      {/* Chats / Comments Tabs */}
      <div className="flex w-fit rounded-xl border border-border bg-secondary/30 p-1">
        {(
          [
            { id: 'chats', label: 'Chats', Icon: MessagesSquare, count: chatConversations.length },
            { id: 'comments', label: 'Comments', Icon: MessageCircle, count: commentConversations.length },
            { id: 'tagged', label: 'Tagged', Icon: Tag, count: taggedPosts ? taggedPosts.length : null },
          ] as const
        ).map(({ id, label, Icon, count }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setActiveView(id);
              setActiveFilter('all');
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              activeView === id
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Icon className="size-3.5" />
            <span>{label}</span>
            {count !== null && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                  activeView === id ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                }`}
              >
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeView === 'tagged' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground max-w-2xl">
              Posts where people tagged your Instagram account in the photo. Instagram lets apps show these but not comment on them, so open the post to respond. @mentions in captions and comments show in the Comments tab, where you can reply.
            </p>
            <button
              type="button"
              onClick={loadTaggedPosts}
              disabled={taggedLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`size-3.5 ${taggedLoading ? 'animate-spin' : ''}`} />
              <span>{taggedLoading ? 'Loading...' : 'Refresh'}</span>
            </button>
          </div>
          {taggedError && (
            <div className="flex items-start gap-1.5 rounded-lg border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-xs text-orange-800 dark:text-orange-200">
              <AlertTriangle className="size-3.5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
              <span>{taggedError}</span>
            </div>
          )}
          {taggedPosts && taggedPosts.length === 0 && !taggedLoading ? (
            <div className="surface-card p-6 text-center text-sm text-muted-foreground">
              No tagged posts yet. When a public Instagram account tags you in a photo or video, it will appear here.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {(taggedPosts || []).map((t) => (
                <div key={`${t.connection_id}:${t.id}`} className="surface-card overflow-hidden flex flex-col">
                  {t.thumbnail_url ? (
                    <img
                      src={t.thumbnail_url}
                      alt="Tagged post"
                      className="w-full aspect-square object-cover border-b border-border"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="w-full aspect-square bg-secondary/40 border-b border-border flex items-center justify-center">
                      <Tag className="size-6 text-muted-foreground" />
                    </div>
                  )}
                  <div className="p-3.5 space-y-2 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground truncate">
                        {t.username ? `@${t.username}` : 'Instagram user'}
                      </span>
                      {t.timestamp && (
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {new Date(t.timestamp).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                    <div className="inline-flex w-fit items-center gap-1 rounded-full border border-border bg-secondary/40 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      <Tag className="size-3" />
                      <span>Tagged {t.account ? t.account : 'you'}</span>
                    </div>
                    {t.caption && <p className="text-xs text-muted-foreground line-clamp-3">{t.caption}</p>}
                    <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                      <span>
                        {t.like_count ?? 0} likes • {t.comments_count ?? 0} comments
                      </span>
                      {t.permalink && (
                        <a
                          href={t.permalink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <ExternalLink className="size-3" />
                          <span>Open on Instagram</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Inbox Status Filters Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-4">
        <button
          type="button"
          onClick={() => setActiveFilter('all')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
            activeFilter === 'all'
              ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
              : 'border-border bg-card text-foreground hover:bg-accent'
          }`}
        >
          <span>All</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
              activeFilter === 'all'
                ? 'bg-primary-foreground/20 text-primary-foreground'
                : 'bg-muted text-muted-foreground'
            }`}
          >
            {viewConversations.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('unread')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
            activeFilter === 'unread'
              ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
              : 'border-border bg-card text-foreground hover:bg-accent'
          }`}
        >
          <span>Unread</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
              activeFilter === 'unread'
                ? 'bg-primary-foreground/20 text-primary-foreground'
                : 'bg-muted text-muted-foreground'
            }`}
          >
            {unreadCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('human_needed')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
            activeFilter === 'human_needed'
              ? 'border-orange-600 bg-orange-600 text-white shadow-2xs'
              : 'border-orange-500/35 bg-orange-500/10 text-orange-700 dark:text-orange-300 hover:bg-orange-500/20'
          }`}
        >
          <span
            className={`size-2 rounded-full ${
              activeFilter === 'human_needed' ? 'bg-white' : 'bg-orange-500'
            }`}
          />
          <span>Human Needed</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono font-bold ${
              activeFilter === 'human_needed'
                ? 'bg-white/20 text-white'
                : 'bg-orange-500/20 text-orange-800 dark:text-orange-200'
            }`}
          >
            {humanNeededCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveFilter('human_handling')}
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
            activeFilter === 'human_handling'
              ? 'border-blue-600 bg-blue-600 text-white shadow-2xs'
              : 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20'
          }`}
        >
          <span
            className={`size-2 rounded-full ${
              activeFilter === 'human_handling' ? 'bg-white' : 'bg-blue-500'
            }`}
          />
          <span>Human Handling</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono font-bold ${
              activeFilter === 'human_handling'
                ? 'bg-white/20 text-white'
                : 'bg-blue-500/20 text-blue-800 dark:text-blue-200'
            }`}
          >
            {humanHandlingCount}
          </span>
        </button>
      </div>

      {/* Master Detail Split */}
      <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
        {/* Left Column: Conversations List */}
        <div className="space-y-2.5">
          {filteredConversations.length === 0 ? (
            <div className="surface-card p-6 text-center text-sm text-muted-foreground">
              {viewConversations.length === 0
                ? activeView === 'comments'
                  ? 'No comments yet. When someone comments on your Instagram or Facebook posts, or @mentions your Instagram account, it will appear here. Comments with your keywords get an automatic reply; you can answer the rest yourself.'
                  : 'No conversations yet. Customer conversations from your connected channels will appear here.'
                : 'No conversations matching this filter.'}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = activeConv?.id === conv.id;
              const isHumanNeeded = conv.status === 'human_needed';
              const isMenuOpen = openMenuConvId === conv.id;

              return (
                <div
                  key={conv.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectConversation(conv)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectConversation(conv);
                    }
                  }}
                  className={`relative w-full rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                    isMenuOpen ? 'z-20' : ''
                  } ${
                    isHumanNeeded
                      ? isSelected
                        ? 'border-orange-500 bg-orange-500/10 ring-1 ring-orange-500 shadow-xs'
                        : 'border-orange-500/40 bg-orange-500/[0.06] dark:bg-orange-500/10 hover:border-orange-500/60'
                      : isSelected
                      ? 'surface-card border-primary ring-1 ring-primary'
                      : 'surface-card hover:border-border/80'
                  }`}
                >
                  {/* Top Row: Customer Name + Status Badge + Three-Dot Menu */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {conv.unread && (
                        <span
                          className="size-2 rounded-full bg-primary shrink-0"
                          title="Unread conversation"
                        />
                      )}
                      <span className="font-semibold text-sm text-foreground truncate">
                        {conv.customerName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {renderConversationStatusBadge(conv.status)}
                      <div
                        className="relative"
                        data-inbox-conv-menu
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          aria-label={`Conversation options for ${conv.customerName}`}
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuConvId((prev) =>
                              prev === conv.id ? null : conv.id
                            );
                          }}
                          className={`inline-flex size-6 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer ${
                            isMenuOpen ? 'bg-accent text-foreground' : ''
                          }`}
                        >
                          <MoreVertical className="size-3.5" />
                        </button>

                        {isMenuOpen && (
                          <div
                            role="menu"
                            aria-label="Conversation actions"
                            className="absolute right-0 top-full z-30 mt-1 w-48 rounded-xl border border-border bg-card p-1 shadow-lg"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuConvId(null);
                                setConvPendingRemoval(conv);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-foreground hover:bg-accent transition-colors cursor-pointer"
                            >
                              <EyeOff className="size-3.5 text-muted-foreground shrink-0" />
                              <span>Remove from Inbox</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Second Row: Channel Icon + Handle + Timestamp */}
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ChannelIcon channel={conv.platform as PlatformType} size={14} />
                      <span className="text-xs text-muted-foreground truncate">
                        {conv.customerHandle}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                      {new Date(conv.lastMessageTime).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {/* Comment label (comments on posts, not chats) */}
                  {isCommentConversation(conv) && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-border bg-secondary/40 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {isMentionConversation(conv) ? <AtSign className="size-3" /> : <MessageCircle className="size-3" />}
                      <span>{isMentionConversation(conv) ? 'Mention' : 'Comment on your post'}</span>
                    </div>
                  )}

                  {/* Message Preview */}
                  <p className="mt-2 text-xs text-muted-foreground line-clamp-1">
                    {conv.lastMessageText || 'No message yet'}
                  </p>

                  {/* Handoff Reason (when Human Needed & reason available) */}
                  {isHumanNeeded && conv.handoffReason && (
                    <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-orange-500/30 bg-orange-500/10 px-2.5 py-1.5 text-[11px] text-orange-800 dark:text-orange-200">
                      <AlertTriangle className="size-3.5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
                      <span className="line-clamp-2 leading-snug">
                        <strong className="font-semibold">Reason:</strong> {conv.handoffReason}
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right Column: Active Conversation */}
        {activeConv ? (
          <div className="surface-card flex flex-col h-[640px] overflow-hidden">
            {/* Header */}
            <div className="border-b border-border bg-secondary/20 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-full bg-accent flex items-center justify-center shrink-0">
                  <ChannelIcon channel={activeConv.platform as PlatformType} size={20} />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-foreground">
                      {activeConv.customerName}
                    </h2>
                    {renderConversationStatusBadge(activeConv.status)}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {activeConv.customerHandle} • {activeConv.platform}
                    {activeIsComment && (activeIsMention ? ' • Mentioned your account' : ' • Comments on your posts')}
                  </div>
                </div>
              </div>

              {/* Conversation Status Actions & Takeover Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {activeConv.platform === 'call' ? (
                  <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-semibold select-none">
                    <PhoneCall className="size-3.5 text-amber-600 dark:text-amber-400 animate-pulse shrink-0" />
                    <span>Voice Call • Handled by AI Agent</span>
                  </div>
                ) : (
                  <>
                    {activeConv.status === 'resolved' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange('agent_active')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="size-3.5" />
                        <span>Return to AI Handling</span>
                      </button>
                    )}

                    <TakeoverSlider
                      status={activeConv.status}
                      onChange={handleTakeoverSwitch}
                    />
                  </>
                )}
              </div>
            </div>

            {/* PROMINENT BANNER FOR HUMAN NEEDED CONVERSATIONS */}
            {activeConv.platform !== 'call' && activeConv.status === 'human_needed' && (
              <div className="bg-orange-500/10 border-b border-orange-500/30 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex size-9 items-center justify-center rounded-xl bg-orange-500/20 text-orange-600 dark:text-orange-400 border border-orange-500/30 shrink-0 mt-0.5">
                    <AlertTriangle className="size-4.5" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-sm font-bold text-orange-900 dark:text-orange-200">
                      Human assistance required
                    </div>
                    <p className="text-xs text-orange-800/90 dark:text-orange-300/90">
                      The AI has paused automatic replies in this conversation. Take over to respond to the customer.
                    </p>
                    {activeConv.handoffReason && (
                      <p className="text-[11px] font-medium text-orange-900/80 dark:text-orange-200/80 pt-0.5">
                        Reason: {activeConv.handoffReason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    id="take-over-conversation-btn"
                    type="button"
                    onClick={() => handleStatusChange('human_takeover')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    <UserCheck className="size-3.5" />
                    <span>Take Over Conversation</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStatusChange('agent_active')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-orange-500/30 bg-background/80 hover:bg-background px-3 py-2 text-xs font-semibold text-foreground transition-colors cursor-pointer"
                  >
                    <Bot className="size-3.5 text-emerald-600" />
                    <span>Return to AI Handling</span>
                  </button>
                </div>
              </div>
            )}

            {/* BANNER FOR HUMAN HANDLING CONVERSATIONS */}
            {activeConv.platform !== 'call' && activeConv.status === 'human_takeover' && (
              <div className="bg-blue-500/10 border-b border-blue-500/25 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                  <ShieldAlert className="size-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <div>
                    <span className="font-bold">Human Handling:</span>{' '}
                    <span>
                      You are handling this conversation. The AI agent will not automatically respond while you are active.
                    </span>
                  </div>
                </div>

                <button
                  id="return-to-ai-handling-btn"
                  type="button"
                  onClick={() => handleStatusChange('agent_active')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
                >
                  <Bot className="size-3.5" />
                  <span>Return to AI Handling</span>
                </button>
              </div>
            )}

            {/* Messages Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {activeConv.messages
                // Comments and public replies that still exist on Instagram/Facebook are always shown
                // (older versions of the app could only hide them), so they can be deleted for real.
                .filter((m) => !hiddenMsgIds.has(m.id) || canDeleteOnPlatform(m))
                .map((m) => {
                const isCustomer = m.sender === 'customer';
                const isAgent = m.sender === 'agent';
                const replyTag =
                  activeIsComment && !isCustomer ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {(m.replyKind === 'public' || m.replyKind === 'both') && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                          <Globe className="size-3" />
                          <span>Public reply</span>
                        </span>
                      )}
                      {(m.replyKind === 'dm' || m.replyKind === 'both') && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                          <Mail className="size-3" />
                          <span>Sent as DM</span>
                        </span>
                      )}
                      {m.publicReplyDeleted && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                          <Trash2 className="size-3" />
                          <span>Public reply deleted from {platformLabel}</span>
                        </span>
                      )}
                    </div>
                  ) : null;
                const replyRef =
                  activeIsComment && !isCustomer && m.replyToCommentId && commentTextById.get(m.replyToCommentId) ? (
                    <div className="mb-1.5 rounded-lg border-l-2 border-white/60 bg-white/15 px-2 py-1 text-[11px] opacity-90">
                      <div className="flex items-center gap-1 font-semibold">
                        <Reply className="size-3" />
                        <span>Reply to {activeConv.customerName}'s comment</span>
                      </div>
                      <p className="line-clamp-2">{commentTextById.get(m.replyToCommentId)}</p>
                    </div>
                  ) : null;

                if (isCustomer && activeIsComment) {
                  const c = m.comment;
                  return (
                    <div key={m.id} className="group flex gap-2.5 justify-start">
                      <div className="size-7 rounded-full bg-accent flex items-center justify-center shrink-0 mt-0.5">
                        <MessageCircle className="size-3.5 text-muted-foreground" />
                      </div>
                      <div className="max-w-[78%] rounded-2xl rounded-tl-none border border-border bg-secondary/60 p-3 text-sm leading-relaxed text-foreground">
                        <div className="flex items-center gap-1.5 mb-2 text-[10px] font-semibold text-muted-foreground">
                          {c?.isMention ? <AtSign className="size-3" /> : <MessageCircle className="size-3" />}
                          <span>
                            {c?.isMention
                              ? c.mentionKind === 'caption'
                                ? 'Mentioned you in their post'
                                : 'Mentioned you in a comment'
                              : 'Comment on your post'}
                          </span>
                          <span>•</span>
                          <span className="font-normal">
                            {new Date(m.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="flex items-start gap-3">
                          {c?.postThumbnailUrl && (
                            <img
                              src={c.postThumbnailUrl}
                              alt="Post"
                              className="size-12 rounded-lg object-cover border border-border shrink-0"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-[11px] text-muted-foreground">
                              {activeConv.customerName} {c?.isMention && c.mentionKind === 'caption' ? 'wrote:' : 'commented:'}
                            </div>
                            {c?.hidden && !m.publicReplyDeleted && (
                              <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground border border-border">
                                <EyeOff className="size-3" />
                                <span>Hidden on Instagram</span>
                              </div>
                            )}
                            {m.publicReplyDeleted && (
                              <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground border border-border">
                                <Trash2 className="size-3" />
                                <span>Deleted from {platformLabel}</span>
                              </div>
                            )}
                            {renderMessageText(m)}
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          {c?.commentId && !m.unsent && !m.publicReplyDeleted && (
                            <button
                              type="button"
                              onClick={() => setReplyTarget({ commentId: c.commentId!, text: m.text })}
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold hover:underline cursor-pointer ${
                                replyTarget?.commentId === c.commentId ? 'text-foreground' : 'text-primary'
                              }`}
                            >
                              <Reply className="size-3" />
                              <span>{replyTarget?.commentId === c.commentId ? 'Replying to this' : 'Reply'}</span>
                            </button>
                          )}
                          {c?.commentId &&
                            !c.isMention &&
                            activeConv.platform === 'instagram' &&
                            !m.unsent &&
                            !m.publicReplyDeleted && (
                              <button
                                type="button"
                                onClick={() => handleToggleHidden(m)}
                                disabled={hidingCommentId === m.id}
                                title={
                                  c.hidden
                                    ? 'Show this comment on Instagram again'
                                    : 'Hide this comment on Instagram (only the commenter will still see it)'
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:underline cursor-pointer disabled:opacity-60"
                              >
                                {c.hidden ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
                                <span>
                                  {hidingCommentId === m.id ? 'Saving...' : c.hidden ? 'Unhide' : 'Hide'}
                                </span>
                              </button>
                            )}
                          {c?.postPermalink && (
                            <a
                              href={c.postPermalink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                            >
                              <ExternalLink className="size-3" />
                              <span>View on {activeConv.platform === 'messenger' ? 'Facebook' : 'Instagram'}</span>
                            </a>
                          )}
                        </div>
                      </div>
                      {renderDeleteButton(m)}
                    </div>
                  );
                }

                return (
                  <div
                    key={m.id}
                    className={`group flex gap-2.5 ${isCustomer ? 'justify-start' : 'justify-end'}`}
                  >
                    {!isCustomer && renderDeleteButton(m)}
                    {isCustomer && (
                      <div className="size-7 rounded-full bg-accent flex items-center justify-center shrink-0 mt-0.5">
                        <UserIcon className="size-3.5 text-muted-foreground" />
                      </div>
                    )}

                    {isAgent ? (
                      <AgentResponseRating
                        messageId={m.id}
                        messageText={m.text}
                        rating={m.rating}
                        feedback={m.feedback}
                        feedbackTags={m.feedbackTags}
                        feedbackCreatedAt={m.feedbackCreatedAt}
                        onUpdateFeedback={handleMessageFeedback}
                        align="right"
                        className="max-w-[78%]"
                      >
                        <div className="rounded-2xl rounded-tr-none px-4 py-2.5 text-sm leading-relaxed bg-primary text-primary-foreground shadow-xs">
                          <div className="flex items-center gap-1.5 mb-1 text-[10px] opacity-75">
                            <span className="font-semibold">
                              {activeConv.agentName || 'AI Agent'}
                            </span>
                            <span>•</span>
                            <span>
                              {new Date(m.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          {replyRef}
                          {renderMessageText(m)}
                          {replyTag}
                        </div>
                      </AgentResponseRating>
                    ) : (
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          isCustomer
                            ? 'bg-secondary text-foreground rounded-tl-none'
                            : 'bg-blue-600 text-white rounded-tr-none'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 text-[10px] opacity-75">
                          <span>
                            {isCustomer
                              ? activeConv.customerName
                              : 'You (Human Staff)'}
                          </span>
                          <span>•</span>
                          <span>
                            {new Date(m.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        {replyRef}
                        {renderMessageText(m)}
                        {replyTag}
                      </div>
                    )}

                    {isCustomer && renderDeleteButton(m)}

                    {!isCustomer && (
                      <div
                        className={`size-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                          isAgent
                            ? 'bg-primary/20 text-primary'
                            : 'bg-blue-500/20 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        {isAgent ? (
                          <Bot className="size-3.5" />
                        ) : (
                          <UserIcon className="size-3.5" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Composer Bar */}
            {activeConv.platform === 'call' ? (
              <div className="border-t border-border p-3.5 px-4 bg-muted/30 text-xs text-muted-foreground flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <PhoneCall className="size-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    Live voice call session • The AI Voice Agent handles the call in real time. Human takeover is unavailable during voice calls.
                  </span>
                </div>
                <span className="text-[11px] font-medium text-foreground/80 bg-background px-2 py-0.5 rounded-md border border-border shrink-0">
                  AI Voice Active
                </span>
              </div>
            ) : (
              <form
                onSubmit={handleSendMessage}
                className="border-t border-border p-3 bg-background"
              >
                {activeIsComment && replyTarget && (
                  <div className="mb-2 flex items-start justify-between gap-2 rounded-lg border-l-2 border-primary bg-secondary/40 px-3 py-1.5">
                    <div className="min-w-0 text-[11px]">
                      <div className="flex items-center gap-1 font-semibold text-foreground">
                        <Reply className="size-3" />
                        <span>Replying to {activeConv.customerName}'s {activeIsMention ? 'mention' : 'comment'}</span>
                      </div>
                      <p className="text-muted-foreground line-clamp-2">{replyTarget.text}</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Cancel reply to this comment"
                      onClick={() => setReplyTarget(null)}
                      className="shrink-0 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                )}
                {activeIsMention && (
                  <p className="mb-2 px-1 text-[11px] text-muted-foreground">
                    Your reply is posted publicly on their post. Instagram doesn't allow private DMs for mentions.
                  </p>
                )}
                {activeIsComment && !activeIsMention && (
                  <div className="flex items-center justify-between gap-2 mb-2 px-1">
                    <span className="text-[11px] text-muted-foreground">Reply as:</span>
                    <div className="flex rounded-md border border-border p-0.5 bg-secondary/30">
                      <button
                        type="button"
                        onClick={() => setCommentReplyMode('public')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded transition-colors cursor-pointer ${
                          commentReplyMode === 'public'
                            ? 'bg-background font-medium text-foreground shadow-xs'
                            : 'text-muted-foreground'
                        }`}
                      >
                        <Globe className="size-3" />
                        Public reply
                      </button>
                      <button
                        type="button"
                        onClick={() => setCommentReplyMode('dm')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded transition-colors cursor-pointer ${
                          commentReplyMode === 'dm'
                            ? 'bg-background font-medium text-foreground shadow-xs'
                            : 'text-muted-foreground'
                        }`}
                      >
                        <Mail className="size-3" />
                        Private DM
                      </button>
                    </div>
                  </div>
                )}
                {activeIsComment && commentReplyMode === 'dm' && (
                  <p className="mb-2 px-1 text-[11px] text-muted-foreground">
                    Sends a private message to the commenter. Meta allows only one private DM per comment, within 7 days of the comment.
                  </p>
                )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder={
                      activeIsComment
                        ? commentReplyMode === 'dm'
                          ? 'Type a private DM to the person who commented...'
                          : activeIsMention
                          ? replyTarget
                            ? 'Type a public reply to this mention...'
                            : 'Type a public reply to their latest mention...'
                          : replyTarget
                          ? 'Type a public reply to this comment...'
                          : 'Type a public reply to their latest comment...'
                        : 'Type your reply...'
                    }
                    className="flex-1 rounded-lg border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !messageText.trim()}
                    className="size-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center hover:opacity-95 transition-opacity disabled:opacity-40 shrink-0 cursor-pointer"
                  >
                    <Send className="size-4" />
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="surface-card p-12 text-center text-sm text-muted-foreground">
            {displayConversations.length === 0
              ? 'Your inbox is empty. Messages from connected channels will appear here automatically.'
              : 'Select a conversation to inspect messages.'}
          </div>
        )}
      </div>
      </>
      )}

      {/* Remove from Inbox Confirmation Dialog */}
      {convPendingRemoval && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-from-inbox-dialog-title"
          onClick={() => setConvPendingRemoval(null)}
        >
          <div
            className="surface-card w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-secondary border border-border flex items-center justify-center text-foreground shrink-0">
                  <EyeOff className="size-5" />
                </div>
                <div>
                  <h2
                    id="remove-from-inbox-dialog-title"
                    className="text-base font-semibold text-foreground"
                  >
                    Remove from Inbox
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {convPendingRemoval.customerName} • {convPendingRemoval.customerHandle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setConvPendingRemoval(null)}
                className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <p className="text-sm text-foreground leading-relaxed">
              Remove this conversation from your Inbox? This will hide it from your view, but its messages and conversation history will remain stored.
            </p>

            <div className="rounded-xl border border-border bg-secondary/40 px-3.5 py-2.5 text-xs text-muted-foreground leading-relaxed">
              This is not a permanent database deletion. The conversation record, customer details, and messages remain preserved in your database and are only hidden from the Inbox view on this device for the current workspace. If the customer sends a new message later, this conversation will reappear showing only messages sent after removal.
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConvPendingRemoval(null)}
                className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:bg-accent transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveFromInbox}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-95 transition-opacity cursor-pointer"
              >
                <EyeOff className="size-3.5" />
                <span>Remove from Inbox</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
