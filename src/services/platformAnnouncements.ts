import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentData,
} from 'firebase/firestore';
import { getFirebaseServices } from './firebaseClient';
import { mapFirebaseErrorToArabic } from './firebaseErrors';

/**
 * Platform announcements (محمد 2026-12-26): the platform owner posts
 * announcements that appear on the home page of organization
 * managers and/or employees, below the subscription strip and the
 * welcome heading. Never shown to customers.
 *
 * Stored in platformAnnouncements/{id}. Rules are prepared in
 * firestore.rules (owner writes; org managers/employees read) and
 * need the owner's approval to publish — until then reads/writes
 * fail and the UI says so honestly.
 */

/** Default seconds each announcement slide stays before auto-advancing. */
export const DEFAULT_ANNOUNCEMENT_SLIDE_SECONDS = 5;

/** Owner-set slide interval, clamped to a sane 2–60 seconds. */
export function normalizeAnnouncementSlideSeconds(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_ANNOUNCEMENT_SLIDE_SECONDS;
  return Math.min(60, Math.max(2, Math.round(n)));
}

export type AnnouncementAudience = 'all' | 'managers' | 'employees';
export type AnnouncementStatus = 'active' | 'paused';

export interface PlatformAnnouncement {
  id: string;
  title: string;
  body: string;
  imageUrl: string;
  linkUrl: string;
  linkLabel: string;
  audience: AnnouncementAudience;
  status: AnnouncementStatus;
  /** ISO date-time or null = no expiry. */
  expiresAt: string | null;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementInput {
  title: string;
  body: string;
  imageUrl: string;
  linkUrl: string;
  linkLabel: string;
  audience: AnnouncementAudience;
  status: AnnouncementStatus;
  expiresAt: string | null;
}

export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, { ar: string; en: string }> = {
  all: { ar: 'الكل (مديرو مؤسسات وموظفون)', en: 'Everyone (managers & employees)' },
  managers: { ar: 'مديرو المؤسسات فقط', en: 'Organization managers only' },
  employees: { ar: 'الموظفون فقط', en: 'Employees only' },
};

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
};

/** Arabic validation message, or null when the input is valid. */
export function validateAnnouncement(input: AnnouncementInput): string | null {
  if (input.title.trim().length < 2) return 'اكتب عنوان الإعلان.';
  if (input.title.trim().length > 140) return 'عنوان الإعلان طويل؛ اختصره إلى 140 حرفاً.';
  if (input.body.trim().length < 2) return 'اكتب نص الإعلان.';
  if (input.body.trim().length > 1000) return 'نص الإعلان طويل؛ اختصره إلى 1000 حرف.';
  if (input.imageUrl.trim() && !isHttpUrl(input.imageUrl.trim()))
    return 'رابط الصورة غير صحيح؛ الصق رابطاً يبدأ بـ https.';
  if (input.linkUrl.trim() && !isHttpUrl(input.linkUrl.trim()))
    return 'رابط الإعلان غير صحيح؛ الصق رابطاً يبدأ بـ https.';
  if (input.linkLabel.trim().length > 60) return 'نص زر الرابط طويل؛ اختصره.';
  if (!['all', 'managers', 'employees'].includes(input.audience)) return 'اختر جمهور الإعلان.';
  if (input.expiresAt && Number.isNaN(Date.parse(input.expiresAt)))
    return 'تاريخ انتهاء الإعلان غير صحيح.';
  return null;
}

/**
 * Which announcements a signed-in org user sees on their home:
 * active, not expired, addressed to their role. Customers and the
 * platform admin never see them here.
 */
export function visibleAnnouncementsForRole(
  items: PlatformAnnouncement[],
  role: string | undefined,
  now: Date = new Date()
): PlatformAnnouncement[] {
  if (role !== 'organization_manager' && role !== 'employee') return [];
  const mine: AnnouncementAudience = role === 'organization_manager' ? 'managers' : 'employees';
  return items
    .filter((a) => a.status === 'active')
    .filter((a) => a.audience === 'all' || a.audience === mine)
    .filter((a) => !a.expiresAt || Date.parse(a.expiresAt) > now.getTime())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function requireDb() {
  const services = getFirebaseServices();
  if (!services) throw new Error('تعذر الاتصال بقاعدة البيانات.');
  return services.db;
}

const asString = (v: unknown): string => (typeof v === 'string' ? v : '');

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return '';
}

export function announcementFromFirestore(id: string, data: DocumentData): PlatformAnnouncement {
  const d = data as Record<string, unknown>;
  return {
    id,
    title: asString(d.title),
    body: asString(d.body),
    imageUrl: isHttpUrl(asString(d.imageUrl)) ? asString(d.imageUrl) : '',
    linkUrl: isHttpUrl(asString(d.linkUrl)) ? asString(d.linkUrl) : '',
    linkLabel: asString(d.linkLabel),
    audience: (['all', 'managers', 'employees'].includes(d.audience as string)
      ? d.audience
      : 'all') as AnnouncementAudience,
    status: d.status === 'paused' ? 'paused' : 'active',
    expiresAt: d.expiresAt ? timestampToIso(d.expiresAt) || null : null,
    createdByUid: asString(d.createdByUid),
    createdAt: timestampToIso(d.createdAt),
    updatedAt: timestampToIso(d.updatedAt),
  };
}

const RULES_HINT =
  'إعلانات المنصة تعمل بعد نشر قواعد موقعي الإلكتروني المحدّثة بإذن صاحب المنصة على قاعدة موقعي الإلكتروني فقط.';

export function subscribePlatformAnnouncements(
  onData: (items: PlatformAnnouncement[]) => void,
  onError: (error: Error) => void,
  role?: string
): () => void {
  const db = requireDb();
  // Staff rules only allow active announcements addressed to their role,
  // and Firestore rejects a list query it cannot prove matches the rules.
  // Constrain the query exactly (status + audience); expiry (incl. null)
  // cannot be expressed as one query, so it is filtered client-side and
  // the list rule deliberately does not gate on it. The owner reads all.
  const mine: AnnouncementAudience | null =
    role === 'organization_manager' ? 'managers' : role === 'employee' ? 'employees' : null;
  const q = mine
    ? query(
        collection(db, 'platformAnnouncements'),
        where('status', '==', 'active'),
        where('audience', 'in', ['all', mine])
      )
    : query(collection(db, 'platformAnnouncements'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => announcementFromFirestore(d.id, d.data()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      ),
    (err) => onError(new Error(mapFirebaseErrorToArabic(err, `تعذر تحميل إعلانات المنصة. ${RULES_HINT}`)))
  );
}

export async function savePlatformAnnouncement(
  input: AnnouncementInput,
  createdByUid: string,
  existingId?: string
): Promise<string> {
  const invalid = validateAnnouncement(input);
  if (invalid) throw new Error(invalid);
  const db = requireDb();
  const ref = existingId
    ? doc(db, 'platformAnnouncements', existingId)
    : doc(collection(db, 'platformAnnouncements'));
  const fields = {
    title: input.title.trim(),
    body: input.body.trim(),
    imageUrl: input.imageUrl.trim(),
    linkUrl: input.linkUrl.trim(),
    linkLabel: input.linkLabel.trim(),
    audience: input.audience,
    status: input.status,
    expiresAt: input.expiresAt ? Timestamp.fromDate(new Date(input.expiresAt)) : null,
  };
  try {
    if (existingId) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        id: ref.id,
        ...fields,
        createdByUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, `تعذر حفظ الإعلان. ${RULES_HINT}`));
  }
  return ref.id;
}

export async function setAnnouncementStatus(
  id: string,
  status: AnnouncementStatus
): Promise<void> {
  const db = requireDb();
  try {
    await updateDoc(doc(db, 'platformAnnouncements', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, 'تعذر تحديث حالة الإعلان.'));
  }
}

export async function deletePlatformAnnouncement(id: string): Promise<void> {
  const db = requireDb();
  try {
    await deleteDoc(doc(db, 'platformAnnouncements', id));
  } catch (error) {
    throw new Error(mapFirebaseErrorToArabic(error, 'تعذر حذف الإعلان.'));
  }
}
