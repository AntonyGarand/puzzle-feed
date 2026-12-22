// Shared word data for the word games, per locale (English / Québec French).
// - Common words are bundled; always available, used for generation.
//     en: SCOWL 10–20 + the curated anagram list (words.ts)
//     fr: the 6000 most frequent words (OpenSubtitles), split into answers and other forms (common-fr.ts)
// - The full validation dictionary of the current locale (en ~40k, fr ~85k words) is a lazily loaded
//   chunk, fetched at module init for the page's locale (or on first use for the other one, in tests).
// All words are lowercase a–z: French is folded (é→e, ç→c, œ→oe), see fold().
import { wordLocale, type Locale } from '../../core/i18n';
import { WORDS } from './words';
import { COMMON_RAW } from './common';
import { ANSWERS_FR, OTHER_FR, SENSITIVE_FR } from './common-fr';

/** Lowercase and strip diacritics: "Œuvre" → "oeuvre", "Ç" → "c". */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/** A single typed letter folded to a–z ("É" → "e"), or null. */
export function letterKey(key: string): string | null {
  if (key.length !== 1) return null;
  const f = fold(key);
  return /^[a-z]$/.test(f) ? f : null;
}

const split = (raw: string) => raw.split(/\s+/).filter(Boolean);

/**
 * Valid words the game never picks as an answer nor shows by itself: grim, violent, sexual, drugs, insults, religion
 * (English; the French list is SENSITIVE_FR, from build-dict-fr.mjs). Their regular forms are covered too.
 */
const SENSITIVE = new Set(
  `abort abortion abuse addict agony alcohol arab ass assault beaten beer bible bigot bloody bomb booze boob bra bully bullet buried buries
bury bust butt cancer church coffin condom cop corpse crap crime criminal cum damn dead deadly death demise demon devil diabetes die died dies
disease drown drug drunk dumb dying erotic evil famine fat fatal flesh fool gay gin god grave grief gun harass hate hatred hell heroin homeless
idiot injure injury insane islam jew kidnap kill killer knife lesbian lethal liquor lord lust mangle molest moron murder naked nazi nude oral
orgy pee penis plague poison poop pope porn pot pray prison prisoner puke purge rabid racial racism racist rape rob rum scum sex sexism sexist
sexual sexy shoot shot sin sinful skull slave slaves slay smoker sordid stab stupid sue suicide terror thief thieve thug tobacco toilet tomb
torture ugly urine victim violence violent virgin vomit war weapon whisky wine`.split(/\s+/),
);

/** Words the form check below would take for a form of one above. */
const HARMLESS = new Set(['butter', 'butters', 'coped', 'copes', 'coping', 'copper', 'peer', 'peers']);

/** Is `w` one of those words, or a regular form of one (KILLS, KILLED, KILLING, ROBBER)? */
function sensitiveEn(w: string): boolean {
  if (HARMLESS.has(w)) return false;
  if (SENSITIVE.has(w) || SENSITIVE.has(w.replace(/([sxzh])es$|s$|(?<=e)[dr]$/, '$1'))) return true;
  const base = w.replace(/(ing|ed|er)$/, '');
  return base !== w && [base, `${base}e`, base.replace(/(.)\1$/, '$1')].some((x) => SENSITIVE.has(x));
}

interface Lang {
  common: Set<string>;
  /** Answer filter (base form, family-friendly). */
  isAnswer: (w: string) => boolean;
  sensitive: (w: string) => boolean;
  answers: Map<number, string[]>;
  ofLength: Map<number, string[]>;
  dict: Set<string> | null;
  failed: boolean;
  started: boolean;
  waiters: (() => void)[];
  load: () => Promise<{ default: string }>;
}

function english(): Lang {
  const common = new Set<string>();
  for (const w of split(COMMON_RAW)) common.add(w);
  for (const list of Object.values(WORDS)) for (const w of list) if (/^[a-z]+$/.test(w)) common.add(w);
  const has = (s: string) => s.length >= 3 && common.has(s);
  const isInflected = (w: string) => {
    if (w.endsWith('s') && !w.endsWith('ss') && (has(w.slice(0, -1)) || (w.endsWith('es') && has(w.slice(0, -2))))) return true;
    if (w.endsWith('ed') && (has(w.slice(0, -2)) || has(w.slice(0, -1)) || (w[w.length - 3] === w[w.length - 4] && has(w.slice(0, -3)))))
      return true;
    if (
      w.endsWith('ing') &&
      (has(w.slice(0, -3)) || has(w.slice(0, -3) + 'e') || (w[w.length - 4] === w[w.length - 5] && has(w.slice(0, -4))))
    )
      return true;
    return false;
  };
  return {
    common,
    isAnswer: (w) => !sensitiveEn(w) && !isInflected(w),
    sensitive: sensitiveEn,
    answers: new Map(),
    ofLength: new Map(),
    dict: null,
    failed: false,
    started: false,
    waiters: [],
    load: () => import('./dict.txt?raw'),
  };
}

function french(): Lang {
  const answerSet = new Set(split(ANSWERS_FR));
  const sensitive = new Set(split(SENSITIVE_FR));
  const common = new Set([...answerSet, ...split(OTHER_FR), ...sensitive]);
  return {
    common,
    isAnswer: (w) => answerSet.has(w),
    sensitive: (w) => sensitive.has(w),
    answers: new Map(),
    ofLength: new Map(),
    dict: null,
    failed: false,
    started: false,
    waiters: [],
    load: () => import('./dict-fr.txt?raw'),
  };
}

const langs: Partial<Record<Locale, Lang>> = {};
const lang = (l: Locale = wordLocale()): Lang => (langs[l] ??= l === 'fr' ? french() : english());

/** The bundled common words of the current locale. */
export const commonSet = () => lang().common;

/** False for a valid word the game shouldn't pick nor show by itself (grim, violent, crude…). */
export const isPresentable = (w: string) => !lang().sensitive(w);

/** Common, family-friendly base-form words of a given length, sorted (stable for seeded picks). */
export function answers(len: number): string[] {
  const L = lang();
  let a = L.answers.get(len);
  if (!a) {
    a = [...L.common].filter((w) => w.length === len && L.isAnswer(w)).sort();
    L.answers.set(len, a);
  }
  return a;
}

/** Every common word of a given length (inflections included), sorted. */
export function commonOfLength(len: number): string[] {
  const L = lang();
  let a = L.ofLength.get(len);
  if (!a) {
    a = [...L.common].filter((w) => w.length === len).sort();
    L.ofLength.set(len, a);
  }
  return a;
}

// ---------- full dictionary (lazy chunk) ----------

function decode(packed: string): Set<string> {
  const out = new Set<string>();
  let prev = '';
  const re = /(\d)([a-z]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(packed))) {
    prev = prev.slice(0, Number(m[1])) + m[2];
    out.add(prev);
  }
  return out;
}

function ensure(L: Lang) {
  if (L.started) return;
  L.started = true;
  L.load()
    .then((m) => {
      L.dict = decode(m.default);
    })
    .catch(() => {
      L.failed = true;
    })
    .finally(() => {
      for (const f of L.waiters.splice(0)) f();
    });
}
ensure(lang());

/**
 * Every known word spelled with exactly the letters of `w` (itself included), common words first. Only the
 * bundled common words until the dictionary has loaded.
 */
export function anagramsOf(w: string): string[] {
  const L = lang();
  ensure(L);
  const key = letterSet(w);
  const same = (x: string) => x.length === w.length && letterSet(x) === key;
  const common = commonOfLength(w.length).filter(same);
  return L.dict ? [...new Set([...common, ...[...L.dict].filter(same).sort()])] : common;
}
const letterSet = (w: string) => [...w].sort().join('');

/** True once the full dictionary is usable (or failed to load and we fall back to the common list). */
export const dictReady = () => {
  const L = lang();
  ensure(L);
  return L.dict !== null || L.failed;
};

/** Run `fn` once the dictionary is ready (immediately if it already is). */
export function whenDict(fn: () => void) {
  const L = lang();
  ensure(L);
  if (L.dict !== null || L.failed) fn();
  else L.waiters.push(fn);
}

/** true / false, or null while the dictionary is still loading and the word isn't a common one. */
export function isWord(w: string): boolean | null {
  const L = lang();
  if (L.common.has(w)) return true;
  ensure(L);
  if (L.dict) return L.dict.has(w);
  return L.failed ? false : null;
}
