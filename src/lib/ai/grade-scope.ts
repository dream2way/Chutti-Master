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

export function isAutoSubject(subject: string): boolean {
  const normalized = subject.trim().toLowerCase();
  return !normalized || normalized === 'auto' || normalized === 'all' || normalized === 'all subjects';
}

const SUBJECT_DETECTION_RULES: Array<{ names: string[]; pattern: RegExp }> = [
  {
    names: ['English', 'English Phonics & Stories'],
    pattern:
      /\b(english|poem|poetry|sonnet|stanza|poetic\s+device|figure\s+of\s+speech|alliteration|metaphor|simile|personification|oxymoron|anaphora|rhyme\s+scheme|rhyming\s+words?|grammar|active\s+voice|passive\s+voice|reported\s+speech|preposition|conjunction|modal|tense|synonym|antonym|idiom|phrase|clause|essay|letter\s+writing|prose|supplementary|his\s+first\s+flight|life\s+poem|poem\s+life|grumble\s+family|zigzag|i\s+am\s+every\s+woman|the\s+attic|ant\s+and\s+the\s+cricket|aged\s+mother|the\s+tempest|tempest|prospero|miranda|no\s+men\s+are\s+foreign|secret\s+of\s+the\s+machines|little\s+hero\s+of\s+holland|house\s+on\s+elm\s+street|last\s+lesson|tech\s+bloomers|som\s+krishnan|mulan|aditya\s+sanyal)\b/i,
  },
  {
    names: ['Tamil', 'Tamil Early Letters & Rhymes', 'Tamil Early Phonics'],
    pattern:
      /\b(tamil|thirukkural|ilakkanam|seyyul)\b|தமிழ்|திருக்குறள்|இலக்கணம்|செய்யுள்|எழுத்து|சொல்|பொருள்|யாப்பு|அணி|அன்னை\s*மொழியே|காற்றே\s*வா|முல்லைப்பாட்டு|காசிகாண்டம்|மலைபடுகடாம்|பெருமாள்\s*திருமொழி|பரிபாடல்|திருவிளையாட|கம்பராமாயணம்|சிலப்பதிகாரம்|தேம்பாவணி|காலக்கணிதம்|விருந்தோம்பல்/i,
  },
  {
    names: ['Science', 'EVS', 'Environmental Awareness', 'Physics', 'Chemistry', 'Biology', 'Botany', 'Zoology'],
    pattern:
      /\b(science|physics|chemistry|biology|optics|presbyopia|myopia|hypermetropia|lens|concave|convex|refraction|dispersion|snell|focal\s+length|newton|inertia|momentum|gravitation|ohm'?s\s+law|resistor|circuit|ampere|volt|watt|joule|thermal|specific\s+heat|latent\s+heat|boyle|charles|ideal\s+gas|avogadro|mole|periodic\s+table|alkane|alkene|alkyne|carbon\s+compound|ethanol|ethanoic|soap|detergent|acid|base|ph\s+scale|metallurgy|alloy|corrosion|solution|solute|solvent|radioactivity|nuclear|isotope|photosynthesis|plant\s+anatomy|xylem|phloem|transpiration|respiration|dna|genetics|heredity|mendel|chromosome|evolution|nervous\s+system|neuron|endocrine|hormone|insulin|vaccine|evs|living\s+things?)\b|ஒளியியல்|இயற்பியல்|வேதியியல்|உயிரியல்|அறிவியல்|லென்ஸ்|வெப்பம்|மின்சாரம்|அணு|கார்பன்|சூழ்நிலையியல்|நிலைமம்|உந்தம்/i,
  },
  {
    names: ['Social Science', 'History', 'Geography', 'Civics', 'Economics', 'Political Science'],
    pattern:
      /\b(social\s+science|history|geography|civics|economics|world\s+war|imperialism|treaty\s+of\s+versailles|league\s+of\s+nations|united\s+nations|fascism|nazism|cold\s+war|1857|vellore\s+revolt|velu\s+nachiyar|kattabomman|freedom\s+struggle|swadeshi|non-cooperation|civil\s+disobedience|quit\s+india|gandhi|periyar|justice\s+party|constitution|fundamental\s+rights|democracy|parliament|judiciary|prime\s+minister|supreme\s+court|panchsheel|saarc|brics|monsoon|western\s+ghats|eastern\s+ghats|deccan|plateau|climate|soil|river|irrigation|gdp|per\s+capita|globalization|national\s+income|gst|food\s+security|green\s+revolution)\b|சமூக\s+அறிவியல்|வரலாறு|புவியியல்|குடிமையியல்|பொருளியல்|சுதந்திர|அரசியலமைப்பு|பருவமழை/i,
  },
  {
    names: ['Mathematics', 'Early Numbers & Shapes', 'Business Maths and Statistics', 'Statistics'],
    pattern:
      /\b(math|maths|mathematics|algebra|quadratic|polynomial|discriminant|euclid|modular|congruence|arithmetic\s+progression|geometric\s+progression|trigonometry|sine|cosine|tan|cot|sec|cosec|geometry|triangle|thales|pythagoras|tangent|circle|coordinate|slope|midpoint|collinear|mensuration|cylinder|cone|sphere|hemisphere|frustum|volume|surface\s+area|probability|statistics|standard\s+deviation|variance|matrices|matrix|hcf|lcm|gcd|relation|function|codomain|calculus|derivative|integral)\b|கணிதம்|இயற்கணிதம்|வடிவியல்|முக்கோணம்|முக்கோணவியல்|நிகழ்தகவு|அணிகள்|பெருக்கல்|கூட்டல்|தேற்றம்/i,
  },
  {
    names: ['Computer Science', 'Computer Applications'],
    pattern:
      /\b(computer\s+science|computer\s+applications|python|c\+\+|sql|database|algorithm|flowchart|boolean|html|php|network)\b|கணினி\s+அறிவியல்|கணினி\s+பயன்பாடுகள்/i,
  },
  {
    names: ['Accountancy', 'Commerce'],
    pattern:
      /\b(accountancy|commerce|ledger|journal|balance\s+sheet|trial\s+balance|depreciation|partnership|company\s+accounts|share\s+capital|marketing|consumer)\b|கணக்குப்பதிவியல்|வணிகவியல்/i,
  },
];

export function inferSubjectFromQuestion(
  question: string,
  eligibleSubjects: readonly string[],
): string | null {
  for (const rule of SUBJECT_DETECTION_RULES) {
    if (!rule.pattern.test(question)) continue;
    const match = eligibleSubjects.find((subj) =>
      rule.names.some((alias) => alias.toLowerCase() === subj.toLowerCase()),
    );
    if (match) {
      return match;
    }
  }
  return null;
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

  const subjectAllowed =
    isAutoSubject(params.subject) ||
    eligibleSubjects.some((s) => s.toLowerCase() === requestedSubject);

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
