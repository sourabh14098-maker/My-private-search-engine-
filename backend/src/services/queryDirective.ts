import type { LanguageStyle } from '../types/api.js'

export type RequestedDepth = 'concise' | 'standard' | 'detailed'

export interface RequestedFormats {
  code: boolean
  table: boolean
  example: boolean
  formula: boolean
  steps: boolean
  bulletList: boolean
}

export interface QueryDirectives {
  rawQuery: string
  searchQuery: string
  languageStyle: LanguageStyle
  explicitLanguageOverride: boolean
  isTranslationQuery: boolean
  requestedDepth: RequestedDepth
  requestedFormats: RequestedFormats
  preferredCodeLanguage?: string
}

/**
 * Unambiguous Roman-script Hinglish words that do not collide with common English words.
 */
export const UNAMBIGUOUS_HINGLISH_WORDS = new Set([
  'kya', 'kyun', 'kyu', 'kaise', 'kaisa', 'kaisi', 'kab', 'kahan', 'kaha',
  'kaun', 'kitna', 'kitne', 'kitni', 'kisko', 'kisse', 'kiska', 'kiski', 'kiske',
  'samjha', 'samjhao', 'samajh', 'samjhana', 'samjhaye', 'samjhaiye', 'samjhado',
  'batao', 'batana', 'bata', 'bataiye', 'bataye', 'batayen', 'batado',
  'sikhao', 'seekho', 'padho', 'sikhe', 'sikhein', 'padhe', 'padhein',
  'bhai', 'yaar', 'dost',
  'karna', 'karo', 'kare', 'karein', 'karen', 'karta', 'karti', 'karte', 'kariye', 'kijiye',
  'dijiye', 'likhe', 'likho', 'likhna', 'dikhao', 'dikha',
  'dena', 'diyo', 'liya', 'diya', 'gaya', 'gayi', 'gaye',
  'chahiye', 'sakta', 'sakti', 'sakte', 'chalega', 'chalta', 'chalti',
  'hota', 'hoti', 'hote', 'hone', 'hona', 'hua', 'hui', 'hue',
  'accha', 'achha', 'theek', 'thik', 'asani', 'aasan', 'saral',
  'zyada', 'jyada', 'bahut', 'bohot', 'thoda', 'thodi', 'thode',
  'mera', 'meri', 'mere', 'tumhara', 'tumhari', 'hamara', 'hamari', 'aapka', 'aapki', 'apna', 'apne', 'apni',
  'mujhe', 'tujhe', 'isse', 'usse', 'isko', 'usko', 'iska', 'iski', 'iske', 'unka', 'unki', 'unke',
  'nahi', 'nahin', 'nai',
  'aise', 'waise', 'kuch', 'kuchh', 'wala', 'wali', 'wale', 'waala', 'waali', 'waale',
  'milega', 'milta', 'milti', 'milte',
  'saath', 'sath', 'beech', 'bich', 'andar', 'bahar', 'upar', 'neeche', 'niche',
  'karan', 'vajah', 'wajah', 'matlab', 'arth', 'paribhasha',
  'niyam', 'fark', 'antar', 'tulna', 'udaharan', 'udhaharan', 'misal',
  'sawal', 'sawaal', 'jawab', 'tareeka', 'tarika', 'vidhi', 'prayog',
  'teeno', 'dono', 'sabhi', 'sabse', 'sirf', 'keval', 'balki', 'lekin', 'magar', 'phir',
  'kyunki', 'kyonki', 'isliye', 'islie', 'taki', 'taaki', 'jabki', 'agar', 'yadi',
  'hai', 'hain', 'hoon', 'hun',
  'tha', 'thi', 'the', // note: 'the' is handled carefully below
  'hoga', 'hogi', 'honge', 'hoge',
  'mein', 'me',
  'bhi', 'toh',
  'yeh', 'woh', 'ye',
  'raha', 'rahi', 'rahe',
  'paani', 'pani', 'suraj', 'dharti', 'prithvi', 'hawa', 'aag', 'bijli', 'garmi', 'sardi', 'tapman',
  'banao', 'banaye', 'banayein', 'banate', 'banata', 'banati',
])

// Tokens inside the set above that collide with high-frequency English words
const ENGLISH_COLLISIONS = new Set(['the', 'me', 'ye'])

// Strict Hinglish-only words that never collide with standard English words
const STRICT_HINGLISH_WORDS = new Set(
  [...UNAMBIGUOUS_HINGLISH_WORDS].filter((w) => !ENGLISH_COLLISIONS.has(w))
)

// Contextual Hinglish postpositions/pronouns (count only alongside strong Hinglish signals)
const CONTEXTUAL_HINGLISH_WORDS = new Set([
  'aur', 'se', 'ko', 'pe', 'par', 'ka', 'ki', 'ke', 'kar', 'hum', 'tum', 'aap', 'wo', 'ya', 'na', 'ek', 'do', 'me', 'bhi',
])

const ENGLISH_FUNCTION_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'what', 'why', 'how', 'when', 'where', 'who', 'which',
  'does', 'do', 'did', 'have', 'has', 'had', 'should', 'would', 'could', 'can', 'will',
  'with', 'from', 'into', 'for', 'about', 'between', 'through', 'and', 'or', 'but', 'not',
  'explain', 'describe', 'define', 'compare', 'difference', 'need', 'needs', 'give', 'write',
  'show', 'list', 'tell', 'please', 'answer', 'respond', 'reply', 'example', 'examples',
])

/**
 * Explicit language override patterns. Evaluated in priority order before automatic script/lexicon detection.
 * IMPORTANT: Translation queries like "Translate hello to Hindi" are flagged as translation queries
 * and handled appropriately without breaking translation search intent.
 */
const EXPLICIT_OVERRIDE_PATTERNS: Array<{
  style: LanguageStyle
  regex: RegExp
  stripRegex: RegExp
}> = [
  // Roman Hinglish explicit overrides (checked BEFORE Hindi so "Roman Hindi" / "Hinglish" doesn't match plain "Hindi")
  {
    style: 'hinglish',
    regex: /\b(?:in\s+hinglish|in\s+roman\s+hindi|in\s+latin\s+hindi|hinglish\s+(?:mein|me|language)|roman\s+hindi\s+(?:mein|me)|(?:answer|respond|reply|explain|write|tell|batao|samjhao)\s+(?:it\s+|this\s+)?(?:in\s+)?(?:hinglish|roman\s+hindi))\b|(?:हिंग्लिश\s+में|रोमन\s+हिंदी\s+में|रोमन\s+हिन्दी\s+में)/i,
    stripRegex: /(?:[,;.!?]?\s*(?:please\s+)?(?:answer|respond|reply|explain|write|tell\s+me|batao|samjhao)?\s*(?:it\s+|this\s+)?(?:in\s+)?(?:natural\s+|simple\s+|easy\s+)?(?:hinglish|roman\s+hindi|latin\s+hindi)(?:\s+(?:language|script|mein|me))?\s*(?:please|bhai|yaar)?)|(?:हिंग्लिश\s+में|रोमन\s+हिंदी\s+में|रोमन\s+हिन्दी\s+में)/gi,
  },
  // Hindi (Devanagari) explicit overrides
  {
    style: 'hindi',
    regex: /\b(?:(?:answer|respond|reply|explain|write|summarize|summarise|tell\s+me)\s+(?:it\s+|this\s+)?in\s+(?:devanagari\s+)?hindi|in\s+(?:pure\s+|simple\s+|easy\s+|natural\s+|devanagari\s+)?hindi|hindi\s+(?:mein|me|bhasha\s+mein|language\s+mein)|devanagari\s+(?:mein|me|script))\b|(?:हिंदी\s+में|हिन्दी\s+में|देवनागरी\s+में)/i,
    stripRegex: /(?:[,;.!?]?\s*(?:please\s+)?(?:answer|respond|reply|explain|write|summarize|summarise|tell\s+me|batao|samjhao)?\s*(?:it\s+|this\s+)?(?:in\s+)?(?:pure\s+|simple\s+|easy\s+|natural\s+|devanagari\s+)?(?:hindi|devanagari)(?:\s+(?:language|script|bhasha|mein|me))?\s*(?:please|samjhao|samjhaie|samjhaiye|batao|bataiye|likho)?)|(?:[,;.!?]?\s*(?:हिंदी|हिन्दी|देवनागरी)\s+में\s*(?:समझाएं|समझाइए|बताएं|बताइए|लिखें|उत्तर\s+दें|जवाब\s+दें)?)/gi,
  },
  // English explicit overrides
  {
    style: 'english',
    regex: /\b(?:(?:answer|respond|reply|explain|write|summarize|summarise|tell\s+me|batao|samjhao)\s+(?:it\s+|this\s+)?in\s+(?:plain\s+|simple\s+|easy\s+|natural\s+)?english|in\s+(?:plain\s+|simple\s+|easy\s+|natural\s+)?english|english\s+(?:mein|me|bhasha\s+mein|language\s+mein))\b|(?:अंग्रेजी\s+में|अंग्रेज़ी\s+में|इंग्लिश\s+में)/i,
    stripRegex: /(?:[,;.!?]?\s*(?:please\s+)?(?:answer|respond|reply|explain|write|summarize|summarise|tell\s+me|batao|samjhao)?\s*(?:it\s+|this\s+)?(?:in\s+)?(?:plain\s+|simple\s+|easy\s+|natural\s+)?english(?:\s+(?:language|bhasha|mein|me))?\s*(?:please|samjhao|batao)?)|(?:[,;.!?]?\s*(?:अंग्रेजी|अंग्रेज़ी|इंग्लिश)\s+में\s*(?:समझाएं|समझाइए|बताएं|बताइए|लिखें|उत्तर\s+दें|जवाब\s+दें)?)/gi,
  },
]

const TRANSLATION_QUERY_PATTERN =
  /\b(?:translate|translation|meaning\s+of\s+.+\s+in\s+(?:hindi|english|hinglish|urdu|spanish|french|german)|how\s+do\s+you\s+say|in\s+hindi\s+word|hindi\s+meaning|english\s+meaning|shabdkosh|anuvad|anuvaad)\b|(?:अनुवाद|मतलब\s+क्या\s+होता\s+है|हिंदी\s+अर्थ|अंग्रेजी\s+अर्थ)/i

const CODE_LANG_MAP: Array<{ lang: string; regex: RegExp }> = [
  { lang: 'python', regex: /\bpython\b/i },
  { lang: 'javascript', regex: /\b(?:javascript|js|node\.?js)\b/i },
  { lang: 'typescript', regex: /\b(?:typescript|ts)\b/i },
  { lang: 'java', regex: /\bjava\b(?!\s*(?:script|island|sea|coffee|bean|indonesia))/i },
  { lang: 'cpp', regex: /\b(?:c\+\+|cpp)\b/i },
  { lang: 'csharp', regex: /\b(?:c#|csharp)\b/i },
  { lang: 'c', regex: /\bin\s+c\b(?![+#])/i },
  { lang: 'go', regex: /\b(?:golang|go\s+language|in\s+go)\b/i },
  { lang: 'rust', regex: /\brust\b/i },
  { lang: 'sql', regex: /\bsql\b/i },
  { lang: 'html', regex: /\bhtml\b/i },
  { lang: 'css', regex: /\bcss\b/i },
  { lang: 'bash', regex: /\b(?:bash|shell\s+script)\b/i },
]

/**
 * Checks if a query explicitly asks to translate a phrase or look up a word's translation/meaning.
 */
export function isTranslationOrDictionaryQuery(query: string): boolean {
  if (!query || typeof query !== 'string') return false
  return TRANSLATION_QUERY_PATTERN.test(query.trim())
}

/**
 * Detects explicit language instruction overrides before falling back to automatic script/lexicon detection.
 */
export function detectExplicitLanguageOverride(query: string): LanguageStyle | null {
  if (!query || typeof query !== 'string') return null
  const trimmed = query.trim()
  if (!trimmed) return null

  // Do not treat "translate hello to Hindi" as a request for a Devanagari-only explanation
  if (/\btranslate\b/i.test(trimmed)) return null

  // Do not treat "meaning of X in Hindi" / "X ka Hindi meaning" as a language override for explanation
  if (/\b(?:meaning\s+(?:of|in)|word\s+in\s+hindi|hindi\s+meaning|english\s+meaning)\b/i.test(trimmed)) {
    return null
  }

  for (const entry of EXPLICIT_OVERRIDE_PATTERNS) {
    if (entry.regex.test(trimmed)) {
      return entry.style
    }
  }

  return null
}

/**
 * Detects natural language style from script and vocabulary when no explicit override is present.
 */
export function detectAutomaticLanguageStyle(query: string): LanguageStyle {
  if (!query || typeof query !== 'string') return 'english'
  const trimmed = query.trim()
  if (!trimmed) return 'english'

  // 1. Devanagari script detection (Hindi)
  const devanagariMatches = trimmed.match(/[\u0900-\u097F]/g)
  if (devanagariMatches && devanagariMatches.length >= 1) {
    return 'hindi'
  }

  // 2. Roman-script Hinglish detection
  const words = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (words.length === 0) return 'english'

  let strictHinglishCount = 0
  let contextualCount = 0
  let englishCount = 0

  for (const w of words) {
    if (STRICT_HINGLISH_WORDS.has(w)) {
      strictHinglishCount++
    } else if (CONTEXTUAL_HINGLISH_WORDS.has(w)) {
      contextualCount++
    }
    if (ENGLISH_FUNCTION_WORDS.has(w)) {
      englishCount++
    }
  }

  // Special handling for "in hinglish" without explicit match was caught above.
  if (strictHinglishCount >= 1) {
    // Edge case: English meta-query asking about a quoted Hindi word, e.g. "What does the Hindi word 'kya' mean in English?"
    if (englishCount >= 4 && englishCount > strictHinglishCount * 2 && contextualCount === 0) {
      return 'english'
    }
    return 'hinglish'
  }

  // Require at least 2 contextual words with zero strong English structure before inferring Hinglish
  if (contextualCount >= 2 && englishCount === 0) {
    return 'hinglish'
  }

  return 'english'
}

/**
 * Parses a raw user query into:
 * - requested response language (honoring explicit overrides first!)
 * - cleaned `searchQuery` separated from language & formatting directives
 * - requested output depth & formatting constraints (code, table, example, formula, steps, bullets)
 */
export function parseQueryDirectives(rawQuery: string): QueryDirectives {
  const trimmed = (rawQuery || '').trim()
  if (!trimmed) {
    return {
      rawQuery: '',
      searchQuery: '',
      languageStyle: 'english',
      explicitLanguageOverride: false,
      isTranslationQuery: false,
      requestedDepth: 'standard',
      requestedFormats: {
        code: false,
        table: false,
        example: false,
        formula: false,
        steps: false,
        bulletList: false,
      },
    }
  }

  const isTranslationQuery = isTranslationOrDictionaryQuery(trimmed)
  const override = detectExplicitLanguageOverride(trimmed)
  const languageStyle = override ?? detectAutomaticLanguageStyle(trimmed)
  const explicitLanguageOverride = override !== null

  // Requested formatting flags
  const requestedFormats: RequestedFormats = {
    code:
      /\b(?:with\s+(?:a\s+)?(?:code|program|script|snippet)|in\s+(?:code|python|java|javascript|typescript|c\+\+|cpp|c#|csharp|go|golang|rust|sql|bash)|write\s+(?:a\s+)?(?:code|program|function|script|class|query)|code\s+(?:example|snippet|sample)|give\s+(?:a\s+|me\s+)?code|code\s+(?:de|do|likho|banao|ke\s+saath)|program\s+(?:likho|banao))\b|(?:कोड\s+के\s+साथ|कोड\s+लिख|प्रोग्राम\s+लिख)/i.test(
        trimmed
      ),
    table: /\b(?:in\s+a\s+table|as\s+a\s+table|table\s+format|tabular|comparison\s+table|create\s+a\s+table|make\s+a\s+table|table\s+me|table\s+mein|table\s+banao)\b|(?:तालिका|टेबल\s+में)/i.test(
      trimmed
    ),
    example: /\b(?:example|examples|with\s+an?\s+example|give\s+(?:an?\s+|me\s+)?(?:simple\s+|real[\s-]world\s+|practical\s+)?example|for\s+example|udaharan|udhaharan|misal|example\s+(?:do|de|batao|ke\s+saath))\b|(?:उदाहरण)/i.test(
      trimmed
    ),
    formula: /\b(?:formula|equation|derivation|expression|sutr|sutra|samikaran)\b|(?:सूत्र|समीकरण|फ़ॉर्मूला|फार्मूला)/i.test(
      trimmed
    ),
    steps: /\b(?:step[\s-]by[\s-]step|steps\s+to|numbered\s+list|how\s+to|procedure|recipe|kram\s+se|step\s+mein)\b|(?:चरण\s+दर\s+चरण|कैसे\s+करें|तरीका|विधि)/i.test(
      trimmed
    ),
    bulletList: /\b(?:bullet\s+points?|bullets?|key\s+points?|summary\s+points?|in\s+points?)\b|(?:बुलेट\s+पॉइंट|मुख्य\s+बिंदु)/i.test(
      trimmed
    ),
  }

  // Detect preferred coding language if mentioned
  let preferredCodeLanguage: string | undefined
  for (const entry of CODE_LANG_MAP) {
    if (entry.regex.test(trimmed)) {
      preferredCodeLanguage = entry.lang
      break
    }
  }

  // Requested answer depth / length
  let requestedDepth: RequestedDepth = 'standard'
  if (
    /\b(?:in\s+short|short\s+answer|brief|briefly|concise|quick|tl;?dr|one\s+sentence|1\s+sentence|one\s+line|summary\s+only|short\s+me|short\s+mein)\b|(?:संक्षेप\s+में|छोटे\s+में)/i.test(
      trimmed
    )
  ) {
    requestedDepth = 'concise'
  } else if (
    /\b(?:in\s+detail|detailed|deep\s+dive|comprehensive|thorough|elaborate|full\s+explanation|step[\s-]by[\s-]step|with\s+examples?|complete\s+guide|vistaar|vistar)\b|(?:विस्तार\s+से|विस्तृत|पूरी\s+जानकारी)/i.test(
      trimmed
    )
  ) {
    requestedDepth = 'detailed'
  }

  // Build clean searchQuery separated from language/formatting instructions
  // For translation queries, keep the original query intact so dictionary/translation sources match!
  let searchQuery = trimmed
  if (!isTranslationQuery) {
    // 1. Strip explicit language override phrases
    for (const entry of EXPLICIT_OVERRIDE_PATTERNS) {
      if (entry.regex.test(searchQuery)) {
        searchQuery = searchQuery.replace(entry.stripRegex, ' ')
      }
    }

    // 2. Strip formatting & length directives
    searchQuery = searchQuery
      .replace(/[,;.!?]?\s*(?:please\s+)?(?:in\s+a\s+table|as\s+a\s+table|in\s+table\s+format|in\s+tabular\s+format|using\s+a\s+table|with\s+a\s+table|in\s+bullet\s+points?|using\s+bullet\s+points?|as\s+bullet\s+points?|in\s+short|briefly|concisely|in\s+detail|in\s+simple\s+words|in\s+simple\s+terms|like\s+i'?m\s+(?:5|five)|step[\s-]by[\s-]step)\b/gi, ' ')
      .replace(/[,;.!?]?\s*(?:please\s+)?(?:give|show|provide|include|add)\s+(?:me\s+)?(?:a\s+|an\s+|some\s+)?(?:simple\s+|short\s+|brief\s+|quick\s+|clear\s+|good\s+|practical\s+|real[\s-]world\s+|runnable\s+|complete\s+)?(?:examples?|code\s+examples?|code\s+snippets?|analogies|formula|equations?|summary|explanation)\b(?:\s+please)?/gi, ' ')
      .replace(/[,;.!?]?\s*(?:simple\s+)?(?:example|code|program|udaharan|udhaharan)\s+(?:do|de|batao|likho|banao|dikhao|ke\s+saath)\b/gi, ' ')
      .replace(/[,;.!?]?\s*(?:aur|and)\s+(?:simple\s+|short\s+)?(?:example|code|program)\s*(?:do|de|batao|likho|banao)?\s*$/gi, ' ')
      .replace(/^(?:bhai|yaar|dost|please|hey|hi|hello)[,\s]+/i, '')
      .replace(/\s+(?:please|bhai|yaar|dost)\s*[.?!]*$/i, '')
      .replace(/[,;.!?]+\s*$/g, '')
      .replace(/^\s*[,;.!?]+/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim()

    // If stripping removed too much (e.g. a query that was mostly directive text), preserve rawQuery
    if (searchQuery.replace(/[^\p{L}\p{N}]/gu, '').length < 2) {
      searchQuery = trimmed
    }
  }

  return {
    rawQuery: trimmed,
    searchQuery,
    languageStyle,
    explicitLanguageOverride,
    isTranslationQuery,
    requestedDepth,
    requestedFormats,
    preferredCodeLanguage,
  }
}

/**
 * Checks whether a URL or domain represents a translation or dictionary website
 * that should be demoted when the user is NOT asking for a translation or word meaning.
 */
export function isTranslationOrDictionarySite(urlOrDomain?: string): boolean {
  if (!urlOrDomain || typeof urlOrDomain !== 'string') return false
  const lower = urlOrDomain.toLowerCase()

  const translationDomains = [
    'translate.google.',
    'translate.bing.',
    'translate.yandex.',
    'deepl.com',
    'reverso.net',
    'linguee.com',
    'glosbe.com',
    'bab.la',
    'wordreference.com',
    'shabdkosh.com',
    'hinkhoj.com',
    'dict.hinkhoj.com',
    'meaninginhindi.com',
    'meaninghindi.com',
    'hindienglishdictionary',
    'englishtohindi',
    'urduword.com',
    'rekhtadictionary.com',
    'dictionary.com',
    'merriam-webster.com',
    'collinsdictionary.com',
    'oxfordlearnersdictionaries.com',
    'wiktionary.org',
    'thesaurus.com',
    'urbandictionary.com',
    'vocabulary.com',
    'freedictionary.com',
    'thefreedictionary.com',
    'mymemory.translated.net',
    'itranslate.com',
    'pons.com',
    'leo.org',
    'jisho.org',
    'spanishdict.com',
    'hindi.dict.',
  ]

  for (const domain of translationDomains) {
    if (lower.includes(domain)) return true
  }

  // Sub-path patterns on otherwise authoritative domains (e.g. cambridge.org/dictionary)
  if (/\/(?:dictionary|translate|translator|english-hindi|hindi-english|meaning-in-hindi)\//i.test(lower)) {
    return true
  }

  return false
}
