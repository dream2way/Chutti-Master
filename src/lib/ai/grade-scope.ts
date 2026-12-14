import type { ClassLevel, Medium } from '@/types/domain';
import { TN_CLASS_SUBJECT_MAP, TN_HIGHER_SECONDARY_GROUPS } from '@/modules/curriculum/data';

export interface GradeScopeCheckResult {
  allowed: boolean;
  eligibleSubjects: readonly string[];
  reason?:
    | 'subject_not_in_grade'
    | 'other_grade_requested'
    | 'non_study_knowledge'
    | 'out_of_grade_advanced_topic';
  refusalMessage?: string;
  tamilRefusal?: string;
}

const UKG_SUBJECT_ALIASES = [
  'Tamil Early Letters & Rhymes',
  'Tamil Early Phonics',
  'English Phonics & Stories',
  'Early Numbers & Shapes',
  'Environmental Awareness',
] as const;

const CLASS_TOKEN_REGEX =
  /\b(?:class|grade|std|standard)\s*(ukg|lkg|[1-9]|1[0-2])\b|\b(1[0-2]|[1-9])(?:st|nd|rd|th)\s*(?:class|grade|std|standard)\b|(?:^|[\s,(])(plus\s*one|plus\s*two|\+1|\+2)\b/i;

const COMPETITIVE_OR_COLLEGE_REGEX =
  /\b(jee|neet|upsc|ias|ips|gate|cat\s+exam|gmat|gre|ielts|toefl|sat\s+exam|mbbs|b\.?tech|b\.?sc|m\.?sc|phd|college\s+level|university\s+level|postgraduate|undergraduate)\b/i;

const NON_STUDY_KNOWLEDGE_REGEX =
  /\b(ipl|world\s+cup\s+score|cricket\s+match\s+score|football\s+match|movie\s+review|box\s+office|celebrity|actor|actress|netflix|pubg|free\s+fire|gta\s*5|minecraft\s+cheat|stock\s+market|bitcoin|crypto|cryptocurrency|forex|trading\s+tips|betting|gambling|horoscope|astrology|zodiac|cooking\s+recipe|biryani\s+recipe|dating\s+advice|girlfriend|boyfriend|election\s+results|political\s+party|hack\s+wifi|crack\s+password)\b/i;

const ADVANCED_HIGHER_GRADE_TOPICS_REGEX =
  /\b(quantum\s+chromodynamics|quantum\s+field\s+theory|string\s+theory|general\s+relativity|schrodinger\s+equation|multivariable\s+calculus|partial\s+differential\s+equation|laplace\s+transform|fourier\s+transform|eigenvalue|organic\s+synthesis\s+mechanism|macroeconomics\s+policy|pharmacokinetics)\b/i;

function normalizeGradeToken(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'plus one' || lower === '+1') return '11';
  if (lower === 'plus two' || lower === '+2') return '12';
  return lower.toUpperCase();
}

export function formatGradeLabel(classLevel: ClassLevel): string {
  return classLevel === 'UKG' ? 'UKG' : `Class ${classLevel}`;
}

export function getEligibleSubjectNamesForGrade(
  classLevel: ClassLevel,
  subjectGroup?: string,
): readonly string[] {
  if (classLevel === 'UKG') {
    return UKG_SUBJECT_ALIASES;
  }

  if ((classLevel === '11' || classLevel === '12') && subjectGroup) {
    const matchedGroup = TN_HIGHER_SECONDARY_GROUPS.find(
      (g) =>
        g.code.toLowerCase() === subjectGroup.trim().toLowerCase() ||
        g.label.toLowerCase().includes(subjectGroup.trim().toLowerCase()),
    );
    if (matchedGroup) {
      return matchedGroup.subjects;
    }
  }

  return TN_CLASS_SUBJECT_MAP[classLevel];
}

export function checkGradeAndStudyScope(params: {
  question: string;
  subject: string;
  classLevel: ClassLevel;
  medium: Medium;
  subjectGroup?: string;
}): GradeScopeCheckResult {
  const gradeLabel = formatGradeLabel(params.classLevel);
  const eligibleSubjects = getEligibleSubjectNamesForGrade(
    params.classLevel,
    params.subjectGroup,
  );
  const requestedSubject = params.subject.trim().toLowerCase();

  const subjectAllowed = eligibleSubjects.some(
    (s) => s.toLowerCase() === requestedSubject,
  );

  if (!subjectAllowed) {
    return {
      allowed: false,
      eligibleSubjects,
      reason: 'subject_not_in_grade',
      refusalMessage: `Your account is enrolled in ${gradeLabel}. I can only teach subjects from your ${gradeLabel} syllabus (${eligibleSubjects.join(', ')}). I cannot teach "${params.subject}" outside your grade.`,
      tamilRefusal: `நீங்கள் ${gradeLabel} வகுப்பில் உள்ளீர்கள். உங்கள் வகுப்புப் பாடங்களை மட்டுமே (${eligibleSubjects.join(', ')}) நான் கற்பிக்க முடியும்.`,
    };
  }

  const classMatch = params.question.match(CLASS_TOKEN_REGEX);
  if (classMatch) {
    const rawGrade = classMatch[1] ?? classMatch[2] ?? classMatch[3] ?? '';
    const requestedGrade = normalizeGradeToken(rawGrade);
    if (requestedGrade && requestedGrade !== params.classLevel.toUpperCase()) {
      const requestedLabel =
        requestedGrade === 'UKG' || requestedGrade === 'LKG'
          ? requestedGrade
          : `Class ${requestedGrade}`;
      return {
        allowed: false,
        eligibleSubjects,
        reason: 'other_grade_requested',
        refusalMessage: `You asked about ${requestedLabel}, but your account is enrolled in ${gradeLabel}. I only teach ${gradeLabel} studies and do not provide lessons from other grades.`,
        tamilRefusal: `உங்கள் கணக்கு ${gradeLabel} வகுப்பிற்கு மட்டுமே உரியது. பிற வகுப்புப் பாடங்களை (${requestedLabel}) நான் கற்பிக்க மாட்டேன்.`,
      };
    }
  }

  if (COMPETITIVE_OR_COLLEGE_REGEX.test(params.question)) {
    return {
      allowed: false,
      eligibleSubjects,
      reason: 'other_grade_requested',
      refusalMessage: `I only teach ${gradeLabel} school studies for your enrolled account. College, university, or external competitive exam topics are not provided.`,
      tamilRefusal: `உங்கள் ${gradeLabel} பள்ளிப் பாடங்களை மட்டுமே நான் கற்பிப்பேன். கல்லூரி அல்லது வெளித் தேர்வுத் தகவல்களை வழங்க மாட்டேன்.`,
    };
  }

  if (NON_STUDY_KNOWLEDGE_REGEX.test(params.question)) {
    return {
      allowed: false,
      eligibleSubjects,
      reason: 'non_study_knowledge',
      refusalMessage: `I am your ${gradeLabel} AI Teacher and only teach ${gradeLabel} school studies (${params.subject}). I do not provide outside general knowledge or non-study topics.`,
      tamilRefusal: `நான் உங்கள் ${gradeLabel} பள்ளிப் பாடங்களை மட்டுமே கற்பிக்கும் AI ஆசிரியர். பாடத்திற்கு வெளியேயுள்ள தகவல்களை வழங்க மாட்டேன்.`,
    };
  }

  const numericGrade = params.classLevel === 'UKG' ? 0 : Number(params.classLevel);
  if (numericGrade <= 10 && ADVANCED_HIGHER_GRADE_TOPICS_REGEX.test(params.question)) {
    return {
      allowed: false,
      eligibleSubjects,
      reason: 'out_of_grade_advanced_topic',
      refusalMessage: `I can only teach ${gradeLabel} (${params.subject}) studies from your enrolled grade syllabus. I cannot cite a textbook page or teach advanced topics outside ${gradeLabel}.`,
      tamilRefusal: `இந்தத் தலைப்பு உங்கள் ${gradeLabel} பாடத்திட்டத்திற்கு அப்பாற்பட்டது. உங்கள் வகுப்புப் பாடங்களை மட்டுமே கற்பிக்க முடியும்.`,
    };
  }

  return {
    allowed: true,
    eligibleSubjects,
  };
}
