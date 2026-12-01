import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  HardDrive,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Table2,
  Upload,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  appendSheetRows,
  buildDriveShareUrl,
  clearGoogleWorkspaceSession,
  connectGoogleWorkspace,
  createSpreadsheet,
  getGoogleWorkspaceSession,
  getSpreadsheetMetadata,
  listDriveFiles,
  readSheetValues,
  replaceSheetValues,
  subscribeGoogleWorkspaceSession,
  uploadFileToDrive,
  type WorkspaceSessionState,
} from '../lib/googleWorkspaceService';
import { formatFileSize, formatTimestamp } from '../lib/validation';
import type {
  BookResource,
  ContributionItem,
  DriveFileItem,
  SpreadsheetMetadata,
  UserProfile,
} from '../types/library';

interface AdminWorkspacePanelProps {
  books: BookResource[];
  users: UserProfile[];
  contributions: ContributionItem[];
  onImportDriveBook?: (payload: { title: string; url: string }) => void;
}

type PendingAction =
  | {
      kind: 'create_sheet';
      title: string;
      sheetTitle: string;
      headers: string[];
      rows: (string | number | boolean)[][];
      summary: string;
    }
  | {
      kind: 'append_row';
      spreadsheetId: string;
      tabTitle: string;
      rowValues: string[];
      summary: string;
    }
  | {
      kind: 'sync_catalog_sheet';
      spreadsheetId: string;
      tabTitle: string;
      rows: (string | number | boolean)[][];
      summary: string;
    }
  | {
      kind: 'upload_drive';
      file: File;
      summary: string;
    };

export function AdminWorkspacePanel({
  books,
  users,
  contributions,
  onImportDriveBook,
}: AdminWorkspacePanelProps) {
  const { showToast } = useToast();
  const [session, setSession] = useState<WorkspaceSessionState>(getGoogleWorkspaceSession);
  const [connecting, setConnecting] = useState(false);

  // Google Sheets state
  const [spreadsheets, setSpreadsheets] = useState<DriveFileItem[]>([]);
  const [drivePdfs, setDrivePdfs] = useState<DriveFileItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);

  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [newTabTitle, setNewTabTitle] = useState('Records');
  const [newHeadersText, setNewHeadersText] = useState('Title, Subject, Category, Type, Notes');

  const [activeSheetMeta, setActiveSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTabTitle, setSelectedTabTitle] = useState('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [appendRowText, setAppendRowText] = useState('');

  // Drive upload
  const [driveUploadFile, setDriveUploadFile] = useState<File | null>(null);

  // Explicit confirmation modal before any Google Drive/Sheet write
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [executingAction, setExecutingAction] = useState(false);

  useEffect(() => {
    return subscribeGoogleWorkspaceSession(setSession);
  }, []);

  const refreshWorkspaceLists = async () => {
    setLoadingDrive(true);
    try {
      const [sheetsRes, docsRes] = await Promise.all([
        listDriveFiles({ mimeTypeFilter: 'sheets', pageSize: 20 }),
        listDriveFiles({ mimeTypeFilter: 'docs', pageSize: 20 }),
      ]);
      setSpreadsheets(sheetsRes.files || []);
      setDrivePdfs(docsRes.files || []);
    } catch (err) {
      showToast(
        'Could not list Drive items',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLoadingDrive(false);
    }
  };

  useEffect(() => {
    if (!session.connected) {
      setSpreadsheets([]);
      setDrivePdfs([]);
      setActiveSheetMeta(null);
      setSheetRows([]);
      return;
    }
    void refreshWorkspaceLists();
  }, [session.connected]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await connectGoogleWorkspace(true);
      showToast('Google Drive & Sheets connected', 'success');
    } catch (err) {
      showToast(
        'Connection failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleOpenSpreadsheet = async (spreadsheetId: string) => {
    setLoadingSheet(true);
    try {
      const meta = await getSpreadsheetMetadata(spreadsheetId);
      setActiveSheetMeta(meta);
      const firstTab = meta.tabs[0]?.title || '';
      setSelectedTabTitle(firstTab);
      if (firstTab) {
        const vals = await readSheetValues(meta.spreadsheetId, firstTab);
        setSheetRows(vals);
      } else {
        setSheetRows([]);
      }
    } catch (err) {
      showToast(
        'Failed to load Google Sheet',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLoadingSheet(false);
    }
  };

  const handleSwitchTab = async (tabTitle: string) => {
    if (!activeSheetMeta) return;
    setSelectedTabTitle(tabTitle);
    setLoadingSheet(true);
    try {
      const vals = await readSheetValues(activeSheetMeta.spreadsheetId, tabTitle);
      setSheetRows(vals);
    } catch (err) {
      showToast(
        'Could not read sheet tab',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setLoadingSheet(false);
    }
  };

  const buildCatalogRows = (): { headers: string[]; rows: (string | number | boolean)[][] } => {
    const headers = [
      'Book ID',
      'Title',
      'Subject',
      'Category',
      'Resource Type',
      'Source',
      'Featured',
      'Published',
      'Resource URL',
    ];
    const rows = books.map((b) => [
      b.id,
      b.title,
      b.subject,
      b.category,
      b.resourceType,
      b.uploadSource || 'file',
      b.featured ? 'Yes' : 'No',
      b.published ? 'Published' : 'Draft',
      b.pdfUrl || '',
    ]);
    return { headers, rows };
  };

  const requestCreateBlankSheet = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newSheetTitle.trim() || `MDCAT Blaze Custom Sheet (${new Date().toLocaleDateString()})`;
    const sheetTitle = newTabTitle.trim() || 'Records';
    const headers = newHeadersText
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);

    setPendingAction({
      kind: 'create_sheet',
      title,
      sheetTitle,
      headers: headers.length > 0 ? headers : ['Column 1', 'Column 2', 'Column 3'],
      rows: [],
      summary: `Create a new Google Sheet named "${title}" in your Google Drive with tab "${sheetTitle}".`,
    });
  };

  const requestCreatePresetSheet = (preset: 'catalog' | 'students' | 'contributions') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (preset === 'catalog') {
      const { headers, rows } = buildCatalogRows();
      setPendingAction({
        kind: 'create_sheet',
        title: `Haseeb Library Catalog (${stamp})`,
        sheetTitle: 'Library Catalog',
        headers,
        rows,
        summary: `Create a Google Sheet exporting all ${rows.length} library books and notes.`,
      });
    } else if (preset === 'students') {
      const headers = ['UID', 'Full Name', 'Email', 'Role', 'Joined'];
      const rows = users.map((u) => [
        u.uid,
        u.fullName,
        u.email,
        u.role,
        formatTimestamp(u.createdAt),
      ]);
      setPendingAction({
        kind: 'create_sheet',
        title: `MDCAT Blaze Registered Accounts (${stamp})`,
        sheetTitle: 'Accounts',
        headers,
        rows,
        summary: `Create a Google Sheet listing ${rows.length} registered accounts from the Admin Portal.`,
      });
    } else {
      const headers = ['ID', 'Title', 'Subject', 'Category', 'Submitted By', 'Status', 'Date'];
      const rows = contributions.map((c) => [
        c.id,
        c.title,
        c.subject,
        c.category,
        c.submittedByName,
        c.status,
        formatTimestamp(c.createdAt),
      ]);
      setPendingAction({
        kind: 'create_sheet',
        title: `Student Contributions Tracker (${stamp})`,
        sheetTitle: 'Contributions',
        headers,
        rows,
        summary: `Create a Google Sheet exporting ${rows.length} student resource contributions.`,
      });
    }
  };

  const executePendingAction = async () => {
    if (!pendingAction || executingAction) return;
    setExecutingAction(true);
    try {
      if (pendingAction.kind === 'create_sheet') {
        const meta = await createSpreadsheet({
          title: pendingAction.title,
          sheetTitle: pendingAction.sheetTitle,
          headers: pendingAction.headers,
          rows: pendingAction.rows,
        });
        setNewSheetTitle('');
        setActiveSheetMeta(meta);
        const firstTab = meta.tabs[0]?.title || pendingAction.sheetTitle;
        setSelectedTabTitle(firstTab);
        const vals = await readSheetValues(meta.spreadsheetId, firstTab);
        setSheetRows(vals);
        await refreshWorkspaceLists();
        showToast('Google Sheet created', 'success', `"${meta.title}" is ready.`);
      } else if (pendingAction.kind === 'append_row') {
        await appendSheetRows(pendingAction.spreadsheetId, pendingAction.tabTitle, [
          pendingAction.rowValues,
        ]);
        setAppendRowText('');
        const vals = await readSheetValues(pendingAction.spreadsheetId, pendingAction.tabTitle);
        setSheetRows(vals);
        showToast('Row added to Google Sheet', 'success');
      } else if (pendingAction.kind === 'sync_catalog_sheet') {
        await replaceSheetValues(
          pendingAction.spreadsheetId,
          pendingAction.tabTitle,
          pendingAction.rows
        );
        const vals = await readSheetValues(pendingAction.spreadsheetId, pendingAction.tabTitle);
        setSheetRows(vals);
        showToast('Library catalog synced to Google Sheet', 'success');
      } else if (pendingAction.kind === 'upload_drive') {
        const uploaded = await uploadFileToDrive({
          file: pendingAction.file,
          name: pendingAction.file.name,
          mimeType: pendingAction.file.type || 'application/octet-stream',
        });
        setDriveUploadFile(null);
        await refreshWorkspaceLists();
        showToast('Uploaded to Google Drive', 'success', uploaded.name);
      }
      setPendingAction(null);
    } catch (err) {
      showToast(
        'Action failed',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setExecutingAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Connection Card */}
      <section className="rounded-2xl border border-emerald-950/10 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Google Drive &amp; Google Sheets Admin Workspace
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {session.connected
                ? `Connected for this browser session as ${session.accountEmail}. Create spreadsheets, manage sheet tabs, or import Drive files.`
                : 'Connect your Google account for this session to create Google Sheets, sync catalogs, and manage Drive resources.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {session.connected ? (
            <>
              <button
                type="button"
                disabled={loadingDrive}
                onClick={() => void refreshWorkspaceLists()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDrive ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => clearGoogleWorkspaceSession()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect Session
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnect()}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {connecting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <HardDrive className="w-4 h-4" />
              )}
              {connecting ? 'Connecting...' : 'Connect Google Drive & Sheets'}
            </button>
          )}
        </div>
      </section>

      {session.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Create Google Sheets + Upload to Drive */}
          <div className="lg:col-span-5 space-y-6">
            {/* Quick-Create Preset Sheets */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Create Google Sheet from Portal Data
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Generate a live Google Sheet in your Google Drive with one click.
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => requestCreatePresetSheet('catalog')}
                  className="w-full min-h-[42px] flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-100/70"
                >
                  <span>Export Library Catalog ({books.length} books)</span>
                  <Plus className="w-4 h-4 text-emerald-700" />
                </button>
                <button
                  type="button"
                  onClick={() => requestCreatePresetSheet('students')}
                  className="w-full min-h-[42px] flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <span>Export Registered Accounts ({users.length} users)</span>
                  <Plus className="w-4 h-4 text-emerald-700" />
                </button>
                <button
                  type="button"
                  onClick={() => requestCreatePresetSheet('contributions')}
                  className="w-full min-h-[42px] flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <span>Export Student Contributions ({contributions.length})</span>
                  <Plus className="w-4 h-4 text-emerald-700" />
                </button>
              </div>
            </section>

            {/* Create Custom Google Sheet */}
            <form
              onSubmit={requestCreateBlankSheet}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5"
            >
              <div className="flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Create Custom Google Sheet
                </h3>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Spreadsheet Title
                </label>
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  placeholder="e.g., MDCAT 2026 Test Schedule"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial Tab Name
                </label>
                <input
                  type="text"
                  value={newTabTitle}
                  onChange={(e) => setNewTabTitle(e.target.value)}
                  placeholder="e.g., Schedule"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Header Columns (comma-separated)
                </label>
                <input
                  type="text"
                  value={newHeadersText}
                  onChange={(e) => setNewHeadersText(e.target.value)}
                  placeholder="Column 1, Column 2, Column 3"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Create Google Sheet
              </button>
            </form>

            {/* Upload File directly to Google Drive */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-700" />
                <h3 className="font-display text-base font-bold text-slate-900">
                  Upload Study File to Google Drive
                </h3>
              </div>
              <input
                type="file"
                onChange={(e) => setDriveUploadFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-800 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-900"
              />
              {driveUploadFile && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingAction({
                      kind: 'upload_drive',
                      file: driveUploadFile,
                      summary: `Upload "${driveUploadFile.name}" (${formatFileSize(driveUploadFile.size)}) to your Google Drive?`,
                    })
                  }
                  className="w-full min-h-[40px] rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                >
                  Upload to Google Drive
                </button>
              )}
            </section>
          </div>

          {/* Right: Browse Spreadsheets, Live Sheet Viewer/Editor & Drive Library Files */}
          <div className="lg:col-span-7 space-y-6">
            {/* Existing Spreadsheets */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Table2 className="w-4 h-4 text-emerald-700" />
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Your Google Sheets ({spreadsheets.length})
                  </h3>
                </div>
              </div>

              {spreadsheets.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No Google Sheets found yet. Create one on the left to get started!
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {spreadsheets.map((sheet) => (
                    <div
                      key={sheet.id}
                      className={`p-3 flex items-center justify-between gap-3 ${
                        activeSheetMeta?.spreadsheetId === sheet.id ? 'bg-emerald-50/70' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {sheet.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {sheet.modifiedTime
                            ? `Updated ${new Date(sheet.modifiedTime).toLocaleDateString()}`
                            : 'Google Spreadsheet'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {sheet.webViewLink && (
                          <a
                            href={sheet.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                            aria-label={`Open ${sheet.name} in Google Sheets`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleOpenSpreadsheet(sheet.id)}
                          className="min-h-[34px] rounded-xl bg-emerald-800 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-900"
                        >
                          Open
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Active Spreadsheet Viewer & Editor */}
            {activeSheetMeta && (
              <section className="rounded-2xl border border-emerald-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-slate-900 truncate">
                      {activeSheetMeta.title}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Select a tab below to inspect rows, append data, or sync the Library Catalog.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={activeSheetMeta.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open in Google Sheets
                    </a>
                    {selectedTabTitle && (
                      <button
                        type="button"
                        onClick={() => {
                          const { headers, rows } = buildCatalogRows();
                          setPendingAction({
                            kind: 'sync_catalog_sheet',
                            spreadsheetId: activeSheetMeta.spreadsheetId,
                            tabTitle: selectedTabTitle,
                            rows: [headers, ...rows],
                            summary: `Replace tab "${selectedTabTitle}" in "${activeSheetMeta.title}" with the current Library Catalog (${rows.length} books)?`,
                          });
                        }}
                        className="min-h-[36px] rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        Sync Catalog Here
                      </button>
                    )}
                  </div>
                </div>

                {/* Actual Spreadsheet Tab Selector (fetched from metadata, never hardcoded) */}
                {activeSheetMeta.tabs.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {activeSheetMeta.tabs.map((tab) => (
                      <button
                        key={tab.sheetId}
                        type="button"
                        onClick={() => void handleSwitchTab(tab.title)}
                        className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          selectedTabTitle === tab.title
                            ? 'bg-emerald-950 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {tab.title}
                      </button>
                    ))}
                  </div>
                )}

                {loadingSheet ? (
                  <p className="text-xs text-slate-500 py-6 text-center">Loading sheet rows...</p>
                ) : sheetRows.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    This tab is empty. Add a row below to start writing data.
                  </p>
                ) : (
                  <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs border-collapse">
                      <tbody>
                        {sheetRows.slice(0, 40).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? 'bg-emerald-950 text-white font-semibold sticky top-0'
                                : rIdx % 2 === 0
                                ? 'bg-white'
                                : 'bg-slate-50/70'
                            }
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-3 py-2 border-b border-slate-100 whitespace-nowrap max-w-[220px] truncate"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Append Row Form */}
                {selectedTabTitle && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const values = appendRowText.split(',').map((s) => s.trim());
                      if (values.every((v) => !v)) return;
                      setPendingAction({
                        kind: 'append_row',
                        spreadsheetId: activeSheetMeta.spreadsheetId,
                        tabTitle: selectedTabTitle,
                        rowValues: values,
                        summary: `Append a new row to tab "${selectedTabTitle}" in "${activeSheetMeta.title}"?`,
                      });
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      value={appendRowText}
                      onChange={(e) => setAppendRowText(e.target.value)}
                      placeholder="Add row values separated by commas (e.g., Cell Bio, Biology, Notes)"
                      className="flex-1 min-h-[40px] rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="min-h-[40px] rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 shrink-0"
                    >
                      Append Row
                    </button>
                  </form>
                )}
              </section>
            )}

            {/* Quick Drive Files -> Add to Library */}
            {drivePdfs.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Recent Google Drive Study Files
                </h3>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {drivePdfs.map((file) => {
                    const shareUrl = buildDriveShareUrl(file);
                    const cleanTitle = file.name.replace(/\.(pdf|docx?|pptx?)$/i, '');
                    return (
                      <div key={file.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {file.size ? formatFileSize(Number(file.size)) : 'Google Workspace File'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={shareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                            aria-label="Open file in Drive"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          {onImportDriveBook && (
                            <button
                              type="button"
                              onClick={() =>
                                onImportDriveBook({ title: cleanTitle, url: shareUrl })
                              }
                              className="min-h-[34px] rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                            >
                              Add to Library
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal before mutating Drive/Sheets */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Google Workspace Action"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Confirm Google Workspace Update
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">{pendingAction.summary}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={executingAction}
                onClick={() => setPendingAction(null)}
                className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={executingAction}
                onClick={() => void executePendingAction()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {executingAction ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                {executingAction ? 'Applying...' : 'Confirm & Proceed'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
