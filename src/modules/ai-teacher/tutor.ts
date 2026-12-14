import type { SourceCitation, TutorMode } from '@/types/domain';
import { filterPermittedSources, type GroundedSourceCandidate } from '@/lib/ai/grounding';

export interface TutorMessage {
  id: string;
  role: 'bot' | 'user';
  text: string;
  tamilPart?: string;
  modeUsed?: TutorMode;
  citations?: SourceCitation[];
  evidenceNote?: string;
}

const DEMO_SOURCE_CANDIDATES: GroundedSourceCandidate[] = [
  {
    sourceDocumentId: 'demo-pending-tn8-sci',
    textbookTitle: 'TN State Board Class 8 Science (Sample)',
    edition: '2026-27',
    chapterTitle: 'Plant Kingdom & Photosynthesis',
    pageNumber: 42,
    licenceStatus: 'pending_verification',
    workflowStatus: 'review_required',
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel: '8',
    medium: 'english',
  },
];

export function generateStarterTutorReply(input: {
  question: string;
  mode: TutorMode;
  subject: string;
}): TutorMessage {
  // Enforce Phase 6 grounding invariant: never emit textbook citations
  // unless workflowStatus === 'published' and licenceStatus === 'cleared'.
  const permittedCitations = filterPermittedSources(DEMO_SOURCE_CANDIDATES, {
    boardCode: 'TN_STATE',
    academicYear: '2026-27',
    classLevel: '8',
    medium: 'english',
  });

  const modeGuidance: Record<TutorMode, string> = {
    simple:
      'Step 1: Break the idea into one clear everyday example. Step 2: Connect it to your Class 8 lesson.',
    slow:
      'Slow Learning Mode: Let us take just one small piece at a time. First, tell me which word in this question feels unfamiliar, and we will build from there.',
    hint_first:
      'Hint-First Mode: Before showing the final answer, here is your first clue — look at the key quantity or process mentioned in the question. What do you think changes first?',
    practice:
      'Practice Ladder (Easy → Medium → Advanced): Try a quick 1-step check first, then we will try a harder textbook-style question.',
  };

  return {
    id: `bot-${Date.now()}`,
    role: 'bot',
    modeUsed: input.mode,
    text: `[Demo preview · ${input.subject}] Good question! ${modeGuidance[input.mode]}`,
    citations: permittedCitations,
    evidenceNote:
      permittedCitations.length === 0
        ? 'No textbook citation attached: live OpenAI RAG & licence-cleared curriculum chunks are pending Phase 5–6 integration.'
        : undefined,
  };
}
