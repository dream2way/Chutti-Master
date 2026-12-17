import type {
  ClassLevel,
  CurriculumWorkflowStatus,
  LicenceStatus,
  Medium,
  SubjectSummary,
} from '@/types/domain';

export interface ChapterItem {
  id: string;
  number: number;
  title: string;
  topics: string[];
  completed: boolean;
  needsSupport?: boolean;
}

export interface SubjectDetail extends SubjectSummary {
  chapters: ChapterItem[];
}

export interface TextbookCatalogueRow {
  id: string;
  classLevel: ClassLevel;
  mediumLabel: string;
  subject: string;
  editionYear: string;
  workflowStatus: CurriculumWorkflowStatus;
  licenceStatus: LicenceStatus;
  sourceNote: string;
}

export const WORKFLOW_STAGES: {
  status: CurriculumWorkflowStatus;
  label: string;
  description: string;
}[] = [
  { status: 'draft', label: '1. Draft', description: 'Catalogue entry created with board, year & class metadata.' },
  { status: 'processing', label: '2. Processing', description: 'Private PDF extraction, OCR uncertainty & page checks.' },
  { status: 'review_required', label: '3. Review Required', description: 'Curriculum Reviewer checks chapters, topics & objectives.' },
  { status: 'approved', label: '4. Approved', description: 'Rights & academic quality verified; ready for indexing.' },
  { status: 'published', label: '5. Published', description: 'Permitted chunks indexed in pgvector for student retrieval.' },
  { status: 'archived', label: '6. Archived', description: 'Previous edition retained for historical audit & exams.' },
];

export const CLASS_8_SUBJECTS: SubjectDetail[] = [
  {
    id: 'math-8',
    name: 'Mathematics',
    icon: '📐',
    chaptersTotal: 8,
    chaptersCompleted: 5,
    progressPercent: 72,
    medium: 'english',
    needsSupportTopic: 'Algebraic identities',
    chapters: [
      { id: 'm1', number: 1, title: 'Numbers & Rational Operations', topics: ['Properties of rational numbers', 'Number line representation'], completed: true },
      { id: 'm2', number: 2, title: 'Measurements', topics: ['Parts of a circle', 'Combined plane shapes'], completed: true },
      { id: 'm3', number: 3, title: 'Algebra', topics: ['Multiplication of algebraic expressions', 'Identities', 'Factorisation'], completed: false, needsSupport: true },
      { id: 'm4', number: 4, title: 'Life Mathematics', topics: ['Percentages', 'Profit, loss & compound interest'], completed: false },
    ],
  },
  {
    id: 'science-8',
    name: 'Science',
    icon: '🔬',
    chaptersTotal: 10,
    chaptersCompleted: 4,
    progressPercent: 48,
    medium: 'english',
    needsSupportTopic: 'Photosynthesis light reactions',
    chapters: [
      { id: 's1', number: 1, title: 'Measurement & Physical Quantities', topics: ['SI units', 'Temperature & electric current'], completed: true },
      { id: 's2', number: 2, title: 'Force and Pressure', topics: ['Atmospheric pressure', 'Pascal law examples'], completed: true },
      { id: 's3', number: 3, title: 'Plant Kingdom & Photosynthesis', topics: ['Chlorophyll role', 'Stomata & gas exchange'], completed: false, needsSupport: true },
    ],
  },
  {
    id: 'tamil-8',
    name: 'Tamil',
    icon: '📖',
    chaptersTotal: 7,
    chaptersCompleted: 4,
    progressPercent: 65,
    medium: 'tamil',
    chapters: [
      { id: 't1', number: 1, title: 'தமிழ் இன்பம் — மொழி வாழ்த்து', topics: ['செய்யுள் பொருள்', 'இலக்கணக் குறிப்பு'], completed: true },
      { id: 't2', number: 2, title: 'ஈடில்லா இயற்கை', topics: ['உரைநடை', 'வினைமுற்று'], completed: false },
    ],
  },
  {
    id: 'english-8',
    name: 'English',
    icon: '🔤',
    chaptersTotal: 9,
    chaptersCompleted: 7,
    progressPercent: 81,
    medium: 'english',
    chapters: [
      { id: 'e1', number: 1, title: 'Prose: The Nose-Jewel', topics: ['Reading comprehension', 'Synonyms & antonyms'], completed: true },
      { id: 'e2', number: 2, title: 'Grammar: Tenses & Active Voice', topics: ['Present perfect', 'Sentence transformation'], completed: false },
    ],
  },
  {
    id: 'social-8',
    name: 'Social Science',
    icon: '🌍',
    chaptersTotal: 8,
    chaptersCompleted: 3,
    progressPercent: 35,
    medium: 'english',
    chapters: [
      { id: 'so1', number: 1, title: 'Advent of the Europeans', topics: ['Historical sources', 'Early trade settlements'], completed: true },
      { id: 'so2', number: 2, title: 'Rocks and Soils', topics: ['Igneous, sedimentary & metamorphic rocks', 'Soil conservation'], completed: false },
    ],
  },
  {
    id: 'cs-8',
    name: 'Computer Science',
    icon: '💻',
    chaptersTotal: 6,
    chaptersCompleted: 2,
    progressPercent: 28,
    medium: 'english',
    chapters: [
      { id: 'c1', number: 1, title: 'Problem Solving & Flowcharts', topics: ['Algorithms', 'Branching logic'], completed: true },
      { id: 'c2', number: 2, title: 'Introduction to Python Basics', topics: ['Variables', 'Input & output'], completed: false },
    ],
  },
];

export const CLASS_10_TAMIL_MATHS_CHAPTERS: ChapterItem[] = [
  { id: 'c10m1', number: 1, title: 'உறவுகளும் சார்புகளும் (Relations & Functions)', topics: ['வரிசைச் சோடி', 'கார்டீசியன் பெருக்கல்', 'சார்புகள் & வகைகள்'], completed: false },
  { id: 'c10m2', number: 2, title: 'எண்களும் தொடர்வரிசைகளும் (Numbers & Sequences)', topics: ['யூக்ளிடின் வகுத்தல்', 'மட்டு எண்கணிதம்', 'AP & GP'], completed: false },
  { id: 'c10m3', number: 3, title: 'இயற்கணிதம் (Algebra)', topics: ['மூன்று மாறி சமன்பாடுகள்', 'இருபடிச் சமன்பாடுகள்', 'அணிகள்'], completed: false },
  { id: 'c10m4', number: 4, title: 'வடிவியல் (Geometry)', topics: ['வடிவொத்த முக்கோணங்கள்', 'தேல்ஸ் தேற்றம்', 'பிதாகரஸ் தேற்றம்', 'தொடுகோடுகள்'], completed: false },
  { id: 'c10m5', number: 5, title: 'ஆயத்தொலை வடிவியல் (Coordinate Geometry)', topics: ['முக்கோணத்தின் பரப்பு', 'கோட்டின் சாய்வு', 'நேர்க்கோட்டின் சமன்பாடு'], completed: false },
  { id: 'c10m6', number: 6, title: 'முக்கோணவியல் (Trigonometry)', topics: ['முக்கோணவியல் முற்றொருமைகள்', 'உயரங்களும் தொலைவுகளும்'], completed: false },
  { id: 'c10m7', number: 7, title: 'அளவியல் (Mensuration)', topics: ['புறப்பரப்பு', 'கன அளவு', 'திண்ம மாற்றம்'], completed: false },
  { id: 'c10m8', number: 8, title: 'புள்ளியியலும் நிகழ்தகவும் (Statistics & Probability)', topics: ['திட்ட விலக்கம்', 'மாறுபாட்டுக் கெழு', 'நிகழ்தகவு கூட்டல் தேற்றம்'], completed: false },
];

export const CLASS_10_SUBJECT_CHAPTERS: Record<string, ChapterItem[]> = {
  Mathematics: CLASS_10_TAMIL_MATHS_CHAPTERS,
  Science: [
    { id: 'c10s1', number: 1, title: 'இயக்க விதிகள் (Laws of Motion)', topics: ['நியூட்டன் விதிகள்', 'உந்தம்'], completed: false },
    { id: 'c10s2', number: 2, title: 'ஒளியியல் (Optics)', topics: ['லென்ஸ்', 'ஒளிவிலகல்'], completed: false },
    { id: 'c10s3', number: 3, title: 'வெப்ப இயற்பியல் (Thermal Physics)', topics: ['வாயு விதிகள்', 'வெப்ப விரிவு'], completed: false },
    { id: 'c10s4', number: 4, title: 'மின்னோட்டவியல் (Electricity)', topics: ['ஓம் விதி', 'மின்தடை'], completed: false },
    { id: 'c10s5', number: 5, title: 'ஒலியியல் (Acoustics)', topics: ['டாப்ளர் விளைவு', 'எதிரொலி'], completed: false },
    { id: 'c10s6', number: 6, title: 'அணுக்கரு இயற்பியல் (Nuclear Physics)', topics: ['கதிரியக்கம்', 'அணுப்பிளவு'], completed: false },
    { id: 'c10s7', number: 7, title: 'அணுக்களும் மூலக்கூறுகளும் (Atoms & Molecules)', topics: ['மோல் கருத்து', 'அவகாட்ரோ எண்'], completed: false },
    { id: 'c10s8', number: 8, title: 'தனிமங்களின் ஆவர்த்தன வகைப்பாடு (Periodic Classification of Elements)', topics: ['நவீன ஆவர்த்தன விதி', 'உலோகவியல்'], completed: false },
    { id: 'c10s9', number: 9, title: 'கரைசல்கள் (Solutions)', topics: ['கரைதிறன்', 'செறிவூட்டப்பட்ட கரைசல்'], completed: false },
    { id: 'c10s10', number: 10, title: 'வேதிவினைகளின் வகைகள் (Types of Chemical Reactions)', topics: ['pH மதிப்பு', 'மீள் வினைகள்'], completed: false },
    { id: 'c10s11', number: 11, title: 'கார்பனும் அதன் சேர்மங்களும் (Carbon and its Compounds)', topics: ['ஹைட்ரோகார்பன்கள்', 'வினைசெயல் தொகுதிகள்'], completed: false },
    { id: 'c10s12', number: 12, title: 'தாவர உள்ளமைப்பியல் மற்றும் தாவர செயலியல் (Plant Anatomy & Physiology)', topics: ['ஒளிச்சேர்க்கை', 'சுவாசித்தல்'], completed: false },
    { id: 'c10s13', number: 13, title: 'உயிரினங்களின் அமைப்பு நிலைகள் (Structural Organisation of Animals)', topics: ['அட்டை', 'முயல் உடலமைப்பு'], completed: false },
    { id: 'c10s14', number: 14, title: 'தாவரங்களின் கடத்துதல் மற்றும் விலங்குகளின் சுற்றோட்டம் (Transportation & Circulation)', topics: ['சைலம், புளோயம்', 'இதயம் மற்றும் இரத்த ஓட்டம்'], completed: false },
    { id: 'c10s15', number: 15, title: 'நரம்பு மண்டலம் (Nervous System)', topics: ['நியூரான்', 'மூளை மற்றும் அனிச்சை செயல்'], completed: false },
    { id: 'c10s16', number: 16, title: 'தாவர மற்றும் விலங்கு ஹார்மோன்கள் (Plant & Animal Hormones)', topics: ['ஆக்சின்', 'நாளமில்லா சுரப்பிகள்'], completed: false },
    { id: 'c10s17', number: 17, title: 'தாவரங்கள் மற்றும் விலங்குகளில் இனப்பெருக்கம் (Reproduction in Plants & Animals)', topics: ['மகரந்தச்சேர்க்கை', 'கருவுறுதல்'], completed: false },
    { id: 'c10s18', number: 18, title: 'மரபியல் (Genetics / Heredity)', topics: ['மெண்டல் விதிகள்', 'DNA அமைப்பு'], completed: false },
    { id: 'c10s19', number: 19, title: 'உயிரின் தோற்றமும் பரிணாமமும் (Origin & Evolution of Life)', topics: ['டார்வின் கொள்கை', 'தொல்லுயிரியல்'], completed: false },
    { id: 'c10s20', number: 20, title: 'இனக்கலப்பு மற்றும் உயிரித்தொழில்நுட்பவியல் (Breeding & Biotechnology)', topics: ['மரபணு பொறியியல்', 'குருத்தணுக்கள்'], completed: false },
    { id: 'c10s21', number: 21, title: 'உடல் நலம் மற்றும் நோய்கள் (Health & Diseases)', topics: ['நீரிழிவு நோய்', 'புற்றுநோய் மற்றும் தடுப்பு'], completed: false },
    { id: 'c10s22', number: 22, title: 'சுற்றுச்சூழல் மேலாண்மை (Environmental Management)', topics: ['புதுப்பிக்கத்தக்க ஆற்றல்', 'மழைநீர் சேகரிப்பு'], completed: false },
    { id: 'c10s23', number: 23, title: 'காட்சித் தொடர்பு (Visual Communication)', topics: ['Scratch நிரலாக்கம்', 'காட்சி ஊடகம்'], completed: false },
  ],
  'Social Science': [
    { id: 'c10so1', number: 1, title: 'வரலாறு: உலகப்போர்கள் & இந்திய விடுதலைப் போராட்டம்', topics: ['முதல் உலகப்போர்', 'தமிழகக் கிளர்ச்சிகள்', 'காந்திய காலகட்டம்'], completed: false },
    { id: 'c10so2', number: 2, title: 'புவியியல்: இந்தியா & தமிழ்நாடு புவியியல்', topics: ['வடிகாலமைப்பு', 'வேளாண்மை', 'தமிழ்நாடு இயற்கைப் பிரிவுகள்'], completed: false },
    { id: 'c10so3', number: 3, title: 'குடிமையியல்: இந்திய அரசியலமைப்பு & அரசுகள்', topics: ['மத்திய அரசு', 'மாநில அரசு', 'வெளியுறவுக் கொள்கை'], completed: false },
    { id: 'c10so4', number: 4, title: 'பொருளியல்: GDP, உலகமயமாதல் & வரிகள்', topics: ['உணவு பாதுகாப்பு', 'தமிழ்நாடு தொழில்துறை'], completed: false },
  ],
  English: [
    { id: 'c10e1', number: 1, title: 'Unit 1: His First Flight, Life & The Tempest', topics: ['Prose', 'Poem', 'Supplementary'], completed: false },
    { id: 'c10e2', number: 2, title: 'Unit 2: The Night the Ghost Got In & Zigzag', topics: ['Prose', 'The Grumble Family'], completed: false },
    { id: 'c10e3', number: 3, title: 'Unit 3: Empowered Women Navigating the World & Mulan', topics: ['I am Every Woman', 'Prose'], completed: false },
    { id: 'c10e4', number: 4, title: 'Unit 4: The Attic, Ant & Cricket & The Aged Mother', topics: ['Grammar', 'Prose'], completed: false },
    { id: 'c10e5', number: 5, title: 'Unit 5: Tech Bloomers & The Secret of the Machines', topics: ['Technology', 'Grammar'], completed: false },
    { id: 'c10e6', number: 6, title: 'Unit 6: The Last Lesson & No Men Are Foreign', topics: ['Patriotism', 'Supplementary'], completed: false },
    { id: 'c10e7', number: 7, title: 'Unit 7: The Dying Detective & House on Elm Street', topics: ['Detective story', 'Grammar'], completed: false },
  ],
  Tamil: [
    { id: 'c10t1', number: 1, title: 'இயல் 1: மொழி, மனிதம் (அன்னை மொழியே, சொல்வளம்)', topics: ['செய்யுள்', 'எழுத்து, சொல்'], completed: false },
    { id: 'c10t2', number: 2, title: 'இயல் 2: இயற்கை, சுற்றுச்சூழல் (கேட்கிறதா என் குரல்)', topics: ['பரிபாடல்', 'தொகாநிலைத் தொடர்கள்'], completed: false },
    { id: 'c10t3', number: 3, title: 'இயல் 3: பண்பாடு (விருந்து போற்றுதும், திருக்குறள்)', topics: ['காசிக்காண்டம்', 'தொகைநிலைத் தொடர்கள்'], completed: false },
    { id: 'c10t4', number: 4, title: 'இயல் 4: கல்வி (மொழிபெயர்ப்புக் கல்வி, திருவிளையாடற் புராணம்)', topics: ['இலக்கணம் பொது'], completed: false },
    { id: 'c10t5', number: 5, title: 'இயல் 5: கலை, அழகியல் (கம்பராமாயணம், அகப்பொருள்)', topics: ['திருக்குறள்'], completed: false },
    { id: 'c10t6', number: 6, title: 'இயல் 6: நாகரிகம், நாடு (சிலப்பதிகாரம், புறப்பொருள்)', topics: ['முத்தொள்ளாயிரம்'], completed: false },
    { id: 'c10t7', number: 7, title: 'இயல் 7: அறம், சிந்தனை (தேம்பாவணி, பா வகை)', topics: ['அலகிடுதல்', 'திருக்குறள்'], completed: false },
  ],
};

export const CLASS_1_SUBJECT_CHAPTERS: Record<string, ChapterItem[]> = {
  Tamil: [
    { id: 'c1t1', number: 1, title: 'மகிழ்வோடு விளையாடு (Joyful Play & Oral Readiness)', topics: ['ஆடலாம் பாடலாம்', 'படக்கதை', 'யானை வருது'], completed: false },
    { id: 'c1t2', number: 2, title: 'கண்டுபிடி... கண்டுபிடி... (Discovering Sounds & Letters)', topics: ['உயிரெழுத்துகள்', 'படம் பார்த்துப் பேசுதல்'], completed: false },
    { id: 'c1t3', number: 3, title: 'பாப்பாவோடு பாடலாம்! (Songs, Letters & Simple Words)', topics: ['குழந்தைப் பாடல்கள்', 'எளிய சொற்கள்'], completed: false },
    { id: 'c1t4', number: 4, title: 'வந்த பாதை (Term 1 Review & Picture Practice)', topics: ['பயிற்சிகள்', 'திருப்புதல்'], completed: false },
    { id: 'c1t5', number: 5, title: 'பருவம் 2 · ஐ... மகிழ்ச்சி! (Term 2 Recall)', topics: ['கேட்டல்', 'பேசுதல்', 'படித்தல்'], completed: false },
    { id: 'c1t6', number: 6, title: 'பருவம் 2 · கண்ணாமூச்சி (அ, ஆ வரிசை)', topics: ['படக்கதை', 'உயிர்மெய் எழுத்துகள்'], completed: false },
    { id: 'c1t7', number: 7, title: 'பருவம் 2 · கிலிங்... கிலிங்... (இ, ஈ வரிசை)', topics: ['படக்கதை', 'உயிர்மெய் எழுத்துகள்'], completed: false },
    { id: 'c1t8', number: 8, title: 'பருவம் 2 · எதனால்? எதனால்? (உ, ஊ வரிசை)', topics: ['படக்கதை', 'உயிர்மெய் எழுத்துகள்'], completed: false },
  ],
  English: [
    { id: 'c1e1', number: 1, title: 'Unit 1.1: Hi! Hello! (Greetings & Self-Introduction)', topics: ['Greetings', 'My Name'], completed: false },
    { id: 'c1e2', number: 2, title: 'Unit 1.2: Simba and Chinnu (Picture Story & Phonics)', topics: ['Animal Friends', 'Letter Sounds'], completed: false },
    { id: 'c1e3', number: 3, title: 'Unit 1.3: Shake and Jump! (Action Words & Body Parts)', topics: ['Action Verbs', 'Rhymes'], completed: false },
    { id: 'c1e4', number: 4, title: 'Unit 1.4: Look at me! (Alphabet Sounds & Sight Words)', topics: ['Alphabet Phonics', 'Sight Words'], completed: false },
    { id: 'c1e5', number: 5, title: "Unit 2.1: Anu's Red Ribbon (Family, Colours & Story)", topics: ['Colours', 'Storytelling'], completed: false },
    { id: 'c1e6', number: 6, title: 'Unit 2.2: My Finger Family (Family Members Rhyme)', topics: ['Family Words', 'Rhyme'], completed: false },
    { id: 'c1e7', number: 7, title: 'Unit 2.3: The Big Big Beetroot (Cooperation Story)', topics: ['Teamwork', 'Vocabulary'], completed: false },
    { id: 'c1e8', number: 8, title: 'Term 2 · Unit 1.1: My School Bag', topics: ['Classroom Objects', 'Numbers 1–10'], completed: false },
    { id: 'c1e9', number: 9, title: 'Term 2 · Unit 1.2: The Train Station', topics: ["Short 'a' Sound", 'Action Words'], completed: false },
    { id: 'c1e10', number: 10, title: 'Term 2 · Unit 1.3: Bits of Paper', topics: ['Cleanliness Rhyme', 'This is a / an'], completed: false },
    { id: 'c1e11', number: 11, title: "Term 2 · Unit 1.4: The Cat's Hat", topics: ['Phonics', 'Sight Words'], completed: false },
    { id: 'c1e12', number: 12, title: 'Term 2 · Unit 2.1: The Orange Flowers', topics: ['Flowers', 'Colours & Nature'], completed: false },
    { id: 'c1e13', number: 13, title: 'Term 2 · Unit 2.2: The Little Caterpillar', topics: ['Insects', "Short 'i' Sound"], completed: false },
    { id: 'c1e14', number: 14, title: 'Term 2 · Unit 2.3: A Pig in the Pit', topics: ['Phonics Story', 'Term 2 Review'], completed: false },
  ],
  Mathematics: [
    { id: 'c1m1', number: 1, title: 'பந்து எங்கே? (Where is the Ball? — Spatial Positions)', topics: ['உள்ளே / வெளியே', 'மேலே / கீழே'], completed: false },
    { id: 'c1m2', number: 2, title: 'எனக்குப் பிடித்த பொருள்கள் (Shapes, Sizes & Sorting)', topics: ['பெரியது / சிறியது', 'வகைப்படுத்துதல்'], completed: false },
    { id: 'c1m3', number: 3, title: 'பொம்மைகள் எத்தனை? (Counting Numbers 1 to 9 & Zero)', topics: ['எண்கள் 1–9', 'பூச்சியம் (0)'], completed: false },
    { id: 'c1m4', number: 4, title: 'விடுபட்டவை எவை? (Number Order & Sequences)', topics: ['முன் எண் / பின் எண்', 'வரிசை'], completed: false },
    { id: 'c1m5', number: 5, title: 'யாரிடம் அதிகம்? (Comparing Quantities: More & Less)', topics: ['அதிகம் / குறைவு', 'ஒப்பிடுதல்'], completed: false },
    { id: 'c1m6', number: 6, title: 'மொத்த பலூன்கள் (Introduction to Addition up to 9)', topics: ['கூட்டல் (+)', 'மொத்தம்'], completed: false },
    { id: 'c1m7', number: 7, title: 'என்னைச் சுற்றியுள்ள பொருள்கள் (Flat & Solid Shapes)', topics: ['வட்டம், சதுரம், முக்கோணம்'], completed: false },
    { id: 'c1m8', number: 8, title: 'மீதி பலூன்கள் (Introduction to Subtraction)', topics: ['கழித்தல் (−)', 'மீதி'], completed: false },
    { id: 'c1m9', number: 9, title: 'பருவம் 2 · தாகமுள்ள பறவைகள் (Numbers 11–20)', topics: ['எண்கள் 11–20', 'பத்துகள் & ஒன்றுகள்'], completed: false },
    { id: 'c1m10', number: 10, title: 'பருவம் 2 · நிழல் விளையாட்டு (Shadow Play & Shapes)', topics: ['வடிவங்கள்', 'நிழல்கள்'], completed: false },
    { id: 'c1m11', number: 11, title: 'பருவம் 2 · எங்களின் புதிய வளையல்கள் (Addition up to 20)', topics: ['கூட்டல்', 'எண் இணைப்புகள்'], completed: false },
    { id: 'c1m12', number: 12, title: 'பருவம் 2 · பள்ளி செல்லும் வழியில் (Paths & Directions)', topics: ['வழித்தடங்கள்', 'திசைகள்'], completed: false },
    { id: 'c1m13', number: 13, title: 'பருவம் 2 · என்னால் முடியும், உன்னால் முடியுமா? (Measurement)', topics: ['அளவீடு', 'ஒப்பீடு'], completed: false },
    { id: 'c1m14', number: 14, title: 'பருவம் 2 · பெட்டியில் உள்ள வளையல்கள் (Subtraction up to 20)', topics: ['கழித்தல்', 'தொகுத்தல்'], completed: false },
  ],
  'Environmental Studies': [
    { id: 'c1ev1', number: 1, title: 'என் உலகம் (My World — Living & Non-Living Things)', topics: ['உயிருள்ளவை', 'உயிரற்றவை'], completed: false },
    { id: 'c1ev2', number: 2, title: 'என் நலம் (My Health — Hygiene, Food & Safety)', topics: ['தன் சுத்தம்', 'ஆரோக்கிய உணவு'], completed: false },
    { id: 'c1ev3', number: 3, title: 'இயற்கையின் பரிசுகள் (Gifts of Nature)', topics: ['தாவரங்கள்', 'நீர், காற்று, சூரியன்'], completed: false },
    { id: 'c1ev4', number: 4, title: 'என்னைச் சுற்றியுள்ள விலங்குகள் (Animals Around Me)', topics: ['வீட்டு விலங்குகள்', 'காட்டு விலங்குகள்', 'பறவைகள்'], completed: false },
    { id: 'c1ev5', number: 5, title: 'பருவம் 2 · நமது பசுமை நண்பர்கள் (Our Green Friends)', topics: ['தாவரங்கள்', 'விதைகள் & பாகங்கள்'], completed: false },
    { id: 'c1ev6', number: 6, title: "பருவம் 2 · ஜீனியின் தோட்டம் (Jeeni's Garden)", topics: ['தோட்டம்', 'இயற்கை பாதுகாப்பு'], completed: false },
  ],
};

export const TEXTBOOK_CATALOGUE_SEED: TextbookCatalogueRow[] = [
  {
    id: 'cat-ukg',
    classLevel: 'UKG',
    mediumLabel: 'Tamil / English',
    subject: 'Early Learning & Phonics (Separate Module)',
    editionYear: '2026-27',
    workflowStatus: 'draft',
    licenceStatus: 'pending_verification',
    sourceNote: 'Requires age-appropriate early-learning source review',
  },
  ...(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] as ClassLevel[]).map(
    (cls) => {
      const isPublished = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'].includes(cls);
      const subjectLabel =
        cls === '11' || cls === '12'
          ? 'Subject-Group & Vocational Mapping'
          : cls === '1' || cls === '2'
            ? 'Terms 1–3 (EN) & Terms 1–2 (TA): Tamil, English, Mathematics & EVS'
            : cls === '3'
              ? 'Terms 1–3 (EN) & Terms 1–2 (TA): Tamil, English, Maths, Science & Social'
              : cls === '4' || cls === '5' || cls === '6' || cls === '7'
                ? 'Terms 1–3: Tamil, English, Maths, Science & Social'
                : 'Core State Board Subjects';
      const sourceNote =
        cls === '1'
          ? 'Class 1 Terms 1–3 English-medium + Terms 1–2 Tamil-medium ingested'
          : cls === '2' || cls === '3'
            ? `Class ${cls} Terms 1–3 English-medium + Terms 1–2 Tamil-medium core subjects ingested`
            : cls === '4' || cls === '5' || cls === '6' || cls === '7'
              ? `Class ${cls} Terms 1–3 Tamil & English-medium all 5 core subjects ingested`
              : cls === '8'
                ? 'Class 8 full-year Tamil & English-medium Tamil, English, Maths, Science & Social Science ingested'
                : cls === '9'
                  ? 'Class 9 Tamil & English-medium Samacheer Kalvi core subjects ingested'
                  : cls === '10'
                    ? 'Class 10 Samacheer Kalvi Tamil & English-medium all 5 core subjects synced'
                    : cls === '11' || cls === '12'
                      ? `Class ${cls} Tamil & English-medium Higher Secondary subjects ingested`
                      : 'To be catalogued after source verification';
      return {
        id: `cat-${cls}`,
        classLevel: cls,
        mediumLabel: 'Tamil & English',
        subject: subjectLabel,
        editionYear: '2026-27',
        workflowStatus: (isPublished ? 'published' : 'draft') as CurriculumWorkflowStatus,
        licenceStatus: (isPublished ? 'cleared' : 'pending_verification') as LicenceStatus,
        sourceNote,
      };
    },
  ),
];

export const TN_HIGHER_SECONDARY_GROUPS: ReadonlyArray<{
  code: string;
  label: string;
  subjects: readonly string[];
}> = [
  {
    code: 'BIO_MATH',
    label: 'Group 1 · Science (Physics, Chemistry, Mathematics, Biology)',
    subjects: ['Tamil', 'English', 'Physics', 'Chemistry', 'Mathematics', 'Biology'],
  },
  {
    code: 'CS_MATH',
    label: 'Group 2 · Computer Science (Physics, Chemistry, Mathematics, Computer Science)',
    subjects: ['Tamil', 'English', 'Physics', 'Chemistry', 'Mathematics', 'Computer Science'],
  },
  {
    code: 'COMMERCE',
    label: 'Group 3 · Commerce & Accountancy (Accountancy, Commerce, Economics, Computer Applications)',
    subjects: ['Tamil', 'English', 'Accountancy', 'Commerce', 'Economics', 'Computer Applications'],
  },
  {
    code: 'VOCATIONAL',
    label: 'Group 4 · Vocational (Nursing / Agriculture / Office Management)',
    subjects: ['Tamil', 'English', 'Vocational Theory', 'Vocational Practical'],
  },
];

export const TN_CLASS_SUBJECT_MAP: Record<ClassLevel, readonly string[]> = {
  UKG: ['Tamil Early Phonics', 'English Phonics & Stories', 'Early Numbers & Shapes', 'Environmental Awareness'],
  '1': ['Tamil', 'English', 'Mathematics', 'Environmental Studies'],
  '2': ['Tamil', 'English', 'Mathematics', 'Environmental Studies'],
  '3': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
  '4': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
  '5': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
  '6': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
  '7': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
  '8': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science', 'Computer Science'],
  '9': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
  '10': ['Tamil', 'English', 'Mathematics', 'Science', 'Social Science'],
  '11': [
    'Tamil',
    'English',
    'Physics',
    'Chemistry',
    'Mathematics',
    'Biology',
    'Botany',
    'Zoology',
    'Computer Science',
    'Computer Applications',
    'Business Maths and Statistics',
    'Statistics',
    'Accountancy',
    'Commerce',
    'Economics',
    'History',
    'Geography',
    'Political Science',
  ],
  '12': [
    'Tamil',
    'English',
    'Physics',
    'Chemistry',
    'Mathematics',
    'Biology',
    'Botany',
    'Zoology',
    'Computer Science',
    'Computer Applications',
    'Business Maths and Statistics',
    'Statistics',
    'Accountancy',
    'Commerce',
    'Economics',
    'History',
    'Geography',
    'Political Science',
  ],
};

export function filterSubjectsByMedium(
  subjects: readonly SubjectDetail[],
  mediumFilter: 'all' | Medium,
): SubjectDetail[] {
  if (mediumFilter === 'all') return [...subjects];
  return subjects.filter((s) => s.medium === mediumFilter);
}
