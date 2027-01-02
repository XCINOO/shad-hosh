import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getCreatableCategories } from '@/permissions/permissionChecker';
import { APP_CONFIG } from '@/config/app.config';
import { backendMode, repositories } from '@/data/repositories';
import { getApiBaseUrl } from '@/services/api/apiClient';
import { useToast } from './ToastProvider';
import { storageService } from '@/services/storage/storageService';
import {
  completeUpload,
  createUploadSession,
  putToSignedUrl,
} from '@/services/files/fileClient';
import { optimizeImage } from '@/utils/imageOptimize';
import type { UUID } from '@/types/common.types';
import type {
  ChannelCategory,
  Conversation,
  GroupCategory,
  ConversationMember,
  GroupLifecycleStatus,
  Message,
  MessageAttachment,
  MessagePoll,
  MessageReplyPreview,
  NotificationItem,
} from '@/types/messaging.types';
import type { UserProfile } from '@/types/user.types';
import { useAuth } from './AuthProvider';

/** Which notification kinds the user wants to see (in-app only; there is no push service in this build). */
export type NotificationPrefs = Record<NotificationItem['kind'], boolean>;

const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = { message: true, announcement: true, role: true, system: true, education: true };
const PREFS_KEY = 'notification_prefs';

interface MessagesStateEntry {
  items: Message[];
  hasMore: boolean;
  isLoading: boolean;
}

export type NewConversationInput = { title: string; description: string } & (
  | { type: 'group'; groupCategory: GroupCategory }
  | { type: 'channel'; channelCategory: ChannelCategory }
);

/** Live state of one file moving through the Phase 3C upload lifecycle. */
export interface UploadJob {
  localId: string;
  name: string;
  sizeBytes: number;
  kind: 'image' | 'file';
  status: 'queued' | 'uploading' | 'done' | 'error';
  /** 0-100 while status === 'uploading'. */
  progress: number;
  error?: string;
}

interface MessagingContextValue {
  conversations: Conversation[];
  notifications: NotificationItem[];
  schoolUsers: UserProfile[];
  isLoadingConversations: boolean;
  getMessagesState: (conversationId: UUID) => MessagesStateEntry;
  loadConversationMessages: (conversationId: UUID, loadOlder?: boolean) => Promise<void>;
  sendMessage: (
    conversationId: UUID,
    text: string,
    options?: {
      replyTo?: MessageReplyPreview;
      attachments?: MessageAttachment[];
      poll?: MessagePoll;
      clientMessageId?: string;
    },
  ) => Promise<void>;
  editMessage: (conversationId: UUID, messageId: UUID, nextText: string) => Promise<void>;
  deleteMessage: (conversationId: UUID, messageId: UUID) => Promise<void>;
  togglePinMessage: (conversationId: UUID, messageId: UUID) => Promise<void>;
  votePoll: (conversationId: UUID, messageId: UUID, optionId: UUID) => Promise<void>;
  toggleMuteConversation: (conversationId: UUID) => Promise<void>;
  markConversationRead: (conversationId: UUID) => void;
  /** The chat the user is looking at right now (or null). New incoming messages there are acknowledged as read. */
  setViewingConversation: (conversationId: UUID | null) => void;
  updateConversationMeta: (
    conversationId: UUID,
    patch: Partial<Pick<Conversation, 'title' | 'description' | 'avatarColor' | 'avatarUrl'>>,
  ) => Promise<void>;
  setGroupLifecycleStatus: (conversationId: UUID, status: GroupLifecycleStatus) => Promise<void>;
  toggleGroupRestriction: (
    conversationId: UUID,
    field: 'restrictStudentMessages' | 'muteStudents',
  ) => Promise<void>;
  toggleMemberAdmin: (conversationId: UUID, memberUserId: UUID) => Promise<void>;
  toggleMemberMute: (conversationId: UUID, memberUserId: UUID) => Promise<void>;
  addConversationMember: (conversationId: UUID, userProfile: UserProfile) => Promise<void>;
  removeConversationMember: (conversationId: UUID, memberUserId: UUID) => Promise<void>;
  createConversation: (input: NewConversationInput) => Promise<Conversation>;
  startDirectConversation: (peer: UserProfile) => Promise<Conversation>;
  markNotificationRead: (notificationId: UUID) => void;
  markAllNotificationsRead: () => void;
  notificationPrefs: NotificationPrefs;
  setNotificationPref: (kind: NotificationItem['kind'], enabled: boolean) => void;
  /** SSE realtime link state (API mode only; 'offline' in Mock mode). */
  connectionStatus: 'connected' | 'reconnecting' | 'offline';
  /** API mode only: live upload jobs (session → PUT → complete). */
  uploadJobs: UploadJob[];
  /**
   * API mode only: runs the secure upload lifecycle for each file and returns
   * ready-to-attach metadata (id = server file id). Images are optimized
   * client-side unless `preferOriginal` is set (educational originals).
   */
  uploadFiles: (
    conversationId: UUID,
    files: File[],
    opts?: { preferOriginal?: boolean },
  ) => Promise<MessageAttachment[]>;
  /** Aborts an in-flight upload by localId. */
  cancelUpload: (localId: string) => void;
  /** Clears finished/failed upload jobs (composer reset, conversation switch). */
  clearUploadJobs: () => void;
}

const MessagingContext = createContext<MessagingContextValue | null>(null);

const EMPTY_MESSAGES_ENTRY: MessagesStateEntry = {
  items: [],
  hasMore: false,
  isLoading: false,
};

export const MessagingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;
  const [storedConversations, setConversations] = useState<Conversation[]>([]);
  const [allNotifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationPrefs, setPrefs] = useState<NotificationPrefs>(() => ({
    ...DEFAULT_NOTIFICATION_PREFS,
    ...storageService.getItem<Partial<NotificationPrefs>>(PREFS_KEY, {}),
  }));
  const [schoolUsers, setSchoolUsers] = useState<UserProfile[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'reconnecting' | 'offline'>('offline');
  const [messagesByConv, setMessagesByConv] = useState<Record<string, MessagesStateEntry>>({});
  const [uploadJobs, setUploadJobs] = useState<UploadJob[]>([]);
  const uploadAbortRef = useRef<Map<string, AbortController>>(new Map());

  // Refs let callbacks stay referentially stable while still reading the latest state.
  const conversationsRef = useRef<Conversation[]>([]);
  conversationsRef.current = storedConversations;
  const viewingRef = useRef<UUID | null>(null);
  const messagesRef = useRef(messagesByConv);
  messagesRef.current = messagesByConv;
  /** Conversation ids with a page request in flight (guards against duplicate fetches). */
  const inflightRef = useRef<Set<string>>(new Set());
  /** Bumped on every user change so a late response for the previous user is dropped. */
  const generationRef = useRef(0);

  useEffect(() => {
    generationRef.current += 1;
    inflightRef.current.clear();
    if (!user) {
      setConversations([]);
      setNotifications([]);
      setSchoolUsers([]);
      setMessagesByConv({});
      return;
    }

    let cancelled = false;
    setMessagesByConv({});
    setIsLoadingConversations(true);

    Promise.all([
      repositories.messaging.listConversations(user.schoolId, user.id),
      repositories.messaging.listNotifications(user.id),
      // Directory (not the restricted /users list) so students can discover
      // DM peers and group members; it exposes public profile fields only.
      repositories.users.listSchoolDirectory(user.schoolId),
    ])
      .then(([convs, notifs, users]) => {
        if (cancelled) return;
        setConversations(convs);
        setNotifications(notifs);
        setSchoolUsers(users);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof Error && /[\u0600-\u06FF]/.test(error.message) ? error.message : '';
        showToastRef.current(message || 'بارگذاری گفتگوها ناموفق بود. دوباره تلاش کنید.', 'danger');
      })
      .finally(() => {
        if (!cancelled) setIsLoadingConversations(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const notifications = useMemo(
    () => allNotifications.filter((n) => notificationPrefs[n.kind] !== false),
    [allNotifications, notificationPrefs],
  );

  const setNotificationPref = useCallback((kind: NotificationItem['kind'], enabled: boolean) => {
    setPrefs((prev) => {
      const next = { ...prev, [kind]: enabled };
      storageService.setItem(PREFS_KEY, next);
      return next;
    });
  }, []);

  /** Re-reads the caller's conversation list (previews and pins change after an edit or delete). */
  const refreshConversations = useCallback(async () => {
    if (!user) return;
    try {
      setConversations(await repositories.messaging.listConversations(user.schoolId, user.id));
    } catch {
      /* keep the current list; the mutation itself already succeeded */
    }
  }, [user]);

  /** Re-reads notifications (new-message fan-out lands server-side). */
  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      setNotifications(await repositories.messaging.listNotifications(user.id));
    } catch {
      /* keep the current list */
    }
  }, [user]);

  // A direct chat is titled after the other participant, whoever is viewing.
  const conversations = useMemo(
    () =>
      storedConversations.map((c) => {
        const other = c.type === 'direct' ? c.members.find((m) => m.userId !== user?.id) : undefined;
        return other
          ? { ...c, title: other.displayName, avatarColor: other.avatarColor, peerUserId: other.userId }
          : c;
      }),
    [storedConversations, user?.id],
  );

  const getMessagesState = useCallback(
    (conversationId: UUID): MessagesStateEntry =>
      messagesByConv[conversationId] ?? EMPTY_MESSAGES_ENTRY,
    [messagesByConv],
  );

  const loadConversationMessages = useCallback(
    async (conversationId: UUID, loadOlder = false, forceRefresh = false) => {
      const existing = messagesRef.current[conversationId];
      if (inflightRef.current.has(conversationId) || existing?.isLoading) return;
      if (!loadOlder && !forceRefresh && existing && existing.items.length > 0) return;

      const beforeId = loadOlder ? existing?.items[0]?.id : undefined;
      // Without a first loaded message there is nothing "older" to fetch.
      if (loadOlder && !beforeId) return;

      const generation = generationRef.current;
      inflightRef.current.add(conversationId);
      setMessagesByConv((prev) => ({
        ...prev,
        [conversationId]: {
          items: prev[conversationId]?.items ?? [],
          hasMore: prev[conversationId]?.hasMore ?? false,
          isLoading: true,
        },
      }));

      try {
        const page = await repositories.messaging.getMessagesPage(
          conversationId,
          APP_CONFIG.paginationPageSize,
          beforeId,
        );
        if (generation !== generationRef.current) return;

        setMessagesByConv((prev) => {
          const currentItems = prev[conversationId]?.items ?? [];
          let merged: Message[];
          if (loadOlder) {
            merged = [...page.items, ...currentItems];
          } else if (forceRefresh) {
            // Reconcile with the server page: items inside the refreshed
            // window that are absent were deleted remotely; items newer than
            // the page (sent during the fetch) and older pages are kept.
            const pageStart = page.items[0]?.createdAt;
            const pageEnd = page.items[page.items.length - 1]?.createdAt;
            const loadedIds = new Set(page.items.map((m) => m.id));
            merged = [
              ...page.items,
              ...currentItems.filter((m) => {
                if (loadedIds.has(m.id)) return false;
                if (pageStart && pageEnd && m.createdAt >= pageStart && m.createdAt <= pageEnd) {
                  return false;
                }
                return true;
              }),
            ];
          } else {
            // Keep anything sent while this page was loading.
            const loadedIds = new Set(page.items.map((m) => m.id));
            merged = [...page.items, ...currentItems.filter((m) => !loadedIds.has(m.id))];
          }
          return {
            ...prev,
            [conversationId]: { items: merged, hasMore: page.hasMore, isLoading: false },
          };
        });
      } catch (error) {
        // Never leave the thread stuck on a spinner (and blocked from retrying).
        if (generation === generationRef.current) {
          setMessagesByConv((prev) => {
            const current = prev[conversationId];
            if (!current) return prev;
            return { ...prev, [conversationId]: { ...current, isLoading: false } };
          });
        }
        throw error;
      } finally {
        inflightRef.current.delete(conversationId);
      }
    },
    [],
  );

  /**
   * Phase 3B realtime: force-reload the latest page of an OPEN conversation.
   * Events arriving mid-flight mark the conversation dirty so the freshest
   * state is fetched once more — no message is dropped.
   */
  const realtimeDirtyRef = useRef<Set<string>>(new Set());
  const refreshMessages = useCallback(
    async (conversationId: UUID) => {
      if (inflightRef.current.has(conversationId)) {
        realtimeDirtyRef.current.add(conversationId);
        return;
      }
      do {
        realtimeDirtyRef.current.delete(conversationId);
        await loadConversationMessages(conversationId, false, true);
      } while (realtimeDirtyRef.current.has(conversationId));
    },
    [loadConversationMessages],
  );

  // Realtime relay (API mode only): the backend streams versioned events for
  // the caller's conversations over SSE. Events are wake-up signals only —
  // every update is reconciled through the REST API (Postgres = source of
  // truth). Mock mode has no server, so nothing connects there.
  useEffect(() => {
    if (backendMode !== 'api' || !user) {
      setConnectionStatus('offline');
      return;
    }
    const base = getApiBaseUrl();
    if (!base) {
      setConnectionStatus('offline');
      return;
    }

    let closed = false;
    let source: EventSource | null = null;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let conversationsRefreshTimer: ReturnType<typeof setTimeout> | undefined;
    let notificationsRefreshTimer: ReturnType<typeof setTimeout> | undefined;
    let hadConnection = false;
    setConnectionStatus('reconnecting');

    // Coalesce bursts of realtime events into one list refresh per window.
    // The open conversation's message history remains independently reconciled.
    const scheduleConversationsRefresh = () => {
      if (conversationsRefreshTimer) clearTimeout(conversationsRefreshTimer);
      conversationsRefreshTimer = setTimeout(() => {
        conversationsRefreshTimer = undefined;
        void refreshConversations();
      }, 120);
    };

    const scheduleNotificationsRefresh = () => {
      if (notificationsRefreshTimer) clearTimeout(notificationsRefreshTimer);
      notificationsRefreshTimer = setTimeout(() => {
        notificationsRefreshTimer = undefined;
        void refreshNotifications();
      }, 350);
    };

    const refetchOpenConversation = (conversationId: string | undefined) => {
      // Only conversations the user actually opened are re-fetched; the rest
      // are covered by the conversation-list refresh (preview + unread).
      if (conversationId && messagesRef.current[conversationId]) {
        void refreshMessages(conversationId as UUID);
      }
    };

    /** Message arrived in the chat that is on screen: tell the server it was read (read receipts). */
    const acknowledgeIfViewing = (conversationId: string | undefined) => {
      if (!conversationId || viewingRef.current !== conversationId) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void repositories.messaging
        .markRead(conversationId as UUID)
        .then(() => scheduleConversationsRefresh())
        .catch(() => undefined);
    };

    const scheduleReconnect = () => {
      if (closed) return;
      setConnectionStatus('reconnecting');
      // Bounded exponential backoff with jitter: 1s,2s,4s… capped at 30s,
      // randomized ±50% so many clients do not retry in lockstep.
      const backoff = Math.min(30_000, 1_000 * 2 ** attempt);
      attempt += 1;
      reconnectTimer = setTimeout(connect, Math.round(backoff * (0.5 + Math.random())));
    };

    /** Drops the current stream and re-subscribes immediately (membership changed). */
    const forceReconnect = () => {
      if (closed) return;
      source?.close();
      source = null;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }
      attempt = 0;
      scheduleReconnect();
    };

    const connect = () => {
      if (closed) return;
      // One EventSource at a time — the previous one is always closed before
      // a reconnect is scheduled, so subscriptions can never duplicate.
      source = new EventSource(`${base}/conversations/events`, { withCredentials: true });

      source.onopen = () => {
        if (closed) return;
        attempt = 0;
        setConnectionStatus('connected');
        if (hadConnection) {
          // Reconnect after a drop: recover anything missed while offline —
          // events are notifications only, REST is the source of truth.
          void refreshConversations();
          void refreshNotifications();
          for (const convId of Object.keys(messagesRef.current)) {
            void refreshMessages(convId as UUID);
          }
        }
        hadConnection = true;
      };

      source.onmessage = (msg) => {
        if (closed) return;
        let event: {
          type?: string;
          conversationId?: string;
          payload?: {
            messageId?: string;
            profileId?: string;
            message?: {
              id: string;
              conversationId: string;
              senderId: string;
              senderName: string;
              senderRole: string;
              text: string;
              createdAt: string;
              editedAt?: string;
              status: 'sent' | 'read';
              readBy?: string[];
              replyTo?: MessageReplyPreview;
              attachments?: Array<{
                fileId: string;
                kind: 'image' | 'document' | 'video';
                name: string;
                mimeType: string;
                sizeBytes: number;
                hasThumbnail?: boolean;
              }>;
              poll?: MessagePoll;
              isPinned?: boolean;
              isSystemEvent?: boolean;
            };
          } | null;
        };
        try {
          event = JSON.parse(msg.data) as typeof event;
        } catch {
          return;
        }
        switch (event.type) {
          case 'message.created': {
            scheduleConversationsRefresh();
            scheduleNotificationsRefresh();
            const conversationId = event.conversationId;
            const dto = event.payload?.message;
            if (conversationId && dto && messagesRef.current[conversationId]) {
              // The server already authorized, persisted and mapped this message.
              // Insert it directly instead of issuing another REST history request.
              const incoming: Message = {
                ...dto,
                senderRole: dto.senderRole as Message['senderRole'],
                attachments: dto.attachments?.map((attachment) => ({
                  id: attachment.fileId,
                  kind: attachment.kind === 'image' ? 'image' : 'file',
                  name: attachment.name,
                  mimeType: attachment.mimeType,
                  sizeBytes: attachment.sizeBytes,
                  hasThumbnail: attachment.hasThumbnail,
                })),
              };
              setMessagesByConv((prev) => {
                const current = prev[conversationId];
                if (!current) return prev;
                const byId = new Map(current.items.map((item) => [item.id, item]));
                byId.set(incoming.id, incoming);
                return {
                  ...prev,
                  [conversationId]: {
                    ...current,
                    items: [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
                  },
                };
              });
            } else {
              // Compatibility fallback for older event payloads or unopened chats.
              refetchOpenConversation(conversationId);
            }
            acknowledgeIfViewing(conversationId);
            break;
          }
          case 'message.updated':
            scheduleConversationsRefresh();
            refetchOpenConversation(event.conversationId);
            break;
          case 'message.deleted': {
            const messageId = event.payload?.messageId;
            if (messageId) {
              setMessagesByConv((prev) => {
                let changed = false;
                const next: Record<string, MessagesStateEntry> = {};
                for (const [cid, entry] of Object.entries(prev)) {
                  const items = entry.items.filter((m) => m.id !== messageId);
                  if (items.length !== entry.items.length) changed = true;
                  next[cid] = { ...entry, items };
                }
                return changed ? next : prev;
              });
            }
            scheduleConversationsRefresh();
            break;
          }
          case 'conversation.updated':
            scheduleConversationsRefresh();
            break;
          case 'conversation.members_changed': {
            scheduleConversationsRefresh();
            // If OUR membership changed, re-subscribe so the server-side
            // conversation snapshot includes/excludes it immediately.
            const p = event.payload as
              | { added?: string[]; removed?: string[]; updated?: string[]; memberIds?: string[] }
              | null
              | undefined;
            const mine =
              p &&
              [p.added, p.removed, p.updated].some(
                (ids) => Array.isArray(ids) && ids.includes(user.id),
              );
            if (mine) forceReconnect();
            break;
          }
          case 'read.updated':
            if (event.payload?.profileId === user.id) {
              // Our own read position moved on another device: update badges.
              scheduleConversationsRefresh();
            } else {
              // Someone else read this chat: re-fetch so our messages get their read ticks.
              refetchOpenConversation(event.conversationId);
            }
            break;
          default:
            break;
        }
      };

      source.onerror = () => {
        if (closed) return;
        source?.close();
        source = null;
        scheduleReconnect();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (conversationsRefreshTimer) clearTimeout(conversationsRefreshTimer);
      if (notificationsRefreshTimer) clearTimeout(notificationsRefreshTimer);
      source?.close();
      source = null;
    };
  }, [user?.id, backendMode, refreshConversations, refreshMessages, refreshNotifications]);

  const sendMessage = useCallback(
    async (
      conversationId: UUID,
      text: string,
      options?: {
        replyTo?: MessageReplyPreview;
        attachments?: MessageAttachment[];
        poll?: MessagePoll;
        /** Stable idempotency key — reuse across retries of the same draft. */
        clientMessageId?: string;
      },
    ) => {
      if (!user) return;
      const draft: Message = {
        id: options?.clientMessageId ?? `msg-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
        conversationId,
        senderId: user.id,
        senderName: user.displayName,
        senderRole: user.role,
        text: text.trim(),
        createdAt: new Date().toISOString(),
        status: 'sent',
        replyTo: options?.replyTo,
        attachments: options?.attachments,
        poll: options?.poll,
      };

      // Optimistic UI: render the draft immediately instead of making the
      // sender wait for the full API/database round trip.
      setMessagesByConv((prev) => {
        const current = prev[conversationId] ?? EMPTY_MESSAGES_ENTRY;
        return {
          ...prev,
          [conversationId]: {
            ...current,
            items: [...current.items.filter((m) => m.id !== draft.id), draft],
          },
        };
      });
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  lastMessagePreview: draft.text || 'پیوست ارسال شد',
                  lastMessageAt: draft.createdAt,
                  unreadCount: 0,
                }
              : c,
          )
          .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)),
      );

      try {
        // The server copy is authoritative (server id and sender identity).
        const newMessage = (await repositories.messaging.saveMessage(draft)) ?? draft;
        setMessagesByConv((prev) => {
          const current = prev[conversationId] ?? EMPTY_MESSAGES_ENTRY;
          const withoutDraft = current.items.filter((m) => m.id !== draft.id);
          // Realtime may have refreshed the server row before this POST
          // resolves. Avoid inserting that same row a second time.
          const alreadyPresent = withoutDraft.some((m) => m.id === newMessage.id);
          return {
            ...prev,
            [conversationId]: {
              ...current,
              items: alreadyPresent ? withoutDraft : [...withoutDraft, newMessage],
            },
          };
        });
        setConversations((prev) =>
          prev
            .map((c) =>
              c.id === conversationId
                ? {
                    ...c,
                    lastMessagePreview: newMessage.text || 'پیوست ارسال شد',
                    lastMessageAt: newMessage.createdAt,
                    unreadCount: 0,
                  }
                : c,
            )
            .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt)),
        );
      } catch (error) {
        // Do not leave a phantom message in the timeline when the API rejects it.
        setMessagesByConv((prev) => {
          const current = prev[conversationId] ?? EMPTY_MESSAGES_ENTRY;
          return {
            ...prev,
            [conversationId]: {
              ...current,
              items: current.items.filter((m) => m.id !== draft.id),
            },
          };
        });
        void refreshConversations();
        throw error;
      }
    },
    [user, refreshConversations],
  );

  const editMessage = useCallback(
    async (conversationId: UUID, messageId: UUID, nextText: string) => {
      const updated = await repositories.messaging.updateMessage(
        conversationId,
        messageId,
        nextText.trim(),
      );
      setMessagesByConv((prev) => {
        const current = prev[conversationId] ?? EMPTY_MESSAGES_ENTRY;
        return {
          ...prev,
          [conversationId]: {
            ...current,
            items: current.items.map((m) => (m.id === messageId ? updated : m)),
          },
        };
      });
      void refreshConversations();
    },
    [refreshConversations],
  );

  const deleteMessage = useCallback(async (conversationId: UUID, messageId: UUID) => {
    await repositories.messaging.deleteMessage(conversationId, messageId);
    void refreshConversations();
    setMessagesByConv((prev) => {
      const current = prev[conversationId] ?? EMPTY_MESSAGES_ENTRY;
      return {
        ...prev,
        [conversationId]: {
          ...current,
          items: current.items.filter((m) => m.id !== messageId),
        },
      };
    });
  }, [refreshConversations]);

  const togglePinMessage = useCallback(
    async (conversationId: UUID, messageId: UUID) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const nextPinnedId = conv.pinnedMessageId === messageId ? undefined : messageId;
      const updated = await repositories.messaging.updateConversation(conversationId, {
        pinnedMessageId: nextPinnedId,
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
      setMessagesByConv((prev) => {
        const current = prev[conversationId];
        if (!current) return prev;
        return {
          ...prev,
          [conversationId]: {
            ...current,
            items: current.items.map((m) => ({
              ...m,
              isPinned: m.id === nextPinnedId,
            })),
          },
        };
      });
    },
    [conversations],
  );

  const votePoll = useCallback(
    async (conversationId: UUID, messageId: UUID, optionId: UUID) => {
      const updated = await repositories.messaging.votePoll(conversationId, messageId, optionId);
      setMessagesByConv((prev) => {
        const current = prev[conversationId];
        if (!current) return prev;
        const items = current.items.map((m) => (m.id === messageId ? updated : m));
        return { ...prev, [conversationId]: { ...current, items } };
      });
    },
    [],
  );

  const toggleMuteConversation = useCallback(
    async (conversationId: UUID) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const updated = await repositories.messaging.updateConversation(conversationId, {
        isMutedByMe: !conv.isMutedByMe,
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [conversations],
  );

  const setViewingConversation = useCallback((conversationId: UUID | null) => {
    viewingRef.current = conversationId;
  }, []);

  // Returning to the tab: whatever arrived while it was hidden is now being seen.
  useEffect(() => {
    if (!user) return;
    const onVisible = () => {
      const id = viewingRef.current;
      if (document.visibilityState !== 'visible' || !id) return;
      if (!conversationsRef.current.some((c) => c.id === id && c.unreadCount > 0)) return;
      repositories.messaging.markRead(id).then(() => refreshConversations()).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user, refreshConversations]);

  const markConversationRead = useCallback((conversationId: UUID) => {
    // Nothing unread -> no state change and no storage write. Returning a fresh array here
    // used to re-render every consumer and re-trigger the effect that calls this function.
    const hasUnread = conversationsRef.current.some(
      (c) => c.id === conversationId && c.unreadCount > 0,
    );
    if (!hasUnread) return;
    repositories.messaging.markRead(conversationId).catch(() => undefined);
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId && c.unreadCount > 0 ? { ...c, unreadCount: 0 } : c)),
    );
  }, []);

  const updateConversationMeta = useCallback(
    async (
      conversationId: UUID,
      patch: Partial<Pick<Conversation, 'title' | 'description' | 'avatarColor' | 'avatarUrl'>>,
    ) => {
      const updated = await repositories.messaging.updateConversation(conversationId, patch);
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [],
  );

  const setGroupLifecycleStatus = useCallback(
    async (conversationId: UUID, status: GroupLifecycleStatus) => {
      const updated = await repositories.messaging.updateConversation(conversationId, {
        groupStatus: status,
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [],
  );

  const toggleGroupRestriction = useCallback(
    async (conversationId: UUID, field: 'restrictStudentMessages' | 'muteStudents') => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const updated = await repositories.messaging.updateConversation(conversationId, {
        [field]: !conv[field],
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [conversations],
  );

  const toggleMemberAdmin = useCallback(
    async (conversationId: UUID, memberUserId: UUID) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const nextMembers = conv.members.map((m) =>
        m.userId === memberUserId ? { ...m, isAdmin: !m.isAdmin } : m,
      );
      const nextManagers = nextMembers.filter((m) => m.isAdmin).map((m) => m.userId);
      const updated = await repositories.messaging.updateConversation(conversationId, {
        members: nextMembers,
        assignedManagerIds: nextManagers,
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [conversations],
  );

  const toggleMemberMute = useCallback(
    async (conversationId: UUID, memberUserId: UUID) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const nextMembers = conv.members.map((m) =>
        m.userId === memberUserId ? { ...m, isMuted: !m.isMuted } : m,
      );
      const updated = await repositories.messaging.updateConversation(conversationId, {
        members: nextMembers,
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [conversations],
  );

  const addConversationMember = useCallback(
    async (conversationId: UUID, userProfile: UserProfile) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      if (conv.members.some((m) => m.userId === userProfile.id)) return;
      const newMember: ConversationMember = {
        userId: userProfile.id,
        displayName: userProfile.displayName,
        username: userProfile.username,
        role: userProfile.role,
        avatarColor: userProfile.avatarColor,
        isAdmin: false,
        isMuted: false,
        joinedAt: new Date().toISOString(),
      };
      const updated = await repositories.messaging.updateConversation(conversationId, {
        members: [...conv.members, newMember],
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [conversations],
  );

  const removeConversationMember = useCallback(
    async (conversationId: UUID, memberUserId: UUID) => {
      const conv = conversations.find((c) => c.id === conversationId);
      if (!conv) return;
      const nextMembers = conv.members.filter((m) => m.userId !== memberUserId);
      const nextManagers = conv.assignedManagerIds.filter((id) => id !== memberUserId);
      const updated = await repositories.messaging.updateConversation(conversationId, {
        members: nextMembers,
        assignedManagerIds: nextManagers,
      });
      setConversations((prev) => prev.map((c) => (c.id === conversationId ? updated : c)));
    },
    [conversations],
  );

  const startDirectConversation = useCallback(
    async (peer: UserProfile) => {
      const existing = conversations.find(
        (c) => c.type === 'direct' && c.peerUserId === peer.id,
      );
      if (existing) return existing;
      if (!user || peer.id === user.id) throw new Error('امکان شروع این گفتگو وجود ندارد.');

      const created: Conversation = {
        id: `conv-dm-${peer.id.slice(-6)}-${Date.now()}`,
        type: 'direct',
        schoolId: peer.schoolId,
        title: peer.displayName,
        description: peer.subject || peer.gradeLevel || 'گفتگوی مستقیم',
        avatarColor: peer.avatarColor,
        isMutedByMe: false,
        unreadCount: 0,
        lastMessagePreview: 'گفتگوی جدید آغاز شد',
        lastMessageAt: new Date().toISOString(),
        assignedManagerIds: [],
        peerUserId: peer.id,
        members: [
          {
            userId: peer.id,
            displayName: peer.displayName,
            username: peer.username,
            role: peer.role,
            avatarColor: peer.avatarColor,
            isAdmin: false,
            isMuted: false,
            joinedAt: new Date().toISOString(),
          },
          {
            userId: user.id,
            displayName: user.displayName,
            username: user.username,
            role: user.role,
            avatarColor: user.avatarColor,
            isAdmin: false,
            isMuted: false,
            joinedAt: new Date().toISOString(),
          },
        ],
      };

      const stored = await repositories.messaging.createConversation(created);
      const result: Conversation = { ...stored, title: peer.displayName, avatarColor: peer.avatarColor, peerUserId: peer.id };
      setConversations((prev) => (prev.some((c) => c.id === result.id) ? prev : [result, ...prev]));
      return result;
    },
    [conversations, user],
  );

  const createConversation = useCallback(
    async (input: NewConversationInput) => {
      if (!user || !getCreatableCategories(user, input.type).length) {
        throw new Error('اجازه ایجاد ندارید.');
      }
      const now = new Date().toISOString();
      const created = await repositories.messaging.createConversation({
        ...input,
        id: `conv-${input.type}-${Date.now()}`,
        schoolId: user.schoolId,
        avatarColor: user.avatarColor,
        groupStatus: input.type === 'group' ? 'active' : undefined,
        isMutedByMe: false,
        unreadCount: 0,
        lastMessagePreview: input.type === 'group' ? 'گروه ایجاد شد' : 'کانال ایجاد شد',
        lastMessageAt: now,
        assignedManagerIds: [user.id],
        members: [
          {
            userId: user.id,
            displayName: user.displayName,
            username: user.username,
            role: user.role,
            avatarColor: user.avatarColor,
            isAdmin: true,
            isMuted: false,
            joinedAt: now,
          },
        ],
      });
      setConversations((prev) => [created, ...prev]);
      return created;
    },
    [user],
  );

  const markNotificationRead = useCallback((notificationId: UUID) => {
    void repositories.messaging.markNotificationRead(notificationId);
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n)),
    );
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    void repositories.messaging.markAllNotificationsRead();
    setNotifications((prev) => (prev.some((n) => !n.isRead) ? prev.map((n) => ({ ...n, isRead: true })) : prev));
  }, []);

  // ---- Phase 3C uploads (API mode only) ------------------------------------

  const patchUploadJob = useCallback((localId: string, patch: Partial<UploadJob>) => {
    setUploadJobs((prev) => prev.map((j) => (j.localId === localId ? { ...j, ...patch } : j)));
  }, []);

  const cancelUpload = useCallback((localId: string) => {
    uploadAbortRef.current.get(localId)?.abort();
  }, []);

  const clearUploadJobs = useCallback(() => setUploadJobs([]), []);

  const uploadFiles = useCallback(
    async (
      conversationId: UUID,
      files: File[],
      opts?: { preferOriginal?: boolean },
    ): Promise<MessageAttachment[]> => {
      if (backendMode !== 'api') {
        throw new Error('آپلود فایل فقط در حالت اتصال به سرور در دسترس است.');
      }
      const results: MessageAttachment[] = [];
      const failures: string[] = [];

      for (const file of files) {
        const localId = `upl-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
        const controller = new AbortController();
        uploadAbortRef.current.set(localId, controller);
        const isImage = file.type.startsWith('image/') && file.type !== 'image/svg+xml';
        setUploadJobs((prev) => [
          ...prev.filter((j) => j.localId !== localId),
          {
            localId, name: file.name, sizeBytes: file.size,
            kind: isImage ? 'image' : 'file', status: 'queued', progress: 0,
          },
        ]);

        try {
          // Client-side optimization: resize >2048px, WebP q80, aspect kept.
          // `preferOriginal` skips this entirely — educational originals
          // (screenshots, scans, handwritten work) are never silently degraded.
          let blob: Blob = file;
          let filename = file.name;
          let mimeType = file.type || 'application/octet-stream';
          let thumbBlob: Blob | undefined;
          let thumbMime: string | undefined;
          let width: number | undefined;
          let height: number | undefined;
          if (isImage && !opts?.preferOriginal) {
            const optimized = await optimizeImage(file);
            if (optimized) {
              // Only swap in the re-encoded bytes when optimization actually
              // helped — a small image that gains nothing is uploaded
              // verbatim so educational originals are never silently degraded.
              if (optimized.transformed) {
                blob = optimized.blob;
                mimeType = optimized.mimeType;
                filename = file.name.replace(/\.[a-z0-9]+$/i, `.${optimized.extension}`);
              }
              // The thumbnail is preview-only (never replaces the original),
              // so it is uploaded whenever one was generated.
              thumbBlob = optimized.thumbnail;
              thumbMime = optimized.thumbnail ? optimized.mimeType : undefined;
              width = optimized.width;
              height = optimized.height;
            }
          }

          patchUploadJob(localId, { status: 'uploading', progress: 0 });
          const session = await createUploadSession({
            conversationId,
            filename,
            mimeType,
            sizeBytes: blob.size,
            ...(thumbBlob && thumbMime
              ? { thumbnail: { mimeType: thumbMime, sizeBytes: thumbBlob.size } }
              : {}),
          });
          const putResult = await putToSignedUrl(session.upload, blob, {
            signal: controller.signal,
            onProgress: (p) => patchUploadJob(localId, { progress: p }),
          });
          // Thumbnail goes through the same authorized, size-capped endpoint.
          if (session.thumbnailUpload && thumbBlob) {
            await putToSignedUrl(session.thumbnailUpload, thumbBlob, {
              signal: controller.signal,
            });
          }
          await completeUpload(session.file.id, {
            width, height, attemptId: putResult.attemptId,
          });
          patchUploadJob(localId, { status: 'done', progress: 100 });

          results.push({
            id: session.file.id,
            kind: isImage ? 'image' : 'file',
            name: session.file.name,
            sizeBytes: session.file.sizeBytes,
            mimeType: session.file.mimeType,
            // No previewUrl: ApiAttachment resolves signed URLs on demand and
            // a blob: object URL here would leak for the session's lifetime.
          });
        } catch (err) {
          const cancelled = controller.signal.aborted;
          patchUploadJob(localId, {
            status: 'error',
            progress: 0,
            error: cancelled ? 'لغو شد' : err instanceof Error ? err.message : 'آپلود ناموفق بود.',
          });
          failures.push(file.name);
        } finally {
          uploadAbortRef.current.delete(localId);
        }
      }

      if (failures.length > 0) {
        throw new Error(
          results.length === 0
            ? 'آپلود فایل‌ها ناموفق بود.'
            : `برخی فایل‌ها آپلود نشدند: ${failures.join('، ')}`,
        );
      }
      return results;
    },
    [patchUploadJob],
  );

  const value = useMemo<MessagingContextValue>(
    () => ({
      conversations,
      notifications,
      schoolUsers,
      isLoadingConversations,
      getMessagesState,
      loadConversationMessages,
      sendMessage,
      editMessage,
      deleteMessage,
      togglePinMessage,
      votePoll,
      toggleMuteConversation,
      markConversationRead,
      setViewingConversation,
      updateConversationMeta,
      setGroupLifecycleStatus,
      toggleGroupRestriction,
      toggleMemberAdmin,
      toggleMemberMute,
      addConversationMember,
      removeConversationMember,
      createConversation,
      startDirectConversation,
      markNotificationRead,
      markAllNotificationsRead,
      notificationPrefs,
      setNotificationPref,
      connectionStatus,
      uploadJobs,
      uploadFiles,
      cancelUpload,
      clearUploadJobs,
    }),
    [
      conversations,
      notifications,
      schoolUsers,
      isLoadingConversations,
      connectionStatus,
      getMessagesState,
      loadConversationMessages,
      sendMessage,
      editMessage,
      deleteMessage,
      togglePinMessage,
      votePoll,
      toggleMuteConversation,
      markConversationRead,
      setViewingConversation,
      updateConversationMeta,
      setGroupLifecycleStatus,
      toggleGroupRestriction,
      toggleMemberAdmin,
      toggleMemberMute,
      addConversationMember,
      removeConversationMember,
      createConversation,
      startDirectConversation,
      markNotificationRead,
      markAllNotificationsRead,
      notificationPrefs,
      setNotificationPref,
      connectionStatus,
      uploadJobs,
      uploadFiles,
      cancelUpload,
      clearUploadJobs,
    ],
  );

  return <MessagingContext.Provider value={value}>{children}</MessagingContext.Provider>;
};

export function useMessaging(): MessagingContextValue {
  const ctx = useContext(MessagingContext);
  if (!ctx) throw new Error('useMessaging must be used within MessagingProvider');
  return ctx;
}
