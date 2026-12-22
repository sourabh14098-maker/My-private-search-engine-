import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  AIAnswerService,
  detectQueryLanguageStyle,
  isEvidenceRelevant,
  cleanTrailingContent,
} from '../src/services/ai.service.js'
import {
  parseQueryDirectives,
  isTranslationOrDictionarySite,
} from '../src/services/queryDirective.js'
import { validateAnswerOutput } from '../src/services/answerValidator.js'
import {
  isValidSearchResultUrl,
  normalizeSearxngWebResults,
  calculateResultRelevance,
} from '../src/services/providers/searxng.provider.js'
import type { WebSearchResult, AnswerSource } from '../src/types/api.js'

function mockOllamaResponse(content: string, doneReason = 'stop', status = 200): Response {
  return new Response(
    JSON.stringify({
      message: { role: 'assistant', content },
      done_reason: doneReason,
    }),
    {
      status,
      headers: { 'Content-Type': 'application/json' },
    }
  )
}

describe('DitchX Pipeline Quality — Directives, Source Ranking, Validation & Bounded Retry (Mocked Unit Tests)', () => {
  describe('Query Directive Parsing & Explicit Language Overrides', () => {
    it('should prioritize explicit language overrides over automatic script detection', () => {
      // English query -> explicit Hindi
      const d1 = parseQueryDirectives('Explain photosynthesis in Hindi')
      assert.equal(d1.languageStyle, 'hindi')
      assert.equal(d1.explicitLanguageOverride, true)
      assert.equal(detectQueryLanguageStyle('Explain photosynthesis in Hindi'), 'hindi')

      // English query -> explicit Roman Hinglish
      const d2 = parseQueryDirectives('What is DNS? Answer in Hinglish')
      assert.equal(d2.languageStyle, 'hinglish')
      assert.equal(d2.explicitLanguageOverride, true)

      const d3 = parseQueryDirectives('Explain gravity in Roman Hindi')
      assert.equal(d3.languageStyle, 'hinglish')
      assert.equal(d3.explicitLanguageOverride, true)

      // Devanagari Hindi query -> explicit English
      const d4 = parseQueryDirectives('प्रकाश संश्लेषण क्या है? Answer in English')
      assert.equal(d4.languageStyle, 'english')
      assert.equal(d4.explicitLanguageOverride, true)

      // Devanagari Hindi query -> explicit Hinglish
      const d5 = parseQueryDirectives('ब्लैक होल क्या होता है? हिंग्लिश में बताओ')
      assert.equal(d5.languageStyle, 'hinglish')
      assert.equal(d5.explicitLanguageOverride, true)

      // Roman Hinglish query -> explicit English
      const d6 = parseQueryDirectives('Gravity kaise kaam karti hai? reply in plain english')
      assert.equal(d6.languageStyle, 'english')
      assert.equal(d6.explicitLanguageOverride, true)

      // Roman Hinglish query -> explicit Devanagari Hindi
      const d7 = parseQueryDirectives('Ozon layer kya hai? Hindi mein samjhao')
      assert.equal(d7.languageStyle, 'hindi')
      assert.equal(d7.explicitLanguageOverride, true)
    })

    it('should detect English, Devanagari Hindi, and Roman Hinglish accurately without false collisions', () => {
      // English queries containing words that collide with Hinglish particles (do, me, par, mat, in)
      assert.equal(detectQueryLanguageStyle('How do vaccines train the immune system?'), 'english')
      assert.equal(detectQueryLanguageStyle('Show me the average par value of a bond'), 'english')
      assert.equal(detectQueryLanguageStyle('Why do yoga mat materials grip better?'), 'english')
      assert.equal(detectQueryLanguageStyle('Difference between mitosis and meiosis'), 'english')

      // Devanagari Hindi queries
      assert.equal(detectQueryLanguageStyle('प्रकाश का अपवर्तन क्या है?'), 'hindi')
      assert.equal(detectQueryLanguageStyle('पायथन में डिक्शनरी का उपयोग कैसे करें?'), 'hindi')

      // Unseen Roman Hinglish queries
      assert.equal(detectQueryLanguageStyle('Newton ke teeno niyam kya hain?'), 'hinglish')
      assert.equal(detectQueryLanguageStyle('TCP aur UDP me kya fark hota hai?'), 'hinglish')
      assert.equal(detectQueryLanguageStyle('Suraj se dharti tak roshni kitne samay mein pahunchti hai?'), 'hinglish')
    })

    it('should separate search intent from language and formatting directives without losing core topic', () => {
      const d1 = parseQueryDirectives('Explain photosynthesis in Hindi')
      assert.ok(!/in\s+hindi/i.test(d1.searchQuery), `searchQuery should strip language override: "${d1.searchQuery}"`)
      assert.ok(/photosynthesis/i.test(d1.searchQuery))

      const d2 = parseQueryDirectives('Compare TCP and UDP in a table')
      assert.equal(d2.requestedFormats.table, true)
      assert.ok(!/in\s+a\s+table/i.test(d2.searchQuery))
      assert.ok(/tcp/i.test(d2.searchQuery) && /udp/i.test(d2.searchQuery))

      const d3 = parseQueryDirectives('What is recursion? Give an example in Python')
      assert.equal(d3.requestedFormats.example, true)
      assert.equal(d3.requestedFormats.code, true)
      assert.equal(d3.preferredCodeLanguage, 'python')
      assert.ok(/recursion/i.test(d3.searchQuery))

      const d4 = parseQueryDirectives('Explain Docker containers in short')
      assert.equal(d4.requestedDepth, 'concise')
      assert.ok(!/in\s+short/i.test(d4.searchQuery))

      const d5 = parseQueryDirectives('Explain thermodynamics in detail with formula')
      assert.equal(d5.requestedDepth, 'detailed')
      assert.equal(d5.requestedFormats.formula, true)
    })

    it('should preserve translation queries so dictionary/translation sources remain eligible', () => {
      const d1 = parseQueryDirectives('Translate good morning to Hindi')
      assert.equal(d1.isTranslationQuery, true)
      assert.equal(d1.explicitLanguageOverride, false)
      assert.equal(d1.searchQuery, 'Translate good morning to Hindi')

      const d2 = parseQueryDirectives('Meaning of ephemeral in Hindi')
      assert.equal(d2.isTranslationQuery, true)
    })
  })

  describe('Source Filtering, URL Integrity & Ranking', () => {
    it('should reject malformed empty-host redirect URLs like http:///go/v1/...', () => {
      assert.equal(isValidSearchResultUrl('http:///go/v1/AUOAo5xmwePvayim'), false)
      assert.equal(isValidSearchResultUrl('https:///redirect?u=foo'), false)
      assert.equal(isValidSearchResultUrl('javascript:alert(1)'), false)
      assert.equal(isValidSearchResultUrl('https://www.britannica.com/science/photosynthesis'), true)
      assert.equal(isValidSearchResultUrl('http://localhost:8080/search'), true)

      const normalized = normalizeSearxngWebResults(
        [
          {
            title: 'Broken redirect result',
            url: 'http:///go/v1/opaque-token',
            content: 'Should be dropped because hostname is empty.',
            score: 10,
          },
          {
            title: 'Photosynthesis - Britannica',
            url: 'https://www.britannica.com/science/photosynthesis',
            content: 'Plants convert light energy into chemical energy using chlorophyll.',
            score: 1.0,
          },
        ],
        'Explain photosynthesis in Hindi'
      )

      assert.equal(normalized.length, 1)
      assert.equal(normalized[0].domain, 'britannica.com')
    })

    it('should demote translation/dictionary websites for non-translation queries and preserve them for translation queries', () => {
      assert.equal(isTranslationOrDictionarySite('https://www.shabdkosh.com/dictionary/english-hindi/energy'), true)
      assert.equal(isTranslationOrDictionarySite('https://dict.hinkhoj.com/photosynthesis-meaning'), true)
      assert.equal(isTranslationOrDictionarySite('https://dictionary.cambridge.org/dictionary/english/gravity'), true)
      assert.equal(isTranslationOrDictionarySite('https://translate.google.com/?sl=en&tl=hi'), true)
      assert.equal(isTranslationOrDictionarySite('https://www.britannica.com/science/photosynthesis'), false)
      assert.equal(isTranslationOrDictionarySite('https://developer.mozilla.org/en-US/docs/Web/HTTP'), false)

      const transItem = {
        title: 'Photosynthesis meaning in Hindi - HinKhoj',
        url: 'https://dict.hinkhoj.com/photosynthesis-meaning-in-hindi',
        content: 'Photosynthesis ka hindi matlab prakash sanshleshan hota hai.',
        score: 2.0,
      }
      const sciItem = {
        title: 'Photosynthesis - Khan Academy',
        url: 'https://www.khanacademy.org/science/biology/photosynthesis',
        content: 'Photosynthesis converts light energy, water, and carbon dioxide into glucose and oxygen.',
        score: 1.0,
      }

      const nonTransScoreTrans = calculateResultRelevance(transItem, ['photosynthesis'], 'photosynthesis', false, true, false)
      const nonTransScoreSci = calculateResultRelevance(sciItem, ['photosynthesis'], 'photosynthesis', false, true, false)
      assert.ok(nonTransScoreSci > nonTransScoreTrans, 'Science authority must outrank dictionary site on non-translation query')

      const ranked = normalizeSearxngWebResults([transItem, sciItem], 'Explain photosynthesis in Hindi')
      assert.equal(ranked[0].domain, 'khanacademy.org')
    })

    it('should preserve cross-script relevance when Devanagari query matches English authoritative sources', () => {
      const englishNasaSources: AnswerSource[] = [
        {
          title: 'What Is a Black Hole? - NASA',
          url: 'https://science.nasa.gov/universe/black-holes/',
          domain: 'science.nasa.gov',
          snippet: 'A black hole is a region of spacetime where gravity is so strong that nothing, not even light, can escape.',
        },
      ]
      assert.equal(isEvidenceRelevant('ब्लैक होल क्या होता है?', englishNasaSources), true)
    })

    it('should deduplicate sources BEFORE sending them to Ollama so prompt citation numbers are unique', async () => {
      let capturedPrompt = ''
      const fakeFetch: typeof fetch = async (_url, init) => {
        const body = JSON.parse(String(init?.body || '{}'))
        capturedPrompt = body.messages?.[1]?.content || ''
        return mockOllamaResponse('HTTP is a stateless request-response protocol used on the web [1].')
      }

      const service = new AIAnswerService('ollama', {
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2:1b',
        fetchFn: fakeFetch,
      })

      const results: WebSearchResult[] = [
        {
          id: '1',
          title: 'HTTP Overview',
          url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP?utm_source=search',
          destinationUrl: 'https://developer.mozilla.org/en-US/docs/Web/HTTP?utm_source=search',
          domain: 'developer.mozilla.org',
          description: 'HTTP is an application-layer protocol for transmitting hypermedia documents.',
        },
        {
          id: '2',
          title: 'HTTP Overview Duplicate',
          url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP?fbclid=xyz',
          destinationUrl: 'https://developer.mozilla.org/en-US/docs/Web/HTTP?fbclid=xyz',
          domain: 'developer.mozilla.org',
          description: 'HTTP is an application-layer protocol.',
        },
        {
          id: '3',
          title: 'HTTP RFC',
          url: 'https://www.ietf.org/rfc/rfc9110.txt',
          destinationUrl: 'https://www.ietf.org/rfc/rfc9110.txt',
          domain: 'ietf.org',
          description: 'RFC 9110 defines HTTP semantics as a stateless protocol.',
        },
      ]

      const res = await service.generateAnswer('What is HTTP?', results)
      assert.equal(res.status, 'ready')
      assert.equal(res.sources?.length, 2, 'Duplicate canonical URLs must be merged before synthesis')
      assert.ok(capturedPrompt.includes('[1]'), 'Prompt should contain [1]')
      assert.ok(capturedPrompt.includes('[2]'), 'Prompt should contain [2]')
      assert.ok(!capturedPrompt.includes('[3]'), 'Duplicate source must not produce [3] in prompt')
    })
  })

  describe('Output Validation Layer (Language, Repetition, Completeness, Citations, Format)', () => {
    it('should detect wrong script/language while preserving code, URLs, technical terms, and citations', () => {
      // English answer containing Hindi Devanagari
      const engWithDev = validateAnswerOutput({
        answer: 'Photosynthesis वह प्रक्रिया है जिससे पौधे अपना भोजन बनाते हैं [1].',
        languageStyle: 'english',
        sourceCount: 1,
      })
      assert.equal(engWithDev.valid, false)
      assert.ok(engWithDev.hardIssues.some((i) => i.code === 'WRONG_LANGUAGE_DEVANAGARI_IN_ENGLISH'))

      // English answer drifting into Roman Hinglish
      const engWithHinglish = validateAnswerOutput({
        answer: 'When metal is heated, iske atoms tez vibrate karte hain aur expand hota hai iskee karan gap chahiye [1].',
        languageStyle: 'english',
        sourceCount: 1,
      })
      assert.equal(engWithHinglish.valid, false)
      assert.ok(engWithHinglish.hardIssues.some((i) => i.code === 'WRONG_LANGUAGE_HINGLISH_IN_ENGLISH'))

      // Hindi answer mistakenly written in English
      const hindiInEnglish = validateAnswerOutput({
        answer: 'Photosynthesis is the process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen [1].',
        languageStyle: 'hindi',
        sourceCount: 1,
      })
      assert.equal(hindiInEnglish.valid, false)
      assert.ok(hindiInEnglish.hardIssues.some((i) => i.code === 'WRONG_LANGUAGE_MISSING_DEVANAGARI'))

      // Valid Hindi answer WITH English code block and technical terms must PASS
      const validHindiWithCode = validateAnswerOutput({
        answer: [
          'रिकर्शन एक प्रोग्रामिंग तकनीक है जिसमें कोई फ़ंक्शन स्वयं को कॉल करता है [1]।',
          '',
          '```python',
          'def factorial(n):',
          '    if n <= 1:',
          '        return 1',
          '    return n * factorial(n - 1)',
          '```',
          '',
          'यहाँ `factorial` फ़ंक्शन बेस केस मिलने तक स्वयं को कॉल करता है।',
        ].join('\n'),
        languageStyle: 'hindi',
        sourceCount: 1,
        requestedFormats: { code: true, table: false, example: true, formula: false, steps: false, bulletList: false },
      })
      assert.equal(validHindiWithCode.valid, true, `Expected valid Hindi+code, got: ${JSON.stringify(validHindiWithCode.issues)}`)

      // Hinglish answer containing Devanagari script must FAIL
      const hinglishWithDev = validateAnswerOutput({
        answer: 'DNS एक सिस्टम है जो domain names ko IP addresses mein badalta hai [1].',
        languageStyle: 'hinglish',
        sourceCount: 1,
      })
      assert.equal(hinglishWithDev.valid, false)
      assert.ok(hinglishWithDev.hardIssues.some((i) => i.code === 'WRONG_LANGUAGE_DEVANAGARI_IN_HINGLISH'))

      // Hinglish answer that fell back to pure English must FAIL
      const hinglishPureEnglish = validateAnswerOutput({
        answer: 'The Domain Name System translates human-readable domain names into numerical internet protocol addresses so web browsers can retrieve server resources reliably [1].',
        languageStyle: 'hinglish',
        sourceCount: 1,
      })
      assert.equal(hinglishPureEnglish.valid, false)
      assert.ok(hinglishPureEnglish.hardIssues.some((i) => i.code === 'WRONG_LANGUAGE_PURE_ENGLISH_IN_HINGLISH'))
    })

    it('should detect repetitive clause loops and duplicate paragraphs', () => {
      const looping = validateAnswerOutput({
        answer: 'Iska matlab hai ki ek force ek mass ke saath ek relation mein hai aur iska matlab hai ki ek force ek mass ke saath ek relation mein hai.',
        languageStyle: 'hinglish',
        sourceCount: 1,
      })
      assert.equal(looping.valid, false)
      assert.ok(looping.hardIssues.some((i) => i.code === 'REPETITION_CLAUSE_LOOP'))

      const dupParagraph = validateAnswerOutput({
        answer: [
          'Sound waves travel faster in solids because particles are packed tightly together and transfer vibrations quickly [1].',
          '',
          'Sound waves travel faster in solids because particles are tightly packed together and transfer vibrations quickly [1].',
        ].join('\n'),
        languageStyle: 'english',
        sourceCount: 1,
      })
      assert.equal(dupParagraph.valid, false)
      assert.ok(dupParagraph.hardIssues.some((i) => i.code === 'REPETITION_PARAGRAPH_DUPLICATE'))
    })

    it('should detect incomplete outputs, unclosed code fences, truncated tables, and out-of-range citations', () => {
      assert.equal(
        validateAnswerOutput({
          answer: 'Gravity is the force of attraction between masses.',
          languageStyle: 'english',
          sourceCount: 1,
          doneReason: 'length',
        }).hardIssues.some((i) => i.code === 'INCOMPLETE_TRUNCATED_BY_LENGTH'),
        true
      )

      assert.equal(
        validateAnswerOutput({
          answer: 'Here is the code:\n```python\ndef add(a, b):\n    return a + b',
          languageStyle: 'english',
          sourceCount: 1,
        }).hardIssues.some((i) => i.code === 'INCOMPLETE_UNCLOSED_CODE_FENCE'),
        true
      )

      assert.equal(
        validateAnswerOutput({
          answer: '| Protocol | Reliable |\n| --- | --- |',
          languageStyle: 'english',
          sourceCount: 1,
        }).hardIssues.some((i) => i.code === 'INCOMPLETE_TABLE'),
        true
      )

      assert.equal(
        validateAnswerOutput({
          answer: 'Earth orbits the Sun every 365.25 days because',
          languageStyle: 'english',
          sourceCount: 1,
        }).hardIssues.some((i) => i.code === 'INCOMPLETE_DANGLING_ENDING'),
        true
      )

      assert.equal(
        validateAnswerOutput({
          answer: 'Mars has two small moons named Phobos and Deimos [9].',
          languageStyle: 'english',
          sourceCount: 2,
        }).hardIssues.some((i) => i.code === 'INVALID_CITATION_RANGE'),
        true
      )
    })

    it('should preserve Devanagari danda (।) without appending a spurious period', () => {
      const cleaned = cleanTrailingContent('पृथ्वी सूर्य के चारों ओर चक्कर लगाती है [1]।')
      assert.equal(cleaned, 'पृथ्वी सूर्य के चारों ओर चक्कर लगाती है [1]।')
    })
  })

  describe('Bounded Corrective Retry & Honest Fallback (Mocked Ollama)', () => {
    const sampleResults: WebSearchResult[] = [
      {
        id: '1',
        title: 'Photosynthesis - Britannica',
        url: 'https://www.britannica.com/science/photosynthesis',
        destinationUrl: 'https://www.britannica.com/science/photosynthesis',
        domain: 'britannica.com',
        description: 'Photosynthesis is the process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen using chlorophyll.',
      },
    ]

    it('should retry once with corrective feedback when the first attempt violates requested language', async () => {
      let calls = 0
      const capturedPrompts: string[] = []
      const fakeFetch: typeof fetch = async (_url, init) => {
        calls++
        const body = JSON.parse(String(init?.body || '{}'))
        capturedPrompts.push(body.messages?.[1]?.content || '')
        if (calls === 1) {
          // Wrong language: English despite explicit Hindi override
          return mockOllamaResponse('Photosynthesis is the process by which plants convert light energy into glucose and oxygen [1].')
        }
        return mockOllamaResponse('प्रकाश संश्लेषण वह प्रक्रिया है जिसमें हरे पौधे सूर्य के प्रकाश, पानी और कार्बन डाइऑक्साइड की मदद से ग्लूकोज और ऑक्सीजन बनाते हैं [1]।')
      }

      const service = new AIAnswerService('ollama', {
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2:1b',
        fetchFn: fakeFetch,
      })

      const res = await service.generateAnswer('Explain photosynthesis in Hindi', sampleResults)
      assert.equal(calls, 2, 'Should perform exactly 1 corrective retry')
      assert.ok(capturedPrompts[1].includes('CORRECTION REQUIRED'), 'Retry prompt must carry targeted corrective feedback')
      assert.equal(res.status, 'ready')
      assert.equal(res.languageStyle, 'hindi')
      assert.ok(/[\u0900-\u097F]/.test(res.answer || ''), 'Final answer must be in Devanagari Hindi')
    })

    it('should return honest error status (never ready) when bounded retry continues to fail validation', async () => {
      let calls = 0
      const fakeFetch: typeof fetch = async () => {
        calls++
        // Both attempts ignore the explicit Hindi override and answer in English
        return mockOllamaResponse('Photosynthesis is the process by which green plants make their own food using sunlight and water [1].')
      }

      const service = new AIAnswerService('ollama', {
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2:1b',
        fetchFn: fakeFetch,
      })

      const res = await service.generateAnswer('Explain photosynthesis in Hindi', sampleResults)
      assert.equal(calls, 2, 'Must stop after bounded retry (max 2 calls)')
      assert.equal(res.status, 'error', 'Failed synthesis must never be displayed as a verified ready answer')
      assert.equal(res.answer, undefined)
      assert.ok(res.notice?.includes('quality checks'), 'Should give honest validation fallback notice')
      assert.equal(res.sources?.length, 1, 'Search sources must remain available on synthesis failure')
    })

    it('should retry once with higher repeat_penalty when output contains a repetition loop', async () => {
      const penalties: number[] = []
      let calls = 0
      const fakeFetch: typeof fetch = async (_url, init) => {
        calls++
        const body = JSON.parse(String(init?.body || '{}'))
        penalties.push(body.options?.repeat_penalty)
        if (calls === 1) {
          return mockOllamaResponse(
            'Light energy converts carbon dioxide and water into glucose inside green leaves while light energy converts carbon dioxide and water into oxygen and sugar [1].'
          )
        }
        return mockOllamaResponse('Plants use chlorophyll to convert sunlight, water, and carbon dioxide into glucose and oxygen [1].')
      }

      const service = new AIAnswerService('ollama', {
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2:1b',
        fetchFn: fakeFetch,
      })

      const res = await service.generateAnswer('How does photosynthesis work?', sampleResults)
      assert.equal(calls, 2)
      assert.ok(penalties[1] > penalties[0], 'Retry should increase repeat_penalty to break loops')
      assert.equal(res.status, 'ready')
    })

    it('should retry once when user requested a table and first attempt omitted it', async () => {
      let calls = 0
      const tcpResults: WebSearchResult[] = [
        {
          id: '1',
          title: 'TCP vs UDP - MDN',
          url: 'https://developer.mozilla.org/en-US/docs/Glossary/TCP',
          destinationUrl: 'https://developer.mozilla.org/en-US/docs/Glossary/TCP',
          domain: 'developer.mozilla.org',
          description: 'TCP is connection-oriented and reliable; UDP is connectionless and lower latency.',
        },
      ]

      const fakeFetch: typeof fetch = async () => {
        calls++
        if (calls === 1) {
          return mockOllamaResponse('TCP is connection-oriented and reliable, while UDP is connectionless and faster [1].')
        }
        return mockOllamaResponse([
          '| Feature | TCP | UDP |',
          '| --- | --- | --- |',
          '| Connection | Connection-oriented [1] | Connectionless [1] |',
          '| Reliability | Reliable [1] | Unreliable [1] |',
        ].join('\n'))
      }

      const service = new AIAnswerService('ollama', {
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2:1b',
        fetchFn: fakeFetch,
      })

      const res = await service.generateAnswer('Compare TCP and UDP in a table', tcpResults)
      assert.equal(calls, 2)
      assert.equal(res.status, 'ready')
      assert.ok(res.answer?.includes('| Feature | TCP | UDP |'))
    })

    it('should not retry when the first attempt is already valid', async () => {
      let calls = 0
      const fakeFetch: typeof fetch = async () => {
        calls++
        return mockOllamaResponse('Green plants convert light energy, water, and carbon dioxide into glucose and oxygen using chlorophyll [1].')
      }

      const service = new AIAnswerService('ollama', {
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2:1b',
        fetchFn: fakeFetch,
      })

      const res = await service.generateAnswer('What is photosynthesis?', sampleResults)
      assert.equal(calls, 1)
      assert.equal(res.status, 'ready')
    })

    it('should resolve pure math expressions directly without calling Ollama or attaching unrelated sources', async () => {
      let calls = 0
      const fakeFetch: typeof fetch = async () => {
        calls++
        return mockOllamaResponse('Unused')
      }

      const service = new AIAnswerService('ollama', {
        baseUrl: 'http://127.0.0.1:11434',
        model: 'llama3.2:1b',
        fetchFn: fakeFetch,
      })

      const res = await service.generateAnswer('What is 144 / 12?', sampleResults)
      assert.equal(calls, 0, 'Pure arithmetic should resolve deterministically without wasting an LLM call')
      assert.equal(res.status, 'ready')
      assert.equal(res.answer, '144 / 12 = 12.')
      assert.equal(res.sources?.length, 0)
    })

    it('should remove semantically duplicate Devanagari sentences during deduplication', () => {
      const service = new AIAnswerService('ollama', { model: 'llama3.2:1b' })
      const text = [
        'प्रकाश संश्लेषण में पौधे सूर्य के प्रकाश और पानी से भोजन बनाते हैं [1]।',
        'प्रकाश संश्लेषण में पौधे सूर्य के प्रकाश और पानी से भोजन बनाते हैं [1]।',
        'इस प्रक्रिया में ऑक्सीजन गैस बाहर निकलती है [1]।',
      ].join(' ')

      const deduped = service.deduplicateContent(text)
      const matches = deduped.match(/प्रकाश संश्लेषण में पौधे/g) || []
      assert.equal(matches.length, 1, 'Duplicate Devanagari sentence must be removed')
      assert.ok(deduped.includes('ऑक्सीजन गैस'))
    })
  })
})
