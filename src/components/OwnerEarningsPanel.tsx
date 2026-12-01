import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  Banknote,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  MessageCircle,
  Plus,
  Save,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Tag,
  ToggleLeft,
  ToggleRight,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import {
  DEFAULT_OWNER_EARNING_CONFIG,
  DEFAULT_SPECIAL_OFFERS_CONFIG,
  MOBILE_WALLET_CHANNELS,
  formatOwnerCurrency,
  getSavedWalletForChannel,
  isValidWalletAccountInput,
  normalizePkWalletNumber,
  saveOwnerEarningConfig,
  saveSpecialOffersConfig,
  subscribeOwnerEarningConfig,
  subscribeSpecialOffersConfig,
} from '../lib/earningService';
import { buildWhatsAppShareUrl, generateSafeId, getPublicAppOrigin } from '../lib/validation';
import type {
  ActivityLog,
  MdcatExamAttempt,
  MobileWalletChannel,
  OwnerEarningConfig,
  OwnerPayoutEntry,
  OwnerWalletAccounts,
  OwnerWalletDepositEntry,
  SpecialOfferItem,
  SpecialOffersConfig,
  UserProfile,
} from '../types/library';

interface OwnerEarningsPanelProps {
  ownerUid: string;
  ownerName: string;
  users: UserProfile[];
  activityLogs: ActivityLog[];
  examAttempts: MdcatExamAttempt[];
}

type WalletActionMode = 'payout' | 'add_money';
type LedgerFilter = 'all' | 'deposits' | 'payouts';

type UnifiedLedgerItem =
  | {
      kind: 'deposit';
      id: string;
      amountPkr: number;
      channel: MobileWalletChannel;
      accountNumber?: string;
      accountTitle?: string;
      referenceId?: string;
      note: string;
      recordedAtMs: number;
    }
  | {
      kind: 'payout';
      entryType: 'payout' | 'transfer';
      id: string;
      amountPkr: number;
      channel: MobileWalletChannel;
      accountNumber?: string;
      accountTitle?: string;
      referenceId?: string;
      note: string;
      recordedAtMs: number;
    };

function getChannelBadgeStyle(channel?: MobileWalletChannel): string {
  const found = MOBILE_WALLET_CHANNELS.find((c) => c.id === channel);
  return found ? found.badgeClass : 'bg-slate-100 text-slate-700 border-slate-300';
}

export function OwnerEarningsPanel({
  ownerUid,
  ownerName,
  users,
  activityLogs,
  examAttempts,
}: OwnerEarningsPanelProps) {
  const { showToast } = useToast();

  const [config, setConfig] = useState<
    Omit<OwnerEarningConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
  >(DEFAULT_OWNER_EARNING_CONFIG);

  const [saving, setSaving] = useState(false);

  // Wallet operation state
  const [walletMode, setWalletMode] = useState<WalletActionMode>('payout');
  const [selectedChannel, setSelectedChannel] = useState<MobileWalletChannel>('JazzCash');
  const [payoutSubType, setPayoutSubType] = useState<'payout' | 'transfer'>('payout');

  // Payout / Transfer form fields
  const [payoutAmount, setPayoutAmount] = useState('');
  const [recipientTitle, setRecipientTitle] = useState('');
  const [recipientNumber, setRecipientNumber] = useState('');
  const [payoutRefId, setPayoutRefId] = useState('');
  const [payoutNoteInput, setPayoutNoteInput] = useState('');

  // Add Money form fields
  const [depositChannel, setDepositChannel] = useState<MobileWalletChannel>('JazzCash');
  const [depositAmount, setDepositAmount] = useState('');
  const [senderTitle, setSenderTitle] = useState('');
  const [senderNumber, setSenderNumber] = useState('');
  const [depositRefId, setDepositRefId] = useState('');
  const [depositNote, setDepositNote] = useState('');

  // Ledger filter
  const [ledgerFilter, setLedgerFilter] = useState<LedgerFilter>('all');

  // Special Offers & Google Search/AdSense settings
  const [offersConfig, setOffersConfig] = useState<
    Omit<SpecialOffersConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
  >(DEFAULT_SPECIAL_OFFERS_CONFIG);
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDescription, setOfferDescription] = useState('');
  const [offerBadge, setOfferBadge] = useState('Special Offer');
  const [offerPricePkr, setOfferPricePkr] = useState('');
  const [offerOriginalPricePkr, setOfferOriginalPricePkr] = useState('');
  const [offerPaymentSummary, setOfferPaymentSummary] = useState('');

  useEffect(() => {
    const unsub = subscribeOwnerEarningConfig((loaded) => {
      setConfig(loaded);
    });
    const unsubOffers = subscribeSpecialOffersConfig((loaded) => {
      setOffersConfig(loaded);
    });
    return () => {
      unsub();
      unsubOffers();
    };
  }, []);

  // Auto-populate saved account details when choosing Self Payout or switching channel
  useEffect(() => {
    if (payoutSubType === 'payout') {
      const saved = getSavedWalletForChannel(config.walletAccounts, selectedChannel);
      setRecipientTitle(saved.title);
      setRecipientNumber(saved.number);
    }
  }, [selectedChannel, payoutSubType, config.walletAccounts]);

  const liveMetrics = useMemo(() => {
    const now = Date.now();
    const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

    const studentUsers = users.filter((u) => u.role !== 'admin');
    const totalStudents = studentUsers.length;

    const studentsLast7d = studentUsers.filter((u) => {
      const ms = u.createdAt?.toMillis?.() ?? 0;
      return ms >= sevenDaysAgo;
    }).length;

    const studentsLast30d = studentUsers.filter((u) => {
      const ms = u.createdAt?.toMillis?.() ?? 0;
      return ms >= thirtyDaysAgo;
    }).length;

    const activeUids30d = new Set<string>();
    for (const log of activityLogs) {
      const ms = log.timestamp?.toMillis?.() ?? 0;
      if (ms >= thirtyDaysAgo && log.userId) {
        activeUids30d.add(log.userId);
      }
    }
    for (const att of examAttempts) {
      const ms = att.createdAt?.toMillis?.() ?? 0;
      if (ms >= thirtyDaysAgo && att.studentUid) {
        activeUids30d.add(att.studentUid);
      }
    }
    const monthlyActiveStudents = Math.min(totalStudents, activeUids30d.size);
    const totalExamAttempts = examAttempts.length;

    const referralSignups = activityLogs.filter(
      (l) => l.action === 'register' && /referral|invite/i.test(l.resourceTitle || '')
    ).length;

    const signupEarningsPkr = totalStudents * config.ratePerRegisteredStudentPkr;
    const activeEarningsPkr = monthlyActiveStudents * config.ratePerMonthlyActiveStudentPkr;
    const examEarningsPkr = totalExamAttempts * config.ratePerExamAttemptPkr;
    const referralEarningsPkr = referralSignups * config.ratePerReferralPkr;
    const bonusPkr = config.monthlySponsorshipBonusPkr;

    const totalGrossEarningsPkr =
      signupEarningsPkr +
      activeEarningsPkr +
      examEarningsPkr +
      referralEarningsPkr +
      bonusPkr;

    const totalAddedMoneyPkr = config.depositHistory.reduce(
      (acc, d) => acc + (Number(d.amountPkr) || 0),
      0
    );

    const totalWithdrawnPkr = config.payoutHistory.reduce(
      (acc, p) => acc + (Number(p.amountPkr) || 0),
      0
    );

    const totalWalletPoolPkr = totalGrossEarningsPkr + totalAddedMoneyPkr;
    const netBalancePkr = Math.max(0, totalWalletPoolPkr - totalWithdrawnPkr);

    const progressPct = Math.min(
      100,
      Math.round((totalStudents / Math.max(1, config.studentGoalTarget)) * 100)
    );

    return {
      totalStudents,
      studentsLast7d,
      studentsLast30d,
      monthlyActiveStudents,
      totalExamAttempts,
      referralSignups,
      signupEarningsPkr,
      activeEarningsPkr,
      examEarningsPkr,
      referralEarningsPkr,
      bonusPkr,
      totalGrossEarningsPkr,
      totalAddedMoneyPkr,
      totalWithdrawnPkr,
      totalWalletPoolPkr,
      netBalancePkr,
      progressPct,
    };
  }, [users, activityLogs, examAttempts, config]);

  const unifiedLedger = useMemo<UnifiedLedgerItem[]>(() => {
    const items: UnifiedLedgerItem[] = [
      ...config.depositHistory.map((d) => ({
        kind: 'deposit' as const,
        id: d.id,
        amountPkr: d.amountPkr,
        channel: d.channel || 'Other',
        accountNumber: d.senderAccount,
        accountTitle: d.senderTitle,
        referenceId: d.referenceId,
        note: d.note,
        recordedAtMs: d.recordedAtMs,
      })),
      ...config.payoutHistory.map((p) => ({
        kind: 'payout' as const,
        entryType: (p.entryType === 'transfer' ? 'transfer' : 'payout') as 'payout' | 'transfer',
        id: p.id,
        amountPkr: p.amountPkr,
        channel: p.channel || 'Other',
        accountNumber: p.accountNumber,
        accountTitle: p.accountTitle,
        referenceId: p.referenceId,
        note: p.note,
        recordedAtMs: p.recordedAtMs,
      })),
    ];
    items.sort((a, b) => b.recordedAtMs - a.recordedAtMs);
    if (ledgerFilter === 'deposits') return items.filter((i) => i.kind === 'deposit');
    if (ledgerFilter === 'payouts') return items.filter((i) => i.kind === 'payout');
    return items;
  }, [config.depositHistory, config.payoutHistory, ledgerFilter]);

  const toPkr = (amountInDisplayCurrency: number): number => {
    if (config.currency === 'USD') {
      return Math.round(amountInDisplayCurrency * Math.max(1, config.usdToPkrRate));
    }
    return Math.round(amountInDisplayCurrency);
  };

  const fromPkrToDisplayInput = (amountPkr: number): string => {
    if (config.currency === 'USD') {
      return (amountPkr / Math.max(1, config.usdToPkrRate)).toFixed(2);
    }
    return String(Math.round(amountPkr));
  };

  const fmt = (pkr: number) =>
    formatOwnerCurrency(pkr, config.currency, config.usdToPkrRate);

  const handleSaveRates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await saveOwnerEarningConfig({
        nextConfig: config,
        ownerUid,
        ownerName,
      });
      showToast('Owner earning rates saved', 'success');
    } catch (err) {
      showToast(
        'Could not save earning rates',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWalletAccounts = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const normalizedAccounts: OwnerWalletAccounts = {
      upaisaTitle: config.walletAccounts.upaisaTitle.trim(),
      upaisaNumber: normalizePkWalletNumber(config.walletAccounts.upaisaNumber),
      jazzcashTitle: config.walletAccounts.jazzcashTitle.trim(),
      jazzcashNumber: normalizePkWalletNumber(config.walletAccounts.jazzcashNumber),
      easypaisaTitle: config.walletAccounts.easypaisaTitle.trim(),
      easypaisaNumber: normalizePkWalletNumber(config.walletAccounts.easypaisaNumber),
      bankTitle: config.walletAccounts.bankTitle.trim(),
      bankIban: config.walletAccounts.bankIban.trim().toUpperCase(),
    };

    if (
      normalizedAccounts.upaisaNumber &&
      !isValidWalletAccountInput('UPaisa', normalizedAccounts.upaisaNumber)
    ) {
      showToast('Enter a valid UPaisa mobile number (e.g. 033X-XXXXXXX)', 'error');
      return;
    }
    if (
      normalizedAccounts.jazzcashNumber &&
      !isValidWalletAccountInput('JazzCash', normalizedAccounts.jazzcashNumber)
    ) {
      showToast('Enter a valid JazzCash mobile number (e.g. 030X-XXXXXXX)', 'error');
      return;
    }
    if (
      normalizedAccounts.easypaisaNumber &&
      !isValidWalletAccountInput('Easypaisa', normalizedAccounts.easypaisaNumber)
    ) {
      showToast('Enter a valid Easypaisa mobile number (e.g. 034X-XXXXXXX)', 'error');
      return;
    }

    setSaving(true);
    try {
      const nextConfig = {
        ...config,
        walletAccounts: normalizedAccounts,
      };
      await saveOwnerEarningConfig({
        nextConfig,
        ownerUid,
        ownerName,
      });
      setConfig(nextConfig);
      showToast('UPaisa, JazzCash, Easypaisa & Bank accounts saved', 'success');
    } catch (err) {
      showToast(
        'Could not save wallet accounts',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayoutOrTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const numeric = Number(payoutAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      showToast('Enter a valid payout or transfer amount', 'error');
      return;
    }

    const amountPkr = toPkr(numeric);
    if (amountPkr <= 0) {
      showToast('Amount must be greater than zero', 'error');
      return;
    }
    if (amountPkr > liveMetrics.netBalancePkr) {
      showToast(
        `Insufficient wallet balance (${fmt(liveMetrics.netBalancePkr)} available). Add money first or lower the amount.`,
        'error'
      );
      return;
    }

    const cleanNumber =
      selectedChannel === 'Bank Transfer'
        ? recipientNumber.trim().toUpperCase()
        : normalizePkWalletNumber(recipientNumber);

    if (!isValidWalletAccountInput(selectedChannel, cleanNumber)) {
      showToast(
        selectedChannel === 'Bank Transfer'
          ? 'Enter a valid Bank Account / IBAN (at least 6 characters)'
          : `Enter a valid ${selectedChannel} Pakistani mobile number (03XXXXXXXXX)`,
        'error'
      );
      return;
    }

    const cleanTitle = recipientTitle.trim() || ownerName;
    const cleanRef =
      payoutRefId.trim() ||
      `${selectedChannel.slice(0, 2).toUpperCase()}-${Date.now().toString().slice(-6)}`;
    const defaultNote =
      payoutSubType === 'transfer'
        ? `Transfer via ${selectedChannel} to ${cleanTitle} (${cleanNumber})`
        : `${selectedChannel} Owner payout (${cleanNumber})`;

    const newEntry: OwnerPayoutEntry = {
      id: generateSafeId('pay'),
      amountPkr,
      channel: selectedChannel,
      accountNumber: cleanNumber,
      accountTitle: cleanTitle,
      referenceId: cleanRef,
      entryType: payoutSubType,
      note: payoutNoteInput.trim() || defaultNote,
      recordedAtMs: Date.now(),
    };

    setSaving(true);
    try {
      const nextConfig = {
        ...config,
        payoutHistory: [newEntry, ...config.payoutHistory].slice(0, 60),
      };
      await saveOwnerEarningConfig({
        nextConfig,
        ownerUid,
        ownerName,
      });
      setConfig(nextConfig);
      setPayoutAmount('');
      setPayoutRefId('');
      setPayoutNoteInput('');
      if (payoutSubType === 'transfer') {
        setRecipientTitle('');
        setRecipientNumber('');
      }
      showToast(
        `${payoutSubType === 'transfer' ? 'Transfer' : 'Payout'} via ${selectedChannel} recorded`,
        'success'
      );
    } catch (err) {
      showToast(
        'Could not record transaction',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddMoney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const numeric = Number(depositAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      showToast('Enter a valid amount to add to the app wallet', 'error');
      return;
    }
    const amountPkr = toPkr(numeric);
    if (amountPkr <= 0 || amountPkr > 100000000) {
      showToast('Enter an amount within valid PKR limits', 'error');
      return;
    }

    const cleanSender =
      depositChannel === 'Bank Transfer'
        ? senderNumber.trim().toUpperCase()
        : normalizePkWalletNumber(senderNumber);
    if (cleanSender && !isValidWalletAccountInput(depositChannel, cleanSender)) {
      showToast(
        depositChannel === 'Bank Transfer'
          ? 'Sender Bank / IBAN looks too short'
          : `Sender ${depositChannel} number should match 03XXXXXXXXX`,
        'error'
      );
      return;
    }

    const cleanRef =
      depositRefId.trim() ||
      `TOP-${depositChannel.slice(0, 2).toUpperCase()}-${Date.now().toString().slice(-6)}`;

    const newDeposit: OwnerWalletDepositEntry = {
      id: generateSafeId('dep'),
      amountPkr,
      channel: depositChannel,
      senderAccount: cleanSender || undefined,
      senderTitle: senderTitle.trim() || undefined,
      referenceId: cleanRef,
      note:
        depositNote.trim() ||
        `Added money to app wallet via ${depositChannel}${cleanSender ? ` (${cleanSender})` : ''}`,
      recordedAtMs: Date.now(),
    };

    setSaving(true);
    try {
      const nextConfig = {
        ...config,
        depositHistory: [newDeposit, ...config.depositHistory].slice(0, 60),
      };
      await saveOwnerEarningConfig({
        nextConfig,
        ownerUid,
        ownerName,
      });
      setConfig(nextConfig);
      setDepositAmount('');
      setSenderTitle('');
      setSenderNumber('');
      setDepositRefId('');
      setDepositNote('');
      showToast(`Added ${fmt(amountPkr)} via ${depositChannel} to app wallet`, 'success');
    } catch (err) {
      showToast(
        'Could not add money to wallet',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLedgerItem = async (item: UnifiedLedgerItem) => {
    if (saving) return;
    setSaving(true);
    try {
      const nextConfig =
        item.kind === 'deposit'
          ? {
              ...config,
              depositHistory: config.depositHistory.filter((d) => d.id !== item.id),
            }
          : {
              ...config,
              payoutHistory: config.payoutHistory.filter((p) => p.id !== item.id),
            };
      await saveOwnerEarningConfig({
        nextConfig,
        ownerUid,
        ownerName,
      });
      setConfig(nextConfig);
      showToast('Ledger entry removed and balance updated', 'success');
    } catch (err) {
      showToast(
        'Could not delete ledger entry',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const buildReceiptText = (item: UnifiedLedgerItem): string => {
    const sign = item.kind === 'deposit' ? '+' : '-';
    const typeLabel =
      item.kind === 'deposit'
        ? 'ADD MONEY / TOP-UP'
        : item.entryType === 'transfer'
        ? 'WALLET TRANSFER'
        : 'OWNER PAYOUT';
    const lines = [
      `MDCAT BLAZE — ${typeLabel} RECEIPT`,
      `Channel: ${item.channel}`,
      `Amount: ${sign}${fmt(item.amountPkr)} (PKR ${Math.round(item.amountPkr).toLocaleString('en-PK')})`,
      item.accountTitle ? `Title: ${item.accountTitle}` : '',
      item.accountNumber ? `Account/Mobile: ${item.accountNumber}` : '',
      item.referenceId ? `Ref / TID: ${item.referenceId}` : '',
      `Note: ${item.note}`,
      `Date: ${new Date(item.recordedAtMs).toLocaleString()}`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopyReceipt = async (item: UnifiedLedgerItem) => {
    try {
      await navigator.clipboard.writeText(buildReceiptText(item));
      showToast('Transaction receipt copied', 'success');
    } catch {
      showToast('Could not copy receipt automatically', 'info');
    }
  };

  const liveAppUrl = getPublicAppOrigin();
  const sitemapUrl = `${liveAppUrl.replace(/\/+$/, '')}/sitemap.xml`;

  const handleToggleOffersEnabled = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const nextOffersConfig = {
        ...offersConfig,
        offersEnabled: !offersConfig.offersEnabled,
      };
      await saveSpecialOffersConfig({
        nextConfig: nextOffersConfig,
        ownerUid,
        ownerName,
      });
      setOffersConfig(nextOffersConfig);
      showToast(
        nextOffersConfig.offersEnabled
          ? 'Student Special Offers turned ON'
          : 'Switched to 100% Free Mode (no student charges)',
        'success'
      );
    } catch (err) {
      showToast(
        'Could not update Special Offers setting',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGoogleSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await saveSpecialOffersConfig({
        nextConfig: offersConfig,
        ownerUid,
        ownerName,
      });
      showToast('Google Search & AdSense settings saved', 'success');
    } catch (err) {
      showToast(
        'Could not save Google settings',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFillSavedWalletsIntoOffer = () => {
    const parts: string[] = [];
    if (config.walletAccounts.jazzcashNumber) {
      parts.push(`JazzCash: ${config.walletAccounts.jazzcashNumber}`);
    }
    if (config.walletAccounts.easypaisaNumber) {
      parts.push(`Easypaisa: ${config.walletAccounts.easypaisaNumber}`);
    }
    if (config.walletAccounts.upaisaNumber) {
      parts.push(`UPaisa: ${config.walletAccounts.upaisaNumber}`);
    }
    if (config.walletAccounts.bankIban) {
      parts.push(`Bank IBAN: ${config.walletAccounts.bankIban}`);
    }
    if (parts.length === 0) {
      showToast('Save a UPaisa, JazzCash, or Easypaisa number first', 'info');
      return;
    }
    setOfferPaymentSummary(parts.join(' · '));
  };

  const handleAddSpecialOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const cleanTitle = offerTitle.trim();
    const priceNum = Number(offerPricePkr);
    const origNum = Number(offerOriginalPricePkr || 0);
    if (!cleanTitle) {
      showToast('Enter a title for the special offer', 'error');
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      showToast('Enter a valid offer price in PKR', 'error');
      return;
    }

    const newOffer: SpecialOfferItem = {
      id: generateSafeId('off'),
      title: cleanTitle,
      description: offerDescription.trim(),
      badge: offerBadge.trim() || 'Special Offer',
      pricePkr: Math.round(priceNum),
      originalPricePkr: Number.isFinite(origNum) && origNum > 0 ? Math.round(origNum) : 0,
      paymentSummary: offerPaymentSummary.trim(),
      active: true,
    };

    setSaving(true);
    try {
      const nextOffersConfig = {
        ...offersConfig,
        offers: [newOffer, ...offersConfig.offers].slice(0, 12),
      };
      await saveSpecialOffersConfig({
        nextConfig: nextOffersConfig,
        ownerUid,
        ownerName,
      });
      setOffersConfig(nextOffersConfig);
      setOfferTitle('');
      setOfferDescription('');
      setOfferPricePkr('');
      setOfferOriginalPricePkr('');
      setOfferPaymentSummary('');
      showToast('Special offer saved', 'success');
    } catch (err) {
      showToast(
        'Could not save special offer',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSingleOffer = async (offerId: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const nextOffersConfig = {
        ...offersConfig,
        offers: offersConfig.offers.map((o) =>
          o.id === offerId ? { ...o, active: !o.active } : o
        ),
      };
      await saveSpecialOffersConfig({
        nextConfig: nextOffersConfig,
        ownerUid,
        ownerName,
      });
      setOffersConfig(nextOffersConfig);
    } catch (err) {
      showToast(
        'Could not update offer status',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSingleOffer = async (offerId: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const nextOffersConfig = {
        ...offersConfig,
        offers: offersConfig.offers.filter((o) => o.id !== offerId),
      };
      await saveSpecialOffersConfig({
        nextConfig: nextOffersConfig,
        ownerUid,
        ownerName,
      });
      setOffersConfig(nextOffersConfig);
      showToast('Special offer removed', 'success');
    } catch (err) {
      showToast(
        'Could not remove special offer',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast(`${label} copied`, 'success');
    } catch {
      showToast(`Copy manually: ${url}`, 'info');
    }
  };

  const payoutAmountNumber = Number(payoutAmount);
  const payoutWillExceedBalance =
    Number.isFinite(payoutAmountNumber) &&
    payoutAmountNumber > 0 &&
    toPkr(payoutAmountNumber) > liveMetrics.netBalancePkr;

  return (
    <div className="space-y-6">
      {/* Banner */}
      <section className="rounded-3xl bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 text-white p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border border-amber-400/30">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
            <Wallet className="w-4 h-4" />
            GOOGLE GROWTH EARNINGS · OPTIONAL SPECIAL OFFERS · MOBILE WALLETS
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold">
            {fmt(liveMetrics.netBalancePkr)}{' '}
            <span className="text-sm font-semibold text-emerald-200">
              Available App Wallet Balance
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-emerald-100/85 max-w-2xl">
            Students study FREE by default while Google Search traffic &amp; platform growth pay you as your audience scales. Decide anytime below whether to offer optional Special Offers to students, and withdraw or transfer via UPaisa, JazzCash, Easypaisa, or Bank.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2.5 shrink-0">
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-200">
              Student Earned
            </p>
            <p className="font-mono-tabular text-sm sm:text-base font-extrabold text-white">
              {fmt(liveMetrics.totalGrossEarningsPkr)}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-200">
              + Added Money
            </p>
            <p className="font-mono-tabular text-sm sm:text-base font-extrabold text-amber-300">
              {fmt(liveMetrics.totalAddedMoneyPkr)}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-right">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-rose-200">
              - Paid / Sent
            </p>
            <p className="font-mono-tabular text-sm sm:text-base font-extrabold text-rose-200">
              {fmt(liveMetrics.totalWithdrawnPkr)}
            </p>
          </div>
        </div>
      </section>

      {/* Live Student Grab & Earnings KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Students Grabbed</span>
            <Users className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900">
            {liveMetrics.totalStudents}
          </p>
          <p className="text-xs font-semibold text-emerald-800">
            Earns {fmt(liveMetrics.signupEarningsPkr)} ({liveMetrics.studentsLast7d} joined last 7d)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Monthly Active Students</span>
            <Activity className="w-4 h-4 text-amber-600" />
          </div>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900">
            {liveMetrics.monthlyActiveStudents}
          </p>
          <p className="text-xs font-semibold text-amber-800">
            Bonus {fmt(liveMetrics.activeEarningsPkr)} (last 30 days)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Exam Submissions</span>
            <Award className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900">
            {liveMetrics.totalExamAttempts}
          </p>
          <p className="text-xs font-semibold text-emerald-800">
            Activity share {fmt(liveMetrics.examEarningsPkr)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Goal Progress</span>
            <TrendingUp className="w-4 h-4 text-teal-700" />
          </div>
          <p className="font-mono-tabular text-2xl font-bold text-slate-900">
            {liveMetrics.progressPct}%
          </p>
          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-700 transition-all"
              style={{ width: `${liveMetrics.progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Mobile Wallet Payout, Transfer & Add Money Hub */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Interactive Payout / Transfer / Add Money */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-emerald-700" />
                Wallet Operations (UPaisa · JazzCash · Easypaisa)
              </h3>
              <p className="text-xs text-slate-500">
                Add funds into the app wallet or send payouts &amp; transfers to Pakistani mobile wallets.
              </p>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setWalletMode('payout')}
                className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  walletMode === 'payout'
                    ? 'bg-emerald-800 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                Pay Out / Transfer
              </button>
              <button
                type="button"
                onClick={() => setWalletMode('add_money')}
                className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                  walletMode === 'add_money'
                    ? 'bg-amber-400 text-emerald-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                Add Money
              </button>
            </div>
          </div>

          {walletMode === 'payout' ? (
            <form onSubmit={(e) => void handleRecordPayoutOrTransfer(e)} className="space-y-4">
              {/* Self Payout vs Recipient Transfer */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                  <button
                    type="button"
                    onClick={() => setPayoutSubType('payout')}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-bold transition ${
                      payoutSubType === 'payout'
                        ? 'bg-white text-emerald-900 border border-slate-200 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Self Payout (Saved Account)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPayoutSubType('transfer');
                      setRecipientTitle('');
                      setRecipientNumber('');
                    }}
                    className={`min-h-[32px] rounded-lg px-3 text-xs font-bold transition ${
                      payoutSubType === 'transfer'
                        ? 'bg-white text-emerald-900 border border-slate-200 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Transfer to Recipient
                  </button>
                </div>

                <span className="text-xs font-mono-tabular font-semibold text-emerald-800">
                  Available: {fmt(liveMetrics.netBalancePkr)}
                </span>
              </div>

              {/* Channel Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {MOBILE_WALLET_CHANNELS.map((ch) => {
                  const isSelected = selectedChannel === ch.id;
                  const saved = getSavedWalletForChannel(config.walletAccounts, ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedChannel(ch.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? ch.activeCardClass
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold">{ch.label}</span>
                        {saved.number && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                        {saved.number ? saved.number : ch.shortDesc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Amount + Quick Percentage Chips */}
              <div className="space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    {payoutSubType === 'transfer' ? 'Transfer Amount' : 'Payout Amount'} ({config.currency})
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[0.25, 0.5, 1].map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        disabled={liveMetrics.netBalancePkr <= 0}
                        onClick={() =>
                          setPayoutAmount(
                            fromPkrToDisplayInput(Math.floor(liveMetrics.netBalancePkr * ratio))
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        {ratio === 1 ? 'Max' : `${ratio * 100}%`}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  placeholder={`Enter amount in ${config.currency}`}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 font-mono-tabular text-sm"
                />
                {payoutWillExceedBalance && (
                  <p className="text-[11px] font-semibold text-rose-700">
                    Exceeds available balance ({fmt(liveMetrics.netBalancePkr)}). Switch to &ldquo;Add Money&rdquo; to top up funds first.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">
                    {selectedChannel} Mobile / {selectedChannel === 'Bank Transfer' ? 'IBAN' : 'Account Number'}
                  </span>
                  <input
                    type="text"
                    maxLength={64}
                    value={recipientNumber}
                    onChange={(e) => setRecipientNumber(e.target.value)}
                    placeholder={
                      MOBILE_WALLET_CHANNELS.find((c) => c.id === selectedChannel)?.placeholder ||
                      '03XX-XXXXXXX'
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Account Holder Title</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={recipientTitle}
                    onChange={(e) => setRecipientTitle(e.target.value)}
                    placeholder="e.g. Muhammad Haseeb"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">TID / Reference ID (Optional)</span>
                  <input
                    type="text"
                    maxLength={60}
                    value={payoutRefId}
                    onChange={(e) => setPayoutRefId(e.target.value)}
                    placeholder="Auto-generated if left blank"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Receipt Note (Optional)</span>
                  <input
                    type="text"
                    maxLength={200}
                    value={payoutNoteInput}
                    onChange={(e) => setPayoutNoteInput(e.target.value)}
                    placeholder="Reason or payout memo..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={saving || payoutWillExceedBalance}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-xs sm:text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {saving
                  ? 'Recording...'
                  : `${payoutSubType === 'transfer' ? 'Send Transfer' : 'Record Payout'} via ${selectedChannel}`}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleAddMoney(e)} className="space-y-4">
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950">
                Add top-up funds into the app wallet from UPaisa, JazzCash, Easypaisa, or Bank Transfer to increase your available transfer &amp; payout balance.
              </div>

              {/* Deposit Source Selector */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {MOBILE_WALLET_CHANNELS.map((ch) => {
                  const isSelected = depositChannel === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setDepositChannel(ch.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? ch.activeCardClass
                          : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                      <span className="text-xs font-extrabold block">{ch.label}</span>
                      <span className="text-[10px] text-slate-500 truncate block">
                        Top-up source
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Amount + Presets */}
              <div className="space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">
                    Amount to Add ({config.currency})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[1000, 5000, 10000, 25000].map((presetPkr) => (
                      <button
                        key={presetPkr}
                        type="button"
                        onClick={() => setDepositAmount(fromPkrToDisplayInput(presetPkr))}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-950 hover:bg-amber-100"
                      >
                        +{fmt(presetPkr)}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  placeholder={`Enter deposit amount in ${config.currency}`}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 font-mono-tabular text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">
                    Sender {depositChannel} Number / IBAN (Optional)
                  </span>
                  <input
                    type="text"
                    maxLength={64}
                    value={senderNumber}
                    onChange={(e) => setSenderNumber(e.target.value)}
                    placeholder={
                      MOBILE_WALLET_CHANNELS.find((c) => c.id === depositChannel)?.placeholder ||
                      '03XX-XXXXXXX'
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Sender Name (Optional)</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={senderTitle}
                    onChange={(e) => setSenderTitle(e.target.value)}
                    placeholder="Sender or sponsor name"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Deposit TID / Reference</span>
                  <input
                    type="text"
                    maxLength={60}
                    value={depositRefId}
                    onChange={(e) => setDepositRefId(e.target.value)}
                    placeholder="e.g. TID-9841203"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Deposit Note</span>
                  <input
                    type="text"
                    maxLength={200}
                    value={depositNote}
                    onChange={(e) => setDepositNote(e.target.value)}
                    placeholder="App wallet top-up / reserve funds"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 text-xs sm:text-sm font-bold text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {saving ? 'Adding Funds...' : `Add Money via ${depositChannel}`}
              </button>
            </form>
          )}
        </div>

        {/* Right: Saved Pakistani Mobile Wallets */}
        <form
          onSubmit={(e) => void handleSaveWalletAccounts(e)}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-emerald-700" />
              Saved Owner Payout Accounts
            </h3>
            <p className="text-xs text-slate-500">
              Save your UPaisa, JazzCash, Easypaisa &amp; Bank IBAN for instant 1-tap payout filling.
            </p>
          </div>

          <div className="space-y-3 text-xs">
            {/* UPaisa */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-950">UPaisa Wallet</span>
                {config.walletAccounts.upaisaNumber && (
                  <span className="text-[10px] font-bold text-emerald-800">Saved</span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={config.walletAccounts.upaisaTitle}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, upaisaTitle: e.target.value },
                    }))
                  }
                  placeholder="Account Title"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={config.walletAccounts.upaisaNumber}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, upaisaNumber: e.target.value },
                    }))
                  }
                  placeholder="033X-XXXXXXX"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono-tabular"
                />
              </div>
            </div>

            {/* JazzCash */}
            <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-rose-950">JazzCash Wallet</span>
                {config.walletAccounts.jazzcashNumber && (
                  <span className="text-[10px] font-bold text-emerald-800">Saved</span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={config.walletAccounts.jazzcashTitle}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, jazzcashTitle: e.target.value },
                    }))
                  }
                  placeholder="Account Title"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={config.walletAccounts.jazzcashNumber}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, jazzcashNumber: e.target.value },
                    }))
                  }
                  placeholder="030X-XXXXXXX"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono-tabular"
                />
              </div>
            </div>

            {/* Easypaisa */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-950">Easypaisa Wallet</span>
                {config.walletAccounts.easypaisaNumber && (
                  <span className="text-[10px] font-bold text-emerald-800">Saved</span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={config.walletAccounts.easypaisaTitle}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, easypaisaTitle: e.target.value },
                    }))
                  }
                  placeholder="Account Title"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5"
                />
                <input
                  type="text"
                  maxLength={40}
                  value={config.walletAccounts.easypaisaNumber}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, easypaisaNumber: e.target.value },
                    }))
                  }
                  placeholder="034X-XXXXXXX"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono-tabular"
                />
              </div>
            </div>

            {/* Bank / IBAN */}
            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sky-950">Bank Account / Raast IBAN</span>
                {config.walletAccounts.bankIban && (
                  <span className="text-[10px] font-bold text-emerald-800">Saved</span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  maxLength={120}
                  value={config.walletAccounts.bankTitle}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, bankTitle: e.target.value },
                    }))
                  }
                  placeholder="Bank & Account Title"
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5"
                />
                <input
                  type="text"
                  maxLength={64}
                  value={config.walletAccounts.bankIban}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      walletAccounts: { ...p.walletAccounts, bankIban: e.target.value },
                    }))
                  }
                  placeholder="PK00XXXX..."
                  className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono-tabular"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving Accounts...' : 'Save Wallet Accounts'}
          </button>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            This Owner ledger tracks saved UPaisa, JazzCash, Easypaisa &amp; Bank accounts, top-ups, and transfer receipts in Firestore. Connect live merchant payment gateway credentials when automated bank settlement is needed.
          </p>
        </form>
      </div>

      {/* Unified Wallet Activity Ledger */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
              Wallet Ledger &amp; Receipts ({unifiedLedger.length})
            </h3>
            <p className="text-xs text-slate-500">
              Complete history of money added to the app and payouts/transfers via UPaisa, JazzCash, Easypaisa, and Bank.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
            {(
              [
                { id: 'all', label: 'All Activity' },
                { id: 'deposits', label: 'Added Money (+)' },
                { id: 'payouts', label: 'Payouts / Transfers (-)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLedgerFilter(tab.id)}
                className={`min-h-[32px] rounded-lg px-3 font-bold transition ${
                  ledgerFilter === tab.id
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {unifiedLedger.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
            No wallet transactions recorded yet. Use Pay Out / Transfer or Add Money above to record your first entry.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {unifiedLedger.map((item) => {
              const isDeposit = item.kind === 'deposit';
              const waUrl = buildWhatsAppShareUrl(buildReceiptText(item));
              return (
                <li
                  key={`${item.kind}-${item.id}`}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                          isDeposit
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : item.entryType === 'transfer'
                            ? 'bg-indigo-100 text-indigo-900 border-indigo-300'
                            : 'bg-slate-100 text-slate-800 border-slate-300'
                        }`}
                      >
                        {isDeposit
                          ? 'Add Money'
                          : item.entryType === 'transfer'
                          ? 'Transfer'
                          : 'Payout'}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold ${getChannelBadgeStyle(
                          item.channel
                        )}`}
                      >
                        {item.channel}
                      </span>
                      {item.accountNumber && (
                        <span className="font-mono-tabular text-[11px] font-semibold text-slate-700">
                          {item.accountNumber}
                        </span>
                      )}
                      {item.referenceId && (
                        <span className="font-mono-tabular text-[10px] text-slate-500">
                          Ref: {item.referenceId}
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-slate-900 truncate">
                      {item.accountTitle ? `${item.accountTitle} — ` : ''}
                      {item.note}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(item.recordedAtMs).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span
                      className={`font-mono-tabular text-sm font-extrabold ${
                        isDeposit ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {isDeposit ? '+' : '-'}
                      {fmt(item.amountPkr)}
                    </span>

                    <button
                      type="button"
                      onClick={() => void handleCopyReceipt(item)}
                      title="Copy receipt"
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="w-3 h-3" />
                      Receipt
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Share receipt on WhatsApp"
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      <MessageCircle className="w-3 h-3" />
                      WA
                    </a>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteLedgerItem(item)}
                      title="Delete transaction"
                      aria-label="Delete transaction"
                      className="min-h-[32px] inline-flex items-center justify-center rounded-lg border border-rose-200 px-2 text-rose-700 hover:bg-rose-50 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Google Search Indexing + Owner Special Offers Control */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Google Search Discovery & Google Publisher Growth */}
        <form
          onSubmit={(e) => void handleSaveGoogleSettings(e)}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
        >
          <div className="space-y-1">
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <Search className="w-4 h-4 text-emerald-700" />
              Google Search Publishing &amp; Growth Revenue
            </h3>
            <p className="text-xs text-slate-500">
              Your app includes full Google Search SEO, <code className="font-mono-tabular">robots.txt</code>, <code className="font-mono-tabular">sitemap.xml</code>, and Schema.org markup for <strong>&ldquo;Haseeb&apos;s Digital Library&rdquo;</strong> so users searching Google can find and open it directly once indexed.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-emerald-700" />
                Live Public URL &amp; Sitemap
              </span>
              <span className="rounded-md bg-emerald-800 px-2 py-0.5 text-[10px] font-bold text-white">
                SEO Active
              </span>
            </div>
            <p className="font-mono-tabular text-[11px] text-emerald-900 break-all">
              {liveAppUrl}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyUrl(liveAppUrl, 'Live App URL')}
                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
              >
                <Copy className="w-3 h-3" />
                Copy App URL
              </button>
              <button
                type="button"
                onClick={() => void handleCopyUrl(sitemapUrl, 'Sitemap URL')}
                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
              >
                <Copy className="w-3 h-3" />
                Copy Sitemap URL
              </button>
              <a
                href="https://search.google.com/search-console"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-900"
              >
                <ExternalLink className="w-3 h-3" />
                Google Search Console
              </a>
              <a
                href="https://www.google.com/adsense"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-100 px-2.5 text-[11px] font-bold text-amber-950 hover:bg-amber-200"
              >
                <ExternalLink className="w-3 h-3" />
                Google AdSense
              </a>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">
                Google Site Verification Token (Optional)
              </span>
              <input
                type="text"
                maxLength={128}
                value={offersConfig.googleSiteVerification}
                onChange={(e) =>
                  setOffersConfig((p) => ({
                    ...p,
                    googleSiteVerification: e.target.value,
                  }))
                }
                placeholder="Paste content token from Google Search Console"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700">
                Google AdSense Publisher ID (Optional)
              </span>
              <input
                type="text"
                maxLength={64}
                value={offersConfig.googleAdsenseClientId}
                onChange={(e) =>
                  setOffersConfig((p) => ({
                    ...p,
                    googleAdsenseClientId: e.target.value,
                  }))
                }
                placeholder="e.g. ca-pub-1234567890123456"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Google Indexing & AdSense IDs'}
          </button>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Publish your app and submit the Sitemap URL in Google Search Console so anyone searching <strong>&ldquo;Haseeb&apos;s Digital Library&rdquo;</strong> on Google finds this portal directly. Connect Google AdSense to earn automated Google payouts as student traffic grows.
          </p>
        </form>

        {/* Right: Owner Decision — Free vs Student Special Offers */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                <Tag className="w-4 h-4 text-amber-600" />
                Student Special Offers (Owner Decides Anytime)
              </h3>
              <p className="text-xs text-slate-500">
                Keep the library 100% free (Google growth monetization only), or turn ON Special Offers whenever you choose to offer optional paid bundles to students.
              </p>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => void handleToggleOffersEnabled()}
              className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-4 text-xs font-bold border transition ${
                offersConfig.offersEnabled
                  ? 'bg-emerald-800 text-white border-emerald-900 hover:bg-emerald-900'
                  : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
              }`}
            >
              {offersConfig.offersEnabled ? (
                <>
                  <ToggleRight className="w-5 h-5 text-amber-300" />
                  Special Offers ON
                </>
              ) : (
                <>
                  <ToggleLeft className="w-5 h-5 text-slate-500" />
                  100% Free Mode (Offers OFF)
                </>
              )}
            </button>
          </div>

          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              offersConfig.offersEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            {offersConfig.offersEnabled
              ? 'Active offers below are visible on the Student Portal while core textbooks, past papers, and Smart Merit Search remain free.'
              : 'All student features are currently 100% FREE with zero special-offer pricing shown. Turn the toggle ON above anytime you want to publish a special offer.'}
          </div>

          {/* Add New Special Offer Form */}
          <form onSubmit={(e) => void handleAddSpecialOffer(e)} className="space-y-3 text-xs border border-slate-200 rounded-xl p-4 bg-slate-50/60">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                Create Special Offer Bundle
              </span>
              <button
                type="button"
                onClick={handleFillSavedWalletsIntoOffer}
                className="text-[11px] font-bold text-emerald-800 hover:underline"
              >
                Use My Saved Wallets
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                maxLength={140}
                value={offerTitle}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="Offer title (e.g. MDCAT Grand Mock Series VIP)"
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3"
              />
              <input
                type="text"
                maxLength={40}
                value={offerBadge}
                onChange={(e) => setOfferBadge(e.target.value)}
                placeholder="Badge (e.g. 50% OFF · Limited)"
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3"
              />
              <input
                type="number"
                min={0}
                step="1"
                value={offerPricePkr}
                onChange={(e) => setOfferPricePkr(e.target.value)}
                placeholder="Offer Price (PKR)"
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 font-mono-tabular"
              />
              <input
                type="number"
                min={0}
                step="1"
                value={offerOriginalPricePkr}
                onChange={(e) => setOfferOriginalPricePkr(e.target.value)}
                placeholder="Original Price PKR (Optional)"
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 font-mono-tabular"
              />
            </div>

            <input
              type="text"
              maxLength={400}
              value={offerDescription}
              onChange={(e) => setOfferDescription(e.target.value)}
              placeholder="What students receive in this special offer..."
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3"
            />

            <input
              type="text"
              maxLength={300}
              value={offerPaymentSummary}
              onChange={(e) => setOfferPaymentSummary(e.target.value)}
              placeholder="Payment channels (e.g. JazzCash / Easypaisa / UPaisa number)"
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3"
            />

            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-emerald-950 hover:bg-amber-300 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Special Offer
            </button>
          </form>

          {/* Saved Offers List */}
          {offersConfig.offers.length > 0 && (
            <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {offersConfig.offers.map((offer) => (
                <li
                  key={offer.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{offer.title}</span>
                      <span className="rounded-md bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[10px] font-bold text-amber-950">
                        {offer.badge}
                      </span>
                      <span className="font-mono-tabular font-bold text-emerald-800">
                        PKR {offer.pricePkr.toLocaleString('en-PK')}
                      </span>
                      {offer.originalPricePkr > offer.pricePkr && (
                        <span className="font-mono-tabular line-through text-slate-400">
                          PKR {offer.originalPricePkr.toLocaleString('en-PK')}
                        </span>
                      )}
                    </div>
                    {offer.description && (
                      <p className="text-slate-600 truncate">{offer.description}</p>
                    )}
                    {offer.paymentSummary && (
                      <p className="text-[11px] text-slate-400 truncate">
                        Pay via: {offer.paymentSummary}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleToggleSingleOffer(offer.id)}
                      className={`min-h-[30px] rounded-lg px-2.5 text-[11px] font-bold border ${
                        offer.active
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-slate-100 text-slate-600'
                      }`}
                    >
                      {offer.active ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDeleteSingleOffer(offer.id)}
                      aria-label={`Delete ${offer.title}`}
                      className="min-h-[30px] inline-flex items-center justify-center rounded-lg border border-rose-200 px-2 text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Configurator & Growth Projections */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={(e) => void handleSaveRates(e)}
          className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                Per-Student Earning Rates &amp; Currency
              </h3>
              <p className="text-xs text-slate-500">
                Customize how much value each grabbed student, active learner, and exam attempt earns.
              </p>
            </div>
            <select
              aria-label="Preferred display currency"
              value={config.currency}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  currency: e.target.value === 'USD' ? 'USD' : 'PKR',
                }))
              }
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
            >
              <option value="PKR">PKR (Pakistani Rupee)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">
                Earning Per Student Grabbed (PKR)
              </span>
              <input
                type="number"
                min={0}
                step="1"
                value={config.ratePerRegisteredStudentPkr}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    ratePerRegisteredStudentPkr: Number(e.target.value) || 0,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700">
                Monthly Active Student Bonus (PKR)
              </span>
              <input
                type="number"
                min={0}
                step="1"
                value={config.ratePerMonthlyActiveStudentPkr}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    ratePerMonthlyActiveStudentPkr: Number(e.target.value) || 0,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700">
                Per Mock Exam Submission Bonus (PKR)
              </span>
              <input
                type="number"
                min={0}
                step="1"
                value={config.ratePerExamAttemptPkr}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    ratePerExamAttemptPkr: Number(e.target.value) || 0,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700">
                Sponsorship / Ad Partner Fixed Bonus (PKR)
              </span>
              <input
                type="number"
                min={0}
                step="50"
                value={config.monthlySponsorshipBonusPkr}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    monthlySponsorshipBonusPkr: Number(e.target.value) || 0,
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700">Student Growth Target</span>
              <input
                type="number"
                min={1}
                step="50"
                value={config.studentGoalTarget}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    studentGoalTarget: Math.max(1, Math.round(Number(e.target.value) || 100)),
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-700">USD Conversion Rate (1 USD = PKR)</span>
              <input
                type="number"
                min={1}
                step="1"
                value={config.usdToPkrRate}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    usdToPkrRate: Math.max(1, Number(e.target.value) || 278),
                  }))
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 font-mono-tabular"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-slate-700">Monetization / Payout Note</span>
            <input
              type="text"
              maxLength={500}
              value={config.payoutNote}
              onChange={(e) => setConfig((p) => ({ ...p, payoutNote: e.target.value }))}
              placeholder="e.g. UPaisa / JazzCash / Easypaisa / Bank IBAN notes"
              className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-5 text-xs sm:text-sm font-bold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Earning Model'}
          </button>
        </form>

        {/* Growth Milestone Estimator */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Banknote className="w-4 h-4 text-emerald-700" />
            Earning Milestones by Student Count
          </h3>
          <div className="space-y-2 text-xs">
            {[500, 1000, 5000, 10000, 25000].map((milestone) => {
              const estPkr =
                milestone *
                  (config.ratePerRegisteredStudentPkr +
                    Math.round(config.ratePerMonthlyActiveStudentPkr * 0.4)) +
                config.monthlySponsorshipBonusPkr;
              const reached = liveMetrics.totalStudents >= milestone;
              return (
                <div
                  key={milestone}
                  className={`rounded-xl border px-3 py-2 flex items-center justify-between ${
                    reached
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950 font-bold'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                    {reached && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />}
                    {milestone.toLocaleString()} Students
                  </span>
                  <span className="font-mono-tabular">{fmt(estPkr)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
