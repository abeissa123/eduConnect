import { Timestamp } from 'firebase/firestore';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  university?: string;
  major?: string;
  role?: 'student' | 'admin';
  createdAt: Timestamp;
}

export interface ChatRoom {
  id: string;
  name: string;
  description?: string;
  createdBy: string;
  createdAt: Timestamp;
  lastMessageAt?: Timestamp;
}

export interface Message {
  id: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  senderPhoto?: string;
  text: string;
  audioUrl?: string;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  fileType?: string;
  type?: 'text' | 'voice' | 'file' | 'image';
  reactions?: Record<string, string[]>;
  replyToId?: string;
  replyToText?: string;
  replyToSenderName?: string;
  createdAt: Timestamp;
  editedAt?: Timestamp;
}

export interface ReadReceipt {
  userId: string;
  lastReadAt: Timestamp;
  displayName?: string;
  photoURL?: string;
}

export interface TypingIndicator {
  userId: string;
  displayName: string;
  isTyping: boolean;
  lastUpdatedAt: Timestamp;
}

export interface Reaction {
  emoji: string;
  userIds: string[];
}

export interface Call {
  id: string;
  roomId: string;
  type: 'voice' | 'video';
  status: 'active' | 'ended';
  startedBy: string;
  startedByName: string;
  startedAt: Timestamp;
  endedAt?: Timestamp;
}

export interface DirectChat {
  id: string;
  participants: string[];
  lastMessageAt?: Timestamp;
  lastMessageText?: string;
  createdAt: Timestamp;
  // UI helper fields
  otherUser?: UserProfile;
}
