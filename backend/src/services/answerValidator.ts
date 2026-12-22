import type { AnswerSource, LanguageStyle } from '../types/api.js'
import type { RequestedFormats } from './queryDirective.js'

export type ValidationIssueCode =
  | 'EMPTY_ANSWER'
  | 'WRONG_LANGUAGE_DEVANAGARI_IN_ENGLISH'
  | 'WRONG_LANGUAGE_HINGLISH_IN_ENGLISH'
  | 'WRONG_LANGUAGE_MISSING_DEVANAGARI'
  | 'WRONG_LANGUAGE_DEVANAGARI_IN_HINGLISH'
  | 'WRONG_LANGUAGE_PURE_ENGLISH_IN_HINGLISH'
  | 'REPETITION_SENTENCE_DUPLICATE'
  | 'REPETITION_CLAUSE_LOOP'
  | 'REPETITION_PARAGRAPH_DUPLICATE'
  | 'INCOMPLETE_TRUNCATED_BY_LENGTH'
  | 'INCOMPLETE_UNCLOSED_CODE_FENCE'
  | 'INCOMPLETE_DANGLING_ENDING'
  | 'INCOMPLETE_DANGLING_HEADING'
  | 'INCOMPLETE_TABLE'
  | 'MISSING_REQUESTED_CODE'
  | 'MISSING_REQUESTED_TABLE'
  | 'MISSING_REQUESTED_FORMULA'
  | 'INVALID_CITATION_RANGE'
  | 'UNSUPPORTED_CITATIONS_ONLY'

export interface AnswerValidationIssue {
  code: ValidationIssueCode
  severity: 'hard' | 'soft'
  message: string
}

export interface AnswerValidationMetrics {
  devanagariCharCount: number
  latinWordCount: number
  devanagariRatio: number
  hinglishMarkerCount: number
  duplicateSentenceRatio: number
  hasClauseLoop: boolean
  citationCount: number
  outOfRangeCitationCount: number
  hasCodeBlock: boolean
  hasTable: boolean
}

export interface AnswerValidationInput {
  answer: string
  languageStyle: LanguageStyle
  sourceCount: number
  sources?: AnswerSource[]
  requestedFormats?: RequestedFormats
  doneReason?: string
  rawAnswerHadInvalidCitations?: boolean
}

export interface AnswerValidationResult {
  valid: boolean
  hardIssues: AnswerValidationIssue[]
  softIssues: AnswerValidationIssue[]
  issues: AnswerValidationIssue[]
  metrics: AnswerValidationMetrics
  retryFeedback: string
}

// High-precision Roman Hinglish grammatical markers used to detect language drift in prose
const PROSE_HINGLISH_MARKERS = new Set([
  'hai', 'hain', 'hoon', 'hun', 'hota', 'hoti', 'hote', 'hoga', 'hogi', 'honge',
  'kya', 'kyun', 'kyu', 'kaise', 'kaisa', 'kaisi', 'kab', 'kahan', 'kaun',
  'nahi', 'nahin', 'bhi', 'toh', 'aur', 'lekin', 'magar', 'kyunki', 'kyonki',
  'isliye', 'islie', 'taki', 'taaki', 'balki', 'jabki', 'agar',
  'mein', 'iska', 'iski', 'iske', 'iskee', 'uska', 'uski', 'uske',
  'karta', 'karti', 'karte', 'karna', 'karo', 'kare', 'karein', 'karen',
  'sakta', 'sakti', 'sakte', 'chahiye', 'wala', 'wali', 'wale',
  'raha', 'rahi', 'rahe', 'gaya', 'gayi', 'gaye', 'liya', 'diya',
  'yeh', 'woh', 'apna', 'apne', 'apni', 'hum', 'aap', 'mujhe', 'isko', 'usko',
  'bahut', 'bohot', 'zyada', 'jyada', 'thoda', 'thodi', 'kuch', 'kuchh',
  'saath', 'sath', 'beech', 'karan', 'vajah', 'wajah', 'matlab', 'niyam',
  'fark', 'antar', 'udaharan', 'batao', 'samjho', 'samjhao', 'bhai', 'yaar',
  'cheezein', 'cheez', 'patariyon', 'patriyo', 'failta', 'failti', 'failte',
  'garm', 'tapman', 'prithvi', 'paani', 'suraj', 'dharti', 'hawa',
  'ek', 'kee', 'rahayen', 'gaa', 'jab', 'tab', 'pehle', 'baad', 'liye',
  'jata', 'jati', 'jate', 'milega', 'milta', 'milti', 'milte', 'deta', 'deti', 'dete',
])

const PROSE_STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'have', 'has', 'had',
  'were', 'was', 'are', 'been', 'into', 'some', 'more', 'most', 'also', 'than',
  'then', 'they', 'their', 'what', 'when', 'where', 'which', 'who', 'why', 'how',
  'each', 'other', 'such', 'only', 'very', 'much', 'just', 'even', 'will',
  'would', 'could', 'should', 'can', 'not', 'but', 'you', 'your', 'our', 'its',
  'it', 'is', 'an', 'a', 'in', 'on', 'at', 'by', 'to', 'of', 'or', 'as', 'if',
  'hai', 'hain', 'ka', 'ki', 'ke', 'ko', 'se', 'me', 'mein', 'par', 'aur', 'ek',
  'yeh', 'woh', 'ye', 'wo', 'toh', 'bhi', 'hai', 'tha', 'thi', 'the',
  'है', 'हैं', 'का', 'की', 'के', 'को', 'से', 'में', 'पर', 'और', 'या', 'भी',
  'तो', 'एक', 'यह', 'वह', 'इस', 'उस', 'था', 'थी', 'थे', 'हो', 'होता', 'होती', 'होते',
])

/**
 * Strips fenced code blocks, inline code, URLs, markdown link destinations, and citation markers
 * so language/script/repetition validation ONLY inspects natural-language prose.
 */
export function extractProseForValidation(text: string): string {
  if (!text) return ''
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/`[^`\n]+`/g, ' ')
    .replace(/\[([^\]]+)\]\(https?:\/\/[^\s)]+\)/g, '$1')
    .replace(/https?:\/\/[^\s)]+/g, ' ')
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, ' ')
    .replace(/[*_#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Unicode-aware substantive token extractor supporting Latin and Devanagari scripts.
 */
function tokenizeProse(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !PROSE_STOP_WORDS.has(w) && !/^\d+$/.test(w))
}

function tokenSimilarity(tokensA: string[], tokensB: string[]): { containment: number; jaccard: number } {
  if (tokensA.length === 0 || tokensB.length === 0) return { containment: 0, jaccard: 0 }
  const setB = new Set(tokensB)
  const stemsB = new Set(tokensB.map((t) => (t.length >= 4 ? t.slice(0, 4) : t)))

  let overlap = 0
  for (const t of tokensA) {
    const stem = t.length >= 4 ? t.slice(0, 4) : t
    if (setB.has(t) || stemsB.has(stem)) overlap++
  }

  const minLen = Math.min(tokensA.length, tokensB.length)
  const union = tokensA.length + tokensB.length - overlap
  return {
    containment: overlap / Math.max(1, minLen),
    jaccard: overlap / Math.max(1, union),
  }
}

/**
 * Splits prose into sentences across both Latin (.!?) and Devanagari danda (।॥) boundaries.
 */
export function splitMultilingualSentences(text: string): string[] {
  if (!text) return []
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, '\n')
    .split(/(?:(?<=[.!?।॥])\s+|\r?\n+)/)
    .map((s) => s.replace(/^[-*•+\d.)]+\s+/, '').trim())
    .filter((s) => s.length >= 12)
}

/**
 * Detects intra-sentence repetitive clause loops produced by small local LLMs, e.g.:
 * "X aur X" or "iska matlab hai ki ek force ek mass ke saath aur iska matlab hai ki ek force ek mass ke saath"
 */
export function detectClauseRepetitionLoop(text: string): boolean {
  const prose = extractProseForValidation(text)
  const words = prose
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (words.length < 10) return false

  // Sliding n-gram repetition check to catch genuine LLM loops without false-positiving on legitimate concept mentions
  const ngramPositions = new Map<string, number[]>()
  const n = 5
  for (let i = 0; i <= words.length - n; i++) {
    const gram = words.slice(i, i + n).join(' ')
    const list = ngramPositions.get(gram)
    if (list) {
      const gap = i - list[list.length - 1]
      // Adjacent/near-adjacent 5-word loop (<= 10 words apart) OR repeated >= 3 times total
      if (gap >= n && gap <= 10) {
        return true
      }
      list.push(i)
      if (list.length >= 3) {
        return true
      }
    } else {
      ngramPositions.set(gram, [i])
    }
  }

  // Also detect longer 6-word loops up to 22 words apart (e.g. "iska matlab hai ki ek force ... aur iska matlab hai ki ek force ...")
  const sixGramPositions = new Map<string, number[]>()
  if (words.length >= 12) {
    for (let i = 0; i <= words.length - 6; i++) {
      const gram = words.slice(i, i + 6).join(' ')
      const prev = sixGramPositions.get(gram)
      if (prev && i - prev[prev.length - 1] >= 6 && i - prev[prev.length - 1] <= 22) {
        return true
      }
      if (prev) {
        prev.push(i)
      } else {
        sixGramPositions.set(gram, [i])
      }
    }
  }

  return false
}

/**
 * Checks whether a markdown table exists in the answer text.
 */
export function hasMarkdownTable(text: string): boolean {
  const lines = text.split(/\r?\n/)
  for (let i = 0; i + 1 < lines.length; i++) {
    if (
      lines[i].includes('|') &&
      /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      return true
    }
  }
  return false
}

/**
 * Checks if a markdown table appears truncated/incomplete (header + delimiter with zero body rows).
 */
export function hasIncompleteTable(text: string): boolean {
  const lines = text.split(/\r?\n/)
  for (let i = 0; i + 1 < lines.length; i++) {
    if (
      lines[i].includes('|') &&
      /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      const next = (lines[i + 2] || '').trim()
      if (!next || !next.includes('|')) {
        return true
      }
    }
  }
  return false
}

/**
 * Reusable validation layer for DitchX AI answer outputs.
 * Evaluates language/script compliance, repetition, completeness, citation integrity, and requested format.
 */
export function validateAnswerOutput(input: AnswerValidationInput): AnswerValidationResult {
  const answer = (input.answer || '').trim()
  const issues: AnswerValidationIssue[] = []
  const prose = extractProseForValidation(answer)

  const devanagariChars = prose.match(/[\u0900-\u097F]/g) || []
  const latinWords = prose.match(/[a-zA-Z]{2,}/g) || []
  const nonWsChars = prose.replace(/\s+/g, '')
  const devanagariCharCount = devanagariChars.length
  const latinWordCount = latinWords.length
  const devanagariRatio = nonWsChars.length > 0 ? devanagariCharCount / nonWsChars.length : 0

  const lowerWords = latinWords.map((w) => w.toLowerCase())
  const hinglishMarkerCount = lowerWords.filter((w) => PROSE_HINGLISH_MARKERS.has(w)).length

  // Check fenced code blocks and tables
  const fenceMatches = answer.match(/```/g) || []
  const hasCodeBlock = fenceMatches.length >= 2
  const hasUnclosedFence = fenceMatches.length % 2 !== 0
  const hasTable = hasMarkdownTable(answer)

  // Check citations outside code blocks
  const textNoCode = answer.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/`[^`\n]+`/g, ' ')
  const citeMatches = [...textNoCode.matchAll(/\[([\d\s,]+)\]/g)]
  let citationCount = 0
  let outOfRangeCitationCount = 0
  for (const m of citeMatches) {
    const nums = m[1]
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n))
    for (const num of nums) {
      citationCount++
      if (num < 1 || num > input.sourceCount) {
        outOfRangeCitationCount++
      }
    }
  }

  // 1. Empty / trivial check
  const substantiveText = prose.replace(/[^\p{L}\p{M}\p{N}]/gu, '')
  if (!answer || (substantiveText.length < 3 && !hasCodeBlock)) {
    issues.push({
      code: 'EMPTY_ANSWER',
      severity: 'hard',
      message: 'Answer is empty or contains no substantive text.',
    })
  }

  // 2. Language & script compliance checks
  if (prose.length >= 15) {
    if (input.languageStyle === 'english') {
      if (devanagariCharCount >= 4 || (devanagariRatio >= 0.08 && devanagariCharCount >= 2)) {
        issues.push({
          code: 'WRONG_LANGUAGE_DEVANAGARI_IN_ENGLISH',
          severity: 'hard',
          message: 'English answer contains Devanagari (Hindi) script.',
        })
      }
      // Flag Roman Hinglish drift in English prose (require >= 3 markers or >= 2 and >= 8% of words)
      if (
        hinglishMarkerCount >= 3 ||
        (hinglishMarkerCount >= 2 && latinWordCount > 0 && hinglishMarkerCount / latinWordCount >= 0.08)
      ) {
        issues.push({
          code: 'WRONG_LANGUAGE_HINGLISH_IN_ENGLISH',
          severity: 'hard',
          message: `English answer drifted into Roman Hinglish (${hinglishMarkerCount} Hinglish markers detected).`,
        })
      }
    } else if (input.languageStyle === 'hindi') {
      // Hindi response must predominantly use Devanagari script in prose (technical terms/code already stripped)
      if (devanagariCharCount < 6 || (latinWordCount >= 8 && devanagariRatio < 0.25)) {
        issues.push({
          code: 'WRONG_LANGUAGE_MISSING_DEVANAGARI',
          severity: 'hard',
          message: 'Hindi answer does not use Devanagari script consistently.',
        })
      }
    } else if (input.languageStyle === 'hinglish') {
      if (devanagariCharCount >= 3) {
        issues.push({
          code: 'WRONG_LANGUAGE_DEVANAGARI_IN_HINGLISH',
          severity: 'hard',
          message: 'Roman Hinglish answer contains Devanagari script.',
        })
      }
      // Substantive Hinglish answer with zero Hinglish markers fell back to pure English
      if (latinWordCount >= 18 && hinglishMarkerCount === 0) {
        issues.push({
          code: 'WRONG_LANGUAGE_PURE_ENGLISH_IN_HINGLISH',
          severity: 'hard',
          message: 'Hinglish answer fell back to pure English without Roman Hinglish phrasing.',
        })
      }
    }
  }

  // 3. Repetition checks (sentence-level, semantic, and intra-sentence clause loops)
  const sentences = splitMultilingualSentences(answer)
  let duplicateSentenceCount = 0
  const seenTokens: string[][] = []
  for (const sent of sentences) {
    const tokens = tokenizeProse(sent)
    if (tokens.length < 4) continue
    let isDup = false
    for (const prev of seenTokens) {
      const sim = tokenSimilarity(tokens, prev)
      if (sim.jaccard >= 0.65 || (Math.min(tokens.length, prev.length) >= 5 && sim.containment >= 0.8)) {
        isDup = true
        break
      }
    }
    if (isDup) {
      duplicateSentenceCount++
    } else {
      seenTokens.push(tokens)
    }
  }
  const duplicateSentenceRatio = sentences.length > 0 ? duplicateSentenceCount / sentences.length : 0
  const hasClauseLoop = detectClauseRepetitionLoop(answer)

  if (hasClauseLoop) {
    issues.push({
      code: 'REPETITION_CLAUSE_LOOP',
      severity: 'hard',
      message: 'Answer contains repetitive phrasing loops inside or across sentences.',
    })
  }
  if (duplicateSentenceCount >= 2 && duplicateSentenceRatio >= 0.25) {
    issues.push({
      code: 'REPETITION_SENTENCE_DUPLICATE',
      severity: 'hard',
      message: `Answer repeats ${duplicateSentenceCount} semantically duplicate sentences (${Math.round(duplicateSentenceRatio * 100)}%).`,
    })
  } else if (duplicateSentenceCount >= 1) {
    issues.push({
      code: 'REPETITION_SENTENCE_DUPLICATE',
      severity: 'soft',
      message: `Answer contains ${duplicateSentenceCount} repeated sentence(s).`,
    })
  }

  // Check duplicate paragraphs
  const paragraphs = answer
    .replace(/```[\s\S]*?(?:```|$)/g, '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 40)
  if (paragraphs.length >= 2) {
    const paraTokens = paragraphs.map(tokenizeProse)
    let dupParas = 0
    for (let i = 1; i < paraTokens.length; i++) {
      for (let j = 0; j < i; j++) {
        if (paraTokens[i].length >= 6 && paraTokens[j].length >= 6) {
          const sim = tokenSimilarity(paraTokens[i], paraTokens[j])
          if (sim.jaccard >= 0.65 || sim.containment >= 0.82) {
            dupParas++
            break
          }
        }
      }
    }
    if (dupParas >= 1) {
      issues.push({
        code: 'REPETITION_PARAGRAPH_DUPLICATE',
        severity: 'hard',
        message: 'Answer contains semantically duplicate paragraphs.',
      })
    }
  }

  // 4. Completeness checks
  if (input.doneReason === 'length') {
    issues.push({
      code: 'INCOMPLETE_TRUNCATED_BY_LENGTH',
      severity: 'hard',
      message: 'Answer generation was cut off by token length limit.',
    })
  }
  if (hasUnclosedFence) {
    issues.push({
      code: 'INCOMPLETE_UNCLOSED_CODE_FENCE',
      severity: 'hard',
      message: 'Answer contains an unclosed fenced code block.',
    })
  }
  if (hasIncompleteTable(answer)) {
    issues.push({
      code: 'INCOMPLETE_TABLE',
      severity: 'hard',
      message: 'Answer contains a markdown table with no data rows.',
    })
  }

  const lines = answer.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const lastLine = lines[lines.length - 1] || ''
  if (lastLine && (/^#{1,6}\s+/.test(lastLine) || /^\*\*[^*]+\*\*:?$/.test(lastLine))) {
    issues.push({
      code: 'INCOMPLETE_DANGLING_HEADING',
      severity: 'soft',
      message: 'Answer ends with a dangling heading with no content underneath.',
    })
  }

  if (
    lastLine &&
    !lastLine.startsWith('```') &&
    !lastLine.includes('|') &&
    /(?:\.\.\.|…|[:;,]|(?:\s+(?:and|or|because|with|for|of|the|a|an|that|which|to|in|is|are|aur|ya|ki|ke|ka|se|mein|hai|और|या|कि|के|का|से|में|है)))$/i.test(
      lastLine.replace(/\s*\[\d+(?:\s*,\s*\d+)*\]\s*$/, '')
    )
  ) {
    issues.push({
      code: 'INCOMPLETE_DANGLING_ENDING',
      severity: 'hard',
      message: 'Answer appears cut off mid-sentence.',
    })
  }

  // 5. Requested format checks
  if (input.requestedFormats?.code && !hasCodeBlock) {
    issues.push({
      code: 'MISSING_REQUESTED_CODE',
      severity: 'soft',
      message: 'User requested code, but no fenced code block was returned.',
    })
  }
  if (input.requestedFormats?.table && !hasTable) {
    issues.push({
      code: 'MISSING_REQUESTED_TABLE',
      severity: 'soft',
      message: 'User requested a table, but no markdown table was returned.',
    })
  }
  if (
    input.requestedFormats?.formula &&
    !/[=→ΔαβγλμΩ±×÷^√]|->|\\frac|\bformula\b/i.test(answer)
  ) {
    issues.push({
      code: 'MISSING_REQUESTED_FORMULA',
      severity: 'soft',
      message: 'User requested a formula/equation, but none was detected.',
    })
  }

  // 6. Citation integrity checks
  if (outOfRangeCitationCount > 0) {
    issues.push({
      code: 'INVALID_CITATION_RANGE',
      severity: 'hard',
      message: `Answer contains ${outOfRangeCitationCount} out-of-range citation(s).`,
    })
  }

  const hardIssues = issues.filter((i) => i.severity === 'hard')
  const softIssues = issues.filter((i) => i.severity === 'soft')
  const valid = hardIssues.length === 0

  // Build concise, targeted retry feedback for the bounded corrective retry
  const feedbackLines: string[] = []
  const codes = new Set(issues.map((i) => i.code))
  if (
    codes.has('WRONG_LANGUAGE_DEVANAGARI_IN_ENGLISH') ||
    codes.has('WRONG_LANGUAGE_HINGLISH_IN_ENGLISH')
  ) {
    feedbackLines.push('Write strictly in clear, natural English ONLY. Do NOT use any Hindi or Hinglish words or Devanagari script.')
  }
  if (codes.has('WRONG_LANGUAGE_MISSING_DEVANAGARI')) {
    feedbackLines.push('Write the entire explanation in natural Hindi using Devanagari script (देवनागरी लिपि). Keep only code, formulas, URLs, and citations in English.')
  }
  if (
    codes.has('WRONG_LANGUAGE_DEVANAGARI_IN_HINGLISH') ||
    codes.has('WRONG_LANGUAGE_PURE_ENGLISH_IN_HINGLISH')
  ) {
    feedbackLines.push('Write in natural conversational Roman Hinglish using ONLY the English/Latin alphabet (no Devanagari script, and do not switch to pure English).')
  }
  if (
    codes.has('REPETITION_CLAUSE_LOOP') ||
    codes.has('REPETITION_SENTENCE_DUPLICATE') ||
    codes.has('REPETITION_PARAGRAPH_DUPLICATE')
  ) {
    feedbackLines.push('Do NOT repeat any sentence, clause, or fact. State each point once clearly and concisely.')
  }
  if (
    codes.has('INCOMPLETE_TRUNCATED_BY_LENGTH') ||
    codes.has('INCOMPLETE_UNCLOSED_CODE_FENCE') ||
    codes.has('INCOMPLETE_DANGLING_ENDING') ||
    codes.has('INCOMPLETE_DANGLING_HEADING') ||
    codes.has('INCOMPLETE_TABLE')
  ) {
    feedbackLines.push('Keep your answer shorter and finish every sentence, section, table, and code block cleanly.')
  }
  if (codes.has('MISSING_REQUESTED_CODE')) {
    feedbackLines.push('Include a complete, working fenced code block (```lang ... ```).')
  }
  if (codes.has('MISSING_REQUESTED_TABLE')) {
    feedbackLines.push('Present the comparison as a valid Markdown table with header, separator row (| --- | --- |), and data rows.')
  }
  if (codes.has('MISSING_REQUESTED_FORMULA')) {
    feedbackLines.push('Explicitly include the key formula or equation.')
  }
  if (codes.has('INVALID_CITATION_RANGE')) {
    feedbackLines.push(`Only cite source numbers between [1] and [${input.sourceCount}].`)
  }

  return {
    valid,
    hardIssues,
    softIssues,
    issues,
    metrics: {
      devanagariCharCount,
      latinWordCount,
      devanagariRatio,
      hinglishMarkerCount,
      duplicateSentenceRatio,
      hasClauseLoop,
      citationCount,
      outOfRangeCitationCount,
      hasCodeBlock,
      hasTable,
    },
    retryFeedback: feedbackLines.join(' '),
  }
}
