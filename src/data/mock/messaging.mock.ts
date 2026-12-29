import type {
  Conversation,
  Message,
  NotificationItem,
} from '@/types/messaging.types';

export const MOCK_CONVERSATIONS: Conversation[] = [];

export const MOCK_MESSAGES_BY_CONVERSATION: Record<string, Message[]> = {};

export const MOCK_NOTIFICATIONS: NotificationItem[] = [];
