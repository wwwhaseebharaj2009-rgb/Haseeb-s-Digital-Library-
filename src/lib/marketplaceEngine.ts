import {
  MARKETPLACE_PRODUCT_TYPES,
  type MarketplaceProduct,
  type MarketplaceTransaction,
  type MonetizationSettings,
  type ProductVisibilityRule,
  type PurchaseRequest,
  type ResolvedButtonState,
  type ResolvedStudentProduct,
  type StudentGroup,
  type StudentProductRule,
  type UserEntitlement,
  type UserSubscription,
} from '../types/marketplace';

export const DEFAULT_MONETIZATION_SETTINGS: MonetizationSettings = {
  id: 'global',
  premiumStoreEnabled: true,
  newPurchasesEnabled: true,
  manualPaymentsEnabled: true,
  jazzcashEnabled: true,
  easypaisaEnabled: true,
  bankTransferEnabled: true,
  upaisaEnabled: true,
  receiptUploadsEnabled: true,
  subscriptionsEnabled: true,
  promotionalOffersEnabled: true,
  freeTrialsEnabled: true,
  immediateProductPublication: true,
  supportWhatsAppNote: '',
  updatedByUid: '',
  updatedAt: null,
};

export function isSubscriptionProductType(type: MarketplaceProduct['productType']): boolean {
  return (
    type === 'monthly_subscription' ||
    type === 'yearly_subscription' ||
    type === 'lifetime_membership'
  );
}

export function getProductTypeLabel(type: MarketplaceProduct['productType']): string {
  return MARKETPLACE_PRODUCT_TYPES.find((item) => item.id === type)?.label || type;
}

export function formatPkr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `Rs. ${safe.toLocaleString('en-PK')}`;
}

export function isTimestampUnexpired(expiresAtMs: number | undefined, nowMs: number): boolean {
  if (!expiresAtMs || expiresAtMs <= 0) return true; // 0 = lifetime
  return nowMs < expiresAtMs;
}

export function computeExpiresAtMs(durationDays: number | undefined, nowMs: number): number {
  const days = Number(durationDays || 0);
  if (!Number.isFinite(days) || days <= 0) return 0; // 0 = lifetime
  return nowMs + Math.round(days) * 24 * 60 * 60 * 1000;
}

export function computeEffectiveBasePrice(
  product: MarketplaceProduct,
  nowMs: number,
  settings: MonetizationSettings
): { basePricePkr: number; effectivePricePkr: number; discountAppliedPct: number } {
  if (product.pricingMode === 'free') {
    return { basePricePkr: 0, effectivePricePkr: 0, discountAppliedPct: 0 };
  }
  const basePricePkr = Math.max(0, Math.round(Number(product.pricePkr) || 0));
  if (basePricePkr === 0) {
    return { basePricePkr: 0, effectivePricePkr: 0, discountAppliedPct: 0 };
  }

  let effective = basePricePkr;

  const promoActive =
    settings.promotionalOffersEnabled &&
    typeof product.promotionalPricePkr === 'number' &&
    product.promotionalPricePkr >= 0 &&
    (!product.promoEndsAtMs || product.promoEndsAtMs <= 0 || nowMs < product.promoEndsAtMs);

  if (promoActive && typeof product.promotionalPricePkr === 'number') {
    effective = Math.min(effective, Math.round(product.promotionalPricePkr));
  }

  const pct = Math.min(100, Math.max(0, Number(product.discountPercent) || 0));
  if (pct > 0) {
    const discounted = Math.round(basePricePkr * (1 - pct / 100));
    effective = Math.min(effective, discounted);
  }

  const computedPct =
    basePricePkr > 0 ? Math.max(0, Math.round(((basePricePkr - effective) / basePricePkr) * 100)) : 0;

  return {
    basePricePkr,
    effectivePricePkr: Math.max(0, effective),
    discountAppliedPct: computedPct,
  };
}

export interface ResolveProductAccessInput {
  product: MarketplaceProduct;
  studentUid: string;
  studentRule?: StudentProductRule;
  groupRules?: ProductVisibilityRule[];
  studentGroups?: StudentGroup[];
  entitlement?: UserEntitlement;
  subscription?: UserSubscription;
  latestRequest?: PurchaseRequest;
  settings?: MonetizationSettings;
  hasAnyPaidEntitlement?: boolean;
  nowMs?: number;
}

/**
 * Deterministic Student-Wise Access & Pricing Resolution Engine
 * Strict Priority Order:
 *  0. Purchased / Active Entitlement Preservation (unless explicitly revoked or expired)
 *  1. Explicit Student Product Rule (show/hide, free/complimentary/revoked, custom PKR price)
 *  2. Student Group / Class Rule
 *  3. General Product Visibility & Pricing
 *  4. Default System Monetization Settings
 */
export function resolveStudentProductAccess(
  input: ResolveProductAccessInput
): ResolvedStudentProduct {
  const {
    product,
    studentUid,
    studentRule,
    groupRules = [],
    studentGroups = [],
    entitlement,
    subscription,
    latestRequest,
    settings = DEFAULT_MONETIZATION_SETTINGS,
    hasAnyPaidEntitlement = false,
    nowMs = Date.now(),
  } = input;

  const { basePricePkr, effectivePricePkr, discountAppliedPct } = computeEffectiveBasePrice(
    product,
    nowMs,
    settings
  );

  const studentMemberGroups = studentGroups.filter((g) => g.memberUids.includes(studentUid));
  const studentGroupIds = studentMemberGroups.map((g) => g.id);
  const studentClassNames = studentMemberGroups
    .map((g) => g.className.trim().toLowerCase())
    .filter(Boolean);

  const hasActiveSubscription =
    Boolean(subscription) &&
    subscription!.status === 'active' &&
    isTimestampUnexpired(subscription!.expiresAtMs, nowMs);

  const subscriptionIncludesProduct =
    hasActiveSubscription && subscription!.includedProductIds.includes(product.id);

  const isExplicitlyRevoked = studentRule?.accessMode === 'revoked';

  const entitlementActive =
    Boolean(entitlement) &&
    entitlement!.status === 'active' &&
    !isExplicitlyRevoked &&
    isTimestampUnexpired(entitlement!.expiresAtMs, nowMs);

  const entitlementExpired =
    Boolean(entitlement) &&
    !isExplicitlyRevoked &&
    (entitlement!.status === 'expired' ||
      (entitlement!.status === 'active' &&
        entitlement!.expiresAtMs > 0 &&
        nowMs >= entitlement!.expiresAtMs));

  // 0. Preserved Active Purchased/Granted Entitlement OR Active Subscription Inclusion
  if (entitlementActive) {
    const isPurchased = entitlement!.source === 'purchase';
    return {
      product,
      visible: true,
      hasAccess: true,
      buttonState: isPurchased ? 'APPROVED' : 'OWNER_GRANTED',
      buttonLabel: 'Open Product',
      basePricePkr,
      applicablePricePkr: 0,
      discountPercentApplied: discountAppliedPct,
      ruleSource: 'entitlement_preserved',
      expiresAtMs: entitlement!.expiresAtMs || 0,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  if (subscriptionIncludesProduct && !isExplicitlyRevoked) {
    return {
      product,
      visible: true,
      hasAccess: true,
      buttonState: 'APPROVED',
      buttonLabel: 'Open Product',
      basePricePkr,
      applicablePricePkr: 0,
      discountPercentApplied: 100,
      ruleSource: 'subscription_included',
      expiresAtMs: subscription!.expiresAtMs || 0,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  // Evaluate Visibility & Pricing Rules in Priority Order 1 -> 2 -> 3 -> 4
  let resolvedVisible = false;
  let ruleSource: ResolvedStudentProduct['ruleSource'] = 'product_default';
  let applicablePrice = effectivePricePkr;
  let appliedDiscount = discountAppliedPct;
  let forceFreeState: 'FREE' | 'OWNER_GRANTED' | null = null;
  let resolvedExpiresAt = computeExpiresAtMs(product.accessDurationDays, nowMs);

  // Check Priority 3 base visibility first so 'inherit' falls back cleanly
  const checkProductBaseVisibility = (): boolean => {
    if (!product.published && !entitlementExpired) return false;
    switch (product.visibilityMode) {
      case 'all_students':
        return true;
      case 'selected_students':
        return product.selectedStudentUids.includes(studentUid);
      case 'specific_classes':
        return product.targetClasses.some((cls) =>
          studentClassNames.includes(cls.trim().toLowerCase())
        );
      case 'specific_groups':
        return product.targetGroupIds.some((gid) => studentGroupIds.includes(gid));
      case 'premium_members':
        return hasActiveSubscription || hasAnyPaidEntitlement;
      case 'free_members':
        return !hasActiveSubscription && !hasAnyPaidEntitlement;
      case 'manually_assigned':
        return Boolean(entitlementExpired);
      case 'hidden':
        return false;
      default:
        return false;
    }
  };

  resolvedVisible = checkProductBaseVisibility();

  // Priority 2: Student Group / Class Rules
  const matchingGroupRules = groupRules.filter(
    (rule) =>
      rule.productId === product.id &&
      ((rule.targetType === 'group' && studentGroupIds.includes(rule.targetId)) ||
        (rule.targetType === 'class' &&
          studentClassNames.includes(rule.targetId.trim().toLowerCase())))
  );

  if (matchingGroupRules.length > 0) {
    const hasHideRule = matchingGroupRules.some((r) => r.visibilityState === 'hide');
    const showRules = matchingGroupRules.filter((r) => r.visibilityState === 'show');
    if (showRules.length > 0) {
      resolvedVisible = product.published || showRules.length > 0;
      ruleSource = 'group_or_class_rule';
      const primary = showRules[0];
      if (primary.accessMode === 'free') {
        applicablePrice = 0;
        appliedDiscount = 100;
        forceFreeState = 'FREE';
      } else if (primary.accessMode === 'complimentary') {
        applicablePrice = 0;
        appliedDiscount = 100;
        forceFreeState = 'OWNER_GRANTED';
      } else if (primary.accessMode === 'paid' && typeof primary.customPricePkr === 'number') {
        applicablePrice = Math.max(0, Math.round(primary.customPricePkr));
        appliedDiscount =
          basePricePkr > 0
            ? Math.max(0, Math.round(((basePricePkr - applicablePrice) / basePricePkr) * 100))
            : 0;
      }
      if (typeof primary.accessDurationDays === 'number') {
        resolvedExpiresAt = computeExpiresAtMs(primary.accessDurationDays, nowMs);
      }
    } else if (hasHideRule) {
      resolvedVisible = false;
      ruleSource = 'group_or_class_rule';
    }
  }

  // Priority 1: Explicit Student Rule (Overrides group/class and general product visibility)
  if (studentRule) {
    ruleSource = 'student_rule';
    const studentRuleUnexpired = isTimestampUnexpired(studentRule.expiresAtMs, nowMs);

    if (studentRule.visibility === 'hide') {
      resolvedVisible = false;
      forceFreeState = null;
    } else if (studentRule.visibility === 'show') {
      resolvedVisible = true;
    }

    if (studentRule.visibility !== 'hide') {
      if (studentRule.accessMode === 'revoked') {
        forceFreeState = null;
        if (studentRule.visibility !== 'show') {
          resolvedVisible = false;
        }
      } else if (
        (studentRule.accessMode === 'free' || studentRule.accessMode === 'complimentary') &&
        studentRuleUnexpired
      ) {
        applicablePrice = 0;
        appliedDiscount = 100;
        forceFreeState = studentRule.accessMode === 'complimentary' ? 'OWNER_GRANTED' : 'FREE';
        if (studentRule.expiresAtMs !== undefined) {
          resolvedExpiresAt = studentRule.expiresAtMs;
        } else if (typeof studentRule.accessDurationDays === 'number') {
          resolvedExpiresAt = computeExpiresAtMs(studentRule.accessDurationDays, nowMs);
        }
      } else if (studentRule.accessMode === 'paid') {
        forceFreeState = null;
        if (typeof studentRule.customPricePkr === 'number' && studentRule.customPricePkr >= 0) {
          applicablePrice = Math.round(studentRule.customPricePkr);
        } else if (
          typeof studentRule.discountPercent === 'number' &&
          studentRule.discountPercent > 0
        ) {
          const pct = Math.min(100, Math.max(0, studentRule.discountPercent));
          applicablePrice = Math.max(0, Math.round(basePricePkr * (1 - pct / 100)));
        }
        appliedDiscount =
          basePricePkr > 0
            ? Math.max(0, Math.round(((basePricePkr - applicablePrice) / basePricePkr) * 100))
            : 0;
      }
    }
  }

  // Expired entitlement remains visible to allow renewal even if hidden later unless explicitly hidden
  if (entitlementExpired && studentRule?.visibility !== 'hide') {
    resolvedVisible = true;
  }

  // Priority 4: System Monetization Settings
  if (!settings.premiumStoreEnabled && !entitlementExpired) {
    return {
      product,
      visible: false,
      hasAccess: false,
      buttonState: 'HIDDEN',
      buttonLabel: 'Hidden',
      basePricePkr,
      applicablePricePkr: applicablePrice,
      discountPercentApplied: appliedDiscount,
      ruleSource: 'system_setting',
      expiresAtMs: resolvedExpiresAt,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  if (!resolvedVisible) {
    return {
      product,
      visible: false,
      hasAccess: false,
      buttonState: 'HIDDEN',
      buttonLabel: 'Hidden',
      basePricePkr,
      applicablePricePkr: applicablePrice,
      discountPercentApplied: appliedDiscount,
      ruleSource,
      expiresAtMs: resolvedExpiresAt,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  // Access evaluation when visible
  if (forceFreeState === 'OWNER_GRANTED') {
    return {
      product,
      visible: true,
      hasAccess: true,
      buttonState: 'OWNER_GRANTED',
      buttonLabel: 'Open Product',
      basePricePkr,
      applicablePricePkr: 0,
      discountPercentApplied: 100,
      ruleSource,
      expiresAtMs: resolvedExpiresAt,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  if (forceFreeState === 'FREE' || applicablePrice === 0) {
    if (!product.available && !entitlementExpired) {
      return {
        product,
        visible: true,
        hasAccess: false,
        buttonState: 'UNAVAILABLE',
        buttonLabel: 'Currently Unavailable',
        basePricePkr,
        applicablePricePkr: 0,
        discountPercentApplied: 100,
        ruleSource,
        expiresAtMs: resolvedExpiresAt,
        entitlement,
        latestRequest,
        studentRule,
      };
    }
    return {
      product,
      visible: true,
      hasAccess: true,
      buttonState: 'FREE',
      buttonLabel: 'Open Product',
      basePricePkr,
      applicablePricePkr: 0,
      discountPercentApplied: 100,
      ruleSource,
      expiresAtMs: resolvedExpiresAt,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  // Paid product flow: check pending / rejected / expired / unavailable
  if (latestRequest?.status === 'pending') {
    return {
      product,
      visible: true,
      hasAccess: false,
      buttonState: 'PENDING',
      buttonLabel: 'Awaiting Verification',
      basePricePkr,
      applicablePricePkr: applicablePrice,
      discountPercentApplied: appliedDiscount,
      ruleSource,
      expiresAtMs: resolvedExpiresAt,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  if (entitlementExpired) {
    const canPurchase =
      product.available &&
      settings.newPurchasesEnabled &&
      (!isSubscriptionProductType(product.productType) || settings.subscriptionsEnabled);
    return {
      product,
      visible: true,
      hasAccess: false,
      buttonState: canPurchase ? 'EXPIRED' : 'UNAVAILABLE',
      buttonLabel: canPurchase ? 'Renew Access' : 'Renewal Paused',
      basePricePkr,
      applicablePricePkr: applicablePrice,
      discountPercentApplied: appliedDiscount,
      ruleSource,
      expiresAtMs: entitlement!.expiresAtMs,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  if (
    !product.available ||
    !settings.newPurchasesEnabled ||
    (isSubscriptionProductType(product.productType) && !settings.subscriptionsEnabled)
  ) {
    return {
      product,
      visible: true,
      hasAccess: false,
      buttonState: 'UNAVAILABLE',
      buttonLabel: 'Purchases Paused',
      basePricePkr,
      applicablePricePkr: applicablePrice,
      discountPercentApplied: appliedDiscount,
      ruleSource: 'system_setting',
      expiresAtMs: resolvedExpiresAt,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  if (latestRequest?.status === 'resubmit_requested' || latestRequest?.status === 'rejected') {
    return {
      product,
      visible: true,
      hasAccess: false,
      buttonState: 'REJECTED',
      buttonLabel:
        latestRequest.status === 'resubmit_requested'
          ? 'Resubmit Receipt'
          : 'Rejected • Purchase Again',
      basePricePkr,
      applicablePricePkr: applicablePrice,
      discountPercentApplied: appliedDiscount,
      ruleSource,
      expiresAtMs: resolvedExpiresAt,
      entitlement,
      latestRequest,
      studentRule,
    };
  }

  const buttonState: ResolvedButtonState = 'PAID';
  return {
    product,
    visible: true,
    hasAccess: false,
    buttonState,
    buttonLabel: 'Purchase Now',
    basePricePkr,
    applicablePricePkr: applicablePrice,
    discountPercentApplied: appliedDiscount,
    ruleSource,
    expiresAtMs: resolvedExpiresAt,
    entitlement,
    latestRequest,
    studentRule,
  };
}

export interface RevenueAnalyticsSummary {
  totalRevenuePkr: number;
  todayRevenuePkr: number;
  weekRevenuePkr: number;
  monthRevenuePkr: number;
  verifiedCount: number;
  pendingCount: number;
  rejectedCount: number;
  totalSubmittedCount: number;
  approvalRatePct: number;
  activeEntitlementsCount: number;
  activeSubscriptionsCount: number;
  freeAccessGrantsCount: number;
  customDiscountStudentsCount: number;
  topProducts: Array<{ productId: string; title: string; count: number; revenuePkr: number }>;
  subjectBreakdown: Array<{ subject: string; count: number; revenuePkr: number }>;
  channelBreakdown: Array<{ channel: string; count: number; revenuePkr: number }>;
}

export function computeRevenueAnalytics(
  transactions: MarketplaceTransaction[],
  requests: PurchaseRequest[],
  entitlements: UserEntitlement[],
  subscriptions: UserSubscription[],
  products: MarketplaceProduct[],
  studentRules: StudentProductRule[],
  nowMs = Date.now()
): RevenueAnalyticsSummary {
  const verifiedTxs = transactions.filter((tx) => tx.status === 'verified');
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const weekMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const monthMs = nowMs - 30 * 24 * 60 * 60 * 1000;

  let totalRevenuePkr = 0;
  let todayRevenuePkr = 0;
  let weekRevenuePkr = 0;
  let monthRevenuePkr = 0;

  const productMap = new Map(products.map((p) => [p.id, p]));
  const topProdAgg = new Map<string, { productId: string; title: string; count: number; revenuePkr: number }>();
  const subjectAgg = new Map<string, { subject: string; count: number; revenuePkr: number }>();
  const channelAgg = new Map<string, { channel: string; count: number; revenuePkr: number }>();

  for (const tx of verifiedTxs) {
    const amt = Math.max(0, Number(tx.amountPkr) || 0);
    totalRevenuePkr += amt;
    if (tx.verifiedAtMs >= todayMs) todayRevenuePkr += amt;
    if (tx.verifiedAtMs >= weekMs) weekRevenuePkr += amt;
    if (tx.verifiedAtMs >= monthMs) monthRevenuePkr += amt;

    const pEntry = topProdAgg.get(tx.productId) || {
      productId: tx.productId,
      title: tx.productTitle,
      count: 0,
      revenuePkr: 0,
    };
    pEntry.count += 1;
    pEntry.revenuePkr += amt;
    topProdAgg.set(tx.productId, pEntry);

    const subj = productMap.get(tx.productId)?.subject || 'General';
    const sEntry = subjectAgg.get(subj) || { subject: subj, count: 0, revenuePkr: 0 };
    sEntry.count += 1;
    sEntry.revenuePkr += amt;
    subjectAgg.set(subj, sEntry);

    const cEntry = channelAgg.get(tx.paymentChannel) || {
      channel: tx.paymentChannel,
      count: 0,
      revenuePkr: 0,
    };
    cEntry.count += 1;
    cEntry.revenuePkr += amt;
    channelAgg.set(tx.paymentChannel, cEntry);
  }

  const pendingCount = requests.filter(
    (r) => r.status === 'pending' || r.status === 'resubmit_requested'
  ).length;
  const rejectedCount = requests.filter((r) => r.status === 'rejected').length;
  const approvedReqCount = requests.filter((r) => r.status === 'approved').length;
  const reviewedCount = approvedReqCount + rejectedCount;
  const approvalRatePct =
    reviewedCount > 0 ? Math.round((approvedReqCount / reviewedCount) * 100) : 100;

  const activeEntitlementsCount = entitlements.filter(
    (e) => e.status === 'active' && isTimestampUnexpired(e.expiresAtMs, nowMs)
  ).length;
  const activeSubscriptionsCount = subscriptions.filter(
    (s) => s.status === 'active' && isTimestampUnexpired(s.expiresAtMs, nowMs)
  ).length;

  const freeAccessGrantsCount =
    entitlements.filter(
      (e) =>
        e.status === 'active' &&
        (e.source === 'owner_free' || e.source === 'complimentary' || e.source === 'manual_assignment')
    ).length +
    studentRules.filter(
      (r) => r.accessMode === 'free' || r.accessMode === 'complimentary'
    ).length;

  const customDiscountStudentsCount = studentRules.filter(
    (r) =>
      r.accessMode === 'paid' &&
      (typeof r.customPricePkr === 'number' || (typeof r.discountPercent === 'number' && r.discountPercent > 0))
  ).length;

  return {
    totalRevenuePkr,
    todayRevenuePkr,
    weekRevenuePkr,
    monthRevenuePkr,
    verifiedCount: verifiedTxs.length,
    pendingCount,
    rejectedCount,
    totalSubmittedCount: requests.length,
    approvalRatePct,
    activeEntitlementsCount,
    activeSubscriptionsCount,
    freeAccessGrantsCount,
    customDiscountStudentsCount,
    topProducts: Array.from(topProdAgg.values()).sort((a, b) => b.revenuePkr - a.revenuePkr).slice(0, 8),
    subjectBreakdown: Array.from(subjectAgg.values()).sort((a, b) => b.revenuePkr - a.revenuePkr),
    channelBreakdown: Array.from(channelAgg.values()).sort((a, b) => b.revenuePkr - a.revenuePkr),
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildRevenueCsv(transactions: MarketplaceTransaction[]): string {
  const headers = [
    'Transaction ID',
    'Request Code',
    'Verified Date',
    'Student Name',
    'Student Email',
    'Student UID',
    'Product Title',
    'Product Type',
    'Channel',
    'TXN Reference ID',
    'Amount (PKR)',
    'Status',
  ];
  const rows = transactions.map((tx) => [
    tx.id,
    tx.requestCode,
    new Date(tx.verifiedAtMs || Date.now()).toISOString(),
    tx.studentName,
    tx.studentEmail,
    tx.studentUid,
    tx.productTitle,
    tx.productType,
    tx.paymentChannel,
    tx.transactionReferenceId,
    tx.amountPkr,
    tx.status,
  ]);
  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}
