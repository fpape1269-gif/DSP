export type LocalQuizMode = 'mcq' | 'open' | 'mixed';
export type LocalQuizDifficulty = 'facile' | 'moyen' | 'difficile';

export interface LocalQuizQuestion {
  id: string;
  type: 'mcq' | 'open';
  question: string;
  options: string[];
  correctIndex: number;
  expectedAnswer: string;
  hint: string;
  explanation: string;
  sourceExcerpt: string;
}

export interface LocalEvaluationResult {
  isCorrect: boolean;
  status: 'correct' | 'partial' | 'incorrect';
  score: number;
  feedback: string;
  correction: string;
  strengths: string[];
  missingPoints: string[];
}

interface DefinitionFact {
  term: string;
  definition: string;
  sentence: string;
  kind: 'definition';
}

interface ClozeFact {
  term: string;
  maskedSentence: string;
  sentence: string;
  isNumber: boolean;
  kind: 'cloze';
}

type Fact = DefinitionFact | ClozeFact;

const FRENCH_STOPWORDS = new Set([
  'les', 'des', 'une', 'est', 'sont', 'dans', 'pour', 'par', 'plus', 'pas', 'sur',
  'avec', 'sans', 'sous', 'entre', 'chez', 'vers', 'aux', 'qui', 'que', 'quoi',
  'dont', 'tout', 'tous', 'toute', 'toutes', 'cette', 'cet', 'ces', 'son', 'ses',
  'leur', 'leurs', 'nos', 'vos', 'notre', 'votre', 'mais', 'donc', 'car', 'ni',
  'comme', 'quand', 'alors', 'ainsi', 'aussi', 'très', 'tres', 'bien',
  'être', 'etre', 'avoir', 'fait', 'faire', 'peut', 'peuvent', 'doit', 'doivent',
  'elle', 'elles', 'ils', 'lui', 'nous', 'vous', 'eux', 'celui', 'celle', 'ceux',
  'celles', 'meme', 'même', 'encore', 'toujours', 'jamais', 'deja', 'déjà', 'moins',
  'autres', 'autre', 'seul', 'seule', 'seulement', 'puis', 'depuis', 'pendant',
  'apres', 'après', 'avant', 'contre', 'selon', 'soit', 'sera', 'seront', 'etait',
  'était', 'etaient', 'étaient', 'ont', 'été', 'ete', 'parce', 'lors', 'lorsque',
  'cela', 'ceci', 'afin', 'grace', 'grâce', 'partir', 'notamment',
]);

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractKeywords(text: string): string[] {
  const words = normalizeText(text).split(' ');
  const seen = new Set<string>();
  const result: string[] = [];
  for (const w of words) {
    if (w.length < 3 || FRENCH_STOPWORDS.has(w)) continue;
    if (!seen.has(w)) {
      seen.add(w);
      result.push(w);
    }
  }
  return result;
}

function extractDisplayTokens(sentence: string): { raw: string; norm: string; isNumber: boolean }[] {
  const matches = sentence.match(/\b\d+(?:[.,/]\d+)?\b|\b[A-Za-zÀ-ÖØ-öø-ÿ-]{4,}\b/g) || [];
  const results: { raw: string; norm: string; isNumber: boolean }[] = [];
  for (const raw of matches) {
    const clean = raw.replace(/^[-]+|[-]+$/g, '');
    if (!clean) continue;
    const isNumber = /^\d/.test(clean);
    const norm = normalizeText(clean);
    if (!isNumber && (norm.length < 4 || FRENCH_STOPWORDS.has(norm))) continue;
    results.push({ raw: clean, norm, isNumber });
  }
  return results;
}

function splitIntoSentences(text: string): string[] {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/[•▪◦●‣]/g, '\n')
    .replace(/\s*\n+\s*/g, '\n');

  const blocks = normalized.split('\n');
  const sentences: string[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const trimmed = block.trim().replace(/^[-*]\s+/, '').replace(/^\d+[.)]\s+/, '');
    if (!trimmed) continue;

    // Split long paragraphs into individual sentences while preserving short lines (e.g. definitions)
    const parts = trimmed.split(/(?<=[.!?])\s+/);
    for (const part of parts) {
      const s = part.replace(/\s+/g, ' ').trim();
      if (s.length < 22 || s.length > 320) continue;
      const key = normalizeText(s);
      if (key.length < 15 || seen.has(key)) continue;
      seen.add(key);
      sentences.push(s);
    }
  }

  return sentences;
}

function truncateExcerpt(text: string, maxLen = 220): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function capitalizeFirst(text: string): string {
  const t = text.trim();
  if (!t) return '';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractDefinitionFact(sentence: string): DefinitionFact | null {
  // Pattern 1: "Terme : définition"
  const colonIdx = sentence.indexOf(':');
  if (colonIdx > 1 && colonIdx <= 65) {
    const rawTerm = sentence.slice(0, colonIdx).trim();
    const rawDef = sentence.slice(colonIdx + 1).trim().replace(/\.$/, '');
    if (
      rawTerm.length >= 2 &&
      rawTerm.length <= 55 &&
      rawTerm.split(/\s+/).length <= 7 &&
      rawDef.length >= 16 &&
      rawDef.length <= 220 &&
      !/^(exemple|remarque|attention|note|chapitre|partie|section|introduction|conclusion|definition|définition)$/i.test(
        rawTerm,
      )
    ) {
      return {
        term: rawTerm,
        definition: capitalizeFirst(rawDef),
        sentence,
        kind: 'definition',
      };
    }
  }

  // Pattern 2: "X est / désigne / correspond à / représente / signifie / permet de / consiste à Y"
  const verbMatch = sentence.match(
    /^([A-Za-zÀ-ÖØ-öø-ÿ0-9'’\s-]{3,60}?)\s+(est|sont|désigne|designe|correspond à|correspond a|représente|represente|signifie|permet de|permet d'|consiste à|consiste a|se définit comme|se definit comme|se caractérise par|se caracterise par)\s+(.{16,220})$/i,
  );
  if (verbMatch) {
    const rawTerm = verbMatch[1].trim().replace(/^(le|la|les|l'|un|une|des)\s+/i, '').trim();
    const verb = verbMatch[2].trim();
    const rest = verbMatch[3].trim().replace(/\.$/, '');
    if (rawTerm.length >= 3 && rawTerm.split(/\s+/).length <= 6 && rest.length >= 16) {
      return {
        term: rawTerm,
        definition: capitalizeFirst(`${verb} ${rest}`),
        sentence,
        kind: 'definition',
      };
    }
  }

  return null;
}

function scoreClozeCandidate(
  token: { raw: string; norm: string; isNumber: boolean },
  difficulty: LocalQuizDifficulty,
  freqMap: Map<string, number>,
): number {
  let score = 0;
  if (token.isNumber) score += 6;
  if (/^[A-ZÀ-ÖØ-Þ]/.test(token.raw)) score += 3;
  const len = token.raw.length;
  if (difficulty === 'facile') {
    if (len >= 5 && len <= 12) score += 3;
  } else if (difficulty === 'difficile') {
    if (len >= 7) score += 4;
  } else if (len >= 6) {
    score += 3;
  }
  const freq = freqMap.get(token.norm) ?? 1;
  // Prefer terms that actually represent core concepts (1 to 4 mentions)
  if (freq >= 1 && freq <= 4) score += 2;
  return score;
}

function buildFactPool(
  sentences: string[],
  difficulty: LocalQuizDifficulty,
): {
  definitions: DefinitionFact[];
  clozes: ClozeFact[];
  allTerms: string[];
  allNumbers: string[];
  allDefs: string[];
} {
  const freqMap = new Map<string, number>();
  const rawTermsByNorm = new Map<string, string>();
  const numbersSet = new Set<string>();

  for (const s of sentences) {
    for (const tok of extractDisplayTokens(s)) {
      freqMap.set(tok.norm, (freqMap.get(tok.norm) ?? 0) + 1);
      if (tok.isNumber) {
        numbersSet.add(tok.raw);
      } else if (!rawTermsByNorm.has(tok.norm)) {
        rawTermsByNorm.set(tok.norm, tok.raw);
      }
    }
  }

  const definitions: DefinitionFact[] = [];
  const clozes: ClozeFact[] = [];
  const usedSentences = new Set<string>();

  for (const s of sentences) {
    const def = extractDefinitionFact(s);
    if (def) {
      definitions.push(def);
      usedSentences.add(s);
    }
  }

  for (const s of sentences) {
    // Allow cloze generation on remaining sentences (and even definition sentences if pool is small)
    if (usedSentences.has(s) && definitions.length >= 6) continue;
    const tokens = extractDisplayTokens(s);
    if (tokens.length === 0) continue;

    const ranked = [...tokens].sort(
      (a, b) => scoreClozeCandidate(b, difficulty, freqMap) - scoreClozeCandidate(a, difficulty, freqMap),
    );
    const chosen = ranked[0];
    if (!chosen) continue;

    const regex = new RegExp(`(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9])${escapeRegExp(chosen.raw)}(?![A-Za-zÀ-ÖØ-öø-ÿ0-9])`);
    if (!regex.test(s)) continue;

    const maskedSentence = s.replace(regex, '______');
    if (maskedSentence === s) continue;

    clozes.push({
      term: chosen.raw,
      maskedSentence,
      sentence: s,
      isNumber: chosen.isNumber,
      kind: 'cloze',
    });
  }

  const allTerms = Array.from(rawTermsByNorm.values());
  const allNumbers = Array.from(numbersSet);
  const allDefs = definitions.map((d) => d.definition);

  return { definitions, clozes, allTerms, allNumbers, allDefs };
}

function pickDistinctOptions(
  correct: string,
  candidates: string[],
  count = 4,
): string[] {
  const correctNorm = normalizeText(correct);
  const seen = new Set<string>([correctNorm]);
  const distractors: string[] = [];

  for (const c of shuffle(candidates)) {
    const clean = c.trim();
    if (!clean) continue;
    const norm = normalizeText(clean);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    distractors.push(clean);
    if (distractors.length >= count - 1) break;
  }

  return shuffle([correct, ...distractors]);
}

function generateFallbackNumbers(target: string): string[] {
  const parsed = Number(target.replace(',', '.'));
  if (!Number.isFinite(parsed)) return [];
  const deltas = [-2, -1, 1, 2, 5, 10];
  const isInt = Number.isInteger(parsed);
  return deltas
    .map((d) => {
      const val = parsed + d;
      if (val < 0) return '';
      return isInt ? String(Math.round(val)) : val.toFixed(1).replace('.', ',');
    })
    .filter(Boolean);
}

function buildHintForTerm(term: string, isNumber: boolean): string {
  const clean = term.trim();
  if (isNumber) {
    return `Il s’agit d’une valeur numérique (${clean.length} caractère${clean.length > 1 ? 's' : ''}) mentionnée dans la leçon.`;
  }
  if (clean.length <= 3) {
    return `Pensez à un terme court présent dans le paragraphe clé de la leçon.`;
  }
  return `Le terme recherché commence par « ${clean.charAt(0).toUpperCase()}… » et compte ${clean.length} caractères.`;
}

export function generateLocalQuiz(params: {
  lessonTitle: string;
  subjectName: string;
  lessonContent: string;
  mode: LocalQuizMode;
  count: number;
  difficulty: LocalQuizDifficulty;
  excludeQuestions?: string[];
}): LocalQuizQuestion[] {
  const { lessonTitle, lessonContent, mode, difficulty, excludeQuestions = [] } = params;
  const targetCount = Math.min(10, Math.max(3, Math.round(params.count)));

  const sentences = splitIntoSentences(lessonContent);
  if (sentences.length === 0) {
    return [];
  }

  const { definitions, clozes, allTerms, allNumbers, allDefs } = buildFactPool(
    sentences,
    difficulty,
  );

  // Combine definitions and clozes, shuffling within each group for variety
  const shuffledDefs = shuffle(definitions);
  const shuffledClozes = shuffle(clozes);

  const orderedFacts: Fact[] = [];
  const maxLen = Math.max(shuffledDefs.length, shuffledClozes.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (i < shuffledDefs.length) orderedFacts.push(shuffledDefs[i]);
    if (i < shuffledClozes.length) orderedFacts.push(shuffledClozes[i]);
  }

  const excludedNorm = excludeQuestions.map((q) => normalizeText(q)).filter(Boolean);
  const deprioritize = (fact: Fact): number => {
    const factKey = fact.kind === 'definition' ? normalizeText(fact.term) : normalizeText(fact.maskedSentence.slice(0, 40));
    if (!factKey) return 0;
    return excludedNorm.some((eq) => eq.includes(factKey)) ? 1 : 0;
  };
  orderedFacts.sort((a, b) => deprioritize(a) - deprioritize(b));

  if (orderedFacts.length === 0) {
    // Minimal fallback using sentences directly as open review prompts
    return sentences.slice(0, targetCount).map((s, idx) => ({
      id: `local_q${idx + 1}`,
      type: 'open',
      question: `D’après la leçon « ${lessonTitle} », résumez l’idée principale de ce passage.`,
      options: [],
      correctIndex: -1,
      expectedAnswer: s,
      hint: 'Repérez le mot principal au début de la phrase et expliquez ce qu’il fait ou signifie.',
      explanation: 'Relisez ce passage clé pour retenir les notions essentielles.',
      sourceExcerpt: truncateExcerpt(s),
    }));
  }

  const selectedFacts = orderedFacts.slice(0, targetCount);
  const questions: LocalQuizQuestion[] = [];
  const batchSuffix = Date.now().toString(36).slice(-4);

  selectedFacts.forEach((fact, idx) => {
    const id = `local_${batchSuffix}_q${idx + 1}`;
    const wantOpen =
      mode === 'open' || (mode === 'mixed' && idx % 2 === 1);

    if (fact.kind === 'definition') {
      if (wantOpen) {
        const keywords = extractKeywords(fact.definition).slice(0, 2);
        questions.push({
          id,
          type: 'open',
          question: `D’après la leçon, que désigne ou explique « ${fact.term} » ?`,
          options: [],
          correctIndex: -1,
          expectedAnswer: fact.definition,
          hint:
            keywords.length > 0
              ? `Pensez aux notions liées à « ${keywords[0]} » dans la leçon.`
              : 'Reliez ce terme à son rôle ou à sa définition dans le cours.',
          explanation: `Dans le cours, « ${fact.term} » se comprend directement à partir de l’extrait ci-dessous.`,
          sourceExcerpt: truncateExcerpt(fact.sentence),
        });
        return;
      }

      // Alternate between forward definition MCQ and reverse term MCQ when pool allows
      const askTerm = idx % 2 === 1 && definitions.length >= 4;
      if (askTerm) {
        const termCandidates = definitions.map((d) => d.term).concat(allTerms);
        const options = pickDistinctOptions(fact.term, termCandidates, 4);
        if (options.length >= 3) {
          questions.push({
            id,
            type: 'mcq',
            question: `Dans la leçon, quel terme correspond à : « ${truncateExcerpt(fact.definition, 150)} » ?`,
            options,
            correctIndex: options.indexOf(fact.term),
            expectedAnswer: fact.term,
            hint: buildHintForTerm(fact.term, false),
            explanation: `Cet énoncé définit « ${fact.term} » dans la leçon.`,
            sourceExcerpt: truncateExcerpt(fact.sentence),
          });
          return;
        }
      }

      const defCandidates = allDefs.length >= 4 ? allDefs : sentences.filter((s) => s !== fact.sentence);
      const options = pickDistinctOptions(fact.definition, defCandidates, 4);
      if (options.length >= 3) {
        const firstWord = extractKeywords(fact.definition)[0];
        questions.push({
          id,
          type: 'mcq',
          question: `Selon la leçon, que signifie ou indique « ${fact.term} » ?`,
          options,
          correctIndex: options.indexOf(fact.definition),
          expectedAnswer: fact.definition,
          hint: firstWord
            ? `Cherchez la proposition qui évoque l’idée de « ${firstWord} ».`
            : 'Comparez attentivement chaque proposition avec la leçon.',
          explanation: `La leçon précise exactement cette définition pour « ${fact.term} ».`,
          sourceExcerpt: truncateExcerpt(fact.sentence),
        });
        return;
      }

      questions.push({
        id,
        type: 'open',
        question: `D’après la leçon, expliquez « ${fact.term} » avec vos propres mots.`,
        options: [],
        correctIndex: -1,
        expectedAnswer: fact.definition,
        hint: 'Essayez de formuler la définition en une phrase simple et claire.',
        explanation: 'Comparez votre formulation avec l’extrait de référence.',
        sourceExcerpt: truncateExcerpt(fact.sentence),
      });
      return;
    }

    // Cloze fact
    if (wantOpen) {
      questions.push({
        id,
        type: 'open',
        question: `Complétez cet extrait de la leçon avec le mot ou la valeur exacte : « ${fact.maskedSentence} »`,
        options: [],
        correctIndex: -1,
        expectedAnswer: fact.term,
        hint: buildHintForTerm(fact.term, fact.isNumber),
        explanation: `Le terme exact attendu dans la leçon est « ${fact.term} ».`,
        sourceExcerpt: truncateExcerpt(fact.sentence),
      });
      return;
    }

    const candidates = fact.isNumber
      ? [...allNumbers, ...generateFallbackNumbers(fact.term)]
      : allTerms.filter((t) => Math.abs(t.length - fact.term.length) <= 8).concat(allTerms);

    const options = pickDistinctOptions(fact.term, candidates, 4);
    if (options.length >= 3) {
      questions.push({
        id,
        type: 'mcq',
        question: `Complétez cet extrait de la leçon : « ${fact.maskedSentence} »`,
        options,
        correctIndex: options.indexOf(fact.term),
        expectedAnswer: fact.term,
        hint: buildHintForTerm(fact.term, fact.isNumber),
        explanation: `Le mot ou la valeur exacte issue du cours est « ${fact.term} ».`,
        sourceExcerpt: truncateExcerpt(fact.sentence),
      });
      return;
    }

    questions.push({
      id,
      type: 'open',
      question: `Complétez cet extrait de la leçon : « ${fact.maskedSentence} »`,
      options: [],
      correctIndex: -1,
      expectedAnswer: fact.term,
      hint: buildHintForTerm(fact.term, fact.isNumber),
      explanation: `Le terme attendu est « ${fact.term} ».`,
      sourceExcerpt: truncateExcerpt(fact.sentence),
    });
  });

  return questions;
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      dp[j] =
        a[i - 1] === b[j - 1]
          ? prev
          : Math.min(prev, dp[j - 1], dp[j]) + 1;
      prev = temp;
    }
  }
  return dp[n];
}

function tokenMatches(userToken: string, targetToken: string): boolean {
  if (userToken === targetToken) return true;
  if (userToken.length >= 5 && targetToken.length >= 5) {
    const prefixLen = Math.min(userToken.length, targetToken.length, 6);
    if (prefixLen >= 5 && userToken.slice(0, prefixLen) === targetToken.slice(0, prefixLen)) {
      return true;
    }
    const maxEdits = targetToken.length >= 8 ? 2 : 1;
    if (levenshteinDistance(userToken, targetToken) <= maxEdits) {
      return true;
    }
  }
  return false;
}

export function evaluateLocalAnswer(params: {
  expectedAnswer: string;
  userAnswer: string;
  sourceExcerpt?: string;
}): LocalEvaluationResult {
  const expected = params.expectedAnswer.trim();
  const userText = params.userAnswer.trim();

  const expectedNorm = normalizeText(expected);
  const userNorm = normalizeText(userText);

  if (!userNorm) {
    return {
      isCorrect: false,
      status: 'incorrect',
      score: 0,
      feedback: 'Veuillez saisir une réponse avant de valider.',
      correction: expected,
      strengths: [],
      missingPoints: [],
    };
  }

  // Direct match or very short expected term (e.g. a single word or number)
  if (userNorm === expectedNorm || (expectedNorm.length >= 3 && userNorm.includes(expectedNorm))) {
    return {
      isCorrect: true,
      status: 'correct',
      score: 100,
      feedback: 'Excellent ! Votre réponse correspond exactement à la leçon.',
      correction: expected,
      strengths: ['Réponse exacte'],
      missingPoints: [],
    };
  }

  const targetKeywords = extractKeywords(expected);
  const userKeywords = extractKeywords(userText);

  if (targetKeywords.length === 0) {
    const exactMatch = userNorm === expectedNorm;
    return {
      isCorrect: exactMatch,
      status: exactMatch ? 'correct' : 'incorrect',
      score: exactMatch ? 100 : 20,
      feedback: exactMatch
        ? 'Bonne réponse !'
        : 'Votre réponse diffère de la valeur attendue dans la leçon.',
      correction: expected,
      strengths: exactMatch ? ['Valeur exacte'] : [],
      missingPoints: exactMatch ? [] : [expected],
    };
  }

  const matched: string[] = [];
  const missing: string[] = [];

  for (const target of targetKeywords) {
    const found = userKeywords.some((u) => tokenMatches(u, target));
    if (found) matched.push(target);
    else missing.push(target);
  }

  const ratio = matched.length / targetKeywords.length;
  const score = Math.min(100, Math.round(ratio * 100));
  const isCorrect = score >= 65;
  const status: 'correct' | 'partial' | 'incorrect' =
    score >= 65 ? 'correct' : score >= 40 ? 'partial' : 'incorrect';

  let feedback: string;
  if (score >= 85) {
    feedback = 'Très bien ! Les idées essentielles de la leçon sont bien présentes.';
  } else if (isCorrect) {
    feedback = 'Bonne réponse ! L’essentiel de la notion est bien compris.';
  } else if (status === 'partial') {
    feedback = 'Presque ! Vous avez déjà une bonne partie de la réponse, il manque quelques notions clés.';
  } else {
    feedback = 'Votre réponse ne reprend pas encore les notions clés de cet extrait de la leçon.';
  }

  return {
    isCorrect,
    status,
    score,
    feedback,
    correction: expected,
    strengths: matched.length > 0 ? [`Notions retrouvées : ${matched.slice(0, 3).join(', ')}`] : [],
    missingPoints: missing.slice(0, 3),
  };
}
