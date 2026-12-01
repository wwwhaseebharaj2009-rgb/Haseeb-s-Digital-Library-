import {
  deleteObject,
  getBlob,
  getDownloadURL,
  getMetadata,
  listAll,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import { auth, firebaseConfig, storage } from './firebase';
import type { UploadProgressState } from '../types/marketplace';

// ============================================================================
// ENHANCED FIREBASE CLOUD STORAGE MEMORY, RESUMABLE UPLOAD & SMART CACHE ENGINE
// ============================================================================

const SESSION_META_KEY = 'hdl_storage_upload_sessions_v1';
const CACHE_DB_NAME = 'hdl_cloud_storage_vault_v1';
const CACHE_STORE_NAME = 'authorized_blobs';
const DEFAULT_MAX_LOCAL_CACHE_BYTES = 250 * 1024 * 1024; // 250 MB smart local vault

export interface ResumableUploadController {
  task: UploadTask;
  pause: () => boolean;
  resume: () => boolean;
  cancel: () => boolean;
  promise: Promise<{
    storagePath: string;
    fileName: string;
    sizeBytes: number;
    contentType: string;
    downloadUrl: string;
  }>;
}

export interface StorageFolderStat {
  folder: string;
  label: string;
  fileCount: number;
  totalBytes: number;
}

export interface StorageMemoryDiagnostics {
  cloudFolders: StorageFolderStat[];
  totalCloudFiles: number;
  totalCloudBytes: number;
  localCacheFiles: number;
  localCacheBytes: number;
  localCacheQuotaBytes: number;
  recentUploadSessions: Array<{
    taskId: string;
    fileName: string;
    storagePath: string;
    sizeBytes: number;
    status: string;
    updatedAtMs: number;
  }>;
  bucketName: string;
  scannedAtMs: number;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function sanitizeStorageFileName(rawName: string): string {
  const cleaned = (rawName || 'file')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 110);
  return cleaned || 'file';
}

function recordSessionMeta(entry: {
  taskId: string;
  fileName: string;
  storagePath: string;
  sizeBytes: number;
  status: string;
}): void {
  try {
    const raw = localStorage.getItem(SESSION_META_KEY);
    const list: Array<typeof entry & { updatedAtMs: number }> = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((x) => x.taskId !== entry.taskId);
    filtered.unshift({ ...entry, updatedAtMs: Date.now() });
    localStorage.setItem(SESSION_META_KEY, JSON.stringify(filtered.slice(0, 25)));
  } catch {
    // Ignore storage quota issues for session telemetry
  }
}

export function getRecentUploadSessions(): StorageMemoryDiagnostics['recentUploadSessions'] {
  try {
    const raw = localStorage.getItem(SESSION_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Compresses large images (covers, receipts) cleanly before upload so neither browser RAM
 * nor Cloud Storage memory is wasted. Preserves non-image files (PDF, etc.) untouched.
 */
export async function compressImageIfApplicable(
  file: File,
  maxWidth = 1600,
  quality = 0.84
): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.size <= 350 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let targetW = img.naturalWidth || img.width;
        let targetH = img.naturalHeight || img.height;
        if (targetW > maxWidth) {
          targetH = Math.round((targetH * maxWidth) / targetW);
          targetW = maxWidth;
        }
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const compressed = new File([blob], file.name.replace(/\.[^.]+$/, '.webp'), {
              type: 'image/webp',
              lastModified: Date.now(),
            });
            resolve(compressed);
          },
          'image/webp',
          quality
        );
      } catch {
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

/**
 * Starts a memory-safe, chunked resumable upload to Firebase Cloud Storage with pause/resume/cancel
 * controls and optional public-token omission (for strictly private /premium/files and /payment_receipts).
 */
export function startResumableStorageUpload(input: {
  file: File;
  storagePath: string;
  includeDownloadUrl?: boolean;
  onProgress?: (state: UploadProgressState) => void;
}): ResumableUploadController {
  const taskId = `upl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const safeName = sanitizeStorageFileName(input.file.name);
  const contentType = input.file.type || 'application/octet-stream';
  const storageRef = ref(storage, input.storagePath);

  const task = uploadBytesResumable(storageRef, input.file, {
    contentType,
    cacheControl: input.includeDownloadUrl === false ? 'private, max-age=0, no-store' : 'public, max-age=86400',
    customMetadata: {
      originalName: safeName,
      uploadedAtMs: String(Date.now()),
    },
  });

  recordSessionMeta({
    taskId,
    fileName: safeName,
    storagePath: input.storagePath,
    sizeBytes: input.file.size,
    status: 'running',
  });

  const promise = new Promise<{
    storagePath: string;
    fileName: string;
    sizeBytes: number;
    contentType: string;
    downloadUrl: string;
  }>((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        const percent =
          snapshot.totalBytes > 0
            ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
            : 0;
        input.onProgress?.({
          taskId,
          fileName: safeName,
          storagePath: input.storagePath,
          bytesTransferred: snapshot.bytesTransferred,
          totalBytes: snapshot.totalBytes,
          percent,
          state: snapshot.state === 'paused' ? 'paused' : 'running',
        });
      },
      (error) => {
        const canceled = error?.code === 'storage/canceled';
        recordSessionMeta({
          taskId,
          fileName: safeName,
          storagePath: input.storagePath,
          sizeBytes: input.file.size,
          status: canceled ? 'canceled' : 'error',
        });
        input.onProgress?.({
          taskId,
          fileName: safeName,
          storagePath: input.storagePath,
          bytesTransferred: 0,
          totalBytes: input.file.size,
          percent: 0,
          state: canceled ? 'canceled' : 'error',
          errorMessage: error.message || 'Cloud storage upload failed.',
        });
        reject(error);
      },
      async () => {
        recordSessionMeta({
          taskId,
          fileName: safeName,
          storagePath: input.storagePath,
          sizeBytes: input.file.size,
          status: 'success',
        });
        input.onProgress?.({
          taskId,
          fileName: safeName,
          storagePath: input.storagePath,
          bytesTransferred: input.file.size,
          totalBytes: input.file.size,
          percent: 100,
          state: 'success',
        });
        let downloadUrl = '';
        if (input.includeDownloadUrl !== false) {
          try {
            downloadUrl = await getDownloadURL(task.snapshot.ref);
          } catch {
            downloadUrl = '';
          }
        }
        resolve({
          storagePath: input.storagePath,
          fileName: safeName,
          sizeBytes: input.file.size,
          contentType,
          downloadUrl,
        });
      }
    );
  });

  return {
    task,
    pause: () => task.pause(),
    resume: () => task.resume(),
    cancel: () => task.cancel(),
    promise,
  };
}

export async function deleteStorageObjectSafe(storagePath: string): Promise<void> {
  if (!storagePath || !storagePath.trim()) return;
  try {
    await deleteObject(ref(storage, storagePath.trim()));
  } catch {
    // Ignore missing object
  }
}

// ============================================================================
// INDEXEDDB SMART CLIENT CACHE FOR AUTHORIZED CLOUD FILES (OFFLINE & ZERO REPEAT EGRESS)
// ============================================================================

interface CachedVaultRecord {
  storagePath: string;
  blob: Blob;
  sizeBytes: number;
  contentType: string;
  cachedAtMs: number;
  lastAccessedAtMs: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(CACHE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
        const store = db.createObjectStore(CACHE_STORE_NAME, { keyPath: 'storagePath' });
        store.createIndex('lastAccessedAtMs', 'lastAccessedAtMs', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local cache vault'));
  });
}

export async function getCachedVaultBlob(storagePath: string): Promise<Blob | null> {
  try {
    const db = await openVaultDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CACHE_STORE_NAME);
      const getReq = store.get(storagePath);
      getReq.onsuccess = () => {
        const rec = getReq.result as CachedVaultRecord | undefined;
        if (!rec?.blob) {
          resolve(null);
          return;
        }
        rec.lastAccessedAtMs = Date.now();
        store.put(rec);
        resolve(rec.blob);
      };
      getReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putCachedVaultBlob(
  storagePath: string,
  blob: Blob,
  maxQuotaBytes = DEFAULT_MAX_LOCAL_CACHE_BYTES
): Promise<void> {
  if (blob.size > maxQuotaBytes * 0.6) return; // avoid evicting entire cache for one huge video
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(CACHE_STORE_NAME);
      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const all = ((getAllReq.result as CachedVaultRecord[]) || []).sort(
          (a, b) => a.lastAccessedAtMs - b.lastAccessedAtMs
        );
        let total = all.reduce((sum, item) => sum + (item.sizeBytes || 0), 0) + blob.size;
        for (const old of all) {
          if (total <= maxQuotaBytes) break;
          if (old.storagePath !== storagePath) {
            store.delete(old.storagePath);
            total -= old.sizeBytes || 0;
          }
        }
        store.put({
          storagePath,
          blob,
          sizeBytes: blob.size,
          contentType: blob.type || 'application/octet-stream',
          cachedAtMs: Date.now(),
          lastAccessedAtMs: Date.now(),
        } satisfies CachedVaultRecord);
        resolve();
      };
      getAllReq.onerror = () => resolve();
    });
  } catch {
    // Non-blocking cache error
  }
}

export async function getVaultCacheSummary(): Promise<{ fileCount: number; totalBytes: number }> {
  try {
    const db = await openVaultDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const store = tx.objectStore(CACHE_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = (req.result as CachedVaultRecord[]) || [];
        resolve({
          fileCount: all.length,
          totalBytes: all.reduce((s, r) => s + (r.sizeBytes || 0), 0),
        });
      };
      req.onerror = () => resolve({ fileCount: 0, totalBytes: 0 });
    });
  } catch {
    return { fileCount: 0, totalBytes: 0 };
  }
}

export async function clearVaultCache(): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

/**
 * Fetches an authenticated, rule-protected file from Firebase Storage (NO public token URL leak).
 * Uses Firebase Auth ID token + Storage security rules, and caches in IndexedDB for instant repeat reads.
 */
export async function fetchAuthorizedProtectedBlob(
  storagePath: string,
  options?: { bypassCache?: boolean }
): Promise<Blob> {
  if (!storagePath || !storagePath.trim()) {
    throw new Error('Protected storage path is missing.');
  }
  const cleanPath = storagePath.trim();
  if (!options?.bypassCache) {
    const cached = await getCachedVaultBlob(cleanPath);
    if (cached) return cached;
  }

  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to access protected storage content.');
  }

  try {
    const blob = await getBlob(ref(storage, cleanPath));
    void putCachedVaultBlob(cleanPath, blob);
    return blob;
  } catch {
    // Fallback to authenticated REST fetch with Firebase ID token
    const idToken = await user.getIdToken();
    const bucket = firebaseConfig.storageBucket;
    const url = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
      bucket
    )}/o/${encodeURIComponent(cleanPath)}?alt=media`;
    const resp = await fetch(url, {
      headers: { Authorization: `Firebase ${idToken}` },
    });
    if (!resp.ok) {
      if (resp.status === 403 || resp.status === 401) {
        throw new Error('Access denied: active entitlement or owner verification is required to view this file.');
      }
      throw new Error(`Could not load protected file (${resp.status}).`);
    }
    const blob = await resp.blob();
    void putCachedVaultBlob(cleanPath, blob);
    return blob;
  }
}

// ============================================================================
// OWNER CLOUD STORAGE MEMORY & USAGE DIAGNOSTICS
// ============================================================================

async function measureStoragePrefix(prefix: string, maxItems = 120): Promise<{ count: number; bytes: number }> {
  let count = 0;
  let bytes = 0;
  try {
    const rootRef = ref(storage, prefix);
    const res = await listAll(rootRef);
    const directSlice = res.items.slice(0, maxItems);
    const metaResults = await Promise.all(
      directSlice.map(async (itemRef) => {
        try {
          const meta = await getMetadata(itemRef);
          return Number(meta.size || 0);
        } catch {
          return 0;
        }
      })
    );
    count += directSlice.length;
    bytes += metaResults.reduce((s, n) => s + n, 0);

    for (const subPrefix of res.prefixes.slice(0, 30)) {
      const subRes = await listAll(subPrefix);
      const subItems = subRes.items.slice(0, 30);
      const subMetas = await Promise.all(
        subItems.map(async (itemRef) => {
          try {
            const meta = await getMetadata(itemRef);
            return Number(meta.size || 0);
          } catch {
            return 0;
          }
        })
      );
      count += subItems.length;
      bytes += subMetas.reduce((s, n) => s + n, 0);
    }
  } catch {
    // Prefix may not exist yet or rules restrict read
  }
  return { count, bytes };
}

export async function runStorageMemoryDiagnostics(): Promise<StorageMemoryDiagnostics> {
  const folderSpecs = [
    { folder: 'premium/files', label: 'Protected Premium Files (/premium/files)' },
    { folder: 'premium/covers', label: 'Marketplace Product Covers (/premium/covers)' },
    { folder: 'payment_receipts', label: 'Payment Verification Receipts (/payment_receipts)' },
    { folder: 'books/pdfs', label: 'Digital Library PDFs (/books/pdfs)' },
    { folder: 'books/covers', label: 'Library Book Covers (/books/covers)' },
    { folder: 'community/media', label: 'Community Media Vault (/community/media)' },
  ];

  const [cloudStats, localVault] = await Promise.all([
    Promise.all(
      folderSpecs.map(async (spec) => {
        const res = await measureStoragePrefix(spec.folder);
        return {
          folder: spec.folder,
          label: spec.label,
          fileCount: res.count,
          totalBytes: res.bytes,
        } satisfies StorageFolderStat;
      })
    ),
    getVaultCacheSummary(),
  ]);

  return {
    cloudFolders: cloudStats,
    totalCloudFiles: cloudStats.reduce((s, f) => s + f.fileCount, 0),
    totalCloudBytes: cloudStats.reduce((s, f) => s + f.totalBytes, 0),
    localCacheFiles: localVault.fileCount,
    localCacheBytes: localVault.totalBytes,
    localCacheQuotaBytes: DEFAULT_MAX_LOCAL_CACHE_BYTES,
    recentUploadSessions: getRecentUploadSessions(),
    bucketName: firebaseConfig.storageBucket,
    scannedAtMs: Date.now(),
  };
}
