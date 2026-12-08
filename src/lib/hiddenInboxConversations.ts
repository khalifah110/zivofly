import { Conversation } from '../types';

export const HIDDEN_INBOX_CONVERSATIONS_STORAGE_PREFIX =
  'zivofly_inbox_hidden_conversations_v1_';

export function getHiddenConversationsStorageKey(
  workspaceId?: string | null
): string {
  const scope =
    typeof workspaceId === 'string' && workspaceId.trim()
      ? workspaceId.trim()
      : 'default';
  return `${HIDDEN_INBOX_CONVERSATIONS_STORAGE_PREFIX}${scope}`;
}

export function getHiddenConversationIds(workspaceId?: string | null): string[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [];
  }

  try {
    const key = getHiddenConversationsStorageKey(workspaceId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed.filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0
        )
      )
    );
  } catch {
    return [];
  }
}

export function hideConversationInInbox(
  workspaceId: string | null | undefined,
  conversationId: string
): string[] {
  const existing = getHiddenConversationIds(workspaceId);
  const trimmedId = typeof conversationId === 'string' ? conversationId.trim() : '';
  if (!trimmedId) return existing;

  const next = existing.includes(trimmedId) ? existing : [...existing, trimmedId];

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const key = getHiddenConversationsStorageKey(workspaceId);
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  return next;
}

export function filterVisibleInboxConversations(
  conversations: Conversation[],
  workspaceId?: string | null
): Conversation[] {
  const list = Array.isArray(conversations) ? conversations : [];
  const hiddenIds = getHiddenConversationIds(workspaceId);
  if (hiddenIds.length === 0) return list;

  const hiddenSet = new Set(hiddenIds);
  return list.filter((conv) => {
    if (!conv) return false;
    const convId = typeof conv.id === 'string' ? conv.id.trim() : '';
    if (!convId) return true;
    return !hiddenSet.has(convId);
  });
}
