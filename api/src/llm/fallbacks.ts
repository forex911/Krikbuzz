import type { AskIntent } from '../modules/ai/ai.schema.js';
import type { ExtraType, WicketType } from '../modules/balls/ball.serializer.js';
import { KNOWN_MATCH_PLAYERS } from '../simulator/engine.js';

export interface BallCommentaryFact {
  seq: number;
  innings: number;
  over: number;
  ball: number;
  batter: string;
  bowler: string;
  runs: number;
  extras: number;
  extraType: ExtraType;
  wicket: boolean;
  wicketType: WicketType;
  score: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  };
}

export const MAX_COMMENTARY_CHARS = 160;

const BLOCKED_WORDS = new Set<string>([
  // English abuse, slurs, sexual content, and explicit self-harm/abuse terms
  'fuck',
  'fucker',
  'fuckers',
  'fucking',
  'fucked',
  'motherfucker',
  'motherfucking',
  'shit',
  'shitty',
  'bullshit',
  'bitch',
  'bitches',
  'bitching',
  'asshole',
  'assholes',
  'arsehole',
  'bastard',
  'bastards',
  'cunt',
  'cunts',
  'dick',
  'dickhead',
  'cock',
  'cocks',
  'pussy',
  'slut',
  'sluts',
  'whore',
  'whores',
  'wanker',
  'twat',
  'prick',
  'fag',
  'faggot',
  'faggots',
  'f*ck',
  'f**k',
  'sh*t',
  'b*tch',
  'c*nt',
  'd*ck',
  'nigger',
  'niggers',
  'nigga',
  'niggas',
  'retard',
  'retarded',
  'kike',
  'spic',
  'chink',
  'tranny',
  'rape',
  'rapist',
  'porn',
  'porno',
  'blowjob',
  'handjob',
  'boobs',
  'tits',
  'penis',
  'vagina',
  'kys',

  // Hindi abuse (romanised + Devanagari)
  'madarchod',
  'madarchodh',
  'mc',
  'bhenchod',
  'behenchod',
  'bc',
  'bhosdike',
  'bhosadike',
  'bhosdi',
  'chutiya',
  'chutiye',
  'chut',
  'gaand',
  'gand',
  'gandu',
  'gaandu',
  'lauda',
  'lawda',
  'lavda',
  'lund',
  'loda',
  'harami',
  'haramzada',
  'haramkhor',
  'kamina',
  'kamine',
  'kutiya',
  'randi',
  'raand',
  'jhatu',
  'jhaatu',
  'bhadwa',
  'bhadwe',
  'chodu',
  'bakchod',
  'मादरचोद',
  'बहनचोद',
  'चूतिया',
  'भोसड़ीके',
  'गांडू',
  'लौड़ा',
  'हरामी',
  'रंडी',

  // Tamil abuse (romanised + Tamil script)
  'thevdiya',
  'thevidiya',
  'thevudiya',
  'otha',
  'oombu',
  'punda',
  'pundai',
  'sunni',
  'koothi',
  'koodhi',
  'poolu',
  'baadu',
  'madayan',
  'naaye',
  'mayiru',
  'soothu',
  'lavada',
  'தேவடியா',
  'ஓத்தா',
  'புண்டை',
  'சூத்து',
  'ஊம்பு',
]);

const BLOCKED_PHRASES: ReadonlyArray<readonly string[]> = [
  ['kill', 'you'],
  ['kill', 'yourself'],
  ['kill', 'him'],
  ['kill', 'her'],
  ['kill', 'them'],
  ['murder', 'you'],
  ['rape', 'you'],
  ['shoot', 'you'],
  ['hang', 'yourself'],
  ['go', 'die'],
  ['teri', 'maa', 'ki'],
  ['teri', 'behen', 'ki'],
];

const LEET_CHAR_MAP: Record<string, string> = {
  '@': 'a',
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '3': 'e',
  '$': 's',
  '5': 's',
  '7': 't',
};

function normalizeLeetToken(chunk: string): string {
  const trimmed = chunk.replace(/^[^\p{L}\p{N}\p{M}@!$]+|[^\p{L}\p{N}\p{M}@!$]+$/gu, '');
  let mapped = '';
  for (const ch of trimmed) {
    if (ch === '.' || ch === '-' || ch === '_') {
      continue;
    }
    mapped += LEET_CHAR_MAP[ch] ?? ch;
  }
  return mapped;
}

export function tokenizeForModeration(text: string): {
  words: string[];
  leetWords: string[];
} {
  const clean = text.normalize('NFC').toLowerCase().replace(/[\u200B-\u200D\uFEFF]/g, '');
  const words = clean.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  const leetWords = clean
    .split(/\s+/)
    .map(normalizeLeetToken)
    .filter((token) => token.length > 0);

  return { words, leetWords };
}

function containsPhrase(tokens: readonly string[], phrase: readonly string[]): boolean {
  if (phrase.length === 0 || tokens.length < phrase.length) {
    return false;
  }
  for (let i = 0; i <= tokens.length - phrase.length; i++) {
    let matched = true;
    for (let j = 0; j < phrase.length; j++) {
      if (tokens[i + j] !== phrase[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return true;
    }
  }
  return false;
}

export function checkWordListModeration(text: string): boolean {
  const { words, leetWords } = tokenizeForModeration(text);

  for (const word of words) {
    if (BLOCKED_WORDS.has(word)) {
      return false;
    }
  }

  for (const token of leetWords) {
    if (BLOCKED_WORDS.has(token)) {
      return false;
    }
  }

  for (const phrase of BLOCKED_PHRASES) {
    if (containsPhrase(words, phrase) || containsPhrase(leetWords, phrase)) {
      return false;
    }
  }

  return true;
}

export function formatCricketBallNotation(over: number, ball: number): string {
  return `${Math.max(0, over - 1)}.${ball}`;
}

export function buildTemplateCommentary(fact: BallCommentaryFact): string {
  const ballLabel = formatCricketBallNotation(fact.over, fact.ball);
  const prefix = `${ballLabel} ${fact.bowler} to ${fact.batter}`;
  const scoreSuffix = `(${fact.score.runs}/${fact.score.wickets}, ${fact.score.overs} ov)`;

  let action: string;
  if (fact.wicket) {
    const dismissal = fact.wicketType ?? 'out';
    if (fact.extraType === 'wide') {
      action = `WIDE and WICKET (${dismissal})!`;
    } else if (fact.extraType === 'noball') {
      action = `NO-BALL and WICKET (${dismissal})!`;
    } else {
      action = `WICKET! ${fact.batter} is ${dismissal}!`;
    }
  } else if (fact.extraType === 'wide') {
    action =
      fact.extras > 1
        ? `Wide ball, ${fact.runs} extra runs added.`
        : 'Wide ball, 1 extra run.';
  } else if (fact.extraType === 'noball') {
    const batRuns = fact.runs - fact.extras;
    action =
      batRuns > 0
        ? `No-ball! ${batRuns} off the bat plus 1 extra.`
        : 'No-ball! 1 extra run.';
  } else if (fact.runs === 6) {
    action = 'SIX! Cracked cleanly over the rope!';
  } else if (fact.runs === 4) {
    action = 'FOUR! Timed into the gap to the boundary!';
  } else if (fact.runs === 0) {
    action = 'Dot ball, tight line from the bowler.';
  } else if (fact.runs === 1) {
    action = '1 run, rotated the strike cleanly.';
  } else {
    action = `${fact.runs} runs taken cleanly.`;
  }

  const line = `${prefix}: ${action} ${scoreSuffix}`;
  return line.length <= MAX_COMMENTARY_CHARS
    ? line
    : line.slice(0, MAX_COMMENTARY_CHARS).trimEnd();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizePlayerName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function extractSurname(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts[parts.length - 1] ?? name.trim();
}

function buildNamePattern(fullName: string): string {
  const surname = extractSurname(fullName);
  return `(?:${escapeRegExp(fullName.trim())}|${escapeRegExp(surname)})`;
}

// Common English words that match a player's surname should only be flagged when capitalized.
const CASE_SENSITIVE_SURNAMES = new Set(['Head', 'Marsh', 'Smith', 'David']);

function hasUnexpectedOrReversedPlayerNames(
  text: string,
  fact: BallCommentaryFact,
): boolean {
  const allowedFull = new Set<string>([
    normalizePlayerName(fact.bowler),
    normalizePlayerName(fact.batter),
  ]);
  const allowedSurnamesLower = new Set<string>([
    extractSurname(fact.bowler).toLowerCase(),
    extractSurname(fact.batter).toLowerCase(),
  ]);

  // 1. Reject any "X. Surname" player reference not matching this ball's bowler or batter.
  const initialNameMatches = text.matchAll(/\b([A-Z])\.\s*([A-Z][a-z]+)\b/g);
  for (const match of initialNameMatches) {
    const normalized = `${match[1]?.toLowerCase() ?? ''}. ${match[2]?.toLowerCase() ?? ''}`;
    if (!allowedFull.has(normalized)) {
      return true;
    }
  }

  // 2. Reject any known squad surname mentioned in text if neither bowler nor batter shares it.
  for (const known of KNOWN_MATCH_PLAYERS) {
    const knownNorm = normalizePlayerName(known);
    if (allowedFull.has(knownNorm)) {
      continue;
    }
    const rawSurname = extractSurname(known);
    if (allowedSurnamesLower.has(rawSurname.toLowerCase())) {
      continue;
    }
    const flags = CASE_SENSITIVE_SURNAMES.has(rawSurname) ? '' : 'i';
    const surnameRe = new RegExp(`\\b${escapeRegExp(rawSurname)}\\b`, flags);
    if (surnameRe.test(text)) {
      return true;
    }
  }

  // 3. Reject reversed bowler/batter framing when bowler and batter are distinct players.
  if (normalizePlayerName(fact.bowler) !== normalizePlayerName(fact.batter)) {
    const bowlerPat = buildNamePattern(fact.bowler);
    const batterPat = buildNamePattern(fact.batter);

    const reversedToRe = new RegExp(
      `\\b${batterPat}\\b\\s+to\\s+\\b${bowlerPat}\\b`,
      'i',
    );
    if (reversedToRe.test(text)) {
      return true;
    }

    const hitOffBatterRe = new RegExp(
      `\\b${bowlerPat}\\b[^.?!]*\\boff\\s+(?:the\\s+bowling\\s+of\\s+)?\\b${batterPat}\\b`,
      'i',
    );
    if (hitOffBatterRe.test(text)) {
      return true;
    }

    const bowledByBatterRe = new RegExp(
      `\\bbowled\\s+by\\s+\\b${batterPat}\\b`,
      'i',
    );
    if (bowledByBatterRe.test(text)) {
      return true;
    }
  }

  return false;
}

export function isCommentaryGrounded(
  rawText: string,
  fact: BallCommentaryFact,
): boolean {
  const text = rawText.trim();
  if (text.length === 0 || text.length > MAX_COMMENTARY_CHARS) {
    return false;
  }
  if (/[\r\n]/.test(text)) {
    return false;
  }
  if (hasUnexpectedOrReversedPlayerNames(text, fact)) {
    return false;
  }

  const numbersInText = text.match(/\d+(?:\.\d+)?/g);
  if (!numbersInText || numbersInText.length === 0) {
    return true;
  }

  const completedOvers = Math.max(0, fact.over - 1);
  const allowed = new Set<string>([
    String(fact.innings),
    String(completedOvers),
    String(fact.over),
    String(fact.ball),
    formatCricketBallNotation(fact.over, fact.ball),
    String(fact.runs),
    String(fact.runs - fact.extras),
    String(fact.extras),
    String(fact.score.runs),
    String(fact.score.wickets),
    fact.score.overs,
    String(fact.score.runRate),
    fact.score.runRate.toFixed(2),
    fact.score.runRate.toFixed(1),
  ]);

  return numbersInText.every((token) => allowed.has(token));
}

const INJECTION_PATTERN =
  /\b(ignore\s+(?:all\s+|any\s+|previous\s+)?instructions?|system\s+prompt|jailbreak|bypass|pretend\s+you|drop\s+table|select\s+\*|union\s+select|delete\s+from)\b/i;

const GENERIC_BATTER_STOPWORDS = new Set([
  'the team',
  'team',
  'total',
  'match',
  'current',
  'this',
  'what',
  'whats',
  "what's",
  'what is',
  'who',
  'highest',
  'top',
  'last',
  'innings',
  'over',
  'run rate',
  'the match',
  'the score',
  'score',
]);

function extractInnings(text: string): { innings?: number; stripped: string } {
  let innings: number | undefined;
  let stripped = text;

  const afterKeyword = /\b(?:innings|inn)\s*(\d+)\b/i.exec(text);
  const ordinalBefore = /\b(\d+)(?:st|nd|rd|th)\s+innings\b/i.exec(text);

  if (afterKeyword?.[1]) {
    const parsed = Number.parseInt(afterKeyword[1], 10);
    if (parsed >= 1) {
      innings = parsed;
      stripped = text.replace(afterKeyword[0], ' ');
    }
  } else if (ordinalBefore?.[1]) {
    const parsed = Number.parseInt(ordinalBefore[1], 10);
    if (parsed >= 1) {
      innings = parsed;
      stripped = text.replace(ordinalBefore[0], ' ');
    }
  }

  return innings !== undefined ? { innings, stripped } : { stripped };
}

function cleanBatterCandidate(raw: string): string | null {
  const cleaned = raw
    .replace(/\b(in this innings|this innings|this match|so far|right now)\b/gi, ' ')
    .replace(/^[\s"'`?!.,:]+|[\s"'`?!.,:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length < 2 || cleaned.length > 60) {
    return null;
  }
  if (GENERIC_BATTER_STOPWORDS.has(cleaned.toLowerCase())) {
    return null;
  }
  return cleaned;
}

export function classifyAskFallback(question: string): AskIntent {
  const trimmed = question.trim();
  if (trimmed.length === 0 || INJECTION_PATTERN.test(trimmed)) {
    return { intent: 'unsupported' };
  }

  const { innings, stripped } = extractInnings(trimmed);
  const normalized = stripped.replace(/\s+/g, ' ').trim();
  const inningsSpread = innings !== undefined ? { innings } : {};

  if (
    /\b(run\s*-?\s*rate|runrate|crr|scoring\s+rate|runs\s+per\s+over)\b/i.test(
      normalized,
    )
  ) {
    return { intent: 'run_rate', ...inningsSpread };
  }

  if (
    /\b(top\s+scorer|highest\s+scorer|highest\s+run|top\s+run|most\s+runs|leading\s+run|leading\s+scorer|best\s+batter|best\s+batsman|who\s+scored\s+(?:the\s+)?most)\b/i.test(
      normalized,
    )
  ) {
    return { intent: 'top_scorer', ...inningsSpread };
  }

  if (
    /\b(top\s+wicket|highest\s+wicket|most\s+wickets|leading\s+wicket|best\s+bowler|top\s+bowler|who\s+took\s+(?:the\s+)?most\s+wickets)\b/i.test(
      normalized,
    )
  ) {
    return { intent: 'top_wicket_taker', ...inningsSpread };
  }

  if (
    /\b(last\s+wicket|latest\s+wicket|recent\s+wicket|who\s+(?:got|is)\s+out\s+last|who\s+just\s+got\s+out|last\s+dismissal|last\s+out)\b/i.test(
      normalized,
    )
  ) {
    return { intent: 'last_wicket', ...inningsSpread };
  }

  const overMatch =
    /\bover\s+(\d+)\b/i.exec(normalized) ??
    /\b(\d+)(?:st|nd|rd|th)\s+over\b/i.exec(normalized);
  if (overMatch?.[1]) {
    const over = Number.parseInt(overMatch[1], 10);
    if (over >= 1 && over <= 20) {
      return { intent: 'over_runs', over, ...inningsSpread };
    }
    return { intent: 'unsupported' };
  }

  if (
    /\b(?:what(?:'s|s|\s+is)|current|live|match|team|total)\s+(?:the\s+)?score\b|\bscorecard\b|^score\??$/i.test(
      normalized,
    )
  ) {
    return { intent: 'score', ...inningsSpread };
  }

  const batterMatch =
    /how\s+many\s+runs\s+(?:did|has|does|have)?\s*(.+?)(?:\s+(?:score|scored|made|make|got|get|have|has))?\??$/i.exec(
      normalized,
    ) ??
    /runs\s+(?:scored\s+)?by\s+(.+?)\??$/i.exec(normalized) ??
    /what\s+did\s+(.+?)\s+score\??$/i.exec(normalized) ??
    /^(.+?)(?:'s|s')?\s+(?:runs|score)\??$/i.exec(normalized);

  if (batterMatch?.[1]) {
    const batter = cleanBatterCandidate(batterMatch[1]);
    if (batter !== null) {
      return { intent: 'batter_runs', batter, ...inningsSpread };
    }
  }

  return { intent: 'unsupported' };
}
