// [Librarian]

/**
 * What is typed in the search box, read by code: `#tag` the person has, and a
 * loose date ("last spring", "around March", "před dvěma týdny"), taken out of
 * the words and shown as a chip. Anything not recognised stays a word. A chip
 * turned back (`plain`) is words again. No model, nothing asked of the server.
 */

/** A stretch of days, both ends in it, as `YYYY-MM-DD`; null where it is open. */
export type Span = { from: string | null; to: string | null };
export type ReadQuery = {
  /** What is left to match as words. */
  words: string;
  /** Each tag with the text it was read from. */
  tags: { raw: string; tag: string }[];
  /** A `#tag` still being typed, without its #: the start of one of theirs and nothing yet to look for. */
  partial: string | null;
  /** The date with the text it was read from; the first one named. */
  date: ({ raw: string } & Span) | null;
};

/** Letters without their accents, one for one, so a place in the text stays that place. */
function fold(text: string): string {
  return [...text].map((c) => {
    const base = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return base.length === c.length ? base : c;
  }).join("");
}

const NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, "a couple of": 2, "a few": 3, "couple of": 2, few: 3,
  jednim: 1, jednou: 1, dvema: 2, tremi: 3, ctyrmi: 4, peti: 5, sesti: 6, sedmi: 7, osmi: 8, deviti: 9, deseti: 10, "par": 3, nekolika: 3,
};
const COUNT = `\\d{1,3}|${Object.keys(NUMBERS).sort((a, b) => b.length - a.length).join("|")}`;

type Unit = "day" | "week" | "month" | "year";
const unitOf = (word: string): Unit =>
  /^(day|dn|den)/.test(word) ? "day" : /^(week|tyd)/.test(word) ? "week" : /^(month|mes)/.test(word) ? "month" : "year";
const UNITS_EN = "days?|weeks?|months?|years?";
const UNITS_CS = "dny|dnem|dni|dnu|tydnem|tydny|tydnu|mesicem|mesici|mesicu|rokem|roky|lety|let";

const MONTHS: [RegExp, number][] = [
  [/^(january|jan|led(en|nu|na))$/, 0],
  [/^(february|feb|unor(u|a)?)$/, 1],
  [/^(march|mar|brez(en|nu|na))$/, 2],
  [/^(april|apr|dub(en|nu|na))$/, 3],
  [/^(may|kvet(en|nu|na))$/, 4],
  [/^(june|jun|cerv(en|nu|na))$/, 5],
  [/^(july|jul|cerven(ec|ci|ce))$/, 6],
  [/^(august|aug|srp(en|nu|na))$/, 7],
  [/^(september|sept|sep|zari)$/, 8],
  [/^(october|oct|rij(en|nu|na))$/, 9],
  [/^(november|nov|listopad(u)?)$/, 10],
  [/^(december|dec|prosin(ec|ci|ce))$/, 11],
];
const MONTH = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec|leden|lednu|ledna|unoru|unora|unor|brezen|breznu|brezna|duben|dubnu|dubna|kveten|kvetnu|kvetna|cervenec|cervenci|cervence|cerven|cervnu|cervna|srpen|srpnu|srpna|zari|rijen|rijnu|rijna|listopadu|listopad|prosinec|prosinci|prosince";
const monthOf = (word: string) => MONTHS.find(([re]) => re.test(word))![1];

const SEASON = "spring|summer|autumn|fall|winter|jare|jaro|jara|lete|leto|leta|podzimu|podzim|zime|zimu|zimy|zima";
/** The month a season starts in; winter starts in December. */
const seasonOf = (word: string) => (/^(spring|jar)/.test(word) ? 2 : /^(summer|let)/.test(word) ? 5 : /^(autumn|fall|podz)/.test(word) ? 8 : 11);

const DAY = "monday|tuesday|wednesday|thursday|friday|saturday|sunday|pondeli|utery|stredu|streda|ctvrtek|patek|sobotu|sobota|nedeli|nedele";
const DAYS = [/^(sunday|nedel)/, /^(monday|pondeli)/, /^(tuesday|utery)/, /^(wednesday|stred)/, /^(thursday|ctvrtek)/, /^(friday|patek)/, /^(saturday|sobot)/];
const YEAR = "(?:19|20)\\d\\d";

const day = (y: number, m: number, d: number) => new Date(y, m, d, 12);
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const span = (from: Date | null, to: Date | null): Span => ({ from: from && iso(from), to: to && iso(to) });
const plus = (d: Date, days: number) => day(d.getFullYear(), d.getMonth(), d.getDate() + days);
const wholeMonth = (y: number, m: number) => span(day(y, m, 1), day(y, m + 1, 0));
const wholeYear = (y: number) => span(day(y, 0, 1), day(y, 11, 31));
const season = (y: number, start: number) => span(day(y, start, 1), day(y, start + 3, 0));

/** The latest year this month (or season) had begun in; `past`: and was over. */
const latest = (now: Date, month: number, length: number, past: boolean) => {
  const y = now.getFullYear();
  const at = (year: number) => (past ? day(year, month + length, 0) : day(year, month, 1));
  return at(y) <= now && (!past || iso(at(y)) < iso(now)) ? y : at(y - 1) < now ? y - 1 : y - 2;
};

/** That many units before now, as loosely as it is said: a day is that day, a week a few days round it, a month two weeks each way, a year three months each way. */
function ago(now: Date, n: number, unit: Unit): Span {
  if (unit === "day") return span(plus(now, -n), plus(now, -n));
  const at = unit === "week" ? plus(now, -7 * n) : unit === "month" ? day(now.getFullYear(), now.getMonth() - n, Math.min(now.getDate(), 28)) : day(now.getFullYear() - n, now.getMonth(), Math.min(now.getDate(), 28));
  const each = unit === "week" ? 4 : unit === "month" ? 15 : 91;
  const end = plus(at, each);
  return span(plus(at, -each), end > now ? now : end);
}

const monday = (d: Date) => plus(d, -((d.getDay() + 6) % 7));
/** The unit `back` before this one, whole; this one, up to today. */
function calendar(now: Date, unit: Unit, back: number): Span {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (unit === "week") return back ? span(plus(monday(now), -7 * back), plus(monday(now), -7 * back + 6)) : span(monday(now), now);
  if (unit === "month") return back ? wholeMonth(y, m - back) : span(day(y, m, 1), now);
  if (unit === "year") return back ? wholeYear(y - back) : span(day(y, 0, 1), now);
  return span(plus(now, -back), plus(now, -back));
}

type Rule = { re: RegExp; read: (m: RegExpExecArray, now: Date) => Span | null };
const W = "(?<![\\p{L}\\p{N}#])";
const E = "(?![\\p{L}\\p{N}])";
const rule = (body: string, read: Rule["read"]): Rule => ({ re: new RegExp(`${W}(?:${body})${E}`, "u"), read });
const count = (word: string) => NUMBERS[word] ?? Number(word);

/** "around March" is the month and two weeks each side; early, mid and late are thirds of it. */
function monthAs(how: string, y: number, m: number): Span {
  if (/^(around|about|kolem|okolo)/.test(how)) return span(plus(day(y, m, 1), -14), plus(day(y, m + 1, 0), 14));
  if (/^(early|zacatkem)/.test(how)) return span(day(y, m, 1), day(y, m, 10));
  if (/^(mid|v pulce)/.test(how)) return span(day(y, m, 10), day(y, m, 20));
  if (/^(late|koncem)/.test(how)) return span(day(y, m, 20), day(y, m + 1, 0));
  if (/^(since|od)$/.test(how)) return { from: iso(day(y, m, 1)), to: null };
  if (/^after$/.test(how)) return { from: iso(day(y, m + 1, 1)), to: null };
  if (/^(before|until|do|pred)$/.test(how)) return { from: null, to: iso(day(y, m, 0)) };
  return wholeMonth(y, m);
}

const HOW = "last year in|in|around|about|early in|early|mid|late in|late|during|since|after|before|until|last|this|from|v pulce|v|ve|kolem|okolo|zacatkem|koncem|behem|od|do|pred|minuly|loni v|letos v|loni|letos";

/** Tried in this order; the first that reads wins, so the longer way of saying a thing stands before the shorter. */
const RULES: Rule[] = [
  rule("the day before yesterday|day before yesterday|predevcirem", (_, now) => calendar(now, "day", 2)),
  rule("yesterday|vcera", (_, now) => calendar(now, "day", 1)),
  rule("today|dnes|dneska", (_, now) => calendar(now, "day", 0)),
  rule(`(?:about |around |some )?(${COUNT}) (${UNITS_EN}) ago`, (m, now) => ago(now, count(m[1]), unitOf(m[2]))),
  rule(`(?:asi |zhruba )?pred (?:asi |zhruba )?(?:(${COUNT}) )?(${UNITS_CS})`, (m, now) => ago(now, m[1] ? count(m[1]) : 1, unitOf(m[2] === "lety" || m[2] === "let" ? "rok" : m[2]))),
  rule(`(?:in |over |during )?(?:the )?(?:last|past) (${COUNT}) (${UNITS_EN})`, (m, now) => {
    const n = count(m[1]);
    const unit = unitOf(m[2]);
    return span(unit === "day" ? plus(now, -n) : unit === "week" ? plus(now, -7 * n) : unit === "month" ? day(now.getFullYear(), now.getMonth() - n, now.getDate()) : day(now.getFullYear() - n, now.getMonth(), now.getDate()), now);
  }),
  // A month: with a word before it or a year after it, so "may" and "march" alone stay words.
  rule(`(?:(${HOW}) )?(${MONTH})(?: (?:of )?(${YEAR}|last year|this year|loni|letos))?`, (m, now) => {
    if (!m[1] && !m[3]) return null;
    const month = monthOf(m[2]);
    const how = m[1] ?? "";
    const y = now.getFullYear();
    const said = `${how} ${m[3] ?? ""}`;
    const year = Number(m[3]) || (/letos|this/.test(said) ? y : /loni|last year/.test(said) ? y - 1 : latest(now, month, 1, /^(last|minuly)/.test(how)));
    return monthAs(how, year, month);
  }),
  rule("(last|this) (week|month|year)", (m, now) => calendar(now, unitOf(m[2]), m[1] === "last" ? 1 : 0)),
  rule("(?:v |ve )?(minuly|minulem|tento|tomto|minuleho) (tyden|tydnu|mesic|mesici|rok|roce)", (m, now) => calendar(now, unitOf(m[2]), m[1].startsWith("min") ? 1 : 0)),
  // A season: "last spring" is one that is over, "spring 2024" that one, "in spring" the latest begun.
  rule(`(?:in |the |during )*(?:(last|this) )?(${SEASON})(?: (?:of )?(${YEAR}))?`, (m, now) => {
    const bare = !m[1] && !m[3] && !/^(in|the|during) /.test(m[0]);
    if (bare || !/^[sawf]/.test(m[2])) return null;
    const start = seasonOf(m[2]);
    return season(m[3] ? Number(m[3]) : latest(now, start, 3, m[1] === "last"), start);
  }),
  rule(`(?:(loni|vloni|letos|minule) )?(?:(na|v|ve|o) )?(${SEASON})(?: (?:roku )?(${YEAR}))?`, (m, now) => {
    if ((!m[1] && !m[2] && !m[4]) || /^[sawf]/.test(m[3])) return null;
    const start = seasonOf(m[3]);
    const y = now.getFullYear();
    return season(m[4] ? Number(m[4]) : m[1] === "letos" ? y : m[1]?.endsWith("loni") ? y - 1 : latest(now, start, 3, m[1] === "minule"), start);
  }),
  rule("vloni|loni", (_, now) => calendar(now, "year", 1)),
  rule("letos", (_, now) => calendar(now, "year", 0)),
  rule(`(?:(last|on|since|minulou|minule|minuly|minulo|v|ve|od) )(${DAY})`, (m, now) => {
    const want = DAYS.findIndex((re) => re.test(m[2]));
    const back = (now.getDay() - want + 7) % 7 || 7;
    const at = plus(now, -back);
    return /^(since|od)$/.test(m[1]) ? { from: iso(at), to: null } : span(at, at);
  }),
  rule(`(?:(in|since|after|before|around|about|until|v roce|v|od roku|od|do roku|do|pred rokem|pred|kolem roku|kolem|okolo) )?(${YEAR})`, (m, now) => {
    const y = Number(m[2]);
    if (!m[1] && (y > now.getFullYear() || y < 2000)) return null;
    const how = m[1] ?? "";
    if (/^(since|od)/.test(how)) return { from: iso(day(y, 0, 1)), to: null };
    if (how === "after") return { from: iso(day(y + 1, 0, 1)), to: null };
    if (/^(before|until|do|pred)/.test(how)) return { from: null, to: iso(day(y - 1, 11, 31)) };
    if (/^(around|about|kolem|okolo)/.test(how)) return span(day(y - 1, 9, 1), day(y + 1, 2, 31));
    return wholeYear(y);
  }),
];

/** Read what was typed. `known` are the person's tags: a `#word` that is none of them is a word. `plain` are texts turned back into words. */
export function readQuery(typed: string, known: readonly string[], now = new Date(), plain: readonly string[] = []): ReadQuery {
  let left = typed.normalize("NFC").replace(/\s+/g, " ").trim();
  const kept = plain.map(fold);

  // The longest tag of theirs that stands after the #, accents aside; none, and the word stays without its #.
  // A tag's words may be typed with spaces for its hyphens. The start of one, last in the box, is still being typed.
  const plainly = (text: string) => fold(text).replace(/[-_]/g, " ");
  const byLength = [...known].sort((a, b) => b.length - a.length);
  const tags: ReadQuery["tags"] = [];
  let partial: string | null = null;
  for (let at = 0; (at = left.indexOf("#", at)) >= 0; ) {
    const after = left.slice(at + 1);
    const starts = at === 0 || left[at - 1] === " ";
    const tag = starts && byLength.find((x) => plainly(after).startsWith(plainly(x)) && !/^[\p{L}\p{N}_-]/u.test(after.slice(x.length)));
    if (starts && !tag && !/\s$/.test(typed) && known.some((x) => plainly(x).startsWith(plainly(after)))) {
      partial = after;
      left = left.slice(0, at);
      break;
    }
    const raw = tag ? left.slice(at, at + 1 + tag.length) : "";
    if (!tag || kept.includes(fold(raw))) {
      left = left.slice(0, at) + left.slice(at + 1);
      continue;
    }
    if (!tags.some((x) => x.tag === tag)) tags.push({ raw, tag });
    left = left.slice(0, at) + left.slice(at + raw.length);
  }

  let date: ReadQuery["date"] = null;
  const today = day(now.getFullYear(), now.getMonth(), now.getDate());
  for (const { re, read } of RULES) {
    const folded = fold(left);
    const m = re.exec(folded);
    if (!m) continue;
    const got = read(m, today);
    const raw = left.slice(m.index, m.index + m[0].length);
    if (!got || kept.includes(fold(raw))) continue;
    date = { raw, ...got };
    left = `${left.slice(0, m.index)} ${left.slice(m.index + m[0].length)}`;
    break;
  }
  return { words: left.replace(/\s+/g, " ").trim(), tags, partial, date };
}

/** The box without a chip's text: what its × leaves. */
export function without(typed: string, raw: string): string {
  const text = typed.normalize("NFC").replace(/\s+/g, " ");
  const at = fold(text).indexOf(fold(raw));
  return at < 0 ? typed : `${text.slice(0, at)}${text.slice(at + raw.length)}`.replace(/\s+/g, " ").trim();
}
