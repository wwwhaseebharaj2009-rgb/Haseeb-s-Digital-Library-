import React, { useEffect, useState } from 'react';
import {
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  buildDriveShareUrl,
  connectGoogleWorkspace,
  getGoogleWorkspaceSession,
  listDriveFiles,
  subscribeGoogleWorkspaceSession,
  type WorkspaceSessionState,
} from '../lib/googleWorkspaceService';
import { formatFileSize } from '../lib/validation';
import type { DriveFileItem } from '../types/library';
import { useToast } from '../contexts/ToastContext';

interface GoogleDrivePickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelectFile: (payload: {
    file: DriveFileItem;
    shareUrl: string;
    suggestedTitle: string;
  }) => void;
  defaultFilter?: 'all' | 'pdf' | 'docs' | 'sheets';
}

export function GoogleDrivePickerModal({
  open,
  onClose,
  onSelectFile,
  defaultFilter = 'pdf',
}: GoogleDrivePickerModalProps) {
  const { showToast } = useToast();
  const [session, setSession] = useState<WorkspaceSessionState>(getGoogleWorkspaceSession);
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [mimeFilter, setMimeFilter] = useState<'all' | 'pdf' | 'docs' | 'sheets'>(defaultFilter);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    return subscribeGoogleWorkspaceSession(setSession);
  }, []);

  const fetchFiles = async (opts?: { pageToken?: string; append?: boolean }) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await listDriveFiles({
        query: searchQuery,
        mimeTypeFilter: mimeFilter,
        pageToken: opts?.pageToken,
      });
      setFiles((prev) => (opts?.append ? [...prev, ...(res.files || [])] : res.files || []));
      setNextPageToken(res.nextPageToken);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Google Drive files.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !session.connected) return;
    void fetchFiles();
  }, [open, session.connected, mimeFilter]);

  if (!open) return null;

  const handleConnect = async () => {
    setConnecting(true);
    setErrorMsg('');
    try {
      await connectGoogleWorkspace(true);
      showToast('Google Drive connected', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not connect Google Drive.';
      setErrorMsg(msg);
      showToast('Connection failed', 'error', msg);
    } finally {
      setConnecting(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!session.connected) return;
    void fetchFiles();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import from Google Drive"
    >
      <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <HardDrive className="w-5 h-5 text-emerald-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold truncate">
                Google Drive Resource Picker
              </h2>
              <p className="text-xs text-emerald-200/80 truncate">
                {session.connected
                  ? `Connected: ${session.accountEmail}`
                  : 'Connect your Google Drive to import PDFs, notes, or sheets'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive picker"
            className="p-2 rounded-xl text-emerald-200 hover:bg-white/10 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {!session.connected ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto">
                <HardDrive className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Connect Google Drive for this session
                </h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                  Browse your textbooks, past papers, slides, and study PDFs from Google Drive and
                  link them directly into Haseeb&apos;s Digital Library without uploading duplicate copies.
                </p>
              </div>
              {errorMsg && (
                <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {errorMsg}
                </p>
              )}
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleConnect()}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {connecting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <HardDrive className="w-4 h-4" />
                )}
                {connecting ? 'Connecting Google Account...' : 'Connect Google Drive'}
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search file name in Google Drive..."
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Search
                </button>
              </form>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    { id: 'pdf', label: 'PDFs' },
                    { id: 'docs', label: 'Docs & Slides' },
                    { id: 'sheets', label: 'Google Sheets' },
                    { id: 'all', label: 'All Files' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMimeFilter(f.id)}
                    className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      mimeFilter === f.id
                        ? 'bg-emerald-950 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              {loading && files.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  Loading files from your Google Drive...
                </div>
              ) : files.length === 0 ? (
                <div className="py-10 text-center space-y-1">
                  <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">No matching Drive files</p>
                  <p className="text-xs text-slate-500">
                    Try changing the file filter or searching with another keyword.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden">
                  {files.map((file) => {
                    const isSheet = file.mimeType === 'application/vnd.google-apps.spreadsheet';
                    const sizeBytes = file.size ? Number(file.size) : 0;
                    const shareUrl = buildDriveShareUrl(file);
                    const cleanTitle = file.name.replace(/\.(pdf|docx?|pptx?)$/i, '');

                    return (
                      <div
                        key={file.id}
                        className="p-3.5 flex items-center justify-between gap-3 hover:bg-emerald-50/40 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                            {isSheet ? (
                              <FileSpreadsheet className="w-4 h-4" />
                            ) : (
                              <FileText className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {file.name}
                            </p>
                            <p className="text-xs text-slate-500 flex items-center gap-2">
                              <span>
                                {sizeBytes > 0 ? formatFileSize(sizeBytes) : 'Google Workspace File'}
                              </span>
                              {file.modifiedTime && (
                                <>
                                  <span>·</span>
                                  <span>
                                    {new Date(file.modifiedTime).toLocaleDateString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                    })}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={shareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${file.name} in Google Drive`}
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectFile({
                                file,
                                shareUrl,
                                suggestedTitle: cleanTitle,
                              });
                              onClose();
                            }}
                            className="min-h-[36px] rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                          >
                            Select
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {nextPageToken && (
                <div className="text-center">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void fetchFiles({ pageToken: nextPageToken, append: true })}
                    className="min-h-[40px] rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Load More Drive Files
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
