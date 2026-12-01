import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, logFirestoreListenerError, OperationType } from './firestoreErrors';
import { generateSafeId, ID_PATTERN, sanitizeText } from './validation';
import type { AiCitation, AiTutorMessage, LinkPreviewData } from '../types/library';

export interface AiConversationRecord {
  id: string;
  uid: string;
  title: string;
  messages: AiTutorMessage[];
  updatedAt: Timestamp | null;
  createdAt: Timestamp | null;
}

export interface AskTutorResponse {
  text: string;
  citations: AiCitation[];
  imageUrl?: string;
  imagePrompt?: string;
}

export async function askMdcatBlazeAi(input: {
  prompt: string;
  subject: string;
  mode: string;
  history: Pick<AiTutorMessage, 'role' | 'text'>[];
  imageBase64?: string;
  imageMimeType?: string;
  studentContext?: string;
}): Promise<AskTutorResponse> {
  const response = await fetch('/api/ai/tutor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: input.prompt,
      subject: input.subject,
      mode: input.mode,
      history: input.history.slice(-10),
      ...(input.imageBase64 ? { imageBase64: input.imageBase64 } : {}),
      ...(input.imageMimeType ? { imageMimeType: input.imageMimeType } : {}),
      ...(input.studentContext ? { studentContext: input.studentContext } : {}),
    }),
  });

  const data = (await response.json()) as {
    text?: string;
    citations?: AiCitation[];
    imageUrl?: string;
    imagePrompt?: string;
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || 'Unable to get a response from MDCAT Blaze AI.');
  }

  return {
    text: data.text || 'No response generated.',
    citations: Array.isArray(data.citations) ? data.citations : [],
    ...(data.imageUrl ? { imageUrl: data.imageUrl } : {}),
    ...(data.imagePrompt ? { imagePrompt: data.imagePrompt } : {}),
  };
}

export async function askMdcatBlazeAiStream(
  input: {
    prompt: string;
    subject: string;
    mode: string;
    history: Pick<AiTutorMessage, 'role' | 'text'>[];
    imageBase64?: string;
    imageMimeType?: string;
    studentContext?: string;
  },
  callbacks: {
    onDelta: (partialText: string) => void;
  }
): Promise<AskTutorResponse> {
  try {
    const response = await fetch('/api/ai/tutor-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: input.prompt,
        subject: input.subject,
        mode: input.mode,
        history: input.history.slice(-10),
        ...(input.imageBase64 ? { imageBase64: input.imageBase64 } : {}),
        ...(input.imageMimeType ? { imageMimeType: input.imageMimeType } : {}),
        ...(input.studentContext ? { studentContext: input.studentContext } : {}),
      }),
    });

    if (!response.ok || !response.body) {
      return askMdcatBlazeAi(input);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';
    let citations: AiCitation[] = [];
    let imageUrl = '';
    let imagePrompt = '';
    let errorMsg = '';

    const processEventBlock = (block: string) => {
      const lines = block.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payloadRaw = line.slice(5).trim();
        if (!payloadRaw) continue;
        try {
          const evt = JSON.parse(payloadRaw) as {
            delta?: string;
            fullText?: string;
            citations?: AiCitation[];
            imageUrl?: string;
            imagePrompt?: string;
            error?: string;
            done?: boolean;
          };
          if (evt.error) {
            errorMsg = evt.error;
          }
          if (typeof evt.delta === 'string' && evt.delta.length > 0) {
            accumulated += evt.delta;
            callbacks.onDelta(accumulated);
          }
          if (typeof evt.fullText === 'string' && evt.fullText.length > accumulated.length) {
            accumulated = evt.fullText;
            callbacks.onDelta(accumulated);
          }
          if (Array.isArray(evt.citations)) citations = evt.citations;
          if (typeof evt.imageUrl === 'string' && evt.imageUrl) imageUrl = evt.imageUrl;
          if (typeof evt.imagePrompt === 'string' && evt.imagePrompt) imagePrompt = evt.imagePrompt;
        } catch {
          // Ignore partial or malformed SSE line
        }
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        if (block.trim()) processEventBlock(block);
      }
    }
    if (buffer.trim()) {
      processEventBlock(buffer);
    }

    if (errorMsg && !accumulated && !imageUrl) {
      throw new Error(errorMsg);
    }

    if (!accumulated.trim() && !imageUrl) {
      return askMdcatBlazeAi(input);
    }

    return {
      text: accumulated.trim() || 'Generated study visual aid below.',
      citations,
      ...(imageUrl ? { imageUrl } : {}),
      ...(imagePrompt ? { imagePrompt } : {}),
    };
  } catch {
    return askMdcatBlazeAi(input);
  }
}

export interface GenerateStudyImageResponse {
  imageUrl: string;
  caption: string;
}

export async function generateMdcatStudyImage(input: {
  prompt: string;
  subject: string;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  visualStyle?: string;
}): Promise<GenerateStudyImageResponse> {
  const response = await fetch('/api/ai/tutor-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: input.prompt,
      subject: input.subject,
      aspectRatio: input.aspectRatio || '4:3',
      ...(input.visualStyle ? { visualStyle: input.visualStyle } : {}),
    }),
  });

  const data = (await response.json()) as {
    imageUrl?: string;
    caption?: string;
    error?: string;
  };

  if (!response.ok || !data.imageUrl) {
    throw new Error(data.error || 'Could not generate study visual aid.');
  }

  return {
    imageUrl: data.imageUrl,
    caption: data.caption || '',
  };
}

export async function fetchWebsiteLinkPreview(rawUrl: string): Promise<LinkPreviewData> {
  const response = await fetch('/api/link-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: rawUrl.trim() }),
  });

  const data = (await response.json()) as LinkPreviewData & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || 'Could not inspect this link.');
  }
  return {
    url: data.url,
    domain: data.domain,
    title: data.title,
    description: data.description || '',
    imageUrl: data.imageUrl || '',
    faviconUrl: data.faviconUrl || '',
  };
}

export async function screenContentSafetyAndAlert(input: {
  authorUid: string;
  authorName: string;
  contentType: 'post' | 'comment' | 'status' | 'short' | 'chat';
  contentId: string;
  text: string;
}): Promise<void> {
  const cleanText = input.text.trim();
  if (!cleanText || !ID_PATTERN.test(input.authorUid) || !ID_PATTERN.test(input.contentId)) {
    return;
  }

  try {
    const response = await fetch('/api/moderation/screen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentType: input.contentType,
        text: cleanText.slice(0, 2500),
      }),
    });
    if (!response.ok) return;
    const verdict = (await response.json()) as {
      flagged?: boolean;
      severity?: 'low' | 'medium' | 'high';
      reason?: string;
    };
    if (!verdict.flagged) return;

    const alertId = generateSafeId('alt');
    await setDoc(doc(db, 'safety_alerts', alertId), {
      id: alertId,
      authorUid: input.authorUid,
      authorName: sanitizeText(input.authorName || 'Student', 120),
      contentType: input.contentType,
      contentId: input.contentId,
      excerpt: sanitizeText(cleanText, 400),
      severity:
        verdict.severity === 'high' || verdict.severity === 'medium'
          ? verdict.severity
          : 'low',
      reason: sanitizeText(verdict.reason || 'Flagged for admin safety review.', 400),
      status: 'open',
      createdAt: serverTimestamp(),
    });
  } catch {
    // Never interrupt student publishing if automated safety screening is offline
  }
}

export function subscribeMyAiConversations(
  uid: string,
  onData: (conversations: AiConversationRecord[]) => void
): Unsubscribe {
  const path = 'ai_conversations';
  const q = query(collection(db, path), where('uid', '==', uid), limit(30));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const items: AiConversationRecord[] = snapshot.docs
        .map((d) => {
          const raw = d.data() as {
            id: string;
            uid: string;
            title: string;
            messagesJson: string;
            updatedAt: Timestamp | null;
            createdAt: Timestamp | null;
          };
          let messages: AiTutorMessage[] = [];
          try {
            const parsed = JSON.parse(raw.messagesJson);
            if (Array.isArray(parsed)) messages = parsed;
          } catch {
            messages = [];
          }
          return {
            id: d.id,
            uid: raw.uid,
            title: raw.title,
            messages,
            updatedAt: raw.updatedAt ?? null,
            createdAt: raw.createdAt ?? null,
          };
        })
        .sort((a, b) => (b.updatedAt?.toMillis() ?? now) - (a.updatedAt?.toMillis() ?? now))
        .slice(0, 25);
      onData(items);
    },
    (error) => {
      logFirestoreListenerError(error, OperationType.LIST, path);
      onData([]);
    }
  );
}

export async function saveAiConversation(input: {
  id?: string;
  uid: string;
  title: string;
  messages: AiTutorMessage[];
  existingCreatedAt?: Timestamp | null;
}): Promise<string> {
  if (!ID_PATTERN.test(input.uid)) {
    throw new Error('Sign in to save AI Tutor history.');
  }
  const convId = input.id && ID_PATTERN.test(input.id) ? input.id : generateSafeId('aic');
  const recentMessages = input.messages.slice(-40);
  let serialized = JSON.stringify(recentMessages);
  if (serialized.length > 235000) {
    // Strip large inline base64 images starting from oldest messages so JSON always stays valid & under 240KB
    const trimmed = recentMessages.map((m) => ({ ...m }));
    for (let i = 0; i < trimmed.length && serialized.length > 235000; i += 1) {
      if (trimmed[i].imageUrl && trimmed[i].imageUrl!.startsWith('data:')) {
        trimmed[i].imageUrl = undefined;
        if (!trimmed[i].text.includes('[Diagram archived]')) {
          trimmed[i].text = `${trimmed[i].text}\n\n[Diagram preview archived locally to save space]`;
        }
        serialized = JSON.stringify(trimmed);
      }
    }
    if (serialized.length > 235000) {
      const compact = trimmed.slice(-16).map((m) => ({
        ...m,
        imageUrl: m.imageUrl?.startsWith('data:') ? undefined : m.imageUrl,
        text: m.text.slice(0, 6000),
      }));
      serialized = JSON.stringify(compact).slice(0, 240000);
    }
  }
  const docRef = doc(db, 'ai_conversations', convId);

  await setDoc(docRef, {
    id: convId,
    uid: input.uid,
    title: sanitizeText(input.title || 'MDCAT Study Session', 160),
    messagesJson: serialized,
    updatedAt: serverTimestamp(),
    createdAt: input.existingCreatedAt ?? serverTimestamp(),
  });
  return convId;
}

export async function deleteAiConversation(convId: string): Promise<void> {
  if (!ID_PATTERN.test(convId)) return;
  try {
    await deleteDoc(doc(db, 'ai_conversations', convId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ai_conversations/${convId}`);
  }
}
