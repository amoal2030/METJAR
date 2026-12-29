import {
  AuthCredential,
  EmailAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  User,
  createUserWithEmailAndPassword,
  linkWithCredential,
  linkWithPopup,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AuthPortalRole,
  RoleInvitation,
  StaffPermissionKey,
  UserRole,
  UserSession,
} from '../types/metjar';
import { OperationType, getFirebaseServices, handleFirestoreError } from './firebaseClient';
import { AuthSessionState, createAuthSessionGate } from './authSessionGate';
import {
  firebaseErrorCode,
  mapAuthErrorToArabic,
  toArabicFirebaseError,
} from './firebaseErrors';

export { isEmailAlreadyInUseError, mapAuthErrorToArabic } from './firebaseErrors';

export type LoginMethod = 'google' | 'password';

export interface AuthAttemptResult {
  status: 'authenticated' | 'needs_password_link' | 'needs_email_verification';
  session?: UserSession;
  email?: string;
  pendingCredential?: AuthCredential;
  message?: string;
}

/**
 * Policy guard: enforces allowed authentication methods per portal role.
 * - Customers: Google ONLY.
 * - Employee, Organization Manager, Platform Admin: Google or Email/Password.
 */
export function isLoginMethodAllowedForPortal(
  portalRole: AuthPortalRole,
  method: LoginMethod
): boolean {
  if (portalRole === 'customer') {
    return method === 'google';
  }
  return method === 'google' || method === 'password';
}

/**
 * Policy guard: checks whether an authenticated user's server/Firestore role
 * is authorized to enter a specific role portal.
 * Customers cannot enter employee/manager/platform_admin portals by merely signing in with Google.
 */
export function isResolvedRoleAuthorizedForPortal(
  portalRole: AuthPortalRole,
  resolvedRole: UserRole
): boolean {
  // Platform-admin status takes precedence over every portal: signing in
  // through the customer, employee, or organization-manager gate must
  // still resolve to the platform-admin dashboard, never demote the
  // account to that portal's role.
  if (resolvedRole === 'platform_admin') {
    return true;
  }
  if (portalRole === 'customer') {
    return true; // Any signed-in user may check out as a customer without privilege escalation
  }
  return portalRole === resolvedRole;
}

/**
 * Effective role model: an active platform_admins record always wins over
 * users/{uid}.role, organization invitations, and claimedInviteId. A
 * profile that merely claims platform_admin without that record is not
 * trusted and falls back to customer.
 */
export function resolveEffectiveRole(params: {
  hasActivePlatformAdminRecord: boolean;
  profileRole: unknown;
}): UserRole {
  if (params.hasActivePlatformAdminRecord) {
    return 'platform_admin';
  }
  return params.profileRole === 'organization_manager' ||
    params.profileRole === 'employee' ||
    params.profileRole === 'customer'
    ? params.profileRole
    : 'customer';
}

export function canAcceptRoleInvitation(params: {
  hasActivePlatformAdminRecord: boolean;
}): boolean {
  return !params.hasActivePlatformAdminRecord;
}

export const PLATFORM_ADMIN_INVITATION_REJECTED_MESSAGE =
  'حسابك مدير منصة، ولا يمكن قبول دعوة مؤسسة أو موظف به أو تغيير دوره. سجّل الدخول بحسابك وستفتح لوحة المنصة تلقائياً.';

export function assertCanAcceptRoleInvitation(params: {
  hasActivePlatformAdminRecord: boolean;
}): void {
  if (!canAcceptRoleInvitation(params)) {
    throw new Error(PLATFORM_ADMIN_INVITATION_REJECTED_MESSAGE);
  }
}

/**
 * Email-verification gate for access. An account created with
 * email/password and later linked to Google can keep
 * user.emailVerified === false even though Google itself verified the
 * address; gating platform-admin resolution on that flag silently
 * demoted such an account to customer and signed it out. A Google
 * sign-in therefore counts as verified (mirrored in firestore.rules
 * isVerifiedUser), while password-only unverified accounts stay blocked.
 */
export function isEmailVerifiedForAccess(params: {
  emailVerified: boolean;
  providerIds: string[];
}): boolean {
  return params.emailVerified || params.providerIds.includes('google.com');
}

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

/**
 * Returns the active platform_admins record for this account, or null.
 * Rules allow reading your own platform_admins/{uid} document, so a read
 * failure is surfaced instead of silently demoting a platform admin to
 * whatever users/{uid}.role happens to say.
 */
async function fetchActivePlatformAdminRecord(
  user: User
): Promise<Record<string, unknown> | null> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  try {
    const adminSnap = await getDoc(doc(services.db, 'platform_admins', user.uid));
    if (!adminSnap.exists()) return null;
    const adminData = adminSnap.data() as Record<string, unknown>;
    return adminData.isActive === true ? adminData : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `platform_admins/${user.uid}`);
  }
}

/**
 * Resolves the user's authoritative role and tenant binding strictly from Firestore.
 * NEVER trusts client-supplied role/organizationId or localStorage.
 * An active platform_admins record always wins: users/{uid}.role, an
 * organization invitation, or claimedInviteId can never demote the
 * platform admin to customer or organization_manager.
 */
export async function resolveUserSessionFromFirestore(user: User): Promise<UserSession> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  const { db } = services;
  const providerIds = user.providerData.map((p) => p.providerId);
  // Current sign-in provider from the token — rules authorize orders
  // by this, not by linked providers.
  const signInProvider = await user
    .getIdTokenResult()
    .then((r) => (r.claims.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider ?? null)
    .catch(() => null);

  // 1. Check locked platform_admins collection (cannot be written by client SDK)
  const adminData = await fetchActivePlatformAdminRecord(user);
  const verifiedForAccess = isEmailVerifiedForAccess({
    emailVerified: user.emailVerified,
    providerIds,
  });
  if (adminData && !verifiedForAccess) {
    // Never silently demote a platform admin to customer: say exactly
    // what blocks access.
    throw new Error(
      'حسابك معتمد كمدير منصة، لكن بريدك غير مؤكد بعد. أكّد البريد عبر الرابط المرسل أو سجّل الدخول عبر Google ثم حاول مجدداً.'
    );
  }
  if (adminData) {
    return {
      userId: user.uid,
      name: user.displayName || String(adminData.name || user.email || 'Platform Admin'),
      email: user.email || '',
      emailVerified: verifiedForAccess,
      rawEmailVerified: user.emailVerified,
      signInProvider,
      providerIds,
      role: resolveEffectiveRole({
        hasActivePlatformAdminRecord: true,
        profileRole: undefined,
      }),
      orgId: null,
      branchIds: [],
      permissions: [],
    };
  }

  // 2. Read users/{uid} profile (role defaults strictly to 'customer')
  const userRef = doc(db, 'users', user.uid);
  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
  }

  if (!userSnap.exists()) {
    // First-time sign-in creates a strictly customer-only record.
    // Rules enforce role == 'customer', organizationId == null, branchIds == [], permissions == [].
    const newProfile = {
      uid: user.uid,
      email: (user.email || '').toLowerCase(),
      name: user.displayName || user.email?.split('@')[0] || 'Customer',
      role: 'customer' as UserRole,
      organizationId: null,
      branchIds: [] as string[],
      permissions: [] as StaffPermissionKey[],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(userRef, newProfile);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
    }

    return {
      userId: user.uid,
      name: newProfile.name,
      email: newProfile.email,
      emailVerified: verifiedForAccess,
      rawEmailVerified: user.emailVerified,
      signInProvider,
      providerIds,
      role: 'customer',
      orgId: null,
      branchIds: [],
      permissions: [],
    };
  }

  const data = userSnap.data();
  if (data.isActive === false) {
    throw new Error('تم تعطيل هذا الحساب من قبل الإدارة.');
  }

  const resolvedRole = resolveEffectiveRole({
    hasActivePlatformAdminRecord: false,
    profileRole: data.role,
  });

  return {
    userId: user.uid,
    name: String(data.name || user.displayName || user.email || 'User'),
    email: String(data.email || user.email || ''),
    emailVerified: verifiedForAccess,
    rawEmailVerified: user.emailVerified,
    signInProvider,
    providerIds,
    role: resolvedRole,
    orgId: typeof data.organizationId === 'string' ? data.organizationId : null,
    branchIds: Array.isArray(data.branchIds) ? (data.branchIds as string[]) : [],
    permissions: Array.isArray(data.permissions) ? (data.permissions as StaffPermissionKey[]) : [],
  };
}

export async function signInCustomerWithGoogle(): Promise<AuthAttemptResult> {
  if (!isLoginMethodAllowedForPortal('customer', 'google')) {
    throw new Error('طريقة الدخول غير مسموحة للعملاء.');
  }
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  try {
    const cred = await signInWithPopup(services.auth, buildGoogleProvider());
    await cred.user.reload().catch(() => undefined);
    const session = await resolveUserSessionFromFirestore(cred.user);
    return { status: 'authenticated', session };
  } catch (error) {
    throw new Error(mapAuthErrorToArabic(error, 'تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.'));
  }
}

/**
 * Unified sign-in (approved by محمد 2026-12-26): one place for
 * everyone — Google or email/password, no portal tabs. The role is
 * resolved strictly from Firestore (platform_admins record wins, then
 * users/{uid}.role, default customer) and the app routes by that
 * resolved role. Choosing a sign-in method never grants a role:
 * there is no self-promotion, and invitations still activate only
 * through the verified pending-invitation flow.
 */
export type UnifiedDestination = 'platform' | 'organization' | 'customer';

export function resolveUnifiedDestination(role: UserRole): UnifiedDestination {
  if (role === 'platform_admin') return 'platform';
  if (role === 'organization_manager' || role === 'employee') return 'organization';
  return 'customer';
}

export function isUnifiedLoginMethodAllowed(method: LoginMethod): boolean {
  return method === 'google' || method === 'password';
}

export async function signInUnifiedWithGoogle(): Promise<AuthAttemptResult> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  try {
    const cred = await signInWithPopup(services.auth, buildGoogleProvider());
    await cred.user.reload().catch(() => undefined);
    await cred.user.getIdToken(true).catch(() => undefined);
    const session = await resolveUserSessionFromFirestore(cred.user);
    return { status: 'authenticated', session };
  } catch (error: unknown) {
    const firebaseErr = error as {
      code?: string;
      customData?: { email?: string };
    };
    if (firebaseErr.code === 'auth/account-exists-with-different-credential') {
      const pendingCredential = OAuthProvider.credentialFromError(
        error as Parameters<typeof OAuthProvider.credentialFromError>[0]
      );
      const email = firebaseErr.customData?.email ?? '';
      if (pendingCredential) {
        return {
          status: 'needs_password_link',
          email,
          pendingCredential,
          message:
            'يوجد حساب مسجل مسبقاً بالبريد الإلكتروني وكلمة المرور. أدخل كلمة المرور للتحقق من هويتك وربط حساب Google بأمان.',
        };
      }
    }
    throw new Error(
      mapAuthErrorToArabic(error, 'تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.')
    );
  }
}

export async function signInUnifiedWithEmail(
  email: string,
  password: string
): Promise<AuthAttemptResult> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  try {
    const cred = await signInWithEmailAndPassword(services.auth, email.trim(), password);
    if (!cred.user.emailVerified) {
      await sendEmailVerification(cred.user);
      return {
        status: 'needs_email_verification',
        email: cred.user.email ?? email,
        message: 'يرجى تأكيد البريد الإلكتروني عبر الرابط المرسل قبل متابعة الدخول.',
      };
    }
    const session = await resolveUserSessionFromFirestore(cred.user);
    return { status: 'authenticated', session };
  } catch (error) {
    throw toArabicFirebaseError(error, 'تعذر تسجيل الدخول بالبريد. تحقق من بياناتك وحاول مجدداً.');
  }
}

/**
 * Unified variant of the pending-credential link: after proving the
 * password, the resolved Firestore role decides the destination; no
 * portal choice is involved and no role is granted by linking.
 */
export async function completePendingCredentialLinkUnified(
  email: string,
  password: string,
  pendingCredential: AuthCredential
): Promise<AuthAttemptResult> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  try {
    const userCred = await signInWithEmailAndPassword(services.auth, email.trim(), password);
    if (!userCred.user.emailVerified) {
      throw new Error('يجب أن يكون البريد الإلكتروني مؤكداً قبل ربط مزود دخول آخر.');
    }
    await linkWithCredential(userCred.user, pendingCredential);
    const session = await resolveUserSessionFromFirestore(userCred.user);
    return { status: 'authenticated', session };
  } catch (error) {
    throw toArabicFirebaseError(error, 'تعذر التحقق من كلمة المرور وربط حساب Google. حاول مجدداً.');
  }
}

export async function signInWithEmailForPortal(
  email: string,
  password: string,
  portalRole: AuthPortalRole
): Promise<AuthAttemptResult> {
  if (!isLoginMethodAllowedForPortal(portalRole, 'password')) {
    throw new Error('العملاء مسموح لهم بتسجيل الدخول عبر Google فقط.');
  }
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  try {
    const cred = await signInWithEmailAndPassword(services.auth, email.trim(), password);
    if (!cred.user.emailVerified) {
      await sendEmailVerification(cred.user);
      return {
        status: 'needs_email_verification',
        email: cred.user.email ?? email,
        message: 'يرجى تأكيد البريد الإلكتروني عبر الرابط المرسل قبل متابعة الوصول الإداري.',
      };
    }

    const session = await resolveUserSessionFromFirestore(cred.user);
    if (!isResolvedRoleAuthorizedForPortal(portalRole, session.role)) {
      await signOut(services.auth).catch(() => undefined);
      throw new Error(
        'هذا الحساب لا يملك صلاحية الدخول لهذه البوابة. لا يمكن الترقية التلقائية للأدوار.'
      );
    }
    return { status: 'authenticated', session };
  } catch (error) {
    throw toArabicFirebaseError(error, 'تعذر تسجيل الدخول بالبريد. تحقق من بياناتك وحاول مجدداً.');
  }
}

/**
 * Honest conditional wording: we never claim an account exists or
 * that mail definitely arrived — only that a reset link is sent when
 * the address is registered.
 */
export const PASSWORD_RESET_SENT_MESSAGE_AR =
  'إن كان هذا البريد مسجلاً في موقعي الإلكتروني، فسيصلك رابط إعادة تعيين كلمة المرور خلال دقائق. تحقق من صندوق الوارد والبريد غير المرغوب.';

/**
 * Sends a Firebase password-reset email for the email/password
 * portals. Unknown addresses resolve with the same conditional
 * message instead of leaking whether an account exists; real
 * failures (network, throttling, invalid email) throw Arabic errors.
 */
export async function requestPasswordReset(email: string): Promise<{ message: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('أدخل بريدك الإلكتروني أولاً ثم اضغط «نسيت كلمة المرور؟».');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('البريد الإلكتروني غير صحيح. تحقق من كتابته ثم حاول مجدداً.');
  }
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  try {
    await sendPasswordResetEmail(services.auth, cleanEmail);
  } catch (error) {
    const code = firebaseErrorCode(error);
    if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
      return { message: PASSWORD_RESET_SENT_MESSAGE_AR };
    }
    throw toArabicFirebaseError(error, 'تعذر إرسال رابط إعادة تعيين كلمة المرور. حاول مجدداً.');
  }
  return { message: PASSWORD_RESET_SENT_MESSAGE_AR };
}

export async function signInWithGoogleForPortal(
  portalRole: AuthPortalRole
): Promise<AuthAttemptResult> {
  if (!isLoginMethodAllowedForPortal(portalRole, 'google')) {
    throw new Error('طريقة الدخول غير مسموحة لهذه الفئة.');
  }
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }

  try {
    const cred = await signInWithPopup(services.auth, buildGoogleProvider());
    // Refresh profile/token claims (emailVerified, providers) before
    // resolving the role, so a just-linked Google provider is seen.
    await cred.user.reload().catch(() => undefined);
    await cred.user.getIdToken(true).catch(() => undefined);
    const session = await resolveUserSessionFromFirestore(cred.user);

    if (!isResolvedRoleAuthorizedForPortal(portalRole, session.role)) {
      await signOut(services.auth);
      throw new Error(
        portalRole === 'platform_admin'
          ? 'حساب Google هذا غير معتمد كمدير منصة. لا يتم منح صلاحية مدير المنصة تلقائياً.'
          : 'حساب Google هذا لا يملك دعوة أو صلاحية معتمدة لهذه البوابة.'
      );
    }

    return { status: 'authenticated', session };
  } catch (error: unknown) {
    const firebaseErr = error as {
      code?: string;
      customData?: { email?: string };
      message?: string;
    };

    if (firebaseErr.code === 'auth/account-exists-with-different-credential') {
      const pendingCredential = OAuthProvider.credentialFromError(
        error as Parameters<typeof OAuthProvider.credentialFromError>[0]
      );
      const email = firebaseErr.customData?.email ?? '';
      if (pendingCredential) {
        return {
          status: 'needs_password_link',
          email,
          pendingCredential,
          message:
            'يوجد حساب مسجل مسبقاً بالبريد الإلكتروني وكلمة المرور. أدخل كلمة المرور للتحقق من هويتك وربط حساب Google بأمان.',
        };
      }
    }
    throw new Error(
      mapAuthErrorToArabic(error, 'تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.')
    );
  }
}

/**
 * Safely links a pending Google OAuth credential to an existing Email/Password account
 * ONLY after the user proves ownership by authenticating with their password.
 */
export async function completePendingCredentialLink(
  email: string,
  password: string,
  pendingCredential: AuthCredential,
  portalRole: AuthPortalRole
): Promise<AuthAttemptResult> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }

  try {
    const userCred = await signInWithEmailAndPassword(services.auth, email.trim(), password);
    if (!userCred.user.emailVerified) {
      throw new Error('يجب أن يكون البريد الإلكتروني مؤكداً قبل ربط مزود دخول آخر.');
    }

    await linkWithCredential(userCred.user, pendingCredential);
    const session = await resolveUserSessionFromFirestore(userCred.user);

    if (!isResolvedRoleAuthorizedForPortal(portalRole, session.role)) {
      await signOut(services.auth).catch(() => undefined);
      throw new Error('تم ربط المزود لكن الحساب لا يملك صلاحية الدخول لهذه البوابة.');
    }

    return { status: 'authenticated', session };
  } catch (error) {
    throw toArabicFirebaseError(error, 'تعذر التحقق من كلمة المرور وربط حساب Google. حاول مجدداً.');
  }
}

/**
 * Links Google provider to an already signed-in Email/Password user.
 */
export async function linkGoogleToSignedInAccount(): Promise<string[]> {
  const services = getFirebaseServices();
  if (!services?.auth.currentUser) {
    throw new Error('يجب تسجيل الدخول أولاً.');
  }
  try {
    const result = await linkWithPopup(services.auth.currentUser, buildGoogleProvider());
    return result.user.providerData.map((p) => p.providerId);
  } catch (error) {
    throw toArabicFirebaseError(error, 'تعذر ربط حساب Google. حاول مجدداً.');
  }
}

/**
 * Links Email/Password provider to an already signed-in Google user.
 */
export async function linkEmailPasswordToSignedInAccount(password: string): Promise<string[]> {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!user || !user.email) {
    throw new Error('يجب تسجيل الدخول أولاً بحساب يحتوي على بريد إلكتروني.');
  }
  if (password.length < 8) {
    throw new Error('كلمة المرور يجب أن لا تقل عن 8 أحرف.');
  }
  const credential = EmailAuthProvider.credential(user.email, password);
  try {
    const result = await linkWithCredential(user, credential);
    return result.user.providerData.map((p) => p.providerId);
  } catch (error) {
    throw toArabicFirebaseError(error, 'تعذر ربط كلمة المرور بحسابك. حاول مجدداً.');
  }
}

/**
 * Registers an invited Employee or Organization Manager with Email/Password and sends verification email.
 * Never allows creating a platform_admin account.
 */
export async function registerInvitedUserWithEmail(params: {
  email: string;
  password: string;
  name: string;
}): Promise<{ needsVerification: boolean }> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  if (params.password.length < 8) {
    throw new Error('كلمة المرور يجب أن لا تقل عن 8 أحرف.');
  }
  try {
    const cred = await createUserWithEmailAndPassword(
      services.auth,
      params.email.trim(),
      params.password
    );
    if (params.name.trim()) {
      await updateProfile(cred.user, { displayName: params.name.trim() });
    }
    await sendEmailVerification(cred.user);
    return { needsVerification: true };
  } catch (error) {
    // Arabic message for the user; the original code (notably
    // auth/email-already-in-use) stays on the error for the UI.
    throw toArabicFirebaseError(error, 'تعذر إنشاء بيانات الدخول. حاول مجدداً.');
  }
}

/**
 * Fetches pending invitations strictly matching the verified user's email.
 */
function normalizeTimestampField(value: unknown): string {
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : '';
}

export async function fetchPendingInvitationsForCurrentUser(): Promise<RoleInvitation[]> {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (
    !services ||
    !user ||
    !user.email ||
    !isEmailVerifiedForAccess({
      emailVerified: user.emailVerified,
      providerIds: user.providerData.map((p) => p.providerId),
    })
  ) {
    return [];
  }
  // A platform admin is never an invitee: do not offer organization or
  // employee invitations to that account at all.
  if (await fetchActivePlatformAdminRecord(user)) {
    return [];
  }
  const invPath = 'invitations';
  try {
    const q = query(
      collection(services.db, invPath),
      where('invitedEmail', '==', user.email.toLowerCase()),
      where('status', '==', 'pending'),
      limit(10)
    );
    const snap = await getDocs(q);
    const nowMs = Date.now();
    return snap.docs
      .map((d) => {
        const raw = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          organizationId: String(raw.organizationId ?? ''),
          organizationName: String(raw.organizationName ?? ''),
          invitedEmail: String(raw.invitedEmail ?? ''),
          invitedName: String(raw.invitedName ?? ''),
          targetRole: (raw.targetRole === 'organization_manager' ? 'organization_manager' : 'employee') as 'organization_manager' | 'employee',
          branchIds: Array.isArray(raw.branchIds) ? (raw.branchIds as string[]) : [],
          permissions: Array.isArray(raw.permissions) ? (raw.permissions as StaffPermissionKey[]) : [],
          status: 'pending' as const,
          createdByUid: String(raw.createdByUid ?? ''),
          createdByName: String(raw.createdByName ?? ''),
          acceptedByUid: typeof raw.acceptedByUid === 'string' ? raw.acceptedByUid : undefined,
          createdAt: normalizeTimestampField(raw.createdAt),
          expiresAt: normalizeTimestampField(raw.expiresAt),
        };
      })
      .filter((inv) => {
        if (!inv.expiresAt) return false;
        const expMs = Date.parse(inv.expiresAt);
        return !Number.isNaN(expMs) && expMs > nowMs;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, invPath);
  }
}

/**
 * Atomically claims a verified pending invitation using writeBatch.
 * Firestore Security Rules validate that:
 * - request.auth.token.email_verified == true
 * - request.auth.token.email == invite.invitedEmail
 * - targetRole is 'employee' or 'organization_manager' (never 'platform_admin')
 * - users/{uid}.role / organizationId / branchIds / permissions match the invitation exactly.
 */
/**
 * Ensures users/{uid} exists as a plain customer profile before a
 * non-admin invitation claim, whose atomic batch updates users/{uid} and
 * would fail if the document does not exist. Platform admins never reach
 * this path: acceptRoleInvitation rejects them first. An existing legacy-
 * shaped document is left untouched here; the claim batch normalizes it.
 */
export async function ensureUserProfile(user: User): Promise<void> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  const userRef = doc(services.db, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (snap.exists()) return;
  try {
    await setDoc(userRef, {
      uid: user.uid,
      email: (user.email || '').toLowerCase(),
      name: user.displayName || user.email?.split('@')[0] || 'Customer',
      role: 'customer' as UserRole,
      organizationId: null,
      branchIds: [] as string[],
      permissions: [] as StaffPermissionKey[],
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
  }
}

export async function acceptRoleInvitation(invite: RoleInvitation): Promise<UserSession> {
  try {
    const services = getFirebaseServices();
    const user = services?.auth.currentUser;
    if (!services || !user) {
      throw new Error('يجب تسجيل الدخول أولاً لقبول الدعوة.');
    }
    if (
      !isEmailVerifiedForAccess({
        emailVerified: user.emailVerified,
        providerIds: user.providerData.map((p) => p.providerId),
      }) ||
      (user.email || '').toLowerCase() !== invite.invitedEmail.toLowerCase()
    ) {
      throw new Error('البريد الإلكتروني غير مؤكد أو لا يطابق البريد المدعو.');
    }

    // A platform admin must never be demoted by an organization/employee
    // invitation: reject clearly before writing anything.
    assertCanAcceptRoleInvitation({
      hasActivePlatformAdminRecord: Boolean(await fetchActivePlatformAdminRecord(user)),
    });

    // Ensure base customer profile exists before atomic role claim update
    await ensureUserProfile(user);

    const batch = writeBatch(services.db);
    const inviteRef = doc(services.db, 'invitations', invite.id);
    const userRef = doc(services.db, 'users', user.uid);

    batch.update(inviteRef, {
      status: 'accepted',
      acceptedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });

    batch.update(userRef, {
      name: user.displayName || invite.invitedName || user.email || 'Member',
      role: invite.targetRole,
      organizationId: invite.organizationId,
      branchIds: invite.branchIds,
      permissions: invite.permissions,
      isActive: true,
      claimedInviteId: invite.id,
      updatedAt: serverTimestamp(),
      // Normalize legacy profile docs (extra fields, missing name/branchIds/
      // isActive) in the same atomic batch; deleteField is a no-op when the
      // field is absent. Rules Action 4 allows deleting exactly these five.
      branchId: deleteField(),
      displayName: deleteField(),
      emailVerified: deleteField(),
      lastLoginAt: deleteField(),
      status: deleteField(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `invitations/${invite.id}`);
    }

    return resolveUserSessionFromFirestore(user);
  } catch (error) {
    // Never surface handleFirestoreError JSON to the invitee.
    throw toArabicFirebaseError(error, 'تعذر قبول الدعوة. تحقق من تأكيد بريدك ثم حاول مجدداً.');
  }
}

export async function createFirestoreInvitation(params: {
  organizationId: string;
  organizationName: string;
  invitedEmail: string;
  invitedName: string;
  targetRole: 'organization_manager' | 'employee';
  branchIds: string[];
  permissions: StaffPermissionKey[];
  actorName: string;
  /** Predetermined id, so organization.managerId can reference the pending invite. */
  inviteId?: string;
}): Promise<string> {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!services || !user) {
    throw new Error('يجب تسجيل الدخول بحساب Firebase مفعل لإنشاء دعوة.');
  }
  const inviteRef = params.inviteId
    ? doc(services.db, 'invitations', params.inviteId)
    : doc(collection(services.db, 'invitations'));
  const expiresAt = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);
  try {
    await setDoc(inviteRef, {
      organizationId: params.organizationId,
      organizationName: params.organizationName,
      invitedEmail: params.invitedEmail.trim().toLowerCase(),
      invitedName: params.invitedName.trim(),
      targetRole: params.targetRole,
      branchIds: params.targetRole === 'organization_manager' ? [] : params.branchIds,
      permissions: params.targetRole === 'organization_manager' ? [] : params.permissions,
      status: 'pending',
      createdByUid: user.uid,
      createdByName: params.actorName,
      createdAt: serverTimestamp(),
      expiresAt,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invitations/${inviteRef.id}`);
  }
  return inviteRef.id;
}

/** Resends the verification email to the currently signed-in user. */
export async function resendVerificationEmail(): Promise<void> {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!user) throw new Error('سجّل الدخول أولاً لإعادة إرسال رابط التحقق.');
  if (user.emailVerified) throw new Error('بريدك موثّق بالفعل.');
  try {
    await sendEmailVerification(user);
  } catch (error) {
    throw new Error(
      mapAuthErrorToArabic(error, 'تعذر إرسال رابط التحقق؛ حاول بعد قليل.')
    );
  }
}

export async function signOutFirebase(): Promise<void> {
  const services = getFirebaseServices();
  if (services) {
    await signOut(services.auth);
  }
}

export function subscribeFirebaseAuthSession(
  onUpdate: (state: AuthSessionState) => void
): () => void {
  const services = getFirebaseServices();
  if (!services) {
    onUpdate({ ready: true, session: null });
    return () => {};
  }

  // The initial auth check must never hang the app: blocked/stalled
  // IndexedDB persistence (private windows, Edge tracking prevention)
  // can delay or prevent the first onAuthStateChanged callback, and
  // role resolution can stall on Firestore. The gate proceeds as a
  // guest after a grace period; a real session arriving later still
  // replaces that provisional guest state.
  const gate = createAuthSessionGate(onUpdate);

  // Sequence guard: a slow role resolution for a previous auth state
  // (e.g. before a sign-out during a rejected portal attempt) must never
  // overwrite the session of the latest state.
  let sequence = 0;
  let unsubscribe: () => void = () => {};
  try {
    unsubscribe = onAuthStateChanged(
      services.auth,
      async (user) => {
        const current = ++sequence;
        if (!user) {
          gate.emit({ ready: true, session: null });
          return;
        }
        const providerIds = user.providerData.map((p) => p.providerId);
        const isPasswordOnlyUnverified =
          providerIds.includes('password') && !providerIds.includes('google.com') && !user.emailVerified;
        if (isPasswordOnlyUnverified) {
          gate.emit({
            ready: true,
            session: null,
            error: 'يرجى تأكيد البريد الإلكتروني عبر الرابط المرسل قبل متابعة الوصول الإداري.',
          });
          return;
        }
        try {
          const session = await resolveUserSessionFromFirestore(user);
          if (current !== sequence) return;
          gate.emit({ ready: true, session });
        } catch (error) {
          if (current !== sequence) return;
          gate.emit({
            ready: true,
            session: null,
            error: mapAuthErrorToArabic(error, 'تعذر التحقق من الصلاحيات. حاول تسجيل الدخول مجدداً.'),
          });
        }
      },
      (error) => {
        // Without an error callback an Auth initialization failure
        // (e.g. persistence unavailable) left authReady false forever.
        gate.fail(
          mapAuthErrorToArabic(error, 'تعذر التحقق من جلسة المصادقة. يمكنك تصفح المتجر كزائر.')
        );
      }
    );
  } catch (error) {
    gate.fail(
      mapAuthErrorToArabic(error, 'تعذر التحقق من جلسة المصادقة. يمكنك تصفح المتجر كزائر.')
    );
  }
  return () => {
    gate.dispose();
    unsubscribe();
  };
}
