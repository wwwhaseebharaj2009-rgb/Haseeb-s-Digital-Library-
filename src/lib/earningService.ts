import { doc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from './firebase';
import { logFirestoreListenerError, OperationType } from './firestoreErrors';
import { generateSafeId, sanitizeText } from './validation';
import type {
  MobileWalletChannel,
  OwnerEarningConfig,
  OwnerPayoutEntry,
  OwnerWalletAccounts,
  OwnerWalletDepositEntry,
  SpecialOfferItem,
  SpecialOffersConfig,
} from '../types/library';

export const MOBILE_WALLET_CHANNELS: Array<{
  id: MobileWalletChannel;
  label: string;
  shortDesc: string;
  placeholder: string;
  badgeClass: string;
  activeCardClass: string;
}> = [
  {
    id: 'UPaisa',
    label: 'UPaisa',
    shortDesc: 'Ufone / U Microfinance Wallet',
    placeholder: '033X-XXXXXXX',
    badgeClass: 'bg-amber-100 text-amber-950 border-amber-300',
    activeCardClass: 'border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200',
  },
  {
    id: 'JazzCash',
    label: 'JazzCash',
    shortDesc: 'Jazz / Mobilink Microfinance',
    placeholder: '030X-XXXXXXX',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300',
    activeCardClass: 'border-rose-500 bg-rose-50 text-rose-950 ring-2 ring-rose-200',
  },
  {
    id: 'Easypaisa',
    label: 'Easypaisa',
    shortDesc: 'Telenor / Easypaisa Mobile Wallet',
    placeholder: '034X-XXXXXXX',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    activeCardClass: 'border-emerald-600 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-200',
  },
  {
    id: 'Bank Transfer',
    label: 'Bank / IBAN',
    shortDesc: 'Pakistani Bank Account / Raast IBAN',
    placeholder: 'PK00XXXX0000000000000000',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
    activeCardClass: 'border-sky-600 bg-sky-50 text-sky-950 ring-2 ring-sky-200',
  },
];

export const DEFAULT_WALLET_ACCOUNTS: OwnerWalletAccounts = {
  upaisaTitle: '',
  upaisaNumber: '',
  jazzcashTitle: '',
  jazzcashNumber: '',
  easypaisaTitle: '',
  easypaisaNumber: '',
  bankTitle: '',
  bankIban: '',
};

export const DEFAULT_OWNER_EARNING_CONFIG: Omit<
  OwnerEarningConfig,
  'updatedByUid' | 'updatedByName' | 'updatedAt'
> = {
  id: 'global',
  currency: 'PKR',
  usdToPkrRate: 278,
  ratePerRegisteredStudentPkr: 150,
  ratePerMonthlyActiveStudentPkr: 50,
  ratePerExamAttemptPkr: 10,
  ratePerReferralPkr: 75,
  monthlySponsorshipBonusPkr: 0,
  studentGoalTarget: 1000,
  payoutNote: 'Owner student-growth revenue & mobile wallet ledger (UPaisa, JazzCash, Easypaisa, Bank).',
  payoutHistory: [],
  depositHistory: [],
  walletAccounts: { ...DEFAULT_WALLET_ACCOUNTS },
};

const VALID_CHANNELS: MobileWalletChannel[] = [
  'UPaisa',
  'JazzCash',
  'Easypaisa',
  'Bank Transfer',
  'Other',
];

export function normalizeWalletChannel(raw: unknown): MobileWalletChannel {
  if (typeof raw === 'string' && VALID_CHANNELS.includes(raw as MobileWalletChannel)) {
    return raw as MobileWalletChannel;
  }
  return 'Other';
}

export function normalizePkWalletNumber(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return '';
  if (/^\+923\d{9}$/.test(cleaned)) {
    return `0${cleaned.slice(3)}`;
  }
  return cleaned.slice(0, 40);
}

export function isValidWalletAccountInput(
  channel: MobileWalletChannel,
  rawNumber: string
): boolean {
  const trimmed = rawNumber.trim();
  if (!trimmed) return false;
  if (channel === 'UPaisa' || channel === 'JazzCash' || channel === 'Easypaisa') {
    const digits = trimmed.replace(/[\s\-+]/g, '');
    return /^(?:03\d{9}|923\d{9})$/.test(digits);
  }
  return trimmed.length >= 6 && trimmed.length <= 64;
}

export function getSavedWalletForChannel(
  accounts: OwnerWalletAccounts,
  channel: MobileWalletChannel
): { title: string; number: string } {
  switch (channel) {
    case 'UPaisa':
      return { title: accounts.upaisaTitle, number: accounts.upaisaNumber };
    case 'JazzCash':
      return { title: accounts.jazzcashTitle, number: accounts.jazzcashNumber };
    case 'Easypaisa':
      return { title: accounts.easypaisaTitle, number: accounts.easypaisaNumber };
    case 'Bank Transfer':
      return { title: accounts.bankTitle, number: accounts.bankIban };
    default:
      return { title: '', number: '' };
  }
}

function normalizeWalletAccounts(raw: unknown): OwnerWalletAccounts {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<OwnerWalletAccounts>;
  return {
    upaisaTitle: sanitizeText(String(src.upaisaTitle || ''), 120),
    upaisaNumber: sanitizeText(String(src.upaisaNumber || ''), 40),
    jazzcashTitle: sanitizeText(String(src.jazzcashTitle || ''), 120),
    jazzcashNumber: sanitizeText(String(src.jazzcashNumber || ''), 40),
    easypaisaTitle: sanitizeText(String(src.easypaisaTitle || ''), 120),
    easypaisaNumber: sanitizeText(String(src.easypaisaNumber || ''), 40),
    bankTitle: sanitizeText(String(src.bankTitle || ''), 120),
    bankIban: sanitizeText(String(src.bankIban || ''), 64),
  };
}

function normalizePayoutHistory(raw: unknown): OwnerPayoutEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((item) => {
    const p = (item && typeof item === 'object' ? item : {}) as Partial<OwnerPayoutEntry>;
    const amt = Number(p.amountPkr);
    return {
      id: typeof p.id === 'string' && p.id.trim() ? p.id.slice(0, 80) : generateSafeId('pay'),
      amountPkr: Number.isFinite(amt) && amt >= 0 ? Math.min(100000000, Math.round(amt * 100) / 100) : 0,
      note: sanitizeText(String(p.note || 'Recorded Owner withdrawal / payout'), 200),
      recordedAtMs: Number.isFinite(Number(p.recordedAtMs)) ? Number(p.recordedAtMs) : Date.now(),
      channel: normalizeWalletChannel(p.channel),
      accountNumber: sanitizeText(String(p.accountNumber || ''), 64),
      accountTitle: sanitizeText(String(p.accountTitle || ''), 120),
      referenceId: sanitizeText(String(p.referenceId || ''), 60),
      entryType: p.entryType === 'transfer' ? 'transfer' : 'payout',
    };
  });
}

function normalizeDepositHistory(raw: unknown): OwnerWalletDepositEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((item) => {
    const d = (item && typeof item === 'object' ? item : {}) as Partial<OwnerWalletDepositEntry>;
    const amt = Number(d.amountPkr);
    return {
      id: typeof d.id === 'string' && d.id.trim() ? d.id.slice(0, 80) : generateSafeId('dep'),
      amountPkr: Number.isFinite(amt) && amt >= 0 ? Math.min(100000000, Math.round(amt * 100) / 100) : 0,
      channel: normalizeWalletChannel(d.channel),
      senderAccount: sanitizeText(String(d.senderAccount || ''), 64),
      senderTitle: sanitizeText(String(d.senderTitle || ''), 120),
      referenceId: sanitizeText(String(d.referenceId || ''), 60),
      note: sanitizeText(String(d.note || 'Wallet top-up added to app'), 200),
      recordedAtMs: Number.isFinite(Number(d.recordedAtMs)) ? Number(d.recordedAtMs) : Date.now(),
    };
  });
}

export function subscribeOwnerEarningConfig(
  onData: (
    config: Omit<OwnerEarningConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'> & {
      updatedAtMs?: number;
    }
  ) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'owner_earning_config', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_OWNER_EARNING_CONFIG);
        return;
      }
      const raw = snap.data() as Partial<OwnerEarningConfig>;
      onData({
        ...DEFAULT_OWNER_EARNING_CONFIG,
        ...raw,
        currency: raw.currency === 'USD' ? 'USD' : 'PKR',
        usdToPkrRate:
          typeof raw.usdToPkrRate === 'number' && raw.usdToPkrRate >= 1 ? raw.usdToPkrRate : 278,
        ratePerRegisteredStudentPkr: Math.max(0, Number(raw.ratePerRegisteredStudentPkr ?? 150)),
        ratePerMonthlyActiveStudentPkr: Math.max(
          0,
          Number(raw.ratePerMonthlyActiveStudentPkr ?? 50)
        ),
        ratePerExamAttemptPkr: Math.max(0, Number(raw.ratePerExamAttemptPkr ?? 10)),
        ratePerReferralPkr: Math.max(0, Number(raw.ratePerReferralPkr ?? 75)),
        monthlySponsorshipBonusPkr: Math.max(0, Number(raw.monthlySponsorshipBonusPkr ?? 0)),
        studentGoalTarget: Math.max(1, Math.round(Number(raw.studentGoalTarget ?? 1000))),
        payoutNote:
          typeof raw.payoutNote === 'string'
            ? raw.payoutNote
            : DEFAULT_OWNER_EARNING_CONFIG.payoutNote,
        payoutHistory: normalizePayoutHistory(raw.payoutHistory),
        depositHistory: normalizeDepositHistory(raw.depositHistory),
        walletAccounts: normalizeWalletAccounts(raw.walletAccounts),
      });
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, 'owner_earning_config/global');
      onData(DEFAULT_OWNER_EARNING_CONFIG);
    }
  );
}

export async function saveOwnerEarningConfig(input: {
  nextConfig: Omit<OwnerEarningConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  ownerUid: string;
  ownerName: string;
}): Promise<void> {
  const clampNum = (val: unknown, fallback: number, max = 1000000) => {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return fallback;
    return Math.min(max, Math.round(num * 100) / 100);
  };

  const cleanPayouts = normalizePayoutHistory(input.nextConfig.payoutHistory);
  const cleanDeposits = normalizeDepositHistory(input.nextConfig.depositHistory);
  const cleanAccounts = normalizeWalletAccounts(input.nextConfig.walletAccounts);

  await setDoc(doc(db, 'owner_earning_config', 'global'), {
    id: 'global',
    currency: input.nextConfig.currency === 'USD' ? 'USD' : 'PKR',
    usdToPkrRate: Math.max(1, clampNum(input.nextConfig.usdToPkrRate, 278, 10000)),
    ratePerRegisteredStudentPkr: clampNum(input.nextConfig.ratePerRegisteredStudentPkr, 150),
    ratePerMonthlyActiveStudentPkr: clampNum(input.nextConfig.ratePerMonthlyActiveStudentPkr, 50),
    ratePerExamAttemptPkr: clampNum(input.nextConfig.ratePerExamAttemptPkr, 10),
    ratePerReferralPkr: clampNum(input.nextConfig.ratePerReferralPkr, 75),
    monthlySponsorshipBonusPkr: clampNum(input.nextConfig.monthlySponsorshipBonusPkr, 0, 10000000),
    studentGoalTarget: Math.max(
      1,
      Math.min(10000000, Math.round(Number(input.nextConfig.studentGoalTarget || 1000)))
    ),
    payoutNote: sanitizeText(input.nextConfig.payoutNote || '', 500),
    payoutHistory: cleanPayouts,
    depositHistory: cleanDeposits,
    walletAccounts: cleanAccounts,
    updatedByUid: input.ownerUid,
    updatedByName: sanitizeText(input.ownerName || 'Muhammad Haseeb', 120) || 'Muhammad Haseeb',
    updatedAt: serverTimestamp(),
  });
}

export function formatOwnerCurrency(
  amountPkr: number,
  currency: 'PKR' | 'USD',
  usdToPkrRate: number
): string {
  const safePkr = Number.isFinite(amountPkr) ? amountPkr : 0;
  if (currency === 'USD') {
    const usd = safePkr / Math.max(1, usdToPkrRate || 278);
    return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `PKR ${Math.round(safePkr).toLocaleString('en-PK')}`;
}

export const DEFAULT_SPECIAL_OFFERS_CONFIG: Omit<
  SpecialOffersConfig,
  'updatedByUid' | 'updatedByName' | 'updatedAt'
> = {
  id: 'global',
  offersEnabled: false,
  bannerTitle: 'Owner Special Offers & Optional Study Bundles',
  bannerSubtitle:
    'Core textbooks, past papers, and Smart Merit Search stay FREE. Optional special bundles below are managed directly by the Owner.',
  googleSiteVerification: '',
  googleAdsenseClientId: '',
  offers: [],
};

function normalizeSpecialOffersList(raw: unknown): SpecialOfferItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 12)
    .map((item) => {
      const o = (item && typeof item === 'object' ? item : {}) as Partial<SpecialOfferItem>;
      const title = sanitizeText(String(o.title || ''), 140);
      if (!title) return null;
      const priceNum = Number(o.pricePkr);
      const origNum = Number(o.originalPricePkr);
      return {
        id: typeof o.id === 'string' && o.id.trim() ? o.id.slice(0, 80) : generateSafeId('off'),
        title,
        description: sanitizeText(String(o.description || ''), 400),
        badge: sanitizeText(String(o.badge || 'Special Offer'), 40) || 'Special Offer',
        pricePkr: Number.isFinite(priceNum) && priceNum >= 0 ? Math.min(1000000, Math.round(priceNum)) : 0,
        originalPricePkr:
          Number.isFinite(origNum) && origNum >= 0 ? Math.min(1000000, Math.round(origNum)) : 0,
        paymentSummary: sanitizeText(String(o.paymentSummary || ''), 300),
        active: Boolean(o.active ?? true),
      };
    })
    .filter((item): item is SpecialOfferItem => item !== null);
}

export function subscribeSpecialOffersConfig(
  onData: (
    config: Omit<SpecialOffersConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>
  ) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'special_offers_config', 'global'),
    (snap) => {
      if (!snap.exists()) {
        onData(DEFAULT_SPECIAL_OFFERS_CONFIG);
        return;
      }
      const raw = snap.data() as Partial<SpecialOffersConfig>;
      onData({
        id: 'global',
        offersEnabled: Boolean(raw.offersEnabled),
        bannerTitle:
          typeof raw.bannerTitle === 'string' && raw.bannerTitle.trim()
            ? raw.bannerTitle
            : DEFAULT_SPECIAL_OFFERS_CONFIG.bannerTitle,
        bannerSubtitle:
          typeof raw.bannerSubtitle === 'string' && raw.bannerSubtitle.trim()
            ? raw.bannerSubtitle
            : DEFAULT_SPECIAL_OFFERS_CONFIG.bannerSubtitle,
        googleSiteVerification: sanitizeText(String(raw.googleSiteVerification || ''), 128),
        googleAdsenseClientId: sanitizeText(String(raw.googleAdsenseClientId || ''), 64),
        offers: normalizeSpecialOffersList(raw.offers),
      });
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.GET, 'special_offers_config/global');
      onData(DEFAULT_SPECIAL_OFFERS_CONFIG);
    }
  );
}

export async function saveSpecialOffersConfig(input: {
  nextConfig: Omit<SpecialOffersConfig, 'updatedByUid' | 'updatedByName' | 'updatedAt'>;
  ownerUid: string;
  ownerName: string;
}): Promise<void> {
  const cleanOffers = normalizeSpecialOffersList(input.nextConfig.offers);
  await setDoc(doc(db, 'special_offers_config', 'global'), {
    id: 'global',
    offersEnabled: Boolean(input.nextConfig.offersEnabled),
    bannerTitle: sanitizeText(
      input.nextConfig.bannerTitle || DEFAULT_SPECIAL_OFFERS_CONFIG.bannerTitle,
      160
    ),
    bannerSubtitle: sanitizeText(
      input.nextConfig.bannerSubtitle || DEFAULT_SPECIAL_OFFERS_CONFIG.bannerSubtitle,
      400
    ),
    googleSiteVerification: sanitizeText(input.nextConfig.googleSiteVerification || '', 128),
    googleAdsenseClientId: sanitizeText(input.nextConfig.googleAdsenseClientId || '', 64),
    offers: cleanOffers,
    updatedByUid: input.ownerUid,
    updatedByName: sanitizeText(input.ownerName || 'Muhammad Haseeb', 120) || 'Muhammad Haseeb',
    updatedAt: serverTimestamp(),
  });
}
