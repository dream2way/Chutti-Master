'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BookOpen,
  ImagePlus,
  Lock,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ClassLevel, Medium, SourceCitation, TutorMode, UserRole } from '@/types/domain';
import { aiPromptSchema } from '@/lib/validation/schemas';
import {
  createAudioClipRecorder,
  getSpeechRecognitionConstructor,
  getSpeechVoiceCapabilities,
  playAudioSpeechWithFallback,
  stopBrowserSpeech,
  transcribeAudioClip,
  type AudioClipRecorder,
  type SpeechRecognitionInstance,
  type SpeechVoiceCapabilities,
} from '@/lib/voice/browser-speech';
import type { TutorMessage } from '@/modules/ai-teacher/tutor';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { ModalDialog } from '@/components/ui/Dialog';
import { Alert } from '@/components/ui/Feedback';
import { SelectField, TextareaField, TextField } from '@/components/ui/Input';

const MODES: { id: TutorMode; icon: string; title: string; subtitle: string }[] = [
  { id: 'simple', icon: '💬', title: 'Simple explanation', subtitle: 'Understand concepts step by step' },
  { id: 'slow', icon: '🐢', title: 'Slow Learning Mode', subtitle: 'Smaller steps and easier examples' },
  { id: 'hint_first', icon: '💡', title: 'Hint-first guidance', subtitle: 'Try with clues before seeing answers' },
  { id: 'practice', icon: '📝', title: 'Practice ladder', subtitle: 'Easy → Medium → Advanced' },
];

interface ChatEntry extends TutorMessage {
  mediaId?: string;
  visualDiagramHint?: string;
  spokenSummary?: string;
  outOfGradeScope?: boolean;
  awaitingExplanationPrompt?: boolean;
  highlightedAnswers?: string[];
  detectedSubject?: string;
}

function renderHighlightedText(content: string) {
  const parts = content.split(/(==[^=\n]{1,160}==)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('==') && part.endsWith('==') && part.length > 4) {
      return (
        <mark
          key={idx}
          className="rounded-md bg-amber-200/90 px-1.5 py-0.5 font-extrabold text-slate-900 dark:bg-amber-400/25 dark:text-amber-200"
        >
          {part.slice(2, -2)}
        </mark>
      );
    }
    return part;
  });
}

interface EligibleSubjectOption {
  id: string;
  name: string;
}

interface StudentGradeContext {
  fullName: string;
  classLevel: ClassLevel;
  medium: Medium;
  boardCode: string;
  academicYear: string;
  scopeNotice: string;
  subjects: EligibleSubjectOption[];
}

interface SavedConversationTurn {
  id: string;
  subject: string;
  mode: TutorMode;
  question: string;
  replyText: string;
  tamilPart?: string;
  citations: SourceCitation[];
}

export default function AITeacherPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [isStudentAuthenticated, setIsStudentAuthenticated] = useState(false);
  const [gradeContext, setGradeContext] = useState<StudentGradeContext | null>(null);

  const [question, setQuestion] = useState('');
  const [mode, setMode] = useState<TutorMode>('simple');
  const [subject, setSubject] = useState('auto');
  const [activeChapter, setActiveChapter] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalKind, setModalKind] = useState<'voice' | 'photo' | null>(null);

  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'ta-IN'>('ta-IN');
  const voiceLangRef = useRef<'en-IN' | 'ta-IN'>('ta-IN');
  const [teachingAudioLang, setTeachingAudioLang] = useState<'ta-IN' | 'both' | 'en-IN'>('ta-IN');
  const [preferredVoiceName, setPreferredVoiceName] = useState('');
  const [autoSpeakTeaching, setAutoSpeakTeaching] = useState(true);
  const [slowVoicePace, setSlowVoicePace] = useState(false);
  const [listeningTarget, setListeningTarget] = useState<'chat' | 'modal' | null>(null);
  const [voiceStatusNote, setVoiceStatusNote] = useState<string | null>(null);
  const sttModelNameRef = useRef('browser_stt');

  const updateVoiceLang = useCallback((nextLang: 'en-IN' | 'ta-IN') => {
    voiceLangRef.current = nextLang;
    setVoiceLang(nextLang);
    if (mediaRecorderRef.current) {
      setVoiceStatusNote(
        `Recording audio (${nextLang})... Release mic button to send.`,
      );
    }
  }, []);

  const applySubjectLanguageDefaults = useCallback(
    (nextSubject: string, medium?: string) => {
      if (nextSubject.trim().toLowerCase() === 'english') {
        updateVoiceLang('en-IN');
        setTeachingAudioLang('en-IN');
      } else if (medium === 'tamil') {
        updateVoiceLang('ta-IN');
        setTeachingAudioLang('ta-IN');
      } else if (medium === 'english') {
        updateVoiceLang('en-IN');
        setTeachingAudioLang('en-IN');
      }
    },
    [updateVoiceLang],
  );

  const [voiceCaps, setVoiceCaps] = useState<SpeechVoiceCapabilities | null>(null);
  const [serverSttAvailable, setServerSttAvailable] = useState(false);
  const [sttModelName, setSttModelName] = useState('browser_stt');
  const [serverTtsAvailable, setServerTtsAvailable] = useState(false);
  const [ttsProviderName, setTtsProviderName] = useState('browser_tts');
  const [transcribing, setTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);

  const [photoFileName, setPhotoFileName] = useState('');
  const [photoMimeType, setPhotoMimeType] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [photoBase64, setPhotoBase64] = useState('');
  const [photoNote, setPhotoNote] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<AudioClipRecorder | null>(null);
  const recorderPendingRef = useRef(false);
  const holdActiveRef = useRef<'chat' | 'modal' | null>(null);
  const holdStartedAtRef = useRef<number>(0);
  const browserTranscriptRef = useRef<string>('');
  const mountedRef = useRef(true);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'bot',
      text: 'Welcome! Ask any question from your grade syllabus — I will give you the direct answer first and ask if you need a step-by-step explanation.',
      spokenSummary:
        'Welcome! Ask any question from your grade syllabus. I will give you the answer first and ask if you need an explanation.',
      tamilPart:
        'வணக்கம்! 😊 உங்கள் வகுப்புப் பாடத்திட்டத்தில் உள்ள கேள்விகளைக் கேளுங்கள் — முதலில் நேரடி விடையைச் சொல்லி, விளக்கம் தேவையா என்று கேட்பேன்.',
    },
  ]);

  const stopSpeaking = useCallback(() => {
    stopBrowserSpeech();
    setIsSpeaking(false);
  }, []);

  const speakTeachingReply = useCallback(
    async (
      englishText?: string,
      tamilText?: string,
      overrideLang?: 'ta-IN' | 'both' | 'en-IN',
    ) => {
      const targetLang = overrideLang ?? teachingAudioLang;
      const rate = slowVoicePace || mode === 'slow' ? 0.82 : 0.94;
      const slow = slowVoicePace || mode === 'slow';

      const segments: Array<{ text?: string; lang: 'en-IN' | 'ta-IN' }> = [];
      const cleanTamil = tamilText?.trim() ?? '';
      const cleanEnglish = englishText?.trim() ?? '';
      if (targetLang === 'ta-IN') {
        if (cleanTamil) {
          segments.push({ text: cleanTamil, lang: 'ta-IN' });
        } else if (cleanEnglish) {
          segments.push({ text: cleanEnglish, lang: 'en-IN' });
        }
      } else if (targetLang === 'en-IN') {
        if (cleanEnglish) {
          segments.push({ text: cleanEnglish, lang: 'en-IN' });
        }
      } else {
        if (cleanTamil) {
          segments.push({ text: cleanTamil, lang: 'ta-IN' });
        }
        if (cleanEnglish && cleanEnglish !== cleanTamil) {
          segments.push({ text: cleanEnglish, lang: 'en-IN' });
        }
      }

      const result = await playAudioSpeechWithFallback(segments, {
        rate,
        slow,
        preferredVoiceName: preferredVoiceName || undefined,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      });

      if (result.autoplayBlocked) {
        setVoiceStatusNote(
          'Browser blocked automatic audio playback. Click "தமிழில் கேள்" or "Listen" below to play Tamil teacher audio.',
        );
      } else if (result.missingTamilVoice) {
        setVoiceStatusNote(
          serverTtsAvailable
            ? 'Tamil cloud audio reached a temporary limit and this browser has no local Tamil (ta-IN) voice. Open in Microsoft Edge for built-in Natural Tamil voices (Pallavi/Valluvar) or try again shortly.'
            : 'Your current browser has no Tamil (ta-IN) voice installed. Open this page in Microsoft Edge for free built-in Natural Tamil voices (Pallavi/Valluvar), install Tamil speech in Windows Settings, or enable server Tamil TTS.',
        );
      }
    },
    [mode, preferredVoiceName, serverTtsAvailable, slowVoicePace, teachingAudioLang],
  );

  useEffect(() => {
    setSpeechSupported(Boolean(getSpeechRecognitionConstructor()));
    void getSpeechVoiceCapabilities().then((caps) => {
      setVoiceCaps(caps);
      if (caps.englishVoiceName) {
        setPreferredVoiceName((prev) => prev || caps.englishVoiceName || '');
      }
    });
    let active = true;

    async function loadStudentGate() {
      try {
        const sessionRes = await fetch('/api/v1/auth/session', { cache: 'no-store' });
        const sessionJson = (await sessionRes.json()) as {
          ok?: boolean;
          data?: {
            authenticated: boolean;
            user: { fullName: string; roles: UserRole[] } | null;
          };
        };

        if (!active) return;
        const user = sessionJson.data?.user;
        if (!sessionJson.data?.authenticated || !user || !user.roles.includes('student')) {
          setIsStudentAuthenticated(false);
          setAuthLoading(false);
          return;
        }

        const [eligibleRes, historyRes, sttRes, ttsRes] = await Promise.all([
          fetch('/api/v1/curriculum/eligible', { cache: 'no-store' }),
          fetch('/api/v1/ai/conversations', { cache: 'no-store' }),
          fetch('/api/v1/ai/stt', { cache: 'no-store' }),
          fetch('/api/v1/ai/tts', { cache: 'no-store' }),
        ]);

        const eligibleJson = (await eligibleRes.json()) as {
          ok?: boolean;
          data?: {
            profile: {
              boardCode: string;
              academicYear: string;
              classLevel: ClassLevel;
              medium: Medium;
            };
            scopeNotice: string;
            subjects: EligibleSubjectOption[];
          };
        };

        const historyJson = historyRes.ok
          ? ((await historyRes.json()) as {
              ok?: boolean;
              data?: { turns?: SavedConversationTurn[] };
            })
          : null;

        const sttJson = sttRes.ok
          ? ((await sttRes.json()) as {
              ok?: boolean;
              data?: { serverSttAvailable?: boolean; model?: string };
            })
          : null;

        const ttsJson = ttsRes.ok
          ? ((await ttsRes.json()) as {
              ok?: boolean;
              data?: { serverTtsAvailable?: boolean; provider?: string };
            })
          : null;

        if (!active) return;
        setIsStudentAuthenticated(true);
        if (sttJson?.ok && sttJson.data?.serverSttAvailable) {
          setServerSttAvailable(true);
          if (sttJson.data.model) {
            sttModelNameRef.current = sttJson.data.model;
            setSttModelName(sttJson.data.model);
          }
        }
        if (ttsJson?.ok && ttsJson.data?.serverTtsAvailable) {
          setServerTtsAvailable(true);
          if (ttsJson.data.provider) setTtsProviderName(ttsJson.data.provider);
        }

        const params =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const requestedSubject = params?.get('subject')?.trim() ?? '';
        const requestedChapter = params?.get('chapter')?.trim() ?? '';

        if (eligibleRes.ok && eligibleJson.ok && eligibleJson.data) {
          const { profile, scopeNotice, subjects } = eligibleJson.data;
          setGradeContext({
            fullName: user.fullName,
            classLevel: profile.classLevel,
            medium: profile.medium,
            boardCode: profile.boardCode,
            academicYear: profile.academicYear,
            scopeNotice,
            subjects,
          });
          const matchedSubject = subjects.find(
            (s) => s.name.toLowerCase() === requestedSubject.toLowerCase(),
          );
          const selectedSubjectName = matchedSubject?.name ?? 'auto';
          setSubject(selectedSubjectName);
          if (requestedChapter) {
            setActiveChapter(requestedChapter);
            setQuestion(`Explain key concepts from chapter: ${requestedChapter}`);
          }
          applySubjectLanguageDefaults(selectedSubjectName, profile.medium);
        }

        const savedTurns = historyJson?.ok ? historyJson.data?.turns : undefined;
        if (savedTurns && savedTurns.length > 0) {
          const restored: ChatEntry[] = [];
          for (const turn of [...savedTurns].reverse()) {
            restored.push({
              id: `saved-u-${turn.id}`,
              role: 'user',
              text: turn.question,
            });
            restored.push({
              id: `saved-b-${turn.id}`,
              role: 'bot',
              modeUsed: turn.mode,
              text: turn.replyText,
              spokenSummary: turn.replyText,
              tamilPart: turn.tamilPart,
              citations: turn.citations,
            });
          }
          setMessages((prev) => [prev[0], ...restored]);
        }
      } catch {
        if (active) {
          setIsStudentAuthenticated(false);
        }
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    }

    mountedRef.current = true;
    void loadStudentGate();

    return () => {
      active = false;
      mountedRef.current = false;
      recognitionRef.current?.stop();
      mediaRecorderRef.current?.cancel();
      stopSpeaking();
    };
  }, [applySubjectLanguageDefaults, stopSpeaking]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending]);

  function stopVoiceRecognition() {
    holdActiveRef.current = null;
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    mediaRecorderRef.current?.cancel();
    mediaRecorderRef.current = null;
    setListeningTarget(null);
  }

  async function stopAndTranscribeServerClip(target: 'chat' | 'modal', autoSend = false) {
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    setListeningTarget(null);
    if (!recorder) return;

    setError(null);
    setTranscribing(true);
    setVoiceStatusNote(
      autoSend ? 'Transcribing & sending your voice question...' : `Transcribing voice with ${sttModelName}...`,
    );
    try {
      const blob = await recorder.stop();
      if (!blob || blob.size === 0) {
        const emptyMsg =
          'No microphone audio was captured. Check that your browser mic permission is allowed and your mic is not muted.';
        if (target === 'modal') {
          setModalError(emptyMsg);
        } else {
          setVoiceStatusNote(emptyMsg);
        }
        return;
      }
      const result = await transcribeAudioClip(blob, voiceLangRef.current);
      if (result.transcript) {
        if (target === 'modal') {
          setVoiceTranscript(result.transcript);
          setVoiceStatusNote('Transcribed cleanly. Review or press Ask & Listen.');
        } else if (autoSend) {
          setVoiceStatusNote(null);
          await sendTeacherQuestion(result.transcript, true);
        } else {
          setQuestion(result.transcript);
          setVoiceStatusNote('Transcribed cleanly. Review or press Send.');
        }
      } else {
        const noSpeechMsg = 'No speech detected. Please speak closer to the microphone and try again.';
        if (target === 'modal') {
          setModalError(noSpeechMsg);
        } else {
          setVoiceStatusNote(noSpeechMsg);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to transcribe audio.';
      if (target === 'modal') {
        setModalError(msg);
      } else {
        setVoiceStatusNote(msg);
      }
    } finally {
      setTranscribing(false);
    }
  }

  function startVoiceRecognition(target: 'chat' | 'modal') {
    if (listeningTarget === target) {
      if (mediaRecorderRef.current) {
        void stopAndTranscribeServerClip(target);
      } else {
        stopVoiceRecognition();
      }
      return;
    }

    if (serverSttAvailable) {
      if (recorderPendingRef.current) return;
      recorderPendingRef.current = true;
      stopSpeaking();
      setModalError(null);
      void createAudioClipRecorder()
        .then((recorder) => {
          recorderPendingRef.current = false;
          if (!mountedRef.current || holdActiveRef.current !== target) {
            recorder.cancel();
            if (mountedRef.current) {
              setListeningTarget(null);
              const holdHint = 'Hold the mic button while speaking, then release to send.';
              if (target === 'modal') {
                setModalError(holdHint);
              } else {
                setVoiceStatusNote(holdHint);
              }
            }
            return;
          }
          mediaRecorderRef.current = recorder;
          setError(null);
          setListeningTarget(target);
          setVoiceStatusNote(
            `Recording audio (${voiceLangRef.current})... Release mic button to send.`,
          );
        })
        .catch((err) => {
          recorderPendingRef.current = false;
          const msg =
            err instanceof Error
              ? err.message
              : 'Microphone access denied. Please allow microphone permissions.';
          if (target === 'modal') {
            setModalError(msg);
          } else {
            setVoiceStatusNote(msg);
          }
        });
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      const msg =
        'Live browser microphone speech recognition is unavailable here. Type or edit your voice question below.';
      if (target === 'modal') {
        setModalError(msg);
      } else {
        setVoiceStatusNote(msg);
        setModalError(null);
        setModalKind('voice');
      }
      return;
    }

    if (listeningTarget === target) {
      stopVoiceRecognition();
      return;
    }

    stopSpeaking();
    recognitionRef.current?.stop();

    const recognition = new RecognitionCtor();
    recognition.lang = voiceLangRef.current;
    recognition.interimResults = true;
    recognition.continuous = true;
    browserTranscriptRef.current = '';

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i += 1) {
        combined += event.results[i][0].transcript;
      }
      const cleaned = combined.trim();
      browserTranscriptRef.current = cleaned;
      if (target === 'modal') {
        setVoiceTranscript(cleaned);
      } else {
        setQuestion(cleaned);
      }
    };

    recognition.onerror = (event) => {
      const msg =
        event.error === 'not-allowed'
          ? 'Microphone permission was denied. Please allow microphone access in your browser or type your question.'
          : `Voice capture stopped (${event.error}). You can try again or type your question.`;
      if (target === 'modal') {
        setModalError(msg);
      } else {
        setVoiceStatusNote(msg);
      }
      holdActiveRef.current = null;
      setListeningTarget(null);
    };

    recognition.onend = () => {
      setListeningTarget(null);
      if (target === 'chat') {
        const spoken = browserTranscriptRef.current.trim();
        browserTranscriptRef.current = '';
        if (spoken.length >= 2) {
          setVoiceStatusNote(null);
          void sendTeacherQuestion(spoken, true);
        }
      }
    };

    recognitionRef.current = recognition;
    setListeningTarget(target);
    setVoiceStatusNote(
      `Listening in ${voiceLangRef.current === 'ta-IN' ? 'Tamil (ta-IN)' : 'English (en-IN)'}... Release mic button to send.`,
    );
    setModalError(null);
    recognition.start();
  }

  function beginHoldToSpeak(target: 'chat' | 'modal') {
    if (sending || transcribing || holdActiveRef.current === target) return;
    holdActiveRef.current = target;
    holdStartedAtRef.current = Date.now();
    browserTranscriptRef.current = '';
    setError(null);
    startVoiceRecognition(target);
  }

  function releaseHoldToSpeak(target: 'chat' | 'modal') {
    if (holdActiveRef.current !== target) return;
    const heldMs = Date.now() - holdStartedAtRef.current;
    holdActiveRef.current = null;

    if (heldMs < 350) {
      stopVoiceRecognition();
      const holdHint = 'Hold the mic button while speaking, then release to send.';
      if (target === 'modal') {
        setModalError(holdHint);
      } else {
        setVoiceStatusNote(holdHint);
      }
      return;
    }

    if (mediaRecorderRef.current) {
      void stopAndTranscribeServerClip(target, target === 'chat');
    } else if (recognitionRef.current) {
      recognitionRef.current.stop();
      setListeningTarget(null);
    }
  }

  function getHoldMicProps(target: 'chat' | 'modal') {
    return {
      onContextMenu: (e: ReactMouseEvent<HTMLButtonElement>) => e.preventDefault(),
      onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        beginHoldToSpeak(target);
      },
      onPointerUp: () => releaseHoldToSpeak(target),
      onPointerCancel: () => releaseHoldToSpeak(target),
      onLostPointerCapture: () => releaseHoldToSpeak(target),
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          beginHoldToSpeak(target);
        }
      },
      onKeyUp: (e: KeyboardEvent<HTMLButtonElement>) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          releaseHoldToSpeak(target);
        }
      },
    };
  }

  async function sendTeacherQuestion(rawQuestion: string, restoreOnError = true) {
    if (sending || !isStudentAuthenticated) return;
    if (
      listeningTarget === 'chat' &&
      mediaRecorderRef.current &&
      rawQuestion.trim().length < 2
    ) {
      await stopAndTranscribeServerClip('chat', true);
      return;
    }
    stopVoiceRecognition();

    const parsed = aiPromptSchema.safeParse({
      question: rawQuestion,
      mode,
      subject,
      chapter: activeChapter ?? undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please enter a valid question.');
      return;
    }

    setError(null);
    setVoiceStatusNote(null);
    const submittedText = parsed.data.question;
    const userMessage: ChatEntry = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: submittedText,
    };
    setMessages((prev) => [...prev, userMessage]);
    if (restoreOnError) {
      setQuestion('');
    }
    setSending(true);

    try {
      const res = await fetch('/api/v1/ai/teacher', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          modeUsed: TutorMode;
          subject?: string;
          replyText: string;
          spokenSummary?: string;
          tamilPart?: string;
          citations: SourceCitation[];
          evidenceNote?: string;
          outOfGradeScope?: boolean;
          awaitingExplanationPrompt?: boolean;
          highlightedAnswers?: string[];
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Unable to get a response from AI Teacher.');
        if (restoreOnError) setQuestion(submittedText);
        setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
        setSending(false);
        return;
      }

      const spoken = json.data.spokenSummary ?? json.data.replyText;
      const detectedSubject =
        json.data.subject && json.data.subject !== 'All Subjects' && json.data.subject !== 'auto'
          ? json.data.subject
          : undefined;
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          role: 'bot',
          modeUsed: json.data!.modeUsed,
          text: json.data!.replyText,
          spokenSummary: spoken,
          tamilPart: json.data!.tamilPart,
          citations: json.data!.citations,
          evidenceNote: json.data!.evidenceNote,
          outOfGradeScope: json.data!.outOfGradeScope,
          awaitingExplanationPrompt: json.data!.awaitingExplanationPrompt,
          highlightedAnswers: json.data!.highlightedAnswers,
          detectedSubject,
        },
      ]);

      if (autoSpeakTeaching) {
        void speakTeachingReply(spoken, json.data.tamilPart);
      }
    } catch {
      setError('Network error while contacting AI Teacher.');
      if (restoreOnError) setQuestion(submittedText);
      setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
    } finally {
      setSending(false);
    }
  }

  async function submitQuestion() {
    await sendTeacherQuestion(question, true);
  }

  async function submitVoiceTurn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isStudentAuthenticated) return;
    stopVoiceRecognition();

    if (voiceTranscript.trim().length < 2) {
      setModalError('Speak or enter at least 2 characters of your spoken question.');
      return;
    }
    setModalError(null);
    setSending(true);

    try {
      const res = await fetch('/api/v1/ai/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          transcript: voiceTranscript.trim(),
          durationSeconds: 10,
          mode,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          transcript: string;
          replyText: string;
          spokenSummary: string;
          tamilPart?: string;
          citations: SourceCitation[];
          evidenceNote?: string;
          outOfGradeScope?: boolean;
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.ok || !json.data) {
        setModalError(json.error?.message || 'Unable to process voice question.');
        setSending(false);
        return;
      }

      setMessages((prev) => [
        ...prev,
        { id: `user-v-${Date.now()}`, role: 'user', text: `🎙️ ${json.data!.transcript}` },
        {
          id: `bot-v-${Date.now()}`,
          role: 'bot',
          text: json.data!.replyText,
          tamilPart: json.data!.tamilPart,
          citations: json.data!.citations,
          evidenceNote: json.data!.evidenceNote,
          spokenSummary: json.data!.spokenSummary,
          outOfGradeScope: json.data!.outOfGradeScope,
        },
      ]);

      void speakTeachingReply(json.data.spokenSummary, json.data.tamilPart);
      setVoiceTranscript('');
      setModalKind(null);
    } catch {
      setModalError('Network error while contacting Voice AI Teacher.');
    } finally {
      setSending(false);
    }
  }

  function handlePhotoFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setModalError('Please choose a PNG, JPEG, or WebP homework photo.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setModalError('Photo must be 5 MB or smaller.');
      return;
    }
    setModalError(null);
    setPhotoFileName(file.name);
    setPhotoMimeType(file.type as 'image/png' | 'image/jpeg' | 'image/webp');

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function submitPhotoHomework(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isStudentAuthenticated) return;
    if (!photoBase64 || !photoFileName) {
      setModalError('Choose a homework photo first.');
      return;
    }
    setModalError(null);
    setSending(true);

    try {
      const res = await fetch('/api/v1/ai/homework', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          mimeType: photoMimeType,
          fileName: photoFileName,
          base64Data: photoBase64,
          promptNote: photoNote.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: {
          mediaId: string;
          extractedQuestion: string;
          stepByStepExplanation: string;
          visualDiagramHint: string;
          citations: SourceCitation[];
          evidenceNote: string;
          outOfGradeScope?: boolean;
        };
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setModalError(json.error?.message || 'Could not process homework photo.');
        setSending(false);
        return;
      }

      setMessages((prev) => [
        ...prev,
        { id: `user-p-${Date.now()}`, role: 'user', text: `📷 ${json.data!.extractedQuestion}` },
        {
          id: `bot-p-${Date.now()}`,
          role: 'bot',
          text: json.data!.stepByStepExplanation,
          spokenSummary: json.data!.stepByStepExplanation,
          visualDiagramHint: json.data!.visualDiagramHint,
          citations: json.data!.citations,
          evidenceNote: json.data!.evidenceNote,
          mediaId: json.data!.mediaId === 'blocked' ? undefined : json.data!.mediaId,
          outOfGradeScope: json.data!.outOfGradeScope,
        },
      ]);

      if (autoSpeakTeaching) {
        void speakTeachingReply(json.data.stepByStepExplanation);
      }
      setPhotoFileName('');
      setPhotoBase64('');
      setPhotoNote('');
      setModalKind(null);
    } catch {
      setModalError('Network error while uploading homework photo.');
    } finally {
      setSending(false);
    }
  }

  async function deleteUploadedMedia(mediaId: string, msgId: string) {
    const res = await fetch(`/api/v1/ai/media/${mediaId}`, { method: 'DELETE' });
    if (res.ok) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, mediaId: undefined, evidenceNote: 'Uploaded media deleted by student.' }
            : m,
        ),
      );
    } else {
      setError('Unable to delete uploaded photo right now.');
    }
  }

  async function clearConversationHistory() {
    stopSpeaking();
    const res = await fetch('/api/v1/ai/conversations', { method: 'DELETE' });
    if (res.ok) {
      setError(null);
      setVoiceStatusNote(null);
      setMessages([
        {
          id: 'welcome-cleared',
          role: 'bot',
          text: 'Conversation history cleared. Ask a fresh question from your grade syllabus whenever you are ready!',
          spokenSummary: 'Conversation history cleared. Ask a fresh question from your grade syllabus.',
          tamilPart:
            'உரையாடல் வரலாறு அழிக்கப்பட்டது. உங்கள் வகுப்புப் பாடத்திட்டத்தில் இருந்து புதிய கேள்வியைக் கேளுங்கள்.',
        },
      ]);
    } else {
      setError('Unable to clear conversation history right now.');
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitQuestion();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      void submitQuestion();
    }
  }

  if (authLoading) {
    return (
      <div className="py-10">
        <Panel title="Verifying student session">
          <p className="text-sm text-[var(--muted)]">
            Checking your student login and loading your enrolled grade syllabus...
          </p>
        </Panel>
      </div>
    );
  }

  if (!isStudentAuthenticated) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Panel title="Student Login Required for AI Teacher">
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--blue-soft)] p-4">
              <Lock className="mt-0.5 shrink-0 text-[var(--blue)]" size={20} aria-hidden="true" />
              <div className="text-sm leading-relaxed">
                <p className="font-bold text-[var(--text)]">
                  AI Teacher only unlocks after student login.
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Once you sign in, your AI Teacher locks strictly to your enrolled grade&apos;s
                  studies (no other grades or non-study knowledge) and enables voice questions and
                  spoken teaching.
                </p>
              </div>
            </div>
            <Link
              href="/login?next=/student/ai-teacher"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--blue)] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:opacity-95"
            >
              Sign in as Student
            </Link>
          </div>
        </Panel>
      </div>
    );
  }

  const gradeBadgeText = gradeContext
    ? gradeContext.classLevel === 'UKG'
      ? 'UKG Only'
      : `Class ${gradeContext.classLevel} Only`
    : 'Grade-Locked';

  const subjectOptions =
    gradeContext?.subjects && gradeContext.subjects.length > 0
      ? gradeContext.subjects
      : [{ id: 'math', name: 'Mathematics' }];
  const isAutoSubjectMode = subject === 'auto';

  return (
    <div>
      <PageHeader
        eyebrow="LOGGED-IN STUDENT · GRADE-LOCKED AI TEACHER"
        title="AI Personal Teacher 🤖"
        description={
          gradeContext
            ? `${gradeContext.fullName} · ${gradeContext.scopeNotice}. Answers are strictly restricted to your enrolled grade studies.`
            : 'Ask doubts via text, voice, or homework photo strictly within your enrolled grade studies.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success">{gradeBadgeText}</Badge>
            <Badge tone="info">Voice Q&amp;A Ready</Badge>
            {isSpeaking ? (
              <Button size="sm" variant="danger" onClick={stopSpeaking}>
                <VolumeX size={14} aria-hidden="true" /> Stop voice
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" onClick={() => void clearConversationHistory()}>
              <Trash2 size={14} aria-hidden="true" /> Clear chat history
            </Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--blue-soft)] px-4 py-3 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
          <ShieldCheck size={16} className="shrink-0 text-[var(--blue)]" aria-hidden="true" />
          <span>
            Grade Boundary Active: AI Teacher teaches <strong>{gradeBadgeText}</strong> studies.
            Questions from other grades or outside general knowledge are blocked.
          </span>
        </div>
        {listeningTarget ? (
          <Badge tone="warning">🎙️ Listening ({voiceLang})</Badge>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Panel title={`Chat with your ${gradeBadgeText} AI teacher`}>
            <div className="flex h-[480px] flex-col">
              <div
                aria-live="polite"
                className="flex flex-1 flex-col gap-3 overflow-y-auto py-2 pr-1"
              >
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'self-end bg-[var(--blue)] text-white'
                        : msg.outOfGradeScope
                          ? 'self-start border border-amber-300 bg-amber-50/80 text-[var(--text)] dark:border-amber-700 dark:bg-amber-950/40'
                          : 'self-start bg-[var(--blue-soft)] text-[var(--text)]'
                    }`}
                  >
                    {msg.detectedSubject ? (
                      <div className="mb-1.5">
                        <Badge tone="info">{msg.detectedSubject}</Badge>
                      </div>
                    ) : null}
                    {msg.highlightedAnswers && msg.highlightedAnswers.length > 0 ? (
                      <div className="mb-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-300/70 bg-amber-100/70 px-2.5 py-1.5 text-xs dark:border-amber-500/40 dark:bg-amber-500/15">
                        <span className="font-bold text-amber-900 dark:text-amber-200">
                          ⭐ Key Answer:
                        </span>
                        {msg.highlightedAnswers.map((ans) => (
                          <span
                            key={ans}
                            className="rounded-md bg-amber-200 px-2 py-0.5 font-extrabold text-slate-950 dark:bg-amber-400/30 dark:text-amber-100"
                          >
                            {ans}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {msg.tamilPart ? (
                      <p lang="ta" className="mb-1.5 whitespace-pre-line font-medium">
                        {renderHighlightedText(msg.tamilPart)}
                      </p>
                    ) : null}
                    {msg.text && msg.text !== msg.tamilPart ? (
                      <p className="whitespace-pre-line">{renderHighlightedText(msg.text)}</p>
                    ) : null}
                    {msg.visualDiagramHint ? (
                      <p className="mt-2 rounded-xl bg-[var(--surface)] px-3 py-2 text-xs text-[var(--muted)]">
                        ✏️ {msg.visualDiagramHint}
                      </p>
                    ) : null}
                    {msg.citations && msg.citations.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[var(--line)] pt-2">
                        {msg.citations.map((c) => (
                          <Badge key={`${c.sourceDocumentId}-${c.pageNumber ?? 0}`} tone="success">
                            {c.textbookTitle} · {c.chapterTitle}
                            {c.pageNumber ? ` (p.${c.pageNumber})` : ''}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                    {msg.evidenceNote ? (
                      <p className="mt-2 border-t border-[var(--line)] pt-1.5 text-[11px] text-[var(--muted)]">
                        {msg.evidenceNote}
                      </p>
                    ) : null}
                    {msg.role === 'bot' ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {msg.awaitingExplanationPrompt ? (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={sending}
                            onClick={() => void sendTeacherQuestion('Yes, explain', false)}
                          >
                            <Sparkles size={13} aria-hidden="true" /> Need explanation · விளக்கம்
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void speakTeachingReply(msg.spokenSummary ?? msg.text, msg.tamilPart)
                          }
                        >
                          <Volume2 size={13} aria-hidden="true" /> Listen
                        </Button>
                        {msg.tamilPart ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              void speakTeachingReply(
                                msg.spokenSummary ?? msg.text,
                                msg.tamilPart,
                                'ta-IN',
                              )
                            }
                          >
                            <Volume2 size={13} aria-hidden="true" /> தமிழில் கேள்
                          </Button>
                        ) : null}
                        {msg.mediaId ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void deleteUploadedMedia(msg.mediaId!, msg.id)}
                          >
                            <Trash2 size={13} aria-hidden="true" /> Delete photo
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
                {sending ? (
                  <div className="self-start rounded-2xl bg-[var(--blue-soft)] px-4 py-3 text-xs text-[var(--muted)]">
                    Checking your {gradeBadgeText} syllabus...
                  </div>
                ) : null}
                <div ref={chatEndRef} />
              </div>

              <form onSubmit={handleFormSubmit} noValidate className="border-t border-[var(--line)] pt-3">
                {error ? (
                  <div className="mb-2 text-xs font-semibold text-[var(--red)]" role="alert">
                    ⚠️ {error}
                  </div>
                ) : null}
                {voiceStatusNote ? (
                  <div className="mb-2 text-xs font-medium text-[var(--blue)]" aria-live="polite">
                    🎙️ {voiceStatusNote}
                  </div>
                ) : null}
                <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                  <label htmlFor="ai-question-input" className="visually-hidden">
                    Type or speak your grade question
                  </label>
                  <input
                    id="ai-question-input"
                    type="text"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={
                      isAutoSubjectMode
                        ? `Ask any ${gradeBadgeText} question (no subject selection needed), or hold mic to speak...`
                        : `Ask a ${gradeBadgeText} ${subject} question, or hold mic to speak...`
                    }
                    className="cm-input flex-1"
                    disabled={sending}
                  />
                  <div className="flex gap-2">
                    <Button
                      variant={listeningTarget === 'chat' ? 'danger' : 'secondary'}
                      className="select-none touch-none"
                      aria-label={
                        listeningTarget === 'chat'
                          ? 'Release to send voice question'
                          : 'Hold to speak question, release to send'
                      }
                      title="Hold to speak, release to send"
                      disabled={sending || transcribing}
                      {...getHoldMicProps('chat')}
                    >
                      {listeningTarget === 'chat' ? (
                        <MicOff size={16} aria-hidden="true" />
                      ) : (
                        <Mic size={16} aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      variant="secondary"
                      aria-label="Open Voice Question Modal"
                      title="Voice Q&A Modal"
                      onClick={() => {
                        setModalError(null);
                        setModalKind('voice');
                      }}
                    >
                      <Volume2 size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="secondary"
                      aria-label="Photo Homework Solver"
                      onClick={() => {
                        setModalError(null);
                        setModalKind('photo');
                      }}
                    >
                      <ImagePlus size={16} aria-hidden="true" />
                    </Button>
                    <Button type="submit" aria-label="Send question" disabled={sending}>
                      <Send size={15} aria-hidden="true" />
                      <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
                    </Button>
                  </div>
                </div>
              </form>
            </div>
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Voice Q&A & Teaching Setup">
            <div className="space-y-3 text-xs">
              <SelectField
                label="Voice input language"
                value={voiceLang}
                onChange={(e) => updateVoiceLang(e.target.value as 'en-IN' | 'ta-IN')}
              >
                <option value="ta-IN">Tamil (India · ta-IN)</option>
                <option value="en-IN">English (India · en-IN)</option>
              </SelectField>

              <SelectField
                label="Teaching audio speech language"
                value={teachingAudioLang}
                onChange={(e) =>
                  setTeachingAudioLang(e.target.value as 'ta-IN' | 'both' | 'en-IN')
                }
              >
                <option value="ta-IN">Tamil audio only (தமிழ் · ta-IN)</option>
                <option value="both">Tamil + English audio</option>
                <option value="en-IN">English audio only (en-IN)</option>
              </SelectField>

              {voiceCaps && voiceCaps.availableVoices.length > 0 ? (
                <SelectField
                  label={serverTtsAvailable ? 'Fallback browser voice' : 'Preferred fluent voice'}
                  value={preferredVoiceName}
                  onChange={(e) => setPreferredVoiceName(e.target.value)}
                >
                  {voiceCaps.availableVoices.map((v) => (
                    <option key={`${v.name}-${v.lang}`} value={v.name}>
                      {v.isFluent ? '★ ' : ''}
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </SelectField>
              ) : null}

              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-[11px]">
                {serverTtsAvailable ? (
                  <span className="font-semibold text-[var(--green)]">
                    🔊 Fluent Tamil &amp; English neural audio ready ({ttsProviderName})
                  </span>
                ) : voiceCaps?.hasTamilVoice ? (
                  <span className="font-semibold text-[var(--green)]">
                    🔊 Fluent Tamil voice ready: {voiceCaps.tamilVoiceName}
                  </span>
                ) : voiceCaps ? (
                  <span className="text-[var(--muted)]">
                    ⚠️ No local Tamil (ta-IN) voice in this browser ({voiceCaps.voicesCount}{' '}
                    voices). Tip: Microsoft Edge includes free Natural Tamil voices
                    (Pallavi/Valluvar) automatically, or enable server neural TTS.
                  </span>
                ) : (
                  <span className="text-[var(--muted)]">Checking audio voice availability...</span>
                )}
              </div>

              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                onClick={() =>
                  void speakTeachingReply(
                    'Hello! I am your Chutti Master AI teacher, ready to help you learn step by step.',
                    'வணக்கம்! நான் உங்கள் சுட்டி மாஸ்டர் AI ஆசிரியர். இன்று எளிமையாகக் கற்றுக்கொள்ளலாம்.',
                  )
                }
              >
                <Volume2 size={13} aria-hidden="true" /> Test Fluent Voice
              </Button>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
                <span className="font-semibold">Auto-speak AI teaching</span>
                <input
                  type="checkbox"
                  checked={autoSpeakTeaching}
                  onChange={(e) => {
                    setAutoSpeakTeaching(e.target.checked);
                    if (!e.target.checked) stopSpeaking();
                  }}
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5">
                <span className="font-semibold">Slow &amp; clear voice pace</span>
                <input
                  type="checkbox"
                  checked={slowVoicePace}
                  onChange={(e) => setSlowVoicePace(e.target.checked)}
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={listeningTarget === 'chat' ? 'danger' : 'secondary'}
                  className="flex-1 select-none touch-none"
                  disabled={sending || transcribing}
                  {...getHoldMicProps('chat')}
                >
                  {listeningTarget === 'chat' ? (
                    <>
                      <Square size={12} aria-hidden="true" /> Release to Send
                    </>
                  ) : transcribing ? (
                    'Sending Voice...'
                  ) : (
                    <>
                      <Mic size={13} aria-hidden="true" /> Hold to Speak
                    </>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setModalError(null);
                    setModalKind('voice');
                  }}
                >
                  Voice Modal
                </Button>
              </div>
              <p className="text-[11px] text-[var(--muted)]">
                Voice STT engine:{' '}
                <strong>
                  {serverSttAvailable
                    ? `${sttModelName} (${voiceLang === 'en-IN' ? 'English · en-IN' : 'Tamil + Tanglish'})`
                    : 'Browser SpeechRecognition'}
                </strong>
              </p>
              {!speechSupported ? (
                <p className="text-[11px] text-[var(--muted)]">
                  Tip: Use Chrome or Edge for live microphone dictation, or open Voice Modal to
                  enter a spoken transcript and hear spoken teaching.
                </p>
              ) : null}
            </div>
          </Panel>

          <Panel title="Choose how to learn">
            <div className="space-y-2">
              {MODES.map((m) => {
                const selected = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setMode(m.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? 'border-[var(--blue)] bg-[var(--blue-soft)]'
                        : 'border-[var(--line)] bg-[var(--bg)] hover:border-[var(--blue)]'
                    }`}
                  >
                    <span className="text-xl" aria-hidden="true">{m.icon}</span>
                    <span>
                      <span className="block text-xs font-bold">{m.title}</span>
                      <span className="block text-[11px] text-[var(--muted)]">{m.subtitle}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Grade-locked curriculum">
            <div className="space-y-3">
              <SelectField
                label={`Subject focus (${gradeBadgeText})`}
                value={subject}
                onChange={(e) => {
                  const nextSubject = e.target.value;
                  setSubject(nextSubject);
                  setActiveChapter(null);
                  applySubjectLanguageDefaults(nextSubject, gradeContext?.medium);
                }}
              >
                <option value="auto">Auto-detect from question (All subjects)</option>
                {subjectOptions.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </SelectField>
              {activeChapter ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs">
                  <span className="truncate font-medium">Chapter: {activeChapter}</span>
                  <button
                    type="button"
                    className="text-[11px] font-bold text-[var(--blue)] hover:underline cursor-pointer"
                    onClick={() => setActiveChapter(null)}
                  >
                    Clear
                  </button>
                </div>
              ) : null}
              <Link
                href="/student/learning"
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--blue-soft)] px-3 py-2 text-xs font-bold text-[var(--blue)]"
              >
                <BookOpen size={14} aria-hidden="true" /> Browse my {gradeBadgeText} lessons
              </Link>
            </div>
          </Panel>

          <Alert tone="info" title="Citation & privacy rule">
            <span className="inline-flex items-center gap-1">
              <Sparkles size={13} aria-hidden="true" />
              Uploaded homework photos are private, size-limited (5 MB), auto-expiring, and deletable anytime.
            </span>
          </Alert>
        </div>
      </div>

      <ModalDialog
        open={modalKind === 'voice'}
        onClose={() => {
          stopVoiceRecognition();
          setModalKind(null);
        }}
        title="Voice Question & Spoken Teaching"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                stopVoiceRecognition();
                setModalKind(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="voice-tutor-form"
              disabled={sending || transcribing || listeningTarget === 'modal'}
            >
              {sending ? 'Processing...' : 'Ask & Listen'}
            </Button>
          </>
        }
      >
        <form id="voice-tutor-form" onSubmit={submitVoiceTurn} className="space-y-3.5">
          {modalError ? <Alert tone="danger" title="Voice input error">{modalError}</Alert> : null}
          <p className="text-xs leading-relaxed text-[var(--muted)]">
            Hold the microphone button to speak your{' '}
            {isAutoSubjectMode ? gradeBadgeText : `${gradeBadgeText} ${subject}`} question, release
            to transcribe, or review/edit the transcript below. The AI Teacher will answer strictly
            for {gradeBadgeText} and read the teaching aloud.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={listeningTarget === 'modal' ? 'danger' : 'secondary'}
              className="select-none touch-none"
              disabled={sending || transcribing}
              {...getHoldMicProps('modal')}
            >
              {listeningTarget === 'modal' ? (
                <>
                  <MicOff size={14} aria-hidden="true" /> Release to Transcribe
                </>
              ) : transcribing ? (
                'Transcribing...'
              ) : (
                <>
                  <Mic size={14} aria-hidden="true" /> Hold to Speak ({voiceLang})
                </>
              )}
            </Button>
            {listeningTarget === 'modal' ? <Badge tone="warning">Listening...</Badge> : null}
          </div>
          <TextareaField
            label="Spoken question transcript"
            rows={3}
            placeholder="e.g., Explain why (a + b)^2 has a 2ab term"
            value={voiceTranscript}
            onChange={(e) => setVoiceTranscript(e.target.value)}
            required
          />
        </form>
      </ModalDialog>

      <ModalDialog
        open={modalKind === 'photo'}
        onClose={() => setModalKind(null)}
        title="Photo Homework Solver"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalKind(null)}>
              Cancel
            </Button>
            <Button type="submit" form="photo-homework-form" disabled={sending}>
              {sending ? 'Analyzing...' : 'Explain step by step'}
            </Button>
          </>
        }
      >
        <form id="photo-homework-form" onSubmit={submitPhotoHomework} className="space-y-3.5">
          {modalError ? <Alert tone="danger" title="Upload error">{modalError}</Alert> : null}
          <div>
            <label htmlFor="homework-photo-input" className="mb-1 block text-xs font-bold">
              Homework photo (PNG, JPEG or WebP, max 5 MB)
            </label>
            <input
              id="homework-photo-input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handlePhotoFileChange}
              className="cm-input text-xs"
            />
            {photoFileName ? (
              <p className="mt-1 text-[11px] text-[var(--green)]">Selected: {photoFileName}</p>
            ) : null}
          </div>
          <TextField
            label="Optional question note"
            placeholder="e.g., Help me with step 2 of this problem"
            value={photoNote}
            onChange={(e) => setPhotoNote(e.target.value)}
          />
        </form>
      </ModalDialog>
    </div>
  );
}
