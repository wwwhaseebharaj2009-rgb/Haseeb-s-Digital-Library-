import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { WebSocket, WebSocketServer } from 'ws';
import { type FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  runMeritConversionPipeline,
  verifyMeritAdminCaller,
  type PageChunkInput,
} from './serverMeritEngine.ts';

const FIREBASE_PROJECT_ID = 'prefab-cortex-891ww';
const SUPER_OWNER_EMAIL = 'www.haseebharaj2009@gmail.com';

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Could not verify Firebase authentication certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + Math.max(60_000, ttlMs),
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const jsonStr = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(jsonStr) as T;
}

async function verifyOwnerFirebaseToken(req: Request): Promise<{ uid: string; email: string }> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    throw Object.assign(new Error('Owner authorization token is required.'), { statusCode: 401 });
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw Object.assign(new Error('Malformed authentication token.'), { statusCode: 401 });
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw Object.assign(new Error('Unsupported authentication token signature.'), { statusCode: 401 });
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw Object.assign(new Error('Authentication key mismatch. Please sign in again.'), { statusCode: 401 });
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureBuf = Buffer.from(signatureB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (!verifier.verify(cert, signatureBuf)) {
    throw Object.assign(new Error('Invalid authentication signature.'), { statusCode: 401 });
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    throw Object.assign(new Error('Authentication session expired. Please refresh and sign in again.'), {
      statusCode: 401,
    });
  }

  if (
    (payload.email || '').toLowerCase() !== SUPER_OWNER_EMAIL ||
    payload.email_verified !== true
  ) {
    throw Object.assign(new Error('Only the verified Super Owner can execute Owner AI commands.'), {
      statusCode: 403,
    });
  }

  return { uid: payload.sub, email: payload.email || SUPER_OWNER_EMAIL };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = 'gemini-4-hydrogen';

const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const SEARCH_COOLDOWN_MS = 30 * 60 * 1000;
let searchGroundingCooldownUntil = 0;

function shouldUseSearchGrounding(prompt: string): boolean {
  if (Date.now() < searchGroundingCooldownUntil) return false;
  return /\b(latest|recent|current|2025|2026|2027|date|schedule|notification|syllabus\s+update|pmdc|uhs|nums|kmu|etea|szabmu|admissions?|merit|website|link|news|search)\b/i.test(
    prompt
  );
}

function shouldAutoGenerateVisual(prompt: string): boolean {
  return /\b(draw|sketch|illustrate|diagram|flowchart|visualize|picture\s+of|image\s+of|create\s+(?:an?\s+)?(?:image|diagram|picture|chart|illustration)|generate\s+(?:an?\s+)?(?:image|diagram|picture|chart|illustration)|make\s+(?:an?\s+)?(?:image|diagram|picture)|tasveer|chitra|banao)\b/i.test(
    prompt
  );
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseGeminiErrorDetails(error: unknown): {
  status: number;
  message: string;
  isAuthOrKeyError: boolean;
  isQuotaError: boolean;
  isModelOrToolError: boolean;
} {
  const rawMessage = error instanceof Error ? error.message : String(error || 'Unknown Gemini error');
  const statusCandidate = Number(
    (error as { status?: number; code?: number; statusCode?: number })?.status ||
      (error as { status?: number; code?: number; statusCode?: number })?.statusCode ||
      500
  );
  const lower = rawMessage.toLowerCase();

  const isAuthOrKeyError =
    statusCandidate === 401 ||
    statusCandidate === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated');

  const isQuotaError =
    statusCandidate === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota');

  const isModelOrToolError =
    statusCandidate === 404 ||
    statusCandidate === 400 ||
    lower.includes('not_found') ||
    lower.includes('not supported') ||
    lower.includes('grounding') ||
    lower.includes('google_search');

  return {
    status: Number.isFinite(statusCandidate) && statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500,
    message: rawMessage,
    isAuthOrKeyError,
    isQuotaError,
    isModelOrToolError,
  };
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const normalized = ip.toLowerCase();
  return (
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('::ffff:10.') ||
    normalized.startsWith('::ffff:192.168.') ||
    normalized.startsWith('::ffff:169.254.')
  );
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS links are supported.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === 'metadata.google.internal' ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Private or internal hostnames are not permitted.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private IP addresses are not permitted.');
    }
    return parsed;
  }
  const resolved = await dns.lookup(hostname, { all: true });
  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
    throw new Error('Resolved destination IP is private or unreachable.');
  }
  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
      'i'
    );
    const match1 = html.match(regex1);
    if (match1?.[1]) return decodeHtmlEntities(match1[1]);

    const regex2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    );
    const match2 = html.match(regex2);
    if (match2?.[1]) return decodeHtmlEntities(match2[1]);
  }
  return '';
}

function extractTagTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match?.[1] ? decodeHtmlEntities(match[1]) : '';
}

function extractFavicon(html: string, baseUrl: URL): string {
  const iconRegex =
    /<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>|<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/i;
  const match = html.match(iconRegex);
  const rawHref = match?.[1] || match?.[2];
  if (rawHref) {
    try {
      return new URL(rawHref, baseUrl.origin).toString();
    } catch {
      // ignore invalid icon href
    }
  }
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(baseUrl.hostname)}&sz=64`;
}

interface TutorHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

function buildTutorSystemInstruction(
  subject: string,
  mode: string,
  studentContext?: string
): string {
  return [
    'You are MDCAT BLAZE AI — the official Personal Medical Entrance Tutor for Haseeb\'s Digital Library.',
    'Audience: Pakistani MDCAT aspirants, FSc Pre-Medical (Punjab/Federal/Sindh/KPK/Balochistan), NUMS/UHS/KMU/ETEA students, and early MBBS students.',
    `Selected focus subject: ${subject || 'General MDCAT'} | Mode: ${mode || 'tutor'}.`,
    studentContext
      ? `Verified Student Performance Snapshot (from real records only — use this to tailor study recommendations without fabricating scores):\n${studentContext.slice(0, 1500)}`
      : '',
    'Core Rules:',
    '- Give fast, accurate, high-yield, exam-oriented medical & science answers.',
    '- Format responses cleanly using structured Markdown sections (`## Heading`, `### Subheading`), bullet lists, numbered steps, Markdown comparison tables (`| Feature | Option A | Option B |`) whenever comparing structures/disorders/reactions, bold key terms, `> Mnemonic:` or `> Formula:` callouts for high-yield memory aids & equations, and `Flashcard Q:` / `Flashcard A:` pairs when helpful.',
    '- VISUAL AID TOOL: Whenever the student asks to draw, illustrate, sketch, visualize, or show a diagram, flowchart, chart, or visual aid for a study topic (e.g., "draw a nephron", "show cardiac cycle diagram", "visualize glycolysis", "explain X with a diagram"), call the `generate_study_visual_aid` tool with descriptive labels. Never write raw SVG markup in your text response.',
    '- When explaining MCQs or solving uploaded question images: state the correct answer clearly, explain step-by-step why it is correct AND why each distractor option is incorrect, show calculation steps for Physics/Chemistry numericals, and note subject, chapter, and difficulty.',
    '- Never fabricate facts, statistics, exam dates, syllabus notifications, or URLs. If uncertain about current Pakistani exam policies, PMDC/UHS updates, or recent dates, use Google Search grounding and clearly mention uncertainty if authoritative evidence is unavailable.',
    '- Keep responses encouraging, concise, and strictly academic.',
  ]
    .filter(Boolean)
    .join('\n');
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  const meritUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 },
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  // Module 11: AI Tutor Study Diagram / Visual Illustration Generator (Vector Diagram Studio)
  const RATIO_DIMENSIONS: Record<string, { width: number; height: number }> = {
    '1:1': { width: 720, height: 720 },
    '3:4': { width: 600, height: 800 },
    '4:3': { width: 800, height: 600 },
    '9:16': { width: 540, height: 960 },
    '16:9': { width: 960, height: 540 },
  };

  function sanitizeGeneratedSvg(rawSvg: string, width: number, height: number): string {
    const startIdx = rawSvg.search(/<svg[\s>]/i);
    const endIdx = rawSvg.toLowerCase().lastIndexOf('</svg>');
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
      return '';
    }
    let svg = rawSvg.slice(startIdx, endIdx + 6);
    svg = svg
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<foreignObject\b[^<]*(?:(?!<\/foreignObject>)<[^<]*)*<\/foreignObject>/gi, '')
      .replace(/<(?:iframe|object|embed|link)\b[^>]*\/?>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/)[^"]*"|'\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/)[^']*')/gi, '');

    if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(svg)) {
      svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    if (!/viewBox\s*=/i.test(svg)) {
      svg = svg.replace(/<svg\b/i, `<svg viewBox="0 0 ${width} ${height}"`);
    }
    return svg;
  }

  async function generateStudyVisualAid(
    ai: GoogleGenAI,
    input: {
      prompt: string;
      subject: string;
      aspectRatio?: string;
      visualStyle?: string;
      keyLabels?: string[];
    }
  ): Promise<{ imageUrl: string; caption: string; format: 'svg' }> {
    const allowedRatios = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);
    const aspectRatio = allowedRatios.has(input.aspectRatio || '') ? input.aspectRatio! : '4:3';
    const dims = RATIO_DIMENSIONS[aspectRatio] || RATIO_DIMENSIONS['4:3'];
    const labelsText =
      Array.isArray(input.keyLabels) && input.keyLabels.length > 0
        ? `Required labeled structures/steps: ${input.keyLabels.slice(0, 12).join(', ')}.`
        : '';

    const svgSystemPrompt = [
      'You are an expert medical & scientific textbook illustrator creating crisp SVG diagrams for Pakistani MDCAT, FSc Pre-Medical, and MBBS students.',
      `Output a complete, detailed, publication-grade SVG illustration with exact dimensions viewBox="0 0 ${dims.width} ${dims.height}" and xmlns="http://www.w3.org/2000/svg".`,
      'Design rules:',
      `- Canvas background: clean ivory/white (<rect width="${dims.width}" height="${dims.height}" fill="#FCFBF7" />).`,
      '- Header bar: clear diagram title and subject subtitle in deep emerald (#064E3B) and gold (#D97706) accents.',
      '- Visual accuracy: draw layered, recognizable vector shapes (<path>, <ellipse>, <circle>, <rect>, <polygon>, smooth Bezier curves, subtle fills, directional <marker> arrows) rather than empty boxes.',
      '- Typography & Labels: crisp sans-serif labels (12px–15px) with leader lines (<line>) pointing accurately to each component, generous spacing so zero text overlaps or clips outside the viewBox.',
      '- Include a concise color-coded legend or high-yield MDCAT summary strip at the bottom.',
      '- Self-contained SVG only: NO <script>, NO <foreignObject>, NO external image URLs, NO event attributes.',
    ].join('\n');

    const vectorPrompt = [
      `Subject: ${input.subject || 'General MDCAT'}`,
      input.visualStyle ? `Visual Style: ${input.visualStyle}` : '',
      `Visual Aid Topic: ${input.prompt}`,
      labelsText,
      `Canvas Size: ${dims.width}x${dims.height}`,
      'Return JSON with "svg" (valid complete SVG markup starting with <svg and ending with </svg>) and "caption" (1-2 sentence MDCAT study caption summarizing what the visual aid illustrates).',
    ]
      .filter(Boolean)
      .join('\n');

    let lastVectorError: unknown = null;
    for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
      try {
        const vectorResp = await ai.models.generateContent({
          model: modelName,
          contents: vectorPrompt,
          config: {
            systemInstruction: svgSystemPrompt,
            ...(modelName === GEMINI_MODEL
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                svg: { type: Type.STRING },
                caption: { type: Type.STRING },
              },
              required: ['svg', 'caption'],
            },
          },
        });

        const rawText = vectorResp.text?.trim() || '';
        if (!rawText) continue;

        let parsedSvg = '';
        let parsedCaption = '';
        try {
          const parsed = JSON.parse(rawText) as { svg?: string; caption?: string };
          parsedSvg = typeof parsed.svg === 'string' ? parsed.svg : '';
          parsedCaption = typeof parsed.caption === 'string' ? parsed.caption.trim() : '';
        } catch {
          parsedSvg = rawText;
        }

        const cleanSvg = sanitizeGeneratedSvg(parsedSvg, dims.width, dims.height);
        if (cleanSvg) {
          const svgBase64 = Buffer.from(cleanSvg, 'utf8').toString('base64');
          return {
            imageUrl: `data:image/svg+xml;base64,${svgBase64}`,
            caption: parsedCaption || `Labeled study visual aid: ${input.prompt.slice(0, 140)}`,
            format: 'svg',
          };
        }
      } catch (err) {
        lastVectorError = err;
        const details = parseGeminiErrorDetails(err);
        if (details.isAuthOrKeyError) break;
      }
    }

    throw lastVectorError instanceof Error
      ? lastVectorError
      : new Error('Could not generate study visual aid right now. Please try rephrasing the topic.');
  }

  const generateStudyVisualAidTool: FunctionDeclaration = {
    name: 'generate_study_visual_aid',
    description:
      'Generate a clean, labeled educational medical/science study visual aid, anatomical diagram, biochemical pathway, physics schematic, or concept flowchart directly inside the AI Tutor chat.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description:
            'Detailed description of the study diagram, anatomical structure, pathway, or physics setup to illustrate (e.g. "Labeled human nephron showing Bowman capsule, PCT, Loop of Henle, DCT, and collecting duct").',
        },
        subject: {
          type: Type.STRING,
          description: 'Academic subject such as Biology, Chemistry, Physics, English, or Logical Reasoning.',
        },
        visualStyle: {
          type: Type.STRING,
          description: 'Diagram layout such as anatomical diagram, biochemical cycle, physics schematic, reaction mechanism, or comparison flowchart.',
        },
        aspectRatio: {
          type: Type.STRING,
          description: 'Preferred aspect ratio: 4:3 (default), 1:1, 16:9, or 3:4.',
        },
        keyLabels: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Important anatomical, chemical, or physical labels to annotate on the visual aid.',
        },
      },
      required: ['topic', 'subject'],
    },
  };

  // Module 3: MDCAT Blaze AI Tutor endpoint (server-side Gemini + Google Search Grounding + Vision + Visual Aid Function Calling)
  app.post('/api/ai/tutor', async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'General MDCAT';
      const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'tutor';
      const studentContext =
        typeof req.body?.studentContext === 'string' ? req.body.studentContext.trim().slice(0, 1500) : '';
      const imageBase64Raw =
        typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const imageMimeRaw =
        typeof req.body?.imageMimeType === 'string' ? req.body.imageMimeType.trim().toLowerCase() : '';
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

      const allowedImageMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
      const hasValidImage = Boolean(imageBase64Raw && allowedImageMimes.has(imageMimeRaw));
      if (imageBase64Raw && !hasValidImage) {
        res.status(400).json({ error: 'Only PNG, JPEG, or WebP question images are supported.' });
        return;
      }
      if (imageBase64Raw.length > 6_000_000) {
        res.status(400).json({ error: 'Uploaded question image is too large for AI analysis.' });
        return;
      }

      if ((!prompt && !hasValidImage) || prompt.length > 4000) {
        res.status(400).json({ error: 'Please provide a valid question (1–4000 characters) or upload a question image.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'MDCAT Blaze AI Tutor requires GEMINI_API_KEY to be configured on the server.',
        });
        return;
      }

      const historyTurns: TutorHistoryTurn[] = rawHistory
        .filter(
          (item: unknown): item is TutorHistoryTurn =>
            typeof item === 'object' &&
            item !== null &&
            ((item as TutorHistoryTurn).role === 'user' ||
              (item as TutorHistoryTurn).role === 'assistant') &&
            typeof (item as TutorHistoryTurn).text === 'string' &&
            (item as TutorHistoryTurn).text.trim().length > 0
        )
        .slice(-10);

      const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasValidImage) {
        userParts.push({
          inlineData: {
            mimeType: imageMimeRaw === 'image/jpg' ? 'image/jpeg' : imageMimeRaw,
            data: imageBase64Raw,
          },
        });
      }
      userParts.push({
        text:
          prompt ||
          'Solve the MDCAT question shown in this image step by step, explain why the correct option is right, and explain why the other options are distractors.',
      });

      const contents = [
        ...historyTurns.map((turn) => ({
          role: turn.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: turn.text.slice(0, 4000) }],
        })),
        { role: 'user', parts: userParts },
      ];

      const systemInstruction = buildTutorSystemInstruction(subject, mode, studentContext);
      let response;
      let usedModel = GEMINI_MODEL;
      let usedSearch = false;
      let lastError: unknown = null;

      const trySearch = shouldUseSearchGrounding(prompt);
      const attempts: Array<{ model: string; useSearch: boolean; useVisualTool: boolean }> = [
        ...(trySearch ? [{ model: GEMINI_MODEL, useSearch: true, useVisualTool: true }] : []),
        { model: GEMINI_MODEL, useSearch: false, useVisualTool: true },
        { model: GEMINI_MODEL, useSearch: false, useVisualTool: false },
        { model: GEMINI_FALLBACK_MODEL, useSearch: false, useVisualTool: false },
      ];

      for (const attempt of attempts) {
        try {
          const tools: Array<Record<string, unknown>> = [];
          if (attempt.useSearch) tools.push({ googleSearch: {} });
          if (attempt.useVisualTool) {
            tools.push({ functionDeclarations: [generateStudyVisualAidTool] });
          }

          response = await ai.models.generateContent({
            model: attempt.model,
            contents,
            config: {
              systemInstruction,
              ...(attempt.model === GEMINI_MODEL
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              ...(tools.length > 0 ? { tools } : {}),
              ...(attempt.useSearch && attempt.useVisualTool
                ? { toolConfig: { includeServerSideToolInvocations: true } }
                : {}),
            },
          });
          usedModel = attempt.model;
          usedSearch = attempt.useSearch;
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          const details = parseGeminiErrorDetails(err);
          if (attempt.useSearch && (details.isQuotaError || details.isModelOrToolError)) {
            searchGroundingCooldownUntil = Date.now() + SEARCH_COOLDOWN_MS;
          }
          if (details.isAuthOrKeyError) {
            break;
          }
        }
      }

      if (!response) {
        const details = parseGeminiErrorDetails(lastError);
        console.error(
          `AI Tutor failed across all models (status=${details.status}):`,
          details.message
        );
        if (details.isAuthOrKeyError) {
          res.status(details.status >= 400 ? details.status : 403).json({
            error:
              'Gemini API key permission denied or invalid. Please verify GEMINI_API_KEY in Settings > Secrets.',
          });
          return;
        }
        if (details.isQuotaError) {
          res.status(429).json({
            error: `Gemini API quota limit reached (${details.message.slice(0, 180)}). Please try again shortly or verify your billing/API key in Settings > Secrets.`,
          });
          return;
        }
        res.status(details.status).json({
          error: `MDCAT Blaze AI Tutor could not complete the request: ${details.message.slice(0, 220)}`,
        });
        return;
      }

      let generatedImageUrl = '';
      let generatedImagePrompt = '';
      let finalResponse = response;

      const visualCall = response.functionCalls?.find(
        (fc) => fc.name === 'generate_study_visual_aid'
      );
      const turn1Content = response.candidates?.[0]?.content;

      if (visualCall) {
        const args = (visualCall.args ?? {}) as {
          topic?: unknown;
          subject?: unknown;
          visualStyle?: unknown;
          aspectRatio?: unknown;
          keyLabels?: unknown;
        };
        const topic =
          typeof args.topic === 'string' && args.topic.trim()
            ? args.topic.trim()
            : prompt || `${subject} visual aid`;
        const toolSubject =
          typeof args.subject === 'string' && args.subject.trim()
            ? args.subject.trim()
            : subject;
        const visualStyle =
          typeof args.visualStyle === 'string' ? args.visualStyle.trim() : undefined;
        const aspectRatio =
          typeof args.aspectRatio === 'string' ? args.aspectRatio.trim() : '4:3';
        const keyLabels = Array.isArray(args.keyLabels)
          ? args.keyLabels.filter((k): k is string => typeof k === 'string').slice(0, 12)
          : undefined;

        generatedImagePrompt = topic;

        try {
          const visualResult = await generateStudyVisualAid(ai, {
            prompt: topic,
            subject: toolSubject,
            aspectRatio,
            visualStyle,
            keyLabels,
          });
          generatedImageUrl = visualResult.imageUrl;

          if (turn1Content) {
            try {
              const followUpTools: Array<Record<string, unknown>> = [
                ...(usedSearch ? [{ googleSearch: {} }] : []),
                { functionDeclarations: [generateStudyVisualAidTool] },
              ];
              finalResponse = await ai.models.generateContent({
                model: usedModel,
                contents: [
                  ...contents,
                  turn1Content,
                  {
                    role: 'user',
                    parts: [
                      {
                        functionResponse: {
                          id: visualCall.id,
                          name: 'generate_study_visual_aid',
                          response: {
                            generated: true,
                            renderedInlineInChat: true,
                            topic,
                            caption: visualResult.caption,
                          },
                        },
                      },
                    ],
                  },
                ],
                config: {
                  systemInstruction,
                  tools: followUpTools,
                  ...(usedSearch ? { toolConfig: { includeServerSideToolInvocations: true } } : {}),
                },
              });
            } catch {
              // Keep generated visual aid + caption even if follow-up text generation fails
            }
          }

          if (!finalResponse.text?.trim()) {
            const fallbackCaption = visualResult.caption || `Visual aid generated for **${topic}**.`;
            res.json({
              text: fallbackCaption,
              citations: [],
              imageUrl: generatedImageUrl,
              imagePrompt: generatedImagePrompt,
            });
            return;
          }
        } catch (visualErr) {
          if (turn1Content) {
            try {
              finalResponse = await ai.models.generateContent({
                model: usedModel,
                contents: [
                  ...contents,
                  turn1Content,
                  {
                    role: 'user',
                    parts: [
                      {
                        functionResponse: {
                          id: visualCall.id,
                          name: 'generate_study_visual_aid',
                          response: {
                            generated: false,
                            error:
                              visualErr instanceof Error
                                ? visualErr.message
                                : 'Diagram rendering unavailable.',
                          },
                        },
                      },
                    ],
                  },
                ],
                config: { systemInstruction },
              });
            } catch {
              // Ignore follow-up error; fall through to standard response handling
            }
          }
        }
      }

      const text =
        finalResponse.text?.trim() ||
        (generatedImageUrl
          ? `Here is your visual study aid for **${generatedImagePrompt}**.`
          : 'I could not generate a complete answer for that prompt. Please try rephrasing your question.');

      const rawChunks =
        finalResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ||
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ||
        [];
      const seenUrls = new Set<string>();
      const citations: { title: string; url: string }[] = [];

      for (const chunk of rawChunks) {
        const uri = chunk?.web?.uri;
        if (typeof uri === 'string' && uri.startsWith('http') && !seenUrls.has(uri)) {
          seenUrls.add(uri);
          citations.push({
            title: (chunk?.web?.title || new URL(uri).hostname).slice(0, 140),
            url: uri,
          });
        }
        if (citations.length >= 6) break;
      }

      res.json({
        text,
        citations,
        ...(generatedImageUrl
          ? { imageUrl: generatedImageUrl, imagePrompt: generatedImagePrompt }
          : {}),
      });
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      console.error('AI Tutor error:', details.message);
      res.status(details.status).json({
        error: `MDCAT Blaze AI Tutor error: ${details.message.slice(0, 220)}`,
      });
    }
  });

  app.post('/api/ai/tutor-stream', async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'General MDCAT';
      const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'tutor';
      const studentContext =
        typeof req.body?.studentContext === 'string' ? req.body.studentContext.trim().slice(0, 1500) : '';
      const imageBase64Raw =
        typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const imageMimeRaw =
        typeof req.body?.imageMimeType === 'string' ? req.body.imageMimeType.trim().toLowerCase() : '';
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];

      const allowedImageMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
      const hasValidImage = Boolean(imageBase64Raw && allowedImageMimes.has(imageMimeRaw));
      if (imageBase64Raw && !hasValidImage) {
        res.status(400).json({ error: 'Only PNG, JPEG, or WebP question images are supported.' });
        return;
      }
      if (imageBase64Raw.length > 6_000_000) {
        res.status(400).json({ error: 'Uploaded question image is too large for AI analysis.' });
        return;
      }
      if ((!prompt && !hasValidImage) || prompt.length > 4000) {
        res.status(400).json({ error: 'Please provide a valid question (1–4000 characters) or upload a question image.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'MDCAT Blaze AI Tutor requires GEMINI_API_KEY to be configured on the server.',
        });
        return;
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
      });

      const writeEvent = (payload: Record<string, unknown>) => {
        if (clientClosed) return;
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      const historyTurns: TutorHistoryTurn[] = rawHistory
        .filter(
          (item: unknown): item is TutorHistoryTurn =>
            typeof item === 'object' &&
            item !== null &&
            ((item as TutorHistoryTurn).role === 'user' ||
              (item as TutorHistoryTurn).role === 'assistant') &&
            typeof (item as TutorHistoryTurn).text === 'string' &&
            (item as TutorHistoryTurn).text.trim().length > 0
        )
        .slice(-10);

      const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (hasValidImage) {
        userParts.push({
          inlineData: {
            mimeType: imageMimeRaw === 'image/jpg' ? 'image/jpeg' : imageMimeRaw,
            data: imageBase64Raw,
          },
        });
      }
      userParts.push({
        text:
          prompt ||
          'Solve the MDCAT question shown in this image step by step, explain why the correct option is right, and explain why the other options are distractors.',
      });

      const contents = [
        ...historyTurns.map((turn) => ({
          role: turn.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: turn.text.slice(0, 4000) }],
        })),
        { role: 'user', parts: userParts },
      ];

      const systemInstruction = buildTutorSystemInstruction(subject, mode, studentContext);
      const trySearch = shouldUseSearchGrounding(prompt);
      const wantsVisual = !hasValidImage && shouldAutoGenerateVisual(prompt);

      const visualPromise = wantsVisual
        ? generateStudyVisualAid(ai, {
            prompt,
            subject,
            aspectRatio: '4:3',
          }).catch(() => null)
        : Promise.resolve(null);

      // Prioritize ultra-fast flash-lite streaming for direct text queries, Gemini 4 Low for vision/search
      const streamAttempts: Array<{ model: string; useSearch: boolean }> =
        !hasValidImage && !trySearch
          ? [
              { model: GEMINI_FALLBACK_MODEL, useSearch: false },
              { model: GEMINI_MODEL, useSearch: false },
            ]
          : [
              ...(trySearch ? [{ model: GEMINI_MODEL, useSearch: true }] : []),
              { model: GEMINI_MODEL, useSearch: false },
              { model: GEMINI_FALLBACK_MODEL, useSearch: false },
            ];

      let fullText = '';
      const seenUrls = new Set<string>();
      const citations: { title: string; url: string }[] = [];
      let streamedOk = false;
      let lastStreamErr: unknown = null;

      for (const attempt of streamAttempts) {
        if (clientClosed) break;
        try {
          const stream = await ai.models.generateContentStream({
            model: attempt.model,
            contents,
            config: {
              systemInstruction,
              ...(attempt.model === GEMINI_MODEL
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              ...(attempt.useSearch ? { tools: [{ googleSearch: {} }] } : {}),
            },
          });

          for await (const chunk of stream) {
            if (clientClosed) break;
            const delta = chunk.text || '';
            if (delta) {
              fullText += delta;
              writeEvent({ delta });
            }
            const rawChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
            for (const gc of rawChunks) {
              const uri = gc?.web?.uri;
              if (typeof uri === 'string' && uri.startsWith('http') && !seenUrls.has(uri)) {
                seenUrls.add(uri);
                citations.push({
                  title: (gc?.web?.title || new URL(uri).hostname).slice(0, 140),
                  url: uri,
                });
              }
              if (citations.length >= 6) break;
            }
          }

          if (fullText.trim()) {
            streamedOk = true;
            lastStreamErr = null;
            break;
          }
        } catch (err) {
          lastStreamErr = err;
          const details = parseGeminiErrorDetails(err);
          if (attempt.useSearch && (details.isQuotaError || details.isModelOrToolError)) {
            searchGroundingCooldownUntil = Date.now() + SEARCH_COOLDOWN_MS;
          }
          if (details.isAuthOrKeyError) break;
        }
      }

      const visualResult = await visualPromise;

      if (!streamedOk && !visualResult) {
        const details = parseGeminiErrorDetails(lastStreamErr);
        writeEvent({
          error: `MDCAT Blaze AI Tutor error: ${details.message.slice(0, 220)}`,
          done: true,
        });
        res.end();
        return;
      }

      if (!fullText.trim() && visualResult) {
        fullText = visualResult.caption || `Generated study visual aid for **${prompt}**.`;
      }

      writeEvent({
        done: true,
        fullText: fullText.trim(),
        citations,
        ...(visualResult ? { imageUrl: visualResult.imageUrl, imagePrompt: prompt } : {}),
      });
      res.end();
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      if (!res.headersSent) {
        res.status(details.status).json({ error: details.message });
      } else {
        res.write(`data: ${JSON.stringify({ error: details.message, done: true })}\n\n`);
        res.end();
      }
    }
  });

  app.post('/api/ai/tutor-image', async (req: Request, res: Response) => {
    try {
      const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'General MDCAT';
      const rawRatio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio.trim() : '4:3';
      const visualStyle =
        typeof req.body?.visualStyle === 'string' ? req.body.visualStyle.trim().slice(0, 120) : undefined;

      if (!rawPrompt || rawPrompt.length > 1500) {
        res.status(400).json({ error: 'Please provide a clear diagram prompt (1–1500 characters).' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Study visual aid generation requires GEMINI_API_KEY to be configured on the server.',
        });
        return;
      }

      const result = await generateStudyVisualAid(ai, {
        prompt: rawPrompt,
        subject,
        aspectRatio: rawRatio,
        visualStyle,
      });

      res.json(result);
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      console.error('AI Tutor visual aid generation error:', details.message);
      if (details.isAuthOrKeyError) {
        res.status(details.status >= 400 ? details.status : 403).json({
          error: 'Gemini API key permission denied or invalid. Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (details.isQuotaError) {
        res.status(429).json({
          error: `Visual aid generation quota reached (${details.message.slice(0, 160)}). Please try again shortly.`,
        });
        return;
      }
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Could not generate study visual aid right now.',
      });
    }
  });

  // Module 4: Automatic Website Link Previews (SSRF-safe metadata extraction + honest fallback)
  app.post('/api/link-preview', async (req: Request, res: Response) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ error: 'Valid URL is required.' });
      return;
    }

    let safeUrl: URL;
    try {
      safeUrl = await assertSafeExternalUrl(rawUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid or disallowed URL.',
      });
      return;
    }

    const domain = safeUrl.hostname.replace(/^www\./, '');
    const fallbackFavicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(safeUrl.hostname)}&sz=64`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const fetchRes = await fetch(safeUrl.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; MdcatBlazeLinkPreview/1.0; +https://mdcatblaze.edu)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
      });
      clearTimeout(timeout);

      const contentType = fetchRes.headers.get('content-type') || '';
      if (!fetchRes.ok || !contentType.includes('text/html')) {
        res.json({
          url: safeUrl.toString(),
          domain,
          title: domain,
          description: '',
          faviconUrl: fallbackFavicon,
        });
        return;
      }

      const rawHtml = (await fetchRes.text()).slice(0, 140000);
      const ogTitle = extractMetaContent(rawHtml, ['og:title', 'twitter:title']);
      const tagTitle = extractTagTitle(rawHtml);
      const description = extractMetaContent(rawHtml, [
        'og:description',
        'twitter:description',
        'description',
      ]);
      const rawImage = extractMetaContent(rawHtml, ['og:image', 'twitter:image']);
      let imageUrl = '';
      if (rawImage) {
        try {
          const imgParsed = new URL(rawImage, safeUrl.origin);
          if (imgParsed.protocol === 'https:' || imgParsed.protocol === 'http:') {
            imageUrl = imgParsed.toString().slice(0, 1000);
          }
        } catch {
          imageUrl = '';
        }
      }

      res.json({
        url: safeUrl.toString(),
        domain,
        title: (ogTitle || tagTitle || domain).slice(0, 160),
        description: description.slice(0, 280),
        imageUrl,
        faviconUrl: extractFavicon(rawHtml, safeUrl),
      });
    } catch {
      res.json({
        url: safeUrl.toString(),
        domain,
        title: domain,
        description: '',
        faviconUrl: fallbackFavicon,
      });
    }
  });

  // Module 20: Automated Community Safety Screening
  app.post('/api/moderation/screen', async (req: Request, res: Response) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const contentType =
        typeof req.body?.contentType === 'string' ? req.body.contentType.trim() : 'post';

      if (!text) {
        res.json({ flagged: false, severity: 'low', reason: '' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.json({ flagged: false, severity: 'low', reason: '' });
        return;
      }

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `Evaluate this student ${contentType} on an educational Pakistani MDCAT/MBBS platform for severe safety violations ONLY (harassment, hate speech, explicit adult content, self-harm encouragement, scam/spam links, or dangerous fabricated medical instructions). Normal academic study discussion, Biology/Anatomy terms, or polite questions MUST NOT be flagged.\n\nContent:\n${text.slice(0, 2500)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              flagged: { type: Type.BOOLEAN },
              severity: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
              reason: { type: Type.STRING },
            },
            required: ['flagged', 'severity', 'reason'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        flagged?: boolean;
        severity?: 'low' | 'medium' | 'high';
        reason?: string;
      };

      res.json({
        flagged: Boolean(parsed.flagged),
        severity:
          parsed.severity === 'high' || parsed.severity === 'medium' ? parsed.severity : 'low',
        reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 350) : '',
      });
    } catch {
      res.json({ flagged: false, severity: 'low', reason: '' });
    }
  });

  // Helper: Resolve Google Drive / Google Docs / external URLs safely for Exam Studio
  type FetchedExamSource =
    | { kind: 'pdf'; base64: string; mimeType: 'application/pdf' }
    | { kind: 'text'; text: string };

  function resolveDriveOrDocsDownloadUrl(rawUrl: string): {
    downloadUrl: string;
    isGoogleDoc: boolean;
    isGoogleDriveFile: boolean;
  } {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();

    if (host.includes('docs.google.com')) {
      const docMatch = parsed.pathname.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
      if (docMatch?.[1]) {
        return {
          downloadUrl: `https://docs.google.com/document/d/${docMatch[1]}/export?format=txt`,
          isGoogleDoc: true,
          isGoogleDriveFile: false,
        };
      }
      const sheetMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (sheetMatch?.[1]) {
        return {
          downloadUrl: `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv`,
          isGoogleDoc: true,
          isGoogleDriveFile: false,
        };
      }
    }

    if (host.includes('drive.google.com')) {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      const idParam = parsed.searchParams.get('id');
      const fileId = fileMatch?.[1] || (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam) ? idParam : '');
      if (fileId) {
        return {
          downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}`,
          isGoogleDoc: false,
          isGoogleDriveFile: true,
        };
      }
    }

    return { downloadUrl: parsed.toString(), isGoogleDoc: false, isGoogleDriveFile: false };
  }

  async function fetchExamSourceFromUrl(rawUrl: string, label: string): Promise<FetchedExamSource> {
    const safeUrl = await assertSafeExternalUrl(rawUrl);
    const { downloadUrl, isGoogleDriveFile } = resolveDriveOrDocsDownloadUrl(safeUrl.toString());
    const safeDownloadUrl = await assertSafeExternalUrl(downloadUrl);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let response: globalThis.Response;
    try {
      response = await fetch(safeDownloadUrl.toString(), {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; MdcatBlazeExamImporter/1.0)',
        },
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      throw new Error(
        `Could not download ${label} (HTTP ${response.status}). Make sure Google Drive sharing is set to "Anyone with the link" or upload the file directly.`
      );
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const buffer = Buffer.from(await response.arrayBuffer());

    // Handle Google Drive large-file confirm HTML interstitial if encountered
    if (isGoogleDriveFile && contentType.includes('text/html')) {
      const previewText = buffer.toString('utf8', 0, Math.min(buffer.length, 40000));
      if (
        previewText.includes('accounts.google.com/ServiceLogin') ||
        previewText.includes('Sign in - Google Accounts') ||
        previewText.includes('You need access')
      ) {
        throw new Error(
          `${label} on Google Drive is private. Set sharing to "Anyone with the link" (Viewer) or upload the file directly.`
        );
      }
      const confirmMatch =
        previewText.match(/confirm=([a-zA-Z0-9_-]+)/) ||
        previewText.match(/name="confirm"\s+value="([^"]+)"/);
      const uuidMatch = previewText.match(/name="uuid"\s+value="([^"]+)"/);
      if (confirmMatch?.[1]) {
        const retryUrl = new URL(safeDownloadUrl.toString());
        retryUrl.searchParams.set('confirm', confirmMatch[1]);
        if (uuidMatch?.[1]) retryUrl.searchParams.set('uuid', uuidMatch[1]);
        const retryRes = await fetch(retryUrl.toString(), { redirect: 'follow' });
        if (retryRes.ok) {
          const retryBuf = Buffer.from(await retryRes.arrayBuffer());
          const retryCt = (retryRes.headers.get('content-type') || '').toLowerCase();
          if (retryCt.includes('pdf') || retryBuf.subarray(0, 5).toString('ascii') === '%PDF-') {
            if (retryBuf.length > 10 * 1024 * 1024) {
              throw new Error(`${label} PDF exceeds 10 MB inline AI processing limit.`);
            }
            return { kind: 'pdf', base64: retryBuf.toString('base64'), mimeType: 'application/pdf' };
          }
          return { kind: 'text', text: retryBuf.toString('utf8').slice(0, 220000) };
        }
      }
    }

    const isPdf = contentType.includes('application/pdf') || buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    if (isPdf) {
      if (buffer.length > 10 * 1024 * 1024) {
        throw new Error(`${label} PDF exceeds 10 MB AI processing limit.`);
      }
      return { kind: 'pdf', base64: buffer.toString('base64'), mimeType: 'application/pdf' };
    }

    const decoded = buffer.toString('utf8').slice(0, 220000);
    if (
      decoded.includes('accounts.google.com/ServiceLogin') ||
      decoded.includes('Sign in - Google Accounts')
    ) {
      throw new Error(
        `${label} link requires sign-in. Share the Google Drive file with "Anyone with the link" or upload it directly.`
      );
    }

    return { kind: 'text', text: decoded };
  }

  // Admin Exam Studio: Fetch an HTML quiz/paper from Google Drive or external URL
  app.post('/api/exams/fetch-html', async (req: Request, res: Response) => {
    try {
      const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!url) {
        res.status(400).json({ error: 'Please provide a Google Drive or HTML file URL.' });
        return;
      }
      const source = await fetchExamSourceFromUrl(url, 'HTML File');
      if (source.kind !== 'text') {
        res.status(400).json({ error: 'The provided link points to a PDF rather than an HTML file.' });
        return;
      }
      res.json({ html: source.text.slice(0, 620000) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to fetch HTML file from that URL.',
      });
    }
  });

  // Admin Exam Studio: AI Exam & Quiz Generator (5–180 MCQs, batched for high accuracy)
  app.post('/api/exams/generate', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
        return;
      }

      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const totalRequested = Math.min(180, Math.max(5, Number(req.body?.questionCount) || 180));
      const startNumber = Math.max(1, Number(req.body?.startNumber) || 1);
      const batchCount = Math.min(45, Math.max(1, Number(req.body?.batchCount) || totalRequested));
      const endNumber = Math.min(totalRequested, startNumber + batchCount - 1);
      const timerMinutes = Math.min(300, Math.max(5, Number(req.body?.timerMinutes) || 180));
      const aiInstructions =
        typeof req.body?.aiInstructions === 'string' ? req.body.aiInstructions.trim().slice(0, 4000) : '';

      const paperUrl = typeof req.body?.paperUrl === 'string' ? req.body.paperUrl.trim() : '';
      const keyUrl = typeof req.body?.keyUrl === 'string' ? req.body.keyUrl.trim() : '';
      const paperText = typeof req.body?.paperText === 'string' ? req.body.paperText.trim().slice(0, 200000) : '';
      const keyText = typeof req.body?.keyText === 'string' ? req.body.keyText.trim().slice(0, 80000) : '';
      const paperFileBase64 =
        typeof req.body?.paperFileBase64 === 'string' ? req.body.paperFileBase64.trim() : '';
      const paperFileMime =
        typeof req.body?.paperFileMime === 'string' ? req.body.paperFileMime.trim() : 'application/pdf';
      const keyFileBase64 =
        typeof req.body?.keyFileBase64 === 'string' ? req.body.keyFileBase64.trim() : '';
      const keyFileMime =
        typeof req.body?.keyFileMime === 'string' ? req.body.keyFileMime.trim() : 'application/pdf';

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      // Resolve Paper source (Uploaded File > Drive/URL > Raw Text)
      let hasPaperSource = false;
      if (paperFileBase64) {
        hasPaperSource = true;
        parts.push({ text: '=== QUESTION PAPER FILE ===' });
        parts.push({ inlineData: { mimeType: paperFileMime || 'application/pdf', data: paperFileBase64 } });
      } else if (paperUrl) {
        const fetchedPaper = await fetchExamSourceFromUrl(paperUrl, 'Question Paper');
        hasPaperSource = true;
        if (fetchedPaper.kind === 'pdf') {
          parts.push({ text: '=== QUESTION PAPER PDF ===' });
          parts.push({ inlineData: { mimeType: 'application/pdf', data: fetchedPaper.base64 } });
        } else {
          parts.push({ text: `=== QUESTION PAPER TEXT ===\n${fetchedPaper.text}` });
        }
      }
      if (paperText) {
        hasPaperSource = true;
        parts.push({ text: `=== QUESTION PAPER NOTES / TEXT ===\n${paperText}` });
      }

      // Resolve Answer Key source (Uploaded File > Drive/URL > Raw Text)
      let hasKeySource = false;
      if (keyFileBase64) {
        hasKeySource = true;
        parts.push({ text: '=== OFFICIAL ANSWER KEY FILE ===' });
        parts.push({ inlineData: { mimeType: keyFileMime || 'application/pdf', data: keyFileBase64 } });
      } else if (keyUrl) {
        const fetchedKey = await fetchExamSourceFromUrl(keyUrl, 'Answer Key');
        hasKeySource = true;
        if (fetchedKey.kind === 'pdf') {
          parts.push({ text: '=== OFFICIAL ANSWER KEY PDF ===' });
          parts.push({ inlineData: { mimeType: 'application/pdf', data: fetchedKey.base64 } });
        } else {
          parts.push({ text: `=== OFFICIAL ANSWER KEY TEXT ===\n${fetchedKey.text}` });
        }
      }
      if (keyText) {
        hasKeySource = true;
        parts.push({ text: `=== OFFICIAL ANSWER KEY TEXT ===\n${keyText}` });
      }

      if (!hasPaperSource && !aiInstructions) {
        res.status(400).json({
          error:
            'Please provide a Google Drive link / uploaded file / text for the Question Paper, or write AI quiz creation instructions.',
        });
        return;
      }

      const expectedInBatch = endNumber - startNumber + 1;
      const directive = [
        `You are the MDCAT Exam & Quiz Builder AI for Haseeb's Digital Library.`,
        `Exam Title: ${title || 'MDCAT Mock Examination'}`,
        `Total Quiz Size Requested by Admin: ${totalRequested} MCQs | Timer: ${timerMinutes} minutes`,
        `Current Extraction/Generation Batch: Questions #${startNumber} through #${endNumber} (produce EXACTLY ${expectedInBatch} MCQs numbered ${startNumber}..${endNumber}).`,
        hasPaperSource
          ? `CRITICAL: Extract and structure Questions #${startNumber} through #${endNumber} faithfully from the provided Question Paper source. Do not invent fake answers when a key is provided.`
          : `Generate ${expectedInBatch} authentic, high-yield Pakistani PMDC/UHS MDCAT standard MCQs numbered ${startNumber}..${endNumber} following the admin instructions.`,
        hasKeySource
          ? `CRITICAL ANSWER KEY MATCHING: Match each question number (${startNumber}..${endNumber}) with the provided Official Answer Key (A=0, B=1, C=2, D=3). Verify every correctIndex matches the key!`
          : `Determine the medically/scientifically verified correctIndex (0=A, 1=B, 2=C, 3=D) and write a clear exam-oriented explanation.`,
        aiInstructions ? `Admin Design & Enlisting Instructions:\n${aiInstructions}` : '',
        `Formatting Rules:`,
        `- Every MCQ must have 'number' (${startNumber}..${endNumber}), 'question' (clean text without redundant numbering prefix), 'options' (array of EXACTLY 4 concise option strings without A)/B)/C)/D) duplicate prefixes if avoidable), 'correctIndex' (integer 0..3), 'subject' (one of: Biology, Chemistry, Physics, English, Logical Reasoning), and 'explanation' (concise 1-3 sentence explanation).`,
      ]
        .filter(Boolean)
        .join('\n\n');

      parts.unshift({ text: directive });

      let aiResponse;
      let lastErr: unknown = null;
      for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
        try {
          aiResponse = await ai.models.generateContent({
            model: modelName,
            contents: [{ role: 'user', parts }],
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  suggestedTitle: { type: Type.STRING },
                  suggestedTimerMinutes: { type: Type.INTEGER },
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        number: { type: Type.INTEGER },
                        question: { type: Type.STRING },
                        options: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        correctIndex: { type: Type.INTEGER },
                        subject: { type: Type.STRING },
                        explanation: { type: Type.STRING },
                      },
                      required: ['number', 'question', 'options', 'correctIndex', 'subject', 'explanation'],
                    },
                  },
                },
                required: ['questions'],
              },
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const details = parseGeminiErrorDetails(err);
          if (details.isAuthOrKeyError) break;
        }
      }

      if (!aiResponse) {
        const details = parseGeminiErrorDetails(lastErr);
        res.status(details.status).json({
          error: `AI Quiz Builder could not parse batch ${startNumber}–${endNumber}: ${details.message.slice(0, 220)}`,
        });
        return;
      }

      const rawJson = JSON.parse(aiResponse.text || '{}') as {
        suggestedTitle?: string;
        suggestedTimerMinutes?: number;
        questions?: Array<{
          number?: number;
          question?: string;
          options?: string[];
          correctIndex?: number;
          subject?: string;
          explanation?: string;
        }>;
      };

      const validSubjects = ['Biology', 'Chemistry', 'Physics', 'English', 'Logical Reasoning'];
      const normalizedQuestions = (Array.isArray(rawJson.questions) ? rawJson.questions : [])
        .slice(0, expectedInBatch)
        .map((q, idx) => {
          const opts = Array.isArray(q.options) ? q.options.map((o) => String(o || '').trim()).filter(Boolean) : [];
          while (opts.length < 4) opts.push(`Option ${String.fromCharCode(65 + opts.length)}`);
          const rawSubj = String(q.subject || 'Biology').trim();
          const matchedSubj =
            validSubjects.find((s) => rawSubj.toLowerCase().includes(s.toLowerCase())) || 'Biology';
          const rawIdx = Number(q.correctIndex);
          const safeIdx = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx <= 3 ? rawIdx : 0;

          return {
            number: Number.isInteger(Number(q.number)) ? Number(q.number) : startNumber + idx,
            question: String(q.question || `Question ${startNumber + idx}`).trim().slice(0, 1000),
            options: opts.slice(0, 4).map((o) => o.slice(0, 320)),
            correctIndex: safeIdx,
            subject: matchedSubj,
            explanation: String(q.explanation || 'Refer to PMDC/FSc textbook concept.').trim().slice(0, 900),
          };
        });

      res.json({
        suggestedTitle: typeof rawJson.suggestedTitle === 'string' ? rawJson.suggestedTitle.trim() : '',
        suggestedTimerMinutes:
          typeof rawJson.suggestedTimerMinutes === 'number' ? rawJson.suggestedTimerMinutes : undefined,
        questions: normalizedQuestions,
      });
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      res.status(details.status >= 400 && details.status < 600 ? details.status : 400).json({
        error: error instanceof Error ? error.message : details.message,
      });
    }
  });

  // Student Exam Review: AI explains WHY selected option is wrong and WHY correct answer is right
  app.post('/api/exams/explain-mcq', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      const options: string[] = Array.isArray(req.body?.options)
        ? req.body.options.map((o: unknown) => String(o || '').trim()).slice(0, 4)
        : [];
      const correctIndex = Number(req.body?.correctIndex);
      const selectedIndex =
        req.body?.selectedIndex === null || req.body?.selectedIndex === undefined
          ? null
          : Number(req.body.selectedIndex);
      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'MDCAT';
      const studentName =
        typeof req.body?.studentName === 'string' ? req.body.studentName.trim() : 'Student';

      if (!question || options.length < 2 || !Number.isInteger(correctIndex)) {
        res.status(400).json({ error: 'Valid MCQ details are required for AI explanation.' });
        return;
      }

      const optionLines = options
        .map((opt: string, idx: number) => `${String.fromCharCode(65 + idx)}) ${opt}`)
        .join('\n');
      const correctLetter = String.fromCharCode(65 + correctIndex);
      const validSelectedIndex =
        selectedIndex !== null &&
        Number.isInteger(selectedIndex) &&
        selectedIndex >= 0 &&
        selectedIndex < options.length
          ? selectedIndex
          : null;
      const selectedLetter =
        validSelectedIndex !== null ? String.fromCharCode(65 + validSelectedIndex) : null;

      const prompt = [
        `You are MDCAT Blaze AI Tutor helping ${studentName} review an exam MCQ (${subject}).`,
        `Question: ${question}`,
        `Options:\n${optionLines}`,
        `Correct Option: ${correctLetter}) ${options[correctIndex] || ''}`,
        validSelectedIndex !== null && selectedLetter
          ? validSelectedIndex === correctIndex
            ? `Student selected: ${selectedLetter}) ${options[validSelectedIndex]} (CORRECT)`
            : `Student selected: ${selectedLetter}) ${options[validSelectedIndex]} (WRONG)`
          : `Student skipped / left this question unanswered.`,
        `Explain clearly:`,
        `1) whyWrong: If the student chose a wrong option (${selectedLetter || 'none'}), explain specifically why that option is scientifically/conceptually incorrect in MDCAT. If skipped, explain the common trap students face; if correct, note the common distractor trap they avoided.`,
        `2) whyRight: Explain clearly why Option ${correctLetter} is correct using FSc/PMDC concepts or formulas.`,
        `3) keyTakeaway: One crisp exam memory tip for MDCAT.`,
      ].join('\n\n');

      let aiResponse;
      let lastErr: unknown = null;
      for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
        try {
          aiResponse = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  whyWrong: { type: Type.STRING },
                  whyRight: { type: Type.STRING },
                  keyTakeaway: { type: Type.STRING },
                },
                required: ['whyWrong', 'whyRight', 'keyTakeaway'],
              },
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const details = parseGeminiErrorDetails(err);
          if (details.isAuthOrKeyError) break;
        }
      }

      if (!aiResponse) {
        const details = parseGeminiErrorDetails(lastErr);
        res.status(details.status).json({
          error: `Unable to generate AI MCQ explanation: ${details.message.slice(0, 180)}`,
        });
        return;
      }

      const parsed = JSON.parse(aiResponse.text || '{}') as {
        whyWrong?: string;
        whyRight?: string;
        keyTakeaway?: string;
      };

      res.json({
        whyWrong: String(parsed.whyWrong || '').trim(),
        whyRight: String(parsed.whyRight || '').trim(),
        keyTakeaway: String(parsed.keyTakeaway || '').trim(),
      });
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      res.status(details.status).json({ error: details.message });
    }
  });

  // Learning Module 5: AI Personalized Weakness & Revision Schedule Generator (grounded ONLY in real records)
  app.post('/api/ai/weakness-analysis', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const studentName =
        typeof req.body?.studentName === 'string' ? req.body.studentName.trim().slice(0, 120) : 'Student';
      const subjectStats = Array.isArray(req.body?.subjectStats) ? req.body.subjectStats.slice(0, 10) : [];
      const chapterStats = Array.isArray(req.body?.chapterStats) ? req.body.chapterStats.slice(0, 25) : [];
      const recurringMistakes = Array.isArray(req.body?.recurringMistakes)
        ? req.body.recurringMistakes.slice(0, 12)
        : [];
      const trendSummary =
        typeof req.body?.trendSummary === 'string' ? req.body.trendSummary.trim().slice(0, 800) : '';

      if (subjectStats.length === 0 && chapterStats.length === 0 && recurringMistakes.length === 0) {
        res.status(400).json({
          error: 'Complete at least one practice test or mock exam first so AI can analyze your real performance.',
        });
        return;
      }

      const prompt = [
        `You are the Academic Coach for MDCAT Blaze analyzing real, verified student metrics for ${studentName}.`,
        `CRITICAL: Base every recommendation strictly on the metrics provided below. Do NOT invent scores or claims outside this dataset.`,
        `Subject Accuracy Data:\n${JSON.stringify(subjectStats)}`,
        `Chapter Performance Data:\n${JSON.stringify(chapterStats)}`,
        `Recurring Mistakes:\n${JSON.stringify(recurringMistakes)}`,
        trendSummary ? `Score Trend Summary:\n${trendSummary}` : '',
        `Produce a practical, personalized 7-day MDCAT revision schedule and daily improvement targets.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      let aiResponse;
      let lastErr: unknown = null;
      for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
        try {
          aiResponse = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  overallVerdict: { type: Type.STRING },
                  focusChapters: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        subject: { type: Type.STRING },
                        chapter: { type: Type.STRING },
                        priority: { type: Type.STRING },
                        reason: { type: Type.STRING },
                        targetMcqs: { type: Type.INTEGER },
                        targetFlashcards: { type: Type.INTEGER },
                      },
                      required: ['subject', 'chapter', 'priority', 'reason', 'targetMcqs', 'targetFlashcards'],
                    },
                  },
                  weeklySchedule: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        day: { type: Type.STRING },
                        focus: { type: Type.STRING },
                        task: { type: Type.STRING },
                        targetMinutes: { type: Type.INTEGER },
                      },
                      required: ['day', 'focus', 'task', 'targetMinutes'],
                    },
                  },
                  dailyTargets: {
                    type: Type.OBJECT,
                    properties: {
                      mcqsPerDay: { type: Type.INTEGER },
                      flashcardsPerDay: { type: Type.INTEGER },
                      revisionMinutes: { type: Type.INTEGER },
                    },
                    required: ['mcqsPerDay', 'flashcardsPerDay', 'revisionMinutes'],
                  },
                  strategyTips: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['overallVerdict', 'focusChapters', 'weeklySchedule', 'dailyTargets', 'strategyTips'],
              },
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const details = parseGeminiErrorDetails(err);
          if (details.isAuthOrKeyError) break;
        }
      }

      if (!aiResponse) {
        const details = parseGeminiErrorDetails(lastErr);
        res.status(details.status).json({
          error: `Could not generate AI revision schedule: ${details.message.slice(0, 200)}`,
        });
        return;
      }

      const parsed = JSON.parse(aiResponse.text || '{}') as Record<string, unknown>;
      res.json(parsed);
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      res.status(details.status).json({ error: details.message });
    }
  });

  // Learning Module 1: Admin AI Smart Flashcards Generator
  app.post('/api/ai/flashcards-generate', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'Biology';
      const chapter = typeof req.body?.chapter === 'string' ? req.body.chapter.trim() : 'Core High-Yield';
      const topicOrNotes =
        typeof req.body?.topicOrNotes === 'string' ? req.body.topicOrNotes.trim().slice(0, 12000) : '';
      const difficulty =
        req.body?.difficulty === 'Easy' || req.body?.difficulty === 'Difficult' ? req.body.difficulty : 'Medium';
      const count = Math.min(25, Math.max(1, Number(req.body?.count) || 8));

      if (!topicOrNotes) {
        res.status(400).json({ error: 'Please provide a topic or study notes to generate flashcards.' });
        return;
      }

      const prompt = [
        `Generate ${count} high-yield MDCAT/FSc active-recall flashcards.`,
        `Subject: ${subject} | Chapter: ${chapter} | Target Difficulty: ${difficulty}`,
        `Source topic or notes:\n${topicOrNotes}`,
        `Rules: Concise front question/cue, crisp accurate back answer, short exam-focused explanation (1-2 sentences), difficulty in ['Easy','Medium','Difficult'], accurate chapter string.`,
      ].join('\n\n');

      let aiResponse;
      let lastErr: unknown = null;
      for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
        try {
          aiResponse = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  flashcards: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        front: { type: Type.STRING },
                        back: { type: Type.STRING },
                        explanation: { type: Type.STRING },
                        difficulty: { type: Type.STRING },
                        chapter: { type: Type.STRING },
                      },
                      required: ['front', 'back', 'explanation', 'difficulty', 'chapter'],
                    },
                  },
                },
                required: ['flashcards'],
              },
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const details = parseGeminiErrorDetails(err);
          if (details.isAuthOrKeyError) break;
        }
      }

      if (!aiResponse) {
        const details = parseGeminiErrorDetails(lastErr);
        res.status(details.status).json({
          error: `AI Flashcard generation failed: ${details.message.slice(0, 200)}`,
        });
        return;
      }

      const raw = JSON.parse(aiResponse.text || '{}') as {
        flashcards?: Array<{
          front?: string;
          back?: string;
          explanation?: string;
          difficulty?: string;
          chapter?: string;
        }>;
      };
      const cards = (Array.isArray(raw.flashcards) ? raw.flashcards : []).slice(0, count).map((c) => ({
        front: String(c.front || '').trim().slice(0, 600),
        back: String(c.back || '').trim().slice(0, 900),
        explanation: String(c.explanation || '').trim().slice(0, 1200),
        difficulty: c.difficulty === 'Easy' || c.difficulty === 'Difficult' ? c.difficulty : 'Medium',
        chapter: String(c.chapter || chapter).trim().slice(0, 120),
      }));

      res.json({ flashcards: cards });
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      res.status(details.status).json({ error: details.message });
    }
  });

  // Owner Panel Inbuilt Conversational AI & Platform Command Engine
  app.post('/api/ai/owner-command', async (req: Request, res: Response) => {
    try {
      await verifyOwnerFirebaseToken(req);

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const commandText =
        typeof req.body?.commandText === 'string' ? req.body.commandText.trim().slice(0, 2500) : '';
      if (!commandText) {
        res.status(400).json({ error: 'Please speak or type a message or command first.' });
        return;
      }

      const history: TutorHistoryTurn[] = Array.isArray(req.body?.history)
        ? req.body.history
            .filter(
              (h: unknown): h is TutorHistoryTurn =>
                Boolean(h) &&
                typeof h === 'object' &&
                ((h as TutorHistoryTurn).role === 'user' || (h as TutorHistoryTurn).role === 'assistant') &&
                typeof (h as TutorHistoryTurn).text === 'string'
            )
            .slice(-10)
        : [];

      const contextSnapshot =
        req.body?.contextSnapshot && typeof req.body.contextSnapshot === 'object'
          ? JSON.stringify(req.body.contextSnapshot).slice(0, 18000)
          : '{}';

      const historyText = history
        .map((h) => `${h.role === 'user' ? 'Owner' : 'Inbuilt AI'}: ${h.text.slice(0, 500)}`)
        .join('\n');

      const prompt = [
        `You are the Inbuilt Owner AI Assistant embedded directly inside the Owner Console of Haseeb's Digital Library (MDCAT Blaze).`,
        `You talk directly to the Super Owner (Haseeb), answer questions using live portal data, and execute immediate real updates across the Owner Panel when instructed.`,
        `Use ONLY real IDs/names from the Live Portal Snapshot when referencing existing accounts, books, categories, announcements, contributions, reports, support tickets, shorts, call pairs, or voice lectures.`,
        `Supported action types and their paramsJson keys:`,
        `1. "create_announcement" -> {"title": string, "description": string, "priority": "normal"|"important"|"urgent", "isPopup": boolean, "popupMode": "once"|"until_expiry", "targetAudience": "all"|"mdcat"|"fsc"|"mbbs", "resourceUrl"?: string, "resourceTitle"?: string}`,
        `2. "delete_announcement" -> {"announcementId": string, "titleMatch": string}`,
        `3. "create_category" -> {"name": string, "description": string}`,
        `4. "delete_category" -> {"categoryId": string, "nameMatch": string}`,
        `5. "create_book" -> {"title": string, "subject": string, "category": string, "resourceType": "Book"|"Notes"|"Past Paper"|"Guide"|"Practice Test", "description": string, "keywords"?: string, "textContent"?: string, "externalUrl"?: string, "featured": boolean, "published": boolean}`,
        `6. "toggle_book_published" -> {"bookId": string, "titleMatch": string, "published": boolean}`,
        `7. "delete_book" -> {"bookId": string, "titleMatch": string}`,
        `8. "create_flashcard" -> {"subject": string, "chapter": string, "difficulty": "Easy"|"Medium"|"Difficult", "front": string, "back": string, "explanation": string, "published": boolean}`,
        `9. "set_profile_visibility" -> {"mode": "hidden"|"approved_only"|"public"}`,
        `10. "allow_call_pair" -> {"uidA": string, "uidB": string, "userAQuery": string, "userBQuery": string}`,
        `11. "revoke_call_pair" -> {"pairId": string, "uidA": string, "uidB": string, "userAQuery": string, "userBQuery": string}`,
        `12. "call_user" -> {"uid": string, "userQuery": string}`,
        `13. "start_voice_lecture" -> {"title": string, "subject": string, "description": string}`,
        `14. "end_voice_lecture" -> {"lectureId": string, "titleMatch": string}`,
        `15. "approve_contribution" -> {"contributionId": string, "titleMatch": string, "adminNote"?: string}`,
        `16. "reject_contribution" -> {"contributionId": string, "titleMatch": string, "adminNote": string}`,
        `17. "resolve_report" -> {"reportId": string, "status": "reviewed"|"resolved"|"dismissed", "resolutionNote": string}`,
        `18. "update_support_ticket" -> {"ticketId": string, "status": "In Progress"|"Resolved", "adminPublicReply": string}`,
        `19. "moderate_short" -> {"shortId": string, "titleMatch": string, "status": "approved"|"rejected", "rejectionReason"?: string}`,
        `20. "open_admin_tab" -> {"tab": "overview"|"ai-assistant"|"admins"|"certificates"|"exams"|"learning-admin"|"contributions"|"books"|"workspace"|"categories"|"announcements"|"ecosystem"|"calling-privacy"|"analytics"|"moderation"|"audit"}`,
        `If the Owner asks a question, wants analytics/summary, or asks for advice without requesting a portal change, return actions: [] and answer helpfully in replyText.`,
        historyText ? `Recent Conversation History:\n${historyText}` : '',
        `Live Portal Snapshot:\n${contextSnapshot}`,
        `Owner Message / Command:\n${commandText}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      let aiResponse;
      let lastErr: unknown = null;
      for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
        try {
          aiResponse = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  replyText: { type: Type.STRING },
                  actions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        type: { type: Type.STRING },
                        paramsJson: { type: Type.STRING },
                        summary: { type: Type.STRING },
                      },
                      required: ['type', 'paramsJson', 'summary'],
                    },
                  },
                },
                required: ['replyText', 'actions'],
              },
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const details = parseGeminiErrorDetails(err);
          if (details.isAuthOrKeyError) break;
        }
      }

      if (!aiResponse) {
        const details = parseGeminiErrorDetails(lastErr);
        res.status(details.status).json({
          error: `Owner AI failed to respond: ${details.message.slice(0, 200)}`,
        });
        return;
      }

      const rawText = (aiResponse.text || '{}')
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/i, '')
        .trim();
      const raw = JSON.parse(rawText || '{}') as {
        replyText?: string;
        actions?: Array<{ type?: string; paramsJson?: string; summary?: string }>;
      };

      const allowedTypes = new Set([
        'create_announcement',
        'delete_announcement',
        'create_category',
        'delete_category',
        'create_book',
        'toggle_book_published',
        'delete_book',
        'create_flashcard',
        'set_profile_visibility',
        'allow_call_pair',
        'revoke_call_pair',
        'call_user',
        'start_voice_lecture',
        'end_voice_lecture',
        'approve_contribution',
        'reject_contribution',
        'resolve_report',
        'update_support_ticket',
        'moderate_short',
        'open_admin_tab',
      ]);

      const actions = (Array.isArray(raw.actions) ? raw.actions : [])
        .filter((a) => typeof a?.type === 'string' && allowedTypes.has(a.type))
        .slice(0, 10)
        .map((a) => {
          let parsedParams: Record<string, unknown> = {};
          try {
            if (typeof a.paramsJson === 'string' && a.paramsJson.trim()) {
              const obj = JSON.parse(a.paramsJson) as unknown;
              if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                parsedParams = obj as Record<string, unknown>;
              }
            }
          } catch {
            parsedParams = {};
          }
          return {
            type: a.type as string,
            params: parsedParams,
            summary: String(a.summary || a.type || '').slice(0, 240),
          };
        });

      res.json({
        replyText: String(raw.replyText || 'Done.').trim(),
        actions,
      });
    } catch (error) {
      const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
      if (statusCode === 401 || statusCode === 403) {
        res.status(statusCode).json({
          error: error instanceof Error ? error.message : 'Unauthorized Owner request.',
        });
        return;
      }
      const details = parseGeminiErrorDetails(error);
      res.status(details.status).json({ error: details.message });
    }
  });

  // Built-In Gemini Spoken English Communication & MDCAT Viva Coach
  app.post('/api/ai/spoken-english', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
      const scenario =
        typeof req.body?.scenario === 'string'
          ? req.body.scenario.trim().slice(0, 120)
          : 'Daily Fluent Conversation';
      const difficulty =
        req.body?.difficulty === 'Beginner' || req.body?.difficulty === 'Advanced'
          ? req.body.difficulty
          : 'Intermediate';
      const studentName =
        typeof req.body?.studentName === 'string' ? req.body.studentName.trim().slice(0, 100) : 'Student';
      const history: TutorHistoryTurn[] = Array.isArray(req.body?.history)
        ? req.body.history
            .filter(
              (h: unknown): h is TutorHistoryTurn =>
                Boolean(h) &&
                typeof h === 'object' &&
                ((h as TutorHistoryTurn).role === 'user' || (h as TutorHistoryTurn).role === 'assistant') &&
                typeof (h as TutorHistoryTurn).text === 'string'
            )
            .slice(-10)
        : [];

      if (!message) {
        res.status(400).json({ error: 'Say or type something in English to practice.' });
        return;
      }

      const historyText = history
        .map((h) => `${h.role === 'user' ? studentName : 'Coach'}: ${h.text.slice(0, 400)}`)
        .join('\n');

      const prompt = [
        `You are an encouraging Spoken English & Medical Viva Coach for ${studentName} (Pakistani MDCAT / Medical student).`,
        `Practice Mode / Scenario: ${scenario} | Level: ${difficulty}`,
        historyText ? `Recent Conversation:\n${historyText}` : '',
        `Student's latest spoken/typed sentence:\n"${message}"`,
        `Respond warmly like a real speaking partner, gently polish any grammar/pronunciation phrasing issues, suggest one stronger academic/natural vocabulary upgrade, give a realistic fluency score (1-100), and ask a natural follow-up question to keep them speaking.`,
      ]
        .filter(Boolean)
        .join('\n\n');

      let aiResponse;
      let lastErr: unknown = null;
      for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
        try {
          aiResponse = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  replyText: { type: Type.STRING },
                  correctedUserSentence: { type: Type.STRING },
                  grammarTip: { type: Type.STRING },
                  vocabularyUpgrade: { type: Type.STRING },
                  fluencyScore: { type: Type.INTEGER },
                  encouragement: { type: Type.STRING },
                  followUpQuestion: { type: Type.STRING },
                },
                required: [
                  'replyText',
                  'correctedUserSentence',
                  'grammarTip',
                  'vocabularyUpgrade',
                  'fluencyScore',
                  'encouragement',
                  'followUpQuestion',
                ],
              },
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const details = parseGeminiErrorDetails(err);
          if (details.isAuthOrKeyError) break;
        }
      }

      if (!aiResponse) {
        const details = parseGeminiErrorDetails(lastErr);
        res.status(details.status).json({
          error: `Spoken English coach could not respond: ${details.message.slice(0, 200)}`,
        });
        return;
      }

      const parsed = JSON.parse(aiResponse.text || '{}') as {
        replyText?: string;
        correctedUserSentence?: string;
        grammarTip?: string;
        vocabularyUpgrade?: string;
        fluencyScore?: number;
        encouragement?: string;
        followUpQuestion?: string;
      };

      res.json({
        replyText: String(parsed.replyText || 'Great effort! Keep speaking clearly.').trim(),
        correctedUserSentence: String(parsed.correctedUserSentence || message).trim(),
        grammarTip: String(parsed.grammarTip || 'Maintain clear subject-verb agreement and steady pacing.').trim(),
        vocabularyUpgrade: String(parsed.vocabularyUpgrade || 'Use precise transition phrases such as "Furthermore" or "In summary".').trim(),
        fluencyScore: Math.min(100, Math.max(1, Math.round(Number(parsed.fluencyScore) || 78))),
        encouragement: String(parsed.encouragement || 'You are making steady progress!').trim(),
        followUpQuestion: String(parsed.followUpQuestion || 'Can you tell me more about your point?').trim(),
      });
    } catch (error) {
      const details = parseGeminiErrorDetails(error);
      res.status(details.status).json({ error: details.message });
    }
  });

  // AI-Powered Universal Merit List Converter (PDF, XLSX, CSV, DOCX, Image OCR, URL, Google Drive, Pasted Text)
  app.post(
    '/api/merit/convert',
    meritUpload.single('file'),
    async (req: Request, res: Response) => {
      try {
        const caller = await verifyMeritAdminCaller(
          req,
          decodeBase64UrlJson,
          getGooglePublicCerts
        );

        const body = (req.body || {}) as Record<string, unknown>;
        const file = req.file;
        let pageChunks: PageChunkInput[] | undefined;
        if (typeof body.pageChunks === 'string') {
          try {
            const parsed = JSON.parse(body.pageChunks) as unknown;
            if (Array.isArray(parsed)) pageChunks = parsed as PageChunkInput[];
          } catch {
            pageChunks = undefined;
          }
        } else if (Array.isArray(body.pageChunks)) {
          pageChunks = body.pageChunks as PageChunkInput[];
        }

        let fileBuffer = file?.buffer;
        if (!fileBuffer && typeof body.base64Data === 'string' && body.base64Data.trim()) {
          fileBuffer = Buffer.from(body.base64Data.trim(), 'base64');
          if (fileBuffer.length > 25 * 1024 * 1024) {
            res.status(400).json({ error: 'Uploaded file exceeds the 25 MB size limit.' });
            return;
          }
        }

        const ai = getGeminiClient();
        const result = await runMeritConversionPipeline(
          {
            sourceType:
              typeof body.sourceType === 'string'
                ? (body.sourceType as Parameters<typeof runMeritConversionPipeline>[0]['sourceType'])
                : undefined,
            url: typeof body.url === 'string' ? body.url : undefined,
            pastedText: typeof body.pastedText === 'string' ? body.pastedText : undefined,
            filename:
              file?.originalname ||
              (typeof body.filename === 'string' ? body.filename : undefined),
            mimeType:
              file?.mimetype ||
              (typeof body.mimeType === 'string' ? body.mimeType : undefined),
            fileBuffer,
            pageChunks,
            titleHint: typeof body.titleHint === 'string' ? body.titleHint : undefined,
            institutionHint:
              typeof body.institutionHint === 'string' ? body.institutionHint : undefined,
            sessionHint: typeof body.sessionHint === 'string' ? body.sessionHint : undefined,
            listId: typeof body.listId === 'string' ? body.listId : undefined,
            userId: caller.uid,
          },
          ai,
          assertSafeExternalUrl
        );

        res.json(result);
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
        if (statusCode === 401 || statusCode === 403) {
          res.status(statusCode).json({
            error: error instanceof Error ? error.message : 'Unauthorized merit list request.',
          });
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Could not convert merit list source.';
        res.status(400).json({ error: message });
      }
    }
  );

  // Inbuilt Owner AI Studio Live App Updater (natural-language prompt -> persisted AppStudioConfig patch)
  app.post('/api/ai/app-studio-update', async (req: Request, res: Response) => {
    try {
      await verifyOwnerFirebaseToken(req);

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
        return;
      }

      const promptText =
        typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 2500) : '';
      if (!promptText) {
        res.status(400).json({ error: 'Please enter a prompt describing what to update in the app.' });
        return;
      }

      const currentConfig =
        req.body?.currentConfig && typeof req.body.currentConfig === 'object'
          ? JSON.stringify(req.body.currentConfig).slice(0, 8000)
          : '{}';

      const allowedBannerTabs = new Set([
        'library',
        'exams',
        'practice',
        'videos',
        'announcements',
        'merit-search',
        'ai-tutor',
        'spoken-english',
        'voice-lectures',
        'study-hub',
        'community',
        'flashcards',
        'mistakes',
        'doubts',
        'weakness',
        'contribute',
        'leaderboard',
        'browser',
        'profile',
      ]);

      const studioPrompt = [
        `You are the Inbuilt Google AI Studio App Updater embedded inside the Owner Panel of Haseeb's Digital Library (MDCAT BLAZE).`,
        `The Super Owner (Muhammad Haseeb) wants to modify the live student portal configuration using natural language.`,
        `LANGUAGE SUPPORT: Understand English, Hindi (Devanagari / हिंदी), Hinglish / Roman Hindi, Urdu, and Roman Urdu fluently. Write student-facing banner/hero text in the language requested by the Owner (or clear English if unspecified).`,
        `Available shortcut IDs on the homepage: ["merit-search","library","videos","announcements","exams","practice","flashcards","mistakes","doubts","weakness","ai-tutor","spoken-english","voice-lectures","study-hub","community","shorts","contribute","leaderboard","browser","profile","whatsapp","support"]`,
        `NOTICE BANNER ACTION RULES (CRITICAL — NEVER default to "merit-search" unless merit lists/search are explicitly requested):`,
        `- If the Owner provides an external URL (http:// or https://) for a test link, Google Form, PDF, or site: set noticeBannerActionType="url", noticeBannerTargetUrl to that exact URL, noticeBannerActionLabel to a short label (e.g. "Open Test Link", "Open Link"), and noticeBannerTargetTab="".`,
        `- If the Owner asks for a test, mock exam, quiz, or exam schedule banner (without external URL): set noticeBannerActionType="portal", noticeBannerTargetTab="exams" (or "practice" for quick drills), and noticeBannerActionLabel="Open Mock Exams" (or "Open Practice").`,
        `- If the Owner asks for a book, PDF, study notes, past paper, or library banner: set noticeBannerActionType="portal", noticeBannerTargetTab="library", and noticeBannerActionLabel="Open Library".`,
        `- If the Owner asks for video lectures: set noticeBannerActionType="portal", noticeBannerTargetTab="videos", noticeBannerActionLabel="Open Video Lectures".`,
        `- If the Owner asks for live voice lectures: set noticeBannerActionType="portal", noticeBannerTargetTab="voice-lectures", noticeBannerActionLabel="Open Voice Lectures".`,
        `- If the Owner asks for spoken English practice: set noticeBannerActionType="portal", noticeBannerTargetTab="spoken-english", noticeBannerActionLabel="Open Spoken English".`,
        `- If the Owner asks for flashcards/mistakes/doubts/weakness: set noticeBannerActionType="portal" with noticeBannerTargetTab="flashcards"|"mistakes"|"doubts"|"weakness".`,
        `- If the Owner asks for general announcements: set noticeBannerActionType="portal", noticeBannerTargetTab="announcements", noticeBannerActionLabel="View Announcements".`,
        `- ONLY if the Owner explicitly asks about Merit List / Smart Merit Search / Admission List / Result Lookup: set noticeBannerActionType="portal", noticeBannerTargetTab="merit-search", noticeBannerActionLabel="Open Smart Merit Search".`,
        `- If the Owner just wants a plain notice/message banner without any redirect button (or explicitly says no button): set noticeBannerActionType="none", noticeBannerActionLabel="", noticeBannerTargetTab="", noticeBannerTargetUrl="".`,
        `- PRESERVATION RULE: Only change the fields the Owner asked to update; preserve all other fields from Current live configuration untouched.`,
        `Current live configuration:\n${currentConfig}`,
        `Owner update prompt:\n"${promptText}"`,
        `Keep heroBadge <= 120 chars, heroTitle <= 160 chars, heroSubtitle <= 500 chars, noticeBannerText <= 300 chars, noticeBannerActionLabel <= 60 chars, smartMeritTagline <= 200 chars, whatsappShareIntro <= 400 chars.`,
      ].join('\n\n');

      let aiResp;
      let lastErr: unknown = null;
      for (const modelName of [GEMINI_MODEL, GEMINI_FALLBACK_MODEL]) {
        try {
          aiResp = await ai.models.generateContent({
            model: modelName,
            contents: studioPrompt,
            config: {
              ...(modelName === GEMINI_MODEL
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  summary: { type: Type.STRING },
                  heroBadge: { type: Type.STRING },
                  heroTitle: { type: Type.STRING },
                  heroSubtitle: { type: Type.STRING },
                  noticeBannerEnabled: { type: Type.BOOLEAN },
                  noticeBannerText: { type: Type.STRING },
                  noticeBannerActionType: { type: Type.STRING },
                  noticeBannerActionLabel: { type: Type.STRING },
                  noticeBannerTargetTab: { type: Type.STRING },
                  noticeBannerTargetUrl: { type: Type.STRING },
                  smartMeritTagline: { type: Type.STRING },
                  whatsappShareIntro: { type: Type.STRING },
                  enabledShortcuts: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: [
                  'summary',
                  'heroBadge',
                  'heroTitle',
                  'heroSubtitle',
                  'noticeBannerEnabled',
                  'noticeBannerText',
                  'noticeBannerActionType',
                  'noticeBannerActionLabel',
                  'noticeBannerTargetTab',
                  'noticeBannerTargetUrl',
                  'smartMeritTagline',
                  'whatsappShareIntro',
                  'enabledShortcuts',
                ],
              },
            },
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const details = parseGeminiErrorDetails(err);
          if (details.isAuthOrKeyError) break;
        }
      }

      const prevCfg =
        req.body?.currentConfig && typeof req.body.currentConfig === 'object'
          ? (req.body.currentConfig as Record<string, unknown>)
          : {};

      const buildFallbackPatch = () => {
        const lower = promptText.toLowerCase();
        const urlMatch = promptText.match(/https?:\/\/[^\s"'<>]+/i);
        const turnOffBanner =
          /\b(off|disable|hide|remove|band|hatao|band\s+karo)\b/i.test(lower) &&
          /\b(banner|notice|alert)\b/i.test(lower);
        const mentionsBanner = /\b(banner|notice|alert|notification|suchna)\b/i.test(lower);
        const mentionsMerit = /\b(merit|uhs\s+list|admission\s+list|selection\s+list)\b/i.test(lower);
        const mentionsBook = /\b(book|library|notes|pdf|kitab|kitabein)\b/i.test(lower);
        const mentionsExam = /\b(test|exam|mock|quiz|pariksha|schedule)\b/i.test(lower);

        let actionType: 'none' | 'portal' | 'url' =
          prevCfg.noticeBannerActionType === 'url' || prevCfg.noticeBannerActionType === 'portal'
            ? (prevCfg.noticeBannerActionType as 'portal' | 'url')
            : 'none';
        let targetTab = String(prevCfg.noticeBannerTargetTab || '');
        let targetUrl = String(prevCfg.noticeBannerTargetUrl || '');
        let actionLabel = String(prevCfg.noticeBannerActionLabel || '');

        if (urlMatch) {
          actionType = 'url';
          targetUrl = urlMatch[0];
          targetTab = '';
          actionLabel = mentionsExam ? 'Open Test Link' : 'Open Link';
        } else if (mentionsExam) {
          actionType = 'portal';
          targetTab = 'exams';
          targetUrl = '';
          actionLabel = 'Open Mock Exams';
        } else if (mentionsBook) {
          actionType = 'portal';
          targetTab = 'library';
          targetUrl = '';
          actionLabel = 'Open Library';
        } else if (mentionsMerit) {
          actionType = 'portal';
          targetTab = 'merit-search';
          targetUrl = '';
          actionLabel = 'Open Smart Merit Search';
        }

        return {
          summary: 'Applied update locally based on Owner instructions.',
          patch: {
            heroBadge: String(prevCfg.heroBadge || '').slice(0, 120),
            heroTitle: String(prevCfg.heroTitle || '').slice(0, 160),
            heroSubtitle: String(prevCfg.heroSubtitle || '').slice(0, 500),
            noticeBannerEnabled: turnOffBanner
              ? false
              : mentionsBanner
                ? true
                : Boolean(prevCfg.noticeBannerEnabled),
            noticeBannerText: turnOffBanner
              ? ''
              : mentionsBanner
                ? promptText.slice(0, 260)
                : String(prevCfg.noticeBannerText || '').slice(0, 300),
            noticeBannerActionType: actionType,
            noticeBannerActionLabel: actionType === 'none' ? '' : actionLabel.slice(0, 60),
            noticeBannerTargetTab: actionType === 'portal' ? targetTab : '',
            noticeBannerTargetUrl: actionType === 'url' ? targetUrl : '',
            smartMeritTagline: String(prevCfg.smartMeritTagline || '').slice(0, 200),
            whatsappShareIntro: String(prevCfg.whatsappShareIntro || '').slice(0, 400),
            enabledShortcuts: Array.isArray(prevCfg.enabledShortcuts)
              ? prevCfg.enabledShortcuts.filter((x): x is string => typeof x === 'string').slice(0, 40)
              : [],
          },
        };
      };

      if (!aiResp) {
        const details = parseGeminiErrorDetails(lastErr);
        if (details.isAuthOrKeyError) {
          res.status(details.status).json({
            error: `Inbuilt App Studio could not authenticate Gemini: ${details.message.slice(0, 180)}`,
          });
          return;
        }
        res.json(buildFallbackPatch());
        return;
      }

      let parsed: Record<string, unknown> = {};
      try {
        const cleaned = (aiResp.text || '{}')
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();
        parsed = JSON.parse(cleaned || '{}') as Record<string, unknown>;
      } catch {
        res.json(buildFallbackPatch());
        return;
      }

      const rawActionType = String(parsed.noticeBannerActionType || 'none').toLowerCase().trim();
      const rawTargetUrl = String(parsed.noticeBannerTargetUrl || '').trim().slice(0, 1000);
      const rawTargetTab = String(parsed.noticeBannerTargetTab || '').trim().toLowerCase().slice(0, 60);
      const safeUrl = /^https?:\/\//i.test(rawTargetUrl) ? rawTargetUrl : '';
      const safeTab = allowedBannerTabs.has(rawTargetTab) ? rawTargetTab : '';
      let finalActionType: 'none' | 'portal' | 'url' =
        rawActionType === 'url' && safeUrl
          ? 'url'
          : rawActionType === 'portal' && safeTab
            ? 'portal'
            : 'none';

      // Fallback safety: if AI accidentally returned url without valid URL, do not leave broken link
      if (finalActionType === 'url' && !safeUrl) {
        finalActionType = safeTab ? 'portal' : 'none';
      }

      res.json({
        summary: String(parsed.summary || 'Updated live portal configuration.').slice(0, 240),
        patch: {
          heroBadge: String(parsed.heroBadge || prevCfg.heroBadge || '').slice(0, 120),
          heroTitle: String(parsed.heroTitle || prevCfg.heroTitle || '').slice(0, 160),
          heroSubtitle: String(parsed.heroSubtitle || prevCfg.heroSubtitle || '').slice(0, 500),
          noticeBannerEnabled: Boolean(parsed.noticeBannerEnabled),
          noticeBannerText: String(parsed.noticeBannerText || '').slice(0, 300),
          noticeBannerActionType: finalActionType,
          noticeBannerActionLabel:
            finalActionType === 'none'
              ? ''
              : String(parsed.noticeBannerActionLabel || '').trim().slice(0, 60),
          noticeBannerTargetTab: finalActionType === 'portal' ? safeTab : '',
          noticeBannerTargetUrl: finalActionType === 'url' ? safeUrl : '',
          smartMeritTagline: String(
            parsed.smartMeritTagline || prevCfg.smartMeritTagline || ''
          ).slice(0, 200),
          whatsappShareIntro: String(
            parsed.whatsappShareIntro || prevCfg.whatsappShareIntro || ''
          ).slice(0, 400),
          enabledShortcuts:
            Array.isArray(parsed.enabledShortcuts) && parsed.enabledShortcuts.length > 0
              ? parsed.enabledShortcuts
                  .filter((x): x is string => typeof x === 'string')
                  .slice(0, 40)
              : Array.isArray(prevCfg.enabledShortcuts)
                ? prevCfg.enabledShortcuts
                    .filter((x): x is string => typeof x === 'string')
                    .slice(0, 40)
                : [],
        },
      });
    } catch (error) {
      const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
      if (statusCode === 401 || statusCode === 403) {
        res.status(statusCode).json({
          error: error instanceof Error ? error.message : 'Unauthorized Owner request.',
        });
        return;
      }
      const details = parseGeminiErrorDetails(error);
      res.status(details.status).json({ error: details.message });
    }
  });

  const resolveBaseUrl = (req: Request): string => {
    const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (envUrl) return envUrl;
    const proto = req.headers['x-forwarded-proto']?.toString().split(',')[0]?.trim() || req.protocol || 'https';
    const host = req.headers['x-forwarded-host']?.toString().split(',')[0]?.trim() || req.get('host');
    if (host) {
      return `${proto}://${host}`.replace(/^http:\/\/ais-pre-/, 'https://ais-pre-');
    }
    return 'https://ais-pre-5s3mwcjeyh5b43rreynmmt-790018863396.asia-southeast1.run.app';
  };

  app.get('/robots.txt', (req: Request, res: Response) => {
    const baseUrl = resolveBaseUrl(req);
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req: Request, res: Response) => {
    const baseUrl = resolveBaseUrl(req);
    const paths = [
      { loc: '/', changefreq: 'daily', priority: '1.0' },
      { loc: '/#library', changefreq: 'daily', priority: '0.9' },
      { loc: '/#merit-search', changefreq: 'daily', priority: '0.9' },
      { loc: '/#practice', changefreq: 'weekly', priority: '0.8' },
      { loc: '/#ai-tutor', changefreq: 'weekly', priority: '0.8' },
      { loc: '/#announcements', changefreq: 'daily', priority: '0.8' },
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
      .map(
        (p) =>
          `  <url>\n    <loc>${baseUrl}${p.loc}</loc>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority}</priority>\n  </url>`
      )
      .join('\n')}\n</urlset>\n`;
    res.type('application/xml').send(xml);
  });

  app.get('/google5430bc7919f88b51.html', (_req: Request, res: Response) => {
    res.type('text/html').send('google-site-verification: google5430bc7919f88b51.html');
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndexExists = fs.existsSync(path.join(distDir, 'index.html'));
  const isDevLifecycle =
    process.env.npm_lifecycle_event === 'dev' || process.env.DISABLE_HMR === 'true';
  const useProductionStatic =
    process.env.NODE_ENV === 'production' ||
    (distIndexExists && (process.env.npm_lifecycle_event === 'start' || !isDevLifecycle));

  if (!useProductionStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const voiceLectureRooms = new Map<string, { host: WebSocket | null; listeners: Set<WebSocket> }>();

  const broadcastListenerCount = (lectureId: string) => {
    const room = voiceLectureRooms.get(lectureId);
    if (!room) return;
    const payload = JSON.stringify({ type: 'listeners', count: room.listeners.size });
    if (room.host && room.host.readyState === WebSocket.OPEN) {
      room.host.send(payload);
    }
    room.listeners.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    });
  };

  httpServer.on('upgrade', (request, socket, head) => {
    try {
      const reqUrl = new URL(request.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/ws/voice-lectures') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      // Ignore unrelated upgrade attempts
    }
  });

  wss.on('connection', (ws, request) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    const lectureId = (reqUrl.searchParams.get('lectureId') || '').trim();
    const role = reqUrl.searchParams.get('role') === 'host' ? 'host' : 'listener';

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(lectureId)) {
      ws.close(1008, 'Invalid lectureId');
      return;
    }

    let room = voiceLectureRooms.get(lectureId);
    if (!room) {
      room = { host: null, listeners: new Set() };
      voiceLectureRooms.set(lectureId, room);
    }

    if (role === 'host') {
      if (room.host && room.host !== ws && room.host.readyState === WebSocket.OPEN) {
        room.host.close(1000, 'Replaced by newer host stream');
      }
      room.host = ws;
      const streamingPayload = JSON.stringify({ type: 'host_status', streaming: true });
      room.listeners.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.send(streamingPayload);
        }
      });
    } else {
      room.listeners.add(ws);
      ws.send(
        JSON.stringify({
          type: 'host_status',
          streaming: Boolean(room.host && room.host.readyState === WebSocket.OPEN),
        })
      );
    }

    broadcastListenerCount(lectureId);

    ws.on('message', (data, isBinary) => {
      const currentRoom = voiceLectureRooms.get(lectureId);
      if (!currentRoom) return;
      if (role === 'host' && isBinary) {
        currentRoom.listeners.forEach((listener) => {
          if (listener.readyState === WebSocket.OPEN) {
            listener.send(data, { binary: true });
          }
        });
      }
    });

    ws.on('close', () => {
      const currentRoom = voiceLectureRooms.get(lectureId);
      if (!currentRoom) return;
      if (role === 'host' && currentRoom.host === ws) {
        currentRoom.host = null;
        const stopPayload = JSON.stringify({ type: 'host_status', streaming: false });
        currentRoom.listeners.forEach((client) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(stopPayload);
          }
        });
      } else {
        currentRoom.listeners.delete(ws);
      }

      if (!currentRoom.host && currentRoom.listeners.size === 0) {
        voiceLectureRooms.delete(lectureId);
      } else {
        broadcastListenerCount(lectureId);
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Haseeb's Digital Library server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
