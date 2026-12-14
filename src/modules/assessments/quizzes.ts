export interface QuizQuestion {
  id: string;
  subject: string;
  difficulty: 'easy' | 'medium' | 'advanced';
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

export const SAMPLE_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'q1',
    subject: 'Mathematics',
    difficulty: 'easy',
    question: 'Which number is a prime number?',
    options: ['9', '11', '15', '21'],
    correctAnswer: '11',
    explanation: '11 has only two factors: 1 and 11. The others are divisible by 3.',
  },
  {
    id: 'q2',
    subject: 'Science',
    difficulty: 'easy',
    question: 'What gas do plants absorb from the atmosphere for photosynthesis?',
    options: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen'],
    correctAnswer: 'Carbon dioxide',
    explanation: 'Plants combine carbon dioxide, water, and sunlight using chlorophyll to produce food.',
  },
  {
    id: 'q3',
    subject: 'English',
    difficulty: 'medium',
    question: 'Choose the sentence written in the present perfect tense.',
    options: [
      'She writes her homework daily.',
      'She has finished her science revision.',
      'She wrote a letter yesterday.',
      'She will revise tomorrow.',
    ],
    correctAnswer: 'She has finished her science revision.',
    explanation: '"Has finished" uses has + past participle, which forms the present perfect tense.',
  },
];

export const EXAM_MODES = [
  { id: 'daily', title: 'Daily Quiz', subtitle: '5–10 minute habit builder', status: 'Ready' },
  { id: 'weekly', title: 'Weekly Test', subtitle: 'Check weekly chapter mastery', status: 'Ready' },
  { id: 'model', title: 'Model Exam', subtitle: 'Timed TN State Board pattern (Phase 8 server timer)', status: 'Preview' },
] as const;
