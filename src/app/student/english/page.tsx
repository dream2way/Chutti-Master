'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, RefreshCw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  getSpeechRecognitionConstructor,
  speakBrowserSegments,
  stopBrowserSpeech,
  type SpeechRecognitionInstance,
} from '@/lib/voice/browser-speech';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Card';
import { Alert } from '@/components/ui/Feedback';
import { TextareaField } from '@/components/ui/Input';

const SPEAKING_PROMPTS = [
  {
    title: 'Introduce yourself in 5 sentences',
    hint: 'Share your name, class, favourite subject, hobby, and one new thing you learned this week.',
  },
  {
    title: 'Describe your favourite Science experiment',
    hint: 'Explain what materials you used, what happened, and what you observed.',
  },
  {
    title: 'Polite conversation at a school library',
    hint: 'Ask the librarian how to find a Tamil or Science reference book politely.',
  },
];

const SKILL_TRACKS = [
  { id: 'speaking' as const, icon: '🎙️', title: 'Speaking practice', desc: 'Guided everyday conversation prompts' },
  { id: 'pronunciation' as const, icon: '🔊', title: 'Pronunciation', desc: 'Practise syllable stress and clarity' },
  { id: 'vocabulary' as const, icon: '📗', title: 'Daily vocabulary', desc: 'Learn useful words with Tamil meaning' },
  { id: 'grammar' as const, icon: '✍️', title: 'Grammar practice', desc: 'Build clear, confident sentences' },
];

interface PracticeResult {
  encouragement: string;
  positiveCorrections: string[];
  pronunciationTip: string;
  vocabularyNote: string;
  confidenceBadge: string;
}

export default function EnglishPracticePage() {
  const [promptIndex, setPromptIndex] = useState(0);
  const [selectedTrack, setSelectedTrack] = useState<'speaking' | 'pronunciation' | 'vocabulary' | 'grammar'>('speaking');
  const [draftResponse, setDraftResponse] = useState('');
  const [feedback, setFeedback] = useState<PracticeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const currentPrompt = SPEAKING_PROMPTS[promptIndex];

  const stopAllSpeech = useCallback(() => {
    stopBrowserSpeech();
    setSpeaking(false);
  }, []);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      stopAllSpeech();
    };
  }, [stopAllSpeech]);

  function speakText(englishText: string, tamilText?: string) {
    speakBrowserSegments(
      [
        { text: englishText, lang: 'en-IN' },
        { text: tamilText, lang: 'ta-IN' },
      ],
      {
        rate: 0.9,
        onStart: () => setSpeaking(true),
        onEnd: () => setSpeaking(false),
      },
    );
  }

  function toggleVoiceRecording() {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setVoiceNote(
        'Live microphone dictation is unavailable in this browser. Type your response below and click Get positive feedback.',
      );
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setListening(false);
      return;
    }

    stopAllSpeech();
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
    setError(null);
    setListening(true);
    recognition.start();
  }

  async function handleEvaluate() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
    }

    if (draftResponse.trim().length < 4) {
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
          responseText: draftResponse.trim(),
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
        speakText(
          `${json.data.encouragement} ${json.data.positiveCorrections.join(' ')} ${json.data.pronunciationTip}`,
        );
      }
    } catch {
      setError('Network error while checking your English response.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="SPEAK WITH CONFIDENCE"
        title="English Practice"
        description="Build vocabulary, grammar, pronunciation, and everyday speaking skills with live voice practice and positive encouragement."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {speaking ? (
              <Button size="sm" variant="danger" onClick={stopAllSpeech}>
                <VolumeX size={14} aria-hidden="true" /> Stop voice
              </Button>
            ) : null}
            <Badge tone="success">Voice &amp; Growth Engine</Badge>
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
              onClick={() => setSelectedTrack(track.id)}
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
          title="Today's speaking challenge"
          actionNode={
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => speakText(`${currentPrompt.title}. ${currentPrompt.hint}`)}
              >
                <Volume2 size={13} aria-hidden="true" /> Hear prompt
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  stopAllSpeech();
                  setPromptIndex((i) => (i + 1) % SPEAKING_PROMPTS.length);
                  setFeedback(null);
                }}
              >
                <RefreshCw size={13} aria-hidden="true" /> New prompt
              </Button>
            </div>
          }
        >
          <h3 className="text-base font-bold">{currentPrompt.title}</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted)]">
            {currentPrompt.hint}
          </p>
          <div className="mt-4 rounded-xl bg-[var(--blue-soft)] p-3.5 text-xs text-[var(--muted)]">
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--blue)]">
              <Mic size={14} aria-hidden="true" /> Supportive practice tip
            </span>
            <p className="mt-1">
              Click &ldquo;Speak Answer&rdquo; to practise speaking aloud, or type your response. You
              will receive gentle corrections, pronunciation tips, and spoken feedback.
            </p>
          </div>
        </Panel>

        <Panel title="Practise &amp; get positive feedback">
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
              placeholder="Click Speak Answer or type: My name is..."
              value={draftResponse}
              onChange={(e) => setDraftResponse(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant={listening ? 'danger' : 'secondary'}
                onClick={toggleVoiceRecording}
                disabled={submitting}
              >
                {listening ? (
                  <>
                    <MicOff size={14} aria-hidden="true" /> Stop Recording
                  </>
                ) : (
                  <>
                    <Mic size={14} aria-hidden="true" /> Speak Answer
                  </>
                )}
              </Button>
              <Button onClick={() => void handleEvaluate()} disabled={submitting}>
                <Sparkles size={14} aria-hidden="true" />
                {submitting ? 'Checking...' : 'Get positive feedback'}
              </Button>
            </div>

            {feedback ? (
              <div className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-[var(--blue-soft)] p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm">{feedback.encouragement}</strong>
                  <Badge tone="success">{feedback.confidenceBadge}</Badge>
                </div>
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
                    speakText(
                      `${feedback.encouragement} ${feedback.positiveCorrections.join(' ')} ${feedback.pronunciationTip}`,
                    )
                  }
                >
                  <Volume2 size={13} aria-hidden="true" /> Listen to feedback
                </Button>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>
    </div>
  );
}
