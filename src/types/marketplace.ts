import type { Timestamp } from 'firebase/firestore';

export type MarketplaceProductType =
  | 'biology_quiz'
  | 'chemistry_quiz'
  | 'physics_quiz'
  | 'english_quiz'
  | 'logical_reasoning_quiz'
  | 'mdcat_mock_exam'
  | 'subject_mcq_package'
  | 'chapter_mcq_test'
  | 'premium_pdf_notes'
  | 'educational_book'
  | 'exclusive_study_material'
  | 'individual_chapter'
  | 'complete_subject_package'
  | 'monthly_subscription'
  | 'yearly_subscription'
  | 'lifetime_membership'
  | 'other_educational_resource';

export const MARKETPLACE_PRODUCT_TYPES: Array<{
  id: MarketplaceProductType;
  label: string;
  group: 'Quizzes & Tests' | 'Notes & Books' | 'Packages & Chapters' | 'Subscriptions & Other';
}> = [
  { id: 'biology_quiz', label: 'Biology Quiz', group: 'Quizzes & Tests' },
  { id: 'chemistry_quiz', label: 'Chemistry Quiz', group: 'Quizzes & Tests' },
  { id: 'physics_quiz', label: 'Physics Quiz', group: 'Quizzes & Tests' },
  { id: 'english_quiz', label: 'English Quiz', group: 'Quizzes & Tests' },
  { id: 'logical_reasoning_quiz', label: 'Logical Reasoning Quiz', group: 'Quizzes & Tests' },
  { id: 'mdcat_mock_exam', label: 'MDCAT Mock Examination', group: 'Quizzes & Tests' },
  { id: 'subject_mcq_package', label: 'Subject-Wise MCQ Package', group: 'Quizzes & Tests' },
  { id: 'chapter_mcq_test', label: 'Chapter-Wise MCQ Test', group: 'Quizzes & Tests' },
  { id: 'premium_pdf_notes', label: 'Premium PDF Notes', group: 'Notes & Books' },
  { id: 'educational_book', label: 'Educational Book', group: 'Notes & Books' },
  { id: 'exclusive_study_material', label: 'Exclusive Study Material', group: 'Notes & Books' },
  { id: 'individual_chapter', label: 'Individual Chapter', group: 'Packages & Chapters' },
  { id: 'complete_subject_package', label: 'Complete Subject Package', group: 'Packages & Chapters' },
  { id: 'monthly_subscription', label: 'Monthly Subscription', group: 'Subscriptions & Other' },
  { id: 'yearly_subscription', label: 'Yearly Subscription', group: 'Subscriptions & Other' },
  { id: 'lifetime_membership', label: 'Lifetime Membership', group: 'Subscriptions & Other' },
  { id: 'other_educational_resource', label: 'Other Educational Resource', group: 'Subscriptions & Other' },
];

export type ProductVisibilityMode =
  | 'all_students'
  | 'selected_students'
  | 'specific_classes'
  | 'specific_groups'
  | 'premium_members'
  | 'free_members'
  | 'manually_assigned'
  | 'hidden';

export type AccessDurationType =
  | 'lifetime'
  | 'days_7'
  | 'days_30'
  | 'days_90'
  | 'days_365'
  | 'custom_days';

export interface MarketplaceProduct {
  id: string;
  title: string;
  description: string;
  coverImageUrl: string;
  coverStoragePath?: string;
  subject: string;
  category: string;
  productType: MarketplaceProductType;
  pricingMode: 'free' | 'paid';
  pricePkr: number;
  discountPercent: number;
  promotionalPricePkr?: number;
  promoLabel?: string;
  promoEndsAtMs?: number;
  freeTrialDays?: number;
  accessDurationType: AccessDurationType;
  accessDurationDays: number; // 0 = lifetime
  available: boolean;
  published: boolean;
  visibilityMode: ProductVisibilityMode;
  targetClasses: string[];
  targetGroupIds: string[];
  selectedStudentUids: string[];
  includedProductIds: string[]; // used when productType is a subscription/bundle
  linkedBookId?: string;
  linkedExamId?: string;
  contentFormat: 'pdf' | 'quiz' | 'notes' | 'link' | 'bundle';
  protectedFilePath?: string; // private Firebase Storage path e.g. premium/files/{id}/...
  protectedFileName?: string;
  protectedFileSizeBytes?: number;
  createdByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProtectedQuizQuestion {
  number: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface ProtectedProductPayload {
  id: string; // 'payload'
  productId: string;
  contentFormat: 'pdf' | 'quiz' | 'notes' | 'link' | 'bundle';
  protectedFilePath: string;
  protectedFileName: string;
  protectedFileSizeBytes: number;
  externalAccessUrl: string;
  notesContent: string;
  quizQuestionsJson: string;
  linkedBookId: string;
  linkedExamId: string;
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export interface StudentGroup {
  id: string;
  name: string;
  className: string;
  description: string;
  memberUids: string[];
  createdByUid: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ProductVisibilityRule {
  id: string; // `${productId}__${targetKey}`
  productId: string;
  targetType: 'group' | 'class';
  targetId: string;
  targetLabel: string;
  visibilityState: 'show' | 'hide';
  accessMode: 'inherit' | 'free' | 'paid' | 'complimentary';
  customPricePkr?: number;
  accessDurationDays?: number;
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export type StudentRuleVisibility = 'inherit' | 'show' | 'hide';
export type StudentRuleAccessMode = 'inherit' | 'free' | 'paid' | 'complimentary' | 'revoked';

export interface StudentProductRule {
  id: string; // `${studentUid}__${productId}`
  studentUid: string;
  studentName: string;
  studentEmail: string;
  productId: string;
  visibility: StudentRuleVisibility;
  accessMode: StudentRuleAccessMode;
  customPricePkr?: number; // applies when accessMode === 'paid'
  discountPercent?: number;
  accessDurationDays?: number; // 0 = lifetime when granted
  expiresAtMs?: number; // explicit override expiry (0 or undefined = lifetime/no expiry)
  note: string;
  updatedByUid: string;
  updatedAtMs: number;
  updatedAt: Timestamp | null;
}

export interface StudentAssignment {
  id: string;
  batchId: string;
  studentUid: string;
  studentName: string;
  productId: string;
  productTitle: string;
  actionType:
    | 'grant_free'
    | 'grant_complimentary'
    | 'set_paid'
    | 'set_custom_price'
    | 'apply_discount'
    | 'show'
    | 'hide'
    | 'extend_access'
    | 'revoke_access';
  customPricePkr?: number;
  discountPercent?: number;
  durationDays?: number;
  reason: string;
  assignedByUid: string;
  createdAtMs: number;
  createdAt: Timestamp | null;
}

export type PaymentChannelType = 'JazzCash' | 'Easypaisa' | 'Bank Transfer' | 'UPaisa' | 'Other';

export interface PaymentMethodConfig {
  id: string;
  channel: PaymentChannelType;
  label: string;
  accountTitle: string;
  accountNumber: string;
  bankName?: string;
  iban?: string;
  instructions: string;
  active: boolean;
  displayOrder: number;
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export type PurchaseRequestStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'resubmit_requested';

export interface PurchaseRequest {
  id: string; // e.g. req_...
  requestCode: string; // human readable unique reference e.g. HDL-2026-AB12CD
  studentUid: string;
  studentName: string;
  studentEmail: string;
  productId: string;
  productTitle: string;
  productType: MarketplaceProductType;
  expectedPricePkr: number;
  paidAmountPkr: number;
  paymentMethodId: string;
  paymentChannel: PaymentChannelType;
  paymentAccountSnapshot: string;
  transactionReferenceId: string;
  paymentDateStr: string;
  studentNote: string;
  receiptStoragePath: string;
  receiptFileName: string;
  receiptFileSizeBytes: number;
  receiptMimeType: string;
  status: PurchaseRequestStatus;
  rejectionReason?: string;
  ownerInternalNote?: string;
  resubmitCount: number;
  reviewedByUid?: string;
  reviewedAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface MarketplaceTransaction {
  id: string;
  requestId: string;
  requestCode: string;
  studentUid: string;
  studentName: string;
  studentEmail: string;
  productId: string;
  productTitle: string;
  productType: MarketplaceProductType;
  amountPkr: number;
  paymentMethodId: string;
  paymentChannel: PaymentChannelType;
  transactionReferenceId: string;
  status: 'verified' | 'refunded';
  verifiedByUid: string;
  verifiedAtMs: number;
  createdAt: Timestamp | null;
}

export type EntitlementSource =
  | 'purchase'
  | 'owner_free'
  | 'complimentary'
  | 'subscription'
  | 'manual_assignment';

export interface UserEntitlement {
  id: string; // `${studentUid}__${productId}`
  studentUid: string;
  studentName: string;
  studentEmail: string;
  productId: string;
  productTitle: string;
  productType: MarketplaceProductType;
  source: EntitlementSource;
  status: 'active' | 'revoked' | 'expired';
  requestId?: string;
  transactionId?: string;
  grantedAtMs: number;
  expiresAtMs: number; // 0 = lifetime
  revokedAtMs?: number;
  grantedByUid: string;
  note?: string;
  updatedAt: Timestamp | null;
}

export type SubscriptionPlanType = 'monthly' | 'yearly' | 'lifetime' | 'custom';

export interface UserSubscription {
  id: string; // `${studentUid}`
  studentUid: string;
  studentName: string;
  studentEmail: string;
  productId: string;
  planName: string;
  planType: SubscriptionPlanType;
  status: 'active' | 'suspended' | 'revoked' | 'expired';
  includedProductIds: string[];
  source: 'purchase' | 'owner_granted' | 'manual';
  requestId?: string;
  startedAtMs: number;
  expiresAtMs: number; // 0 = lifetime
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export type PortalNotificationType =
  | 'payment_submitted'
  | 'payment_approved'
  | 'payment_rejected'
  | 'receipt_resubmit_requested'
  | 'access_granted'
  | 'access_revoked'
  | 'new_product_available'
  | 'subscription_expiring'
  | 'subscription_expired';

export interface PortalNotification {
  id: string;
  recipientUid: string; // studentUid OR 'owner'
  senderUid: string;
  type: PortalNotificationType;
  title: string;
  message: string;
  productId?: string;
  requestId?: string;
  read: boolean;
  createdAtMs: number;
  readAt?: Timestamp | null;
  createdAt: Timestamp | null;
}

export interface MonetizationSettings {
  id: string; // 'global'
  premiumStoreEnabled: boolean;
  newPurchasesEnabled: boolean;
  manualPaymentsEnabled: boolean;
  jazzcashEnabled: boolean;
  easypaisaEnabled: boolean;
  bankTransferEnabled: boolean;
  upaisaEnabled: boolean;
  receiptUploadsEnabled: boolean;
  subscriptionsEnabled: boolean;
  promotionalOffersEnabled: boolean;
  freeTrialsEnabled: boolean;
  immediateProductPublication: boolean;
  supportWhatsAppNote: string;
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export type ResolvedButtonState =
  | 'FREE'
  | 'PAID'
  | 'PENDING'
  | 'APPROVED'
  | 'EXPIRED'
  | 'HIDDEN'
  | 'OWNER_GRANTED'
  | 'REJECTED'
  | 'UNAVAILABLE';

export interface ResolvedStudentProduct {
  product: MarketplaceProduct;
  visible: boolean;
  hasAccess: boolean;
  buttonState: ResolvedButtonState;
  buttonLabel: string;
  basePricePkr: number;
  applicablePricePkr: number;
  discountPercentApplied: number;
  ruleSource:
    | 'entitlement_preserved'
    | 'subscription_included'
    | 'student_rule'
    | 'group_or_class_rule'
    | 'product_default'
    | 'system_setting';
  expiresAtMs: number; // 0 = lifetime / none
  entitlement?: UserEntitlement;
  latestRequest?: PurchaseRequest;
  studentRule?: StudentProductRule;
}

export interface UploadProgressState {
  taskId: string;
  fileName: string;
  storagePath: string;
  bytesTransferred: number;
  totalBytes: number;
  percent: number;
  state: 'running' | 'paused' | 'success' | 'canceled' | 'error';
  errorMessage?: string;
}
