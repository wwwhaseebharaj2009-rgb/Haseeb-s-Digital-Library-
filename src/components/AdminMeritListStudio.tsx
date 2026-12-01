import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  FileUp,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  approveAndPublishMeritList,
  archiveOrDeleteMeritList,
  computeVersionDiff,
  fetchCandidatesForList,
  restoreMeritListVersion,
  runMeritListConversion,
  saveConvertedMeritListDraft,
  subscribeAllMeritListsForAdmin,
  subscribeMeritAuditLogs,
  subscribeMeritListVersions,
  toggleMeritListPublish,
  updateMeritCandidateRow,
  type ConversionProgressInfo,
  type MeritConversionApiResponse,
} from '../lib/meritService';
import {
  buildMeritPortalUrl,
  buildWhatsAppShareUrl,
  formatTimestampWithTime,
  MERIT_CLASSIFICATION_LABELS,
} from '../lib/validation';
import type {
  AppView,
  MeritAuditEntry,
  MeritCandidateRecord,
  MeritListClassification,
  MeritListRecord,
  MeritListVersionRecord,
  MeritVerificationStatus,
} from '../types/library';

interface AdminMeritListStudioProps {
  isOwner: boolean;
  actorUid: string;
  actorName: string;
  onNavigate: (view: AppView) => void;
}

type StudioSubTab = 'import' | 'manage' | 'audit';
type SourceInputTab = 'file' | 'url' | 'text';

const VERIFICATION_OPTIONS: Array<{
  value: MeritVerificationStatus;
  label: string;
  badgeTone: string;
}> = [
  {
    value: 'official_domain_unconfirmed',
    label: 'Official Domain · Unconfirmed Publication',
    badgeTone: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  {
    value: 'official_verified',
    label: 'Officially Verified Source',
    badgeTone: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  {
    value: 'unofficial_source',
    label: 'Unofficial / Third-Party Source',
    badgeTone: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  {
    value: 'manual_upload',
    label: 'Manual Document Upload (Unverified Domain)',
    badgeTone: 'bg-slate-100 text-slate-800 border-slate-300',
  },
];

export function AdminMeritListStudio({
  isOwner,
  actorUid,
  actorName,
  onNavigate,
}: AdminMeritListStudioProps) {
  const { showToast } = useToast();
  const actorRole: 'owner' | 'admin' = isOwner ? 'owner' : 'admin';

  const [subTab, setSubTab] = useState<StudioSubTab>('import');
  const [lists, setLists] = useState<MeritListRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<MeritAuditEntry[]>([]);

  // Import & Conversion form state
  const [inputMode, setInputMode] = useState<SourceInputTab>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [titleHint, setTitleHint] = useState('');
  const [institutionHint, setInstitutionHint] = useState('');
  const [sessionHint, setSessionHint] = useState('');
  const [updateTargetListId, setUpdateTargetListId] = useState('');

  const [converting, setConverting] = useState(false);
  const [progress, setProgress] = useState<ConversionProgressInfo | null>(null);
  const [blockedInfo, setBlockedInfo] = useState<{
    message: string;
    detectedPdfLinks: string[];
  } | null>(null);

  // Draft Workbench State (extracted conversion awaiting review & approval)
  const [draftConversion, setDraftConversion] = useState<MeritConversionApiResponse | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftInstitution, setDraftInstitution] = useState('');
  const [draftSession, setDraftSession] = useState('');
  const [draftClassification, setDraftClassification] =
    useState<MeritListClassification>('provisional');
  const [draftVerificationStatus, setDraftVerificationStatus] =
    useState<MeritVerificationStatus>('manual_upload');
  const [draftVerificationNote, setDraftVerificationNote] = useState('');
  const [draftPublishedDate, setDraftPublishedDate] = useState('');
  const [draftCandidates, setDraftCandidates] = useState<MeritCandidateRecord[]>([]);
  const [draftFilterFlagged, setDraftFilterFlagged] = useState(false);
  const [draftSearch, setDraftSearch] = useState('');
  const [draftPage, setDraftPage] = useState(1);
  const [savingDraft, setSavingDraft] = useState(false);
  const [publishingDraft, setPublishingDraft] = useState(false);
  const [editingDraftCandidate, setEditingDraftCandidate] =
    useState<MeritCandidateRecord | null>(null);

  // Manage Lists & Versions state
  const [showArchived, setShowArchived] = useState(false);
  const [manageBusyId, setManageBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedListId, setCopiedListId] = useState<string | null>(null);

  // Version History Modal state
  const [historyModalList, setHistoryModalList] = useState<MeritListRecord | null>(null);
  const [historyVersions, setHistoryVersions] = useState<MeritListVersionRecord[]>([]);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);

  // Post-save Candidate Inspector Modal state
  const [inspectList, setInspectList] = useState<MeritListRecord | null>(null);
  const [inspectCandidates, setInspectCandidates] = useState<MeritCandidateRecord[]>([]);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectSearch, setInspectSearch] = useState('');
  const [inspectFlaggedOnly, setInspectFlaggedOnly] = useState(false);
  const [editingSavedCandidate, setEditingSavedCandidate] =
    useState<MeritCandidateRecord | null>(null);
  const [savingCandidateRow, setSavingCandidateRow] = useState(false);

  // Previous candidates cached for diff calculation when updating existing list
  const [prevCandidatesForDiff, setPrevCandidatesForDiff] = useState<MeritCandidateRecord[]>([]);

  useEffect(() => {
    const unsubLists = subscribeAllMeritListsForAdmin(setLists);
    const unsubAudit = subscribeMeritAuditLogs(setAuditLogs);
    return () => {
      unsubLists();
      unsubAudit();
    };
  }, []);

  useEffect(() => {
    if (!historyModalList) {
      setHistoryVersions([]);
      return;
    }
    return subscribeMeritListVersions(historyModalList.id, setHistoryVersions);
  }, [historyModalList]);

  useEffect(() => {
    if (!updateTargetListId) {
      setPrevCandidatesForDiff([]);
      return;
    }
    let cancelled = false;
    void fetchCandidatesForList(updateTargetListId, 10000).then((rows) => {
      if (!cancelled) setPrevCandidatesForDiff(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [updateTargetListId]);

  const updateTargetList = useMemo(
    () => lists.find((l) => l.id === updateTargetListId) || null,
    [lists, updateTargetListId]
  );

  const liveDraftDiff = useMemo(() => {
    if (!draftConversion || !updateTargetList) return null;
    return computeVersionDiff(
      prevCandidatesForDiff,
      draftCandidates,
      updateTargetList.currentVersion || 1
    );
  }, [draftConversion, updateTargetList, prevCandidatesForDiff, draftCandidates]);

  const liveDraftSummary = useMemo(() => {
    if (!draftConversion) return null;
    let incomplete = 0;
    let reviewRequired = 0;
    let confSum = 0;
    for (const c of draftCandidates) {
      confSum += c.confidenceScore;
      if (c.needsReview) reviewRequired += 1;
      if (!c.rollNumber && !c.applicationId && !c.trackingId && c.aggregatePercent === undefined) {
        incomplete += 1;
      }
    }
    return {
      ...draftConversion.importSummary,
      successfullyExtracted: draftCandidates.length,
      incompleteCount: incomplete,
      reviewRequiredCount: reviewRequired,
      averageConfidence:
        draftCandidates.length > 0 ? Math.round(confSum / draftCandidates.length) : 0,
    };
  }, [draftConversion, draftCandidates]);

  const filteredDraftCandidates = useMemo(() => {
    const q = draftSearch.trim().toLowerCase();
    return draftCandidates.filter((c) => {
      if (draftFilterFlagged && !c.needsReview) return false;
      if (!q) return true;
      const hay = [
        c.name,
        c.rollNumber || '',
        c.applicationId || '',
        c.trackingId || '',
        c.district || '',
        c.allocatedCollege || '',
        c.category || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [draftCandidates, draftFilterFlagged, draftSearch]);

  const DRAFT_PAGE_SIZE = 20;
  const draftTotalPages = Math.max(1, Math.ceil(filteredDraftCandidates.length / DRAFT_PAGE_SIZE));
  const pagedDraftCandidates = useMemo(() => {
    const start = (draftPage - 1) * DRAFT_PAGE_SIZE;
    return filteredDraftCandidates.slice(start, start + DRAFT_PAGE_SIZE);
  }, [filteredDraftCandidates, draftPage]);

  const visibleManageLists = useMemo(
    () => lists.filter((l) => (showArchived ? l.archived : !l.archived)),
    [lists, showArchived]
  );

  const filteredInspectCandidates = useMemo(() => {
    const q = inspectSearch.trim().toLowerCase();
    return inspectCandidates.filter((c) => {
      if (inspectFlaggedOnly && !c.needsReview) return false;
      if (!q) return true;
      return (
        c.nameLower.includes(q) ||
        (c.rollNumber || '').toLowerCase().includes(q) ||
        (c.applicationId || '').toLowerCase().includes(q) ||
        (c.allocatedCollege || '').toLowerCase().includes(q) ||
        (c.district || '').toLowerCase().includes(q)
      );
    });
  }, [inspectCandidates, inspectFlaggedOnly, inspectSearch]);

  const handleRunConversion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (converting) return;

    if (inputMode === 'file' && !selectedFile) {
      showToast('Select a document', 'error', 'Choose a PDF, Excel, CSV, Word, or image file.');
      return;
    }
    if (inputMode === 'url' && !sourceUrl.trim()) {
      showToast('Enter a URL', 'error', 'Paste a website URL, direct PDF link, or Google Drive link.');
      return;
    }
    if (inputMode === 'text' && pastedText.trim().length < 15) {
      showToast('Paste merit text', 'error', 'Paste table rows or merit list text (15+ chars).');
      return;
    }

    setConverting(true);
    setBlockedInfo(null);
    setDraftConversion(null);
    setProgress({ stage: 'detecting', label: 'Detecting input source...' });

    try {
      const result = await runMeritListConversion({
        file: inputMode === 'file' ? selectedFile : null,
        url: inputMode === 'url' ? sourceUrl.trim() : undefined,
        pastedText: inputMode === 'text' ? pastedText.trim() : undefined,
        titleHint: titleHint.trim() || undefined,
        institutionHint: institutionHint.trim() || undefined,
        sessionHint: sessionHint.trim() || undefined,
        listId: updateTargetListId || undefined,
        onProgress: setProgress,
      });

      if (result.blockedByWebsite) {
        setBlockedInfo({
          message:
            result.message ||
            'The target website blocked automated retrieval. Please download the file manually and upload it below.',
          detectedPdfLinks: result.detectedPdfLinks || [],
        });
        showToast('Manual upload needed', 'info', 'Website restricted automated access.');
        return;
      }

      if (result.candidates.length === 0) {
        showToast(
          'No candidate rows extracted',
          'error',
          result.importSummary.warnings[0] ||
            'Check the document formatting or try uploading as PDF/CSV/Excel.'
        );
        return;
      }

      setDraftConversion(result);
      setDraftCandidates(result.candidates);
      setDraftTitle(updateTargetList?.title || result.suggestedTitle);
      setDraftInstitution(updateTargetList?.institutionName || result.institutionName);
      setDraftSession(updateTargetList?.academicSession || result.academicSession);
      setDraftClassification(updateTargetList?.classification || result.classification);
      setDraftVerificationStatus(result.verificationStatus);
      setDraftVerificationNote(result.verificationNote);
      setDraftPublishedDate(result.publishedDate || '');
      setDraftPage(1);
      setDraftFilterFlagged(false);

      showToast(
        'Extraction complete — review required',
        'success',
        `${result.candidates.length} candidate(s) extracted. Review accuracy before publishing.`
      );
    } catch (err) {
      showToast(
        'Conversion failed',
        'error',
        err instanceof Error ? err.message : 'Unable to convert source.'
      );
    } finally {
      setConverting(false);
    }
  };

  const handleSaveDraftOrPublish = async (publishNow: boolean) => {
    if (!draftConversion || savingDraft || publishingDraft) return;
    if (!draftTitle.trim() || !draftInstitution.trim()) {
      showToast('Missing details', 'error', 'Title and Institution Name are required.');
      return;
    }
    if (draftCandidates.length === 0) {
      showToast('Empty list', 'error', 'At least one candidate record is required.');
      return;
    }

    if (publishNow) setPublishingDraft(true);
    else setSavingDraft(true);

    try {
      const updatedConversion: MeritConversionApiResponse = {
        ...draftConversion,
        candidates: draftCandidates,
        importSummary: liveDraftSummary || draftConversion.importSummary,
      };

      const saved = await saveConvertedMeritListDraft({
        existingList: updateTargetList,
        conversion: updatedConversion,
        title: draftTitle.trim(),
        institutionName: draftInstitution.trim(),
        academicSession: draftSession.trim() || '2025-2026',
        classification: draftClassification,
        verificationStatus: draftVerificationStatus,
        verificationNote: draftVerificationNote.trim(),
        publishedDate: draftPublishedDate.trim(),
        actorUid,
        actorName,
        actorRole,
      });

      if (publishNow) {
        await approveAndPublishMeritList({
          list: {
            id: saved.listId,
            title: draftTitle.trim(),
            institutionName: draftInstitution.trim(),
            institutionDomain: draftConversion.institutionDomain,
            officialDomainVerified: draftConversion.officialDomainVerified,
            verificationStatus: draftVerificationStatus,
            verificationNote: draftVerificationNote.trim(),
            academicSession: draftSession.trim() || '2025-2026',
            classification: draftClassification,
            processingStatus: 'pending_approval',
            sourceType: draftConversion.detectedSourceType,
            sourceUrl: draftConversion.sourceUrl,
            sourceFilename: draftConversion.sourceFilename,
            publishedDate: draftPublishedDate.trim(),
            importedAtMs: Date.now(),
            currentVersion: saved.version,
            published: false,
            archived: false,
            candidateCount: draftCandidates.length,
            availableFields: draftConversion.availableFields,
            collegesList: draftConversion.collegesList,
            districtsList: draftConversion.districtsList,
            categoriesList: draftConversion.categoriesList,
            statusesList: draftConversion.statusesList,
            importSummary: updatedConversion.importSummary,
            createdByUid: actorUid,
            createdByName: actorName,
            createdAt: null,
            updatedAt: null,
          },
          publishNow: true,
          classification: draftClassification,
          verificationStatus: draftVerificationStatus,
          verificationNote: draftVerificationNote.trim(),
          actorUid,
          actorName,
          actorRole,
        });
      }

      showToast(
        publishNow ? 'Merit list approved & published live' : 'Draft saved for approval',
        'success',
        `${draftTitle.trim()} (v${saved.version}) · ${draftCandidates.length} candidates.`
      );

      // Reset draft state and switch to Manage Lists
      setDraftConversion(null);
      setDraftCandidates([]);
      setSelectedFile(null);
      setSourceUrl('');
      setPastedText('');
      setUpdateTargetListId('');
      setSubTab('manage');
    } catch (err) {
      showToast(
        'Save failed',
        'error',
        err instanceof Error ? err.message : 'Unable to store merit list.'
      );
    } finally {
      setSavingDraft(false);
      setPublishingDraft(false);
    }
  };

  const openInspector = async (list: MeritListRecord) => {
    setInspectList(list);
    setInspectLoading(true);
    setInspectSearch('');
    setInspectFlaggedOnly(false);
    try {
      const rows = await fetchCandidatesForList(list.id, 5000);
      setInspectCandidates(rows);
    } catch (err) {
      showToast('Load failed', 'error', err instanceof Error ? err.message : undefined);
    } finally {
      setInspectLoading(false);
    }
  };

  const handleCopyShareLink = async (list: MeritListRecord) => {
    const cleanUrl = buildMeritPortalUrl(list.id);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanUrl);
      }
      setCopiedListId(list.id);
      window.setTimeout(() => setCopiedListId(null), 2400);
      showToast('Clean merit link copied', 'success', list.title);
    } catch {
      showToast('Copy failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <section className="rounded-2xl border border-emerald-200 bg-white p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
            <Sparkles className="w-4 h-4 text-amber-600" aria-hidden="true" />
            AI-POWERED UNIVERSAL MERIT LIST CONVERTER
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
            Merit List Studio &amp; Version Control
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
            Import PDFs, official URLs, Google Drive files, Excel, CSV, Word docs, scanned images,
            or pasted tables. Review accuracy and version diffs before publishing to Smart Merit
            Search.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('merit-search')}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-950 hover:bg-emerald-100"
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
            Open Public Merit Search
          </button>
        </div>
      </section>

      {/* Studio Sub-Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-1">
        {(
          [
            { id: 'import', label: 'Import & Convert Source', icon: Upload },
            { id: 'manage', label: `Manage Lists & Versions (${lists.length})`, icon: Layers },
            { id: 'audit', label: `Merit Activity Log (${auditLogs.length})`, icon: ClipboardList },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                active
                  ? 'border-emerald-800 text-emerald-950 bg-emerald-50/70 rounded-t-xl'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: IMPORT & CONVERT */}
      {subTab === 'import' && (
        <div className="space-y-6">
          <form
            onSubmit={handleRunConversion}
            className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5"
          >
            {/* Input Method Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setInputMode('file')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    inputMode === 'file'
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                  Upload File (PDF, Excel, CSV, Word, Image)
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('url')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    inputMode === 'url'
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  Website / PDF Link / Google Drive
                </button>
                <button
                  type="button"
                  onClick={() => setInputMode('text')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    inputMode === 'text'
                      ? 'bg-white text-emerald-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  Paste Table / Raw List
                </button>
              </div>

              {lists.filter((l) => !l.archived).length > 0 && (
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                    Mode:
                  </label>
                  <select
                    value={updateTargetListId}
                    onChange={(e) => setUpdateTargetListId(e.target.value)}
                    className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium max-w-[260px]"
                  >
                    <option value="">Create New Merit List</option>
                    {lists
                      .filter((l) => !l.archived)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          Update v{l.currentVersion}: {l.title}
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>

            {/* Source Input Body */}
            {inputMode === 'file' && (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto">
                  {selectedFile?.name.match(/\.(xlsx|xls|csv)$/i) ? (
                    <FileSpreadsheet className="w-6 h-6" />
                  ) : selectedFile?.type.startsWith('image/') ? (
                    <ImageIcon className="w-6 h-6" />
                  ) : (
                    <FileText className="w-6 h-6" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900">
                    {selectedFile ? selectedFile.name : 'Choose a Merit List File to Convert'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Supports PDF (multi-page &amp; scanned), Excel (.xlsx, .xls), CSV, Word (.docx),
                    and JPG/PNG/WebP images up to 25 MB.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-900 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  {selectedFile ? 'Change Document' : 'Select Document'}
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.xls,.csv,.docx,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setSelectedFile(f);
                      setBlockedInfo(null);
                    }}
                  />
                </label>
              </div>
            )}

            {inputMode === 'url' && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Official Webpage URL, Direct PDF Link, or Google Drive Share Link *
                </label>
                <div className="relative">
                  <Link2
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => {
                      setSourceUrl(e.target.value);
                      setBlockedInfo(null);
                    }}
                    placeholder="https://uhs.edu.pk/.../mbbs-merit-list.pdf or https://drive.google.com/file/d/..."
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  System automatically verifies institutional domain (.edu.pk, .gov.pk, UHS, PMDC,
                  KMU, DUHS, SZABMU, NUMS) and detects embedded PDFs on HTML pages.
                </p>
              </div>
            )}

            {inputMode === 'text' && (
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Paste Copied Table, Spreadsheet Rows, or Raw Merit Text *
                </label>
                <textarea
                  rows={7}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Sr No | Roll No | Candidate Name | Father Name | District | Matric | FSc | MDCAT | Aggregate | College"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-mono-tabular"
                />
              </div>
            )}

            {/* Optional Hints */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Title Hint (optional)
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={titleHint}
                  onChange={(e) => setTitleHint(e.target.value)}
                  placeholder="Auto-detected if blank"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Institution Hint (optional)
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={institutionHint}
                  onChange={(e) => setInstitutionHint(e.target.value)}
                  placeholder="e.g. UHS Lahore, KMU, DUHS"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Academic Session Hint (optional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={sessionHint}
                  onChange={(e) => setSessionHint(e.target.value)}
                  placeholder="e.g. 2025-2026"
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-500">
                CNIC digits are masked &amp; hashed automatically. Nothing publishes publicly until
                reviewed and approved below.
              </p>
              <button
                type="submit"
                disabled={converting}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {converting ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-4 h-4 text-amber-300" aria-hidden="true" />
                )}
                {converting ? 'Extracting & Validating...' : 'Run AI Merit Conversion'}
              </button>
            </div>
          </form>

          {/* Processing Workflow Progress Bar */}
          {(converting || progress) && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-950">
                <span className="inline-flex items-center gap-2">
                  {converting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  )}
                  {progress?.label}
                </span>
                {progress?.totalPages ? (
                  <span className="font-mono-tabular">
                    Page {progress.currentPage || 1} / {progress.totalPages}
                  </span>
                ) : null}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-[10px] font-bold uppercase">
                {(
                  [
                    { key: 'detecting', label: '1. Detect' },
                    { key: 'retrieving', label: '2. Retrieve' },
                    { key: 'extracting_ocr', label: '3. Extract/OCR' },
                    { key: 'ai_mapping', label: '4. AI Map' },
                    { key: 'validating', label: '5. Validate' },
                    { key: 'complete', label: '6. Review' },
                  ] as const
                ).map((step, idx) => {
                  const stages = [
                    'detecting',
                    'retrieving',
                    'extracting_ocr',
                    'ai_mapping',
                    'validating',
                    'complete',
                  ];
                  const activeIdx = stages.indexOf(progress?.stage || 'detecting');
                  const done = idx <= activeIdx;
                  return (
                    <div
                      key={step.key}
                      className={`rounded-lg px-2 py-1.5 text-center border ${
                        done
                          ? 'bg-emerald-800 text-white border-emerald-800'
                          : 'bg-white text-slate-500 border-slate-200'
                      }`}
                    >
                      {step.label}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Blocked Website Limitation Notice */}
          {blockedInfo && (
            <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
                <div className="space-y-2 flex-1">
                  <h3 className="font-display text-base font-bold text-amber-950">
                    Website Blocked Automated Access — Manual Upload Ready
                  </h3>
                  <p className="text-xs sm:text-sm text-amber-900">{blockedInfo.message}</p>
                  {blockedInfo.detectedPdfLinks.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-950">
                        Detected merit PDF links on page:
                      </p>
                      <ul className="space-y-1">
                        {blockedInfo.detectedPdfLinks.map((lnk) => (
                          <li key={lnk} className="text-xs flex items-center gap-2">
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            <a
                              href={lnk}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline break-all"
                            >
                              {lnk}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setInputMode('file');
                      setBlockedInfo(null);
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-900"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Switch to Manual File Upload
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* OWNER / ADMIN REVIEW & APPROVAL WORKBENCH */}
          {draftConversion && liveDraftSummary && (
            <section className="rounded-2xl border-2 border-emerald-500/40 bg-white p-5 sm:p-6 space-y-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 mb-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    PENDING OWNER / ADMIN REVIEW &amp; APPROVAL
                  </span>
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    Extraction Summary &amp; Accuracy Verification
                  </h3>
                  <p className="text-xs text-slate-500">
                    Source type: <strong className="uppercase">{draftConversion.detectedSourceType}</strong>
                    {draftConversion.sourceFilename
                      ? ` · File: ${draftConversion.sourceFilename}`
                      : ''}
                    {draftConversion.sourceUrl ? ` · URL: ${draftConversion.sourceUrl}` : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDraftConversion(null);
                    setDraftCandidates([]);
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Discard Draft
                </button>
              </div>

              {/* Import Summary KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {[
                  { label: 'Total Detected', val: liveDraftSummary.totalDetected, tone: 'text-slate-900' },
                  {
                    label: 'Extracted',
                    val: liveDraftSummary.successfullyExtracted,
                    tone: 'text-emerald-800',
                  },
                  {
                    label: 'Duplicates Removed',
                    val: liveDraftSummary.duplicateCount,
                    tone: 'text-slate-700',
                  },
                  {
                    label: 'Incomplete Rows',
                    val: liveDraftSummary.incompleteCount,
                    tone: liveDraftSummary.incompleteCount > 0 ? 'text-amber-700' : 'text-slate-700',
                  },
                  {
                    label: 'Needs Review',
                    val: liveDraftSummary.reviewRequiredCount,
                    tone:
                      liveDraftSummary.reviewRequiredCount > 0 ? 'text-rose-700' : 'text-emerald-700',
                  },
                  {
                    label: 'Pages Processed',
                    val: liveDraftSummary.totalPagesProcessed,
                    tone: 'text-slate-900',
                  },
                  {
                    label: 'Avg Confidence',
                    val: `${liveDraftSummary.averageConfidence}%`,
                    tone:
                      liveDraftSummary.averageConfidence >= 85
                        ? 'text-emerald-800'
                        : 'text-amber-700',
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center"
                  >
                    <p className={`font-mono-tabular text-lg font-extrabold ${stat.tone}`}>
                      {stat.val}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 mt-0.5">{stat.label}</p>
                  </div>
                ))}
              </div>

              {/* Warnings */}
              {liveDraftSummary.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-1">
                  <p className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700" />
                    Validation Notices ({liveDraftSummary.warnings.length})
                  </p>
                  <ul className="list-disc pl-5 text-xs text-amber-900 space-y-0.5">
                    {liveDraftSummary.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Version Diff Card (if updating existing list) */}
              {updateTargetList && liveDraftDiff && (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                      <RefreshCw className="w-4 h-4 text-emerald-700" />
                      Version Comparison vs v{liveDraftDiff.previousVersion} (Preserves History)
                    </p>
                    <span className="text-[11px] font-mono-tabular font-bold text-emerald-800">
                      New Version: v{(updateTargetList.currentVersion || 1) + 1}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                    <div className="rounded-lg bg-white border border-emerald-200 p-2">
                      <span className="text-slate-500">Added:</span>{' '}
                      <strong className="font-mono-tabular text-emerald-800">
                        +{liveDraftDiff.addedCount}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 p-2">
                      <span className="text-slate-500">Removed:</span>{' '}
                      <strong className="font-mono-tabular text-rose-700">
                        -{liveDraftDiff.removedCount}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 p-2">
                      <span className="text-slate-500">Rank Changed:</span>{' '}
                      <strong className="font-mono-tabular">
                        {liveDraftDiff.changedMeritPositionCount}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 p-2">
                      <span className="text-slate-500">Agg Changed:</span>{' '}
                      <strong className="font-mono-tabular">
                        {liveDraftDiff.changedAggregateCount}
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 p-2">
                      <span className="text-slate-500">College Changed:</span>{' '}
                      <strong className="font-mono-tabular">
                        {liveDraftDiff.changedCollegeCount}
                      </strong>
                    </div>
                  </div>
                  {liveDraftDiff.changedSamples.length > 0 && (
                    <p className="text-[11px] text-emerald-900">
                      <strong>Sample updates:</strong>{' '}
                      {liveDraftDiff.changedSamples.slice(0, 4).join(' · ')}
                    </p>
                  )}
                </div>
              )}

              {/* Metadata & Classification Editor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Merit List Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Institution Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftInstitution}
                    onChange={(e) => setDraftInstitution(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Academic Session *
                  </label>
                  <input
                    type="text"
                    required
                    value={draftSession}
                    onChange={(e) => setDraftSession(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Detected Classification (Editable Before Publish)
                  </label>
                  <select
                    value={draftClassification}
                    onChange={(e) =>
                      setDraftClassification(e.target.value as MeritListClassification)
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    {Object.entries(MERIT_CLASSIFICATION_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Official Source Verification Status
                  </label>
                  <select
                    value={draftVerificationStatus}
                    onChange={(e) =>
                      setDraftVerificationStatus(e.target.value as MeritVerificationStatus)
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
                  >
                    {VERIFICATION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Publication Date (if stated)
                  </label>
                  <input
                    type="text"
                    value={draftPublishedDate}
                    onChange={(e) => setDraftPublishedDate(e.target.value)}
                    placeholder="e.g. 2025-12-10"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Source Verification Note (Shown to Students)
                </label>
                <input
                  type="text"
                  value={draftVerificationNote}
                  onChange={(e) => setDraftVerificationNote(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs sm:text-sm"
                />
              </div>

              {/* Candidate Review Table */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-sm font-bold text-slate-900">
                      Extracted Candidate Preview ({filteredDraftCandidates.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftFilterFlagged((v) => !v);
                        setDraftPage(1);
                      }}
                      className={`min-h-[32px] rounded-lg px-2.5 text-xs font-bold border ${
                        draftFilterFlagged
                          ? 'bg-rose-700 text-white border-rose-700'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {draftFilterFlagged
                        ? `Showing Flagged (${liveDraftSummary.reviewRequiredCount})`
                        : `Filter Needs Review (${liveDraftSummary.reviewRequiredCount})`}
                    </button>
                  </div>

                  <input
                    type="search"
                    value={draftSearch}
                    onChange={(e) => {
                      setDraftSearch(e.target.value);
                      setDraftPage(1);
                    }}
                    placeholder="Filter preview by name, roll no, college..."
                    className="min-h-[36px] w-full sm:w-64 rounded-xl border border-slate-300 px-3 text-xs"
                  />
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="px-3 py-2 text-left">Overall Rank</th>
                        <th className="px-3 py-2 text-left">College Sr</th>
                        <th className="px-3 py-2 text-left">Candidate &amp; IDs</th>
                        <th className="px-3 py-2 text-left">Marks / Agg</th>
                        <th className="px-3 py-2 text-left">College &amp; Category</th>
                        <th className="px-3 py-2 text-left">Validation</th>
                        <th className="px-3 py-2 text-right">Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {pagedDraftCandidates.map((cand) => (
                        <tr
                          key={cand.id}
                          className={cand.needsReview ? 'bg-amber-50/60' : 'hover:bg-slate-50/70'}
                        >
                          <td className="px-3 py-2 font-mono-tabular font-bold text-emerald-900">
                            {cand.overallMeritPosition ?? '—'}
                          </td>
                          <td className="px-3 py-2 font-mono-tabular text-slate-700">
                            {cand.collegeSerialNumber ?? '—'}
                          </td>
                          <td className="px-3 py-2">
                            <p className="font-bold text-slate-900">{cand.name}</p>
                            <p className="text-[11px] text-slate-500">
                              {[
                                cand.rollNumber && `Roll: ${cand.rollNumber}`,
                                cand.applicationId && `App: ${cand.applicationId}`,
                                cand.cnicMasked && `CNIC: ${cand.cnicMasked}`,
                                cand.district && cand.district,
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'No extra identifiers'}
                            </p>
                          </td>
                          <td className="px-3 py-2 font-mono-tabular">
                            <p className="font-bold text-slate-900">
                              {cand.aggregatePercent !== undefined
                                ? `${cand.aggregatePercent}%`
                                : '—'}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {[
                                cand.matricMarks !== undefined && `M:${cand.matricMarks}`,
                                cand.fscMarks !== undefined && `F:${cand.fscMarks}`,
                                cand.mdcatMarks !== undefined && `T:${cand.mdcatMarks}`,
                              ]
                                .filter(Boolean)
                                .join(' ')}
                            </p>
                          </td>
                          <td className="px-3 py-2 max-w-[220px]">
                            <p className="font-medium text-slate-800 truncate">
                              {cand.allocatedCollege || '—'}
                            </p>
                            <p className="text-[10px] text-slate-500 truncate">
                              {[cand.category, cand.selectionStatus].filter(Boolean).join(' · ')}
                            </p>
                          </td>
                          <td className="px-3 py-2">
                            {cand.needsReview ? (
                              <span
                                title={cand.reviewReason}
                                className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-900"
                              >
                                Review ({cand.confidenceScore}%)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                                OK ({cand.confidenceScore}%)
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => setEditingDraftCandidate({ ...cand })}
                              className="min-h-[28px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Edit3 className="w-3 h-3" />
                              Fix
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {draftTotalPages > 1 && (
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      Page {draftPage} of {draftTotalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={draftPage <= 1}
                        onClick={() => setDraftPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={draftPage >= draftTotalPages}
                        onClick={() => setDraftPage((p) => Math.min(draftTotalPages, p + 1))}
                        className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Approval Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <div className="text-xs text-slate-600">
                  {liveDraftSummary.reviewRequiredCount > 0 ? (
                    <span className="font-semibold text-rose-700">
                      {liveDraftSummary.reviewRequiredCount} record(s) flagged for review. You can
                      fix them now or save as a draft first.
                    </span>
                  ) : (
                    <span className="font-semibold text-emerald-800">
                      All extracted rows passed validation checks. Ready for approval.
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={savingDraft || publishingDraft}
                    onClick={() => void handleSaveDraftOrPublish(false)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {savingDraft && <Loader2 className="w-4 h-4 animate-spin" />}
                    Save Draft (Pending Approval)
                  </button>
                  <button
                    type="button"
                    disabled={savingDraft || publishingDraft}
                    onClick={() => void handleSaveDraftOrPublish(true)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-5 py-2 text-xs sm:text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {publishingDraft ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-amber-300" />
                    )}
                    Approve &amp; Publish Live
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* SUB-TAB 2: MANAGE LISTS & VERSIONS */}
      {subTab === 'manage' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs sm:text-sm font-semibold text-slate-700">
              Showing {visibleManageLists.length}{' '}
              {showArchived ? 'archived' : 'active'} merit list(s)
            </p>
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <Archive className="w-3.5 h-3.5" />
              {showArchived ? 'Show Active Lists' : 'View Archived Lists'}
            </button>
          </div>

          {visibleManageLists.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2">
              <Layers className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-display text-base font-bold text-slate-900">
                No {showArchived ? 'archived ' : ''}merit lists found
              </p>
              <p className="text-xs text-slate-500">
                Use &ldquo;Import &amp; Convert Source&rdquo; above to convert your first merit
                document.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleManageLists.map((list) => {
                const verOpt =
                  VERIFICATION_OPTIONS.find((v) => v.value === list.verificationStatus) ||
                  VERIFICATION_OPTIONS[3];
                const busy = manageBusyId === list.id;
                const cleanUrl = buildMeritPortalUrl(list.id);
                const waUrl = buildWhatsAppShareUrl(
                  `${list.title} (${list.institutionName} · ${list.academicSession})\nSearch instantly on Smart Merit Search:\n${cleanUrl}`
                );

                return (
                  <article
                    key={list.id}
                    className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                          <span
                            className={`rounded-md px-2 py-0.5 border ${
                              list.published
                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                : 'bg-amber-100 text-amber-900 border-amber-300'
                            }`}
                          >
                            {list.published ? 'PUBLISHED LIVE' : 'DRAFT / UNPUBLISHED'}
                          </span>
                          <span className={`rounded-md px-2 py-0.5 border ${verOpt.badgeTone}`}>
                            {verOpt.label}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 font-mono-tabular">
                            v{list.currentVersion}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                            {MERIT_CLASSIFICATION_LABELS[list.classification]}
                          </span>
                        </div>

                        <h3 className="font-display text-lg font-bold text-slate-900">
                          {list.title}
                        </h3>
                        <p className="text-xs text-slate-600">
                          <strong>{list.institutionName}</strong> · Session {list.academicSession}{' '}
                          · <span className="font-mono-tabular">{list.candidateCount}</span>{' '}
                          candidates · Imported{' '}
                          {new Date(list.importedAtMs).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </p>

                        {/* Original source accessible to authorized admins */}
                        {(list.sourceUrl || list.sourceFilename) && (
                          <p className="text-[11px] text-slate-500 break-all">
                            Original Source ({list.sourceType.toUpperCase()}):{' '}
                            {list.sourceUrl ? (
                              <a
                                href={list.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-800 underline inline-flex items-center gap-1"
                              >
                                {list.sourceUrl}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="font-medium text-slate-700">
                                {list.sourceFilename}
                              </span>
                            )}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setManageBusyId(list.id);
                            try {
                              await toggleMeritListPublish({
                                list,
                                publish: !list.published,
                                actorUid,
                                actorName,
                                actorRole,
                              });
                              showToast(
                                list.published ? 'Unpublished merit list' : 'Published merit list',
                                'success'
                              );
                            } catch (err) {
                              showToast(
                                'Action failed',
                                'error',
                                err instanceof Error ? err.message : undefined
                              );
                            } finally {
                              setManageBusyId(null);
                            }
                          }}
                          className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold ${
                            list.published
                              ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              : 'bg-emerald-800 text-white hover:bg-emerald-900'
                          }`}
                        >
                          {list.published ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          {list.published ? 'Unpublish' : 'Approve & Publish'}
                        </button>

                        <button
                          type="button"
                          onClick={() => void openInspector(list)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Candidates
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setUpdateTargetListId(list.id);
                            setSubTab('import');
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Upload Update
                        </button>

                        <button
                          type="button"
                          onClick={() => setHistoryModalList(list)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          <History className="w-3.5 h-3.5" />
                          Versions
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleCopyShareLink(list)}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {copiedListId === list.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedListId === list.id ? 'Copied' : 'Copy Link'}
                        </button>

                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setManageBusyId(list.id);
                            try {
                              await archiveOrDeleteMeritList({
                                list,
                                mode: list.archived ? 'unarchive' : 'archive',
                                actorUid,
                                actorName,
                                actorRole,
                              });
                              showToast(
                                list.archived ? 'Restored from archive' : 'Archived merit list',
                                'success'
                              );
                            } finally {
                              setManageBusyId(null);
                            }
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          {list.archived ? 'Unarchive' : 'Archive'}
                        </button>

                        {confirmDeleteId === list.id ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setManageBusyId(list.id);
                              try {
                                await archiveOrDeleteMeritList({
                                  list,
                                  mode: 'delete',
                                  actorUid,
                                  actorName,
                                  actorRole,
                                });
                                setConfirmDeleteId(null);
                                showToast('Merit list deleted', 'success');
                              } finally {
                                setManageBusyId(null);
                              }
                            }}
                            className="min-h-[36px] rounded-xl bg-rose-700 px-3 text-xs font-bold text-white hover:bg-rose-800"
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(list.id)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: MERIT AUDIT LOG */}
      {subTab === 'audit' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-lg font-bold text-slate-900">
            Merit Operations Activity Log ({auditLogs.length})
          </h3>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No merit list imports, edits, approvals, or deletions logged yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
              {auditLogs.map((log) => (
                <li key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900">
                      [{log.action.toUpperCase()}] {log.listTitle}
                    </p>
                    <p className="text-slate-600">{log.details}</p>
                    <p className="text-[11px] text-slate-500">
                      By {log.actorName} ({log.actorRole})
                    </p>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                    {formatTimestampWithTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* MODAL: Inline Edit Draft Candidate */}
      {editingDraftCandidate && (
        <CandidateEditModal
          candidate={editingDraftCandidate}
          busy={false}
          onClose={() => setEditingDraftCandidate(null)}
          onSave={(updated) => {
            setDraftCandidates((prev) =>
              prev.map((c) =>
                c.id === updated.id
                  ? {
                      ...updated,
                      needsReview: false,
                      reviewReason: '',
                      confidenceScore: 100,
                    }
                  : c
              )
            );
            setEditingDraftCandidate(null);
            showToast('Candidate record updated in draft', 'success');
          }}
        />
      )}

      {/* MODAL: Inspect & Edit Saved List Candidates */}
      {inspectList && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {inspectList.title} — Candidate Records
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectCandidates.length} loaded · Click Fix on any row to edit &amp; verify
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectList(null)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setInspectFlaggedOnly((v) => !v)}
                className={`min-h-[34px] rounded-xl px-3 text-xs font-bold border ${
                  inspectFlaggedOnly
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-slate-50 text-slate-700 border-slate-300'
                }`}
              >
                {inspectFlaggedOnly ? 'Showing Needs Review Only' : 'Filter Needs Review'}
              </button>
              <input
                type="search"
                value={inspectSearch}
                onChange={(e) => setInspectSearch(e.target.value)}
                placeholder="Search candidates..."
                className="min-h-[36px] w-full sm:w-72 rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {inspectLoading ? (
                <div className="py-12 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading candidates...
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredInspectCandidates.slice(0, 120).map((cand) => (
                    <div
                      key={cand.id}
                      className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                        cand.needsReview
                          ? 'border-amber-300 bg-amber-50/70'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <p className="font-bold text-slate-900">
                          {cand.overallMeritPosition !== undefined
                            ? `#${cand.overallMeritPosition} `
                            : ''}
                          {cand.name}
                          {cand.collegeSerialNumber !== undefined
                            ? ` (College Sr #${cand.collegeSerialNumber})`
                            : ''}
                        </p>
                        <p className="text-slate-600">
                          {[
                            cand.rollNumber && `Roll: ${cand.rollNumber}`,
                            cand.aggregatePercent !== undefined && `Agg: ${cand.aggregatePercent}%`,
                            cand.allocatedCollege,
                            cand.category,
                            cand.selectionStatus,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingSavedCandidate({ ...cand })}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Fix Row
                      </button>
                    </div>
                  ))}
                  {filteredInspectCandidates.length > 120 && (
                    <p className="text-[11px] text-center text-slate-500 py-2">
                      Showing first 120 matches — narrow your search above to locate specific rows.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Edit Saved Candidate */}
      {editingSavedCandidate && inspectList && (
        <CandidateEditModal
          candidate={editingSavedCandidate}
          busy={savingCandidateRow}
          onClose={() => setEditingSavedCandidate(null)}
          onSave={async (updated) => {
            setSavingCandidateRow(true);
            try {
              await updateMeritCandidateRow({
                list: inspectList,
                candidate: updated,
                actorUid,
                actorName,
                actorRole,
              });
              setInspectCandidates((prev) =>
                prev.map((c) =>
                  c.id === updated.id ? { ...updated, needsReview: false, confidenceScore: 100 } : c
                )
              );
              setEditingSavedCandidate(null);
              showToast('Candidate record saved & verified', 'success');
            } catch (err) {
              showToast('Save failed', 'error', err instanceof Error ? err.message : undefined);
            } finally {
              setSavingCandidateRow(false);
            }
          }}
        />
      )}

      {/* MODAL: Version History & Restore */}
      {historyModalList && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Version History — {historyModalList.title}
                </h3>
                <p className="text-xs text-slate-500">
                  Current Version: v{historyModalList.currentVersion}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalList(null)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {historyVersions.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  No version snapshots found.
                </p>
              ) : (
                historyVersions.map((ver) => (
                  <div
                    key={ver.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        v{ver.version} · {ver.candidateCount} candidates ·{' '}
                        {MERIT_CLASSIFICATION_LABELS[ver.classification]}
                      </span>
                      <span className="font-mono-tabular text-slate-500">
                        {new Date(ver.createdAtMs).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      Imported by {ver.createdByName} · Source: {ver.sourceFilename || ver.sourceUrl || ver.sourceType}
                    </p>
                    {ver.diffFromPrevious && (
                      <div className="rounded-lg bg-white border border-slate-200 p-2 text-[11px] text-slate-700">
                        Diff vs v{ver.diffFromPrevious.previousVersion}: +
                        {ver.diffFromPrevious.addedCount} added, -{ver.diffFromPrevious.removedCount}{' '}
                        removed, {ver.diffFromPrevious.changedMeritPositionCount} rank updates,{' '}
                        {ver.diffFromPrevious.changedCollegeCount} college changes
                      </div>
                    )}
                    {ver.version !== historyModalList.currentVersion && (
                      <button
                        type="button"
                        disabled={restoringVersionId === ver.id}
                        onClick={async () => {
                          setRestoringVersionId(ver.id);
                          try {
                            await restoreMeritListVersion({
                              list: historyModalList,
                              versionRecord: ver,
                              actorUid,
                              actorName,
                              actorRole,
                            });
                            showToast(`Restored version v${ver.version}`, 'success');
                            setHistoryModalList(null);
                          } catch (err) {
                            showToast(
                              'Restore failed',
                              'error',
                              err instanceof Error ? err.message : undefined
                            );
                          } finally {
                            setRestoringVersionId(null);
                          }
                        }}
                        className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore v{ver.version}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CandidateEditModal({
  candidate,
  busy,
  onClose,
  onSave,
}: {
  candidate: MeritCandidateRecord;
  busy: boolean;
  onClose: () => void;
  onSave: (updated: MeritCandidateRecord) => void | Promise<void>;
}) {
  const [form, setForm] = useState<MeritCandidateRecord>(candidate);

  const setNum = (key: keyof MeritCandidateRecord, raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setForm((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      setForm((prev) => ({ ...prev, [key]: num }));
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="font-display text-lg font-bold text-slate-900">
            Verify &amp; Edit Candidate Record
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Candidate Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) =>
                setForm({
                  ...form,
                  name: e.target.value,
                  nameLower: e.target.value.toLowerCase().trim(),
                })
              }
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Roll Number</label>
            <input
              type="text"
              value={form.rollNumber || ''}
              onChange={(e) => setForm({ ...form, rollNumber: e.target.value || undefined })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Application ID</label>
            <input
              type="text"
              value={form.applicationId || ''}
              onChange={(e) => setForm({ ...form, applicationId: e.target.value || undefined })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">District</label>
            <input
              type="text"
              value={form.district || ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  district: e.target.value || undefined,
                  districtLower: e.target.value ? e.target.value.toLowerCase().trim() : undefined,
                })
              }
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Overall Merit Position
            </label>
            <input
              type="number"
              value={form.overallMeritPosition ?? ''}
              onChange={(e) => setNum('overallMeritPosition', e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              College-Wise Serial #
            </label>
            <input
              type="number"
              value={form.collegeSerialNumber ?? ''}
              onChange={(e) => setNum('collegeSerialNumber', e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Aggregate %</label>
            <input
              type="number"
              step="0.0001"
              value={form.aggregatePercent ?? ''}
              onChange={(e) => setNum('aggregatePercent', e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">MDCAT Marks</label>
            <input
              type="number"
              step="0.01"
              value={form.mdcatMarks ?? ''}
              onChange={(e) => setNum('mdcatMarks', e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">FSc Marks</label>
            <input
              type="number"
              step="0.01"
              value={form.fscMarks ?? ''}
              onChange={(e) => setNum('fscMarks', e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Matric Marks</label>
            <input
              type="number"
              step="0.01"
              value={form.matricMarks ?? ''}
              onChange={(e) => setNum('matricMarks', e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Allocated College</label>
            <input
              type="text"
              value={form.allocatedCollege || ''}
              onChange={(e) =>
                setForm({
                  ...form,
                  allocatedCollege: e.target.value || undefined,
                  collegeLower: e.target.value ? e.target.value.toLowerCase().trim() : undefined,
                })
              }
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Category / Quota</label>
            <input
              type="text"
              value={form.category || ''}
              onChange={(e) => setForm({ ...form, category: e.target.value || undefined })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Selection Status</label>
            <input
              type="text"
              value={form.selectionStatus || ''}
              onChange={(e) => setForm({ ...form, selectionStatus: e.target.value || undefined })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !form.name.trim()}
            onClick={() => void onSave(form)}
            className="min-h-[38px] rounded-xl bg-emerald-800 px-5 text-xs font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            {busy ? 'Saving...' : 'Mark Verified & Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
