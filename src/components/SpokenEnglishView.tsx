import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  CheckCircle2,
  Languages,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import { requestSpokenEnglishTurn } from '../lib/callAndLectureService';
import type { SpokenEnglishTurnResult } from '../types/library';

interface SpokenEnglishViewProps {
  onBack: () => void;
}

interface SpokenTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  feedback?: SpokenEnglishTurnResult;
}

const SCENARIOS = [
  'Daily Fluent Conversation',
  'MDCAT Interview & Medical Viva',
  'Medical Case Presentation',
  'Grammar & Pronunciation Clinic',
  'Confident Public Speaking',
] as const;

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function SpokenEnglishView({ onBack }: SpokenEnglishViewProps) {
  const { profile } = useAuth();
  const { preferences, updatePreferences } = useNotifications();
  const { showToast } = useToast();

  const [scenario, setScenario] = useState<string>(SCENARIOS[0]);
  const [difficulty, setDifficulty] = useState<'Beginner' | 'Intermediate' | 'Advanced'>('Intermediate');
  const [autoSpeakAi, setAutoSpeakAi] = useState(true);
  const [inputText, setInputText] = useState('');
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [turns, setTurns] = useState<SpokenTurn[]>([]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore synthesis unavailability
    }
  };

  const handleSubmitText = async (overrideText?: string) => {
    const clean = (overrideText ?? inputText).trim();
    if (!clean || sending) return;

    const userTurn: SpokenTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const nextHistory = [...turns, userTurn];
    setTurns(nextHistory);
    setInputText('');
    setSending(true);

    try {
      const result = await requestSpokenEnglishTurn({
        message: clean,
        scenario,
        difficulty,
        studentName: profile?.fullName || 'Student',
        history: nextHistory.slice(-10).map((t) => ({ role: t.role, text: t.text })),
      });

      const assistantText = `${result.replyText} ${result.followUpQuestion}`.trim();
      const aiTurn: SpokenTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: assistantText,
        feedback: result,
      };
      setTurns((prev) => [...prev, aiTurn]);
      if (autoSpeakAi) {
        speakText(assistantText);
      }
    } catch (err) {
      showToast(
        'Spoken English Coach error',
        'error',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setSending(false);
    }
  };

  const toggleVoiceMic = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRecCtor = (
      window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      }
    ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
        }
      ).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      showToast(
        'Voice input unsupported in this browser',
        'info',
        'Type your English sentence below and Gemini will still coach and speak back!'
      );
      return;
    }

    try {
      const rec = new SpeechRecCtor();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          setInputText(transcript);
          void handleSubmitText(transcript);
        }
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-emerald-950/15 bg-white px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-50"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoSpeakAi((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {autoSpeakAi ? <Volume2 className="w-4 h-4 text-emerald-700" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
            {autoSpeakAi ? 'AI Voice ON' : 'AI Voice OFF'}
          </button>
          <button
            type="button"
            onClick={() => setTurns([])}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Session
          </button>
        </div>
      </div>

      {/* Hero + Daily Spoken English Independent Notification Opt-In */}
      <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-800 text-white p-6 shadow-md space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
              <Languages className="w-4 h-4" />
              Built-In Gemini Spoken English System
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold">
              Speak Fluent English &amp; Master Your Medical Viva
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/85 max-w-2xl">
              Practice speaking or writing in English anytime. Gemini corrects grammar gently, upgrades your vocabulary, scores fluency, and speaks back naturally.
            </p>
          </div>

          <div className="rounded-2xl border border-white/20 bg-white/10 p-4 space-y-2.5 min-w-[260px]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Bell className="w-4 h-4 text-amber-300" />
                Daily Practice Reminder
              </div>
              <button
                type="button"
                onClick={() =>
                  updatePreferences({
                    spokenEnglishDailyEnabled: !preferences.spokenEnglishDailyEnabled,
                  })
                }
                className={`rounded-xl px-3 py-1 text-xs font-bold transition-colors ${
                  preferences.spokenEnglishDailyEnabled
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {preferences.spokenEnglishDailyEnabled ? 'Enabled' : 'Off (Optional)'}
              </button>
            </div>
            <p className="text-[11px] text-emerald-100/80">
              Your personal choice: receive a daily English reminder whether you join a session or not.
            </p>
            {preferences.spokenEnglishDailyEnabled && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <label htmlFor="spoken-reminder-time" className="text-[11px] font-semibold text-emerald-100">
                  Daily Time:
                </label>
                <input
                  id="spoken-reminder-time"
                  type="time"
                  value={preferences.spokenEnglishReminderTime || '19:00'}
                  onChange={(e) => updatePreferences({ spokenEnglishReminderTime: e.target.value })}
                  className="rounded-lg border border-white/25 bg-emerald-950 px-2.5 py-1 text-xs font-mono-tabular text-white"
                />
              </div>
            )}
          </div>
        </div>

        {/* Scenario & Level Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-emerald-200 mb-1">
              Practice Scenario
            </label>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-white/20 bg-emerald-950 px-3 py-2 text-xs sm:text-sm font-semibold text-white"
            >
              {SCENARIOS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-emerald-200 mb-1">
              Proficiency Level
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'Beginner' | 'Intermediate' | 'Advanced')}
              className="w-full min-h-[42px] rounded-xl border border-white/20 bg-emerald-950 px-3 py-2 text-xs sm:text-sm font-semibold text-white"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
        </div>
      </section>

      {/* Interactive Conversation & Instant Feedback Cards */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
        {turns.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <Sparkles className="w-9 h-9 text-emerald-700 mx-auto" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Tap the Microphone or Type a Sentence to Begin
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Try saying: &ldquo;Hello, I am preparing for MDCAT and I want to improve my English confidence for medical college interviews.&rdquo;
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {[
                'Why do I want to become a doctor?',
                'Explain human heart circulation in simple English.',
                'Let us practice daily small talk politely.',
              ].map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => void handleSubmitText(starter)}
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 max-h-[480px] overflow-y-auto pr-1">
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`rounded-2xl p-4 ${
                  turn.role === 'user'
                    ? 'bg-emerald-50 border border-emerald-200 ml-6'
                    : 'bg-slate-50 border border-slate-200 mr-6 space-y-3'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    {turn.role === 'user' ? profile?.fullName || 'You' : 'Gemini Spoken Coach'}
                  </span>
                  {turn.feedback && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-800 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      Fluency {turn.feedback.fluencyScore}/100
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-900 mt-1">{turn.text}</p>

                {turn.feedback && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                      <p className="text-[10px] font-bold uppercase text-emerald-800 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Polished Phrasing
                      </p>
                      <p className="text-xs text-slate-700 mt-1">{turn.feedback.correctedUserSentence}</p>
                    </div>
                    <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                      <p className="text-[10px] font-bold uppercase text-amber-800 flex items-center gap-1">
                        <BookOpen className="w-3 h-3" /> Grammar Tip
                      </p>
                      <p className="text-xs text-slate-700 mt-1">{turn.feedback.grammarTip}</p>
                    </div>
                    <div className="rounded-xl bg-white border border-slate-200 p-2.5">
                      <p className="text-[10px] font-bold uppercase text-sky-800">
                        Vocabulary Upgrade
                      </p>
                      <p className="text-xs text-slate-700 mt-1">{turn.feedback.vocabularyUpgrade}</p>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmitText();
          }}
          className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100"
        >
          <button
            type="button"
            onClick={toggleVoiceMic}
            aria-label={listening ? 'Stop voice recognition' : 'Speak in English'}
            className={`min-h-[46px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              listening
                ? 'bg-rose-600 text-white animate-pulse'
                : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {listening ? 'Listening...' : 'Speak'}
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Or type your English sentence here..."
            className="flex-1 min-w-[200px] min-h-[46px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          />

          <button
            type="submit"
            disabled={sending || !inputText.trim()}
            className="min-h-[46px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Coaching...' : 'Send'}
          </button>
        </form>
      </section>
    </main>
  );
}
