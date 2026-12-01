import { Timestamp } from 'firebase/firestore';

export type UserRole = 'student' | 'admin';

export type ResourceType =
  | 'Book'
  | 'Past Paper'
  | 'Notes'
  | 'Practice Set'
  | 'Study Guide';

export type UploadSource = 'file' | 'link' | 'notes';

export type ContributionStatus = 'pending' | 'approved' | 'rejected';

export type AnnouncementPriority = 'normal' | 'important' | 'urgent';

export type ActivityAction = 'view' | 'download' | 'register';

export type ShareChannel = 'whatsapp' | 'native' | 'copy';

export type ShareTargetType = 'library' | 'book';

export type ReadingStatus = 'reading' | 'completed';

export type AppView =
  | 'student'
  | 'library'
  | 'videos'
  | 'announcements'
  | 'study-hub'
  | 'contribute'
  | 'leaderboard'
  | 'practice'
  | 'learning'
  | 'exams'
  | 'community'
  | 'admin'
  | 'auth'
  | 'ai-tutor'
  | 'browser'
  | 'profile'
  | 'verify-cert'
  | 'spoken-english'
  | 'voice-lectures'
  | 'merit-search'
  | 'premium-store'
  | 'my-purchases'
  | 'my-access'
  | 'notifications';

export type LearningModuleTab =
  | 'flashcards'
  | 'mistakes'
  | 'simulator'
  | 'doubts'
  | 'weakness';

export type AdminPermissionKey =
  | 'manageStudents'
  | 'viewStudentProfiles'
  | 'manageProfileVisibility'
  | 'manageCallPermissions'
  | 'hostVoiceLectures'
  | 'publishGlobalStatuses'
  | 'moderateStatuses'
  | 'viewStatusAnalytics'
  | 'manageStatusComments'
  | 'manageStudentPosts'
  | 'moderateExternalLinks'
  | 'manageShortVideos'
  | 'manageMockTests'
  | 'manageFlashcards'
  | 'manageDoubts'
  | 'manageLibrary'
  | 'manageCertificates'
  | 'viewTestResults'
  | 'manageLeaderboards'
  | 'viewAnalytics'
  | 'manageAnnouncements'
  | 'moderateReports'
  | 'manageMeritLists';

export type AdminPermissionsMap = Record<AdminPermissionKey, boolean>;

export interface AdminRecord {
  uid: string;
  email: string;
  displayName: string;
  status: 'active' | 'suspended';
  roleLabel: string;
  permissions: AdminPermissionsMap;
  assignedByUid: string;
  assignedByEmail: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ExamLeaderboardOverride {
  id: string;
  examId: string; // specific examId or '__global__'
  studentUid: string;
  hiddenFromLeaderboard: boolean;
  customDisplayName?: string;
  note?: string;
  updatedByUid: string;
  updatedAt: Timestamp | null;
}

export interface ExamCertificate {
  id: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  studentUid: string;
  studentName: string;
  mode: MdcatExamMode;
  scoreOutOfTotal: number;
  totalQuestions: number;
  percentage: number;
  issuedAtMs: number;
  status: 'valid' | 'revoked';
  revokedReason?: string;
  createdAt: Timestamp | null;
}

export interface AdminAuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: 'owner' | 'admin';
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: Timestamp | null;
}

export interface OwnerAppReview {
  id: string;
  authorUid: string;
  authorName: string;
  authorRole: 'owner' | 'admin';
  category: 'Feature Request' | 'UI / UX' | 'Performance' | 'Moderation' | 'Bug Report';
  priority: 'normal' | 'high' | 'urgent';
  title: string;
  details: string;
  status: 'open' | 'planned' | 'completed';
  ownerNote?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type ShortVideoPlatform = 'youtube' | 'tiktok' | 'instagram' | 'facebook';

export interface StatusViewRecord {
  viewerUid: string;
  viewerName: string;
  viewedAtMs: number;
  viewedAt: Timestamp | null;
}

export interface MediaComment {
  id: string;
  parentId: string;
  parentType: 'status' | 'short';
  parentCommentId: string;
  replyToName: string;
  authorUid: string;
  authorName: string;
  authorAvatarType?: AvatarType;
  authorAvatarIcon?: string;
  authorAvatarColor?: string;
  authorAvatarUrl?: string;
  body: string;
  createdAt: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type EmojiReaction = '👍' | '❤️' | '😂' | '😮' | '😢' | '🙏' | '🔥' | '👏';
export type ReactionMap = Record<string, string>;

export type RingtoneId =
  | 'classic-bell'
  | 'soft-chime'
  | 'modern-pulse'
  | 'digital-ping'
  | 'gentle-drop'
  | 'crystal-notification'
  | 'elegant-pop'
  | 'messenger-tone'
  | 'royal-alert'
  | 'silent';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  role: UserRole;
  createdAt: Timestamp | null;
}

export interface BookResource {
  id: string;
  title: string;
  subject: string;
  category: string;
  resourceType: ResourceType;
  description: string;
  keywords?: string;
  uploadSource?: UploadSource;
  textContent?: string;
  coverImageUrl?: string;
  coverStoragePath?: string;
  pdfUrl: string;
  storagePath: string;
  fileSizeBytes?: number;
  featured: boolean;
  published: boolean;
  contributedByUid?: string;
  contributedByName?: string;
  contributedByBadge?: string;
  uploadedAt: Timestamp | null;
  updatedAt: Timestamp | null;
  uploadedBy: string;
}

export interface ContributionItem {
  id: string;
  title: string;
  subject: string;
  category: string;
  resourceType: ResourceType;
  description: string;
  keywords?: string;
  uploadSource: UploadSource;
  pdfUrl: string;
  storagePath: string;
  textContent?: string;
  fileSizeBytes?: number;
  submittedBy: string;
  submittedByName: string;
  status: ContributionStatus;
  adminNote?: string;
  publishedBookId?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ContributorBadge {
  uid: string;
  displayName: string;
  approvedCount: number;
  badge: string;
  updatedAt: Timestamp | null;
}

export interface CategoryItem {
  id: string;
  name: string;
  description?: string;
  createdAt: Timestamp | null;
}

export interface LinkPreviewData {
  url: string;
  domain: string;
  title: string;
  description: string;
  imageUrl?: string;
  faviconUrl?: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  description: string;
  priority: AnnouncementPriority;
  published: boolean;
  isPopup?: boolean;
  popupMode?: 'once' | 'until_expiry';
  popupMaxDisplays?: number;
  linkedTargetType?: 'none' | 'book' | 'exam';
  linkedTargetId?: string;
  linkedTargetTitle?: string;
  linkUrl?: string;
  linkPreview?: LinkPreviewData | null;
  mediaUrl?: string;
  mediaType?: 'none' | 'image' | 'video';
  expiresAt?: string;
  targetAudience?: 'all' | 'mdcat' | 'fsc' | 'mbbs';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  createdBy: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  userName: string;
  resourceId: string;
  resourceTitle: string;
  action: ActivityAction;
  timestamp: Timestamp | null;
}

export interface ShareEvent {
  id: string;
  userId: string;
  userName: string;
  channel: ShareChannel;
  targetType: ShareTargetType;
  targetId: string;
  targetTitle: string;
  createdAt: Timestamp | null;
}

export interface ShareStat {
  uid: string;
  displayName: string;
  shareCount: number;
  badge: string;
  lastShareId: string;
  updatedAt: Timestamp | null;
}

export interface ReferralItem {
  id: string;
  referrerUid: string;
  referredUid: string;
  referredName: string;
  createdAt: Timestamp | null;
}

export interface ReadingProgress {
  bookId: string;
  bookTitle: string;
  subject: string;
  currentPage: number;
  totalPages: number;
  percentComplete: number;
  status: ReadingStatus;
  studyMinutes: number;
  lastReadAt: Timestamp | null;
}

export interface StudySummary {
  uid: string;
  totalMinutes: number;
  todayMinutes: number;
  todayDate: string;
  completedSessions: number;
  dailyGoalMinutes: number;
  streakDays: number;
  lastStudyDate: string;
  updatedAt: Timestamp | null;
}

// ============================================================================
// STUDENT COMMUNITY, REAL-TIME CHAT, POLLS, QUIZZES & MODERATION TYPES
// ============================================================================

export type AvatarType = 'icon' | 'photo';
export type CommunityPostKind = 'post' | 'question' | 'poll' | 'quiz' | 'resource';
export type CommunityAttachmentType = 'none' | 'image' | 'voice' | 'video' | 'document';
export type ReactionType = 'like' | 'helpful' | 'celebrate' | 'insightful';
export type ReportTargetType = 'post' | 'comment' | 'message';
export type ReportReason =
  | 'Spam / Promotion'
  | 'Inappropriate Content'
  | 'Misleading Information'
  | 'Harassment';
export type ReportStatus = 'open' | 'resolved' | 'dismissed';
export type ChatThreadType = 'room' | 'dm';

export interface CommunityProfile {
  uid: string;
  displayName: string;
  username?: string;
  studyTrack: string;
  educationInfo?: string;
  bio: string;
  avatarType: AvatarType;
  avatarIcon: string;
  avatarColor: string;
  avatarUrl: string;
  coverImageUrl?: string;
  badge: string;
  allowDirectMessages: boolean;
  leaderboardOptOut?: boolean;
  isOfficialAdmin?: boolean;
  blockedUids?: string[];
  updatedAt: Timestamp | null;
}

export interface CommunityPost {
  id: string;
  authorUid: string;
  authorName: string;
  authorTrack?: string;
  authorAvatarType?: AvatarType;
  authorAvatarIcon?: string;
  authorAvatarColor?: string;
  authorAvatarUrl?: string;
  authorBadge?: string;
  postKind: CommunityPostKind;
  subject: string;
  title: string;
  body: string;
  attachmentType: CommunityAttachmentType;
  attachmentUrl: string;
  attachmentStoragePath: string;
  attachmentName: string;
  attachmentMimeType: string;
  attachmentSizeBytes: number;
  pollQuestion: string;
  pollOptionLabels: string[];
  pollVoteCounts: number[];
  pollTotalVotes: number;
  quizQuestion: string;
  quizOptions: string[];
  quizCorrectIndex: number;
  quizExplanation: string;
  quizAttemptCount: number;
  quizCorrectCount: number;
  likesCount: number;
  commentsCount: number;
  flaggedCount: number;
  pinned: boolean;
  isAnonymous?: boolean;
  externalVideoUrl?: string;
  externalPlatform?: ShortVideoPlatform | 'link';
  lastCommentId?: string;
  lastActionUid?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface CommunityComment {
  id: string;
  postId: string;
  parentCommentId: string;
  replyToName: string;
  authorUid: string;
  authorName: string;
  authorAvatarType?: AvatarType;
  authorAvatarIcon?: string;
  authorAvatarColor?: string;
  authorAvatarUrl?: string;
  body: string;
  isAcceptedAnswer: boolean;
  reactions?: ReactionMap;
  createdAt: Timestamp | null;
}

export interface CommunityReaction {
  id: string;
  postId: string;
  uid: string;
  reactionType: ReactionType;
  createdAt: Timestamp | null;
}

export interface CommunityPollVote {
  id: string;
  postId: string;
  uid: string;
  optionIndex: number;
  createdAt: Timestamp | null;
}

export interface CommunityQuizAttempt {
  id: string;
  postId: string;
  uid: string;
  selectedIndex: number;
  isCorrect: boolean;
  createdAt: Timestamp | null;
}

export interface CommunityReport {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  parentId: string;
  targetPreview: string;
  targetAuthorUid: string;
  reportedByUid: string;
  reportedByName: string;
  reason: ReportReason;
  details: string;
  status: ReportStatus;
  createdAt: Timestamp | null;
}

export interface ChatThread {
  id: string;
  threadType: ChatThreadType;
  title: string;
  subject: string;
  participantUids: string[];
  participantNames: string[];
  lastMessageId: string;
  lastMessageText: string;
  lastMessageSenderUid: string;
  lastMessageSenderName: string;
  lastMessageAt: Timestamp | null;
  createdAt: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  threadType: ChatThreadType;
  allowedUids: string[];
  senderUid: string;
  senderName: string;
  senderAvatarType?: AvatarType;
  senderAvatarIcon?: string;
  senderAvatarColor?: string;
  senderAvatarUrl?: string;
  body: string;
  attachmentType: CommunityAttachmentType;
  attachmentUrl: string;
  attachmentStoragePath: string;
  attachmentName: string;
  attachmentMimeType: string;
  attachmentSizeBytes: number;
  reactions?: ReactionMap;
  createdAt: Timestamp | null;
}

export interface ChatReadCursor {
  threadId: string;
  lastReadAt: Timestamp | null;
}

export type AppNotificationKind =
  | 'dm'
  | 'chat'
  | 'announcement'
  | 'post'
  | 'follower'
  | 'report_reply'
  | 'doubt_reply'
  | 'video'
  | 'short'
  | 'global_status'
  | 'certificate'
  | 'exam'
  | 'call'
  | 'voice_lecture'
  | 'spoken_english'
  | 'admin_approval'
  | 'admin_report'
  | 'admin_ticket'
  | 'admin_doubt'
  | 'admin_safety';

export interface AppNotification {
  id: string;
  kind: AppNotificationKind;
  title: string;
  body: string;
  senderName?: string;
  targetView: AppView;
  targetSectionId?: string;
  targetCommunityTab?: 'feed' | 'chat' | 'members';
  targetThreadId?: string;
  createdAt: number;
  read: boolean;
}

export interface NotificationPreferences {
  messagesEnabled: boolean;
  studyRoomsEnabled: boolean;
  announcementsEnabled: boolean;
  postsEnabled: boolean;
  soundEnabled: boolean;
  phoneAlertsEnabled: boolean;
  spokenEnglishDailyEnabled?: boolean;
  spokenEnglishReminderTime?: string;
  dmRingtone: RingtoneId;
  roomRingtone: RingtoneId;
  followerRingtone: RingtoneId;
  announcementRingtone: RingtoneId;
  reportReplyRingtone: RingtoneId;
  callRingtone?: RingtoneId;
}

export interface CommunityFollow {
  id: string;
  followerUid: string;
  targetUid: string;
  followerName: string;
  targetName: string;
  createdAt: Timestamp | null;
}

export type PresenceState = 'online' | 'offline';

export interface UserPresence {
  uid: string;
  state: PresenceState;
  currentArea?: string;
  lastActiveAt: Timestamp | null;
}

// ============================================================================
// GOOGLE WORKSPACE (DRIVE & SHEETS) TYPES
// ============================================================================

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  webContentLink?: string;
  iconLink?: string;
}

export interface SpreadsheetTabInfo {
  sheetId: number;
  title: string;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  tabs: SpreadsheetTabInfo[];
}

// ============================================================================
// AI TUTOR, STATUSES, SUPPORT TICKETS & ECOSYSTEM TYPES
// ============================================================================

export interface AiCitation {
  title: string;
  url: string;
}

export interface AiTutorMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: AiCitation[];
  imageUrl?: string;
  imagePrompt?: string;
  createdAt: number;
}

export interface StudentStatusItem {
  id: string;
  authorUid: string;
  authorName: string;
  authorAvatarType?: AvatarType;
  authorAvatarIcon?: string;
  authorAvatarColor?: string;
  authorAvatarUrl?: string;
  mediaType: 'text' | 'image' | 'video';
  mediaUrl: string;
  caption: string;
  bgColor: string;
  isGlobal?: boolean;
  externalVideoUrl?: string;
  externalPlatform?: ShortVideoPlatform;
  commentsCount?: number;
  viewerUids: string[];
  reactions?: ReactionMap;
  createdAt: Timestamp | null;
  expiresAtMs: number;
}

export type SupportTicketStatus =
  | 'New'
  | 'Under Review'
  | 'Awaiting Student Response'
  | 'Resolved'
  | 'Closed';

export interface SupportTicket {
  id: string;
  studentUid: string;
  studentName: string;
  subject: string;
  category: 'Technical Issue' | 'Content Request' | 'Account & Privacy' | 'Community Report' | 'Other';
  message: string;
  status: SupportTicketStatus;
  adminPublicReply?: string;
  internalAdminNote?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface VideoUpdateItem {
  id: string;
  title: string;
  description: string;
  category: string;
  sourceType: 'youtube' | 'upload';
  videoUrl: string;
  thumbnailUrl?: string;
  published: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
}

export type MdcatShortMediaType =
  | 'youtube'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'image'
  | 'voice'
  | 'video';

export interface MdcatShortItem {
  id: string;
  authorUid: string;
  authorName: string;
  title: string;
  subject: string;
  mediaType?: MdcatShortMediaType;
  platform?: ShortVideoPlatform;
  videoUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  likesCount: number;
  commentsCount?: number;
  reactions?: ReactionMap;
  createdAt: Timestamp | null;
}

export interface SupportInternalNote {
  id: string;
  ticketId: string;
  adminUid: string;
  note: string;
  createdAt: Timestamp | null;
}

export interface SafetyAlertItem {
  id: string;
  authorUid: string;
  authorName: string;
  contentType: 'post' | 'comment' | 'status' | 'short' | 'chat';
  contentId: string;
  excerpt: string;
  severity: 'low' | 'medium' | 'high';
  reason: string;
  status: 'open' | 'reviewed' | 'dismissed';
  createdAt: Timestamp | null;
}

// ============================================================================
// MDCAT MOCK EXAMS, AI QUIZ BUILDER, HTML PAPERS & 180-MARK PREDICTOR TYPES
// ============================================================================

export type MdcatExamMode = 'mcq' | 'html';

export interface MdcatMcqQuestion {
  number: number;
  question: string;
  options: string[];
  correctIndex: number;
  subject: string;
  explanation: string;
}

export interface MdcatExam {
  id: string;
  title: string;
  description: string;
  mode: MdcatExamMode;
  questionCount: number;
  timerMinutes: number;
  subjects: string;
  paperSourceUrl?: string;
  keySourceUrl?: string;
  aiInstructions?: string;
  negativeMarking: boolean;
  questions: MdcatMcqQuestion[];
  htmlContent: string;
  published: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ExamSubjectBreakdown {
  subject: string;
  total: number;
  correct: number;
  wrong: number;
  unanswered: number;
  accuracy: number;
}

export interface ExamAnswerRecord {
  number: number;
  selectedIndex: number | null;
  correctIndex: number;
  markedForReview: boolean;
  note?: string;
}

export interface MdcatExamAttempt {
  id: string;
  examId: string;
  examTitle: string;
  studentUid: string;
  studentName: string;
  mode: MdcatExamMode;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  scoreOutOfTotal: number;
  percentage: number;
  predictedMdcat180: number;
  durationSeconds: number;
  subjectBreakdown: ExamSubjectBreakdown[];
  answers: ExamAnswerRecord[];
  createdAt: Timestamp | null;
}

export interface StudentExamRankRow {
  studentUid: string;
  studentName: string;
  attemptsCount: number;
  fullLengthCount: number;
  bestPercentage: number;
  avgPercentage: number;
  predictedMdcat180: number;
  bestDurationSeconds: number;
  rank: number;
}

export interface MdcatPredictionSummary {
  predictedScore180: number;
  confidenceLabel: 'Early Baseline' | 'Developing' | 'High Confidence';
  rangeLow180: number;
  rangeHigh180: number;
  attemptsCount: number;
  fullLengthCount: number;
  avgPercentage: number;
  bestPercentage: number;
  trendDelta: number;
  subjectReadiness: ExamSubjectBreakdown[];
}

// ============================================================================
// ADVANCED LEARNING INTELLIGENCE MODULES (FLASHCARDS, MISTAKES, PRACTICE, DOUBTS, WEAKNESS)
// ============================================================================

export type MdcatCoreSubject =
  | 'Biology'
  | 'Chemistry'
  | 'Physics'
  | 'English'
  | 'Logical Reasoning';

export type FlashcardDifficulty = 'Easy' | 'Medium' | 'Difficult';
export type FlashcardStudyStatus = 'pending' | 'studied' | 'mastered';

export interface FlashcardItem {
  id: string;
  subject: MdcatCoreSubject | string;
  chapter: string;
  difficulty: FlashcardDifficulty;
  front: string;
  back: string;
  explanation: string;
  imageUrl?: string;
  diagramCaption?: string;
  published: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FlashcardProgress {
  cardId: string;
  status: FlashcardStudyStatus;
  bookmarked: boolean;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAtMs: number;
  lastReviewedAtMs: number;
  updatedAt: Timestamp | null;
}

export interface FlashcardCollection {
  id: string;
  name: string;
  description: string;
  cardIds: string[];
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type MistakeSourceType = 'practice' | 'exam';

export interface MistakeNotebookEntry {
  id: string;
  questionHash: string;
  sourceType: MistakeSourceType;
  sourceId: string;
  sourceTitle: string;
  subject: string;
  chapter: string;
  difficulty: FlashcardDifficulty;
  question: string;
  options: string[];
  selectedIndex: number;
  correctIndex: number;
  explanation: string;
  imageUrl?: string;
  wrongCount: number;
  retryCount: number;
  retryCorrectCount: number;
  bookmarked: boolean;
  revised: boolean;
  lastWrongAtMs: number;
  lastRetriedAtMs?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PracticeMcqItem {
  id: string;
  subject: MdcatCoreSubject | string;
  chapter: string;
  difficulty: FlashcardDifficulty;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  imageUrl?: string;
  published: boolean;
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PracticeChapterBreakdown {
  subject: string;
  chapter: string;
  total: number;
  correct: number;
  wrong: number;
  accuracy: number;
}

export interface PracticeSessionRecord {
  id: string;
  studentUid: string;
  studentName: string;
  subjectFilter: string;
  chapterFilter: string;
  difficultyFilter: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  accuracy: number;
  durationSeconds: number;
  chapterBreakdown: PracticeChapterBreakdown[];
  createdAt: Timestamp | null;
}

export type DoubtStatus = 'pending' | 'answered' | 'resolved';

export interface StudentDoubt {
  id: string;
  studentUid: string;
  studentName: string;
  subject: MdcatCoreSubject | string;
  chapter: string;
  title: string;
  description: string;
  imageUrl?: string;
  status: DoubtStatus;
  assignedToUid: string;
  assignedToName: string;
  replyCount: number;
  lastReplyByRole: 'student' | 'teacher' | 'none';
  lastReplyPreview: string;
  createdAtMs: number;
  updatedAtMs: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface DoubtReply {
  id: string;
  doubtId: string;
  authorUid: string;
  authorName: string;
  authorRole: 'student' | 'teacher';
  body: string;
  imageUrl?: string;
  createdAt: Timestamp | null;
}

export interface SubjectWeaknessStat {
  subject: string;
  attempted: number;
  correct: number;
  wrong: number;
  accuracy: number;
  tier: 'Weak' | 'Average' | 'Strong';
}

export interface ChapterWeaknessStat {
  key: string;
  subject: string;
  chapter: string;
  attempted: number;
  correct: number;
  wrong: number;
  accuracy: number;
  tier: 'Weak' | 'Average' | 'Strong';
  recurringMistakes: number;
}

export interface PerformanceTrendPoint {
  label: string;
  sourceType: 'exam' | 'practice';
  percentage: number;
  timestampMs: number;
}

export interface WeaknessSummaryReport {
  hasData: boolean;
  totalQuestionsAttempted: number;
  overallAccuracy: number;
  examAttemptsCount: number;
  practiceSessionsCount: number;
  totalMistakes: number;
  revisedMistakesCount: number;
  recurringMistakesCount: number;
  masteredFlashcardsCount: number;
  studiedFlashcardsCount: number;
  subjectStats: SubjectWeaknessStat[];
  chapterStats: ChapterWeaknessStat[];
  weakChapters: ChapterWeaknessStat[];
  averageChapters: ChapterWeaknessStat[];
  strongChapters: ChapterWeaknessStat[];
  recurringMistakes: MistakeNotebookEntry[];
  trendPoints: PerformanceTrendPoint[];
}

export interface AiWeaknessPlan {
  overallVerdict: string;
  focusChapters: Array<{
    subject: string;
    chapter: string;
    priority: string;
    reason: string;
    targetMcqs: number;
    targetFlashcards: number;
  }>;
  weeklySchedule: Array<{
    day: string;
    focus: string;
    task: string;
    targetMinutes: number;
  }>;
  dailyTargets: {
    mcqsPerDay: number;
    flashcardsPerDay: number;
    revisionMinutes: number;
  };
  strategyTips: string[];
}

// ============================================================================
// ECOSYSTEM PRIVACY, PAIR-CONTROLLED CALLS, VOICE LECTURES, SPOKEN ENGLISH & OWNER COMMANDS
// ============================================================================

export type StudentProfileVisibilityMode = 'hidden' | 'approved_only' | 'public';

export interface EcosystemSettings {
  id: string;
  studentProfileVisibility: StudentProfileVisibilityMode;
  approvedProfileViewPairs: string[];
  updatedByUid: string;
  updatedByName?: string;
  updatedAt: Timestamp | null;
}

export interface CallPermissionPair {
  id: string; // sorted `${uidA}__${uidB}`
  uidA: string;
  uidB: string;
  nameA: string;
  nameB: string;
  enabled: boolean;
  grantedByUid: string;
  grantedByName?: string;
  updatedAt: Timestamp | null;
}

export type LiveCallStatus = 'ringing' | 'accepted' | 'rejected' | 'ended' | 'missed';

export interface LiveCallSession {
  id: string;
  pairId: string;
  callerUid: string;
  callerName: string;
  callerIsOwner?: boolean;
  calleeUid: string;
  calleeName: string;
  status: LiveCallStatus;
  offerSdp: string;
  answerSdp: string;
  startedAtMs: number;
  endedAtMs?: number;
  endedByUid?: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface LiveCallCandidate {
  id: string;
  callId: string;
  senderUid: string;
  callerUid: string;
  calleeUid: string;
  candidateJson: string;
  createdAt: Timestamp | null;
}

export type LiveVoiceLectureStatus = 'live' | 'ended';

export interface LiveVoiceLecture {
  id: string;
  title: string;
  subject: string;
  description: string;
  hostUid: string;
  hostName: string;
  status: LiveVoiceLectureStatus;
  listenerCount: number;
  startedAtMs: number;
  endedAtMs?: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface VoiceLectureQuestion {
  id: string;
  lectureId: string;
  authorUid: string;
  authorName: string;
  body: string;
  createdAt: Timestamp | null;
}

export type OwnerCommandActionType =
  | 'create_announcement'
  | 'delete_announcement'
  | 'create_category'
  | 'delete_category'
  | 'create_book'
  | 'toggle_book_published'
  | 'delete_book'
  | 'create_flashcard'
  | 'set_profile_visibility'
  | 'allow_call_pair'
  | 'revoke_call_pair'
  | 'call_user'
  | 'start_voice_lecture'
  | 'end_voice_lecture'
  | 'approve_contribution'
  | 'reject_contribution'
  | 'resolve_report'
  | 'update_support_ticket'
  | 'moderate_short'
  | 'open_admin_tab';

export interface OwnerCommandAction {
  type: OwnerCommandActionType;
  params: Record<string, unknown>;
  summary: string;
}

export interface SpokenEnglishTurnResult {
  replyText: string;
  correctedUserSentence: string;
  grammarTip: string;
  vocabularyUpgrade: string;
  fluencyScore: number;
  encouragement: string;
  followUpQuestion: string;
}

// ============================================================================
// AI-POWERED UNIVERSAL MERIT LIST CONVERTER & SMART SEARCH ENGINE
// ============================================================================

export type MeritSourceType =
  | 'pdf'
  | 'url'
  | 'direct_pdf_url'
  | 'gdrive'
  | 'xlsx'
  | 'csv'
  | 'docx'
  | 'image'
  | 'text';

export type MeritListClassification =
  | 'overall'
  | 'provisional'
  | 'final'
  | 'college_wise'
  | 'open_merit'
  | 'reserved_seat'
  | 'waiting'
  | 'university_admission'
  | 'scholarship'
  | 'institution_specific';

export type MeritVerificationStatus =
  | 'official_verified'
  | 'official_domain_unconfirmed'
  | 'unofficial_source'
  | 'manual_upload';

export type MeritProcessingStatus =
  | 'extracting'
  | 'validating'
  | 'pending_approval'
  | 'approved_published'
  | 'unpublished'
  | 'archived'
  | 'failed';

export interface MeritCandidateRecord {
  id: string;
  listId: string;
  listPublished: boolean;
  name: string;
  nameLower: string;
  rollNumber?: string;
  applicationId?: string;
  trackingId?: string;
  cnicMasked?: string;
  cnicLast4?: string;
  cnicHash?: string;
  district?: string;
  districtLower?: string;
  matricMarks?: number;
  matricTotal?: number;
  fscMarks?: number;
  fscTotal?: number;
  mdcatMarks?: number;
  mdcatTotal?: number;
  aggregatePercent?: number;
  overallMeritPosition?: number;
  collegeSerialNumber?: number;
  allocatedCollege?: string;
  collegeLower?: string;
  category?: string;
  selectionStatus?: string;
  sourcePage?: number;
  confidenceScore: number;
  needsReview: boolean;
  reviewReason?: string;
  searchTokens: string[];
  extraFieldsJson?: string;
}

export interface MeritImportSummary {
  totalDetected: number;
  successfullyExtracted: number;
  duplicateCount: number;
  incompleteCount: number;
  reviewRequiredCount: number;
  totalPagesProcessed: number;
  averageConfidence: number;
  expectedCandidateCount?: number;
  warnings: string[];
}

export interface MeritVersionDiff {
  previousVersion: number;
  addedCount: number;
  removedCount: number;
  changedMeritPositionCount: number;
  changedAggregateCount: number;
  changedCollegeCount: number;
  addedSamples: string[];
  removedSamples: string[];
  changedSamples: string[];
}

export interface MeritListVersionRecord {
  id: string;
  listId: string;
  version: number;
  title: string;
  classification: MeritListClassification;
  academicSession: string;
  sourceType: MeritSourceType;
  sourceUrl: string;
  sourceFilename: string;
  importSummary: MeritImportSummary;
  diffFromPrevious?: MeritVersionDiff;
  candidatesJson: string;
  candidateCount: number;
  createdByUid: string;
  createdByName: string;
  createdAtMs: number;
  createdAt: Timestamp | null;
}

export interface MeritListRecord {
  id: string;
  title: string;
  institutionName: string;
  institutionDomain: string;
  officialDomainVerified: boolean;
  verificationStatus: MeritVerificationStatus;
  verificationNote: string;
  academicSession: string;
  classification: MeritListClassification;
  processingStatus: MeritProcessingStatus;
  sourceType: MeritSourceType;
  sourceUrl: string;
  sourceFilename: string;
  publishedDate?: string;
  importedAtMs: number;
  currentVersion: number;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAtMs?: number;
  published: boolean;
  archived: boolean;
  candidateCount: number;
  availableFields: string[];
  collegesList: string[];
  districtsList: string[];
  categoriesList: string[];
  statusesList: string[];
  importSummary: MeritImportSummary;
  latestDiff?: MeritVersionDiff;
  createdByUid: string;
  createdByName: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface MeritAuditEntry {
  id: string;
  listId: string;
  listTitle: string;
  action:
    | 'import'
    | 'edit_candidate'
    | 'approve'
    | 'publish'
    | 'unpublish'
    | 'restore_version'
    | 'archive'
    | 'delete'
    | 'update_source';
  actorUid: string;
  actorName: string;
  actorRole: 'owner' | 'admin';
  details: string;
  createdAt: Timestamp | null;
}

export interface AppStudioRevision {
  id: string;
  prompt: string;
  summary: string;
  appliedAtMs: number;
  appliedByName: string;
  snapshotJson: string;
}

export interface AppStudioConfig {
  id: string;
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  noticeBannerEnabled: boolean;
  noticeBannerText: string;
  noticeBannerActionType?: 'none' | 'portal' | 'url';
  noticeBannerActionLabel?: string;
  noticeBannerTargetTab?: string;
  noticeBannerTargetUrl?: string;
  smartMeritTagline: string;
  whatsappShareIntro: string;
  enabledShortcuts: string[];
  revisions: AppStudioRevision[];
  updatedByUid: string;
  updatedByName: string;
  updatedAt: Timestamp | null;
}

export type MobileWalletChannel =
  | 'UPaisa'
  | 'JazzCash'
  | 'Easypaisa'
  | 'Bank Transfer'
  | 'Other';

export interface OwnerWalletAccounts {
  upaisaTitle: string;
  upaisaNumber: string;
  jazzcashTitle: string;
  jazzcashNumber: string;
  easypaisaTitle: string;
  easypaisaNumber: string;
  bankTitle: string;
  bankIban: string;
}

export interface OwnerPayoutEntry {
  id: string;
  amountPkr: number;
  note: string;
  recordedAtMs: number;
  channel?: MobileWalletChannel;
  accountNumber?: string;
  accountTitle?: string;
  referenceId?: string;
  entryType?: 'payout' | 'transfer';
}

export interface OwnerWalletDepositEntry {
  id: string;
  amountPkr: number;
  channel: MobileWalletChannel;
  senderAccount?: string;
  senderTitle?: string;
  referenceId?: string;
  note: string;
  recordedAtMs: number;
}

export interface OwnerEarningConfig {
  id: string;
  currency: 'PKR' | 'USD';
  usdToPkrRate: number;
  ratePerRegisteredStudentPkr: number;
  ratePerMonthlyActiveStudentPkr: number;
  ratePerExamAttemptPkr: number;
  ratePerReferralPkr: number;
  monthlySponsorshipBonusPkr: number;
  studentGoalTarget: number;
  payoutNote: string;
  payoutHistory: OwnerPayoutEntry[];
  depositHistory: OwnerWalletDepositEntry[];
  walletAccounts: OwnerWalletAccounts;
  updatedByUid: string;
  updatedByName: string;
  updatedAt: Timestamp | null;
}

export interface SpecialOfferItem {
  id: string;
  title: string;
  description: string;
  badge: string;
  pricePkr: number;
  originalPricePkr: number;
  paymentSummary: string;
  active: boolean;
}

export interface SpecialOffersConfig {
  id: string;
  offersEnabled: boolean;
  bannerTitle: string;
  bannerSubtitle: string;
  googleSiteVerification: string;
  googleAdsenseClientId: string;
  offers: SpecialOfferItem[];
  updatedByUid: string;
  updatedByName: string;
  updatedAt: Timestamp | null;
}
