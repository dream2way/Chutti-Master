import type { ClassLevel } from '@/types/domain';
import {
  getBundledRecordsForClassLevel,
  type KnowledgeConceptRecord,
} from '@/modules/curriculum/knowledge-bank';
import type { ExamKind, ExamPaper, ExamQuestion } from './exam-service';

const DEMO_TEACHER_APPROVER_ID = '00000000-0000-4000-8000-000000000003';

/**
 * Published TN State Board Class 10 Samacheer Kalvi assessments across all 5 core subjects.
 */
export const CLASS_10_EXAMS: ExamPaper[] = [
  {
    id: 'exam-c10-daily-mixed',
    examKind: 'daily_quiz',
    title: 'Class 10 Daily Mixed Practice (All 5 Subjects)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'All Subjects',
    durationMinutes: 10,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-dq-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Relations and Functions (உறவுகளும் சார்புகளும்)',
        learningObjective: 'Compute cardinality n(A × B) of Cartesian product',
        prompt: 'If n(A) = 3 and n(B) = 4, what is n(A × B)? (n(A) = 3, n(B) = 4 எனில் n(A × B) மதிப்பு என்ன?)',
        options: ['7', '12', '1', '64'],
        answerKey: '12',
        marks: 1,
        explanation: 'n(A × B) = n(A) × n(B) = 3 × 4 = 12.',
      },
      {
        id: 'c10-dq-2',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Laws of Motion (இயக்க விதிகள்)',
        learningObjective: 'Identify SI unit of linear momentum / Newton laws',
        prompt: 'What is the SI unit of linear momentum? (நேர்க்கோட்டு உந்தத்தின் SI அலகு யாது?)',
        options: ['kg m/s', 'N m', 'kg/m', 'Joule'],
        answerKey: 'kg m/s',
        marks: 1,
        explanation: 'Linear momentum p = m × v, so its SI unit is kg m/s.',
      },
      {
        id: 'c10-dq-3',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'History 1: Outbreak of World War I (முதல் உலகப்போர்)',
        learningObjective: 'Recall year of outbreak of World War I',
        prompt: 'In which year did World War I break out? (முதல் உலகப்போர் எந்த ஆண்டு தொடங்கியது?)',
        options: ['1911', '1914', '1918', '1939'],
        answerKey: '1914',
        marks: 1,
        explanation: 'World War I began in 1914 and ended in 1918.',
      },
      {
        id: 'c10-dq-4',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Unit 1: His First Flight, Life & The Tempest',
        learningObjective: 'Recall the author of Class 10 Unit 1 prose His First Flight',
        prompt: 'Who wrote the prose lesson "His First Flight" in Class 10 English Unit 1?',
        options: ["Liam O'Flaherty", 'Henry Van Dyke', 'William Shakespeare', 'Alphonse Daudet'],
        answerKey: "Liam O'Flaherty",
        marks: 1,
        explanation: '"His First Flight" was written by Liam O\'Flaherty.',
      },
      {
        id: 'c10-dq-5',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'இயல் 1: மொழி, மனிதம் — அன்னை மொழியே',
        learningObjective: 'Identify author of Class 10 Tamil Unit 1 poem அன்னை மொழியே',
        prompt: '"அன்னை மொழியே" என்ற பாடலை இயற்றியவர் யார்? (Who composed the poem Annai Mozhiye?)',
        options: ['பாவலரேறு பெருஞ்சித்திரனார்', 'பாரதியார்', 'கண்ணதாசன்', 'சுரதா'],
        answerKey: 'பாவலரேறு பெருஞ்சித்திரனார்',
        marks: 1,
        explanation: 'அன்னை மொழியே பாடல் பாவலரேறு பெருஞ்சித்திரனார் அவர்களின் கனிச்சாறு தொகுப்பில் உள்ளது.',
      },
    ],
  },
  {
    id: 'exam-c10-maths-weekly',
    examKind: 'weekly_test',
    title: 'Class 10 Mathematics Weekly Test (TN State Board)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Mathematics',
    durationMinutes: 25,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-math-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Relations and Functions (உறவுகளும் சார்புகளும்)',
        learningObjective: 'Count total functions from set A to set B',
        prompt: 'If n(A) = p and n(B) = q, how many total functions exist from A to B? (A-யிலிருந்து B-க்கு அமையும் மொத்த சார்புகளின் எண்ணிக்கை)',
        options: ['p × q', 'p^q', 'q^p', '2^(pq)'],
        answerKey: 'q^p',
        marks: 1,
        explanation: 'Each of the p elements in A can map to any of the q elements in B, giving q^p functions.',
      },
      {
        id: 'c10-math-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Numbers and Sequences (எண்களும் தொடர்வரிசைகளும்)',
        learningObjective: 'Compute nth term of an Arithmetic Progression (AP)',
        prompt: 'What is the 10th term of the AP 3, 7, 11, 15, ...? (3, 7, 11, 15, ... என்ற கூட்டுத்தொடரின் 10-வது உறுப்பு என்ன?)',
        options: ['35', '39', '43', '40'],
        answerKey: '39',
        marks: 2,
        explanation: 'Here a = 3, d = 4. t_10 = a + (10 - 1)d = 3 + 9(4) = 39.',
      },
      {
        id: 'c10-math-3',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'Algebra (இயற்கணிதம்)',
        learningObjective: 'Classify roots using discriminant Δ = b² - 4ac',
        prompt: 'When the discriminant Δ = b² - 4ac equals ________, a quadratic equation has real and equal roots.',
        answerKey: '0',
        marks: 1,
        explanation: 'If Δ = 0, both roots equal -b/(2a), meaning real and equal roots.',
      },
      {
        id: 'c10-math-4',
        questionType: 'match',
        difficulty: 'medium',
        chapterTitle: 'Mensuration (அளவியல்)',
        learningObjective: 'Recall curved surface area formula of a right circular cylinder',
        prompt: 'Match the Curved Surface Area (CSA) of a right circular cylinder of radius r and height h:',
        options: ['πr²h', '2πrh', 'πrl', '4πr²'],
        answerKey: '2πrh',
        marks: 2,
        explanation: 'CSA of a cylinder is 2πrh, while πr²h is its volume.',
      },
      {
        id: 'c10-math-5',
        questionType: 'short_answer',
        difficulty: 'advanced',
        chapterTitle: 'Geometry (வடிவியல் — தேல்ஸ் தேற்றம்)',
        learningObjective: 'State Thales Theorem (Basic Proportionality Theorem)',
        prompt: 'State Thales Theorem (Basic Proportionality Theorem) in Tamil or English. (தேல்ஸ் தேற்றத்தின் கூற்றை எழுதுக.)',
        answerKey: 'A line drawn parallel to one side of a triangle divides the other two sides in the same ratio',
        marks: 3,
        explanation: 'If a straight line is drawn parallel to one side of a triangle intersecting the other two sides, then it divides the two sides in the same ratio.',
      },
    ],
  },
  {
    id: 'exam-c10-science-weekly',
    examKind: 'weekly_test',
    title: 'Class 10 Science Weekly Test (Physics, Chemistry & Biology)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Science',
    durationMinutes: 25,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-sci-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Laws of Motion (இயக்க விதிகள்)',
        learningObjective: 'Apply Newton Second Law F = ma',
        prompt: 'Which Newton law states that force is proportional to the rate of change of momentum (F = ma)?',
        options: ['First Law', 'Second Law', 'Third Law', 'Law of Gravitation'],
        answerKey: 'Second Law',
        marks: 1,
        explanation: "Newton's Second Law relates net external force directly to rate of change of momentum (F = ma).",
      },
      {
        id: 'c10-sci-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Optics (ஒளியியல்)',
        learningObjective: 'Identify dispersion color with minimum deviation',
        prompt: 'During dispersion of white light through a glass prism, which colour bends the least? (நிறப்பிரிகையில் குறைந்த விலகல் அடையும் நிறம் எது?)',
        options: ['Violet (ஊதா)', 'Blue (நீலம்)', 'Green (பச்சை)', 'Red (சிவப்பு)'],
        answerKey: 'Red (சிவப்பு)',
        marks: 1,
        explanation: 'Red light has the longest wavelength in the visible spectrum and experiences the least deviation.',
      },
      {
        id: 'c10-sci-3',
        questionType: 'fill_blank',
        difficulty: 'easy',
        chapterTitle: 'Electricity (மின்னோட்டவியல்)',
        learningObjective: "Recall SI unit of electric current and Ohm's law",
        prompt: 'The SI unit of electric resistance (மின்தடை) is ________.',
        answerKey: 'ohm',
        marks: 1,
        explanation: "By Ohm's Law R = V / I, resistance is measured in ohm (Ω).",
      },
      {
        id: 'c10-sci-4',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Solutions (கரைசல்கள்)',
        learningObjective: 'Distinguish saturated and unsaturated solutions',
        prompt: 'In an aqueous solution, the universal solvent is: (நீர்க்கரைசலில் கரைப்பானாகச் செயல்படுவது எது?)',
        options: ['Alcohol', 'Water', 'Ether', 'Benzene'],
        answerKey: 'Water',
        marks: 1,
        explanation: 'An aqueous solution always uses water as the solvent.',
      },
      {
        id: 'c10-sci-5',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Genetics / Heredity (மரபியல்)',
        learningObjective: 'Explain why Mendel chose pea plants and state monohybrid ratio',
        prompt: 'State the phenotypic ratio of a Mendelian monohybrid cross and give one reason why Mendel chose garden pea plants.',
        answerKey: '3:1 phenotypic ratio; short life span and clear contrasting traits',
        marks: 3,
        explanation: 'Monohybrid F2 phenotypic ratio is 3:1; pea plants have a short life cycle, bisexual flowers, and distinct contrasting traits.',
      },
    ],
  },
  {
    id: 'exam-c10-social-weekly',
    examKind: 'weekly_test',
    title: 'Class 10 Social Science Weekly Test (History, Geography, Civics & Economics)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Social Science',
    durationMinutes: 25,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-soc-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'History 8: Nationalism: Gandhian Phase (தேசியம்: காந்திய காலகட்டம்)',
        learningObjective: 'Identify year of Dandi Salt March',
        prompt: 'In which year did Mahatma Gandhi lead the Salt March to Dandi? (தண்டி உப்பு சத்தியாக்கிரகம் எந்த ஆண்டு நடைபெற்றது?)',
        options: ['1920', '1930', '1942', '1947'],
        answerKey: '1930',
        marks: 1,
        explanation: 'Gandhiji launched the Civil Disobedience Movement with the Dandi Salt March in 1930.',
      },
      {
        id: 'c10-soc-2',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Geography 6: Physical Geography of Tamil Nadu (தமிழ்நாடு - இயற்கைப் பிரிவுகள்)',
        learningObjective: 'Identify highest peak in Tamil Nadu',
        prompt: 'Which is the highest peak in Tamil Nadu? (தமிழ்நாட்டின் மிக உயர்ந்த சிகரம் எது?)',
        options: ['Anaimudi', 'Doddabetta', 'Mahendragiri', 'Shervaroy'],
        answerKey: 'Doddabetta',
        marks: 1,
        explanation: 'Doddabetta (2,637 m) in the Nilgiris is the highest peak in Tamil Nadu.',
      },
      {
        id: 'c10-soc-3',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'Civics 1: Indian Constitution (இந்திய அரசியலமைப்பு)',
        learningObjective: 'Recall Fundamental Rights & Drafting Committee Chairman',
        prompt: 'Dr. B. R. ________ was the Chairman of the Drafting Committee of the Indian Constitution.',
        answerKey: 'Ambedkar',
        marks: 1,
        explanation: 'Dr. B. R. Ambedkar chaired the Constitution Drafting Committee.',
      },
      {
        id: 'c10-soc-4',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Economics 1: Gross Domestic Product and its Growth (மொத்த உள்நாட்டு உற்பத்தி)',
        learningObjective: 'Define GDP and sectors of the Indian economy',
        prompt: 'Which sector contributes the largest share to India’s Gross Domestic Product (GDP)? (இந்தியாவின் GDP-யில் அதிகப் பங்களிப்பு அளிக்கும் துறை எது?)',
        options: ['Primary Sector (Agriculture)', 'Secondary Sector (Industry)', 'Tertiary Sector (Services)', 'Mining Only'],
        answerKey: 'Tertiary Sector (Services)',
        marks: 1,
        explanation: 'The Tertiary (Services) sector is the largest contributor to India’s GDP.',
      },
      {
        id: 'c10-soc-5',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Economics 5: Industrial Clusters in Tamil Nadu',
        learningObjective: 'Name major industrial clusters in Tamil Nadu',
        prompt: 'Name any two major industrial clusters in Tamil Nadu and the cities associated with them.',
        answerKey: 'Chennai automotive cluster; Tiruppur knitwear / Coimbatore textile cluster',
        marks: 3,
        explanation: 'Tamil Nadu is known for Chennai (automobiles), Tiruppur (knitwear), Coimbatore (textiles/engineering), and Sivakasi (fireworks/printing).',
      },
    ],
  },
  {
    id: 'exam-c10-english-weekly',
    examKind: 'weekly_test',
    title: 'Class 10 English Weekly Test (Prose, Poetry & Supplementary)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'english',
    subject: 'English',
    durationMinutes: 20,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-eng-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Unit 1: His First Flight, Life & The Tempest',
        learningObjective: 'Understand character motivation in His First Flight',
        prompt: 'What finally motivated the young seagull in "His First Flight" to dive off the ledge?',
        options: [
          'A loud thunderclap',
          'Maddened by hunger at the sight of fish held by its mother',
          'A storm blowing across the sea',
          'Guidance from a passing ship',
        ],
        answerKey: 'Maddened by hunger at the sight of fish held by its mother',
        marks: 1,
        explanation: 'Overcome by hunger, the young seagull dived for the piece of fish in its mother’s beak and began to fly.',
      },
      {
        id: 'c10-eng-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Unit 4: The Attic, The Ant and the Cricket & The Aged Mother',
        learningObjective: 'Identify moral of The Ant and the Cricket',
        prompt: 'In the poem "The Ant and the Cricket", why did the cricket starve during winter?',
        options: [
          'The ant stole its grain',
          'It sang through the warm summer instead of saving food',
          'Its house flooded in spring',
          'Birds ate all the seeds',
        ],
        answerKey: 'It sang through the warm summer instead of saving food',
        marks: 1,
        explanation: 'The careless cricket failed to store food during summer and suffered in winter.',
      },
      {
        id: 'c10-eng-3',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'Unit 6: The Last Lesson, No Men Are Foreign & Little Hero of Holland',
        learningObjective: 'Recall language theme in The Last Lesson',
        prompt: 'In Alphonse Daudet’s "The Last Lesson", M. Hamel taught his final class in the ________ language.',
        answerKey: 'French',
        marks: 1,
        explanation: 'Berlin ordered only German to be taught in Alsace and Lorraine, making it M. Hamel’s last French lesson.',
      },
      {
        id: 'c10-eng-4',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Unit 1: His First Flight, Life & The Tempest',
        learningObjective: 'Summarize central message of Henry Van Dyke’s poem Life',
        prompt: 'In two sentences, explain the positive outlook toward life expressed in Henry Van Dyke’s poem "Life".',
        answerKey: 'Live joyfully without fear or regret and face every stage of life with courage',
        marks: 3,
        explanation: 'The poet urges moving forward with an unabashed soul, neither mourning the past nor fearing the future.',
      },
    ],
  },
  {
    id: 'exam-c10-tamil-weekly',
    examKind: 'weekly_test',
    title: 'Class 10 Tamil Weekly Test (இயல்கள் 1–7 & இலக்கணம்)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Tamil',
    durationMinutes: 20,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-tam-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'இயல் 1: மொழி, மனிதம் — அன்னை மொழியே, தமிழ்ச்சொல் வளம்',
        learningObjective: 'Identify author of தமிழ்ச்சொல் வளம்',
        prompt: '"தமிழ்ச்சொல் வளம்" என்ற உரைநடைப் பாடத்தின் ஆசிரியர் யார்?',
        options: ['தேவநேயப் பாவாணர்', 'திரு.வி.க', 'மு.வரதராசனார்', 'பரிதிமாற் கலைஞர்'],
        answerKey: 'தேவநேயப் பாவாணர்',
        marks: 1,
        explanation: 'மொழிஞாயிறு தேவநேயப் பாவாணர் தமிழின் சொல் வளத்தை உலக மொழிகளுடன் ஒப்பிட்டு விளக்கியுள்ளார்.',
      },
      {
        id: 'c10-tam-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'இயல் 3: பண்பாடு — காசிக்காண்டம், திருக்குறள், தொகைநிலைத் தொடர்',
        learningObjective: 'Classify தொகைநிலைத் தொடர் grammar',
        prompt: '"வீசுதென்றல்" என்பது எந்தத் தொகைநிலைத் தொடர்? (Identify the compound grammar type)',
        options: ['வேற்றுமைத் தொகை', 'வினைத்தொகை', 'பண்புத்தொகை', 'உம்மைத்தொகை'],
        answerKey: 'வினைத்தொகை',
        marks: 1,
        explanation: 'வீசு + தென்றல் என்பது முக்காலமும் உணர்த்தும் வினைத்தொகை (வீசிய, வீசுகின்ற, வீசும் தென்றல்) ஆகும்.',
      },
      {
        id: 'c10-tam-3',
        questionType: 'fill_blank',
        difficulty: 'easy',
        chapterTitle: 'இயல் 6: நாகரிகம், நாடு — சிலப்பதிகாரம்',
        learningObjective: 'Recall author of Silappathikaram',
        prompt: 'சிலப்பதிகாரம் என்ற காப்பியத்தை இயற்றியவர் ________ ஆவார்.',
        answerKey: 'இளங்கோவடிகள்',
        marks: 1,
        explanation: 'முத்தமிழ்க் காப்பியமான சிலப்பதிகாரத்தை இளங்கோவடிகள் இயற்றினார்.',
      },
      {
        id: 'c10-tam-4',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'இயல் 3: பண்பாடு — விருந்து போற்றுதும்',
        learningObjective: 'Explain Tamil hospitality tradition in Virundhu Potruthum',
        prompt: 'தமிழர்களின் விருந்தோம்பல் பண்பு குறித்து இரண்டு கருத்துகள் எழுதுக. (Write two points on Tamil hospitality.)',
        answerKey: 'இல்லத்திற்கு வந்த விருந்தினரை முகமலர்ச்சியுடன் வரவேற்று உணவளித்துப் போற்றும் பண்பு',
        marks: 3,
        explanation: 'திருவள்ளுவரும் சங்க இலக்கியங்களும் முகம் மலர்ந்து விருந்தினரைப் போற்றுவதை உயரிய அறமாகக் கூறுகின்றன.',
      },
    ],
  },
  {
    id: 'exam-c10-model-board',
    examKind: 'model_exam',
    title: 'Class 10 TN State Board Model Exam (Maths & Science Timed)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Mathematics & Science',
    durationMinutes: 45,
    status: 'published',
    aiGenerated: true,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-mod-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Relations and Functions (உறவுகளும் சார்புகளும்)',
        learningObjective: 'Distinguish relations and functions',
        prompt: 'Every function is a ________, though every relation need not be a function.',
        options: ['Null set', 'Relation', 'Cartesian cube', 'Matrix'],
        answerKey: 'Relation',
        marks: 1,
        explanation: 'Every function f: X → Y is a special subset of X × Y, so every function is a relation.',
      },
      {
        id: 'c10-mod-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Trigonometry (முக்கோணவியல்)',
        learningObjective: 'Apply fundamental trigonometric identity',
        prompt: 'What is the value of sin²θ + cos²θ for any angle θ?',
        options: ['0', '1', '2', 'tan²θ'],
        answerKey: '1',
        marks: 1,
        explanation: 'By the Pythagorean trigonometric identity, sin²θ + cos²θ = 1.',
      },
      {
        id: 'c10-mod-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Optics (ஒளியியல்)',
        learningObjective: "Recall Snell's Law of refraction",
        prompt: "According to Snell's Law, the ratio sin i / sin r equals:",
        options: ['Focal length', 'Refractive index (μ)', 'Power of lens', 'Speed of sound'],
        answerKey: 'Refractive index (μ)',
        marks: 1,
        explanation: "Snell's Law states sin i / sin r = μ (refractive index of the second medium with respect to the first).",
      },
      {
        id: 'c10-mod-4',
        questionType: 'fill_blank',
        difficulty: 'easy',
        chapterTitle: 'Nuclear Physics (அணுக்கரு இயற்பியல்)',
        learningObjective: 'Recall unit of radioactivity',
        prompt: 'The SI unit of radioactivity is ________.',
        answerKey: 'Becquerel',
        marks: 1,
        explanation: 'One Becquerel (Bq) equals one nuclear decay per second.',
      },
      {
        id: 'c10-mod-5',
        questionType: 'match',
        difficulty: 'medium',
        chapterTitle: 'Acoustics (ஒலியியல்)',
        learningObjective: 'Match minimum distance required to hear a distinct echo in air',
        prompt: 'Match the minimum distance from a reflecting surface required to hear a clear echo at 22°C:',
        options: ['8.5 m', '17.2 m', '34.4 m', '340 m'],
        answerKey: '17.2 m',
        marks: 2,
        explanation: 'Because persistence of hearing is 0.1 s and speed of sound is ~344 m/s, 2d = 34.4 m ⇒ d = 17.2 m.',
      },
      {
        id: 'c10-mod-6',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Coordinate Geometry (ஆயத்தொலை வடிவியல்)',
        learningObjective: 'State condition for two straight lines to be perpendicular',
        prompt: 'State the relationship between slopes m₁ and m₂ when two non-vertical straight lines are (a) parallel and (b) perpendicular.',
        answerKey: 'Parallel: m1 = m2; Perpendicular: m1 * m2 = -1',
        marks: 3,
        explanation: 'Parallel lines have equal slopes (m₁ = m₂); perpendicular lines satisfy m₁ × m₂ = -1.',
      },
      {
        id: 'c10-mod-7',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Thermal Physics (வெப்ப இயற்பியல்)',
        learningObjective: 'State Boyle’s Law and Charles’s Law',
        prompt: "State Boyle's Law for an ideal gas at constant temperature.",
        answerKey: 'At constant temperature, pressure is inversely proportional to volume (PV = constant)',
        marks: 3,
        explanation: "Boyle's Law states P ∝ 1/V at constant temperature, so PV = constant.",
      },
      {
        id: 'c10-mod-8',
        questionType: 'long_answer',
        difficulty: 'advanced',
        chapterTitle: 'Laws of Motion (இயக்க விதிகள்) & Mensuration',
        learningObjective: 'Synthesize Newton Laws of Motion with real-world examples',
        prompt: 'Explain Newton’s First and Third Laws of Motion with one real-life example for each.',
        answerKey: 'First law defines inertia of rest/motion; Third law states every action has an equal and opposite reaction such as rocket propulsion',
        marks: 5,
        explanation: 'First Law describes inertia (passengers leaning when a bus stops); Third Law describes action-reaction pairs (rocket propulsion or walking).',
      },
    ],
  },
  {
    id: 'exam-c10-maths-daily',
    examKind: 'daily_quiz',
    title: 'Class 10 Mathematics Daily Quiz (Bilingual)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Mathematics',
    durationMinutes: 5,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-md-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Relations and Functions (உறவுகளும் சார்புகளும்)',
        learningObjective: 'Identify ordered pair equality condition',
        prompt: 'If (x + 2, 4) = (5, 2x + y), what is the value of x? ((x + 2, 4) = (5, 2x + y) எனில் x மதிப்பு என்ன?)',
        options: ['2', '3', '4', '5'],
        answerKey: '3',
        marks: 1,
        explanation: 'Equating first coordinates gives x + 2 = 5, so x = 3.',
      },
      {
        id: 'c10-md-2',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Numbers and Sequences (எண்களும் தொடர்வரிசைகளும்)',
        learningObjective: 'Apply Euclid’s division lemma',
        prompt: 'By Euclid’s division lemma a = bq + r, which condition holds for remainder r? (யூக்ளிடின் வகுத்தல் துணைத் தேற்றத்தில் மீதி r-ன் நிபந்தனை யாது?)',
        options: ['0 < r < b', '0 ≤ r < b', '0 ≤ r ≤ b', 'r > b'],
        answerKey: '0 ≤ r < b',
        marks: 1,
        explanation: 'Remainder r is always non-negative and strictly less than the divisor b (0 ≤ r < b).',
      },
      {
        id: 'c10-md-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Trigonometry (முக்கோணவியல்)',
        learningObjective: 'Recall fundamental trigonometric identity',
        prompt: 'What is the value of sec²θ − tan²θ? (sec²θ − tan²θ மதிப்பு யாது?)',
        options: ['0', '1', '-1', '2'],
        answerKey: '1',
        marks: 1,
        explanation: 'Using 1 + tan²θ = sec²θ, we get sec²θ − tan²θ = 1.',
      },
      {
        id: 'c10-md-4',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'Statistics and Probability (புள்ளியியலும் நிகழ்தகவும்)',
        learningObjective: 'Recall range of probability of any event',
        prompt: 'The probability of a sure event is ________.',
        answerKey: '1',
        marks: 1,
        explanation: 'The probability of an impossible event is 0 and a sure event is 1.',
      },
    ],
  },
  {
    id: 'exam-c10-science-daily',
    examKind: 'daily_quiz',
    title: 'Class 10 Science Daily Quiz (Physics, Chemistry & Bio)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Science',
    durationMinutes: 5,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-sd-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Thermal Physics (வெப்ப இயற்பியல்)',
        learningObjective: 'Identify SI unit of temperature',
        prompt: 'What is the SI unit of temperature? (வெப்பநிலையின் SI அலகு யாது?)',
        options: ['Celsius', 'Fahrenheit', 'Kelvin', 'Joule'],
        answerKey: 'Kelvin',
        marks: 1,
        explanation: 'Kelvin (K) is the SI base unit of temperature.',
      },
      {
        id: 'c10-sd-2',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Types of Chemical Reactions (வேதிவினைகளின் வகைகள்)',
        learningObjective: 'Identify neutral pH value',
        prompt: 'What is the pH value of pure neutral water at 25°C? (தூய நடுநிலை நீரின் pH மதிப்பு என்ன?)',
        options: ['0', '5', '7', '14'],
        answerKey: '7',
        marks: 1,
        explanation: 'Neutral solutions have pH = 7; acidic < 7; basic > 7.',
      },
      {
        id: 'c10-sd-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Plant Anatomy and Physiology (தாவர உள்ளமைப்பியல்)',
        learningObjective: 'Identify site of light-dependent reaction in chloroplasts',
        prompt: 'Where does the light-dependent reaction of photosynthesis occur? (ஒளிச்சேர்க்கையின் ஒளி வினை எங்கு நடைபெறுகிறது?)',
        options: ['Stroma', 'Thylakoid / Grana', 'Mitochondria', 'Golgi body'],
        answerKey: 'Thylakoid / Grana',
        marks: 1,
        explanation: 'Light reactions occur in the thylakoid membranes (grana) of the chloroplast.',
      },
      {
        id: 'c10-sd-4',
        questionType: 'fill_blank',
        difficulty: 'easy',
        chapterTitle: 'Atoms and Molecules (அணுக்களும் மூலக்கூறுகளும்)',
        learningObjective: 'Recall Avogadro number exponent',
        prompt: 'One mole of any substance contains 6.023 × 10^________ particles.',
        answerKey: '23',
        marks: 1,
        explanation: 'Avogadro number is 6.023 × 10²³ particles per mole.',
      },
    ],
  },
  {
    id: 'exam-c10-social-daily',
    examKind: 'daily_quiz',
    title: 'Class 10 Social Science Daily Quiz (History, Geo, Civics & Econ)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Social Science',
    durationMinutes: 5,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-sod-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'History 5: Social and Religious Reform Movements (சமூக, சமய சீர்திருத்த இயக்கங்கள்)',
        learningObjective: 'Identify founder of Brahmo Samaj',
        prompt: 'Who founded the Brahmo Samaj in 1828? (1828-ல் பிரம்ம சமாஜத்தை நிறுவியவர் யார்?)',
        options: ['Raja Ram Mohan Roy', 'Swami Vivekananda', 'Dayananda Saraswati', 'Jyotiba Phule'],
        answerKey: 'Raja Ram Mohan Roy',
        marks: 1,
        explanation: 'Raja Ram Mohan Roy founded the Brahmo Samaj in Calcutta in 1828.',
      },
      {
        id: 'c10-sod-2',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Geography 1: India - Location, Relief and Drainage',
        learningObjective: 'Identify highest peak in India / Himalayas',
        prompt: 'Which river is known as the "Sorrow of Bihar"? ("பீகாரின் துயரம்" என அழைக்கப்படும் ஆறு எது?)',
        options: ['Ganga', 'Kosi', 'Godavari', 'Cauvery'],
        answerKey: 'Kosi',
        marks: 1,
        explanation: 'The Kosi river frequently changes course and causes floods in Bihar.',
      },
      {
        id: 'c10-sod-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Civics 2: Central Government (நடுவண் அரசு)',
        learningObjective: 'Identify constitutional head of the Indian Union',
        prompt: 'Who is the Constitutional Head of the Union Executive in India? (இந்திய நடுவண் அரசின் அரசியலமைப்புத் தலைவர் யார்?)',
        options: ['Prime Minister', 'President of India', 'Chief Justice', 'Speaker of Lok Sabha'],
        answerKey: 'President of India',
        marks: 1,
        explanation: 'Under Article 53, the executive power of the Union vests in the President of India.',
      },
      {
        id: 'c10-sod-4',
        questionType: 'fill_blank',
        difficulty: 'easy',
        chapterTitle: 'Economics 4: Government and Taxes (அரசாங்கமும் வரிகளும்)',
        learningObjective: 'Identify GST launch year in India',
        prompt: 'Goods and Services Tax (GST) came into effect across India in the year ________.',
        answerKey: '2017',
        marks: 1,
        explanation: 'GST was implemented in India on 1 July 2017.',
      },
    ],
  },
  {
    id: 'exam-c10-english-daily',
    examKind: 'daily_quiz',
    title: 'Class 10 English Daily Quiz (Prose, Poetry & Grammar)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'english',
    subject: 'English',
    durationMinutes: 5,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-ed-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Unit 2: The Night the Ghost Got In & The Grumble Family',
        learningObjective: 'Identify author of The Night the Ghost Got In',
        prompt: 'Who wrote the humorous prose story "The Night the Ghost Got In"?',
        options: ['James Grover Thurber', 'Satyajit Ray', 'Rudyard Kipling', 'Robert Frost'],
        answerKey: 'James Grover Thurber',
        marks: 1,
        explanation: 'James Grover Thurber wrote "The Night the Ghost Got In" in Class 10 Unit 2.',
      },
      {
        id: 'c10-ed-2',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Unit 3: Empowered Women Navigating the World & I am Every Woman',
        learningObjective: 'Recall name of the Indian Navy all-women sailing vessel',
        prompt: 'What was the name of the sailing vessel used in Navika Sagar Parikrama?',
        options: ['INSV Tarini', 'INS Vikrant', 'INSV Mhadei', 'INS Arihant'],
        answerKey: 'INSV Tarini',
        marks: 1,
        explanation: 'Six women naval officers circumnavigated the globe aboard INSV Tarini.',
      },
      {
        id: 'c10-ed-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Unit 5: Tech Bloomers & The Secret of the Machines',
        learningObjective: 'Identify poet of The Secret of the Machines',
        prompt: 'Who is the poet of "The Secret of the Machines"?',
        options: ['Rudyard Kipling', 'William Blake', 'John Keats', 'Lucy Maud Montgomery'],
        answerKey: 'Rudyard Kipling',
        marks: 1,
        explanation: 'Rudyard Kipling wrote "The Secret of the Machines" in Unit 5.',
      },
      {
        id: 'c10-ed-4',
        questionType: 'fill_blank',
        difficulty: 'easy',
        chapterTitle: 'Unit 7: The Dying Detective',
        learningObjective: 'Identify creator of Sherlock Holmes',
        prompt: 'The detective story "The Dying Detective" was written by Sir Arthur Conan ________.',
        answerKey: 'Doyle',
        marks: 1,
        explanation: 'Sir Arthur Conan Doyle created Sherlock Holmes and wrote "The Dying Detective".',
      },
    ],
  },
  {
    id: 'exam-c10-tamil-daily',
    examKind: 'daily_quiz',
    title: 'Class 10 Tamil Daily Quiz (செய்யுள், உரைநடை & இலக்கணம்)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Tamil',
    durationMinutes: 5,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-td-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'இயல் 2: இயற்கை, சுற்றுச்சூழல் — காற்றே வா',
        learningObjective: 'Identify author of காற்றே வா',
        prompt: '"காற்றே வா" என்ற வசன கவிதையை இயற்றியவர் யார்?',
        options: ['மகாகவி பாரதியார்', 'பாரதிதாசன்', 'நாமக்கல் கவிஞர்', 'வாணிதாசன்'],
        answerKey: 'மகாகவி பாரதியார்',
        marks: 1,
        explanation: 'பாரதியாரின் வசன கவிதைப் பகுதியில் காற்றே வா பாடல் இடம்பெற்றுள்ளது.',
      },
      {
        id: 'c10-td-2',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'இயல் 4: கல்வி — திருவிளையாடற் புராணம்',
        learningObjective: 'Identify author of Thiruvilaiyadal Puranam',
        prompt: 'திருவிளையாடற் புராணத்தை இயற்றியவர் யார்?',
        options: ['பரஞ்சோதி முனிவர்', 'கம்பர்', 'சேக்கிழார்', 'புகழேந்திப் புலவர்'],
        answerKey: 'பரஞ்சோதி முனிவர்',
        marks: 1,
        explanation: 'திருவிளையாடற் புராணம் பரஞ்சோதி முனிவரால் இயற்றப்பட்டது.',
      },
      {
        id: 'c10-td-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'இயல் 5: கலை, அழகியல் — கம்பராமாயணம்',
        learningObjective: 'Identify literary work known as இராமாவதாரம்',
        prompt: 'கம்பர் தாம் இயற்றிய நூலுக்கு இட்ட பெயர் என்ன?',
        options: ['இராமாவதாரம்', 'கம்பராமாயணம்', 'சீவக சிந்தாமணி', 'பெரியபுராணம்'],
        answerKey: 'இராமாவதாரம்',
        marks: 1,
        explanation: 'கம்பர் தாம் இயற்றிய காப்பியத்திற்கு "இராமாவதாரம்" எனப் பெயரிட்டார்.',
      },
      {
        id: 'c10-td-4',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'இயல் 7: அறம், சிந்தனை — தேம்பாவணி',
        learningObjective: 'Identify author of Thembavani',
        prompt: 'தேம்பாவணி காப்பியத்தை இயற்றியவர் யார்?',
        options: ['வீரமாமுனிவர்', 'எச்.ஏ. கிருட்டிணப்பிள்ளை', 'உமறுப்புலவர்', 'குணங்குடி மஸ்தான்'],
        answerKey: 'வீரமாமுனிவர்',
        marks: 1,
        explanation: 'தேம்பாவணி வீரமாமுனிவரால் இயற்றப்பட்டது.',
      },
    ],
  },
  {
    id: 'exam-c10-stem-monthly',
    examKind: 'monthly_test',
    title: 'Class 10 Monthly Assessment: Mathematics & Science',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Mathematics & Science',
    durationMinutes: 30,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-stmon-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Algebra (இயற்கணிதம்)',
        learningObjective: 'Find sum of roots of quadratic equation ax² + bx + c = 0',
        prompt: 'For ax² + bx + c = 0 (a ≠ 0), what is the sum of its roots α + β? (இருபடிச் சமன்பாட்டின் மூலங்களின் கூடுதல் α + β என்ன?)',
        options: ['b/a', '-b/a', 'c/a', '-c/a'],
        answerKey: '-b/a',
        marks: 2,
        explanation: 'Sum of roots α + β = -b/a and product of roots αβ = c/a.',
      },
      {
        id: 'c10-stmon-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Mensuration (அளவியல்)',
        learningObjective: 'Compare volume of cylinder and cone with same base and height',
        prompt: 'The ratio of the volume of a cylinder to that of a cone having the same radius and height is:',
        options: ['1 : 3', '3 : 1', '2 : 3', '3 : 2'],
        answerKey: '3 : 1',
        marks: 2,
        explanation: 'Volume of cylinder = πr²h; volume of cone = (1/3)πr²h, so ratio is 3 : 1.',
      },
      {
        id: 'c10-stmon-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Electricity (மின்னோட்டவியல்)',
        learningObjective: 'Identify SI unit of electrical resistivity',
        prompt: 'What is the SI unit of electrical resistivity? (மின்தடை எண்ணின் SI அலகு யாது?)',
        options: ['Ohm', 'Ohm metre (Ω m)', 'Volt / Ampere', 'Watt'],
        answerKey: 'Ohm metre (Ω m)',
        marks: 2,
        explanation: 'Resistivity ρ = R·A/L, so its SI unit is Ω m.',
      },
      {
        id: 'c10-stmon-4',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'Carbon and its Compounds (கார்பனும் அதன் சேர்மங்களும்)',
        learningObjective: 'Identify general formula of alkanes',
        prompt: 'The general molecular formula of alkanes is CnH________.',
        answerKey: '2n+2',
        marks: 1,
        explanation: 'Alkanes are saturated hydrocarbons with general formula CnH2n+2.',
      },
      {
        id: 'c10-stmon-5',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Nervous System (நரம்பு மண்டலம்)',
        learningObjective: 'Define reflex arc',
        prompt: 'What is a reflex action? Give one everyday example. (அனிச்சை செயல் என்றால் என்ன? ஓர் எடுத்துக்காட்டு தருக.)',
        answerKey: 'An automatic rapid involuntary response to a stimulus such as withdrawing hand from a hot object',
        marks: 3,
        explanation: 'A reflex action is a rapid, automatic response mediated by the spinal cord without conscious brain delay.',
      },
    ],
  },
  {
    id: 'exam-c10-humanities-monthly',
    examKind: 'monthly_test',
    title: 'Class 10 Monthly Assessment: Social Science, Tamil & English',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Social Science',
    durationMinutes: 30,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-hmon-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'History 6: Early Revolts against British Rule in Tamil Nadu',
        learningObjective: 'Identify early Poligar leader in Tamil Nadu',
        prompt: 'Who was the first ruler in Tamil Nadu to oppose the British East India Company? (தமிழகத்தில் ஆங்கிலேயரை முதலில் எதிர்த்த பாளையக்காரர் யார்?)',
        options: ['Puli Thevar (பூலித்தேவர்)', 'Veerapandiya Kattabomman', 'Dheeran Chinnamalai', 'Velunachiyar'],
        answerKey: 'Puli Thevar (பூலித்தேவர்)',
        marks: 2,
        explanation: 'Puli Thevar of Nerkattumseval led the earliest Poligar resistance in 1755.',
      },
      {
        id: 'c10-hmon-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Geography 7: Human Geography of Tamil Nadu',
        learningObjective: 'Identify major river delta of Tamil Nadu',
        prompt: 'Which delta is known as the "Granary of South India"? ("தென்னிந்தியாவின் நெற்களஞ்சியம்" என அழைக்கப்படும் பகுதி எது?)',
        options: ['Vaigai Delta', 'Cauvery Delta (காவிரி டெல்டா)', 'Palar Basin', 'Tamiraparani Basin'],
        answerKey: 'Cauvery Delta (காவிரி டெல்டா)',
        marks: 2,
        explanation: 'The Cauvery delta (Thanjavur region) is called the Granary of South India.',
      },
      {
        id: 'c10-hmon-3',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Civics 3: State Government (மாநில அரசு)',
        learningObjective: 'Identify constitutional head of a State',
        prompt: 'Who appoints the Chief Minister of a State in India? (மாநில முதலமைச்சரை நியமிப்பவர் யார்?)',
        options: ['President', 'Governor (ஆளுநர்)', 'High Court Chief Justice', 'Speaker'],
        answerKey: 'Governor (ஆளுநர்)',
        marks: 2,
        explanation: 'The Governor appoints the leader of the majority party in the Legislative Assembly as Chief Minister.',
      },
      {
        id: 'c10-hmon-4',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Economics 3: Food Security and Nutrition',
        learningObjective: 'List the three dimensions of food security',
        prompt: 'List the three main pillars/components of food security. (உணவுப் பாதுகாப்பின் மூன்று முக்கிய கூறுகளை எழுதுக.)',
        answerKey: 'Availability, accessibility, and affordability of food',
        marks: 3,
        explanation: 'Food security means physical availability, economic accessibility, and affordability of nutritious food.',
      },
    ],
  },
  {
    id: 'exam-c10-social-model',
    examKind: 'model_exam',
    title: 'Class 10 Social Science Model Exam (TN Board Pattern)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Social Science',
    durationMinutes: 40,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-socmod-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'History 3: World War II (இரண்டாம் உலகப்போர்)',
        learningObjective: 'Recall establishment year of United Nations Organisation',
        prompt: 'When was the United Nations Charter signed / UNO founded? (ஐக்கிய நாடுகள் சபை எந்த ஆண்டு நிறுவப்பட்டது?)',
        options: ['1919', '1939', '1945', '1950'],
        answerKey: '1945',
        marks: 1,
        explanation: 'The United Nations Organisation was founded in October 1945 after World War II.',
      },
      {
        id: 'c10-socmod-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Geography 2: Climate and Natural Vegetation of India',
        learningObjective: 'Identify monsoon bringing maximum rainfall to Tamil Nadu',
        prompt: 'Which monsoon brings maximum rainfall to Tamil Nadu? (தமிழ்நாட்டிற்கு அதிக மழைப்பொழிவைத் தரும் பருவக்காற்று எது?)',
        options: ['South-West Monsoon', 'North-East Monsoon (வடகிழக்குப் பருவக்காற்று)', 'Western Disturbances', 'Trade Winds'],
        answerKey: 'North-East Monsoon (வடகிழக்குப் பருவக்காற்று)',
        marks: 1,
        explanation: 'Tamil Nadu receives about 48% of its annual rainfall during the North-East Monsoon (Oct–Dec).',
      },
      {
        id: 'c10-socmod-3',
        questionType: 'match',
        difficulty: 'medium',
        chapterTitle: 'Civics 4: India’s Foreign Policy',
        learningObjective: 'Match Panchsheel principles with India-China 1954 agreement',
        prompt: 'Match "Panchsheel" (Five Principles of Peaceful Coexistence) with the year it was signed:',
        options: ['1947', '1954', '1962', '1971'],
        answerKey: '1954',
        marks: 2,
        explanation: 'Panchsheel was signed between India and China in April 1954.',
      },
      {
        id: 'c10-socmod-4',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'Economics 2: Globalization and Trade',
        learningObjective: 'Identify WTO headquarters city',
        prompt: 'The headquarters of the World Trade Organization (WTO) is located in ________.',
        answerKey: 'Geneva',
        marks: 1,
        explanation: 'WTO is headquartered in Geneva, Switzerland.',
      },
      {
        id: 'c10-socmod-5',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'History 10: Social Transformation in Tamil Nadu',
        learningObjective: 'Explain contributions of Justice Party or Self-Respect Movement',
        prompt: 'Write any two major social reforms introduced in Tamil Nadu during the 20th century.',
        answerKey: 'Communal GO reservation, women suffrage, abolition of Devadasi system, and Self-Respect Movement',
        marks: 3,
        explanation: 'Early 20th-century Tamil Nadu reforms advanced social justice, education access, and women’s rights.',
      },
      {
        id: 'c10-socmod-6',
        questionType: 'long_answer',
        difficulty: 'advanced',
        chapterTitle: 'History 8: Nationalism: Gandhian Phase',
        learningObjective: 'Analyze Dandi March and Civil Disobedience Movement',
        prompt: 'Explain the significance of the Salt Satyagraha (Dandi March) and Vedaranyam March in India’s freedom struggle.',
        answerKey: 'Gandhi led the Dandi March in 1930 and Rajaji led the Vedaranyam Salt March in Tamil Nadu to break unjust British salt laws',
        marks: 5,
        explanation: 'In 1930, Mahatma Gandhi walked to Dandi while C. Rajagopalachari led the Vedaranyam March in Tamil Nadu, mobilizing mass civil disobedience.',
      },
    ],
  },
  {
    id: 'exam-c10-english-model',
    examKind: 'model_exam',
    title: 'Class 10 English Model Exam (TN Board Pattern)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'english',
    subject: 'English',
    durationMinutes: 40,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-engmod-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'Unit 1: His First Flight, Life & The Tempest',
        learningObjective: 'Recall protagonist of The Tempest',
        prompt: 'In Shakespeare’s "The Tempest", who is Prospero’s daughter?',
        options: ['Miranda', 'Ariel', 'Portia', 'Cordelia'],
        answerKey: 'Miranda',
        marks: 1,
        explanation: 'Miranda is Prospero’s daughter in "The Tempest" (Unit 1 supplementary).',
      },
      {
        id: 'c10-engmod-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'Unit 4: The Attic & The Ant and the Cricket',
        learningObjective: 'Identify moral of The Ant and the Cricket',
        prompt: 'What key lesson does the poem "The Ant and the Cricket" teach?',
        options: [
          'Hard work and planning for the future',
          'Travelling across oceans',
          'Ignoring winter preparations',
          'Borrowing without saving',
        ],
        answerKey: 'Hard work and planning for the future',
        marks: 1,
        explanation: 'The fable highlights diligence and saving ahead for difficult seasons.',
      },
      {
        id: 'c10-engmod-3',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'Unit 2: Grammar — Articles and Prepositions',
        learningObjective: 'Use correct preposition of time/place',
        prompt: 'Fill in the blank: The young seagull was afraid ________ flying over the vast sea.',
        answerKey: 'of',
        marks: 1,
        explanation: 'The adjective "afraid" collocates with the preposition "of".',
      },
      {
        id: 'c10-engmod-4',
        questionType: 'match',
        difficulty: 'medium',
        chapterTitle: 'Unit 6: No Men Are Foreign',
        learningObjective: 'Match poetic device used in No Men Are Foreign',
        prompt: 'Match the line "Remember, no men are strange, no countries foreign" with its poet:',
        options: ['James Kirkup', 'Henry Van Dyke', 'Robert Frost', 'John Masefield'],
        answerKey: 'James Kirkup',
        marks: 2,
        explanation: 'James Kirkup wrote "No Men Are Foreign" emphasizing universal brotherhood.',
      },
      {
        id: 'c10-engmod-5',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'Unit 1: His First Flight',
        learningObjective: 'Explain how the young seagull overcame fear',
        prompt: 'How did the mother seagull motivate the young seagull to make his first flight?',
        answerKey: 'She flew near him holding a piece of fish and halted just out of reach so hunger forced him to dive and fly',
        marks: 3,
        explanation: 'Driven by hunger when his mother paused with a fish, the young seagull dived and discovered his wings could hold him.',
      },
      {
        id: 'c10-engmod-6',
        questionType: 'long_answer',
        difficulty: 'advanced',
        chapterTitle: 'Unit 3: Empowered Women Navigating the World',
        learningObjective: 'Summarize values shown by the INSV Tarini crew',
        prompt: 'Write a paragraph on teamwork, resilience, and preparation shown by the all-women crew of INSV Tarini.',
        answerKey: 'Rigorous three-year training, calm teamwork during storms, and self-reliance enabled the six naval officers to complete Navika Sagar Parikrama',
        marks: 5,
        explanation: 'The crew trained extensively in navigation, meteorology, and repair, proving teamwork and determination during extreme sea conditions.',
      },
    ],
  },
  {
    id: 'exam-c10-tamil-model',
    examKind: 'model_exam',
    title: 'Class 10 Tamil Model Exam (TN பொதுத்தேர்வு மாதிரி)',
    boardCode: 'TN_STATE',
    classLevel: '10',
    medium: 'tamil',
    subject: 'Tamil',
    durationMinutes: 40,
    status: 'published',
    aiGenerated: false,
    approvedBy: DEMO_TEACHER_APPROVER_ID,
    questions: [
      {
        id: 'c10-tammod-1',
        questionType: 'mcq',
        difficulty: 'easy',
        chapterTitle: 'இயல் 1: மொழி, மனிதம் — தமிழ்ச்சொல் வளம்',
        learningObjective: 'Identify author of தமிழ்ச்சொல் வளம்',
        prompt: '"தமிழ்ச்சொல் வளம்" என்னும் கட்டுரையை எழுதிய மொழிஞாயிறு யார்?',
        options: ['தேவநேயப் பாவாணர்', 'திரு.வி.க.', 'மறைமலையடிகள்', 'உ.வே.சா.'],
        answerKey: 'தேவநேயப் பாவாணர்',
        marks: 1,
        explanation: 'மொழிஞாயிறு தேவநேயப் பாவாணர் தமிழ்ச்சொல் வளம் கட்டுரையை எழுதினார்.',
      },
      {
        id: 'c10-tammod-2',
        questionType: 'mcq',
        difficulty: 'medium',
        chapterTitle: 'இயல் 2: இயற்கை — பரிபாடல்',
        learningObjective: 'Identify Sangam text known for musical verses',
        prompt: 'எட்டுத்தொகை நூல்களுள் பண்ணோடு பாடப்பட்ட நூல் எது?',
        options: ['பரிபாடல்', 'குறுந்தொகை', 'நற்றிணை', 'புறநானூறு'],
        answerKey: 'பரிபாடல்',
        marks: 1,
        explanation: 'எட்டுத்தொகையில் பரிபாடல் இசையோடு பாடப்பட்ட நூலாகும்.',
      },
      {
        id: 'c10-tammod-3',
        questionType: 'match',
        difficulty: 'medium',
        chapterTitle: 'இயல் 3: பண்பாடு — காசிக்காண்டம்',
        learningObjective: 'Identify author of Kasikandam',
        prompt: 'விருந்தோம்பல் அறத்தைக் கூறும் "காசிக்காண்டம்" நூலின் ஆசிரியர் யார்?',
        options: ['அதிவீரராம பாண்டியர்', 'குமரகுருபரர்', 'ஒளவையார்', 'திருவள்ளுவர்'],
        answerKey: 'அதிவீரராம பாண்டியர்',
        marks: 2,
        explanation: 'காசிக்காண்டத்தை அதிவீரராம பாண்டியர் இயற்றினார்.',
      },
      {
        id: 'c10-tammod-4',
        questionType: 'fill_blank',
        difficulty: 'medium',
        chapterTitle: 'இயல் 6: நாகரிகம் — சிலப்பதிகாரம்',
        learningObjective: 'Recall author of Silappathikaram',
        prompt: 'முத்தமிழ்க் காப்பியமான சிலப்பதிகாரத்தை இயற்றியவர் ________.',
        answerKey: 'இளங்கோவடிகள்',
        marks: 1,
        explanation: 'சிலப்பதிகாரம் இளங்கோவடிகளால் இயற்றப்பட்டது.',
      },
      {
        id: 'c10-tammod-5',
        questionType: 'short_answer',
        difficulty: 'medium',
        chapterTitle: 'இயல் 3: பண்பாடு — விருந்து போற்றுதும்',
        learningObjective: 'Explain significance of hospitality in Tamil culture',
        prompt: 'பழந்தமிழரின் விருந்தோம்பல் பண்பு குறித்து இரு கருத்துகளை எழுதுக.',
        answerKey: 'முகமலர்ச்சியுடன் வரவேற்றல், இல்லாத போதும் விதை நெல்லைக் கொடுத்து விருந்தோம்பல்',
        marks: 3,
        explanation: 'தமிழர் இல்லறத்தின் அடிப்படை அறமாக விருந்தோம்பலைப் போற்றினர்.',
      },
      {
        id: 'c10-tammod-6',
        questionType: 'long_answer',
        difficulty: 'advanced',
        chapterTitle: 'இயல் 4: கல்வி — மொழிபெயர்ப்புக் கல்வி',
        learningObjective: 'Explain benefits of translation in education',
        prompt: 'மொழிபெயர்ப்புக் கல்வியின் இன்றியமையாமையையும் பயன்களையும் தொகுத்து எழுதுக.',
        answerKey: 'அறிவியல் தொழில்நுட்ப வளர்ச்சி, உலக இலக்கியப் பரிமாற்றம், தமிழ் வளம் பெருகுதல்',
        marks: 5,
        explanation: 'மொழிபெயர்ப்பு பல்வேறு மொழிகளின் அறிவுச் செல்வத்தைத் தமிழில் கொண்டு வர உதவுகிறது.',
      },
    ],
  },
];

function matchesRequestedSubject(recordSubject: string | undefined, requestedSubject: string): boolean {
  const rec = (recordSubject ?? 'Mathematics').trim().toLowerCase();
  const req = requestedSubject.trim().toLowerCase();
  if (!req || req.includes('all') || req.includes('&')) {
    if (req.includes('&')) {
      const parts = req.split('&').map((p) => p.trim());
      return parts.some((p) => rec.includes(p) || p.includes(rec));
    }
    return true;
  }
  return rec === req || rec.includes(req);
}

function buildDistinctOptionDistractors(
  targetLabel: string,
  candidates: string[],
): string[] {
  const seen = new Set<string>([targetLabel.trim().toLowerCase()]);
  const distractors: string[] = [];

  for (const raw of candidates) {
    const label = raw.trim();
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    distractors.push(label);
    if (distractors.length === 3) break;
  }

  return distractors;
}

function filterByChapterSelection(
  records: KnowledgeConceptRecord[],
  classLevel: ClassLevel,
  subject: string,
  chapterNumber?: number,
): KnowledgeConceptRecord[] {
  if (!chapterNumber || chapterNumber < 1) return records;

  if (classLevel === '10' && subject.trim().toLowerCase() === 'social science' && chapterNumber <= 4) {
    const rangeBySection: Record<number, [number, number]> = {
      1: [1, 10],
      2: [11, 17],
      3: [18, 22],
      4: [23, 27],
    };
    const range = rangeBySection[chapterNumber];
    if (range) {
      const sectionMatches = records.filter(
        (r) => r.chapterNumber >= range[0] && r.chapterNumber <= range[1],
      );
      if (sectionMatches.length > 0) return sectionMatches;
    }
  }

  const exact = records.filter((r) => r.chapterNumber === chapterNumber);
  return exact.length > 0 ? exact : records;
}

/**
 * Deterministically builds real, syllabus-grounded Class 1 & Class 10 questions from the
 * enriched Knowledge Bank concepts for both teacher exam drafts and student practice quizzes.
 */
export function buildGroundedExamQuestionsFromKnowledgeBank(input: {
  classLevel: ClassLevel;
  subject: string;
  examKind: ExamKind;
  examId: string;
  chapterNumber?: number;
  questionCount?: number;
  includeDescriptive?: boolean;
}): ExamQuestion[] | null {
  if (input.classLevel === '8' && input.examKind !== 'daily_quiz') {
    return null;
  }
  const all = getBundledRecordsForClassLevel(input.classLevel);
  if (all.length === 0) {
    return null;
  }
  const subjectPool = all.filter((c) => matchesRequestedSubject(c.subjectName, input.subject));
  if (subjectPool.length < 4) {
    return null;
  }

  const matched = filterByChapterSelection(
    subjectPool,
    input.classLevel,
    input.subject,
    input.chapterNumber,
  );
  const includeDescriptive = input.includeDescriptive ?? true;
  const includeShort = includeDescriptive && input.examKind !== 'daily_quiz';
  const includeLong = includeDescriptive && input.examKind === 'model_exam';

  const defaultMcqCount =
    input.questionCount ??
    (input.examKind === 'daily_quiz' ? 4 : input.examKind === 'model_exam' ? 4 : 3);
  const mcqCount = Math.max(2, Math.min(8, defaultMcqCount));

  const questions: ExamQuestion[] = [];

  // Spread selections across distinct subjects when multiple subjects are present (e.g. All Subjects)
  const orderedPool: KnowledgeConceptRecord[] = [];
  const buckets = new Map<string, KnowledgeConceptRecord[]>();
  for (const rec of matched) {
    const key = (rec.subjectName ?? input.subject).trim().toLowerCase();
    const list = buckets.get(key) ?? [];
    list.push(rec);
    buckets.set(key, list);
  }
  if (buckets.size > 1) {
    const bucketLists = Array.from(buckets.values());
    const maxLen = Math.max(...bucketLists.map((b) => b.length));
    for (let round = 0; round < maxLen; round += 1) {
      for (const list of bucketLists) {
        if (round < list.length) {
          orderedPool.push(list[round]);
        }
      }
    }
  } else {
    orderedPool.push(...matched);
  }

  const step = buckets.size > 1 ? 1 : Math.max(1, Math.floor(orderedPool.length / mcqCount));
  const seenPrompts = new Set<string>();

  const tryAddMcq = (
    concept: KnowledgeConceptRecord,
    mode: 'chapter_keywords' | 'concept_summary' | 'worked_example' | 'tamil_concept',
  ) => {
    if (questions.length >= mcqCount) return;
    const subjLabel = concept.subjectName ?? input.subject;
    const bilingualExplanation = [concept.explanationTa, concept.explanationEn]
      .filter(Boolean)
      .map((s) => s.slice(0, 140))
      .join(' | ');

    let prompt = '';
    let targetAnswer = '';
    let distractorPool: string[] = [];
    let learningObjective = concept.conceptTitleEn;

    if (mode === 'chapter_keywords') {
      targetAnswer = `${concept.chapterTitleEn}`;
      distractorPool = subjectPool.map((c) => c.chapterTitleEn);
      const kws = (concept.keywords ?? []).slice(0, 3).join(', ') || concept.conceptTitleEn;
      prompt = `Which Class ${input.classLevel} ${subjLabel} unit covers these textbook concepts: ${kws}?`;
      learningObjective = `Identify Class ${input.classLevel} ${subjLabel} unit covering ${concept.conceptTitleEn}`;
    } else if (mode === 'concept_summary') {
      targetAnswer = `${concept.conceptTitleEn} (${concept.conceptTitleTa})`;
      distractorPool = subjectPool
        .filter((c) => c.conceptSlug !== concept.conceptSlug)
        .map((c) => `${c.conceptTitleEn} (${c.conceptTitleTa})`);
      const hintPrompt = concept.quickCheckEn || concept.explanationEn.slice(0, 160);
      prompt = `In Class ${input.classLevel} ${subjLabel}, which concept directly addresses: "${hintPrompt}"?`;
    } else if (mode === 'worked_example') {
      const exampleText = (concept.workedExampleEn || concept.explanationEn).trim();
      if (!exampleText) return;
      targetAnswer = `${concept.conceptTitleEn} (${concept.conceptTitleTa})`;
      distractorPool = subjectPool
        .filter((c) => c.conceptSlug !== concept.conceptSlug)
        .map((c) => `${c.conceptTitleEn} (${c.conceptTitleTa})`);
      prompt = `Which Class ${input.classLevel} ${subjLabel} concept is illustrated by: "${exampleText.slice(0, 150)}"?`;
    } else {
      const taHint = (concept.quickCheckTa || concept.explanationTa || concept.conceptTitleTa).trim();
      if (!taHint) return;
      targetAnswer = `${concept.conceptTitleEn} (${concept.conceptTitleTa})`;
      distractorPool = subjectPool
        .filter((c) => c.conceptSlug !== concept.conceptSlug)
        .map((c) => `${c.conceptTitleEn} (${c.conceptTitleTa})`);
      prompt = `Class ${input.classLevel} ${subjLabel} — "${taHint.slice(0, 140)}" எந்தக் கருத்தைக் குறிக்கிறது?`;
    }

    if (!prompt || seenPrompts.has(prompt.toLowerCase())) return;
    const distractors = buildDistinctOptionDistractors(targetAnswer, distractorPool);
    if (distractors.length < 3) return;
    seenPrompts.add(prompt.toLowerCase());

    const options = [targetAnswer, ...distractors];
    const rot = questions.length % options.length;
    const rotated = [...options.slice(rot), ...options.slice(0, rot)];

    questions.push({
      id: `${input.examId}-q${questions.length + 1}`,
      questionType: 'mcq',
      difficulty: questions.length === 0 ? 'easy' : 'medium',
      chapterTitle: `${concept.chapterTitleEn} (${concept.chapterTitleTa})`,
      learningObjective,
      prompt,
      options: rotated,
      answerKey: targetAnswer,
      marks: input.examKind === 'daily_quiz' ? 1 : 2,
      explanation: bilingualExplanation || concept.explanationEn.slice(0, 260),
    });
  };

  for (let i = 0; i < orderedPool.length && questions.length < mcqCount; i += 1) {
    const concept = orderedPool[(i * step) % orderedPool.length];
    tryAddMcq(concept, i % 2 === 1 || orderedPool.length < 4 ? 'concept_summary' : 'chapter_keywords');
  }

  // If the selected chapter has fewer concepts than mcqCount, generate additional distinct
  // question modes from those concepts before topping up with sibling subject concepts.
  const extraModes: Array<'chapter_keywords' | 'concept_summary' | 'worked_example' | 'tamil_concept'> = [
    'worked_example',
    'tamil_concept',
    'chapter_keywords',
    'concept_summary',
  ];
  for (const mode of extraModes) {
    for (const concept of orderedPool) {
      if (questions.length >= mcqCount) break;
      tryAddMcq(concept, mode);
    }
  }
  for (const concept of subjectPool) {
    if (questions.length >= mcqCount) break;
    tryAddMcq(concept, questions.length % 2 === 0 ? 'concept_summary' : 'chapter_keywords');
  }

  if (includeShort) {
    const shortConcept = matched[(mcqCount * step) % matched.length];
    const promptText = [shortConcept.quickCheckEn, shortConcept.quickCheckTa]
      .filter(Boolean)
      .join(' ');
    questions.push({
      id: `${input.examId}-q${questions.length + 1}`,
      questionType: 'short_answer',
      difficulty: 'medium',
      chapterTitle: `${shortConcept.chapterTitleEn} (${shortConcept.chapterTitleTa})`,
      learningObjective: shortConcept.conceptTitleEn,
      prompt:
        promptText ||
        `Summarize the core Class ${input.classLevel} concept "${shortConcept.conceptTitleEn}" with one textbook example.`,
      answerKey: (shortConcept.workedExampleEn || shortConcept.explanationEn).slice(0, 220),
      marks: 3,
      explanation: shortConcept.explanationEn.slice(0, 260),
    });
  }

  if (includeLong) {
    const longConcept = matched[((mcqCount + 1) * step) % matched.length];
    questions.push({
      id: `${input.examId}-q${questions.length + 1}`,
      questionType: 'long_answer',
      difficulty: 'advanced',
      chapterTitle: `${longConcept.chapterTitleEn} (${longConcept.chapterTitleTa})`,
      learningObjective: longConcept.conceptTitleEn,
      prompt: `Explain "${longConcept.conceptTitleEn}" (${longConcept.conceptTitleTa}) in detail with a worked example from Class ${input.classLevel} ${longConcept.subjectName ?? input.subject}.`,
      answerKey: (longConcept.workedExampleEn || longConcept.explanationEn).slice(0, 280),
      marks: 5,
      explanation: longConcept.explanationEn.slice(0, 320),
    });
  }

  return questions.length > 0 ? questions : null;
}
