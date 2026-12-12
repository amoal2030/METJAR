export interface FirebaseEnvStatus {
  projectId: string;
  webAppName: string;
  isConfigured: boolean;
  missingVars: string[];
  mode: 'local_phase_1' | 'firebase_ready';
}

const REQUIRED_VARS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export function getFirebaseEnvStatus(): FirebaseEnvStatus {
  const env = ((import.meta as { env?: Record<string, string | undefined> }).env ?? {}) as Record<
    string,
    string | undefined
  >;
  const missingVars = REQUIRED_VARS.filter((key) => !env[key] || env[key]?.trim() === '');
  const projectId = env.VITE_FIREBASE_PROJECT_ID?.trim() || 'maneom-matkar';
  const isConfigured = missingVars.length === 0;

  return {
    projectId,
    webAppName: 'Metjar Web',
    isConfigured,
    missingVars: [...missingVars],
    mode: isConfigured ? 'firebase_ready' : 'local_phase_1',
  };
}
