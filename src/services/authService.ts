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
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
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
  if (portalRole === 'customer') {
    return true; // Any signed-in user may check out as a customer without privilege escalation
  }
  return portalRole === resolvedRole;
}

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

/**
 * Resolves the user's authoritative role and tenant binding strictly from Firestore.
 * NEVER trusts client-supplied role/organizationId or localStorage.
 */
export async function resolveUserSessionFromFirestore(user: User): Promise<UserSession> {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error('إعدادات Firebase غير مكتملة في البيئة.');
  }
  const { db } = services;
  const providerIds = user.providerData.map((p) => p.providerId);

  // 1. Check locked platform_admins collection (cannot be written by client SDK)
  const adminRef = doc(db, 'platform_admins', user.uid);
  try {
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      const adminData = adminSnap.data();
      if (adminData.isActive !== false && user.emailVerified) {
        return {
          userId: user.uid,
          name: user.displayName || String(adminData.name || user.email || 'Platform Admin'),
          email: user.email || '',
          emailVerified: user.emailVerified,
          providerIds,
          role: 'platform_admin',
          orgId: null,
          branchIds: [],
          permissions: [],
        };
      }
    }
  } catch (error) {
    // Permission denied on platform_admins for non-admins is expected if rules deny read to non-owners;
    // only rethrow unexpected errors if needed, or fall through to users/{uid}.
    const msg = error instanceof Error ? error.message : String(error);
    if (!msg.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, `platform_admins/${user.uid}`);
    }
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
      emailVerified: user.emailVerified,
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

  const resolvedRole: UserRole =
    data.role === 'organization_manager' || data.role === 'employee' || data.role === 'customer'
      ? data.role
      : 'customer';

  return {
    userId: user.uid,
    name: String(data.name || user.displayName || user.email || 'User'),
    email: String(data.email || user.email || ''),
    emailVerified: user.emailVerified,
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
  const cred = await signInWithPopup(services.auth, buildGoogleProvider());
  const session = await resolveUserSessionFromFirestore(cred.user);
  return { status: 'authenticated', session };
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
    await signOut(services.auth);
    throw new Error(
      'هذا الحساب لا يملك صلاحية الدخول لهذه البوابة. لا يمكن الترقية التلقائية للأدوار.'
    );
  }
  return { status: 'authenticated', session };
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
    const session = await resolveUserSessionFromFirestore(cred.user);

    if (!isResolvedRoleAuthorizedForPortal(portalRole, session.role)) {
      await signOut(services.auth);
      throw new Error(
        portalRole === 'platform_admin'
          ? 'حساب Google هذا غير معتمد كمدير منصة. لا يتم منح صلاحية مدير المنصة تلقائياً.'
          : 'حساب Google هذا مسجل كعميل ولا يملك دعوة أو صلاحية معتمدة لهذه البوابة.'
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
    throw error;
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

  const userCred = await signInWithEmailAndPassword(services.auth, email.trim(), password);
  if (!userCred.user.emailVerified) {
    throw new Error('يجب أن يكون البريد الإلكتروني مؤكداً قبل ربط مزود دخول آخر.');
  }

  await linkWithCredential(userCred.user, pendingCredential);
  const session = await resolveUserSessionFromFirestore(userCred.user);

  if (!isResolvedRoleAuthorizedForPortal(portalRole, session.role)) {
    await signOut(services.auth);
    throw new Error('تم ربط المزود لكن الحساب لا يملك صلاحية الدخول لهذه البوابة.');
  }

  return { status: 'authenticated', session };
}

/**
 * Links Google provider to an already signed-in Email/Password user.
 */
export async function linkGoogleToSignedInAccount(): Promise<string[]> {
  const services = getFirebaseServices();
  if (!services?.auth.currentUser) {
    throw new Error('يجب تسجيل الدخول أولاً.');
  }
  const result = await linkWithPopup(services.auth.currentUser, buildGoogleProvider());
  return result.user.providerData.map((p) => p.providerId);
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
  const result = await linkWithCredential(user, credential);
  return result.user.providerData.map((p) => p.providerId);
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
  if (!services || !user || !user.email || !user.emailVerified) {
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
export async function acceptRoleInvitation(invite: RoleInvitation): Promise<UserSession> {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!services || !user) {
    throw new Error('يجب تسجيل الدخول أولاً لقبول الدعوة.');
  }
  if (!user.emailVerified || (user.email || '').toLowerCase() !== invite.invitedEmail.toLowerCase()) {
    throw new Error('البريد الإلكتروني غير مؤكد أو لا يطابق البريد المدعو.');
  }

  // Ensure base customer profile exists before atomic role claim update
  await resolveUserSessionFromFirestore(user);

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
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invitations/${invite.id}`);
  }

  return resolveUserSessionFromFirestore(user);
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

export async function signOutFirebase(): Promise<void> {
  const services = getFirebaseServices();
  if (services) {
    await signOut(services.auth);
  }
}

export function subscribeFirebaseAuthSession(
  onUpdate: (state: { ready: boolean; session: UserSession | null; error?: string }) => void
): () => void {
  const services = getFirebaseServices();
  if (!services) {
    onUpdate({ ready: true, session: null });
    return () => {};
  }

  return onAuthStateChanged(services.auth, async (user) => {
    if (!user) {
      onUpdate({ ready: true, session: null });
      return;
    }
    const providerIds = user.providerData.map((p) => p.providerId);
    const isPasswordOnlyUnverified =
      providerIds.includes('password') && !providerIds.includes('google.com') && !user.emailVerified;
    if (isPasswordOnlyUnverified) {
      onUpdate({ ready: true, session: null });
      return;
    }
    try {
      const session = await resolveUserSessionFromFirestore(user);
      onUpdate({ ready: true, session });
    } catch (error) {
      onUpdate({
        ready: true,
        session: null,
        error: error instanceof Error ? error.message : 'تعذر التحقق من الصلاحيات.',
      });
    }
  });
}
