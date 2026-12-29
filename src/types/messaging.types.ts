import type { ISODateString, UUID } from './common.types';
import type { UserRole } from './user.types';

export type ConversationType = 'direct' | 'group' | 'channel';

export type GroupCategory = 'class' | 'subject' | 'teachers' | 'community';

export type ChannelCategory =
  | 'school_announcements'
  | 'academic_announcements'
  | 'exam_schedules'
  | 'student_affairs'
  | 'school_news';

export type GroupLifecycleStatus = 'active' | 'temporarily_closed' | 'permanently_closed';

export type MessageStatus = 'mock_sent' | 'mock_delivered' | 'mock_read' | 'sent' | 'delivered' | 'read';

export type AttachmentKind = 'image' | 'file';

export interface MessageAttachment {
  id: UUID;
  kind: AttachmentKind;
  name: string;
  sizeBytes: number;
  mimeType: string;
  previewUrl?: string;
  /** API mode: a thumbnail object exists — previews may request it. */
  hasThumbnail?: boolean;
}

export interface PollOption {
  id: UUID;
  text: string;
  voterIds: UUID[];
}

export interface MessagePoll {
  id: UUID;
  question: string;
  allowMultiple: boolean;
  isClosed: boolean;
  options: PollOption[];
}

export interface MessageReplyPreview {
  messageId: UUID;
  senderName: string;
  snippet: string;
}

export interface Message {
  id: UUID;
  conversationId: UUID;
  senderId: UUID;
  senderName: string;
  senderRole: UserRole;
  text: string;
  createdAt: ISODateString;
  editedAt?: ISODateString;
  status: MessageStatus;
  /** Other members whose read position covers this message (own messages only; server-derived). */
  readBy?: UUID[];
  replyTo?: MessageReplyPreview;
  attachments?: MessageAttachment[];
  poll?: MessagePoll;
  isPinned?: boolean;
  isSystemEvent?: boolean;
  viewCount?: number;
}

export interface ConversationMember {
  userId: UUID;
  displayName: string;
  username: string;
  role: UserRole;
  avatarColor: string;
  isAdmin: boolean;
  isMuted: boolean;
  joinedAt: ISODateString;
}

export interface Conversation {
  id: UUID;
  type: ConversationType;
  schoolId: UUID;
  title: string;
  description: string;
  avatarColor: string;
  avatarUrl?: string;
  groupCategory?: GroupCategory;
  channelCategory?: ChannelCategory;
  groupStatus?: GroupLifecycleStatus;
  restrictStudentMessages?: boolean;
  muteStudents?: boolean;
  isMutedByMe: boolean;
  unreadCount: number;
  lastMessagePreview: string;
  lastMessageAt: ISODateString;
  pinnedMessageId?: UUID;
  assignedManagerIds: UUID[];
  members: ConversationMember[];
  peerUserId?: UUID;
}

export interface NotificationItem {
  id: UUID;
  title: string;
  body: string;
  createdAt: ISODateString;
  isRead: boolean;
  kind: 'message' | 'announcement' | 'role' | 'system' | 'education';
  targetRoute?: string;
  recipientId?: UUID;
}
