'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { History, Mic, MicOff, RefreshCw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  createAudioClipRecorder,
  getSpeechRecognitionConstructor,
  playAudioSpeechWithFallback,
  stopBrowserSpeech,
  transcribeAudioClip,
  type AudioClipRecorder,
  type SpeechRecognitionInstance,
} from '@/lib/voice/browser-speech';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Feedback';
import { TextareaField } from '@/components/ui/Input';

type PracticeTrack = 'speaking' | 'pronunciation' | 'vocabulary' | 'grammar';

interface TrackPrompt {
  title: string;
  hint: string;
  tamilHint: string;
  sampleStarter: string;
}

const TRACK_PROMPTS: Record<PracticeTrack, TrackPrompt[]> = {
  speaking: [
    {
      title: 'Introduce yourself in 5 sentences',
      hint: 'Share your name, class, favourite subject, hobby, and one new thing you learned this week.',
      tamilHint: 'உங்கள் பெயர், வகுப்பு, விருப்பமான பாடம் மற்றும் இந்த வாரம் கற்ற ஒரு புதிய விஷயத்தைப் பற்றிப் பேசுங்கள்.',
      sampleStarter: 'My name is ... I study in Class ... My favourite subject is ...',
    },
    {
      title: 'His First Flight (Class 10 English): Overcoming fear',
      hint: 'Explain how the young seagull finally gathered courage to fly and what lesson it teaches students.',
      tamilHint: 'இளம் கடற்பறவை எப்படி பயத்தை வென்று பறக்கக் கற்றுக்கொண்டது என்பதைச் சுருக்கமாகக் கூறுங்கள்.',
      sampleStarter: 'In "His First Flight", the young seagull was afraid at first because ...',
    },
    {
      title: 'Polite conversation at a school library',
      hint: 'Ask the librarian how to find a Science or Tamil reference book politely.',
      tamilHint: 'நூலகரிடம் மரியாதையுடன் ஒரு அறிவியல் அல்லது தமிழ் குறிப்பு நூலை எப்படிக் கேட்பீர்கள்?',
      sampleStarter: 'Good morning, Madam. Could you please help me find a book on ...',
    },
  ],
  pronunciation: [
    {
      title: 'Clear syllable stress: Science & Environment',
      hint: 'Read and expand on these words smoothly: ex-per-i-ment, en-vi-ron-ment, pho-to-syn-the-sis, re-spon-si-bil-i-ty.',
      tamilHint: 'நீளமான ஆங்கிலச் சொற்களை அசை பிரித்து நிதானமாக உச்சரித்து வாக்கியம் அமைக்கவும்.',
      sampleStarter: 'During our science experiment, we learned how photosynthesis protects our environment.',
    },
    {
      title: 'Ending sounds & steady pace: Morning routine',
      hint: 'Practise pronouncing final -ed and -s sounds clearly while describing what you prepared for school today.',
      tamilHint: 'சொற்களின் இறுதி எழுத்துகள் தெளிவாக ஒலிக்குமாறு உங்கள் காலைப் பள்ளித் தயாரிப்பைப் பகிருங்கள்.',
      sampleStarter: 'This morning I packed my books, revised my notes, and walked briskly to school.',
    },
    {
      title: 'The Tempest (Class 10): Expressive reading',
      hint: 'Speak two calm sentences explaining why Prospero chose forgiveness over anger.',
      tamilHint: 'புராஸ்பெரோ கோபத்திற்குப் பதிலாக மன்னிப்பைத் தேர்ந்தெடுத்ததன் காரணத்தைத் தெளிவாகப் பேசுங்கள்.',
      sampleStarter: 'Prospero taught everyone that kindness and forgiveness are stronger than revenge.',
    },
  ],
  vocabulary: [
    {
      title: 'Use "perseverance" and "curious" in context',
      hint: 'Write 2–3 sentences about a difficult Maths or Science chapter you understood with patience.',
      tamilHint: 'விடாமுயற்சி (perseverance), ஆர்வம் (curious) ஆகிய சொற்களைப் பயன்படுத்தி ஒரு அனுபவத்தை எழுதுங்கள்.',
      sampleStarter: 'I felt curious about quadratic equations, and with perseverance I solved every exercise.',
    },
    {
      title: 'The Last Lesson (Class 10): Value of mother tongue',
      hint: 'Use rich words like "cherish", "heritage", or "inspire" to describe why loving your mother tongue matters.',
      tamilHint: 'தாய்மொழியைப் போற்றுவதன் முக்கியத்துவத்தை enrich செய்யும் சொற்களுடன் விவரிக்கவும்.',
      sampleStarter: 'We should always cherish our mother tongue because it preserves our heritage and inspires confidence.',
    },
    {
      title: 'Describe your favourite Science experiment',
      hint: 'Use action words like "observe", "measure", "conclude", and "discover".',
      tamilHint: 'கவனி (observe), அளவிடு (measure), முடிவு செய் (conclude) போன்ற சொற்களைப் பயன்படுத்துங்கள்.',
      sampleStarter: 'First, we measured the water temperature and observed tiny bubbles forming on the beaker.',
    },
  ],
  grammar: [
    {
      title: 'Past tense storytelling: Yesterday at school',
      hint: 'Describe 3 things you did yesterday using accurate simple past tense verbs (went, solved, helped, wrote).',
      tamilHint: 'நேற்று பள்ளியில் செய்த 3 செயல்களைச் சரியான இறந்த கால (Simple Past) வினைச்சொற்களில் எழுதுங்கள்.',
      sampleStarter: 'Yesterday, I attended the morning assembly, solved five algebra sums, and helped my friend.',
    },
    {
      title: 'Connect ideas using "because", "although", or "so"',
      hint: 'Combine two short thoughts into one smooth complex sentence about your study plan.',
      tamilHint: '"because", "although", "so" போன்ற இணைப்புச் சொற்களைக் கொண்டு ஒரு முழுமையான வாக்கியம் எழுதுங்கள்.',
      sampleStarter: 'Although the chapter looked tricky at first, I revised the examples slowly so I felt ready.',
    },
    {
      title: 'Active to passive clarity in Science writing',
      hint: 'Write two neat sentences explaining how rainwater is collected or how solar panels produce electricity.',
      tamilHint: 'மழைநீர் சேகரிப்பு அல்லது சூரிய ஒளி மின்சாரம் குறித்து 2 தெளிவான வாக்கியங்கள் எழுதுங்கள்.',
      sampleStarter: 'Rainwater is collected from clean rooftops and stored safely in underground tanks.',
    },
  ],
};

const SKILL_TRACKS: Array<{
  id: PracticeTrack;
  icon: string;
  title: string;
  desc: string;
}> = [
  { id: 'speaking', icon: '🎙️', title: 'Speaking practice', desc: 'Guided everyday conversation prompts' },
  { id: 'pronunciation', icon: '🔊', title: 'Pronunciation', desc: 'Practise syllable stress and clarity' },
  { id: 'vocabulary', icon: '📗', title: 'Daily vocabulary', desc: 'Learn useful words with Tamil meaning' },
  { id: 'grammar', icon: '✍️', title: 'Grammar practice', desc: 'Build clear, confident sentences' },
];

interface PracticeResult {
  encouragement: string;
  positiveCorrections: string[];
  improvedVersion?: string;
  pronunciationTip: string;
  vocabularyNote: string;
  tamilEncouragement?: string;
  confidenceBadge: string;
  provider?: 'gemini' | 'openai' | 'deterministic';
}

interface PracticeHistoryEntry {
  id: string;
  track: PracticeTrack;
  promptTitle: string;
  responseText: string;
  encouragement: string;
  improvedVersion?: string;
  confidenceBadge: string;
  provider?: 'gemini' | 'openai' | 'deterministic';
  createdAt: string;
}

export default function EnglishPracticePage() {
  const [selectedTrack, setSelectedTrack] = useState<PracticeTrack>('speaking');
  const [promptIndex, setPromptIndex] = useState(0);
  const [draftResponse, setDraftResponse] = useState('');
  const [feedback, setFeedback] = useState<PracticeResult | null>(null);
  const [history, setHistory] = useState<PracticeHistoryEntry[]>([]);
  const [totalSessions, setTotalSessions] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const audioRecorderRef = useRef<AudioClipRecorder | null>(null);
  const recorderPendingRef = useRef(false);
  const mountedRef = useRef(true);

  const promptsForTrack = TRACK_PROMPTS[selectedTrack];
  const currentPrompt = promptsForTrack[promptIndex % promptsForTrack.length];

  const stopAllSpeech = useCallback(() => {
    stopBrowserSpeech();
    setSpeaking(false);
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/ai/english', { cache: 'no-store' });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: { turns: PracticeHistoryEntry[]; totalSessions: number };
      };
      if (res.ok && json.ok && json.data) {
        setHistory(json.data.turns);
        setTotalSessions(json.data.totalSessions);
      }
    } catch {
      // Ignore transient network errors when loading optional history
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadHistory();
    return () => {
      mountedRef.current = false;
      recognitionRef.current?.stop();
      audioRecorderRef.current?.cancel();
      stopAllSpeech();
    };
  }, [loadHistory, stopAllSpeech]);

  async function speakText(englishText: string, tamilText?: string) {
    const result = await playAudioSpeechWithFallback(
      [
        { text: englishText, lang: 'en-IN' },
        { text: tamilText, lang: 'ta-IN' },
      ],
      {
        rate: 0.9,
        slow: selectedTrack === 'pronunciation',
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
      },
    );
    if (result.autoplayBlocked) {
      setVoiceNote('Audio playback was paused by browser autoplay rules. Click Listen to hear it.');
    }
  }

  async function toggleVoiceRecording(): Promise<string | null> {
    if (listening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
        setListening(false);
        return null;
      }
      if (audioRecorderRef.current) {
        const recorder = audioRecorderRef.current;
        audioRecorderRef.current = null;
        setListening(false);
        setTranscribing(true);
        setVoiceNote('Transcribing your spoken English answer...');
        try {
          const clip = await recorder.stop();
          const result = await transcribeAudioClip(clip, 'en-IN');
          if (result.transcript) {
            const combined = draftResponse
              ? `${draftResponse} ${result.transcript}`
              : result.transcript;
            setDraftResponse(combined);
            setVoiceNote('Transcribed cleanly! Review or edit below, then click Get positive feedback.');
            return combined;
          }
          setVoiceNote('No speech was detected in the clip. Please try again or type below.');
        } catch (err) {
          setVoiceNote(
            err instanceof Error
              ? err.message
              : 'Could not transcribe audio right now. You can type your response below.',
          );
        } finally {
          setTranscribing(false);
        }
        return null;
      }
    }

    stopAllSpeech();
    setError(null);

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      if (recorderPendingRef.current) return null;
      recorderPendingRef.current = true;
      try {
        const recorder = await createAudioClipRecorder();
        if (!mountedRef.current) {
          recorder.cancel();
          return null;
        }
        audioRecorderRef.current = recorder;
        setVoiceNote('Recording via server voice capture... Click Stop Recording when finished.');
        setListening(true);
      } catch {
        setVoiceNote(
          'Live microphone capture is unavailable in this browser. Type your response below and click Get positive feedback.',
        );
      } finally {
        recorderPendingRef.current = false;
      }
      return null;
    }

    const recognition = new RecognitionCtor();
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i += 1) {
        combined += event.results[i][0].transcript;
      }
      setDraftResponse(combined.trim());
    };

    recognition.onerror = (event) => {
      setVoiceNote(
        event.error === 'not-allowed'
          ? 'Microphone permission was denied. Allow microphone access or type your response.'
          : `Voice capture stopped (${event.error}). You can try again or type your response.`,
      );
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setVoiceNote('Listening in English (en-IN)... Speak clearly at a comfortable pace.');
    setListening(true);
    recognition.start();
    return null;
  }

  async function handleEvaluate() {
    let activeText = draftResponse;
    if (listening) {
      const transcribed = await toggleVoiceRecording();
      if (transcribed) {
        activeText = transcribed;
      }
    }

    if (activeText.trim().length < 4) {
      setError('Write or speak at least a short sentence so we can give supportive feedback.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/ai/english', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          track: selectedTrack,
          promptTitle: currentPrompt.title,
          responseText: activeText.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        data?: PracticeResult;
        error?: { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        setError(json.error?.message || 'Unable to check English practice right now.');
      } else {
        setFeedback(json.data);
        void loadHistory();
        void speakText(
          `${json.data.encouragement} ${json.data.positiveCorrections.join(' ')} ${json.data.improvedVersion ?? ''} ${json.data.pronunciationTip}`,
          json.data.tamilEncouragement,
        );
      }
    } catch {
      setError('Network error while checking your English response.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSelectTrack(track: PracticeTrack) {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    audioRecorderRef.current?.cancel();
    audioRecorderRef.current = null;
    setListening(false);
    stopAllSpeech();
    setSelectedTrack(track);
    setPromptIndex(0);
    setFeedback(null);
    setError(null);
  }

  return (
    <div>
      <PageHeader
        eyebrow="SPEAK WITH CONFIDENCE"
        title="English Practice"
        description="Build vocabulary, grammar, pronunciation, and everyday speaking skills with bilingual Tamil + English AI coaching and voice practice."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {speaking ? (
              <Button size="sm" variant="danger" onClick={stopAllSpeech}>
                <VolumeX size={14} aria-hidden="true" /> Stop voice
              </Button>
            ) : null}
            <Badge tone="success">
              {totalSessions > 0 ? `${totalSessions} Practice Turns` : 'Voice & Growth Engine'}
            </Badge>
          </div>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {SKILL_TRACKS.map((track) => {
          const active = selectedTrack === track.id;
          return (
            <button
              key={track.id}
              type="button"
              onClick={() => handleSelectTrack(track.id)}
              className={`rounded-2xl border p-5 text-left transition cursor-pointer ${
                active
                  ? 'border-[var(--blue)] bg-[var(--blue-soft)]'
                  : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--blue)]'
              }`}
            >
              <div className="text-2xl" aria-hidden="true">{track.icon}</div>
              <div className="mt-2.5 text-sm font-bold">{track.title}</div>
              <p className="mt-1 text-xs text-[var(--muted)]">{track.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Today's practice challenge"
          actionNode={
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void speakText(`${currentPrompt.title}. ${currentPrompt.hint}`, currentPrompt.tamilHint)
                }
              >
                <Volume2 size={13} aria-hidden="true" /> Hear prompt
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  stopAllSpeech();
                  setPromptIndex((i) => (i + 1) % promptsForTrack.length);
                  setFeedback(null);
                }}
              >
                <RefreshCw size={13} aria-hidden="true" /> New prompt
              </Button>
            </div>
          }
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <Badge tone="neutral">{SKILL_TRACKS.find((t) => t.id === selectedTrack)?.title}</Badge>
            <span className="text-xs text-[var(--muted)]">
              Prompt {(promptIndex % promptsForTrack.length) + 1} of {promptsForTrack.length}
            </span>
          </div>
          <h3 className="text-base font-bold">{currentPrompt.title}</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
            {currentPrompt.hint}
          </p>
          <p lang="ta" className="mt-2 text-xs leading-relaxed text-[var(--blue)]">
            {currentPrompt.tamilHint}
          </p>
          <div className="mt-4 rounded-xl bg-[var(--blue-soft)] p-3.5 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--blue)]">
              <Mic size={14} aria-hidden="true" /> Helpful sentence starter
            </span>
            <p className="mt-1 italic text-[var(--text)]">&ldquo;{currentPrompt.sampleStarter}&rdquo;</p>
          </div>
        </Panel>

        <Panel title="Practise & get positive feedback">
          <div className="space-y-3">
            {error ? (
              <Alert tone="danger" title="Check input">
                {error}
              </Alert>
            ) : null}
            {voiceNote ? (
              <div className="text-xs font-medium text-[var(--blue)]" aria-live="polite">
                🎙️ {voiceNote}
              </div>
            ) : null}
            <TextareaField
              label="Your spoken or written response"
              rows={4}
              placeholder="Click Speak Answer or type your response in English..."
              value={draftResponse}
              onChange={(e) => setDraftResponse(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant={listening ? 'danger' : 'secondary'}
                onClick={() => void toggleVoiceRecording()}
                disabled={submitting || transcribing}
              >
                {listening ? (
                  <>
                    <MicOff size={14} aria-hidden="true" /> Stop Recording
                  </>
                ) : (
                  <>
                    <Mic size={14} aria-hidden="true" /> {transcribing ? 'Transcribing...' : 'Speak Answer'}
                  </>
                )}
              </Button>
              <Button onClick={() => void handleEvaluate()} disabled={submitting || transcribing}>
                <Sparkles size={14} aria-hidden="true" />
                {submitting ? 'Coaching...' : 'Get positive feedback'}
              </Button>
            </div>

            {feedback ? (
              <div className="space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--blue-soft)] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm">{feedback.encouragement}</strong>
                  <div className="flex items-center gap-1.5">
                    {feedback.provider && feedback.provider !== 'deterministic' ? (
                      <Badge tone="neutral">AI Coach</Badge>
                    ) : null}
                    <Badge tone="success">{feedback.confidenceBadge}</Badge>
                  </div>
                </div>
                {feedback.tamilEncouragement ? (
                  <p lang="ta" className="rounded-xl bg-[var(--surface)] px-3 py-2 font-medium text-[var(--blue)]">
                    {feedback.tamilEncouragement}
                  </p>
                ) : null}
                {feedback.improvedVersion ? (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[var(--text)]">Polished example sentence</span>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void speakText(feedback.improvedVersion!)}
                      >
                        <Volume2 size={12} aria-hidden="true" /> Hear sentence
                      </Button>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[var(--text)]">
                      &ldquo;{feedback.improvedVersion}&rdquo;
                    </p>
                  </div>
                ) : null}
                {feedback.positiveCorrections.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-4 text-[var(--text)]">
                    {feedback.positiveCorrections.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                ) : null}
                {feedback.pronunciationTip ? (
                  <p className="text-[var(--muted)]">{feedback.pronunciationTip}</p>
                ) : null}
                {feedback.vocabularyNote ? (
                  <p lang="ta" className="text-[var(--muted)]">{feedback.vocabularyNote}</p>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void speakText(
                      `${feedback.encouragement} ${feedback.positiveCorrections.join(' ')} ${feedback.improvedVersion ?? ''} ${feedback.pronunciationTip}`,
                      feedback.tamilEncouragement,
                    )
                  }
                >
                  <Volume2 size={13} aria-hidden="true" /> Listen to full feedback
                </Button>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>

      <div className="mt-6">
        <Panel
          title="Recent Practice History"
          actionNode={
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <History size={13} aria-hidden="true" /> Saved across sessions
            </span>
          }
        >
          {historyLoading ? (
            <p className="text-xs text-[var(--muted)]">Loading your recent English practice turns...</p>
          ) : history.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              Complete your first speaking or writing turn above to save it to your fluency journal.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {history.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Badge tone="neutral">{item.track}</Badge>
                      <Badge tone="success">{item.confidenceBadge}</Badge>
                    </div>
                    <span className="text-[11px] text-[var(--muted)]">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="mt-2 font-bold text-[var(--text)]">{item.promptTitle}</div>
                  {item.responseText ? (
                    <p className="mt-1 line-clamp-2 text-[var(--muted)]">
                      You: &ldquo;{item.responseText}&rdquo;
                    </p>
                  ) : null}
                  {item.improvedVersion ? (
                    <p className="mt-1.5 rounded-lg bg-[var(--blue-soft)] px-2.5 py-1.5 font-medium text-[var(--text)]">
                      Polished: &ldquo;{item.improvedVersion}&rdquo;
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
