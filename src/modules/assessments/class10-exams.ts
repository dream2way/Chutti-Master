import type { ClassLevel } from '@/types/domain';
import {
  getAllBundledClass10Records,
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

function buildDistinctChapterDistractors(
  target: KnowledgeConceptRecord,
  pool: KnowledgeConceptRecord[],
): string[] {
  const targetLabel = `${target.chapterTitleEn}`;
  const seen = new Set<string>([targetLabel.toLowerCase()]);
  const distractors: string[] = [];

  for (const candidate of pool) {
    const label = `${candidate.chapterTitleEn}`;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    distractors.push(label);
    if (distractors.length === 3) break;
  }

  return distractors;
}

/**
 * Deterministically builds real, syllabus-grounded Class 10 questions from the
 * 90 enriched Knowledge Bank concepts when a teacher generates an exam draft.
 */
export function buildGroundedExamQuestionsFromKnowledgeBank(input: {
  classLevel: ClassLevel;
  subject: string;
  examKind: ExamKind;
  examId: string;
}): ExamQuestion[] | null {
  if (input.classLevel !== '10') {
    return null;
  }

  const all = getAllBundledClass10Records();
  const matched = all.filter((c) => matchesRequestedSubject(c.subjectName, input.subject));
  if (matched.length < 4) {
    return null;
  }

  const mcqCount = input.examKind === 'daily_quiz' ? 4 : input.examKind === 'model_exam' ? 4 : 3;
  const includeShort = input.examKind !== 'daily_quiz';
  const includeLong = input.examKind === 'model_exam';

  const questions: ExamQuestion[] = [];
  const step = Math.max(1, Math.floor(matched.length / (mcqCount + 2)));

  for (let i = 0; i < mcqCount; i += 1) {
    const concept = matched[(i * step) % matched.length];
    const distractors = buildDistinctChapterDistractors(concept, matched);
    if (distractors.length < 3) continue;

    const kws = (concept.keywords ?? []).slice(0, 3).join(', ') || concept.conceptTitleEn;
    const options = [concept.chapterTitleEn, ...distractors];
    // Deterministic rotation so the correct answer is not always index 0
    const rot = i % options.length;
    const rotated = [...options.slice(rot), ...options.slice(0, rot)];

    questions.push({
      id: `${input.examId}-q${questions.length + 1}`,
      questionType: 'mcq',
      difficulty: i === 0 ? 'easy' : 'medium',
      chapterTitle: `${concept.chapterTitleEn} (${concept.chapterTitleTa})`,
      learningObjective: `Identify Class 10 ${concept.subjectName ?? input.subject} unit covering ${concept.conceptTitleEn}`,
      prompt: `Which Class 10 ${concept.subjectName ?? input.subject} unit covers these textbook concepts: ${kws}?`,
      options: rotated,
      answerKey: concept.chapterTitleEn,
      marks: input.examKind === 'daily_quiz' ? 1 : 2,
      explanation: concept.explanationEn.slice(0, 260),
    });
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
        `Summarize the core Class 10 concept "${shortConcept.conceptTitleEn}" with one textbook example.`,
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
      prompt: `Explain "${longConcept.conceptTitleEn}" (${longConcept.conceptTitleTa}) in detail with a worked example from Class 10 ${longConcept.subjectName ?? input.subject}.`,
      answerKey: (longConcept.workedExampleEn || longConcept.explanationEn).slice(0, 280),
      marks: 5,
      explanation: longConcept.explanationEn.slice(0, 320),
    });
  }

  return questions.length > 0 ? questions : null;
}
