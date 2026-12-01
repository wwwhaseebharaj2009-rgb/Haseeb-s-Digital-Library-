import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { auth } from './firebase';
import type {
  DriveFileItem,
  SpreadsheetMetadata,
  SpreadsheetTabInfo,
} from '../types/library';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

export interface WorkspaceSessionState {
  connected: boolean;
  accessToken: string | null;
  expiresAt: number;
  accountEmail: string;
}

// Held strictly in memory only — never persisted in localStorage or sessionStorage
let memorySession: WorkspaceSessionState = {
  connected: false,
  accessToken: null,
  expiresAt: 0,
  accountEmail: '',
};

const sessionListeners = new Set<(session: WorkspaceSessionState) => void>();

function notifySessionListeners() {
  const snapshot = getGoogleWorkspaceSession();
  sessionListeners.forEach((cb) => cb(snapshot));
}

export function getGoogleWorkspaceSession(): WorkspaceSessionState {
  if (memorySession.accessToken && Date.now() >= memorySession.expiresAt) {
    memorySession = {
      connected: false,
      accessToken: null,
      expiresAt: 0,
      accountEmail: '',
    };
  }
  return { ...memorySession };
}

export function subscribeGoogleWorkspaceSession(
  callback: (session: WorkspaceSessionState) => void
): () => void {
  sessionListeners.add(callback);
  callback(getGoogleWorkspaceSession());
  return () => {
    sessionListeners.delete(callback);
  };
}

export function clearGoogleWorkspaceSession(): void {
  memorySession = {
    connected: false,
    accessToken: null,
    expiresAt: 0,
    accountEmail: '',
  };
  notifySessionListeners();
}

function getActiveTokenOrThrow(): string {
  const session = getGoogleWorkspaceSession();
  if (!session.connected || !session.accessToken) {
    throw new Error('Connect your Google Drive & Sheets session first.');
  }
  return session.accessToken;
}

export async function connectGoogleWorkspace(forceAccountSelect = true): Promise<WorkspaceSessionState> {
  const provider = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
  if (forceAccountSelect) {
    provider.setCustomParameters({ prompt: 'select_account consent' });
  } else {
    provider.setCustomParameters({ prompt: 'consent' });
  }

  let result;
  const currentUser = auth.currentUser;

  if (currentUser) {
    const hasGoogleProvider = currentUser.providerData.some(
      (p) => p.providerId === 'google.com'
    );
    if (hasGoogleProvider) {
      try {
        result = await reauthenticateWithPopup(currentUser, provider);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/user-mismatch') {
          throw new Error(
            'Please choose the same Google account linked to your current library sign-in.'
          );
        }
        throw err;
      }
    } else {
      try {
        result = await linkWithPopup(currentUser, provider);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/credential-already-in-use' || code === 'auth/provider-already-linked') {
          result = await reauthenticateWithPopup(currentUser, provider);
        } else {
          throw err;
        }
      }
    }
  } else {
    result = await signInWithPopup(auth, provider);
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken;
  if (!accessToken) {
    throw new Error(
      'Google did not return an access token for Drive & Sheets. Please grant access in the Google pop-up and try again.'
    );
  }

  memorySession = {
    connected: true,
    accessToken,
    // Google OAuth access tokens typically last 60 min; refresh proactively after 50 min
    expiresAt: Date.now() + 50 * 60 * 1000,
    accountEmail: result.user.email || auth.currentUser?.email || 'Connected Google Account',
  };
  notifySessionListeners();
  return getGoogleWorkspaceSession();
}

async function parseGoogleApiResponse<T>(res: Response): Promise<T> {
  if (res.status === 401) {
    clearGoogleWorkspaceSession();
    throw new Error('Your Google Workspace session expired. Please reconnect Google Drive & Sheets.');
  }
  const text = await res.text();
  let json: unknown = {};
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = { error: { message: text } };
    }
  }
  if (!res.ok) {
    const errObj = json as { error?: { message?: string } };
    throw new Error(errObj?.error?.message || `Google API error (${res.status})`);
  }
  return json as T;
}

// ============================================================================
// GOOGLE DRIVE API v3
// ============================================================================

export async function listDriveFiles(options?: {
  query?: string;
  mimeTypeFilter?: 'all' | 'pdf' | 'docs' | 'sheets';
  pageToken?: string;
  pageSize?: number;
}): Promise<{ files: DriveFileItem[]; nextPageToken?: string }> {
  const token = getActiveTokenOrThrow();
  const clauses: string[] = ['trashed = false'];

  if (options?.mimeTypeFilter === 'pdf') {
    clauses.push("mimeType = 'application/pdf'");
  } else if (options?.mimeTypeFilter === 'sheets') {
    clauses.push("mimeType = 'application/vnd.google-apps.spreadsheet'");
  } else if (options?.mimeTypeFilter === 'docs') {
    clauses.push(
      "(mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.google-apps.presentation' or mimeType = 'application/pdf')"
    );
  }

  const safeQuery = (options?.query || '').trim().replace(/'/g, "\\'");
  if (safeQuery) {
    clauses.push(`name contains '${safeQuery}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(options?.pageSize ?? 25),
    orderBy: 'modifiedTime desc',
    fields:
      'nextPageToken, files(id, name, mimeType, size, modifiedTime, webViewLink, webContentLink, iconLink)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });
  if (options?.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  return parseGoogleApiResponse<{ files: DriveFileItem[]; nextPageToken?: string }>(res);
}

export async function uploadFileToDrive(input: {
  file: Blob;
  name: string;
  mimeType: string;
}): Promise<DriveFileItem> {
  const token = getActiveTokenOrThrow();
  const metadata = {
    name: input.name,
    mimeType: input.mimeType || 'application/octet-stream',
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', input.file, input.name);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink,webContentLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }
  );

  return parseGoogleApiResponse<DriveFileItem>(res);
}

export function buildDriveShareUrl(file: DriveFileItem): string {
  if (file.webViewLink) return file.webViewLink;
  if (file.webContentLink) return file.webContentLink;
  return `https://drive.google.com/file/d/${file.id}/view`;
}

// ============================================================================
// GOOGLE SHEETS API v4
// ============================================================================

export async function getSpreadsheetMetadata(
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const token = getActiveTokenOrThrow();
  const params = new URLSearchParams({
    fields:
      'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))',
  });

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  const data = await parseGoogleApiResponse<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(res);

  const tabs: SpreadsheetTabInfo[] = (data.sheets || [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Sheet',
      rowCount: s.properties?.gridProperties?.rowCount,
      columnCount: s.properties?.gridProperties?.columnCount,
    }));

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    tabs,
  };
}

function quoteSheetTabName(tabTitle: string): string {
  return `'${tabTitle.replace(/'/g, "''")}'`;
}

export async function readSheetValues(
  spreadsheetId: string,
  tabTitle: string,
  rangeSuffix = 'A1:Z100'
): Promise<string[][]> {
  const token = getActiveTokenOrThrow();
  const fullRange = `${quoteSheetTabName(tabTitle)}!${rangeSuffix}`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(fullRange)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const data = await parseGoogleApiResponse<{ values?: string[][] }>(res);
  return data.values || [];
}

export async function createSpreadsheet(input: {
  title: string;
  sheetTitle: string;
  headers: string[];
  rows: (string | number | boolean)[][];
}): Promise<SpreadsheetMetadata> {
  const token = getActiveTokenOrThrow();
  const cleanTitle = input.title.trim() || "Haseeb's Digital Library Sheet";
  const cleanTab = input.sheetTitle.trim() || 'Records';

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title: cleanTitle },
      sheets: [{ properties: { title: cleanTab } }],
    }),
  });

  const created = await parseGoogleApiResponse<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(createRes);

  const actualTabName = created.sheets?.[0]?.properties?.title || cleanTab;
  const allRows: (string | number | boolean)[][] = [];
  if (input.headers.length > 0) allRows.push(input.headers);
  input.rows.forEach((r) => allRows.push(r));

  if (allRows.length > 0) {
    const range = `${quoteSheetTabName(actualTabName)}!A1`;
    const putRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ values: allRows }),
      }
    );
    await parseGoogleApiResponse(putRes);
  }

  return getSpreadsheetMetadata(created.spreadsheetId);
}

export async function appendSheetRows(
  spreadsheetId: string,
  tabTitle: string,
  rows: (string | number | boolean)[][]
): Promise<void> {
  if (rows.length === 0) return;
  const token = getActiveTokenOrThrow();
  const range = `${quoteSheetTabName(tabTitle)}!A1`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );
  await parseGoogleApiResponse(res);
}

export async function replaceSheetValues(
  spreadsheetId: string,
  tabTitle: string,
  rows: (string | number | boolean)[][]
): Promise<void> {
  const token = getActiveTokenOrThrow();
  const clearRange = `${quoteSheetTabName(tabTitle)}!A1:ZZ5000`;
  const clearRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  await parseGoogleApiResponse(clearRes);

  if (rows.length === 0) return;
  const writeRange = `${quoteSheetTabName(tabTitle)}!A1`;
  const putRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );
  await parseGoogleApiResponse(putRes);
}
