import { describe, expect, it } from 'vitest';
import {
  findVoiceForLang,
  formatTextForNeuralTts,
  formatTextForSpeech,
  splitMixedScriptSegments,
  splitSpeechChunks,
} from '@/lib/voice/browser-speech';

function fakeVoice(name: string, lang: string, localService = true): SpeechSynthesisVoice {
  return {
    name,
    lang,
    localService,
    default: false,
    voiceURI: name,
  };
}

describe('Fluent browser voice selection and speech formatting', () => {
  it('prefers Natural/Google fluent voices over robotic Windows SAPI voices', () => {
    const voices = [
      fakeVoice('Microsoft David - English (United States)', 'en-US', true),
      fakeVoice('Microsoft Zira - English (United States)', 'en-US', true),
      fakeVoice('Google US English', 'en-US', false),
      fakeVoice('Microsoft Neerja Online (Natural) - English (India)', 'en-IN', false),
      fakeVoice('Microsoft Pallavi Online (Natural) - Tamil (India)', 'ta-IN', false),
    ];

    const bestEn = findVoiceForLang(voices, 'en-IN');
    const bestTa = findVoiceForLang(voices, 'ta-IN');

    expect(bestEn?.name).toBe('Microsoft Neerja Online (Natural) - English (India)');
    expect(bestTa?.name).toBe('Microsoft Pallavi Online (Natural) - Tamil (India)');
  });

  it('formats math expressions and symbols into natural spoken phrasing', () => {
    const english = formatTextForSpeech('[Class 8 · Mathematics] (a + b)^2 = a^2 + 2ab + b^2', 'en-IN');
    expect(english).not.toContain('[Class 8');
    expect(english).toContain('squared');
    expect(english).toContain('equals');

    const tamil = formatTextForSpeech('வகுப்பு 8 · கணிதம் (a + b)^2 = a^2', 'ta-IN');
    expect(tamil).toContain('வர்க்கம்');
    expect(tamil).toContain('சமம்');
  });

  it('splits mixed Tamil and English script into separate language utterances', () => {
    const segments = splitMixedScriptSegments(
      'வகுப்பு 8 பாடம்: Standard algebraic identity explains squares',
      'ta-IN',
    );
    expect(segments.some((s) => s.lang === 'ta-IN')).toBe(true);
    expect(segments.some((s) => s.lang === 'en-IN')).toBe(true);
  });

  it('chunks long neural TTS explanations without truncating later sentences', () => {
    const sentence = 'ஒரு நாற்கரத்தின் நான்கு உட்கோணங்களின் கூடுதல் 360° ஆகும்.';
    const longLesson = Array.from({ length: 28 }, (_, idx) => `${idx + 1}. ${sentence}`).join('\n');
    const clean = formatTextForNeuralTts(longLesson, 'ta-IN');
    const chunks = splitSpeechChunks(clean, 1350);

    expect(clean).toContain('டிகிரி');
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.every((c) => c.length <= 1350)).toBe(true);
    expect(chunks[chunks.length - 1]).toContain('28.');
  });
});
