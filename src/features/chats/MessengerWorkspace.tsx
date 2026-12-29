import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BarChart2,
  BellOff,
  Bot,
  Image as ImageIcon,
  Info,
  ListChecks,
  Lock,
  MessageCircle,
  Paperclip,
  Pin,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { useAIAssistant } from '@/app/providers/AIAssistantProvider';
import { useMessaging } from '@/app/providers/MessagingProvider';
import { useToast } from '@/app/providers/ToastProvider';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadingState } from '@/components/common/LoadingState';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { PollCreateModal } from '@/features/groups/PollCreateModal';
import { ROUTES } from '@/config/app.config';
import { backendMode } from '@/data/repositories';
import { useMediaPicker } from '@/hooks/useMediaPicker';
import { useMobileBackNavigation } from '@/hooks/useMobileBackNavigation';
import { hasPermission } from '@/permissions/permissionChecker';
import type {
  ConversationType,
  Message,
  MessageAttachment,
  MessagePoll,
} from '@/types/messaging.types';
import type { AIForwardedMessage } from '@/services/ai/types';
import type { PermissionCheckContext } from '@/types/permission.types';
import { normalizeSearch, toPersianDigits } from '@/utils/format';
import { ConversationInfoPanel } from './ConversationInfoPanel';
import { ConversationList } from './ConversationList';
import { MessageBubble } from './MessageBubble';
import { AIThread, AI_THREAD_ID } from './AIThread';
import { PeerProfileDialog } from '@/features/profile/PeerProfileDialog';
import { ForwardToAIModal } from './ForwardToAIModal';
import { getCreatableCategories } from '@/permissions/permissionChecker';
import { CreateConversationModal } from './CreateConversationModal';
import './Messenger.css';

interface MessengerWorkspaceProps {
  mode: ConversationType;
  title: string;
}

export const MessengerWorkspace: React.FC<MessengerWorkspaceProps> = ({ mode, title }) => {
  const { user } = useAuth();
  const {
    conversations,
    isLoadingConversations,
    getMessagesState,
    loadConversationMessages,
    sendMessage,
    uploadFiles,
    uploadJobs,
    cancelUpload,
    clearUploadJobs,
    editMessage,
    deleteMessage,
    togglePinMessage,
    votePoll,
    toggleMuteConversation,
    markConversationRead,
    setViewingConversation,
    startDirectConversation,
  } = useMessaging();
  const { showToast } = useToast();
  const { stageForward } = useAIAssistant();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const selectedId = searchParams.get('id') ?? undefined;
  /** «معلم هوشمند» is a native thread inside the direct-message workspace. */
  const isAIThread = mode === 'direct' && selectedId === AI_THREAD_ID;
  const [listQuery, setListQuery] = useState('');
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  const [draftText, setDraftText] = useState('');
  const [replyTarget, setReplyTarget] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<MessageAttachment[]>([]);
  /** API mode: raw files waiting for the secure upload lifecycle on send. */
  const [pendingFiles, setPendingFiles] = useState<
    { localId: string; file: File; previewUrl?: string }[]
  >([]);
  /** API mode: send image originals untouched (educational content safety). */
  const [sendOriginalImages, setSendOriginalImages] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Message | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | undefined>();
  /** Forward-to-AI selection mode: pick messages, review, then send to «معلم هوشمند». */
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<ReadonlySet<string>>(new Set());
  const [forwardModalOpen, setForwardModalOpen] = useState(false);

  const threadRef = useRef<HTMLDivElement | null>(null);
  const scrolledForRef = useRef<string | undefined>(undefined);
  const sendingRef = useRef(false);
  const highlightTimerRef = useRef<number | undefined>(undefined);
  /** Unsent text per conversation, so a draft is neither lost nor leaked into another chat. */
  const draftsRef = useRef<Record<string, string>>({});
  const prevActiveIdRef = useRef<string | undefined>(undefined);
  const draftTextRef = useRef('');
  /** Stable idempotency key for the current draft — survives send retries. */
  const clientMsgIdRef = useRef<string | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const editingRef = useRef<Message | null>(null);

  const filteredConversations = useMemo(() => {
    const q = normalizeSearch(listQuery);
    return conversations.filter((c) => {
      if (c.type !== mode) return false;
      if (!q) return true;
      return (
        normalizeSearch(c.title).includes(q) ||
        normalizeSearch(c.lastMessagePreview).includes(q)
      );
    });
  }, [conversations, mode, listQuery]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId && c.type === mode) ?? null,
    [conversations, selectedId, mode],
  );

  const activeId = activeConversation?.id;

  /** Header tap: direct chat -> the peer's profile; group/channel -> members & info panel. */
  const handleOpenHeaderProfile = () => {
    if (!activeConversation) return;
    if (activeConversation.type === 'direct') {
      const peer =
        activeConversation.peerUserId ??
        activeConversation.members.find((m) => m.userId !== user?.id)?.userId;
      if (peer) setProfileUserId(peer);
    } else {
      setInfoOpen(true);
    }
  };

  // userId -> name, for the "read by" tooltip on own messages.
  const memberNames = useMemo(
    () => Object.fromEntries((activeConversation?.members ?? []).map((m) => [m.userId, m.displayName])),
    [activeConversation?.members],
  );

  // Load messages & mark read when the *selected conversation* changes (keyed by id: depending on the
  // whole object re-fired this on every unrelated state update).
  useEffect(() => {
    if (!activeId) return;
    void loadConversationMessages(activeId);
    markConversationRead(activeId);
  }, [activeId, loadConversationMessages, markConversationRead]);

  // Tell the provider which chat is on screen so new messages there are acknowledged as read.
  useEffect(() => {
    setViewingConversation(activeId ?? null);
    return () => setViewingConversation(null);
  }, [activeId, setViewingConversation]);

  const messagesState = activeConversation
    ? getMessagesState(activeConversation.id)
    : { items: [], hasMore: false, isLoading: false };

  const visibleMessages = useMemo(() => {
    const q = normalizeSearch(threadSearchQuery);
    if (!q) return messagesState.items;
    return messagesState.items.filter(
      (m) =>
        normalizeSearch(m.text).includes(q) ||
        normalizeSearch(m.senderName).includes(q),
    );
  }, [messagesState.items, threadSearchQuery]);

  const pinnedMessage = useMemo(
    () =>
      activeConversation?.pinnedMessageId
        ? messagesState.items.find((m) => m.id === activeConversation.pinnedMessageId)
        : undefined,
    [activeConversation?.pinnedMessageId, messagesState.items],
  );

  const handleBackToList = useCallback(() => {
    setInfoOpen(false);
    setSearchParams({});
  }, [setSearchParams]);

  useMobileBackNavigation(Boolean(activeConversation) || isAIThread, handleBackToList);

  draftTextRef.current = draftText;
  editingRef.current = editingMessage;

  // Composer / panel state belongs to one conversation. Without this, an edit or reply started in
  // chat A survived a switch to chat B and was then sent (or edited) against the wrong conversation.
  useEffect(() => {
    const prev = prevActiveIdRef.current;
    if (prev === activeId) return;
    if (prev && !editingRef.current) draftsRef.current[prev] = draftTextRef.current;
    prevActiveIdRef.current = activeId;
    setDraftText(activeId ? (draftsRef.current[activeId] ?? '') : '');
    setReplyTarget(null);
    setEditingMessage(null);
    setPendingAttachments([]);
    setPendingFiles((prev) => {
      for (const p of prev) if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      return [];
    });
    clearUploadJobs();
    clientMsgIdRef.current = null;
    setInfoOpen(false);
    setThreadSearchOpen(false);
    setThreadSearchQuery('');
    setHighlightedMsgId(undefined);
    setSelectionMode(false);
    setSelectedMsgIds(new Set());
    setForwardModalOpen(false);
  }, [activeId]);

  useEffect(() => () => window.clearTimeout(highlightTimerRef.current), []);

  // Open a thread on its latest message and follow new messages (not when older ones are prepended).
  const lastMessageId = messagesState.items[messagesState.items.length - 1]?.id;
  // Grow the composer with its content (CSS caps it at max-height, then it scrolls).
  useLayoutEffect(() => {
    const el = composerInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + (el.offsetHeight - el.clientHeight)}px`;
  }, [draftText]);

  useLayoutEffect(() => {
    const el = threadRef.current;
    if (!el || !activeId || !lastMessageId) return;
    const isFirstScroll = scrolledForRef.current !== activeId;
    scrolledForRef.current = activeId;
    el.scrollTo({ top: el.scrollHeight, behavior: isFirstScroll ? 'auto' : 'smooth' });
  }, [activeId, lastMessageId]);

  const currentMemberRecord = activeConversation?.members.find((m) => m.userId === user?.id);
  const isMemberMuted =
    Boolean(currentMemberRecord?.isMuted) ||
    Boolean(activeConversation?.muteStudents && user?.role === 'student');

  const permContext: PermissionCheckContext = activeConversation
    ? {
        conversationId: activeConversation.id,
        conversationType: activeConversation.type,
        groupCategory: activeConversation.groupCategory,
        channelCategory: activeConversation.channelCategory,
        assignedManagerIds: activeConversation.assignedManagerIds,
        groupStatus: activeConversation.groupStatus,
        restrictStudentMessages: activeConversation.restrictStudentMessages,
        isMemberMuted,
      }
    : {};

  const canSendMessage = activeConversation
    ? hasPermission(user, 'send_message', permContext)
    : false;
  const canCreatePoll =
    activeConversation?.type === 'group' &&
    hasPermission(user, 'create_poll', permContext) &&
    activeConversation.groupStatus === 'active';
  // In a private chat either participant may pin; groups and channels follow the role permissions.
  const canPinMessage = activeConversation
    ? activeConversation.type === 'direct' || hasPermission(user, 'pin_message', permContext)
    : false;
  const canModerateGroup = activeConversation
    ? activeConversation.type === 'group' && hasPermission(user, 'manage_conversation_members', permContext)
    : false;
  const reportError = useCallback(
    (err: unknown, fallback: string) => showToast(err instanceof Error ? err.message : fallback, 'danger'),
    [showToast],
  );
  const canManageChannelPosts = activeConversation
    ? hasPermission(user, 'edit_channel_post', permContext)
    : false;

  const isApiMode = backendMode === 'api';
  const picker = useMediaPicker({
    // API mode enforces per-category limits server-side; 100MB is the largest
    // allowed category (video) so the client gate never rejects valid files.
    maxSizeBytes: isApiMode ? 100 * 1024 * 1024 : undefined,
    onSelect: (atts) => setPendingAttachments((prev) => [...prev, ...atts]),
    onRawFiles: isApiMode
      ? (files) =>
          setPendingFiles((prev) => [
            ...prev,
            ...files.map((file) => ({
              localId: `pf-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
              file,
              previewUrl:
                file.type.startsWith('image/') && file.type !== 'image/svg+xml'
                  ? URL.createObjectURL(file)
                  : undefined,
            })),
          ])
      : undefined,
    onError: (msg) => showToast(msg, 'danger'),
  });

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sendingRef.current || !activeConversation || !canSendMessage) return;

    const trimmed = draftText.trim();
    const fileCount = isApiMode ? pendingFiles.length : pendingAttachments.length;
    if (!trimmed && fileCount === 0) return;

    sendingRef.current = true; // a second Enter/tap while the first is in flight must not duplicate
    try {
      if (editingMessage) {
        if (!trimmed) return; // editing must not blank a message; deleting is a separate action
        await editMessage(activeConversation.id, editingMessage.id, trimmed);
        setEditingMessage(null);
        setDraftText('');
        clientMsgIdRef.current = null;
        showToast('پیام ویرایش شد.', 'success');
        return;
      }

      // API mode: run the secure upload lifecycle first (session → signed PUT
      // → complete). The returned attachments carry server file ids; the
      // message send itself stays a single idempotent REST call.
      let attachments: MessageAttachment[] | undefined;
      if (isApiMode && pendingFiles.length > 0) {
        attachments = await uploadFiles(
          activeConversation.id,
          pendingFiles.map((p) => p.file),
          { preferOriginal: sendOriginalImages },
        );
      } else if (pendingAttachments.length > 0) {
        attachments = pendingAttachments;
      }

      // One idempotency key per draft: a retry after a network failure
      // reuses it, so neither the message nor its attachments can duplicate.
      clientMsgIdRef.current ??= `cm-${activeConversation.id}-${Date.now()}-${Math.random()
        .toString(16)
        .slice(2, 10)}`;

      await sendMessage(activeConversation.id, trimmed, {
        replyTo: replyTarget
          ? {
              messageId: replyTarget.id,
              senderName: replyTarget.senderName,
              snippet: replyTarget.text || 'پیوست',
            }
          : undefined,
        attachments,
        clientMessageId: clientMsgIdRef.current,
      });

      setDraftText('');
      setReplyTarget(null);
      setPendingAttachments([]);
      setPendingFiles((prev) => {
        for (const p of prev) if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
        return [];
      });
      clearUploadJobs();
      clientMsgIdRef.current = null;
    } catch (err) {
      // The draft, reply target and attachments stay in the composer so nothing is lost on failure.
      // clientMsgIdRef is kept so the retry is idempotent.
      reportError(err, 'ارسال پیام ناموفق بود.');
    } finally {
      sendingRef.current = false;
    }
  };

  const handleCreatePoll = async (poll: MessagePoll) => {
    if (!activeConversation) return;
    try {
      await sendMessage(activeConversation.id, `نظرسنجی: ${poll.question}`, { poll });
      showToast('نظرسنجی منتشر شد.', 'success');
    } catch (err) {
      reportError(err, 'انتشار نظرسنجی ناموفق بود.');
    }
  };

  const jumpToMessage = useCallback(
    (messageId: string) => {
      const el = document.getElementById(`msg-${messageId}`);
      if (!el) {
        showToast('پیام اصلی در بخش بارگذاری‌شده نیست. پیام‌های قدیمی‌تر را بارگذاری کنید.', 'info');
        return;
      }
      setHighlightedMsgId(messageId);
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = window.setTimeout(() => setHighlightedMsgId(undefined), 2000);
    },
    [showToast],
  );
  const jumpToPinned = () => {
    if (pinnedMessage) jumpToMessage(pinnedMessage.id);
  };

  // Stable handlers so memoised children (MessageBubble, ConversationList) skip re-rendering on each keystroke.
  const handleReply = useCallback((m: Message) => {
    setEditingMessage(null);
    setReplyTarget(m);
  }, []);
  const handleEditStart = useCallback((m: Message) => {
    setReplyTarget(null);
    setEditingMessage(m);
    setDraftText(m.text);
  }, []);
  const handleDeleteRequest = useCallback((m: Message) => setDeleteTarget(m), []);
  const handleTogglePin = useCallback(
    (m: Message) => {
      if (activeId) togglePinMessage(activeId, m.id).catch((err) => reportError(err, 'سنجاق کردن ناموفق بود.'));
    },
    [activeId, togglePinMessage, reportError],
  );
  const handleVotePoll = useCallback(
    (messageId: string, optionId: string) => {
      if (activeId) votePoll(activeId, messageId, optionId).catch((err) => reportError(err, 'ثبت رأی ناموفق بود.'));
    },
    [activeId, votePoll, reportError],
  );
  const handleSelectConversation = useCallback(
    (id: string) => setSearchParams({ id }),
    [setSearchParams],
  );
  const handleToggleSelect = useCallback((m: Message) => {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(m.id)) next.delete(m.id);
      else next.add(m.id);
      return next;
    });
  }, []);
  const handleForwardToAI = useCallback(() => {
    if (!activeConversation) return;
    setForwardModalOpen(true);
  }, [activeConversation]);
  const handleForwardConfirm = useCallback(
    (payload: { forwarded: AIForwardedMessage[]; note?: string; focusConversationId?: string }) => {
      stageForward({
        messages: payload.forwarded,
        note: payload.note,
        focusConversationId: payload.focusConversationId,
      });
      setForwardModalOpen(false);
      setSelectionMode(false);
      setSelectedMsgIds(new Set());
      // Navigate to the AI thread (opens in same workspace).
      setSearchParams({ id: AI_THREAD_ID });
    },
    [stageForward, setSearchParams],
  );
  const canCreateConversation = useMemo(
    () => mode === 'direct' || getCreatableCategories(user, mode).length > 0,
    [mode, user],
  );
  const handleNewAction = useCallback(() => {
    if (mode === 'direct') navigate(ROUTES.CONTACTS);
    else setCreateOpen(true);
  }, [mode, navigate]);
  const onNewAction = canCreateConversation ? handleNewAction : undefined;

  const blockedReasonText = (() => {
    if (!activeConversation) return '';
    if (activeConversation.groupStatus === 'permanently_closed') {
      return 'این گروه برای همیشه بسته شده است و امکان ارسال پیام جدید وجود ندارد.';
    }
    if (activeConversation.groupStatus === 'temporarily_closed') {
      return 'این گروه به صورت موقت بسته شده است.';
    }
    if (activeConversation.type === 'channel') {
      return 'فقط مدیران مجاز کانال امکان انتشار اطلاعیه در این کانال را دارند.';
    }
    if (isMemberMuted) {
      return 'ارسال پیام برای شما در این گروه توسط مدیر محدود شده است.';
    }
    if (activeConversation.restrictStudentMessages && user?.role === 'student') {
      return 'در حال حاضر فقط دبیران و مدیران می‌توانند در این گروه پیام ارسال کنند.';
    }
    return '';
  })();

  // A stale or forbidden ?id would hide the mobile navigation with no way back.
  const missingId = searchParams.get('id');
  useEffect(() => {
    if (
      missingId &&
      missingId !== AI_THREAD_ID &&
      !isLoadingConversations &&
      conversations.length &&
      !conversations.some((c) => c.id === missingId)
    ) {
      setSearchParams({}, { replace: true });
    }
  }, [missingId, isLoadingConversations, conversations, setSearchParams]);

  return (
    <div className="sh-messenger">
      {mode !== 'direct' && createOpen && (
        <CreateConversationModal
          type={mode}
          onClose={() => setCreateOpen(false)}
          onCreated={(id) => {
            setCreateOpen(false);
            setSearchParams({ id });
          }}
        />
      )}
      <ConversationList
        title={title}
        mode={mode}
        conversations={filteredConversations}
        selectedId={activeConversation?.id}
        searchQuery={listQuery}
        onSearchChange={setListQuery}
        onSelect={handleSelectConversation}
        isLoading={isLoadingConversations}
        isHiddenOnMobile={Boolean(activeConversation) || isAIThread}
        onNewAction={onNewAction}
        pinnedTop={
          mode === 'direct' ? (
            <button
              type="button"
              className={`sh-conv-item ${selectedId === AI_THREAD_ID ? 'sh-conv-item--active' : ''}`}
              onClick={() => handleSelectConversation(AI_THREAD_ID)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%' }}
            >
              <div style={{ position: 'relative' }}>
                <Avatar name="معلم هوشمند" color="#0e7490" size={46} />
                <span
                  aria-hidden
                  style={{
                    position: 'absolute',
                    bottom: -2,
                    insetInlineEnd: -2,
                    width: 18,
                    height: 18,
                    borderRadius: '50%',
                    background: 'var(--sh-bg-surface, #fff)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Bot size={13} color="#0e7490" />
                </span>
              </div>
              <div className="sh-conv-item__body">
                <div className="sh-conv-item__top">
                  <span className="sh-conv-item__title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    معلم هوشمند
                    <span className="sh-badge" style={{ fontSize: 10, background: 'rgba(14,116,144,0.12)', color: '#0e7490' }}>
                      AI
                    </span>
                  </span>
                </div>
                <div className="sh-conv-item__bottom">
                  <span className="sh-conv-item__preview">دستیار هوشمند آموزشی</span>
                </div>
              </div>
            </button>
          ) : undefined
        }
      />

      {/* Active Conversation Area */}
      <section
        className={`sh-thread-pane ${
          !activeConversation && !isAIThread ? 'sh-thread-pane--hidden-mobile' : ''
        }`}
        aria-label="صفحه گفتگو"
      >
        {isAIThread ? (
          <AIThread onBack={handleBackToList} />
        ) : !activeConversation ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <EmptyState
              icon={MessageCircle}
              title={`یک ${mode === 'group' ? 'گروه' : mode === 'channel' ? 'کانال' : 'گفتگو'} انتخاب کنید`}
              description="برای مشاهده پیام‌ها، پیوست‌ها و مدیریت گفتگو، یکی از موارد لیست را انتخاب نمایید."
            />
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="sh-thread-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <button
                  type="button"
                  className="sh-icon-btn sh-thread-header__back"
                  onClick={handleBackToList}
                  aria-label="بازگشت به لیست"
                >
                  <ArrowRight size={20} />
                </button>
                <button
                  type="button"
                  className="sh-thread-header__profile"
                  onClick={handleOpenHeaderProfile}
                  aria-label={activeConversation.type === 'direct' ? `مشاهده پروفایل ${activeConversation.title}` : 'اطلاعات گفتگو و اعضا'}
                >
                  <Avatar
                    name={activeConversation.title}
                    color={activeConversation.avatarColor}
                    imageUrl={activeConversation.avatarUrl}
                    size={40}
                  />
                  <div style={{ minWidth: 0, textAlign: 'start' }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 'var(--sh-text-sm)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {activeConversation.title}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--sh-text-muted)' }}>
                      {activeConversation.type === 'direct'
                        ? activeConversation.description
                        : `${toPersianDigits(activeConversation.members.length)} عضو`}
                    </div>
                  </div>
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {mode === 'direct' && (
                  <button
                    type="button"
                    className="sh-icon-btn"
                    onClick={() => setSelectionMode((s) => !s)}
                    aria-pressed={selectionMode}
                    aria-label={selectionMode ? 'خروج از حالت انتخاب' : 'انتخاب پیام برای ارسال به معلم هوشمند'}
                    title={selectionMode ? 'خروج از حالت انتخاب' : 'انتخاب پیام برای ارسال به معلم هوشمند'}
                  >
                    {selectionMode ? <X size={18} /> : <ListChecks size={18} />}
                  </button>
                )}
                <button
                  type="button"
                  className="sh-icon-btn"
                  onClick={() => setThreadSearchOpen((s) => !s)}
                  aria-label="جستجو در گفتگو"
                  title="جستجو در گفتگو"
                >
                  <Search size={18} />
                </button>
                <button
                  type="button"
                  className="sh-icon-btn"
                  onClick={() =>
                    toggleMuteConversation(activeConversation.id).catch((err) => reportError(err, 'تغییر وضعیت اعلان ناموفق بود.'))
                  }
                  aria-pressed={activeConversation.isMutedByMe}
                  aria-label="بی‌صدا کردن"
                  title={activeConversation.isMutedByMe ? 'لغو بی‌صدا' : 'بی‌صدا'}
                >
                  <BellOff
                    size={18}
                    color={activeConversation.isMutedByMe ? 'var(--sh-brand-600)' : undefined}
                  />
                </button>
                <button
                  type="button"
                  className="sh-icon-btn"
                  onClick={() => setInfoOpen((o) => !o)}
                  aria-label="اطلاعات گفتگو"
                  title="اطلاعات و تنظیمات"
                >
                  <Info size={18} color={infoOpen ? 'var(--sh-brand-600)' : undefined} />
                </button>
              </div>
            </header>

            {/* In-conversation Search Bar */}
            {threadSearchOpen && (
              <div className="sh-thread-banner">
                <input
                  className="sh-input"
                  style={{ minHeight: 34 }}
                  value={threadSearchQuery}
                  onChange={(e) => setThreadSearchQuery(e.target.value)}
                  placeholder="جستجو در پیام‌های این گفتگو..."
                  autoFocus
                />
                <button
                  type="button"
                  className="sh-icon-btn"
                  onClick={() => {
                    setThreadSearchOpen(false);
                    setThreadSearchQuery('');
                  }}
                  aria-label="بستن جستجو"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {/* Pinned Message Banner */}
            {pinnedMessage && (
              <button
                type="button"
                className="sh-thread-banner"
                onClick={jumpToPinned}
                style={{ width: '100%', minWidth: 0, overflow: 'hidden', textAlign: 'start' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <Pin size={15} color="var(--sh-brand-600)" style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                    <strong style={{ color: 'var(--sh-text-brand)', marginInlineEnd: 6 }}>
                      پیام سنجاق‌شده:
                    </strong>
                    <span
                      style={{
                        color: 'var(--sh-text-secondary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {pinnedMessage.text}
                    </span>
                  </div>
                </div>
              </button>
            )}

            {/* Messages Scroll Area */}
            <div className="sh-thread-messages" ref={threadRef}>
              {messagesState.hasMore && (
                <button
                  type="button"
                  className="sh-btn sh-btn--secondary sh-btn--sm"
                  style={{ alignSelf: 'center' }}
                  disabled={messagesState.isLoading}
                  onClick={() => void loadConversationMessages(activeConversation.id, true)}
                >
                  بارگذاری پیام‌های قدیمی‌تر
                </button>
              )}

              {messagesState.isLoading && messagesState.items.length === 0 ? (
                <LoadingState label="در حال بارگذاری پیام‌ها..." />
              ) : visibleMessages.length === 0 ? (
                <EmptyState
                  icon={MessageCircle}
                  title="پیامی نمایش داده نشد"
                  description={
                    threadSearchQuery
                      ? 'عبارت جستجو در این گفتگو یافت نشد.'
                      : 'هنوز پیامی در این گفتگو ثبت نشده است.'
                  }
                />
              ) : (
                visibleMessages.map((msg) => {
                  const isOwn = msg.senderId === user?.id;
                  const canEditMsg =
                    activeConversation.type === 'channel'
                      ? canManageChannelPosts
                      : isOwn && !msg.poll;
                  const canDeleteMsg =
                    activeConversation.type === 'channel'
                      ? hasPermission(user, 'delete_channel_post', permContext)
                      : isOwn || canModerateGroup;

                  return (
                    <MessageBubble
                      key={msg.id}
                      message={msg}
                      conversationType={activeConversation.type}
                      isOwn={isOwn}
                      currentUserId={user?.id ?? ''}
                      canPin={canPinMessage}
                      canEdit={canEditMsg}
                      canDelete={canDeleteMsg}
                      isHighlighted={highlightedMsgId === msg.id}
                      selectable={selectionMode}
                      isSelected={selectedMsgIds.has(msg.id)}
                      onToggleSelect={handleToggleSelect}
                      onReply={handleReply}
                      onEdit={handleEditStart}
                      onDelete={handleDeleteRequest}
                      onTogglePin={handleTogglePin}
                      onVotePoll={handleVotePoll}
                      onJumpTo={jumpToMessage}
                      memberNames={memberNames}
                    />
                  );
                })
              )}
              <div aria-hidden="true" />
            </div>

            {/* Selection action bar — forward picked messages to «معلم هوشمند» */}
            {selectionMode && (
              <div
                className="sh-thread-banner"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 'var(--sh-text-xs)' }}>
                  {toPersianDigits(selectedMsgIds.size)} پیام انتخاب شده
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="sh-btn sh-btn--secondary sh-btn--sm"
                    onClick={() => {
                      setSelectionMode(false);
                      setSelectedMsgIds(new Set());
                    }}
                  >
                    انصراف
                  </button>
                  <button
                    type="button"
                    className="sh-btn sh-btn--primary sh-btn--sm"
                    disabled={selectedMsgIds.size === 0}
                    onClick={handleForwardToAI}
                  >
                    <Bot size={15} />
                    ارسال به معلم هوشمند
                  </button>
                </div>
              </div>
            )}

            {/* Composer or Restricted Notice */}
            {canSendMessage ? (
              <form className="sh-composer-wrap" onSubmit={handleSend}>
                {(replyTarget || editingMessage) && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 10px',
                      borderRadius: 'var(--sh-radius-xs)',
                      backgroundColor: 'var(--sh-bg-subtle)',
                      borderInlineStart: '3px solid var(--sh-brand-600)',
                      fontSize: 'var(--sh-text-xs)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ color: 'var(--sh-text-brand)' }}>
                        {editingMessage
                          ? 'در حال ویرایش پیام'
                          : `پاسخ به ${replyTarget?.senderName}`}
                      </strong>
                      <div
                        style={{
                          color: 'var(--sh-text-muted)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {editingMessage?.text ?? replyTarget?.text}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="sh-icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={() => {
                        setReplyTarget(null);
                        setEditingMessage(null);
                        setDraftText('');
                      }}
                      aria-label="لغو پاسخ یا ویرایش"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {pendingAttachments.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {pendingAttachments.map((att) => (
                      <span key={att.id} className="sh-badge sh-badge--brand">
                        {att.name}
                        <button
                          type="button"
                          onClick={() =>
                            setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id))
                          }
                          aria-label="حذف پیوست"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* API mode: files queued for the secure upload lifecycle */}
                {isApiMode && pendingFiles.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {pendingFiles.map((p) => (
                      <span key={p.localId} className="sh-badge sh-badge--brand">
                        {p.previewUrl && (
                          <img
                            src={p.previewUrl}
                            alt=""
                            style={{ width: 18, height: 18, borderRadius: 4, objectFit: 'cover' }}
                          />
                        )}
                        {p.file.name}
                        <button
                          type="button"
                          onClick={() => {
                            setPendingFiles((prev) => {
                              const target = prev.find((x) => x.localId === p.localId);
                              if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
                              return prev.filter((x) => x.localId !== p.localId);
                            });
                          }}
                          aria-label="حذف پیوست"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 'var(--sh-text-xs)',
                        color: 'var(--sh-text-muted)',
                        cursor: 'pointer',
                      }}
                      title="برای تصاویر آموزشی (اسکرین‌شات، اسکن، رسم، متن کوچک) نسخه اصلی بدون فشرده‌سازی ارسال می‌شود"
                    >
                      <input
                        type="checkbox"
                        checked={sendOriginalImages}
                        onChange={(e) => setSendOriginalImages(e.target.checked)}
                      />
                      ارسال نسخه اصلی تصاویر
                    </label>
                  </div>
                )}

                {/* API mode: live upload progress (session → PUT → complete) */}
                {isApiMode && uploadJobs.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {uploadJobs.map((job) => (
                      <div
                        key={job.localId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 'var(--sh-text-xs)',
                          color: 'var(--sh-text-muted)',
                        }}
                      >
                        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {job.name}
                        </span>
                        {job.status === 'uploading' && (
                          <>
                            <progress value={job.progress} max={100} style={{ flex: 1, height: 6 }} />
                            <span className="ltr-inline">{job.progress}٪</span>
                            <button
                              type="button"
                              className="sh-icon-btn"
                              style={{ width: 22, height: 22 }}
                              onClick={() => cancelUpload(job.localId)}
                              aria-label="لغو آپلود"
                            >
                              <X size={12} />
                            </button>
                          </>
                        )}
                        {job.status === 'queued' && <span>در صف…</span>}
                        {job.status === 'done' && <span style={{ color: 'var(--sh-success, #16a34a)' }}>✓</span>}
                        {job.status === 'error' && (
                          <span style={{ color: 'var(--sh-danger, #dc2626)' }}>{job.error}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="sh-composer">
                  <input
                    ref={picker.imageInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={picker.onImageInputChange}
                  />
                  <input
                    ref={picker.fileInputRef}
                    type="file"
                    multiple
                    hidden
                    onChange={picker.onFileInputChange}
                  />

                  <button
                    type="button"
                    className="sh-icon-btn"
                    onClick={picker.openImagePicker}
                    title="پیوست تصویر"
                    aria-label="پیوست تصویر"
                  >
                    <ImageIcon size={19} />
                  </button>

                  <button
                    type="button"
                    className="sh-icon-btn"
                    onClick={picker.openFilePicker}
                    title="پیوست فایل"
                    aria-label="پیوست فایل"
                  >
                    <Paperclip size={19} />
                  </button>

                  {canCreatePoll && (
                    <button
                      type="button"
                      className="sh-icon-btn"
                      onClick={() => setPollModalOpen(true)}
                      title="ایجاد نظرسنجی"
                      aria-label="ایجاد نظرسنجی"
                    >
                      <BarChart2 size={19} />
                    </button>
                  )}

                  <textarea
                    ref={composerInputRef}
                    rows={1}
                    className="sh-composer__input"
                    aria-label={activeConversation.type === 'channel' ? 'متن اطلاعیه' : 'متن پیام'}
                    maxLength={4000}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        void handleSend();
                      }
                    }}
                    placeholder={
                      activeConversation.type === 'channel'
                        ? 'متن اطلاعیه جدید را بنویسید...'
                        : 'پیام خود را بنویسید...'
                    }
                  />

                  <button
                    type="submit"
                    className="sh-btn sh-btn--primary"
                    style={{ minWidth: 44, padding: '0 12px' }}
                    disabled={
                      !draftText.trim() &&
                      pendingAttachments.length === 0 &&
                      pendingFiles.length === 0
                    }
                    aria-label="ارسال پیام"
                  >
                    <Send size={17} />
                  </button>
                </div>
              </form>
            ) : (
              <div
                className="sh-composer-wrap"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--sh-text-muted)',
                  fontSize: 'var(--sh-text-xs)',
                  paddingBlock: 14,
                }}
              >
                <Lock size={15} />
                <span>{blockedReasonText}</span>
              </div>
            )}
          </>
        )}
      </section>

      {infoOpen && activeConversation && (
        <ConversationInfoPanel
          key={activeConversation.id}
          conversation={activeConversation}
          onClose={() => setInfoOpen(false)}
          onViewProfile={setProfileUserId}
        />
      )}

      <PeerProfileDialog
        userId={profileUserId}
        onClose={() => setProfileUserId(null)}
        onMessage={
          profileUserId && profileUserId !== activeConversation?.peerUserId
            ? (p) => {
                void startDirectConversation(p)
                  .then((conv) => {
                    setProfileUserId(null);
                    navigate(`${ROUTES.CHATS}?id=${conv.id}`);
                  })
                  .catch((err) => reportError(err, 'شروع گفتگو ممکن نشد.'));
              }
            : undefined
        }
      />

      <PollCreateModal
        isOpen={pollModalOpen}
        onClose={() => setPollModalOpen(false)}
        onCreate={handleCreatePoll}
      />

      {activeConversation && (
        <ForwardToAIModal
          isOpen={forwardModalOpen}
          messages={messagesState.items.filter((m) => selectedMsgIds.has(m.id))}
          conversationId={activeConversation.id}
          conversationTitle={activeConversation.title}
          onClose={() => setForwardModalOpen(false)}
          onConfirm={handleForwardConfirm}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="حذف پیام"
        description="آیا از حذف این پیام مطمئن هستید؟ این عملیات قابل بازگشت نیست."
        confirmLabel="حذف پیام"
        onConfirm={async () => {
          const target = deleteTarget;
          const conversationId = activeConversation?.id;
          setDeleteTarget(null); // close first: a double click must not delete twice
          if (!target || !conversationId) return;
          try {
            await deleteMessage(conversationId, target.id);
            showToast('پیام حذف شد.', 'info');
          } catch (err) {
            reportError(err, 'حذف پیام ناموفق بود.');
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
