import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, initializeFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

const ORIGINAL_DATABASE_ID = 'ai-studio-74ecbb71-0bbc-4ccd-bdbb-b03935ca3241';
const databaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  ORIGINAL_DATABASE_ID;

// Auto-detect long polling prevents 60-120s WebChannel connection stalls in iframe/proxy networks
export const db = initializeFirestore(
  app,
  { experimentalAutoDetectLongPolling: true },
  databaseId
);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Enhanced Firebase Cloud Storage retry & chunk resilience for large PDFs, notes & receipts
storage.maxUploadRetryTime = 180000;
storage.maxOperationRetryTime = 90000;

export { firebaseConfig };

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: the client is offline.');
    }
  }
}

void testConnection();
