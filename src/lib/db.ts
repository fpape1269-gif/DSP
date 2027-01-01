import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_SUBJECTS,
  PLAN_DURATION_DAYS,
  SAMPLE_LESSONS,
  SUBSCRIPTION_PRICE_FCFA,
} from './constants';
import { db, handleFirestoreError, isPermissionDeniedError, OperationType } from './firebase';
import type {
  FavoriteItem,
  FileKind,
  HistoryItem,
  Lesson,
  LessonContent,
  LessonFileRecord,
  LessonReferenceQuestion,
  MediaAttachment,
  PaymentRecord,
  Subject,
  SubscriptionStatus,
  UserProfile,
} from './types';
import { clampString, detectFileKind, LIMITS, makeUniqueId, sanitizeId } from './validation';

// -----------------------------------------------------------------------------
// User Profile & Resume Tracking
// -----------------------------------------------------------------------------

const inFlightProfileLoads = new Map<string, Promise<UserProfile>>();

async function resolveVerifiedTokenEmail(user: User): Promise<string> {
  try {
    const tokenResult = await user.getIdTokenResult();
    const claimEmail =
      typeof tokenResult.claims.email === 'string' ? tokenResult.claims.email : '';
    if (claimEmail.trim()) {
      return claimEmail.trim().toLowerCase();
    }
  } catch {
    // Fall back to user.email
  }
  return (user.email || '').trim().toLowerCase();
}

async function readUserDocServerFirst(ref: ReturnType<typeof doc>) {
  try {
    return await getDocFromServer(ref);
  } catch (err) {
    // Fall back to cache/default read only on connectivity errors
    if (isPermissionDeniedError(err)) {
      throw err;
    }
    return await getDoc(ref);
  }
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const existingPromise = inFlightProfileLoads.get(user.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = async (): Promise<UserProfile> => {
    const path = `users/${user.uid}`;
    const ref = doc(db, 'users', user.uid);

    // Ensure Auth ID token is ready before the first Firestore request
    await user.getIdToken().catch(() => {});

    let snap;
    try {
      snap = await readUserDocServerFirst(ref);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        try {
          await user.getIdToken(true);
          snap = await readUserDocServerFirst(ref);
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.GET, path);
        }
      } else {
        handleFirestoreError(err, OperationType.GET, path);
      }
    }

    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const displayName = clampString(
      (user.displayName || user.email?.split('@')[0] || 'Élève DSP DASP').trim() || 'Élève DSP DASP',
      LIMITS.displayNameMax,
    );
    const rawPhoto = (user.photoURL || '').trim();
    const photoURL =
      rawPhoto.length >= 8 &&
      rawPhoto.length <= LIMITS.urlMax &&
      (rawPhoto.startsWith('https://') || rawPhoto.startsWith('http://'))
        ? rawPhoto
        : '';
    const email = clampString(await resolveVerifiedTokenEmail(user), LIMITS.emailMax);

    const createPayload = {
      uid: user.uid,
      email,
      displayName,
      photoURL,
      trialStartedAt: serverTimestamp(),
      subscriptionStatus: 'trial',
      subscriptionExpiresAt: null,
      lastLessonId: '',
      lastLessonTitle: '',
      lastSubjectId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(ref, createPayload);
    } catch (createErr) {
      if (isPermissionDeniedError(createErr)) {
        // Recover if another tab/request created the profile between get and set
        try {
          const checkAgain = await readUserDocServerFirst(ref);
          if (checkAgain.exists()) {
            return checkAgain.data() as UserProfile;
          }
          // Otherwise refresh token once and retry create
          await user.getIdToken(true);
          await setDoc(ref, createPayload);
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.CREATE, path);
        }
      } else {
        handleFirestoreError(createErr, OperationType.CREATE, path);
      }
    }

    try {
      const created = await readUserDocServerFirst(ref);
      if (created.exists()) {
        return created.data() as UserProfile;
      }
    } catch {
      // Return optimistic created profile below if post-write read fails
    }

    const nowTs = Timestamp.now();
    return {
      uid: user.uid,
      email,
      displayName,
      photoURL,
      trialStartedAt: nowTs,
      subscriptionStatus: 'trial',
      subscriptionExpiresAt: null,
      lastLessonId: '',
      lastLessonTitle: '',
      lastSubjectId: '',
      createdAt: nowTs,
      updatedAt: nowTs,
    };
  };

  const promise = run().finally(() => {
    inFlightProfileLoads.delete(user.uid);
  });
  inFlightProfileLoads.set(user.uid, promise);
  return promise;
}

export async function updateUserLastLesson(
  uid: string,
  lessonId: string,
  lessonTitle: string,
  subjectId: string,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastLessonId: clampString(lessonId, LIMITS.idMax),
      lastLessonTitle: clampString(lessonTitle, LIMITS.lessonTitleMax),
      lastSubjectId: clampString(subjectId, LIMITS.idMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserDisplayName(uid: string, displayName: string): Promise<string> {
  const cleanName = clampString(displayName, LIMITS.displayNameMax);
  if (!cleanName) {
    throw new Error('Veuillez saisir un nom valide.');
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: cleanName,
      updatedAt: serverTimestamp(),
    });
    return cleanName;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as UserProfile);
    list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateUserSubscription(
  targetUid: string,
  status: SubscriptionStatus,
  daysToAdd: number,
  currentExpiresAt: Timestamp | null,
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    let expiresAt: Timestamp | null = null;
    if (status === 'active') {
      const nowMs = Date.now();
      const baseMs =
        currentExpiresAt && currentExpiresAt.toMillis() > nowMs
          ? currentExpiresAt.toMillis()
          : nowMs;
      expiresAt = Timestamp.fromMillis(baseMs + daysToAdd * 24 * 60 * 60 * 1000);
    }
    await updateDoc(doc(db, 'users', targetUid), {
      subscriptionStatus: status,
      subscriptionExpiresAt: expiresAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Subjects
// -----------------------------------------------------------------------------

export async function fetchSubjects(): Promise<Subject[]> {
  const path = 'subjects';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Subject);
    list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'fr'));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSubject(
  input: {
    id?: string;
    code: string;
    name: string;
    description: string;
    color: string;
    icon: string;
    order: number;
  },
  isNew: boolean,
): Promise<Subject> {
  const id = isNew
    ? sanitizeId(input.id || input.code, 'matiere')
    : sanitizeId(input.id || '', 'matiere');
  const path = `subjects/${id}`;
  const ref = doc(db, 'subjects', id);

  try {
    const cleanPayload = {
      code: clampString(input.code, LIMITS.subjectCodeMax),
      name: clampString(input.name, LIMITS.subjectNameMax),
      description: clampString(input.description, LIMITS.subjectDescMax),
      color: input.color,
      icon: clampString(input.icon, 40),
      order: Math.max(0, Math.min(1000, Math.round(input.order))),
      updatedAt: serverTimestamp(),
    };

    if (isNew) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        throw new Error(
          `La matière « ${cleanPayload.code} » existe déjà. Modifiez-la dans la liste ou choisissez un autre code.`,
        );
      }
      await setDoc(ref, {
        id,
        ...cleanPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, cleanPayload);
    }
    const snap = await getDoc(ref);
    return snap.data() as Subject;
  } catch (error) {
    if (error instanceof Error && error.message.includes('existe déjà')) {
      throw error;
    }
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removeSubject(subjectId: string): Promise<void> {
  const path = `subjects/${subjectId}`;
  try {
    await deleteDoc(doc(db, 'subjects', subjectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Lessons (Metadata + Protected Content Split)
// -----------------------------------------------------------------------------

export async function fetchLessons(isAdmin: boolean): Promise<Lesson[]> {
  const path = 'lessons';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(300))
      : query(collection(db, path), where('published', '==', true), limit(300));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as Lesson);
    list.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'fr'));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLessonContent(
  lessonId: string,
): Promise<{ content: LessonContent | null; locked: boolean }> {
  const path = `lessons/${lessonId}/content/main`;
  try {
    const snap = await getDoc(doc(db, 'lessons', lessonId, 'content', 'main'));
    if (!snap.exists()) {
      return { content: null, locked: false };
    }
    return { content: snap.data() as LessonContent, locked: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return { content: null, locked: true };
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveLessonWithContent(params: {
  id?: string;
  isNew: boolean;
  authorId: string;
  subjectId: string;
  title: string;
  description: string;
  published: boolean;
  order: number;
  estimatedMinutes: number;
  body: string;
  images: MediaAttachment[];
  pdfs: MediaAttachment[];
  aiQuestions?: LessonReferenceQuestion[];
}): Promise<Lesson> {
  const id = params.isNew
    ? makeUniqueId(sanitizeId(params.title, 'lecon').slice(0, 28))
    : params.id!;
  const lessonPath = `lessons/${id}`;
  const lessonRef = doc(db, 'lessons', id);
  const contentRef = doc(db, 'lessons', id, 'content', 'main');

  const safeImages = params.images.slice(0, LIMITS.maxImages).map((img) => ({
    id: sanitizeId(img.id || makeUniqueId('img'), 'img'),
    title: clampString(img.title || 'Image de cours', LIMITS.mediaTitleMax),
    url: img.url.trim().slice(0, LIMITS.urlMax),
  }));

  const safePdfs = params.pdfs.slice(0, LIMITS.maxPdfs).map((pdf) => ({
    id: sanitizeId(pdf.id || makeUniqueId('pdf'), 'pdf'),
    title: clampString(pdf.title || 'Document PDF', LIMITS.mediaTitleMax),
    url: pdf.url.trim().slice(0, LIMITS.urlMax),
  }));

  const safeAiQuestions = (params.aiQuestions ?? [])
    .map((item) => ({
      id: sanitizeId(item.id || makeUniqueId('qa'), 'qa'),
      question: clampString(item.question || '', LIMITS.aiQuestionMax),
      answer: clampString(item.answer || '', LIMITS.aiAnswerMax),
    }))
    .filter((item) => item.question.length > 0)
    .slice(0, LIMITS.maxAiQuestions);

  const metaFields = {
    subjectId: sanitizeId(params.subjectId, 'matiere'),
    title: clampString(params.title, LIMITS.lessonTitleMax),
    description: clampString(params.description, LIMITS.lessonDescMax),
    published: Boolean(params.published),
    order: Math.max(0, Math.min(10000, Math.round(params.order))),
    hasPdf: safePdfs.length > 0,
    hasImages: safeImages.length > 0,
    estimatedMinutes: Math.max(1, Math.min(600, Math.round(params.estimatedMinutes || 5))),
    updatedAt: serverTimestamp(),
  };

  const contentFields = {
    lessonId: id,
    body: params.body.slice(0, LIMITS.lessonBodyMax),
    images: safeImages,
    pdfs: safePdfs,
    aiQuestions: safeAiQuestions,
    updatedAt: serverTimestamp(),
  };

  try {
    if (params.isNew) {
      await setDoc(lessonRef, {
        id,
        authorId: params.authorId,
        ...metaFields,
        createdAt: serverTimestamp(),
      });
      await setDoc(contentRef, contentFields);
    } else {
      const batch = writeBatch(db);
      batch.update(lessonRef, metaFields);
      batch.set(contentRef, contentFields, { merge: false });
      await batch.commit();
    }
    const snap = await getDoc(lessonRef);
    return snap.data() as Lesson;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, lessonPath);
  }
}

export async function toggleLessonPublished(lessonId: string, published: boolean): Promise<void> {
  const path = `lessons/${lessonId}`;
  try {
    await updateDoc(doc(db, 'lessons', lessonId), {
      published,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeLesson(lessonId: string): Promise<void> {
  const path = `lessons/${lessonId}`;
  try {
    try {
      const filesSnap = await getDocs(query(collection(db, 'lessons', lessonId, 'files'), limit(50)));
      for (const fileDoc of filesSnap.docs) {
        const chunksSnap = await getDocs(
          query(collection(db, 'lessons', lessonId, 'files', fileDoc.id, 'chunks'), limit(20)),
        );
        for (const chunkDoc of chunksSnap.docs) {
          await deleteDoc(chunkDoc.ref);
        }
        await deleteDoc(fileDoc.ref);
      }
    } catch {
      // ignore if files subcollection missing
    }
    try {
      await deleteDoc(doc(db, 'lessons', lessonId, 'content', 'main'));
    } catch {
      // ignore if content doc missing
    }
    await deleteDoc(doc(db, 'lessons', lessonId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -----------------------------------------------------------------------------
// Favorites & Reading History
// -----------------------------------------------------------------------------

export async function fetchFavorites(uid: string): Promise<FavoriteItem[]> {
  const path = `users/${uid}/favorites`;
  try {
    const q = query(collection(db, 'users', uid, 'favorites'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FavoriteItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addFavorite(uid: string, lesson: Lesson): Promise<void> {
  const path = `users/${uid}/favorites/${lesson.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'favorites', lesson.id), {
      userId: uid,
      lessonId: lesson.id,
      subjectId: lesson.subjectId,
      title: clampString(lesson.title, LIMITS.lessonTitleMax),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeFavorite(uid: string, lessonId: string): Promise<void> {
  const path = `users/${uid}/favorites/${lessonId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'favorites', lessonId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchHistory(uid: string): Promise<HistoryItem[]> {
  const path = `users/${uid}/history`;
  try {
    const q = query(collection(db, 'users', uid, 'history'), limit(100));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as HistoryItem);
    list.sort((a, b) => (b.lastReadAt?.toMillis() ?? 0) - (a.lastReadAt?.toMillis() ?? 0));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertHistoryItem(
  uid: string,
  lesson: Lesson,
  scrollPercent: number,
): Promise<void> {
  const path = `users/${uid}/history/${lesson.id}`;
  const clampedPct = Math.max(0, Math.min(100, Math.round(scrollPercent)));
  try {
    const ref = doc(db, 'users', uid, 'history', lesson.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        subjectId: lesson.subjectId,
        title: clampString(lesson.title, LIMITS.lessonTitleMax),
        scrollPercent: clampedPct,
        lastReadAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        lessonId: lesson.id,
        subjectId: lesson.subjectId,
        title: clampString(lesson.title, LIMITS.lessonTitleMax),
        scrollPercent: clampedPct,
        lastReadAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// -----------------------------------------------------------------------------
// Wave Payments (Manual Admin Verification Only)
// -----------------------------------------------------------------------------

export async function fetchPayments(uid: string, isAdmin: boolean): Promise<PaymentRecord[]> {
  const path = 'payments';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(200))
      : query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as PaymentRecord);
    list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitWavePayment(params: {
  profile: UserProfile;
  senderPhone: string;
  waveReference: string;
  note: string;
}): Promise<PaymentRecord> {
  const id = makeUniqueId('wave');
  const path = `payments/${id}`;
  const ref = doc(db, 'payments', id);

  try {
    await setDoc(ref, {
      id,
      userId: params.profile.uid,
      userEmail: clampString(params.profile.email, LIMITS.emailMax).toLowerCase(),
      userName: clampString(params.profile.displayName || 'Élève', LIMITS.displayNameMax),
      senderPhone: clampString(params.senderPhone, LIMITS.senderPhoneMax),
      waveReference: clampString(params.waveReference, LIMITS.waveRefMax),
      amount: SUBSCRIPTION_PRICE_FCFA,
      currency: 'FCFA',
      method: 'wave',
      status: 'pending',
      planDays: PLAN_DURATION_DAYS,
      note: clampString(params.note, LIMITS.paymentNoteMax),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      reviewedAt: null,
      reviewedBy: null,
    });
    const snap = await getDoc(ref);
    return snap.data() as PaymentRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function approvePaymentAtomic(
  payment: PaymentRecord,
  adminUid: string,
  adminNote: string,
): Promise<void> {
  const path = `payments/${payment.id}`;
  try {
    const userRef = doc(db, 'users', payment.userId);
    const userSnap = await getDoc(userRef);
    const nowMs = Date.now();
    let baseMs = nowMs;
    if (userSnap.exists()) {
      const userData = userSnap.data() as UserProfile;
      const existingExp = userData.subscriptionExpiresAt?.toMillis() ?? 0;
      if (userData.subscriptionStatus === 'active' && existingExp > nowMs) {
        baseMs = existingExp;
      }
    }
    const newExpiresAt = Timestamp.fromMillis(baseMs + payment.planDays * 24 * 60 * 60 * 1000);

    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', payment.id), {
      status: 'approved',
      note: clampString(adminNote || payment.note, LIMITS.paymentNoteMax),
      reviewedAt: serverTimestamp(),
      reviewedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    if (userSnap.exists()) {
      batch.update(userRef, {
        subscriptionStatus: 'active',
        subscriptionExpiresAt: newExpiresAt,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function rejectPayment(
  payment: PaymentRecord,
  adminUid: string,
  adminNote: string,
): Promise<void> {
  const path = `payments/${payment.id}`;
  try {
    await updateDoc(doc(db, 'payments', payment.id), {
      status: 'rejected',
      note: clampString(adminNote || payment.note, LIMITS.paymentNoteMax),
      reviewedAt: serverTimestamp(),
      reviewedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Explicit One-Click Admin Seeding (Never runs automatically on mount)
// -----------------------------------------------------------------------------

export async function seedDefaultSubjects(): Promise<void> {
  try {
    const batch = writeBatch(db);
    let added = 0;
    for (const subject of DEFAULT_SUBJECTS) {
      const ref = doc(db, 'subjects', subject.id);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) continue;
      batch.set(ref, {
        ...subject,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      added++;
    }
    if (added > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'subjects');
  }
}

export async function seedSampleLessons(authorId: string): Promise<void> {
  try {
    for (const sample of SAMPLE_LESSONS) {
      const lessonRef = doc(db, 'lessons', sample.id);
      const contentRef = doc(db, 'lessons', sample.id, 'content', 'main');
      const existing = await getDoc(lessonRef);
      if (existing.exists()) continue;
      await setDoc(lessonRef, {
        id: sample.id,
        subjectId: sample.subjectId,
        title: sample.title,
        description: sample.description,
        published: true,
        order: sample.order,
        hasPdf: false,
        hasImages: false,
        estimatedMinutes: sample.estimatedMinutes,
        authorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(contentRef, {
        lessonId: sample.id,
        body: sample.body,
        images: [],
        pdfs: [],
        aiQuestions: [],
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'lessons');
  }
}

// -----------------------------------------------------------------------------
// Lesson Documents & Files (Chunked Firestore Binary Upload + External Links)
// -----------------------------------------------------------------------------

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function fetchLessonFiles(
  lessonId: string,
): Promise<{ files: LessonFileRecord[]; locked: boolean }> {
  const path = `lessons/${lessonId}/files`;
  try {
    const q = query(collection(db, 'lessons', lessonId, 'files'), limit(50));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => d.data() as LessonFileRecord);
    list.sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
    return { files: list, locked: false };
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      return { files: [], locked: true };
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function syncLessonMediaFlags(lessonId: string): Promise<void> {
  const filesRes = await fetchLessonFiles(lessonId);
  const contentSnap = await getDoc(doc(db, 'lessons', lessonId, 'content', 'main'));
  const contentData = contentSnap.exists() ? (contentSnap.data() as LessonContent) : null;

  const hasPdf =
    filesRes.files.some((f) => f.kind === 'pdf' || f.kind === 'document') ||
    Boolean(contentData && contentData.pdfs.length > 0);
  const hasImages =
    filesRes.files.some((f) => f.kind === 'image') ||
    Boolean(contentData && contentData.images.length > 0);

  await updateDoc(doc(db, 'lessons', lessonId), {
    hasPdf,
    hasImages,
    updatedAt: serverTimestamp(),
  });
}

export async function uploadLessonDocumentFile(
  lessonId: string,
  file: File,
  customTitle?: string,
  onProgress?: (percent: number) => void,
): Promise<LessonFileRecord> {
  if (file.size === 0) {
    throw new Error('Le fichier sélectionné est vide.');
  }
  if (file.size > LIMITS.maxUploadBytes) {
    throw new Error(
      'Le fichier dépasse 4 Mo. Compressez-le ou ajoutez un lien Google Drive / HTTPS.',
    );
  }

  const fileId = makeUniqueId('doc');
  const filePath = `lessons/${lessonId}/files/${fileId}`;
  const fileName = clampString(file.name || 'document', LIMITS.fileNameMax);
  const mimeType = clampString(file.type || 'application/octet-stream', LIMITS.mimeTypeMax);
  const kind: FileKind = detectFileKind(mimeType, fileName);
  const title = clampString(
    customTitle?.trim() || fileName.replace(/\.[^.]+$/, '') || 'Document',
    LIMITS.mediaTitleMax,
  );

  const buffer = await file.arrayBuffer();
  const totalBytes = buffer.byteLength;
  const chunkSize = LIMITS.chunkRawBytes;
  const chunkCount = Math.max(1, Math.ceil(totalBytes / chunkSize));

  try {
    // 1. Create metadata document first so chunk rule exists() check passes
    await setDoc(doc(db, 'lessons', lessonId, 'files', fileId), {
      id: fileId,
      lessonId,
      title,
      fileName,
      mimeType,
      kind,
      sizeBytes: totalBytes,
      chunkCount,
      source: 'upload',
      externalUrl: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Write immutable base64 chunks sequentially with progress feedback
    for (let index = 0; index < chunkCount; index++) {
      const start = index * chunkSize;
      const end = Math.min(totalBytes, start + chunkSize);
      const slice = buffer.slice(start, end);
      const data = arrayBufferToBase64(slice);
      await setDoc(doc(db, 'lessons', lessonId, 'files', fileId, 'chunks', `c${index}`), {
        fileId,
        index,
        data,
      });
      onProgress?.(Math.round(((index + 1) / chunkCount) * 100));
    }

    // 3. Update parent lesson's hasPdf / hasImages flags
    await syncLessonMediaFlags(lessonId);

    const createdSnap = await getDoc(doc(db, 'lessons', lessonId, 'files', fileId));
    return createdSnap.data() as LessonFileRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, filePath);
  }
}

export async function addLessonExternalLinkFile(
  lessonId: string,
  params: { title: string; url: string; kind?: FileKind },
): Promise<LessonFileRecord> {
  const fileId = makeUniqueId('lnk');
  const filePath = `lessons/${lessonId}/files/${fileId}`;
  const cleanUrl = params.url.trim().slice(0, LIMITS.urlMax);
  const urlBase = cleanUrl.split('/').pop()?.split('?')[0] || 'document';
  const kind: FileKind =
    params.kind ||
    (cleanUrl.toLowerCase().includes('.pdf')
      ? 'pdf'
      : /\.(png|jpe?g|webp|gif)(\?|$)/i.test(cleanUrl)
        ? 'image'
        : 'document');

  const mimeType =
    kind === 'pdf'
      ? 'application/pdf'
      : kind === 'image'
        ? 'image/jpeg'
        : 'application/octet-stream';

  try {
    await setDoc(doc(db, 'lessons', lessonId, 'files', fileId), {
      id: fileId,
      lessonId,
      title: clampString(params.title || 'Document externe', LIMITS.mediaTitleMax),
      fileName: clampString(urlBase.slice(0, 120) || 'document', LIMITS.fileNameMax),
      mimeType,
      kind,
      sizeBytes: 0,
      chunkCount: 0,
      source: 'link',
      externalUrl: cleanUrl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await syncLessonMediaFlags(lessonId);

    const snap = await getDoc(doc(db, 'lessons', lessonId, 'files', fileId));
    return snap.data() as LessonFileRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, filePath);
  }
}

export async function downloadLessonFileBlob(
  lessonId: string,
  fileRecord: LessonFileRecord,
): Promise<Blob> {
  const path = `lessons/${lessonId}/files/${fileRecord.id}/chunks`;
  try {
    const q = query(collection(db, 'lessons', lessonId, 'files', fileRecord.id, 'chunks'), limit(20));
    const snap = await getDocs(q);
    const chunks = snap.docs
      .map((d) => d.data() as { index: number; data: string })
      .sort((a, b) => a.index - b.index);

    if (chunks.length === 0) {
      throw new Error('Contenu du document introuvable.');
    }

    const parts = chunks.map((chunk) => base64ToUint8Array(chunk.data));
    return new Blob(parts as BlobPart[], {
      type: fileRecord.mimeType || 'application/octet-stream',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteLessonFile(
  lessonId: string,
  fileRecord: LessonFileRecord,
): Promise<void> {
  const path = `lessons/${lessonId}/files/${fileRecord.id}`;
  try {
    if (fileRecord.chunkCount > 0) {
      const q = query(collection(db, 'lessons', lessonId, 'files', fileRecord.id, 'chunks'), limit(20));
      const snap = await getDocs(q);
      for (const chunkDoc of snap.docs) {
        await deleteDoc(chunkDoc.ref);
      }
    }
    await deleteDoc(doc(db, 'lessons', lessonId, 'files', fileRecord.id));
    await syncLessonMediaFlags(lessonId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
