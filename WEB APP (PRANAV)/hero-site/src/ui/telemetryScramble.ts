const DEFAULT_DURATION_MS = 380;
const GLYPH_STEP_MS = 32;
const MOBILE_MAX_WIDTH_PX = 960;
const NBSP = "\u00A0";

// Width-matched glyph pools keep advance widths stable in proportional Archivo
// while digits stay strictly within 0-9 for zero-shift `font-variant-numeric: tabular-nums`.
const DIGIT_GLYPHS = "0123456789";
const UPPER_WIDE_GLYPHS = "MW";
// Keep capital "I" stationary (returns null) so narrow-letter scrambles never jitter against J/L.
const UPPER_NARROW_GLYPHS = "JL";
const UPPER_ROUND_GLYPHS = "CDGOQ";
const UPPER_COMPACT_GLYPHS = "BEFPRST";
const UPPER_STANDARD_GLYPHS = "AHKNUVXYZ";
const LOWER_WIDE_GLYPHS = "mw";
const LOWER_ULTRA_NARROW_GLYPHS = "ijl";
const LOWER_NARROW_GLYPHS = "frt";
const LOWER_ROUND_GLYPHS = "aceosz";
const LOWER_STANDARD_GLYPHS = "bdghknpquvxy";

const HAS_DIGIT_RE = /\d/;

// Ordered longest-first inside each family so multi-character units match completely.
const SPACED_UNIT_PATTERN =
  "Mbps|kbps|bps|GHz|MHz|kHz|Hz|mAh|Ah|mWh|Wh|rad\\/s|deg\\/s|km\\/h|cm\\/s|mm\\/s|m\\/s|kg·cm|kg·m|N·m|ms|µs|μs|us|ns|cm|mm|km|kg|mV|mW|mA|dBm|dB|fps|baud|rpm|RPM|GiB|MiB|KiB|GB|MB|KB|px|in|ft|lbs|lb|oz|m|g|V|W|A|s";
const TIGHT_UNIT_PATTERN =
  "Mbps|kbps|bps|GHz|MHz|kHz|Hz|mAh|Ah|mWh|Wh|rad\\/s|deg\\/s|km\\/h|cm\\/s|mm\\/s|m\\/s|kg·cm|kg·m|N·m|ms|µs|μs|us|ns|cm|mm|km|kg|mV|mW|mA|dBm|dB|fps|baud|rpm|RPM|GiB|MiB|KiB|GB|MB|KB|px|m|g|V|W|A|s";

const TIGHT_DEGREE_OR_PCT_RE = /(\d)[ \t\u00A0]+(°[CFK]?|%)/g;
// Lookahead keeps chained dimensions like `1 × 2 × 3` from skipping the second `×`.
const DIMENSION_TIMES_RE = /(\d)[ \t]+×[ \t]+(?=\d)/g;
const MULTIPLIER_NBSP_RE = /(\d×)[ \t]+(?=\d|[A-Za-zØ])/g;

// Lazy-compiled RegExps keep module load zero-allocation on mobile/touch cold boot.
let unitWithSpaceRe: RegExp | null = null;
let lockedUnitSuffixRe: RegExp | null = null;

function getUnitWithSpaceRe(): RegExp {
  if (unitWithSpaceRe === null) {
    unitWithSpaceRe = new RegExp(
      `(\\d)[ \\t]+(${SPACED_UNIT_PATTERN})(?![A-Za-z])`,
      "g",
    );
  }
  return unitWithSpaceRe;
}

function getLockedUnitSuffixRe(): RegExp {
  if (lockedUnitSuffixRe === null) {
    // Matches unit suffixes attached to numbers (with NBSP, degree symbol, or tight)
    // so unit letters never scramble into different-width glyphs and never budge horizontally.
    lockedUnitSuffixRe = new RegExp(
      `(?<=\\d)(?:°[CFK]?|\\u00A0(?:${SPACED_UNIT_PATTERN})(?![A-Za-z])|(?:${TIGHT_UNIT_PATTERN})(?![A-Za-z]))`,
      "g",
    );
  }
  return lockedUnitSuffixRe;
}

const NOOP = (): void => {};

interface ActiveScramble {
  el: HTMLElement;
  targetText: string;
  chars: string[];
  output: string[];
  scramblableIndices: Uint16Array | Uint32Array;
  scramblablePools: string[];
  durationMs: number;
  baseSeed: number;
  startTime: number;
  lastGlyphBucket: number;
  lastResolvedCount: number;
  lastRenderedText: string;
  listIndex: number;
  cancelled: boolean;
}

// Lazy-allocated WeakMap avoids even the WeakMap allocation on mobile/touch & reduced-motion cold boot.
let activeScrambles: WeakMap<HTMLElement, ActiveScramble> | null = null;
// Dense active array iterated backwards for O(1) swap-remove and zero per-frame allocations.
const activeList: ActiveScramble[] = [];

// Single shared requestAnimationFrame scheduler across all concurrent telemetry scrambles.
let sharedRafId = 0;
let guardsAttached = false;
let reducedMotionQuery: MediaQueryList | null = null;
let cachedReducedMotion = false;
let detachmentObserver: MutationObserver | null = null;

/**
 * Normalizes numeric telemetry strings so values and units stay bound with
 * non-breaking spaces (`~18\u00A0ms`, `42\u00A0cm`, `4×\u00A034\u00A0g`) and
 * tight symbols (`482°C`, `96.4%`, `14×14″`).
 */
export function normalizeTelemetrySpacing(text: string): string {
  if (!text || !HAS_DIGIT_RE.test(text)) return text;
  return text
    .replace(TIGHT_DEGREE_OR_PCT_RE, "$1$2")
    .replace(getUnitWithSpaceRe(), `$1${NBSP}$2`)
    .replace(DIMENSION_TIMES_RE, `$1${NBSP}×${NBSP}`)
    .replace(MULTIPLIER_NBSP_RE, `$1${NBSP}`);
}

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" &&
    (document.visibilityState === "hidden" || document.hidden === true)
  );
}

function writeElementText(el: HTMLElement, text: string): void {
  const first = el.firstChild;
  if (
    first !== null &&
    first !== undefined &&
    first.nodeType === 3 &&
    first === el.lastChild
  ) {
    const textNode = first as Text;
    if (textNode.data !== text) {
      textNode.data = text;
    }
  } else if (el.textContent !== text) {
    el.textContent = text;
  }
}

function isElementHidden(el: HTMLElement): boolean {
  if (el.hidden === true) return true;
  if (
    typeof el.getAttribute === "function" &&
    el.getAttribute("aria-hidden") === "true"
  ) {
    return true;
  }
  if (
    el.style &&
    (el.style.display === "none" || el.style.visibility === "hidden")
  ) {
    return true;
  }
  if (
    typeof el.closest === "function" &&
    el.closest('[hidden], [inert], [aria-hidden="true"]') !== null
  ) {
    return true;
  }
  return false;
}

function ensureTabularNums(el: HTMLElement, text: string): void {
  if (!el.style) return;
  if (el.style.fontVariantNumeric === "tabular-nums") return;
  if (!HAS_DIGIT_RE.test(text) && !HAS_DIGIT_RE.test(el.textContent ?? "")) {
    return;
  }
  const current = (el.style.fontVariantNumeric ?? "").trim();
  const cleaned = current
    .replace(/\bproportional-nums\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "normal") {
    el.style.fontVariantNumeric = "tabular-nums";
  } else if (!/\btabular-nums\b/.test(cleaned)) {
    el.style.fontVariantNumeric = `${cleaned} tabular-nums`;
  } else if (cleaned !== current) {
    el.style.fontVariantNumeric = cleaned;
  }
}

function safeMatchMediaMatches(query: string): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  try {
    return window.matchMedia(query).matches;
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  if (reducedMotionQuery !== null) {
    cachedReducedMotion = reducedMotionQuery.matches;
    return cachedReducedMotion;
  }
  if (cachedReducedMotion) return true;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

/**
 * Returns true on mobile/narrow viewports, coarse-pointer / non-hover touch
 * devices, touch-only devices, SSR, or `prefers-reduced-motion: reduce` so
 * scrambleText snaps directly with zero allocations, listeners, or rAF.
 */
function shouldSkipScrambleAnimation(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.requestAnimationFrame !== "function"
  ) {
    return true;
  }
  // Zero-allocation fast bail on mobile/narrow viewports before any matchMedia calls.
  if (
    typeof window.innerWidth === "number" &&
    window.innerWidth > 0 &&
    window.innerWidth <= MOBILE_MAX_WIDTH_PX
  ) {
    return true;
  }
  if (prefersReducedMotion()) {
    return true;
  }
  if (
    safeMatchMediaMatches("(pointer: coarse)") ||
    safeMatchMediaMatches("(hover: none)")
  ) {
    return true;
  }
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.maxTouchPoints === "number" &&
    navigator.maxTouchPoints > 0 &&
    !safeMatchMediaMatches("(pointer: fine)")
  ) {
    return true;
  }
  return false;
}

function hasElementRemovalOrHiddenMutation(records: MutationRecord[]): boolean {
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (record.type === "attributes") {
      return true;
    }
    const removed = record.removedNodes;
    for (let j = 0; j < removed.length; j += 1) {
      const nodeType = removed[j].nodeType;
      // Ignore pure Text node swaps produced by fallback textContent updates.
      if (nodeType === 1 || nodeType === 11) {
        return true;
      }
    }
  }
  return false;
}

function pruneDetachedOrHiddenScrambles(records: MutationRecord[]): void {
  if (activeList.length === 0 || !hasElementRemovalOrHiddenMutation(records)) {
    return;
  }
  for (let i = activeList.length - 1; i >= 0; i -= 1) {
    const entry = activeList[i];
    if (!entry.el.isConnected) {
      unlinkEntry(entry);
    } else if (isElementHidden(entry.el)) {
      unlinkEntry(entry);
      if (entry.lastRenderedText !== entry.targetText) {
        entry.lastRenderedText = entry.targetText;
        writeElementText(entry.el, entry.targetText);
      }
    }
  }
  if (activeList.length === 0) {
    detachGlobalGuardsIfIdle();
  }
}

function stopScheduler(): void {
  if (
    sharedRafId !== 0 &&
    typeof window !== "undefined" &&
    typeof window.cancelAnimationFrame === "function"
  ) {
    window.cancelAnimationFrame(sharedRafId);
  }
  sharedRafId = 0;
}

function scheduleTick(): void {
  if (
    sharedRafId !== 0 ||
    activeList.length === 0 ||
    typeof window === "undefined" ||
    typeof window.requestAnimationFrame !== "function"
  ) {
    return;
  }
  if (isDocumentHidden() || shouldSkipScrambleAnimation()) {
    cancelAllScrambles(true);
    return;
  }
  sharedRafId = window.requestAnimationFrame(tickScheduler);
}

function detachGlobalGuardsIfIdle(): void {
  if (activeList.length > 0) return;
  stopScheduler();
  if (!guardsAttached) return;
  guardsAttached = false;
  if (typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    document.removeEventListener("freeze", handlePageHide);
  }
  if (typeof window !== "undefined") {
    window.removeEventListener("pagehide", handlePageHide);
  }
  if (detachmentObserver !== null) {
    detachmentObserver.disconnect();
    detachmentObserver = null;
  }
  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.removeEventListener === "function") {
      reducedMotionQuery.removeEventListener(
        "change",
        handleReducedMotionChange,
      );
    } else if (typeof reducedMotionQuery.removeListener === "function") {
      reducedMotionQuery.removeListener(handleReducedMotionChange);
    }
    reducedMotionQuery = null;
  }
  cachedReducedMotion = false;
}

function handleVisibilityChange(): void {
  if (isDocumentHidden()) {
    cancelAllScrambles(true);
  }
}

function handleReducedMotionChange(event: MediaQueryListEvent): void {
  cachedReducedMotion = event.matches;
  if (event.matches) {
    cancelAllScrambles(true);
  }
}

function handlePageHide(): void {
  cancelAllScrambles(true);
}

function attachGlobalGuards(): void {
  if (guardsAttached || activeList.length === 0) return;
  guardsAttached = true;
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("freeze", handlePageHide);
    if (typeof MutationObserver === "function") {
      const observeRoot = document.documentElement ?? document.body;
      if (observeRoot && typeof observeRoot.nodeType === "number") {
        try {
          detachmentObserver = new MutationObserver(
            pruneDetachedOrHiddenScrambles,
          );
          detachmentObserver.observe(observeRoot, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["hidden", "inert", "aria-hidden"],
          });
        } catch {
          detachmentObserver = null;
        }
      }
    }
  }
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", handlePageHide);
    if (typeof window.matchMedia === "function") {
      try {
        reducedMotionQuery = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        );
        cachedReducedMotion = reducedMotionQuery.matches;
      } catch {
        reducedMotionQuery = null;
        cachedReducedMotion = true;
      }
    } else {
      cachedReducedMotion = true;
    }
  }
  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", handleReducedMotionChange);
    } else if (typeof reducedMotionQuery.addListener === "function") {
      reducedMotionQuery.addListener(handleReducedMotionChange);
    }
  }
}

function unlinkEntry(entry: ActiveScramble): void {
  entry.cancelled = true;
  if (activeScrambles !== null && activeScrambles.get(entry.el) === entry) {
    activeScrambles.delete(entry.el);
  }
  const idx = entry.listIndex;
  if (idx >= 0) {
    const lastIdx = activeList.length - 1;
    if (idx !== lastIdx) {
      const moved = activeList[lastIdx];
      activeList[idx] = moved;
      moved.listIndex = idx;
    }
    activeList.pop();
    entry.listIndex = -1;
  }
}

function removeEntry(entry: ActiveScramble): void {
  unlinkEntry(entry);
  detachGlobalGuardsIfIdle();
}

function resolveGlyphPool(sourceChar: string): string | null {
  if (sourceChar.length !== 1) return null;
  const code = sourceChar.charCodeAt(0);
  if (code >= 48 && code <= 57) {
    return DIGIT_GLYPHS;
  }
  if (code >= 65 && code <= 90) {
    if (sourceChar === "I") return null;
    if (UPPER_WIDE_GLYPHS.includes(sourceChar)) return UPPER_WIDE_GLYPHS;
    if (UPPER_NARROW_GLYPHS.includes(sourceChar)) return UPPER_NARROW_GLYPHS;
    if (UPPER_ROUND_GLYPHS.includes(sourceChar)) return UPPER_ROUND_GLYPHS;
    if (UPPER_COMPACT_GLYPHS.includes(sourceChar)) return UPPER_COMPACT_GLYPHS;
    return UPPER_STANDARD_GLYPHS;
  }
  if (code >= 97 && code <= 122) {
    if (LOWER_WIDE_GLYPHS.includes(sourceChar)) return LOWER_WIDE_GLYPHS;
    if (LOWER_ULTRA_NARROW_GLYPHS.includes(sourceChar)) {
      return LOWER_ULTRA_NARROW_GLYPHS;
    }
    if (LOWER_NARROW_GLYPHS.includes(sourceChar)) return LOWER_NARROW_GLYPHS;
    if (LOWER_ROUND_GLYPHS.includes(sourceChar)) return LOWER_ROUND_GLYPHS;
    return LOWER_STANDARD_GLYPHS;
  }
  return null;
}

function buildLockedUnitMask(text: string, chars: string[]): Uint8Array | null {
  if (!HAS_DIGIT_RE.test(text)) return null;

  const lockedUnitRe = getLockedUnitSuffixRe();
  lockedUnitRe.lastIndex = 0;
  let match = lockedUnitRe.exec(text);
  if (match === null) return null;

  const mask = new Uint8Array(chars.length);
  const isBmp = chars.length === text.length;
  let utf16ToCp: Map<number, number> | null = null;

  if (!isBmp) {
    // Map UTF-16 index -> code-point index only when astral surrogate pairs exist.
    utf16ToCp = new Map<number, number>();
    let offset = 0;
    for (let cpIdx = 0; cpIdx < chars.length; cpIdx += 1) {
      utf16ToCp.set(offset, cpIdx);
      offset += chars[cpIdx].length;
    }
  }

  while (match !== null) {
    const startOffset = match.index;
    const endOffset = startOffset + match[0].length;
    if (isBmp) {
      for (let pos = startOffset; pos < endOffset; pos += 1) {
        mask[pos] = 1;
      }
    } else if (utf16ToCp !== null) {
      for (let pos = startOffset; pos < endOffset; pos += 1) {
        const cpIdx = utf16ToCp.get(pos);
        if (cpIdx !== undefined) {
          mask[cpIdx] = 1;
        }
      }
    }
    match = lockedUnitRe.exec(text);
  }

  return mask;
}

function stepEntry(entry: ActiveScramble, safeNow: number): void {
  if (
    entry.cancelled ||
    activeScrambles === null ||
    activeScrambles.get(entry.el) !== entry
  ) {
    unlinkEntry(entry);
    return;
  }

  // Stop immediately if the element has been unmounted from the DOM
  if (!entry.el.isConnected) {
    unlinkEntry(entry);
    return;
  }

  // Stop immediately and commit settled text if the element or an ancestor becomes hidden
  if (isElementHidden(entry.el)) {
    unlinkEntry(entry);
    if (entry.lastRenderedText !== entry.targetText) {
      entry.lastRenderedText = entry.targetText;
      writeElementText(entry.el, entry.targetText);
    }
    return;
  }

  if (entry.startTime < 0) {
    entry.startTime = safeNow;
  }

  const elapsed = safeNow > entry.startTime ? safeNow - entry.startTime : 0;
  const linearProgress = elapsed >= entry.durationMs ? 1 : elapsed / entry.durationMs;

  if (linearProgress >= 1) {
    unlinkEntry(entry);
    if (entry.lastRenderedText !== entry.targetText) {
      entry.lastRenderedText = entry.targetText;
      writeElementText(entry.el, entry.targetText);
    }
    return;
  }

  // Smooth cubic ease-out decode frontier (zero Math.pow overhead)
  const inv = 1 - linearProgress;
  const eased = 1 - inv * inv * inv;
  const scramblableIndices = entry.scramblableIndices;
  const scramblableCount = scramblableIndices.length;
  const resolvedCount = (eased * scramblableCount) | 0;

  if (resolvedCount >= scramblableCount) {
    unlinkEntry(entry);
    if (entry.lastRenderedText !== entry.targetText) {
      entry.lastRenderedText = entry.targetText;
      writeElementText(entry.el, entry.targetText);
    }
    return;
  }

  const glyphBucket = (elapsed / GLYPH_STEP_MS) | 0;
  if (
    resolvedCount === entry.lastResolvedCount &&
    glyphBucket === entry.lastGlyphBucket
  ) {
    return;
  }

  const prevResolved = entry.lastResolvedCount > 0 ? entry.lastResolvedCount : 0;
  entry.lastResolvedCount = resolvedCount;
  entry.lastGlyphBucket = glyphBucket;

  const output = entry.output;
  const chars = entry.chars;
  const pools = entry.scramblablePools;
  const baseSeed = entry.baseSeed;
  const bucketMul = glyphBucket + 17;

  // Restore only newly settled characters since the previous step
  for (let k = prevResolved; k < resolvedCount; k += 1) {
    const charIdx = scramblableIndices[k];
    output[charIdx] = chars[charIdx];
  }

  // Scramble remaining unsettled characters from pre-resolved width-matched pools
  for (let k = resolvedCount; k < scramblableCount; k += 1) {
    const charIdx = scramblableIndices[k];
    const pool = pools[k];
    const hash =
      Math.imul(baseSeed ^ Math.imul(k + 1, 2654435761), bucketMul) >>> 0;
    output[charIdx] = pool[hash % pool.length];
  }

  const rendered = output.join("");
  if (rendered !== entry.lastRenderedText) {
    entry.lastRenderedText = rendered;
    writeElementText(entry.el, rendered);
  }
}

function tickScheduler(now: number): void {
  sharedRafId = 0;
  if (activeList.length === 0) {
    detachGlobalGuardsIfIdle();
    return;
  }

  // Complete immediately if the tab is hidden, reduced motion was enabled, or mobile/touch is active
  if (isDocumentHidden() || shouldSkipScrambleAnimation()) {
    cancelAllScrambles(true);
    return;
  }

  const safeNow = Number.isFinite(now)
    ? now
    : typeof performance !== "undefined"
      ? performance.now()
      : Date.now();

  // Reverse traversal with O(1) swap-remove inside stepEntry: zero allocations per frame.
  for (let i = activeList.length - 1; i >= 0; i -= 1) {
    if (i < activeList.length) {
      stepEntry(activeList[i], safeNow);
    }
  }

  if (activeList.length > 0) {
    scheduleTick();
  } else {
    detachGlobalGuardsIfIdle();
  }
}

/**
 * Returns the number of currently active telemetry scramble entries.
 */
export function getActiveScrambleCount(): number {
  return activeList.length;
}

/**
 * Returns true while the shared requestAnimationFrame scheduler has a pending frame.
 */
export function isScrambleSchedulerRunning(): boolean {
  return sharedRafId !== 0;
}

/**
 * Cancels any in-flight telemetry scramble animation on the given element.
 * When `commitFinalText` is true, a connected element immediately receives its target text.
 */
export function cancelScramble(el: HTMLElement, commitFinalText = false): void {
  if (activeList.length === 0 || activeScrambles === null) return;
  const active = activeScrambles.get(el);
  if (!active) return;
  removeEntry(active);
  if (commitFinalText && active.el.isConnected) {
    if (active.lastRenderedText !== active.targetText) {
      active.lastRenderedText = active.targetText;
      writeElementText(active.el, active.targetText);
    }
  }
}

/**
 * Cancels every in-flight telemetry scramble animation across the document.
 * When `commitFinalText` is true, connected elements immediately receive their target text.
 */
export function cancelAllScrambles(commitFinalText = false): void {
  if (activeList.length === 0 && sharedRafId === 0 && !guardsAttached) {
    return;
  }
  stopScheduler();
  while (activeList.length > 0) {
    const entry = activeList.pop()!;
    entry.listIndex = -1;
    entry.cancelled = true;
    if (activeScrambles !== null && activeScrambles.get(entry.el) === entry) {
      activeScrambles.delete(entry.el);
    }
    if (commitFinalText && entry.el.isConnected) {
      if (entry.lastRenderedText !== entry.targetText) {
        entry.lastRenderedText = entry.targetText;
        writeElementText(entry.el, entry.targetText);
      }
    }
  }
  detachGlobalGuardsIfIdle();
}

/**
 * Disposes all active telemetry scramble animations, cancels the shared rAF loop,
 * and detaches global visibility/reduced-motion listeners immediately.
 */
export function disposeScrambles(commitFinalText = false): void {
  cancelAllScrambles(commitFinalText);
}

/**
 * Updates a live telemetry element directly with normalized non-breaking units,
 * enforced `font-variant-numeric: tabular-nums`, and in-place Text-node mutation
 * so rapid numeric telemetry ticks (temperature, confidence, latency, standoff)
 * update with zero horizontal jitter and zero DOM node churn.
 *
 * @returns true if the element's text content changed.
 */
export function setTabularText(el: HTMLElement, targetText: string): boolean {
  if (activeList.length > 0) {
    cancelScramble(el);
  }
  const normalizedTarget = normalizeTelemetrySpacing(targetText);
  ensureTabularNums(el, normalizedTarget);
  if (el.textContent === normalizedTarget) {
    return false;
  }
  writeElementText(el, normalizedTarget);
  return true;
}

function createEntryCancelHandle(
  el: HTMLElement,
  entry: ActiveScramble,
): () => void {
  return () => {
    if (entry.cancelled) return;
    if (activeScrambles !== null && activeScrambles.get(el) === entry) {
      removeEntry(entry);
    } else {
      unlinkEntry(entry);
      detachGlobalGuardsIfIdle();
    }
  };
}

/**
 * Zero-reflow character-decode transition driven by a single shared RAF scheduler.
 * Keeps tabular numbers and units (`~18\u00A0ms`, `482°C`, `96.4%`, `42\u00A0cm`, `14×14″`)
 * rock-steady with non-breaking spaces and locked unit suffixes.
 * Snaps instantaneously with zero allocations, listeners, or rAF on mobile/touch/coarse-pointer
 * devices, under `prefers-reduced-motion: reduce`, when `document.hidden` is true, or when
 * the target element is hidden/disconnected.
 *
 * @returns A cancel function that aborts the animation and leaves the element untouched.
 */
export function scrambleText(
  el: HTMLElement,
  targetText: string,
  durationMs = DEFAULT_DURATION_MS,
): () => void {
  const normalizedTarget = normalizeTelemetrySpacing(targetText);
  ensureTabularNums(el, normalizedTarget);

  const shouldSnap =
    shouldSkipScrambleAnimation() ||
    isDocumentHidden() ||
    !el.isConnected ||
    isElementHidden(el) ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    normalizedTarget.length === 0;

  if (activeList.length > 0 && activeScrambles !== null) {
    const existing = activeScrambles.get(el);
    if (existing && !existing.cancelled) {
      // Avoid restarting an in-flight scramble for the exact same target text (eliminates
      // repeated-render numeral jitter) unless the caller/environment now requires snapping.
      if (existing.targetText === normalizedTarget && !shouldSnap) {
        return createEntryCancelHandle(el, existing);
      }
      removeEntry(existing);
    }
  }

  if (el.textContent === normalizedTarget) {
    return NOOP;
  }

  if (shouldSnap) {
    writeElementText(el, normalizedTarget);
    return NOOP;
  }

  const chars = Array.from(normalizedTarget);
  const totalLen = chars.length;
  const lockedMask = buildLockedUnitMask(normalizedTarget, chars);

  // Pre-resolve scramblable indices and width-matched glyph pools once upfront
  // so every animation tick executes with zero per-frame allocations.
  const indexBuffer: number[] = [];
  const scramblablePools: string[] = [];
  for (let i = 0; i < totalLen; i += 1) {
    if (lockedMask !== null && lockedMask[i] === 1) continue;
    const pool = resolveGlyphPool(chars[i]);
    if (pool !== null) {
      indexBuffer.push(i);
      scramblablePools.push(pool);
    }
  }

  if (indexBuffer.length === 0) {
    writeElementText(el, normalizedTarget);
    return NOOP;
  }

  const scramblableIndices =
    totalLen <= 0xffff
      ? Uint16Array.from(indexBuffer)
      : Uint32Array.from(indexBuffer);

  const output = chars.slice();
  const baseSeed = (Math.random() * 0x7fffffff) | 0;

  const entry: ActiveScramble = {
    el,
    targetText: normalizedTarget,
    chars,
    output,
    scramblableIndices,
    scramblablePools,
    durationMs,
    baseSeed,
    startTime: -1,
    lastGlyphBucket: -1,
    lastResolvedCount: -1,
    lastRenderedText: el.textContent ?? "",
    listIndex: activeList.length,
    cancelled: false,
  };

  if (activeScrambles === null) {
    activeScrambles = new WeakMap<HTMLElement, ActiveScramble>();
  }
  activeScrambles.set(el, entry);
  activeList.push(entry);
  attachGlobalGuards();
  scheduleTick();

  if (entry.cancelled) {
    return NOOP;
  }

  return createEntryCancelHandle(el, entry);
}
