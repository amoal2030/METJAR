import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getFirebaseEnvStatus } from './firebaseConfigStatus';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export interface FirebaseClientServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let cachedServices: FirebaseClientServices | null = null;
let firebaseInitError: string | null = null;

/** Last Firebase initialization failure, for honest in-page errors. */
export function getFirebaseInitError(): string | null {
  return firebaseInitError;
}

export function getFirebaseServices(): FirebaseClientServices | null {
  const status = getFirebaseEnvStatus();
  if (!status.isConfigured) {
    return null;
  }

  if (cachedServices) {
    return cachedServices;
  }

  // Initialization must never crash rendering: in storage/tracking-
  // blocked browsers (private windows, Edge prevention) Auth/Firestore
  // setup can throw while touching IndexedDB. Degrade to "no Firebase"
  // so the public storefront shell still renders with an in-page
  // error/retry instead of a whole-app crash. A later call retries,
  // since the block may be transient.
  try {

    const env = ((import.meta as { env?: Record<string, string | undefined> }).env ?? {}) as Record<
      string,
      string | undefined
    >;
    const firebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY!,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN!,
    projectId: env.VITE_FIREBASE_PROJECT_ID!,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET!,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID!,
    appId: env.VITE_FIREBASE_APP_ID!,
  };

    const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    const auth = getAuth(app);
    const databaseId = env.VITE_FIREBASE_DATABASE_ID?.trim();
    const db = databaseId ? getFirestore(app, databaseId) : getFirestore(app);

    cachedServices = { app, auth, db };
    firebaseInitError = null;
    return cachedServices;
  } catch (error) {
    firebaseInitError = error instanceof Error ? error.message : String(error);
    console.error('[METJAR] Firebase initialization failed:', firebaseInitError);
    return null;
  }
}

export async function testFirestoreConnection(
  db: Firestore
): Promise<{ ok: boolean; reason?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const services = getFirebaseServices();
  const currentUser = services?.auth.currentUser ?? null;

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
  };

  console.error('Firestore Error:', JSON.stringify(errInfo));
  const wrapped = new Error(JSON.stringify(errInfo)) as Error & { code?: string };
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && code) wrapped.code = code;
  throw wrapped;
}
