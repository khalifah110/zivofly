import { Conversation } from '../types';

export const HIDDEN_INBOX_CONVERSATIONS_STORAGE_PREFIX =
  'zivofly_inbox_hidden_conversations_v1_';

export type HiddenConversationsMap = Record<string, number>;

export function getHiddenConversationsStorageKey(
  workspaceId?: string | null
): string {
  const scope =
    typeof workspaceId === 'string' && workspaceId.trim()
      ? workspaceId.trim()
      : 'default';
  return `${HIDDEN_INBOX_CONVERSATIONS_STORAGE_PREFIX}${scope}`;
}

function parseTimestampMs(value?: string | null): number {
  if (typeof value !== 'string' || !value.trim()) return NaN;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : NaN;
}

export function getConversationLatestTimestampMs(
  conv?: Partial<Conversation> | null
): number {
  if (!conv) return Date.now();

  if (Array.isArray(conv.messages) && conv.messages.length > 0) {
    const msgTimes = conv.messages
      .map((m) => parseTimestampMs(m?.timestamp))
      .filter((ms) => Number.isFinite(ms));
    if (msgTimes.length > 0) {
      return Math.max(...msgTimes);
    }
  }

  const fallbackMs = parseTimestampMs(conv.lastMessageTime);
  return Number.isFinite(fallbackMs) ? fallbackMs : Date.now();
}

export function getHiddenConversationsMap(
  workspaceId?: string | null
): HiddenConversationsMap {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }

  try {
    const key = getHiddenConversationsStorageKey(workspaceId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};

    const parsed = JSON.parse(raw);

    // Migrate legacy string[] format to Record<string, number> once so future messages reappear
    if (Array.isArray(parsed)) {
      const migratedAt = Date.now();
      const migrated: HiddenConversationsMap = {};
      for (const item of parsed) {
        if (typeof item === 'string' && item.trim().length > 0) {
          migrated[item.trim()] = migratedAt;
        }
      }
      if (Object.keys(migrated).length > 0) {
        try {
          window.localStorage.setItem(key, JSON.stringify(migrated));
        } catch {
          // ignore storage write errors
        }
      }
      return migrated;
    }

    if (!parsed || typeof parsed !== 'object') {
      return {};
    }

    const result: HiddenConversationsMap = {};
    for (const [convId, cutoff] of Object.entries(parsed)) {
      const trimmedId = typeof convId === 'string' ? convId.trim() : '';
      if (trimmedId && typeof cutoff === 'number' && Number.isFinite(cutoff)) {
        result[trimmedId] = cutoff;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function getHiddenConversationIds(workspaceId?: string | null): string[] {
  return Object.keys(getHiddenConversationsMap(workspaceId));
}

export function hideConversationInInbox(
  workspaceId: string | null | undefined,
  conversationOrId: Conversation | string
): HiddenConversationsMap {
  const existing = getHiddenConversationsMap(workspaceId);
  const convId =
    typeof conversationOrId === 'string'
      ? conversationOrId.trim()
      : typeof conversationOrId?.id === 'string'
      ? conversationOrId.id.trim()
      : '';

  if (!convId) return existing;

  const cutoffMs =
    typeof conversationOrId === 'string'
      ? Date.now()
      : getConversationLatestTimestampMs(conversationOrId);

  const next: HiddenConversationsMap = {
    ...existing,
    [convId]: cutoffMs,
  };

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

export function applyHiddenConversationsFilter(
  conversations: Conversation[],
  hiddenMap: HiddenConversationsMap
): Conversation[] {
  const list = Array.isArray(conversations) ? conversations : [];
  if (!hiddenMap || Object.keys(hiddenMap).length === 0) {
    return list;
  }

  const visibleList: Conversation[] = [];

  for (const conv of list) {
    if (!conv) continue;
    const convId = typeof conv.id === 'string' ? conv.id.trim() : '';
    if (!convId || !Object.prototype.hasOwnProperty.call(hiddenMap, convId)) {
      visibleList.push(conv);
      continue;
    }

    const hiddenAtMs = hiddenMap[convId];
    if (typeof hiddenAtMs !== 'number' || !Number.isFinite(hiddenAtMs)) {
      visibleList.push(conv);
      continue;
    }

    const allMessages = Array.isArray(conv.messages) ? conv.messages : [];
    const messagesAfterDeletion = allMessages.filter((msg) => {
      const msgMs = parseTimestampMs(msg?.timestamp);
      return Number.isFinite(msgMs) && msgMs > hiddenAtMs;
    });

    if (messagesAfterDeletion.length > 0) {
      const latestVisibleMsg =
        messagesAfterDeletion[messagesAfterDeletion.length - 1];
      visibleList.push({
        ...conv,
        messages: messagesAfterDeletion,
        lastMessageText: latestVisibleMsg.text || conv.lastMessageText || '',
        lastMessageTime: latestVisibleMsg.timestamp || conv.lastMessageTime,
      });
      continue;
    }

    // Fallback if a conversation has no embedded messages yet but its lastMessageTime is strictly newer than removal
    if (allMessages.length === 0) {
      const lastMsgMs = parseTimestampMs(conv.lastMessageTime);
      if (Number.isFinite(lastMsgMs) && lastMsgMs > hiddenAtMs) {
        visibleList.push(conv);
      }
    }
  }

  return visibleList;
}

export function filterVisibleInboxConversations(
  conversations: Conversation[],
  workspaceId?: string | null
): Conversation[] {
  const hiddenMap = getHiddenConversationsMap(workspaceId);
  return applyHiddenConversationsFilter(conversations, hiddenMap);
}
