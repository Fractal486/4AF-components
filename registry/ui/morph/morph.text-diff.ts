/** Segmenting and diffing text, and the plugins that say how it moves: the classic set, scale, and blur. */
import { BASE_DEFAULTS, type Segment, lcsIndices } from "./morph.text-shared";
import { ARRIVE, type AnimationState, GROUP_MIN, type SpringParams, animateEnterOrPersist, animateExit, animateGroupEnter, animateGroupExit, animateNumberEnter, animateNumberExit, animateNumberPersist } from "./morph.text-animate";

// A collision makes two segments fight over one element and one silently loses its
// text, so uniqueness has to hold across the whole value, not per line.
export function createIdAllocator() {
  const used = new Set<string>();

  return {
    reserve(id: string) {
      used.add(id);
    },
    has(id: string) {
      return used.has(id);
    },
    /** `held`: IDs to stay off without claiming them. */
    take(base: string, held?: ReadonlySet<string>): string {
      const free = (id: string) => !used.has(id) && !held?.has(id);
      if (free(base)) {
        used.add(base);
        return base;
      }
      let i = 1;
      while (!free(`${base}~${i}`)) i++;
      const id = `${base}~${i}`;
      used.add(id);
      return id;
    },
  };
}

export type IdAllocator = ReturnType<typeof createIdAllocator>;

/** Whitespace-delimited words — the unit the diff aligns on, and so a number's bounds. */
export function groupIntoWords(segments: Segment[]): {
  word: string;
  segments: Segment[];
}[] {
  const groups: { word: string; segments: Segment[] }[] = [];
  let current: Segment[] = [];

  const flush = () => {
    if (current.length === 0) return;
    groups.push({
      word: current.map((s) => s.string).join(""),
      segments: current,
    });
    current = [];
  };

  for (const seg of segments) {
    if (seg.string === "\u00A0" || seg.string === "\n") flush();
    else current.push(seg);
  }
  flush();

  return groups;
}

/**
 * Hands every word a plugin claims to that plugin to re-cut. A pass over the finished
 * segmentation, not part of it: `Intl.Segmenter` splits "$1,234" on its own terms,
 * and regrouping on whitespace is what keeps this and the diff agreeing.
 */
function expandClaims(
  segments: Segment[],
  plugins: readonly AnyPlugin[],
  locale: Intl.LocalesArgument,
  alloc: IdAllocator,
): Segment[] {
  if (plugins.length === 0) return segments;
  const out: Segment[] = [];
  let run: Segment[] = [];

  const flush = () => {
    if (run.length === 0) return;
    const word = run.map((s) => s.string).join("");
    const plugin = claimant(plugins, word, { locale });
    if (plugin?.segment) {
      const id = pluginIds(plugin, alloc);
      out.push(...plugin.segment(word, { locale, id, split: () => [] }));
    } else {
      out.push(...run);
    }
    run = [];
  };

  for (const seg of segments) {
    if (seg.string === "\u00A0" || seg.string === "\n") {
      flush();
      out.push(seg);
    } else {
      run.push(seg);
    }
  }
  flush();

  return out;
}

export function segmentText(
  value: string,
  locale: Intl.LocalesArgument,
  active: readonly AnyPlugin[] = CLASSIC,
): Segment[] {
  const hasNewlines = value.includes("\n");
  const letters = active.some((plugin) => plugin.letters);
  const byWord = !letters && (value.includes(" ") || hasNewlines);
  const alloc = createIdAllocator();

  if (hasNewlines) {
    // `offset` indexes the full value, so IDs derived from it stay unique across lines.
    const lines = value.split("\n");
    const allSegments: Segment[] = [];
    let offset = 0;

    lines.forEach((line, lineIndex) => {
      if (lineIndex > 0) {
        allSegments.push({
          id: alloc.take(`newline-${offset}`),
          string: "\n",
        });
        offset += 1;
      }
      if (line.length > 0) {
        allSegments.push(...segmentLine(line, locale, !letters, offset, alloc));
      }
      offset += line.length;
    });

    return expandClaims(allSegments, active, locale, alloc);
  }

  const segments = segmentLine(value, locale, byWord, 0, alloc);
  return expandClaims(segments, active, locale, alloc);
}

export function graphemes(text: string, locale: Intl.LocalesArgument) {
  return typeof Intl.Segmenter === "function"
    ? Array.from(
        getSegmenter(locale, "grapheme").segment(text),
        (s) => s.segment,
      )
    : Array.from(text);
}

const segmenters = new Map<string, Intl.Segmenter>();

function getSegmenter(
  locale: Intl.LocalesArgument,
  granularity: "word" | "grapheme",
): Intl.Segmenter {
  const key = `${String(locale)}|${granularity}`;
  let segmenter = segmenters.get(key);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(locale, { granularity });
    segmenters.set(key, segmenter);
  }
  return segmenter;
}

// The first Segmenter on a page loads ICU break data (~23 ms at 4× CPU); pay that while idle, not inside an interaction.
if (
  typeof requestIdleCallback === "function" &&
  typeof Intl.Segmenter === "function"
) {
  requestIdleCallback(() => {
    getSegmenter(BASE_DEFAULTS.locale, "word").segment("a");
    getSegmenter(BASE_DEFAULTS.locale, "grapheme").segment("a");
  });
}

function segmentLine(
  line: string,
  locale: Intl.LocalesArgument,
  byWord: boolean,
  offset: number,
  alloc: IdAllocator,
): Segment[] {
  if (typeof Intl.Segmenter !== "undefined") {
    return segmentsFromIntl(
      getSegmenter(locale, byWord ? "word" : "grapheme")
        .segment(line)
        [Symbol.iterator](),
      offset,
      alloc,
    );
  }

  return segmentsFallback(line, byWord, offset, alloc);
}

function segmentsFromIntl(
  iterator: Intl.SegmentIterator<Intl.SegmentData>,
  offset: number,
  alloc: IdAllocator,
): Segment[] {
  const segments: Segment[] = [];

  for (const data of Array.from(iterator)) {
    const index = offset + data.index;
    if (data.segment === " ") {
      segments.push({ id: alloc.take(`space-${index}`), string: "\u00A0" });
    } else {
      segments.push({
        id: allocSegmentId(data.segment, index, alloc),
        string: data.segment,
      });
    }
  }

  return segments;
}

function allocSegmentId(
  part: string,
  index: number,
  alloc: IdAllocator,
): string {
  return alloc.has(part) ? alloc.take(`${part}-${index}`) : alloc.take(part);
}

function segmentsFallback(
  value: string,
  byWord: boolean,
  offset: number,
  alloc: IdAllocator,
): Segment[] {
  const parts = byWord ? value.split(" ") : value.split("");
  const segments: Segment[] = [];
  let index = offset;

  parts.forEach((part, i) => {
    if (byWord && i > 0) {
      segments.push({ id: alloc.take(`space-${index}`), string: "\u00A0" });
      index += 1;
    }
    segments.push({ id: allocSegmentId(part, index, alloc), string: part });
    index += part.length;
  });

  return segments;
}

/** Numeric segments slide instead of fading, and digits and symbols slide opposite ways. */
export type NumberKind = "digit" | "symbol";

export type NumberSegment = Segment & { kind: NumberKind };

// Numeric and text IDs share a namespace. A NULL prefix cannot occur in a text-derived
// ID, and the counter only climbs, so neither can collide with the other.
const MINTED_PREFIX = "\u0000n";
let nextNewId = 0;

function mintId(): string {
  return `${MINTED_PREFIX}${nextNewId++}`;
}

export function isDigit(char: string): boolean {
  return char >= "0" && char <= "9";
}

export function hasDigit(value: string): boolean {
  for (const char of value) {
    if (isDigit(char)) return true;
  }
  return false;
}

/** What is left of a token once its digits and separators go — "$", "%", "()". */
export function numericSkeleton(word: string): string {
  let out = "";
  for (const char of word) {
    if (!isDigit(char) && !CORE_SEPARATORS.includes(char)) out += char;
  }
  return out;
}

/** Separators that can appear *between* digits without ending the number. */
const CORE_SEPARATORS = ".,'\u00A0\u202F\u2009\u2007";
const PREFIX_CHARS = "+-\u2212(#";
const SUFFIX_CHARS = "%.,!?:;)\"'\u201D\u2019";
const CURRENCY = /\p{Sc}/u;

function isAffix(char: string, set: string): boolean {
  return set.includes(char) || CURRENCY.test(char);
}

/**
 * Whether a token is a quantity. Strict on purpose, and on by default: merely
 * containing a digit is not enough, or "COVID-19" and "2024-01-01" morph by place.
 */
export function isNumericWord(word: string): boolean {
  let start = 0;
  let end = word.length;

  while (start < end && isAffix(word[start]!, PREFIX_CHARS)) start++;
  while (end > start && isAffix(word[end - 1]!, SUFFIX_CHARS)) end--;

  if (start >= end) return false;
  if (!isDigit(word[start]!) || !isDigit(word[end - 1]!)) return false;

  for (let i = start; i < end; i++) {
    const char = word[i]!;
    if (!isDigit(char) && !CORE_SEPARATORS.includes(char)) return false;
  }

  return true;
}

export function classifyKind(char: string): NumberKind {
  return isDigit(char) ? "digit" : "symbol";
}

const separators = new Map<string, string>();

/** The locale's decimal separator — the pivot every alignment is measured from. */
export function decimalSeparator(locale: Intl.LocalesArgument): string {
  const key = String(locale);
  const cached = separators.get(key);
  if (cached) return cached;

  let separator = ".";
  try {
    separator =
      new Intl.NumberFormat(locale)
        .formatToParts(1.1)
        .find((part) => part.type === "decimal")?.value ?? ".";
  } catch {
    // Invalid locale tag. `toLocaleString` surfaces it on the first number.
  }

  separators.set(key, separator);
  return separator;
}

/** Per-character segments, matched by caret where `cursorIndex` is given, else by place. */
export function segmentNumber(
  value: string,
  prevSegments?: NumberSegment[],
  cursorIndex?: number,
  decimalChar = ".",
  mint: () => string = mintId,
): NumberSegment[] {
  const chars = value.split("");

  if (!prevSegments || prevSegments.length === 0) {
    return simpleSegment(chars, mint);
  }

  const oldChars = prevSegments.map((s) =>
    s.string === "\u00A0" ? " " : s.string,
  );

  const matches =
    cursorIndex != null
      ? cursorMatch(oldChars, chars, cursorIndex, decimalChar)
      : placeMatch(oldChars, chars, decimalChar);

  const usedIds = new Set<string>();
  for (const [, oldIdx] of matches) {
    usedIds.add(prevSegments[oldIdx]!.id);
  }

  const result: NumberSegment[] = [];

  for (let i = 0; i < chars.length; i++) {
    const char = chars[i]!;
    const kind = classifyKind(char);
    const displayChar = char === " " ? "\u00A0" : char;

    if (matches.has(i)) {
      const oldIdx = matches.get(i)!;
      result.push({
        id: prevSegments[oldIdx]!.id,
        string: displayChar,
        kind,
      });
    } else {
      let id = mint();
      while (usedIds.has(id)) {
        id = mint();
      }
      usedIds.add(id);
      result.push({ id, string: displayChar, kind });
    }
  }

  return result;
}

/** Fresh segmentation for a number with nothing to carry over from. */
function simpleSegment(chars: string[], mint: () => string): NumberSegment[] {
  return chars.map((char) => ({
    id: mint(),
    string: char === " " ? "\u00A0" : char,
    kind: classifyKind(char),
  }));
}

/**
 * The caret in the new string says where the edit was; both sides of it map across.
 *
 * The walk is over everything *but* the grouping separators. A comma reflows with the
 * magnitude rather than with the keystroke, so counting it into the edit would shear
 * every match past the caret — typing a digit that carries "123" to "1,234" is a
 * two-character delta of which the user typed one, and they are not adjacent.
 */
function cursorMatch(
  oldChars: string[],
  newChars: string[],
  cursor: number,
  decimalChar: string,
): Map<number, number> {
  const matches = new Map<number, number>();

  const oldKept = keptIndices(oldChars, decimalChar);
  const newKept = keptIndices(newChars, decimalChar);
  const pair = (ni: number, oi: number) =>
    matches.set(newKept[ni]!, oldKept[oi]!);

  let keptCursor = 0;
  while (keptCursor < newKept.length && newKept[keptCursor]! < cursor)
    keptCursor++;

  const lenDiff = newKept.length - oldKept.length;

  if (lenDiff > 0) {
    const editStart = keptCursor - lenDiff;
    for (let i = 0; i < editStart && i < oldKept.length; i++) {
      pair(i, i);
    }
    for (let i = keptCursor; i < newKept.length; i++) {
      const oldIdx = i - lenDiff;
      if (oldIdx >= 0 && oldIdx < oldKept.length) {
        pair(i, oldIdx);
      }
    }
  } else if (lenDiff < 0) {
    for (let i = 0; i < keptCursor && i < newKept.length; i++) {
      pair(i, i);
    }
    for (let i = keptCursor; i < newKept.length; i++) {
      const oldIdx = i - lenDiff;
      if (oldIdx >= 0 && oldIdx < oldKept.length) {
        pair(i, oldIdx);
      }
    }
  } else {
    for (let i = 0; i < newKept.length; i++) {
      if (newChars[newKept[i]!] === oldChars[oldKept[i]!]) {
        pair(i, i);
      }
    }
  }

  // Paired from the units end, so the thousands comma stays the thousands comma.
  const oldSeps = groupingIndices(oldChars, decimalChar);
  const newSeps = groupingIndices(newChars, decimalChar);
  for (let k = 1; k <= oldSeps.length && k <= newSeps.length; k++) {
    const oldIdx = oldSeps[oldSeps.length - k]!;
    const newIdx = newSeps[newSeps.length - k]!;
    if (oldChars[oldIdx] === newChars[newIdx]) matches.set(newIdx, oldIdx);
  }

  return matches;
}

function isGrouping(char: string, decimalChar: string): boolean {
  return char !== decimalChar && CORE_SEPARATORS.includes(char);
}

function keptIndices(chars: string[], decimalChar: string): number[] {
  const indices: number[] = [];
  for (let i = 0; i < chars.length; i++) {
    if (!isGrouping(chars[i]!, decimalChar)) indices.push(i);
  }
  return indices;
}

function groupingIndices(chars: string[], decimalChar: string): number[] {
  const indices: number[] = [];
  for (let i = 0; i < chars.length; i++) {
    if (isGrouping(chars[i]!, decimalChar)) indices.push(i);
  }
  return indices;
}

/**
 * Pairs characters by distance from the decimal separator, not left to right — a
 * digit's identity is its column. Both walks skip mismatches rather than stopping.
 */
function placeMatch(
  oldChars: string[],
  newChars: string[],
  decimalChar: string,
): Map<number, number> {
  const matches = new Map<number, number>();

  let start = 0;
  while (
    start < oldChars.length &&
    start < newChars.length &&
    oldChars[start] === newChars[start] &&
    !isDigit(oldChars[start]!)
  ) {
    matches.set(start, start);
    start++;
  }

  let oldEnd = oldChars.length;
  let newEnd = newChars.length;
  while (
    oldEnd > start &&
    newEnd > start &&
    oldChars[oldEnd - 1] === newChars[newEnd - 1] &&
    !isDigit(oldChars[oldEnd - 1]!)
  ) {
    matches.set(newEnd - 1, oldEnd - 1);
    oldEnd--;
    newEnd--;
  }

  const oldPivot = findPivot(oldChars, start, oldEnd, decimalChar);
  const newPivot = findPivot(newChars, start, newEnd, decimalChar);

  const oldDigits = integerDigits(oldChars, start, oldPivot);
  const newDigits = integerDigits(newChars, start, newPivot);

  // A side with no digits is a field being typed into or emptied, not a magnitude.
  if (
    oldDigits > 0 &&
    newDigits > 0 &&
    Math.abs(oldDigits - newDigits) >= MAGNITUDE_JUMP
  ) {
    return matches;
  }

  // A separator holds its distance from the pivot — what slides the comma one group
  // along on 999,999 → 1,000,000. After a reshape it would have to cross the digits
  // that carried, the two passing in opposite directions, so it leaves instead.
  const reshaped = matchDigits(start, oldPivot, start, newPivot, true);
  if (!reshaped) {
    for (let k = 1; oldPivot - k >= start && newPivot - k >= start; k++) {
      matchSeparator(oldPivot - k, newPivot - k);
    }
  }

  // Absent from either value, the pivot is that value's end.
  if (oldPivot < oldEnd && newPivot < newEnd) {
    matches.set(newPivot, oldPivot);

    for (let k = 1; oldPivot + k < oldEnd && newPivot + k < newEnd; k++) {
      matchSeparator(oldPivot + k, newPivot + k);
    }
    matchDigits(oldPivot + 1, oldEnd, newPivot + 1, newEnd, false);
  }

  function matchSeparator(oldIndex: number, newIndex: number) {
    const char = oldChars[oldIndex]!;
    if (isDigit(char)) return;
    if (char === newChars[newIndex]) matches.set(newIndex, oldIndex);
  }

  /**
   * Pairs the digits on one side of the pivot, by column where the count matches and by
   * subsequence where it changed. Reshaping is integer-side only — a fraction's columns
   * are fixed by the decimal point, so 1.5 → 1.25 gains a hundredths rather than sliding
   * the 5. `towardsPivot` breaks ties on repeated digits towards the units column.
   * Returns whether digits survived a reshape.
   */
  function matchDigits(
    oldFrom: number,
    oldTo: number,
    newFrom: number,
    newTo: number,
    towardsPivot: boolean,
  ): boolean {
    const oldIndices = digitIndices(oldChars, oldFrom, oldTo);
    const newIndices = digitIndices(newChars, newFrom, newTo);

    if (oldIndices.length === newIndices.length || !towardsPivot) {
      const pairs = Math.min(oldIndices.length, newIndices.length);
      for (let k = 0; k < pairs; k++) {
        const oi = oldIndices[k]!;
        const ni = newIndices[k]!;
        if (oldChars[oi] === newChars[ni]) matches.set(ni, oi);
      }
      return false;
    }

    // Reversed, so the subsequence walk resolves its ties from the units end.
    const oldRun = oldIndices.map((i) => oldChars[i]!).reverse();
    const newRun = newIndices.map((i) => newChars[i]!).reverse();
    const [ai, bi] = lcsIndices(oldRun, newRun);

    for (let k = 0; k < ai.length; k++) {
      const oi = oldIndices[oldIndices.length - 1 - ai[k]!]!;
      const ni = newIndices[newIndices.length - 1 - bi[k]!]!;
      matches.set(ni, oi);
    }

    return ai.length > 0;
  }

  return matches;
}

function digitIndices(chars: string[], from: number, to: number): number[] {
  const indices: number[] = [];
  for (let i = from; i < to; i++) if (isDigit(chars[i]!)) indices.push(i);
  return indices;
}

// Past this the digits overlap into a smear and nothing should carry across. Three is
// where the corpus divides: cases needing their slide sit at 0-1, replacements at 3+.
const MAGNITUDE_JUMP = 3;

function integerDigits(chars: string[], start: number, pivot: number): number {
  let count = 0;
  for (let i = start; i < pivot; i++) if (isDigit(chars[i]!)) count++;
  return count;
}

/** Last decimal separator within the affix-trimmed range, else the range end. */
function findPivot(
  chars: string[],
  start: number,
  end: number,
  decimalChar: string,
): number {
  for (let i = end - 1; i >= start; i--) {
    if (chars[i] === decimalChar) return i;
  }
  return end;
}

export type DiffResult = {
  segments: Segment[];
  splits: Map<string, Segment[]>;
};

export type DiffOptions = {
  /** The plugins that claim and cut words; the default set when left out. */
  plugins?: readonly AnyPlugin[];
  /** Caret position, honoured only when the value holds a single claimed word. */
  cursorIndex?: number;
};

/**
 * Per-character segments of an old word, cutting up every piece still longer than
 * one — the character LCS indexes these by character, so a piece left whole would
 * hand its ID, and its element, to whatever character lands on its index.
 */
function splitIntoChars(
  oldGroup: { word: string; segments: Segment[] },
  splits: Map<string, Segment[]>,
  take: (base: string) => string,
): Segment[] {
  return oldGroup.segments.flatMap((seg) => {
    // Cutting a one-character piece mints a new ID for a character that never moved.
    if (seg.string.length <= 1) return [seg];
    const charSegs = seg.string.split("").map((char, i) => ({
      id: take(`${seg.id}:${i}`),
      string: char,
    }));
    splits.set(seg.id, charSegs);
    return charSegs;
  });
}

/** How a new word gets its segments — the ID pre-pass and the build loop must agree. */
type WordPlan =
  /** `was`: an old word this one matched, but moved too far from to keep. */
  | { mode: "fresh"; was?: number }
  | { mode: "reuse"; oi: number }
  | { mode: "morph"; oi: number }
  | { mode: "plugin"; oi: number; plugin: AnyPlugin };

const same = (char: string) => char;

function charSimilarity(a: string, b: string, fold = same): number {
  if (a.length === 0 || b.length === 0) return 0;
  const [matched] = lcsIndices(a.split("").map(fold), b.split("").map(fold));
  return matched.length / Math.max(a.length, b.length);
}

/** How many LCS matches sit before each word — the index of the gap it occupies. */
function gapIndices(count: number, matched: Set<number>): number[] {
  const gaps: number[] = [];
  let anchors = 0;
  for (let i = 0; i < count; i++) {
    gaps.push(anchors);
    if (matched.has(i)) anchors++;
  }
  return gaps;
}

const MIN_SIMILARITY = 0.4;

/** An old word's claim on a new one: the first plugin with an opinion, else shared characters. */
function pairAffinity(
  plugins: readonly AnyPlugin[],
  a: string,
  b: string,
  fold?: (char: string) => string,
): number {
  for (const plugin of plugins) {
    const affinity = plugin.affinity?.(a, b);
    if (affinity != null) return affinity;
  }
  return charSimilarity(a, b, fold);
}

// The diff runs before the first frame, so past these it degrades rather than blocks.
const MAX_MORPH_PAIRINGS = 2_500;
const MAX_LCS_CELLS = 1_000_000;

export function diffSegments(
  oldSegments: Segment[],
  newText: string,
  locale: Intl.LocalesArgument,
  options: DiffOptions = {},
): DiffResult {
  const newHasSpaces = /[ \u00A0]/.test(newText);
  const newHasNewlines = newText.includes("\n");
  const oldWords = groupIntoWords(oldSegments);

  const plugins = options.plugins ?? CLASSIC;
  const claimOf = (word: string) => claimant(plugins, word, { locale });
  const letters = plugins.some((plugin) => plugin.letters);
  const fold = plugins.find((plugin) => plugin.fold)?.fold;
  const maxShift = Math.min(
    ...plugins.map((plugin) => plugin.maxShift ?? Infinity),
  );
  // NULL-prefixed, so a plugin's token can't equal a real word.
  const token = (word: string) => {
    const plugin = claimOf(word);
    return plugin
      ? `\u0000p${plugin.name}\u0000${plugin.token?.(word) ?? word}`
      : word;
  };

  // Text IDs are derived from the text and survive re-segmentation; minted plugin IDs don't.
  const involved =
    !!fold ||
    plugins.some(
      (plugin) =>
        plugin.claim &&
        (!plugin.touches ||
          plugin.touches(newText) ||
          oldWords.some((g) => plugin.touches!(g.word))),
    );

  if (oldWords.length <= 1 && !newHasSpaces && !newHasNewlines && !involved) {
    return {
      segments: segmentText(newText, locale, plugins),
      splits: new Map(),
    };
  }

  const newWordStrings: string[] = [];
  const newSeparators: string[][] = []; // separators BEFORE each word
  const parts = newText.split(/( |\u00A0|\n)/);
  let pendingSeps: string[] = [];
  for (const part of parts) {
    if (part === " " || part === "\u00A0" || part === "\n") {
      pendingSeps.push(part);
    } else if (part.length > 0) {
      newSeparators.push(pendingSeps);
      newWordStrings.push(part);
      pendingSeps = [];
    }
  }
  const trailingSeparators = pendingSeps;

  const oldWordStrings = oldWords.map((g) => g.word);

  if (oldWordStrings.length * newWordStrings.length > MAX_LCS_CELLS) {
    return {
      segments: segmentText(newText, locale, plugins),
      splits: new Map(),
    };
  }

  const [oldLcsIdx, newLcsIdx] = lcsIndices(
    oldWordStrings.map(token),
    newWordStrings.map(token),
  );
  const oldMatchedSet = new Set(oldLcsIdx);
  const newMatchedSet = new Set(newLcsIdx);

  const newToOldWord = new Map<number, number>();
  for (let k = 0; k < newLcsIdx.length; k++) {
    newToOldWord.set(newLcsIdx[k]!, oldLcsIdx[k]!);
  }

  let oldUnmatched = oldWordStrings
    .map((_, i) => i)
    .filter((i) => !oldMatchedSet.has(i));
  let newUnmatched = newWordStrings
    .map((_, i) => i)
    .filter((i) => !newMatchedSet.has(i));

  // Exact-match reordered words that LCS couldn't capture (order-preserving)
  const exactUsed = new Set<number>();
  for (const ni of newUnmatched) {
    for (const oi of oldUnmatched) {
      if (exactUsed.has(oi)) continue;
      if (token(newWordStrings[ni]!) === token(oldWordStrings[oi]!)) {
        newToOldWord.set(ni, oi);
        exactUsed.add(oi);
        break;
      }
    }
  }
  if (exactUsed.size > 0) {
    oldUnmatched = oldUnmatched.filter((i) => !exactUsed.has(i));
    newUnmatched = newUnmatched.filter((i) => !newToOldWord.has(i));
  }

  const morphPairs = new Map<number, number>();
  const usedOld = new Set<number>();

  // From the LCS alone: the exact-match pass reorders, so its pairs anchor nothing.
  const oldGaps = gapIndices(oldWordStrings.length, oldMatchedSet);
  const newGaps = gapIndices(newWordStrings.length, newMatchedSet);

  if (oldUnmatched.length * newUnmatched.length <= MAX_MORPH_PAIRINGS) {
    for (const ni of newUnmatched) {
      let bestOi = -1;
      let bestSim = MIN_SIMILARITY;

      for (const oi of oldUnmatched) {
        if (usedOld.has(oi)) continue;
        // A pairing that crosses a surviving word drags its characters the width of the value.
        if (oldGaps[oi] !== newGaps[ni]) continue;
        // Claimed and plain words pair freely; MIN_SIMILARITY keeps one off an unrelated word.
        const sim = pairAffinity(
          plugins,
          oldWordStrings[oi]!,
          newWordStrings[ni]!,
          fold,
        );
        if (sim > bestSim) {
          bestSim = sim;
          bestOi = oi;
        }
      }

      if (bestOi >= 0) {
        morphPairs.set(ni, bestOi);
        usedOld.add(bestOi);
      }
    }
  }

  // Keyed on what the word is becoming, not on what it was.
  // Where each word starts, old and new, in characters: how far a kept word would travel.
  const oldStarts: number[] = [];
  let at = 0;
  let inWord = false;
  for (const seg of oldSegments) {
    const separator = seg.string === "\u00A0" || seg.string === "\n";
    if (!separator && !inWord) oldStarts.push(at);
    inWord = !separator;
    at += seg.string.length;
  }
  at = 0;
  const newStarts = newWordStrings.map((word, ni) => {
    at += (newSeparators[ni] ?? (ni > 0 ? [" "] : [])).length;
    const start = at;
    at += word.length;
    return start;
  });

  const plans: WordPlan[] = newWordStrings.map((newWord, ni): WordPlan => {
    const lcsOi = newToOldWord.get(ni);
    const oi = lcsOi ?? morphPairs.get(ni);
    if (oi === undefined) return { mode: "fresh" };
    if (Math.abs(newStarts[ni]! - oldStarts[oi]!) > maxShift) {
      return { mode: "fresh", was: oi };
    }
    const plugin = claimOf(newWord);
    if (plugin) return { mode: "plugin", oi, plugin };
    return lcsOi !== undefined ? { mode: "reuse", oi } : { mode: "morph", oi };
  });

  // Meaningless once a value holds several figures.
  const cursorIndex =
    plans.filter((plan) => plan.mode === "plugin").length === 1
      ? options.cursorIndex
      : undefined;

  const alloc = createIdAllocator();

  // Reserved up front: an ID inherited later would otherwise go to an earlier segment.
  for (const plan of plans) {
    if (plan.mode === "fresh") {
      // The old word is leaving, so the new one must not take its boxes.
      if (plan.was !== undefined) {
        for (const seg of oldWords[plan.was]!.segments) alloc.reserve(seg.id);
      }
      continue;
    }
    const oldGroup = oldWords[plan.oi]!;
    // About to be cut into letters, which take their IDs as they're cut.
    if (plan.mode !== "reuse" && oldGroup.segments.length === 1) continue;
    for (const seg of oldGroup.segments) alloc.reserve(seg.id);
  }

  const splits = new Map<string, Segment[]>();
  // A word's letters can outlive it, so a word reborn under the same ID would cut letters that already exist.
  const held = new Set(oldSegments.map((seg) => seg.id));
  const cuts = new Map<number, Segment[]>();
  const cut = (oi: number) => {
    let letters = cuts.get(oi);
    if (!letters) {
      letters = splitIntoChars(oldWords[oi]!, splits, (base) =>
        alloc.take(base, held),
      );
      cuts.set(oi, letters);
    }
    return letters;
  };
  for (const plan of plans) if (plan.mode === "morph") cut(plan.oi);

  const segments: Segment[] = [];
  let charOffset = 0;

  // Includes the edges — segmentText keeps leading and trailing whitespace on first render.
  function pushSeparators(seps: string[]) {
    for (const sep of seps) {
      if (sep === "\n") {
        segments.push({
          id: alloc.take(`newline-${charOffset}`),
          string: "\n",
        });
      } else {
        segments.push({
          id: alloc.take(`space-${charOffset}`),
          string: "\u00A0",
        });
      }
      charOffset++;
    }
  }

  for (let ni = 0; ni < newWordStrings.length; ni++) {
    pushSeparators(newSeparators[ni] ?? (ni > 0 ? [" "] : []));

    const plan = plans[ni]!;
    const newWord = newWordStrings[ni]!;

    if (plan.mode === "reuse") {
      for (const seg of oldWords[plan.oi]!.segments) segments.push(seg);
    } else if (plan.mode === "plugin") {
      const oldGroup = oldWords[plan.oi]!;

      segments.push(
        ...plan.plugin.segment!(newWord, {
          locale,
          previous: oldGroup.segments,
          split: () => cut(plan.oi),
          cursor:
            cursorIndex === undefined ? undefined : cursorIndex - charOffset,
          id: pluginIds(plan.plugin, alloc),
        }),
      );
    } else if (plan.mode === "morph") {
      const oldGroup = oldWords[plan.oi]!;
      const oldWord = oldGroup.word;
      const oldCharSegs = cut(plan.oi);

      const oldChars = oldWord.split("");
      const newChars = newWord.split("");
      const [oldCharLcs, newCharLcs] = lcsIndices(
        oldChars.map(fold ?? same),
        newChars.map(fold ?? same),
      );

      const newCharToOldSeg = new Map<number, Segment>();
      for (let k = 0; k < newCharLcs.length; k++) {
        const oldSeg = oldCharSegs[oldCharLcs[k]!];
        if (oldSeg) {
          newCharToOldSeg.set(newCharLcs[k]!, oldSeg);
        }
      }

      for (let ci = 0; ci < newChars.length; ci++) {
        if (newCharToOldSeg.has(ci)) {
          const oldSeg = newCharToOldSeg.get(ci)!;
          segments.push({ id: oldSeg.id, string: newChars[ci]! });
        } else {
          segments.push({
            id: alloc.take(`${newWord}~${ci}`),
            string: newChars[ci]!,
          });
        }
      }
    } else if (claimOf(newWord)) {
      const plugin = claimOf(newWord)!;
      segments.push(
        ...plugin.segment!(newWord, {
          locale,
          split: () => [],
          id: pluginIds(plugin, alloc),
        }),
      );
    } else {
      if (letters) {
        graphemes(newWord, locale).forEach((char, ci) =>
          segments.push({ id: alloc.take(`${newWord}~${ci}`), string: char }),
        );
      } else {
        segments.push({ id: alloc.take(newWord), string: newWord });
      }
    }

    charOffset += newWord.length;
  }

  pushSeparators(trailingSeparators);

  return { segments, splits };
}

export type ClaimContext = { locale: Intl.LocalesArgument };

export type WholeContext = ClaimContext & {
  /** The value's segments as they were, before this change. */
  previous: Segment[];
  /** Pass a base for a derived ID, omit it for a fresh one. */
  id(base?: string): string;
};

export type SegmentContext = ClaimContext & {
  /** The old word this one was paired with, as rendered. Absent for a fresh word. */
  previous?: Segment[];
  /** `previous` cut to one segment per character; the engine splits those boxes in the DOM. */
  split(): Segment[];
  /** Pass a base for a derived ID, omit it for a fresh one. */
  id(base?: string): string;
  /** Caret position within this word, when the value has a single claimed word. */
  cursor?: number;
};

export type MotionContext<State> = {
  /** From the box's `data-morph-kind`; `"text"` for plain text. */
  kind: string;
  /** The inner box for a slot, else the box itself. */
  mover: HTMLElement;
  delta: { x: number; y: number };
  /** Where the box and mover were when this morph interrupted them. */
  from?: AnimationState;
  moverFrom?: AnimationState;
  /** `clear` is how far a slot's inner box travels to leave its mask: the line, and the mask's reach past it. */
  line: { height: number; clear: number };
  state: State;
  duration: number;
  ease: string;
  /**
   * `element.animate`, picking up where an interrupted morph left `element`: what it was
   * running is cancelled, and it starts from where it was on screen. Animate the box or
   * mover through it and a hook is smooth under interruption with nothing more to do.
   */
  animate(
    element: HTMLElement,
    keyframes: Keyframe[] | PropertyIndexedKeyframes,
    options?: KeyframeAnimationOptions,
  ): Animation;
  /** Aborts when a later morph interrupts this one, or the instance is torn down. */
  signal: AbortSignal;
  /** This box's place, in reading order, among the boxes on its side: arriving, staying or leaving. */
  index: number;
  /** How many boxes arrive and leave in this morph. */
  arriving: number;
  leaving: number;
  /** What this box read before the morph; a staying box can change its text. */
  was?: string;
  /** The leaving box this one takes the place of, between the same unchanged neighbours. */
  replaces?: HTMLElement;
  /** The arriving box that takes this one's place. */
  replacedBy?: HTMLElement;
  /** Set for a decoration when the box moves inside a run, as one shape with the rest of it: `index` and the counts are then the run's. */
  run?: boolean;
};

/** What the engine waits on before the morph completes; an exit's box is removed once it settles. */
export type Motion = Animation[] | Promise<unknown> | void;

export type Hooks<State> = {
  enter(box: HTMLElement, ctx: MotionContext<State>): Motion;
  /** Not called for a box that neither moved nor changed its text: its running motion carries on. */
  persist(box: HTMLElement, ctx: MotionContext<State>): Motion;
  exit(box: HTMLElement, ctx: MotionContext<State>): Motion;
};

export type HookSet<State> = Partial<Hooks<State>>;

export type RunContext<State> = {
  /** Each box's rect on screen, read by the engine: a run's shape is a read, and hooks only write. */
  rects: DOMRect[];
  /** Where each box was when this morph interrupted it. */
  from: (AnimationState | undefined)[];
  /** `clear` is how far a slot's inner box travels to leave its mask: the line, and the mask's reach past it. */
  line: { height: number; clear: number };
  state: State;
  duration: number;
  ease: string;
  /**
   * `element.animate`, picking up where an interrupted morph left `element`: what it was
   * running is cancelled, and it starts from where it was on screen. Animate the box or
   * mover through it and a hook is smooth under interruption with nothing more to do.
   */
  animate(
    element: HTMLElement,
    keyframes: Keyframe[] | PropertyIndexedKeyframes,
    options?: KeyframeAnimationOptions,
  ): Animation;
  signal: AbortSignal;
};

export type RunHooks<State> = {
  /** Every box in `run` is entering, or every one leaving, with no survivor between. Claimed with no hook for `side`, the run goes back to its boxes' own hooks. */
  claim(run: Segment[], side: "enter" | "exit"): boolean;
  enter?(boxes: HTMLElement[], ctx: RunContext<State>): Motion;
  exit?(boxes: HTMLElement[], ctx: RunContext<State>): Motion;
};

export type KindSpec<State> = HookSet<State> & {
  /** An outer box for FLIP, masked to its line, and an inner one for the plugin's own motion. */
  slot?: boolean;
  /** Glyphs a slot of this kind holds, so its mask reaches far enough for them; by default, figures. */
  ink?: string;
};

export type MorphPlugin<State = unknown> = {
  /** Namespaces the plugin's IDs and tokens; no NULL. */
  name: string;
  /** Serialisable options; a wrapper recreates the morph when it changes. */
  key?: string;
  /** Letters that fold to the same key match, and keep their box: `(c) => c.toLowerCase()` ignores case. */
  fold?(char: string): string;
  /** Values to morph through on the way, each `at` ms from the change; the last should be `to`. */
  tween?(
    from: string,
    to: string,
    ctx: { duration: number },
  ): { value: string; at: number }[] | null;
  /** Cuts the whole value itself, in place of the word-by-word diff. Return null to leave it to the diff. */
  whole?(value: string, ctx: WholeContext): Segment[] | null;
  /** Keeps `value` in boxes at rest, rather than plain text, for a plugin that styles or moves them there. */
  boxes?(value: string): boolean;
  /** How long leaving text keeps its place in the line, as a multiple of the duration, before it goes. */
  linger?: number;
  /** The farthest, in characters, a word moves and stays the same word; further, it leaves and arrives. */
  maxShift?: number;
  /** The morph's ease when the author doesn't choose one. */
  ease?: string | SpringParams;
  /** Draws plain text a box per letter rather than per word, so every letter moves on its own. */
  letters?: boolean;
  /** Whether a value could hold a word this plugin claims. Gates the diff's fast path, and `read` for a plugin that moves only its own kinds. */
  touches?(value: string): boolean;
  claim?(word: string, ctx: ClaimContext): boolean;
  segment?(word: string, ctx: SegmentContext): Segment[];
  /** LCS identity; words with the same token pair positionally. */
  token?(word: string): string;
  /** 0–1, or null to defer to character similarity. Asked of every pair, claimed or not. */
  affinity?(from: string, to: string): number | null;
  /** Once per morph, before anything changes; `change` is the text on screen and the text it becomes. */
  read?(
    root: HTMLElement,
    style: CSSStyleDeclaration,
    change: { from: string; to: string },
  ): State;
  /** Before the "before" measure, so both FLIP measures see it. */
  prepare?(root: HTMLElement, state: State): void;
  teardown?(root: HTMLElement): void;
  css?: string;
  /** Initial state, for a morph where `read` was skipped. */
  idle?: State;
  kinds?: Record<string, KindSpec<State>>;
  /** Moves a wholly replaced run as one shape, in place of its boxes' own hooks. */
  runs?: RunHooks<State>;
  /** Hooks for kinds this plugin doesn't own: `"text"` for plain text, or another plugin's. `slot` on `"text"` masks plain text as a kind's own slot is masked. */
  animate?: Record<
    string,
    HookSet<State> & Pick<KindSpec<State>, "slot" | "ink">
  >;
  /** Hooks that run alongside whichever moves a box, for a kind or `"*"` for every kind. */
  decorate?: Record<string, Partial<Hooks<State>>>;
};

// A plugin's State is private to it, so the engine holds them all as unknown.
export type AnyPlugin = MorphPlugin<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// `\u0000p` is off text IDs by the NULL, and off `\u0000l` (ligatures) and `\u0000n` (bare `segmentNumber`) by the `p`.
const PREFIX = "\u0000p";
const counters = new Map<string, number>();

/** IDs for one plugin within one segmentation; `alloc` is that segmentation's allocator. */
export function pluginIds(plugin: AnyPlugin, alloc: IdAllocator) {
  const prefix = `${PREFIX}${plugin.name}\u0000`;
  return (base?: string): string => {
    if (base === undefined) {
      // Climbs for good, so it can't meet an ID a box still carries from an earlier morph.
      const n = counters.get(plugin.name) ?? 0;
      counters.set(plugin.name, n + 1);
      return alloc.take(`${prefix}${n}`);
    }
    return alloc.take(`${prefix}${base.replaceAll("\u0000", "")}`);
  };
}

export function claimant(
  plugins: readonly AnyPlugin[],
  word: string,
  ctx: ClaimContext,
): AnyPlugin | undefined {
  return plugins.find((plugin) => plugin.segment && plugin.claim?.(word, ctx));
}

/** Kind to the plugin that emits it. */
export function kindOwners(plugins: readonly AnyPlugin[]) {
  const owners = new Map<string, AnyPlugin>();
  for (const plugin of plugins) {
    for (const kind of Object.keys(plugin.kinds ?? {}))
      owners.set(kind, plugin);
  }
  return owners;
}

export const FADE = {
  name: "fade",
  animate: {
    text: {
      enter: (box, { delta, from, duration, ease }) =>
        animateEnterOrPersist(box, {
          deltaX: delta.x,
          deltaY: delta.y,
          isNew: true,
          previous: from,
          duration,
          ease,
        }),
      exit: (box, { delta, duration, ease }) =>
        animateExit(box, { dx: delta.x, dy: delta.y, duration, ease }),
    },
  },
} satisfies MorphPlugin;

/** Text fades in where it lands and fades out where it leaves, sliding with its neighbours. */
export const fade = () => FADE;

export const GROUPS = {
  name: "groups",
  runs: {
    claim: (run) => run.length >= GROUP_MIN,
    enter: animateGroupEnter,
    exit: animateGroupExit,
  },
} satisfies MorphPlugin;

/** A long run of text replaced whole recedes and arrives as one shape, rather than letter by letter. */
export const groups = () => GROUPS;

/** Fills in kinds an older segmentation of the same word lacked, or another plugin gave it. */
function asNumberSegments(segments: Segment[]): NumberSegment[] {
  return segments.map((seg) => ({
    ...seg,
    kind:
      seg.kind === "digit" || seg.kind === "symbol"
        ? seg.kind
        : classifyKind(seg.string),
  }));
}

const slot: KindSpec<unknown> = {
  slot: true,
  enter: animateNumberEnter,
  persist: animateNumberPersist,
  exit: animateNumberExit,
};

export const NUMBERS = {
  name: "numbers",
  touches: hasDigit,
  claim: isNumericWord,
  segment: (word, ctx) =>
    ctx.previous
      ? segmentNumber(
          word,
          asNumberSegments(ctx.split()),
          ctx.cursor,
          decimalSeparator(ctx.locale),
          () => ctx.id(),
        )
      : segmentNumber(word, undefined, undefined, undefined, () => ctx.id()),
  // Numbers share too few characters to pair with each other, so they all collapse to one token.
  token: () => "#",
  // A matching numeric skeleton beats shared characters.
  affinity: (a, b) =>
    (hasDigit(a) || hasDigit(b)) && numericSkeleton(a) === numericSkeleton(b)
      ? 1
      : null,
  kinds: { digit: slot, symbol: slot },
} satisfies MorphPlugin;

/** Figures morph digit by digit, each digit sliding in its own slot, the way the value went. */
export const numbers = () => NUMBERS;

const SMALL = "0.95";

// The `scale` property, not an additive `transform`: it rides on whatever moves the box, and Chrome can't composite an additive animation, so text redrawn each frame squishes.
export const SCALE = {
  name: "scale",
  decorate: {
    text: {
      // A run that moves as one shape scales as one already.
      enter: (box, { duration, ease, run }) =>
        run
          ? undefined
          : [
              box.animate([{ scale: SMALL }, { scale: "1" }], {
                duration,
                easing: ease,
                fill: ARRIVE,
              }),
            ],
      exit: (box, { duration, ease, run }) =>
        run
          ? undefined
          : [
              box.animate(
                { scale: SMALL, offset: 1 },
                { duration, easing: ease, fill: "both" },
              ),
            ],
    },
  },
} satisfies MorphPlugin;

/** Text grows a little as it arrives and shrinks a little as it leaves, alongside whatever moves it. */
export const scale = () => SCALE;


const CLASSIC_PLUGIN = {
  ...NUMBERS,
  ...GROUPS,
  name: "classic",
  // The fade as plain text's own kind, not `animate`: a plugin spread over this keeps whichever hooks it doesn't set.
  kinds: { ...NUMBERS.kinds, text: FADE.animate.text },
} satisfies MorphPlugin;

/** The default look as one plugin: numbers, grouped replacements and a fade. Spread it into yours to build on it. */
export const classic = () => CLASSIC_PLUGIN;

// Built once: every instance without `plugins` shares it, so wrappers see the same set each render.
export const CLASSIC: readonly MorphPlugin[] = [CLASSIC_PLUGIN];

// Critically damped: letters overshooting their place drew a visible snap as they came to rest.
const SPRING = { stiffness: 265, damping: 32.6 };

export type BlurOptions = {
  /** Blur on arrival and exit, as a CSS length. */
  amount?: string;
  /** How far a letter rises, as a CSS length. */
  rise?: string;
  /** Delay between letters, as a share of the duration. */
  stagger?: number;
};

/** Letter by letter, text rises into focus and blurs away upwards. */
export function blur({
  amount = "0.1em",
  rise = "0.35em",
  stagger = 0.15,
}: BlurOptions = {}): MorphPlugin {
  const filter = `blur(${amount})`;
  // Spread over at most 30% of the duration, however many letters move on that side.
  const delay = (index: number, count: number, duration: number) =>
    index * Math.min(stagger, 0.3 / Math.max(1, count - 1)) * duration;
  // No scale or rotate: Chrome draws a letter that does either from a bitmap until it rests, then sharpens it.
  const away = (x: number, y: number, side: "+" | "-") =>
    `translate(${x}px, calc(${y}px ${side} ${rise}))`;

  return {
    ...classic(),
    name: "blur",
    key: `${amount}\u0000${rise}\u0000${stagger}`,
    ease: SPRING,
    letters: true,
    // A word that would slide across the line blurs out and back in where it lands instead.
    maxShift: 3,
    // Taken from group replacement, so a long replaced run still goes letter by letter.
    runs: { claim: () => true },
    animate: {
      text: {
        enter: (
          box,
          { delta, from, duration, ease, index, arriving, animate },
        ) => [
          animate(
            box,
            [
              {
                // Straight up into its own place, not in from beside it; only an interrupted one carries on from where it was.
                transform: away(from?.tx ?? 0, delta.y + (from?.ty ?? 0), "+"),
                filter,
                opacity: 0,
              },
              { transform: "none", filter: "none", opacity: 1 },
            ],
            {
              duration,
              delay: delay(index, arriving, duration),
              easing: ease,
              fill: "backwards",
            },
          ),
        ],
        exit: (box, { delta, duration, ease, index, leaving, animate }) => [
          animate(
            box,
            {
              // Straight up from where it was: it doesn't drift sideways as the line closes up.
              transform: away(0, delta.y, "-"),
              filter,
              opacity: 0,
              offset: 1,
            },
            {
              duration,
              delay: delay(index, leaving, duration),
              easing: ease,
              fill: "both",
            },
          ),
        ],
      },
    },
  };
}
