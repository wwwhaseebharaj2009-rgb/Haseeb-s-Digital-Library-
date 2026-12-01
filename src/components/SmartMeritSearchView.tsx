import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Calendar,
  Check,
  Copy,
  Filter,
  GraduationCap,
  Hash,
  Loader2,
  MapPin,
  MessageCircle,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { fetchCandidatesForList, subscribePublishedMeritLists } from '../lib/meritService';
import {
  buildMeritPortalUrl,
  buildWhatsAppShareUrl,
  MERIT_CLASSIFICATION_LABELS,
} from '../lib/validation';
import type {
  MeritCandidateRecord,
  MeritListClassification,
  MeritListRecord,
  MeritVerificationStatus,
} from '../types/library';

interface SmartMeritSearchViewProps {
  initialListId?: string | null;
  onConsumeInitialList?: () => void;
  onBackHome: () => void;
  smartMeritTagline?: string;
}

type MeritSortKey =
  | 'highestMeritPosition'
  | 'highestAggregate'
  | 'lowestAggregate'
  | 'name'
  | 'college';

const PAGE_SIZE = 25;

function getVerificationBadge(status: MeritVerificationStatus) {
  if (status === 'official_verified') {
    return {
      label: 'Officially Verified Source',
      tone: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      icon: ShieldCheck,
    };
  }
  if (status === 'official_domain_unconfirmed') {
    return {
      label: 'Official Domain · Publication Unconfirmed',
      tone: 'bg-amber-100 text-amber-900 border-amber-300',
      icon: ShieldAlert,
    };
  }
  if (status === 'unofficial_source') {
    return {
      label: 'Unofficial Source',
      tone: 'bg-rose-100 text-rose-900 border-rose-300',
      icon: ShieldAlert,
    };
  }
  return {
    label: 'Uploaded Document (Not Officially Verified)',
    tone: 'bg-slate-100 text-slate-800 border-slate-300',
    icon: ShieldAlert,
  };
}

export function SmartMeritSearchView({
  initialListId,
  onConsumeInitialList,
  onBackHome,
  smartMeritTagline,
}: SmartMeritSearchViewProps) {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [lists, setLists] = useState<MeritListRecord[]>([]);
  const [listsLoading, setListsLoading] = useState(true);

  // Scope selectors
  const [selectedInstitution, setSelectedInstitution] = useState('ALL');
  const [selectedSession, setSelectedSession] = useState('ALL');
  const [selectedClassification, setSelectedClassification] = useState<string>('ALL');
  const [selectedListId, setSelectedListId] = useState<string>('');

  // Loaded candidates for the selected list
  const [candidates, setCandidates] = useState<MeritCandidateRecord[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);

  // Instant search + advanced filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCollege, setSelectedCollege] = useState('ALL');
  const [selectedDistrict, setSelectedDistrict] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [minAggregate, setMinAggregate] = useState('');
  const [maxAggregate, setMaxAggregate] = useState('');
  const [maxMeritPosition, setMaxMeritPosition] = useState('');
  const [sortKey, setSortKey] = useState<MeritSortKey>('highestMeritPosition');
  const [showFilters, setShowFilters] = useState(false);

  const [page, setPage] = useState(1);
  const [activeCandidate, setActiveCandidate] = useState<MeritCandidateRecord | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    const unsub = subscribePublishedMeritLists((items) => {
      setLists(items);
      setListsLoading(false);
    });
    return unsub;
  }, []);

  // Derive available Institutions, Sessions, and Categories across published lists
  const institutions = useMemo(
    () => Array.from(new Set(lists.map((l) => l.institutionName).filter(Boolean))).sort(),
    [lists]
  );

  const sessions = useMemo(
    () => Array.from(new Set(lists.map((l) => l.academicSession).filter(Boolean))).sort().reverse(),
    [lists]
  );

  const classifications = useMemo(
    () => Array.from(new Set(lists.map((l) => l.classification))),
    [lists]
  );

  const matchingLists = useMemo(() => {
    return lists.filter((l) => {
      if (selectedInstitution !== 'ALL' && l.institutionName !== selectedInstitution) return false;
      if (selectedSession !== 'ALL' && l.academicSession !== selectedSession) return false;
      if (selectedClassification !== 'ALL' && l.classification !== selectedClassification) {
        return false;
      }
      return true;
    });
  }, [lists, selectedInstitution, selectedSession, selectedClassification]);

  // Honor deep link ?meritList=<id> or default to latest matching published list
  useEffect(() => {
    if (lists.length === 0) return;
    if (initialListId) {
      const target = lists.find((l) => l.id === initialListId);
      if (target) {
        setSelectedInstitution('ALL');
        setSelectedSession('ALL');
        setSelectedClassification('ALL');
        setSelectedListId(target.id);
        onConsumeInitialList?.();
        return;
      }
      onConsumeInitialList?.();
    }
    if (matchingLists.length > 0 && !matchingLists.some((l) => l.id === selectedListId)) {
      setSelectedListId(matchingLists[0].id);
    } else if (matchingLists.length === 0) {
      setSelectedListId('');
    }
  }, [lists, matchingLists, selectedListId, initialListId, onConsumeInitialList]);

  const activeList = useMemo(
    () => lists.find((l) => l.id === selectedListId) || null,
    [lists, selectedListId]
  );

  // Load candidate records whenever selected list changes
  useEffect(() => {
    if (!selectedListId) {
      setCandidates([]);
      return;
    }
    let cancelled = false;
    setCandidatesLoading(true);
    void fetchCandidatesForList(selectedListId, 10000)
      .then((rows) => {
        if (!cancelled) {
          setCandidates(rows);
          setPage(1);
        }
      })
      .catch(() => {
        if (!cancelled) setCandidates([]);
      })
      .finally(() => {
        if (!cancelled) setCandidatesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedListId]);

  // Reset candidate-level filters when switching lists
  useEffect(() => {
    setSelectedCollege('ALL');
    setSelectedDistrict('ALL');
    setSelectedCategory('ALL');
    setSelectedStatus('ALL');
    setMinAggregate('');
    setMaxAggregate('');
    setMaxMeritPosition('');
    setPage(1);
  }, [selectedListId]);

  const collegeOptions = useMemo(() => {
    const set = new Set<string>(activeList?.collegesList || []);
    candidates.forEach((c) => {
      if (c.allocatedCollege) set.add(c.allocatedCollege);
    });
    return Array.from(set).sort();
  }, [activeList?.collegesList, candidates]);

  const districtOptions = useMemo(() => {
    const set = new Set<string>(activeList?.districtsList || []);
    candidates.forEach((c) => {
      if (c.district) set.add(c.district);
    });
    return Array.from(set).sort();
  }, [activeList?.districtsList, candidates]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(activeList?.categoriesList || []);
    candidates.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    return Array.from(set).sort();
  }, [activeList?.categoriesList, candidates]);

  const statusOptions = useMemo(() => {
    const set = new Set<string>(activeList?.statusesList || []);
    candidates.forEach((c) => {
      if (c.selectionStatus) set.add(c.selectionStatus);
    });
    return Array.from(set).sort();
  }, [activeList?.statusesList, candidates]);

  const filteredCandidates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minAgg = minAggregate.trim() ? Number(minAggregate) : null;
    const maxAgg = maxAggregate.trim() ? Number(maxAggregate) : null;
    const maxPos = maxMeritPosition.trim() ? Number(maxMeritPosition) : null;

    const list = candidates.filter((c) => {
      if (selectedCollege !== 'ALL' && c.allocatedCollege !== selectedCollege) return false;
      if (selectedDistrict !== 'ALL' && c.district !== selectedDistrict) return false;
      if (selectedCategory !== 'ALL' && c.category !== selectedCategory) return false;
      if (selectedStatus !== 'ALL' && c.selectionStatus !== selectedStatus) return false;
      if (minAgg !== null && Number.isFinite(minAgg)) {
        if (c.aggregatePercent === undefined || c.aggregatePercent < minAgg) return false;
      }
      if (maxAgg !== null && Number.isFinite(maxAgg)) {
        if (c.aggregatePercent === undefined || c.aggregatePercent > maxAgg) return false;
      }
      if (maxPos !== null && Number.isFinite(maxPos)) {
        const pos = c.overallMeritPosition ?? c.collegeSerialNumber;
        if (pos === undefined || pos > maxPos) return false;
      }

      if (!q) return true;
      const hay = [
        c.name,
        c.rollNumber || '',
        c.applicationId || '',
        c.trackingId || '',
        c.cnicLast4 || '',
        c.cnicMasked || '',
        c.district || '',
        c.allocatedCollege || '',
        c.overallMeritPosition !== undefined ? String(c.overallMeritPosition) : '',
        c.collegeSerialNumber !== undefined ? String(c.collegeSerialNumber) : '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortKey === 'highestAggregate') {
        return (b.aggregatePercent ?? -1) - (a.aggregatePercent ?? -1);
      }
      if (sortKey === 'lowestAggregate') {
        return (a.aggregatePercent ?? 999) - (b.aggregatePercent ?? 999);
      }
      if (sortKey === 'highestMeritPosition') {
        const ra = a.overallMeritPosition ?? a.collegeSerialNumber ?? 9999999;
        const rb = b.overallMeritPosition ?? b.collegeSerialNumber ?? 9999999;
        if (ra !== rb) return ra - rb;
        return (b.aggregatePercent ?? -1) - (a.aggregatePercent ?? -1);
      }
      if (sortKey === 'college') {
        return (a.allocatedCollege || 'zzz').localeCompare(b.allocatedCollege || 'zzz');
      }
      return a.name.localeCompare(b.name);
    });

    return sorted;
  }, [
    candidates,
    searchQuery,
    selectedCollege,
    selectedDistrict,
    selectedCategory,
    selectedStatus,
    minAggregate,
    maxAggregate,
    maxMeritPosition,
    sortKey,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCollege !== 'ALL' ||
    selectedDistrict !== 'ALL' ||
    selectedCategory !== 'ALL' ||
    selectedStatus !== 'ALL' ||
    minAggregate.trim() !== '' ||
    maxAggregate.trim() !== '' ||
    maxMeritPosition.trim() !== '';

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedCollege('ALL');
    setSelectedDistrict('ALL');
    setSelectedCategory('ALL');
    setSelectedStatus('ALL');
    setMinAggregate('');
    setMaxAggregate('');
    setMaxMeritPosition('');
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / PAGE_SIZE));
  const pagedCandidates = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredCandidates.slice(start, start + PAGE_SIZE);
  }, [filteredCandidates, page]);

  const shareUrl = buildMeritPortalUrl(activeList?.id, firebaseUser?.uid);
  const whatsappShareUrl = buildWhatsAppShareUrl(
    activeList
      ? `Check ${activeList.title} (${activeList.institutionName} · ${activeList.academicSession}) instantly on Smart Merit Search:\n${shareUrl}`
      : `Search medical merit lists on Haseeb's Digital Library — Smart Merit Search:\n${shareUrl}`
  );

  const handleCopyShare = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2400);
      showToast('Clean merit link copied', 'success');
    } catch {
      showToast('Copy failed', 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-emerald-50 hover:border-emerald-300 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          Back to Home
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShare}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedLink ? 'Link Copied' : 'Copy Link'}
          </button>
          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Share via WhatsApp
          </a>
        </div>
      </div>

      {/* Hero Header */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-900 text-white p-6 sm:p-8 space-y-3 shadow-sm">
        <div className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/20 px-3 py-1 text-xs font-bold text-emerald-200">
          <GraduationCap className="w-4 h-4 text-amber-300" aria-hidden="true" />
          SMART MERIT SEARCH PORTAL
        </div>
        <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
          Smart Merit Search
        </h1>
        <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
          {smartMeritTagline ||
            'Search verified medical university merit lists, college allocations, and aggregates in real time.'}
        </p>
      </section>

      {listsLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-700 mx-auto" />
          <p className="text-sm text-slate-600">Loading published merit lists...</p>
        </div>
      ) : lists.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2">
          <GraduationCap className="w-9 h-9 text-slate-400 mx-auto" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            No Merit Lists Published Yet
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            As soon as administrators upload and approve official merit lists, students can search
            and filter candidates here.
          </p>
        </div>
      ) : (
        <>
          {/* Scope Selectors + Instant Search Bar */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Institution
                </label>
                <select
                  value={selectedInstitution}
                  onChange={(e) => setSelectedInstitution(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm font-medium"
                >
                  <option value="ALL">All Institutions ({institutions.length})</option>
                  {institutions.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Academic Session
                </label>
                <select
                  value={selectedSession}
                  onChange={(e) => setSelectedSession(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm font-medium"
                >
                  <option value="ALL">All Sessions</option>
                  {sessions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Merit Category
                </label>
                <select
                  value={selectedClassification}
                  onChange={(e) => setSelectedClassification(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm font-medium"
                >
                  <option value="ALL">All Merit List Types</option>
                  {classifications.map((c) => (
                    <option key={c} value={c}>
                      {MERIT_CLASSIFICATION_LABELS[c as MeritListClassification] || c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Active Merit List ({matchingLists.length})
                </label>
                <select
                  value={selectedListId}
                  onChange={(e) => setSelectedListId(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-emerald-400 bg-emerald-50/60 px-3 text-xs sm:text-sm font-bold text-emerald-950"
                >
                  {matchingLists.length === 0 ? (
                    <option value="">No matching lists</option>
                  ) : (
                    matchingLists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.title} ({l.academicSession})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {/* Active List Source Verification & Context Banner */}
            {activeList && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const badge = getVerificationBadge(activeList.verificationStatus);
                    const Icon = badge.icon;
                    return (
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${badge.tone}`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        {badge.label}
                      </span>
                    );
                  })()}
                  <span className="text-slate-600 font-medium">
                    {MERIT_CLASSIFICATION_LABELS[activeList.classification]}
                    {activeList.publishedDate ? ` · Published ${activeList.publishedDate}` : ''}
                    {` · Version v${activeList.currentVersion}`}
                  </span>
                </div>
                <span className="font-mono-tabular font-bold text-slate-700">
                  {candidates.length} Total Records
                </span>
              </div>
            )}

            {/* Instant Search Bar + Filter Toggle */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by full/partial name, roll number, app/tracking ID, CNIC last-4, district, college, or merit rank..."
                  className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={sortKey}
                  onChange={(e) => {
                    setSortKey(e.target.value as MeritSortKey);
                    setPage(1);
                  }}
                  aria-label="Sort candidates"
                  className="min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 text-xs sm:text-sm font-semibold text-slate-800"
                >
                  <option value="highestMeritPosition">Sort: Top Merit Rank</option>
                  <option value="highestAggregate">Sort: Highest Aggregate</option>
                  <option value="lowestAggregate">Sort: Lowest Aggregate</option>
                  <option value="name">Sort: Candidate Name (A–Z)</option>
                  <option value="college">Sort: College (A–Z)</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`min-h-[46px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 text-xs sm:text-sm font-bold transition-colors ${
                    showFilters
                      ? 'border-emerald-800 bg-emerald-800 text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  Filters
                </button>
              </div>
            </div>

            {/* Expandable Advanced Filters */}
            {showFilters && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Allocated College
                  </label>
                  <select
                    value={selectedCollege}
                    onChange={(e) => {
                      setSelectedCollege(e.target.value);
                      setPage(1);
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="ALL">All Colleges ({collegeOptions.length})</option>
                    {collegeOptions.map((col) => (
                      <option key={col} value={col}>
                        {col}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    District / Domicile
                  </label>
                  <select
                    value={selectedDistrict}
                    onChange={(e) => {
                      setSelectedDistrict(e.target.value);
                      setPage(1);
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="ALL">All Districts ({districtOptions.length})</option>
                    {districtOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Quota / Category
                  </label>
                  <select
                    value={selectedCategory}
                    onChange={(e) => {
                      setSelectedCategory(e.target.value);
                      setPage(1);
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="ALL">All Categories ({categoryOptions.length})</option>
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Selection Status
                  </label>
                  <select
                    value={selectedStatus}
                    onChange={(e) => {
                      setSelectedStatus(e.target.value);
                      setPage(1);
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="ALL">All Statuses</option>
                    {statusOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Min Aggregate (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={minAggregate}
                    onChange={(e) => {
                      setMinAggregate(e.target.value);
                      setPage(1);
                    }}
                    placeholder="e.g. 90"
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Max Aggregate (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    value={maxAggregate}
                    onChange={(e) => {
                      setMaxAggregate(e.target.value);
                      setPage(1);
                    }}
                    placeholder="e.g. 98"
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Max Merit Position (Top N)
                  </label>
                  <input
                    type="number"
                    value={maxMeritPosition}
                    onChange={(e) => {
                      setMaxMeritPosition(e.target.value);
                      setPage(1);
                    }}
                    placeholder="e.g. 500"
                    className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 text-xs"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    disabled={!hasActiveFilters}
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Clear Filters
                  </button>
                </div>
              </div>
            )}

            {/* Count & Clear bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-mono-tabular">
                Showing <strong>{filteredCandidates.length}</strong> matching candidate
                {filteredCandidates.length === 1 ? '' : 's'}
                {candidates.length !== filteredCandidates.length
                  ? ` (out of ${candidates.length})`
                  : ''}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 text-emerald-800 font-bold hover:underline"
                >
                  <Filter className="w-3.5 h-3.5" />
                  Clear all filters
                </button>
              )}
            </div>
          </section>

          {/* Candidate Results Grid */}
          {candidatesLoading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-700 mx-auto" />
              <p className="text-sm text-slate-600">Loading merit list records...</p>
            </div>
          ) : pagedCandidates.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center space-y-2">
              <Search className="w-8 h-8 text-slate-400 mx-auto" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                No Matching Candidates Found
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Try searching with partial name, roll number, application ID, or clearing filters.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="mt-2 min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {pagedCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => setActiveCandidate(cand)}
                    className="text-left rounded-2xl border border-slate-200 bg-white p-4 space-y-3 hover:border-emerald-500 hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {cand.overallMeritPosition !== undefined && (
                            <span className="rounded-lg bg-emerald-900 px-2.5 py-0.5 text-[11px] font-bold font-mono-tabular text-white">
                              Overall #{cand.overallMeritPosition}
                            </span>
                          )}
                          {cand.collegeSerialNumber !== undefined && (
                            <span className="rounded-lg bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-semibold font-mono-tabular text-slate-700">
                              College Sr #{cand.collegeSerialNumber}
                            </span>
                          )}
                        </div>
                        {cand.aggregatePercent !== undefined && (
                          <span className="font-mono-tabular text-sm font-extrabold text-emerald-900 shrink-0">
                            {cand.aggregatePercent}%
                          </span>
                        )}
                      </div>

                      <h3 className="font-display text-base font-bold text-slate-900 leading-snug">
                        {cand.name}
                      </h3>

                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                        {cand.rollNumber && (
                          <span className="font-mono-tabular">Roll: {cand.rollNumber}</span>
                        )}
                        {cand.applicationId && (
                          <span className="font-mono-tabular">App: {cand.applicationId}</span>
                        )}
                        {cand.trackingId && (
                          <span className="font-mono-tabular">Track: {cand.trackingId}</span>
                        )}
                        {cand.district && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-emerald-700" />
                            {cand.district}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 space-y-1.5 text-xs">
                      {cand.allocatedCollege && (
                        <p className="font-semibold text-emerald-950 flex items-start gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{cand.allocatedCollege}</span>
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {cand.category && (
                          <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            {cand.category}
                          </span>
                        )}
                        {cand.selectionStatus && (
                          <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                            {cand.selectionStatus}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-700">
                  <span className="font-mono-tabular">
                    Page {page} of {totalPages} ({filteredCandidates.length} results)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => {
                        setPage((p) => Math.max(1, p - 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[36px] rounded-xl border border-slate-300 px-3.5 disabled:opacity-40 hover:bg-slate-50"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => {
                        setPage((p) => Math.min(totalPages, p + 1));
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[36px] rounded-xl border border-slate-300 px-3.5 disabled:opacity-40 hover:bg-slate-50"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Detailed Candidate Profile Modal (only shows fields present in original source) */}
      {activeCandidate && activeList && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  {activeList.institutionName} · {activeList.academicSession}
                </p>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                  {activeCandidate.name}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {activeCandidate.category && (
                    <span className="rounded-lg bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                      {activeCandidate.category}
                    </span>
                  )}
                  {activeCandidate.selectionStatus && (
                    <span className="rounded-lg bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-950">
                      {activeCandidate.selectionStatus}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveCandidate(null)}
                aria-label="Close candidate details"
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ranks & Aggregate Highlight (clearly distinguishing Overall vs College Serial) */}
            {(activeCandidate.overallMeritPosition !== undefined ||
              activeCandidate.collegeSerialNumber !== undefined ||
              activeCandidate.aggregatePercent !== undefined) && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {activeCandidate.overallMeritPosition !== undefined && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                    <p className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                      <Award className="w-3.5 h-3.5" />
                      Overall Merit Position
                    </p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-emerald-950 mt-1">
                      #{activeCandidate.overallMeritPosition}
                    </p>
                  </div>
                )}
                {activeCandidate.collegeSerialNumber !== undefined && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                    <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                      <Hash className="w-3.5 h-3.5" />
                      College-Wise Serial #
                    </p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-slate-900 mt-1">
                      #{activeCandidate.collegeSerialNumber}
                    </p>
                  </div>
                )}
                {activeCandidate.aggregatePercent !== undefined && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5">
                    <p className="text-[11px] font-semibold text-amber-900">Aggregate</p>
                    <p className="font-mono-tabular text-2xl font-extrabold text-amber-950 mt-1">
                      {activeCandidate.aggregatePercent}%
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Allocated College */}
            {activeCandidate.allocatedCollege && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-emerald-700" />
                  Allocated College / Institution
                </p>
                <p className="text-sm sm:text-base font-bold text-slate-900">
                  {activeCandidate.allocatedCollege}
                </p>
              </div>
            )}

            {/* Marks Breakdown (only present fields) */}
            {(activeCandidate.matricMarks !== undefined ||
              activeCandidate.fscMarks !== undefined ||
              activeCandidate.mdcatMarks !== undefined) && (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Academic Marks Breakdown
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {activeCandidate.matricMarks !== undefined && (
                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">Matric</p>
                      <p className="font-mono-tabular text-sm font-bold text-slate-900">
                        {activeCandidate.matricMarks}
                        {activeCandidate.matricTotal ? ` / ${activeCandidate.matricTotal}` : ''}
                      </p>
                    </div>
                  )}
                  {activeCandidate.fscMarks !== undefined && (
                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">FSc / HSSC</p>
                      <p className="font-mono-tabular text-sm font-bold text-slate-900">
                        {activeCandidate.fscMarks}
                        {activeCandidate.fscTotal ? ` / ${activeCandidate.fscTotal}` : ''}
                      </p>
                    </div>
                  )}
                  {activeCandidate.mdcatMarks !== undefined && (
                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="text-[11px] text-slate-500">MDCAT / Entry Test</p>
                      <p className="font-mono-tabular text-sm font-bold text-slate-900">
                        {activeCandidate.mdcatMarks}
                        {activeCandidate.mdcatTotal ? ` / ${activeCandidate.mdcatTotal}` : ''}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Available Identifiers */}
            {(activeCandidate.rollNumber ||
              activeCandidate.applicationId ||
              activeCandidate.trackingId ||
              activeCandidate.cnicMasked ||
              activeCandidate.district) && (
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {activeCandidate.rollNumber && (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500">Roll Number</p>
                    <p className="font-mono-tabular font-bold text-slate-900">
                      {activeCandidate.rollNumber}
                    </p>
                  </div>
                )}
                {activeCandidate.applicationId && (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500">Application ID</p>
                    <p className="font-mono-tabular font-bold text-slate-900">
                      {activeCandidate.applicationId}
                    </p>
                  </div>
                )}
                {activeCandidate.trackingId && (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500">Tracking ID</p>
                    <p className="font-mono-tabular font-bold text-slate-900">
                      {activeCandidate.trackingId}
                    </p>
                  </div>
                )}
                {activeCandidate.cnicMasked && (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500">Protected CNIC</p>
                    <p className="font-mono-tabular font-bold text-slate-900">
                      {activeCandidate.cnicMasked}
                    </p>
                  </div>
                )}
                {activeCandidate.district && (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="text-[11px] text-slate-500">District / Domicile</p>
                    <p className="font-bold text-slate-900">{activeCandidate.district}</p>
                  </div>
                )}
              </div>
            )}

            {/* Source provenance footer */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1">
              <p className="font-bold text-slate-800 flex items-center gap-1.5">
                <UserCheck className="w-4 h-4 text-emerald-700" />
                {activeList.title}
              </p>
              <p className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  {activeList.academicSession}
                </span>
                <span>·</span>
                <span>{MERIT_CLASSIFICATION_LABELS[activeList.classification]}</span>
                {activeCandidate.sourcePage ? (
                  <>
                    <span>·</span>
                    <span>Source Page {activeCandidate.sourcePage}</span>
                  </>
                ) : null}
              </p>
              <p className="text-[11px] text-slate-500">{activeList.verificationNote}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
