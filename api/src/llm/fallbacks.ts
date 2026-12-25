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
