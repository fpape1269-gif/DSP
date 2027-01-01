import type { Timestamp } from 'firebase/firestore';

export type SubscriptionStatus = 'trial' | 'active' | 'expired';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type AccessState = 'admin' | 'active' | 'trial' | 'expired';
export type ViewMode = 'grid' | 'list';
export type ThemeMode = 'light' | 'dark';

export type AppRoute =
  | 'home'
  | 'subject'
  | 'lesson'
  | 'favorites'
  | 'quiz'
  | 'subscription'
  | 'admin';

export interface MediaAttachment {
  id: string;
  title: string;
  url: string;
}

export interface LessonReferenceQuestion {
  id: string;
  question: string;
  answer: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  trialStartedAt: Timestamp | null;
  subscriptionStatus: SubscriptionStatus;
  subscriptionExpiresAt: Timestamp | null;
  lastLessonId: string;
  lastLessonTitle: string;
  lastSubjectId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  order: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Lesson {
  id: string;
  subjectId: string;
  title: string;
  description: string;
  published: boolean;
  order: number;
  hasPdf: boolean;
  hasImages: boolean;
  estimatedMinutes: number;
  authorId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LessonContent {
  lessonId: string;
  body: string;
  images: MediaAttachment[];
  pdfs: MediaAttachment[];
  aiQuestions?: LessonReferenceQuestion[];
  updatedAt: Timestamp | null;
}

export interface FavoriteItem {
  userId: string;
  lessonId: string;
  subjectId: string;
  title: string;
  createdAt: Timestamp | null;
}

export interface HistoryItem {
  userId: string;
  lessonId: string;
  subjectId: string;
  title: string;
  scrollPercent: number;
  lastReadAt: Timestamp | null;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  senderPhone: string;
  waveReference: string;
  amount: number;
  currency: 'FCFA';
  method: 'wave';
  status: PaymentStatus;
  planDays: number;
  note: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  reviewedAt: Timestamp | null;
  reviewedBy: string | null;
}

export type FileKind = 'pdf' | 'image' | 'document';
export type FileSource = 'upload' | 'link';

export interface LessonFileRecord {
  id: string;
  lessonId: string;
  title: string;
  fileName: string;
  mimeType: string;
  kind: FileKind;
  sizeBytes: number;
  chunkCount: number;
  source: FileSource;
  externalUrl: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}
