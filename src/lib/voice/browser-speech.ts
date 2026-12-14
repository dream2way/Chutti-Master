export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
}

export interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export interface SpeechVoiceCapabilities {
  hasTamilVoice: boolean;
  tamilVoiceName: string | null;
  hasEnglishVoice: boolean;
  englishVoiceName: string | null;
  voicesCount: number;
  availableVoices: Array<{
    name: string;
    lang: string;
    isFluent: boolean;
  }>;
}

let activeAudioElement: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let playbackEpoch = 0;

export function getSpeechRecognitionConstructor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export async function loadBrowserVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }

  const synth = window.speechSynthesis;
  const existing = synth.getVoices();
  if (existing.length > 0) {
    return existing;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.removeEventListener('voiceschanged', handleVoicesChanged);
      resolve(synth.getVoices());
    };
    const handleVoicesChanged = () => {
      if (synth.getVoices().length > 0) {
        finish();
      }
    };
    synth.addEventListener('voiceschanged', handleVoicesChanged);
    setTimeout(finish, timeoutMs);
  });
}

function scoreVoiceFluency(voice: { name: string; lang: string; localService?: boolean }, targetLang: 'ta-IN' | 'en-IN'): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  let score = 0;

  if (targetLang === 'ta-IN') {
    if (lang === 'ta-in') score += 200;
    else if (lang.startsWith('ta')) score += 160;
    else if (/tamil|தமிழ்|valluvar|pallavi/.test(name)) score += 140;
    else return -1000;
  } else {
    if (lang === 'en-in') score += 120;
    else if (lang === 'en-gb') score += 110;
    else if (lang === 'en-us') score += 100;
    else if (lang.startsWith('en')) score += 80;
    else return -1000;
  }

  // Strongly prefer natural / neural / cloud / Google voices over robotic legacy SAPI voices
  if (/natural|neural|online|wavenet/.test(name)) score += 150;
  if (/pallavi|valluvar|neerja|prabhat|aria|jenny|sonia|libby/.test(name)) score += 80;
  if (/google/.test(name)) score += 120;
  if (/female|heera|ravi/.test(name)) score += 20;
  if (voice.localService === false) score += 40;

  // Deprioritize robotic legacy Windows SAPI5 voices
  if (/microsoft david|microsoft mark|microsoft zira|espeak|festival/.test(name)) {
    score -= 90;
  }

  return score;
}

export function findVoiceForLang(
  voices: readonly SpeechSynthesisVoice[],
  lang: 'ta-IN' | 'en-IN',
  preferredVoiceName?: string,
): SpeechSynthesisVoice | null {
  if (preferredVoiceName) {
    const chosen = voices.find((v) => v.name === preferredVoiceName);
    if (chosen) return chosen;
  }

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -999;

  for (const voice of voices) {
    const score = scoreVoiceFluency(voice, lang);
    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

export async function getSpeechVoiceCapabilities(): Promise<SpeechVoiceCapabilities> {
  const voices = await loadBrowserVoices();
  const tamilVoice = findVoiceForLang(voices, 'ta-IN');
  const englishVoice = findVoiceForLang(voices, 'en-IN');

  const availableVoices = voices
    .filter((v) => {
      const l = v.lang.toLowerCase();
      return l.startsWith('ta') || l.startsWith('en');
    })
    .sort((a, b) => {
      const scoreA = Math.max(scoreVoiceFluency(a, 'ta-IN'), scoreVoiceFluency(a, 'en-IN'));
      const scoreB = Math.max(scoreVoiceFluency(b, 'ta-IN'), scoreVoiceFluency(b, 'en-IN'));
      return scoreB - scoreA;
    })
    .map((v) => ({
      name: v.name,
      lang: v.lang,
      isFluent: /natural|neural|online|google|pallavi|valluvar|neerja/i.test(v.name),
    }));

  return {
    hasTamilVoice: Boolean(tamilVoice),
    tamilVoiceName: tamilVoice?.name ?? null,
    hasEnglishVoice: Boolean(englishVoice),
    englishVoiceName: englishVoice?.name ?? null,
    voicesCount: voices.length,
    availableVoices,
  };
}

export function formatTextForSpeech(text: string, lang: 'en-IN' | 'ta-IN'): string {
  let clean = text
    .replace(/\[[^\]]+\]\s*/g, '')
    .replace(/[*_`#]/g, ' ')
    .replace(/[·•—–]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  if (lang === 'ta-IN') {
    clean = clean
      .replace(/\^2/g, ' வர்க்கம்')
      .replace(/\^3/g, ' கனம்')
      .replace(/\+/g, ' கூட்டல் ')
      .replace(/=/g, ' சமம் ');
  } else {
    clean = clean
      .replace(/\^2/g, ' squared')
      .replace(/\^3/g, ' cubed')
      .replace(/=/g, ' equals ')
      .replace(/\+/g, ' plus ');
  }

  return clean.replace(/\s+/g, ' ').trim();
}

export function splitMixedScriptSegments(
  text: string,
  primaryLang: 'ta-IN' | 'en-IN',
): Array<{ text: string; lang: 'ta-IN' | 'en-IN' }> {
  const hasTamil = /[\u0B80-\u0BFF]/.test(text);
  const hasLatin = /[A-Za-z]{2,}/.test(text);

  if (!hasTamil || !hasLatin) {
    const formatted = formatTextForSpeech(text, primaryLang);
    return formatted ? [{ text: formatted, lang: primaryLang }] : [];
  }

  // Split into contiguous Tamil/punctuation vs Latin/math chunks so each script uses a matching voice
  const tokens = text.split(/([A-Za-z0-9()^+=.,:;!?'"\-\s]{4,})/);
  const result: Array<{ text: string; lang: 'ta-IN' | 'en-IN' }> = [];

  for (const token of tokens) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const isTamilChunk = /[\u0B80-\u0BFF]/.test(trimmed);
    const chunkLang: 'ta-IN' | 'en-IN' = isTamilChunk ? 'ta-IN' : 'en-IN';
    const formatted = formatTextForSpeech(trimmed, chunkLang);
    if (!formatted) continue;

    const prev = result[result.length - 1];
    if (prev && prev.lang === chunkLang) {
      prev.text = `${prev.text}. ${formatted}`;
    } else {
      result.push({ text: formatted, lang: chunkLang });
    }
  }

  return result;
}

export function stopBrowserSpeech(): void {
  playbackEpoch += 1;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  if (activeAudioElement) {
    activeAudioElement.pause();
    activeAudioElement.currentTime = 0;
    activeAudioElement = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
}

export async function speakBrowserSegments(
  segments: Array<{ text?: string; lang: 'en-IN' | 'ta-IN' }>,
  options?: {
    rate?: number;
    pitch?: number;
    preferredVoiceName?: string;
    onStart?: () => void;
    onEnd?: () => void;
  },
): Promise<{ spokenCount: number; missingTamilVoice: boolean }> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options?.onEnd?.();
    return { spokenCount: 0, missingTamilVoice: false };
  }

  stopBrowserSpeech();
  const epoch = playbackEpoch;
  const synth = window.speechSynthesis;
  const voices = await loadBrowserVoices();
  if (epoch !== playbackEpoch) {
    return { spokenCount: 0, missingTamilVoice: false };
  }
  const rate = options?.rate ?? 0.96;
  const pitch = options?.pitch ?? 1.02;

  const hasTamilVoice = Boolean(findVoiceForLang(voices, 'ta-IN'));
  const expanded: Array<{ text: string; lang: 'en-IN' | 'ta-IN' }> = [];

  for (const seg of segments) {
    if (!seg.text?.trim()) continue;
    // Never extract tiny English tokens out of a Tamil segment when browser has no Tamil voice
    if (seg.lang === 'ta-IN' && !hasTamilVoice) {
      continue;
    }
    const parts = splitMixedScriptSegments(seg.text, seg.lang);
    for (const part of parts) {
      if (part.lang === 'ta-IN' && !hasTamilVoice) {
        continue;
      }
      expanded.push(part);
    }
  }

  if (expanded.length === 0) {
    options?.onEnd?.();
    return {
      spokenCount: 0,
      missingTamilVoice: segments.some((s) => s.lang === 'ta-IN') && !hasTamilVoice,
    };
  }

  const utterances = expanded.map((segment) => {
    const utterance = new SpeechSynthesisUtterance(segment.text);
    utterance.lang = segment.lang;
    utterance.rate = rate;
    utterance.pitch = pitch;
    const matchedVoice = findVoiceForLang(
      voices,
      segment.lang,
      segment.lang === 'en-IN' ? options?.preferredVoiceName : undefined,
    );
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }
    return utterance;
  });

  let started = false;
  const notifyStart = () => {
    if (!started && epoch === playbackEpoch) {
      started = true;
      options?.onStart?.();
    }
  };

  utterances[0].onstart = () => {
    notifyStart();
  };
  utterances[utterances.length - 1].onend = () => {
    if (epoch === playbackEpoch) options?.onEnd?.();
  };
  utterances[utterances.length - 1].onerror = () => {
    if (epoch === playbackEpoch) options?.onEnd?.();
  };

  notifyStart();
  for (const utterance of utterances) {
    synth.speak(utterance);
  }
  return {
    spokenCount: utterances.length,
    missingTamilVoice: segments.some((s) => s.lang === 'ta-IN') && !hasTamilVoice,
  };
}

export function formatTextForNeuralTts(text: string, lang: 'en-IN' | 'ta-IN' = 'ta-IN'): string {
  let clean = text
    .replace(/\[[^\]]+\]\s*/g, '')
    .replace(/[*_`#]/g, ' ')
    .replace(/\(\d+\)\s*/g, '')
    .replace(/\^2\b/g, '²')
    .replace(/\^3\b/g, '³')
    .replace(/[•·]/g, '. ')
    .replace(/[—–]/g, ', ')
    .replace(/\n+/g, '. ');

  if (lang === 'ta-IN') {
    clean = clean
      .replace(/\s*\|\|\s*/g, ' இணை ')
      .replace(/∠/g, ' கோணம் ')
      .replace(/°/g, ' டிகிரி ');
  }

  return clean.replace(/\s+/g, ' ').trim();
}

export function splitSpeechChunks(text: string, maxChars = 580): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      // Split very long single sentence cleanly at commas or spaces
      let rest = sentence;
      while (rest.length > maxChars) {
        const slice = rest.slice(0, maxChars);
        const breakAt = Math.max(slice.lastIndexOf(','), slice.lastIndexOf(' '));
        const cut = breakAt > 120 ? breakAt : maxChars;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) current = rest;
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxChars) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = candidate;
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

async function fetchServerTtsAudioBlob(
  text: string,
  language: 'ta-IN' | 'en-IN',
  slow: boolean,
): Promise<Blob | null> {
  const res = await fetch('/api/v1/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: text.slice(0, 1800),
      language,
      slow,
    }),
  });
  const contentType = res.headers.get('content-type') ?? '';
  if (res.ok && contentType.includes('audio/')) {
    return res.blob();
  }
  return null;
}

function releaseActiveAudio(): void {
  if (activeAudioElement) {
    activeAudioElement.pause();
    activeAudioElement.currentTime = 0;
    activeAudioElement = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
}

export async function playAudioSpeechWithFallback(
  segments: Array<{ text?: string; lang: 'en-IN' | 'ta-IN' }>,
  options?: {
    rate?: number;
    slow?: boolean;
    preferredVoiceName?: string;
    onStart?: () => void;
    onEnd?: () => void;
  },
): Promise<{
  usedServerTts: boolean;
  missingTamilVoice: boolean;
  autoplayBlocked?: boolean;
}> {
  stopBrowserSpeech();
  const epoch = playbackEpoch;
  const nonEmpty = segments.filter((s) => Boolean(s.text?.trim()));
  if (nonEmpty.length === 0) {
    options?.onEnd?.();
    return { usedServerTts: false, missingTamilVoice: false };
  }

  // Build cohesive chunks (up to 1350 chars each) so tone stays warm & continuous without burning extra quota
  const chunkQueue: Array<{ text: string; lang: 'en-IN' | 'ta-IN' }> = [];
  for (const seg of nonEmpty) {
    const cleanForNeural = formatTextForNeuralTts(seg.text!, seg.lang);
    for (const chunk of splitSpeechChunks(cleanForNeural, 1350)) {
      chunkQueue.push({ text: chunk, lang: seg.lang });
    }
  }

  if (chunkQueue.length > 0) {
    try {
      const slow = Boolean(options?.slow);
      let nextBlobPromise: Promise<Blob | null> | null = fetchServerTtsAudioBlob(
        chunkQueue[0].text,
        chunkQueue[0].lang,
        slow,
      );

      let playedAnyServerChunk = false;
      let startedNotified = false;
      const notifyStart = () => {
        if (!startedNotified && epoch === playbackEpoch) {
          startedNotified = true;
          options?.onStart?.();
        }
      };

      for (let i = 0; i < chunkQueue.length; i += 1) {
        const blob = nextBlobPromise ? await nextBlobPromise : null;
        if (epoch !== playbackEpoch) {
          releaseActiveAudio();
          return { usedServerTts: playedAnyServerChunk, missingTamilVoice: false };
        }
        if (!blob) {
          if (!playedAnyServerChunk) {
            break; // Server TTS unavailable -> fall back to browser Web Speech below
          }
          // Speak any remaining chunks via browser Web Speech so later text is never silently dropped
          const remainingRes = await speakBrowserSegments(chunkQueue.slice(i), {
            ...options,
            onStart: notifyStart,
          });
          return {
            usedServerTts: true,
            missingTamilVoice: remainingRes.missingTamilVoice,
          };
        }

        const playOutcome = await new Promise<'ended' | 'error' | 'autoplay_blocked' | 'stopped'>(
          (resolve) => {
            releaseActiveAudio();
            const url = URL.createObjectURL(blob);
            const audio = new Audio(url);
            activeAudioElement = audio;
            activeAudioUrl = url;

            const finish = (status: 'ended' | 'error' | 'autoplay_blocked' | 'stopped') => {
              releaseActiveAudio();
              resolve(status);
            };

            audio.onplay = () => {
              notifyStart();
              if (!nextBlobPromise && i + 1 < chunkQueue.length) {
                nextBlobPromise = fetchServerTtsAudioBlob(
                  chunkQueue[i + 1].text,
                  chunkQueue[i + 1].lang,
                  slow,
                );
              }
            };
            audio.onended = () => finish(epoch === playbackEpoch ? 'ended' : 'stopped');
            audio.onerror = () => finish('error');
            audio.onpause = () => {
              if (epoch !== playbackEpoch) finish('stopped');
            };

            audio
              .play()
              .then(() => {
                notifyStart();
                if (!nextBlobPromise && i + 1 < chunkQueue.length) {
                  nextBlobPromise = fetchServerTtsAudioBlob(
                    chunkQueue[i + 1].text,
                    chunkQueue[i + 1].lang,
                    slow,
                  );
                }
              })
              .catch(() => finish('autoplay_blocked'));
          },
        );

        if (playOutcome === 'autoplay_blocked') {
          stopBrowserSpeech();
          options?.onEnd?.();
          return { usedServerTts: false, missingTamilVoice: false, autoplayBlocked: true };
        }
        if (playOutcome === 'stopped' || epoch !== playbackEpoch) {
          releaseActiveAudio();
          return { usedServerTts: true, missingTamilVoice: false };
        }
        if (playOutcome === 'ended') {
          playedAnyServerChunk = true;
        }
      }

      if (playedAnyServerChunk) {
        if (epoch === playbackEpoch) {
          stopBrowserSpeech();
          options?.onEnd?.();
        }
        return { usedServerTts: true, missingTamilVoice: false };
      }
    } catch {
      // Fall back cleanly to browser Web Speech API below
    }
  }

  if (epoch !== playbackEpoch) {
    return { usedServerTts: false, missingTamilVoice: false };
  }

  const browserRes = await speakBrowserSegments(nonEmpty, options);
  return {
    usedServerTts: false,
    missingTamilVoice: browserRes.missingTamilVoice,
  };
}

export interface AudioClipRecorder {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

export async function createAudioClipRecorder(): Promise<AudioClipRecorder> {
  if (
    typeof window === 'undefined' ||
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === 'undefined'
  ) {
    throw new Error('Microphone audio recording is not supported in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
  const recorder = preferredMime
    ? new MediaRecorder(stream, { mimeType: preferredMime })
    : new MediaRecorder(stream);

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  recorder.start(250);

  return {
    stop: () =>
      new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const mimeType = recorder.mimeType || 'audio/webm';
          resolve(new Blob(chunks, { type: mimeType }));
        };
        recorder.onerror = () => {
          stream.getTracks().forEach((t) => t.stop());
          reject(new Error('Audio recording failed.'));
        };
        if (recorder.state !== 'inactive') {
          if (recorder.state === 'recording') {
            try {
              recorder.requestData();
            } catch {
              // Ignore if browser rejects requestData before stop
            }
          }
          recorder.stop();
        } else {
          stream.getTracks().forEach((t) => t.stop());
          resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
        }
      }),
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore stop errors on cleanup
      }
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}

export async function transcribeAudioClip(
  audioBlob: Blob,
  language: 'ta-IN' | 'en-IN' | 'auto',
): Promise<{ mode: string; transcript: string }> {
  const formData = new FormData();
  const ext = audioBlob.type.includes('mp4') ? 'mp4' : 'webm';
  formData.append('audio', audioBlob, `question.${ext}`);
  formData.append('language', language);

  const res = await fetch('/api/v1/ai/stt', {
    method: 'POST',
    body: formData,
  });

  const json = (await res.json()) as {
    ok?: boolean;
    data?: { mode: string; transcript: string };
    error?: { message?: string };
  };

  if (!res.ok || !json.ok || !json.data) {
    throw new Error(json.error?.message || 'Unable to transcribe recorded audio.');
  }

  return json.data;
}
