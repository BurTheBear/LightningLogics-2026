import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROBOT_COMPONENTS } from "../src/data/components.ts";

const ROOT_DIR = fileURLToPath(new URL("..", import.meta.url));
const MAIN_TS_PATH = path.join(ROOT_DIR, "src", "main.ts");
const EXPERIENCE_TS_PATH = path.join(ROOT_DIR, "src", "scene", "PyroBotExperience.ts");
const BUILD_ROBOT_TS_PATH = path.join(ROOT_DIR, "src", "scene", "buildRobot.ts");
const SPEC_DRAWER_TS_PATH = path.join(ROOT_DIR, "src", "ui", "specDrawer.ts");
const MOTION_SYSTEM_TS_PATH = path.join(ROOT_DIR, "src", "motion", "motionSystem.ts");
const OVERLAYS_MOBILE_CSS_PATH = path.join(ROOT_DIR, "src", "styles", "overlays-mobile.css");
const CHAPTERS_CSS_PATH = path.join(ROOT_DIR, "src", "styles", "chapters.css");
const LUXURY_CURSOR_TS_PATH = path.join(ROOT_DIR, "src", "ui", "luxuryCursor.ts");
const INDEX_HTML_PATH = path.join(ROOT_DIR, "index.html");

function readUtf8(filePath: string): string {
  return readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

interface CssRuleWithMedia {
  mediaStack: string[];
  selector: string;
  body: string;
}

function extractCssRulesWithMedia(css: string): CssRuleWithMedia[] {
  const rules: CssRuleWithMedia[] = [];
  let i = 0;

  function parseChunk(endIndex: number, mediaStack: string[]): void {
    while (i < endIndex) {
      while (i < endIndex && /\s/.test(css[i])) i += 1;
      if (i >= endIndex) break;

      const headerStart = i;
      let quote: string | null = null;
      while (i < endIndex) {
        const ch = css[i];
        if (quote) {
          if (ch === "\\" && i + 1 < endIndex) {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          i += 1;
          continue;
        }
        if (ch === ";" || ch === "{") break;
        i += 1;
      }

      if (i >= endIndex) break;
      const header = css.slice(headerStart, i).trim();
      if (css[i] === ";") {
        i += 1;
        continue;
      }

      const bodyStart = i + 1;
      let depth = 1;
      i += 1;
      quote = null;
      while (i < endIndex && depth > 0) {
        const ch = css[i];
        if (quote) {
          if (ch === "\\" && i + 1 < endIndex) {
            i += 2;
            continue;
          }
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === "{") {
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
        }
        i += 1;
      }
      const bodyEnd = i - 1;

      if (/^@media\b/i.test(header)) {
        const saved = i;
        i = bodyStart;
        parseChunk(bodyEnd, [...mediaStack, header]);
        i = saved;
      } else if (/^@(?:supports|layer|container|document)\b/i.test(header)) {
        const saved = i;
        i = bodyStart;
        parseChunk(bodyEnd, mediaStack);
        i = saved;
      } else if (!header.startsWith("@")) {
        rules.push({ mediaStack, selector: header, body: css.slice(bodyStart, bodyEnd) });
      }
    }
  }

  parseChunk(css.length, []);
  return rules;
}

/**
 * Strips JS/TS comments while preserving single-quoted, double-quoted, and
 * template string literals so URLs like "https://..." are never corrupted.
 */
function stripTsComments(source: string): string {
  let out = "";
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < len) {
        const c = source[i];
        out += c;
        if (c === "\\" && i + 1 < len) {
          out += source[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === quote) break;
      }
      continue;
    }

    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && source[i] !== "\n") i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      i += 2;
      while (i + 1 < len && !(source[i] === "*" && source[i + 1] === "/")) {
        i += 1;
      }
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Extracts a brace-balanced block starting at the opening '{' index.
 */
function extractBalancedBlock(source: string, openBraceIndex: number): string {
  assert.equal(source[openBraceIndex], "{", "Expected opening brace at start index");
  let depth = 1;
  let i = openBraceIndex + 1;
  const len = source.length;

  while (i < len && depth > 0) {
    const ch = source[i];
    if (ch === "'" || ch === '"' || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < len) {
        if (source[i] === "\\" && i + 1 < len) {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    i += 1;
  }

  assert.equal(depth, 0, "Unbalanced braces while extracting code block");
  return source.slice(openBraceIndex, i);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Finds the body of a named function / arrow function / class method in comment-stripped TS source.
 * Uses paren-balanced scanning so callback parameter types like `(cb: (pct: number) => void)` never break matching.
 */
function findFunctionBody(source: string, name: string): string | null {
  const escaped = escapeRegExp(name);

  function findOpenBraceAfterParams(openParenIdx: number, isArrow: boolean): number {
    if (source[openParenIdx] !== "(") return -1;
    let depth = 1;
    let i = openParenIdx + 1;
    while (i < source.length && depth > 0) {
      const ch = source[i];
      if (ch === "'" || ch === '"' || ch === "`") {
        const quote = ch;
        i += 1;
        while (i < source.length) {
          if (source[i] === "\\" && i + 1 < source.length) {
            i += 2;
            continue;
          }
          if (source[i] === quote) {
            i += 1;
            break;
          }
          i += 1;
        }
        continue;
      }
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      i += 1;
    }
    if (depth !== 0) return -1;

    if (isArrow) {
      // Skip optional return type annotation until '=>'
      const arrowIdx = source.indexOf("=>", i);
      if (arrowIdx === -1 || arrowIdx - i > 200) return -1;
      let j = arrowIdx + 2;
      while (j < source.length && /\s/.test(source[j])) j += 1;
      return source[j] === "{" ? j : -1;
    }

    // Regular function or class method: skip optional ': ReturnType' up to '{'
    let j = i;
    while (j < source.length && j - i < 240) {
      const ch = source[j];
      if (ch === "{") return j;
      if (ch === ";") return -1;
      j += 1;
    }
    return -1;
  }

  const headerPatterns: Array<{ re: RegExp; isArrow: boolean }> = [
    { re: new RegExp(`\\b(?:const|let)\\s+${escaped}\\s*=\\s*(?:async\\s*)?\\(`, "g"), isArrow: true },
    { re: new RegExp(`\\b(?:async\\s+)?function\\s+${escaped}\\s*(?:<[^>]*>)?\\s*\\(`, "g"), isArrow: false },
    {
      re: new RegExp(
        `(?:^|[;}\\n])\\s*(?:(?:public|private|protected|override|static)\\s+)*(?:async\\s+)?${escaped}\\s*(?:<[^>]*>)?\\s*\\(`,
        "g",
      ),
      isArrow: false,
    },
  ];

  for (const { re, isArrow } of headerPatterns) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(source)) !== null) {
      const openParenIdx = match.index + match[0].lastIndexOf("(");
      const openBraceIdx = findOpenBraceAfterParams(openParenIdx, isArrow);
      if (openBraceIdx !== -1) {
        return extractBalancedBlock(source, openBraceIdx);
      }
    }
  }
  return null;
}

/**
 * Expands up to `maxDepth` levels of local helper calls within `source` so tests
 * remain resilient when cleanup logic is refactored into a shared local helper.
 */
function expandLocalHelpers(
  source: string,
  snippet: string,
  maxDepth = 3,
  bestDepth = new Map<string, number>(),
): string {
  if (maxDepth <= 0) return snippet;

  let combined = snippet;
  const callRe = /\b([a-zA-Z_$][\w$]*)\s*\(/g;
  const ignore = new Set([
    "if",
    "for",
    "while",
    "switch",
    "catch",
    "return",
    "function",
    "typeof",
    "Boolean",
    "String",
    "Number",
    "Array",
    "Object",
    "Promise",
    "Math",
  ]);

  let match: RegExpExecArray | null;
  while ((match = callRe.exec(snippet)) !== null) {
    const fnName = match[1];
    if (ignore.has(fnName) || (bestDepth.get(fnName) ?? 0) >= maxDepth) continue;

    // Skip method calls like experience.foo() — only follow local module helpers
    const precedingChar = match.index > 0 ? snippet[match.index - 1] : "";
    if (precedingChar === ".") continue;

    bestDepth.set(fnName, maxDepth);
    const body = findFunctionBody(source, fnName);
    if (body) {
      combined += `\n/* helper:${fnName} */\n${expandLocalHelpers(source, body, maxDepth - 1, bestDepth)}`;
    }
  }

  return combined;
}

function assertFullHoverResetContract(
  label: string,
  expandedCode: string,
): void {
  // 1. pinnedChipId must be cleared (directly or via setPinnedComponent(null))
  const clearsPinnedChip =
    /\bpinnedChipId\s*=\s*null\b/.test(expandedCode) ||
    /\bsetPinnedComponent\s*\(\s*null\s*\)/.test(expandedCode);
  assert.ok(
    clearsPinnedChip,
    `${label} must clear pinnedChipId (set pinnedChipId = null or call setPinnedComponent(null))`,
  );

  // 2. calloutPinnedId must be cleared
  assert.match(
    expandedCode,
    /\bcalloutPinnedId\s*=\s*null\b/,
    `${label} must clear calloutPinnedId = null`,
  );

  // 3. calloutHovered must be reset to false
  assert.match(
    expandedCode,
    /\bcalloutHovered\s*=\s*false\b/,
    `${label} must reset calloutHovered = false`,
  );

  // 4. recentHoveredId must be cleared
  assert.match(
    expandedCode,
    /\brecentHoveredId\s*=\s*null\b/,
    `${label} must clear recentHoveredId = null`,
  );

  // 5. experience.setFocusedComponent(null) (or syncEffectiveFocus after clearing focus state)
  const clearsFocusedComponent =
    /\bsetFocusedComponent\s*\(\s*null\s*\)/.test(expandedCode) ||
    /\bsyncEffectiveFocus\s*\(\s*\)/.test(expandedCode);
  assert.ok(
    clearsFocusedComponent,
    `${label} must clear focused component via experience.setFocusedComponent(null) (or syncEffectiveFocus())`,
  );

  // 6. experience.clearHoverLock() must be called
  assert.match(
    expandedCode,
    /\bclearHoverLock\s*\(\s*\)/,
    `${label} must call experience.clearHoverLock() to release any 3D hover lock`,
  );
}

describe("Wheel hover -> click -> dismiss/close -> scroll state reset invariants", () => {
  const experienceSrc = stripTsComments(readUtf8(EXPERIENCE_TS_PATH));
  const mainSrc = stripTsComments(readUtf8(MAIN_TS_PATH));
  const specDrawerSrc = stripTsComments(readUtf8(SPEC_DRAWER_TS_PATH));

  it("1. PyroBotExperience exposes clearHoverLock() + setFocusedComponent(null) and resumes raycasting all 14 hitProxies once unlocked", () => {
    const setFocusedBody = findFunctionBody(experienceSrc, "setFocusedComponent");
    assert.ok(
      setFocusedBody,
      "PyroBotExperience.ts must expose public setFocusedComponent(id: string | null)",
    );
    assert.match(
      setFocusedBody,
      /\bthis\.forcedHoverId\s*=\s*id\b/,
      "setFocusedComponent(id) must update this.forcedHoverId",
    );
    assert.match(
      setFocusedBody,
      /\bthis\.pointerDirty\s*=\s*true\b/,
      "setFocusedComponent(id) must mark this.pointerDirty = true",
    );

    const clearHoverLockBody = findFunctionBody(experienceSrc, "clearHoverLock");
    assert.ok(
      clearHoverLockBody,
      "PyroBotExperience.ts must expose public clearHoverLock() per Shared Integration Contract #4 & #5",
    );
    assert.match(
      clearHoverLockBody,
      /\bthis\.forcedHoverId\s*=\s*null\b/,
      "clearHoverLock() must clear this.forcedHoverId = null",
    );
    assert.match(
      clearHoverLockBody,
      /\bthis\.hoveredId\s*=\s*null\b/,
      "clearHoverLock() must clear this.hoveredId = null",
    );
    assert.match(
      clearHoverLockBody,
      /\bthis\.cachedHoveredRig\s*=\s*null\b/,
      "clearHoverLock() must clear this.cachedHoveredRig = null",
    );
    assert.match(
      clearHoverLockBody,
      /\bthis\.pointerDirty\s*=\s*true\b/,
      "clearHoverLock() must mark this.pointerDirty = true so pointer hover immediately re-evaluates all 14 parts",
    );

    // Raycasting must fall through to hitProxies whenever forcedHoverId is null
    const raycastBody = findFunctionBody(experienceSrc, "updateRaycasting");
    assert.ok(raycastBody, "PyroBotExperience.ts must define updateRaycasting()");
    assert.match(
      raycastBody,
      /\blet\s+activeId\b[^=]*=\s*this\.forcedHoverId\b/,
      "updateRaycasting() must seed activeId from this.forcedHoverId",
    );
    assert.match(
      raycastBody,
      /\bif\s*\(\s*!activeId\b/,
      "updateRaycasting() must raycast robot hitProxies when forcedHoverId is cleared (null)",
    );
    assert.match(
      raycastBody,
      /\bintersectObjects\s*\(\s*this\.robot\.hitProxies\b/,
      "updateRaycasting() must intersect all 14 robot hitProxies when unlocked",
    );
  });

  it("2. Closing the spec drawer (closeSpecDrawer and specDrawer onClose) clears all hover/pin state and releases the 3D hover lock", () => {
    const closeDrawerBody = findFunctionBody(mainSrc, "closeSpecDrawer");
    if (!closeDrawerBody) {
      assert.fail("src/main.ts must define closeSpecDrawer()");
    }
    const expandedCloseDrawer = expandLocalHelpers(mainSrc, closeDrawerBody);
    assertFullHoverResetContract("closeSpecDrawer()", expandedCloseDrawer);

    // Also inspect the initSpecDrawer({ ... onClose ... }) callback which runs on X button and backdrop clicks
    const initSpecMatch = /\binitSpecDrawer\s*\(\s*\{/.exec(mainSrc);
    if (!initSpecMatch) {
      assert.fail("src/main.ts must wire initSpecDrawer({ ... })");
    }
    const optionsBlock = extractBalancedBlock(
      mainSrc,
      initSpecMatch.index + initSpecMatch[0].lastIndexOf("{"),
    );

    let onCloseExpr: string | null = null;
    const arrowOnClose = /\bonClose\s*:\s*\(\s*\)\s*=>\s*/.exec(optionsBlock);
    const methodOnClose = /\bonClose\s*\(\s*\)\s*\{/.exec(optionsBlock);
    const refOnClose = /\bonClose\s*:\s*([a-zA-Z_$][\w$]*)\b/.exec(optionsBlock);

    if (arrowOnClose) {
      const afterArrow = optionsBlock.slice(arrowOnClose.index + arrowOnClose[0].length);
      onCloseExpr = afterArrow.trimStart().startsWith("{")
        ? extractBalancedBlock(
            optionsBlock,
            arrowOnClose.index +
              arrowOnClose[0].length +
              (afterArrow.length - afterArrow.trimStart().length),
          )
        : afterArrow.split(/,\s*(?:\r?\n|$)/)[0];
    } else if (methodOnClose) {
      onCloseExpr = extractBalancedBlock(
        optionsBlock,
        methodOnClose.index + methodOnClose[0].lastIndexOf("{"),
      );
    } else if (refOnClose) {
      onCloseExpr = `${refOnClose[1]}()`;
    }

    if (!onCloseExpr) {
      assert.fail("initSpecDrawer options in src/main.ts must supply an onClose callback");
    }
    const expandedOnClose = expandLocalHelpers(mainSrc, onCloseExpr);
    assertFullHoverResetContract("specDrawer onClose callback", expandedOnClose);
  });

  it("3. Dismissing the component callout (dismissComponentCallout / X close button) clears all hover/pin state and releases the 3D hover lock", () => {
    const dismissBody = findFunctionBody(mainSrc, "dismissComponentCallout");
    if (!dismissBody) {
      assert.fail("src/main.ts must define dismissComponentCallout()");
    }
    const expandedDismiss = expandLocalHelpers(mainSrc, dismissBody);
    assertFullHoverResetContract("dismissComponentCallout()", expandedDismiss);

    // Verify callout X button delegates to dismissComponentCallout
    assert.match(
      mainSrc,
      /\bcalloutMobileCloseBtn\??\.addEventListener\s*\(\s*["']click["'][\s\S]{0,400}\bdismissComponentCallout\s*\(\s*\)/,
      "calloutMobileCloseBtn click handler must call dismissComponentCallout()",
    );
  });

  it("4. Scrolling across ANY chapter boundary clears pinned/locked hover state (never restricted only to leaving why-pyro)", () => {
    const updateChapterNavBody = findFunctionBody(mainSrc, "updateChapterNav");
    if (!updateChapterNavBody) {
      assert.fail("src/main.ts must define updateChapterNav(chapter)");
    }

    // Remove any branch gated exclusively on leaving "why-pyro" so we verify
    // that hover-lock cleanup runs unconditionally for ALL chapter transitions
    // (e.g. hovering/clicking wheels in Meet Pyro / What is Pyro / How It's Built and scrolling away).
    let strippedWhyOnly = updateChapterNavBody;
    const whyOnlyRe = /\bif\s*\([^)]*prevChapter\s*===\s*["']why-pyro["'][^)]*\)\s*\{/g;
    let match: RegExpExecArray | null;
    while ((match = whyOnlyRe.exec(strippedWhyOnly)) !== null) {
      const openIdx = match.index + match[0].lastIndexOf("{");
      const block = extractBalancedBlock(strippedWhyOnly, openIdx);
      strippedWhyOnly =
        strippedWhyOnly.slice(0, match.index) +
        strippedWhyOnly.slice(openIdx + block.length);
      whyOnlyRe.lastIndex = 0;
    }

    const expandedUnconditionalChapterChange = expandLocalHelpers(mainSrc, strippedWhyOnly);
    assertFullHoverResetContract(
      "updateChapterNav() unconditional chapter transition",
      expandedUnconditionalChapterChange,
    );
  });

  it("5. specDrawer.ts invokes options.onClose?.() on every close path (X button & backdrop) so main.ts always clears hover locks", () => {
    const closeFn = findFunctionBody(specDrawerSrc, "close");
    if (!closeFn) {
      assert.fail("src/ui/specDrawer.ts must define close()");
    }
    assert.match(
      closeFn,
      /\boptions\.onClose\?\.\(\s*\)/,
      "specDrawer close() must call options.onClose?.() so hover locks are cleared on X / backdrop / Escape close",
    );

    assert.match(
      specDrawerSrc,
      /\bcloseBtn\??\.addEventListener\s*\(\s*["']click["'][\s\S]{0,200}\bclose\s*\(\s*\)/,
      "specDrawer X button (#spec-drawer-close) must invoke close()",
    );

    const drawerClickMatch = /\bdrawer\??\.addEventListener\s*\(\s*["']click["']\s*,\s*\([^)]*\)\s*=>\s*\{/.exec(
      specDrawerSrc,
    );
    if (!drawerClickMatch) {
      assert.fail("specDrawer.ts must attach a backdrop click listener on drawer");
    }
    const drawerClickBody = extractBalancedBlock(
      specDrawerSrc,
      drawerClickMatch.index + drawerClickMatch[0].lastIndexOf("{"),
    );
    assert.match(
      drawerClickBody,
      /\bspec-drawer-backdrop\b/,
      "specDrawer backdrop click listener must match .spec-drawer-backdrop",
    );
    assert.match(
      drawerClickBody,
      /\bclose\s*\(\s*\)/,
      "specDrawer backdrop click must invoke close()",
    );
  });

  it("6. PyroBotExperience implements Shared Integration Contract #4 API and async shader compilation (SPEC §1.4)", () => {
    const requiredMethods = [
      "renderExternalFrame",
      "setExternalRenderLoop",
      "setStageVisible",
      "setFocusedComponent",
      "clearHoverLock",
      "setBootProgressCallback",
      "ensureSecondaryRigsBuilt",
      "disposeSecondaryRigs",
    ] as const;

    for (const method of requiredMethods) {
      assert.ok(
        findFunctionBody(experienceSrc, method) !== null,
        `PyroBotExperience.ts must expose ${method}() per Shared Integration Contract #4`,
      );
    }

    assert.match(
      experienceSrc,
      /\bcompileAsync\s*\(/,
      "PyroBotExperience.ts must use non-blocking renderer.compileAsync() (SPEC §1.4)",
    );
    assert.doesNotMatch(
      experienceSrc,
      /\bthis\.renderer\.compile\s*\(/,
      "PyroBotExperience.ts must not call blocking synchronous this.renderer.compile() (SPEC §1.4)",
    );
  });

  it("7. Wheel hover -> click -> X -> scroll dismissal works across Hero (meet-pyro), How It's Built (how-built), and Why Pyro (why-pyro)", () => {
    // 7a. clearComponentSelection() performs full reset + dismiss cooldown + active callout blur
    const clearSelectionBody = findFunctionBody(mainSrc, "clearComponentSelection");
    if (!clearSelectionBody) {
      assert.fail("src/main.ts must define clearComponentSelection()");
    }
    const expandedClearSelection = expandLocalHelpers(mainSrc, clearSelectionBody);
    assertFullHoverResetContract("clearComponentSelection()", expandedClearSelection);
    assert.match(
      expandedClearSelection,
      /\bwhyPillarHoveredComponentId\s*=\s*null\b/,
      "clearComponentSelection() must clear whyPillarHoveredComponentId = null",
    );
    assert.match(
      expandedClearSelection,
      /\bwhyPillarDroveFocus\s*=\s*false\b/,
      "clearComponentSelection() must reset whyPillarDroveFocus = false",
    );
    assert.match(
      expandedClearSelection,
      /\bpinnedAtScrollProgress\s*=\s*null\b/,
      "clearComponentSelection() must clear pinnedAtScrollProgress = null",
    );
    assert.match(
      expandedClearSelection,
      /\bcalloutDismissCooldownUntil\s*=\s*performance\.now\(\)\s*\+\s*CALLOUT_DISMISS_COOLDOWN_MS\b/,
      "clearComponentSelection() must arm calloutDismissCooldownUntil to block instant post-X re-pinning",
    );
    assert.match(
      expandedClearSelection,
      /\bdocument\.activeElement\.blur\s*\(\s*\)/,
      "clearComponentSelection() must blur active focus inside the callout when dismissing",
    );

    // 7b. Callout hover/focusin re-pinning is gated by canPinFromCalloutInteraction (dismiss cooldown + open specDrawer check)
    const canPinMatch = /\bconst\s+canPinFromCalloutInteraction\b[\s\S]{0,400};/.exec(mainSrc);
    if (!canPinMatch) {
      assert.fail("src/main.ts must define canPinFromCalloutInteraction guard on callout pointerenter/focusin");
    }
    assert.match(
      canPinMatch[0],
      /\bcalloutDismissCooldownUntil\b/,
      "canPinFromCalloutInteraction must enforce calloutDismissCooldownUntil",
    );
    assert.match(
      canPinMatch[0],
      /!\s*specDrawer\.isOpen\s*\(\s*\)/,
      "canPinFromCalloutInteraction must refuse re-pinning while specDrawer is open",
    );

    // 7c. Continuous scroll auto-clears any pinned part past SCROLL_PIN_CLEAR_DELTA across ALL chapters (Hero, How It's Built, Why Pyro)
    assert.match(
      mainSrc,
      /\bconst\s+SCROLL_PIN_CLEAR_DELTA\s*=\s*0\.0\d+/,
      "src/main.ts must define a small SCROLL_PIN_CLEAR_DELTA threshold for scroll dismissal",
    );
    assert.match(
      mainSrc,
      /Math\.abs\s*\(\s*progress\s*-\s*pinnedAtScrollProgress\s*\)\s*>=\s*SCROLL_PIN_CLEAR_DELTA[\s\S]{0,160}\bclearComponentSelection\s*\(/,
      "Lenis scroll handler must automatically clear pinned component selection once scroll advances past SCROLL_PIN_CLEAR_DELTA",
    );

    // 7d. Direct 3D canvas tap/click handles Hero (pin/unpin), How It's Built (openSpecDrawer), and Why Pyro (resetViewIfWhy)
    assert.match(
      mainSrc,
      /\blastChapter\s*===\s*["']how-built["'][\s\S]{0,120}\bopenSpecDrawer\s*\(\s*picked\s*\)/,
      "Direct 3D click in How It's Built must open Spec Drawer for the clicked part",
    );
    assert.match(
      mainSrc,
      /\bclearComponentSelection\s*\(\s*\{\s*resetViewIfWhy\s*:\s*true\s*\}\s*\)/,
      "Dismissing/unpinning in Why Pyro or clicking empty canvas must clear component selection with resetViewIfWhy: true",
    );

    // 7e. PyroBotExperience.setScrollProgress releases forcedHoverId when scrolling across chapter boundaries
    const setScrollBody = findFunctionBody(experienceSrc, "setScrollProgress");
    if (!setScrollBody) {
      assert.fail("PyroBotExperience.ts must define setScrollProgress()");
    }
    assert.match(
      setScrollBody,
      /\bthis\.forcedHoverId\s*!==\s*null[\s\S]{0,360}\bthis\.clearHoverLock\s*\(\s*\)/,
      "PyroBotExperience.setScrollProgress() must automatically call this.clearHoverLock() when scrolling away from a locked part",
    );
  });

  it("8. Mobile touch-end and chapter-transition pointerNDC resets prevent stale touch hover/callout persistence", () => {
    // 8a. clearHoverLock() must reset pointerActive and move pointerNDC offscreen (-99, -99)
    const clearHoverLockBody = findFunctionBody(experienceSrc, "clearHoverLock");
    if (!clearHoverLockBody) {
      assert.fail("PyroBotExperience.ts must define clearHoverLock()");
    }
    assert.match(
      clearHoverLockBody,
      /\bthis\.pointerActive\s*=\s*false\b/,
      "clearHoverLock() must set this.pointerActive = false so stale touch/pointer coordinates cannot immediately re-hover",
    );
    assert.match(
      clearHoverLockBody,
      /\bthis\.pointerNDC\.set\s*\(\s*-99\s*,\s*-99\s*\)/,
      "clearHoverLock() must move this.pointerNDC offscreen via set(-99, -99)",
    );

    // 8b. Touch-end / transient touch hover cleanup resets pointerNDC offscreen and clears unlocked hover state
    const clearTouchBody = findFunctionBody(experienceSrc, "clearTransientTouchHover");
    const onPointerUpBody = findFunctionBody(experienceSrc, "onPointerUp");
    const onPointerCancelBody = findFunctionBody(experienceSrc, "onPointerCancel");
    const onPointerLeaveBody = findFunctionBody(experienceSrc, "onPointerLeave");

    const touchResetCandidates = [
      clearTouchBody ?? "",
      onPointerUpBody ?? "",
      onPointerCancelBody ?? "",
    ].join("\n");

    assert.ok(
      clearTouchBody !== null ||
        /\bpointerType\s*===\s*["']touch["'][\s\S]{0,240}\bpointerNDC\.set\s*\(\s*-99\s*,\s*-99\s*\)/.test(
          touchResetCandidates,
        ),
      "PyroBotExperience.ts must implement touch pointerNDC offscreen reset (clearTransientTouchHover() or touch pointerup/pointercancel reset)",
    );

    assert.match(
      touchResetCandidates,
      /\bthis\.pointerNDC\.set\s*\(\s*-99\s*,\s*-99\s*\)/,
      "Touch hover reset must move this.pointerNDC offscreen via set(-99, -99)",
    );
    assert.match(
      touchResetCandidates,
      /\bthis\.pointerActive\s*=\s*false\b/,
      "Touch hover reset must deactivate this.pointerActive = false",
    );

    // 8c. setScrollProgress invokes touch hover reset on chapter transitions when last interaction was touch
    const setScrollBody = findFunctionBody(experienceSrc, "setScrollProgress");
    if (!setScrollBody) {
      assert.fail("PyroBotExperience.ts must define setScrollProgress()");
    }
    if (clearTouchBody !== null) {
      assert.match(
        setScrollBody,
        /\bthis\.clearTransientTouchHover\s*\(\s*\)/,
        "setScrollProgress() must invoke this.clearTransientTouchHover() when crossing chapters after touch input",
      );
    }

    // 8d. pointerleave always resets pointerActive = false and pointerNDC.set(-99, -99)
    assert.ok(onPointerLeaveBody, "PyroBotExperience.ts must define onPointerLeave handler");
    assert.match(
      onPointerLeaveBody!,
      /\bthis\.pointerActive\s*=\s*false\b/,
      "onPointerLeave must set this.pointerActive = false",
    );
    assert.match(
      onPointerLeaveBody!,
      /\bthis\.pointerNDC\.set\s*\(\s*-99\s*,\s*-99\s*\)/,
      "onPointerLeave must reset this.pointerNDC.set(-99, -99)",
    );
  });

  it("9. Spec Drawer close enforces return-focus safety (never re-focusing callout or part chips to re-lock hover)", () => {
    const eligibleBody = findFunctionBody(specDrawerSrc, "isEligibleReturnFocus");
    if (!eligibleBody) {
      assert.fail("src/ui/specDrawer.ts must define isEligibleReturnFocus()");
    }
    const expandedEligible = expandLocalHelpers(specDrawerSrc, eligibleBody);

    // Must reject disconnected nodes, body/html, drawer descendants, hidden/inert/disabled elements
    assert.match(
      expandedEligible,
      /!el\s*\|\|\s*!el\.isConnected/,
      "isEligibleReturnFocus() must reject null or disconnected DOM nodes",
    );
    assert.match(
      expandedEligible,
      /drawer\.contains\s*\(\s*el\s*\)/,
      "isEligibleReturnFocus() must never return focus inside the closing drawer",
    );
    assert.match(
      expandedEligible,
      /\[hidden\].*\[aria-hidden="true"\].*\[inert\]/,
      "isEligibleReturnFocus() must reject hidden, aria-hidden, and inert elements",
    );

    // Critical anti-re-lock guard: must refuse returning focus into #component-callout, .component-callout, or [data-component-id]
    const unsafeSelectorSource = `${specDrawerSrc}\n${expandedEligible}`;
    assert.match(
      unsafeSelectorSource,
      /#component-callout/,
      "Spec Drawer return-focus guard must exclude #component-callout",
    );
    assert.match(
      unsafeSelectorSource,
      /\.component-callout/,
      "Spec Drawer return-focus guard must exclude .component-callout",
    );
    assert.match(
      unsafeSelectorSource,
      /\[data-component-id\]/,
      "Spec Drawer return-focus guard must exclude [data-component-id] part chips",
    );

    // close() must blur active drawer/callout focus, invoke options.onClose?.(), and only focus eligible targets with preventScroll: true
    const closeBody = findFunctionBody(specDrawerSrc, "close");
    if (!closeBody) {
      assert.fail("src/ui/specDrawer.ts must define close()");
    }
    assert.match(
      closeBody,
      /\bactive\.blur\s*\(\s*\)/,
      "specDrawer close() must blur active focus inside drawer or callout",
    );
    assert.match(
      closeBody,
      /\breturnFocusEl\s*=\s*null\b/,
      "specDrawer close() must clear returnFocusEl before returning focus",
    );
    assert.match(
      closeBody,
      /\bif\s*\(\s*isEligibleReturnFocus\s*\(\s*focusTarget\s*,\s*drawer\s*\)\s*\)\s*\{[\s\S]{0,120}focusTarget\.focus\s*\(\s*\{\s*preventScroll\s*:\s*true\s*\}\s*\)/,
      "specDrawer close() must guard focus restoration with isEligibleReturnFocus() and preventScroll: true",
    );

    // main.ts must also guard external/attribute-driven Spec Drawer closes with a MutationObserver calling clearComponentSelection()
    assert.match(
      mainSrc,
      /new\s+MutationObserver[\s\S]{0,420}\bclearComponentSelection\s*\(\s*\)/,
      "src/main.ts must observe #spec-drawer hidden/aria-hidden transitions to guarantee clearComponentSelection() runs on every close",
    );
  });

  it("10. Mobile Why Pyro does not auto-lock component callouts on touch scroll and hides .callout-anchor under max-width: 960px", () => {
    // 10a. src/main.ts must define a touch/mobile interaction guard covering <= 960px and touch/coarse pointers
    assert.match(
      mainSrc,
      /\bconst\s+isTouchOrMobileInteraction\b[\s\S]{0,360}(?:viewportW\s*<=\s*960|window\.innerWidth\s*<=\s*960)[\s\S]{0,260}pointerType\s*===\s*["']touch["']/,
      "src/main.ts must define isTouchOrMobileInteraction guarding mobile viewports (<= 960px) and touch pointers",
    );

    // 10b. Why Pyro pillar hover/focus coupling must never auto-activate previews on touch/mobile scroll
    const whyCouplingBody = findFunctionBody(mainSrc, "wireWhyPillarHoverCoupling");
    if (!whyCouplingBody) {
      assert.fail("src/main.ts must define wireWhyPillarHoverCoupling()");
    }
    const activatePreviewBody = findFunctionBody(whyCouplingBody, "activatePillarPreview");
    if (!activatePreviewBody) {
      assert.fail("wireWhyPillarHoverCoupling() must define activatePillarPreview()");
    }
    assert.match(
      activatePreviewBody,
      /\bisTouchOrMobileInteraction\s*\(/,
      "activatePillarPreview() must return early on mobile/touch interactions so touch scrolling Why Pyro never auto-locks callouts",
    );
    assert.match(
      whyCouplingBody,
      /addEventListener\s*\(\s*["']pointerenter["'][\s\S]{0,220}\bisTouchOrMobileInteraction\s*\(\s*e\.pointerType\s*\)/,
      "Why Pyro pillar pointerenter listener must skip touch/mobile interactions",
    );
    assert.match(
      whyCouplingBody,
      /addEventListener\s*\(\s*["']focus["'][\s\S]{0,260}\bisTouchOrMobileInteraction\s*\(\s*\)/,
      "Why Pyro pillar focus listener must skip touch/mobile focus so mobile touch scroll never locks a callout",
    );

    // 10c. Desktop callout anchor dots are explicitly suppressed on mobile viewports in main.ts
    assert.match(
      mainSrc,
      /\bconst\s+showDesktopAnchor\s*=\s*!isMobile\s*&&\s*window\.innerWidth\s*>\s*960/,
      "src/main.ts must suppress desktop callout anchor dots whenever viewport is <= 960px",
    );
    assert.match(
      mainSrc,
      /\.callout-anchor/,
      "src/main.ts must manage .callout-anchor dot visibility alongside #hover-pin",
    );

    // 10d. overlays-mobile.css must hide .callout-anchor (and #hover-pin) under @media ... (max-width: 960px)
    const overlaysMobileCss = stripCssComments(readUtf8(OVERLAYS_MOBILE_CSS_PATH));
    const cssRules = extractCssRulesWithMedia(overlaysMobileCss);
    const mobile960AnchorRule = cssRules.find(
      (rule) =>
        rule.mediaStack.some((m) => /\bmax-width\s*:\s*960px\b/i.test(m)) &&
        rule.selector
          .split(",")
          .some((sel) => /\.callout-anchor\b/.test(sel.trim())) &&
        /\bdisplay\s*:\s*none\b/i.test(rule.body),
    );
    assert.ok(
      mobile960AnchorRule,
      "src/styles/overlays-mobile.css must hide .callout-anchor with display: none inside @media ... (max-width: 960px)",
    );
    assert.match(
      mobile960AnchorRule.selector,
      /#hover-pin\b/,
      "Mobile @media (max-width: 960px) rule hiding .callout-anchor should also hide #hover-pin",
    );
  });

  it("11. #btn-reset-view in overlays-mobile.css does not unconditionally override hidden state without .is-visible", () => {
    const overlaysMobileCss = stripCssComments(readUtf8(OVERLAYS_MOBILE_CSS_PATH));
    const cssRules = extractCssRulesWithMedia(overlaysMobileCss);

    const violations: string[] = [];
    let foundVisibleRule = false;
    let foundHiddenNotVisibleRule = false;

    for (const rule of cssRules) {
      const selectors = rule.selector.split(",").map((s) => s.trim());
      for (const sel of selectors) {
        if (!/#btn-reset-view\b/.test(sel)) continue;

        const isGatedByVisible = /#btn-reset-view\.is-visible\b/.test(sel);
        if (isGatedByVisible) {
          if (/\bdisplay\s*:\s*(?:inline-flex|flex)\b/i.test(rule.body)) {
            foundVisibleRule = true;
          }
          continue;
        }

        if (
          /#btn-reset-view:not\(\s*\.is-visible\s*\)/.test(sel) &&
          /\bvisibility\s*:\s*hidden\b/i.test(rule.body) &&
          /\bpointer-events\s*:\s*none\b/i.test(rule.body)
        ) {
          foundHiddenNotVisibleRule = true;
        }

        // Unconditional #btn-reset-view rules (without .is-visible) must never override [hidden] via display or visibility: visible
        if (
          /\bdisplay\s*:\s*(?:inline-flex|flex|block|inline-block|grid|inline-grid)\b/i.test(
            rule.body,
          )
        ) {
          violations.push(
            `Unconditional display override on "${sel}" (${rule.mediaStack.join(" > ") || "base"}): ${rule.body.trim()}`,
          );
        }
        if (/\bvisibility\s*:\s*visible\b/i.test(rule.body)) {
          violations.push(
            `Unconditional visibility: visible on "${sel}" (${rule.mediaStack.join(" > ") || "base"})`,
          );
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `src/styles/overlays-mobile.css must not force #btn-reset-view visible without .is-visible:\n${violations.join("\n")}`,
    );
    assert.ok(
      foundVisibleRule,
      "src/styles/overlays-mobile.css must enable display: inline-flex / flex specifically on #btn-reset-view.is-visible",
    );
    assert.ok(
      foundHiddenNotVisibleRule,
      "src/styles/overlays-mobile.css must keep #btn-reset-view:not(.is-visible) non-interactive and hidden",
    );
  });

  it("12. clearHoverLock() clears forced focus & hover state across Hero (meet-pyro), How It's Built (how-built), and Why Pyro (why-pyro)", () => {
    // 12a. main.ts clearHoverLock() clears all local selection/callout/pillar state and delegates to PyroBotExperience
    const mainClearBody = findFunctionBody(mainSrc, "clearHoverLock");
    if (!mainClearBody) {
      assert.fail("src/main.ts must define clearHoverLock()");
    }
    const expandedMainClear = expandLocalHelpers(mainSrc, mainClearBody);
    assertFullHoverResetContract("main.ts clearHoverLock()", expandedMainClear);
    assert.match(
      expandedMainClear,
      /\bwhyPillarHoveredComponentId\s*=\s*null\b/,
      "main.ts clearHoverLock() must clear whyPillarHoveredComponentId = null (Why Pyro)",
    );
    assert.match(
      expandedMainClear,
      /\bwhyPillarDroveFocus\s*=\s*false\b/,
      "main.ts clearHoverLock() must reset whyPillarDroveFocus = false (Why Pyro)",
    );
    assert.match(
      expandedMainClear,
      /\bhideDisassemblyPartPreview\s*\(\s*\)/,
      "main.ts clearHoverLock() must clear disassembly part preview (How It's Built)",
    );
    assert.match(
      expandedMainClear,
      /\bhideComponentCalloutElement\s*\(\s*\)/,
      "main.ts clearHoverLock() must hide #component-callout and anchor pin across all chapters",
    );

    // 12b. PyroBotExperience.clearHoverLock() clears forced focus, hover cache, pointerNDC, and telemetry hovered state
    const expClearBody = findFunctionBody(experienceSrc, "clearHoverLock");
    if (!expClearBody) {
      assert.fail("PyroBotExperience.ts must define clearHoverLock()");
    }
    assert.match(
      expClearBody,
      /\bthis\.forcedHoverId\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear this.forcedHoverId = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.hoveredId\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear this.hoveredId = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.cachedHoveredRig\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear this.cachedHoveredRig = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.pointerActive\s*=\s*false\b/,
      "PyroBotExperience.clearHoverLock() must reset this.pointerActive = false",
    );
    assert.match(
      expClearBody,
      /\bthis\.pointerNDC\.set\s*\(\s*-99\s*,\s*-99\s*\)/,
      "PyroBotExperience.clearHoverLock() must park this.pointerNDC offscreen at (-99, -99)",
    );
    assert.match(
      expClearBody,
      /\bthis\.pointerDirty\s*=\s*true\b/,
      "PyroBotExperience.clearHoverLock() must set this.pointerDirty = true",
    );
    assert.match(
      expClearBody,
      /\bthis\.telemetryState\.hovered\.component\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear this.telemetryState.hovered.component = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.telemetryState\.hovered\.visible\s*=\s*false\b/,
      "PyroBotExperience.clearHoverLock() must set this.telemetryState.hovered.visible = false",
    );

    // 12c. Hero (meet-pyro), How It's Built (how-built), and Why Pyro (why-pyro) transitions all clear hover lock
    for (const chapter of ["meet-pyro", "how-built", "why-pyro"] as const) {
      assert.match(
        mainSrc,
        new RegExp(`["']${chapter}["']`),
        `src/main.ts must handle chapter "${chapter}"`,
      );
    }
    const scrollToChapterBody = findFunctionBody(mainSrc, "scrollToChapter");
    if (!scrollToChapterBody) {
      assert.fail("src/main.ts must define scrollToChapter()");
    }
    assert.match(
      expandLocalHelpers(mainSrc, scrollToChapterBody),
      /\bclearHoverLock\s*\(/,
      "scrollToChapter() must clear hover lock when jumping between hero, build, and why-pyro",
    );
    const updateChapterNavBody = findFunctionBody(mainSrc, "updateChapterNav");
    if (!updateChapterNavBody) {
      assert.fail("src/main.ts must define updateChapterNav()");
    }
    assert.match(
      expandLocalHelpers(mainSrc, updateChapterNavBody),
      /\bclearHoverLock\s*\(/,
      "updateChapterNav() must invoke clearHoverLock() across chapter boundaries",
    );
  });

  it("13. Escape key and Spec Drawer open/close paths unconditionally release forcedHoverId & pinnedChipId without motion choreography re-locking", () => {
    const motionSrc = stripTsComments(readUtf8(MOTION_SYSTEM_TS_PATH));

    // 13a. Centralized Escape handler in main.ts must close Spec Drawer AND dismiss any pinned/hovered callout
    const escapeMatch = /\bif\s*\(\s*e\.key\s*===\s*["']Escape["']\s*\)\s*\{/.exec(mainSrc);
    if (!escapeMatch) {
      assert.fail('src/main.ts must define a global keydown Escape handler (if (e.key === "Escape"))');
    }
    const escapeBlock = extractBalancedBlock(
      mainSrc,
      escapeMatch.index + escapeMatch[0].lastIndexOf("{"),
    );

    assert.match(
      escapeBlock,
      /\bif\s*\(\s*specDrawer\.isOpen\s*\(\s*\)\s*\)\s*\{[\s\S]{0,160}\bcloseSpecDrawer\s*\(\s*\)/,
      "Escape keydown handler must call closeSpecDrawer() when Spec Drawer is open",
    );
    assert.match(
      escapeBlock,
      /\bpinnedChipId\s*!==\s*null[\s\S]{0,420}\bdismissComponentCallout\s*\(\s*\)/,
      "Escape keydown handler must call dismissComponentCallout() when a component (e.g. wheels) is pinned or hovered",
    );

    const expandedEscape = expandLocalHelpers(mainSrc, escapeBlock);
    assertFullHoverResetContract("Escape key dismissal path", expandedEscape);

    // 13b. Opening Spec Drawer clears any existing hover/pin lock BEFORE capturing returnFocusEl
    const openSpecBody = findFunctionBody(mainSrc, "openSpecDrawer");
    if (!openSpecBody) {
      assert.fail("src/main.ts must define openSpecDrawer()");
    }
    const clearIdx = openSpecBody.indexOf("clearComponentSelection(");
    const openIdx = openSpecBody.indexOf("specDrawer.open(");
    assert.ok(
      clearIdx !== -1 && openIdx !== -1 && clearIdx < openIdx,
      "openSpecDrawer() must call clearComponentSelection() before specDrawer.open() so no wheel hover lock leaks across open/close",
    );

    // 13c. motionSystem.ts passive dismiss listeners yield to X, Escape, and Spec Drawer close
    const manualDismissBody = findFunctionBody(motionSrc, "handleManualPartDismiss");
    if (!manualDismissBody) {
      assert.fail("src/motion/motionSystem.ts must define handleManualPartDismiss() so sequential part cards never fight manual X/Escape dismiss");
    }
    assert.match(
      manualDismissBody,
      /\bsuppressSequentialUntilScrub\s*=\s*true\b/,
      "handleManualPartDismiss() must set suppressSequentialUntilScrub = true",
    );
    assert.match(
      manualDismissBody,
      /\bclearSequentialPartFocus\s*\(/,
      "handleManualPartDismiss() must clear sequential part focus",
    );
    assert.match(
      motionSrc,
      /#callout-mobile-close[\s\S]{0,120}#spec-drawer-close[\s\S]{0,120}\.spec-drawer-backdrop[\s\S]{0,160}\bhandleManualPartDismiss\s*\(\s*\)/,
      "motionSystem.ts must listen passively for #callout-mobile-close, #spec-drawer-close, and .spec-drawer-backdrop clicks",
    );
    assert.match(
      motionSrc,
      /\bev\.key\s*===\s*["']Escape["'][\s\S]{0,120}\bhandleManualPartDismiss\s*\(\s*\)/,
      "motionSystem.ts must listen passively for Escape key to suppress sequential part cards",
    );
  });

  it("14. Slow and fast mouse scrolling (wheel notch, continuous Lenis/frame scroll, and chapter jumps) unconditionally release forcedHoverId & pinnedChipId across Hero/Build/Why", () => {
    // 14a. Mouse wheel handler clears pinned state even on small/slow scroll notches (deltaY > 6)
    const wheelBody = findFunctionBody(mainSrc, "onUserWheel");
    if (!wheelBody) {
      assert.fail("src/main.ts must define onUserWheel(e: WheelEvent)");
    }
    assert.match(
      wheelBody,
      /Math\.abs\s*\(\s*e\.deltaY\s*\)\s*>\s*([1-9]\d?)/,
      "onUserWheel() must detect slow and fast vertical wheel deltas",
    );
    assert.match(
      wheelBody,
      /\bprogrammaticPinJumpUntil\s*=\s*0\b/,
      "onUserWheel() must cancel any in-flight programmaticPinJumpUntil when the user manually scrolls",
    );
    assertFullHoverResetContract("onUserWheel()", expandLocalHelpers(mainSrc, wheelBody));

    // 14b. SCROLL_PIN_CLEAR_DELTA must stay small (<= 0.05) so slow scrolling releases pins promptly
    const deltaMatch = /\bconst\s+SCROLL_PIN_CLEAR_DELTA\s*=\s*(0\.\d+)/.exec(mainSrc);
    assert.ok(deltaMatch, "src/main.ts must declare numeric SCROLL_PIN_CLEAR_DELTA");
    const clearDelta = Number.parseFloat(deltaMatch[1]);
    assert.ok(
      Number.isFinite(clearDelta) && clearDelta > 0 && clearDelta <= 0.05,
      `SCROLL_PIN_CLEAR_DELTA must be in (0, 0.05] for responsive slow-scroll dismissal, got ${clearDelta}`,
    );

    // 14c. handleFrame() enforces scroll-delta pin auto-clear even on native/fast jumps outside Lenis
    const handleFrameBody = findFunctionBody(mainSrc, "handleFrame");
    if (!handleFrameBody) {
      assert.fail("src/main.ts must define handleFrame()");
    }
    assert.match(
      handleFrameBody,
      /Math\.abs\s*\(\s*t\.scrollProgress\s*-\s*pinnedAtScrollProgress\s*\)\s*>=\s*SCROLL_PIN_CLEAR_DELTA[\s\S]{0,160}\bclearHoverLock\s*\(\s*\{\s*resetViewIfWhy\s*:\s*lastChapter\s*===\s*["']why-pyro["']\s*\}\s*\)/,
      "handleFrame() must clear hover lock once scrollProgress advances past SCROLL_PIN_CLEAR_DELTA (with Why Pyro view reset)",
    );

    // 14d. PyroBotExperience.setScrollProgress() clears forcedHoverId on BOTH chapter change AND intra-chapter scroll > 0.08
    const setScrollBody = findFunctionBody(experienceSrc, "setScrollProgress");
    if (!setScrollBody) {
      assert.fail("PyroBotExperience.ts must define setScrollProgress()");
    }
    assert.match(
      setScrollBody,
      /\bnextChapter\s*!==\s*this\.resolveChapter\s*\(\s*this\.forcedHoverTargetScroll\s*\)[\s\S]{0,120}Math\.abs\s*\(\s*clamped\s*-\s*this\.forcedHoverTargetScroll\s*\)\s*>\s*0\.08[\s\S]{0,120}\bthis\.clearHoverLock\s*\(\s*\)/,
      "PyroBotExperience.setScrollProgress() must call clearHoverLock() on both chapter transitions and intra-chapter scroll > 0.08",
    );

    // 14e. PyroBotExperience smoothed update loop also clears forcedHoverId when smoothed scroll crosses chapters (fast scroll momentum)
    assert.match(
      experienceSrc,
      /\bif\s*\(\s*chapter\s*!==\s*this\.lastResolvedChapter\s*\)\s*\{[\s\S]{0,260}\bthis\.forcedHoverId\s*!==\s*null[\s\S]{0,160}\bthis\.clearHoverLock\s*\(\s*\)/,
      "PyroBotExperience smoothed scroll update must call this.clearHoverLock() whenever smoothed chapter crosses away from forcedHoverTargetScroll",
    );
  });

  it("15. Touch scrolling & dragging (slow touchmove and fast vertical swipe / touch-end) unconditionally release forcedHoverId & pinnedChipId without sticky touch hover", () => {
    // 15a. main.ts touchmove & touchend handlers release hover locks on touch drags across Hero, Build, and Why
    const touchMoveBody = findFunctionBody(mainSrc, "onUserTouchMove");
    const touchEndBody = findFunctionBody(mainSrc, "onUserTouchEnd");
    if (!touchMoveBody || !touchEndBody) {
      assert.fail("src/main.ts must define onUserTouchMove and onUserTouchEnd handlers");
    }
    const hypotMatch = /\bif\s*\(\s*Math\.hypot\s*\(\s*dx\s*,\s*dy\s*\)\s*>=\s*8\s*\)\s*\{/.exec(
      touchMoveBody,
    );
    if (!hypotMatch) {
      assert.fail("onUserTouchMove() must detect touch drags reaching >= 8px via Math.hypot(dx, dy) >= 8");
    }
    const touchDragBlock = extractBalancedBlock(
      touchMoveBody,
      hypotMatch.index + hypotMatch[0].lastIndexOf("{"),
    );
    assert.match(
      touchDragBlock,
      /\bclearHoverLock\s*\(\s*\)/,
      "onUserTouchMove() must call clearHoverLock() as soon as touch drag reaches >= 8px",
    );
    assert.match(
      touchEndBody,
      /\bif\s*\([\s\S]{0,140}\bdidDrag\b[\s\S]{0,140}\)\s*\{[\s\S]{0,100}\bclearHoverLock\s*\(\s*\)/,
      "onUserTouchEnd() must call clearHoverLock() after a touch drag finishes",
    );

    // Canvas pointerup on touch drags (moved >= 6) also releases hover locks
    assert.match(
      mainSrc,
      /\be\.pointerType\s*===\s*["']touch["'][\s\S]{0,160}\bclearHoverLock\s*\(\s*\)/,
      "Canvas pointerup handler must call clearHoverLock() after touch drags",
    );

    // 15b. PyroBotExperience pointermove NEVER latches pointerActive = true on touch & clears hover on vertical swipe
    const onPointerMoveBody = findFunctionBody(experienceSrc, "onPointerMove");
    if (!onPointerMoveBody) {
      assert.fail("PyroBotExperience.ts must define onPointerMove handler");
    }
    assert.match(
      onPointerMoveBody,
      /\bif\s*\(\s*e\.pointerType\s*===\s*["']touch["']\s*\)\s*\{[\s\S]{0,180}\bthis\.pointerActive\s*=\s*false[\s\S]{0,360}\bthis\.pointerNDC\.set\s*\(\s*-99\s*,\s*-99\s*\)/,
      "PyroBotExperience onPointerMove must never latch pointerActive on touch and must park pointerNDC at (-99, -99)",
    );
    assert.match(
      onPointerMoveBody,
      /\bthis\.touchDragGesture\s*===\s*["']vertical-scroll["'][\s\S]{0,160}\bthis\.clearTransientTouchHover\s*\(\s*\)/,
      "PyroBotExperience vertical touch swipe must invoke this.clearTransientTouchHover()",
    );

    // 15c. Touch pointerdown / pointerup / pointercancel all clear transient touch hover
    const onPointerDownBody = findFunctionBody(experienceSrc, "onPointerDown");
    if (!onPointerDownBody) {
      assert.fail("PyroBotExperience.ts must define onPointerDown handler");
    }
    assert.match(
      onPointerDownBody,
      /\be\.pointerType\s*===\s*["']touch["'][\s\S]{0,120}\bthis\.clearTransientTouchHover\s*\(\s*\)/,
      "PyroBotExperience onPointerDown must clear transient touch hover for touch pointers",
    );
  });

  it("16. After dismissing wheels (rubber-wheels) and scrolling, moving pointer onto any other of the 14 components immediately resumes live raycasting", () => {
    // 16a. Canonical wheel component ("rubber-wheels") exists alongside 13 distinct peer components (14 total)
    assert.equal(ROBOT_COMPONENTS.length, 14, "Expected 14 canonical robot components");
    assert.ok(
      ROBOT_COMPONENTS.some((c) => c.id === "rubber-wheels"),
      'ROBOT_COMPONENTS must contain canonical wheel component "rubber-wheels"',
    );
    const nonWheelComponents = ROBOT_COMPONENTS.filter((c) => c.id !== "rubber-wheels");
    assert.equal(nonWheelComponents.length, 13, "Expected 13 non-wheel sibling components to hover after dismissing wheels");

    // 16b. Post-dismiss cooldown in main.ts is strictly finite & short (<= 600ms) so subsequent hovers are never permanently blocked
    const cooldownMatch = /\bconst\s+CALLOUT_DISMISS_COOLDOWN_MS\s*=\s*(\d+)/.exec(mainSrc);
    assert.ok(cooldownMatch, "src/main.ts must declare CALLOUT_DISMISS_COOLDOWN_MS");
    const cooldownMs = Number.parseInt(cooldownMatch[1], 10);
    assert.ok(
      Number.isFinite(cooldownMs) && cooldownMs > 0 && cooldownMs <= 600,
      `CALLOUT_DISMISS_COOLDOWN_MS must be in (0, 600] ms so subsequent hovers resume immediately, got ${cooldownMs}ms`,
    );

    // 16c. PyroBotExperience.setFocusedComponent(null) delegates directly to clearHoverLock() and returns cleanly
    const setFocusedBody = findFunctionBody(experienceSrc, "setFocusedComponent");
    if (!setFocusedBody) {
      assert.fail("PyroBotExperience.ts must define setFocusedComponent()");
    }
    assert.match(
      setFocusedBody,
      /\bif\s*\(\s*id\s*===\s*null\s*\)\s*\{[\s\S]{0,100}\bthis\.clearHoverLock\s*\(\s*\)[\s\S]{0,60}\breturn\b/,
      "setFocusedComponent(null) must delegate to this.clearHoverLock() and return early",
    );

    // 16d. Next mouse pointermove after clearHoverLock() re-enables pointerActive & pointerDirty for immediate raycasting
    const onPointerMoveBody = findFunctionBody(experienceSrc, "onPointerMove");
    if (!onPointerMoveBody) {
      assert.fail("PyroBotExperience.ts must define onPointerMove handler");
    }
    assert.match(
      onPointerMoveBody,
      /\bthis\.pointerActive\s*=\s*true\b[\s\S]{0,600}\bthis\.pointerDirty\s*=\s*true\b/,
      "onPointerMove must restore pointerActive = true and pointerDirty = true so hovering another part after clearHoverLock() works immediately",
    );

    // 16e. During fast scroll glides, updateRaycasting() clears stale hover AND marks pointerDirty = true so the first settled frame re-casts all 14 hitProxies
    const raycastBody = findFunctionBody(experienceSrc, "updateRaycasting");
    if (!raycastBody) {
      assert.fail("PyroBotExperience.ts must define updateRaycasting()");
    }
    assert.match(
      raycastBody,
      /\bif\s*\(\s*scrollGlidingFast\s*\)\s*\{[\s\S]{0,80}\bthis\.pointerDirty\s*=\s*true\b/,
      "updateRaycasting() must set this.pointerDirty = true during fast scroll glides so settled frames immediately re-raycast",
    );
    assert.match(
      raycastBody,
      /\bif\s*\(\s*!activeId\s*&&\s*this\.pointerActive\s*&&\s*!this\.isDragging\s*\)[\s\S]{0,1400}\bintersectObjects\s*\(\s*this\.robot\.hitProxies\b[\s\S]{0,200}\bhits\[0\]\.object\.userData\.componentId\b/,
      "When unlocked (forcedHoverId === null), updateRaycasting() must intersect all 14 hitProxies and resolve hits[0].object.userData.componentId",
    );
  });

  it("17. luxuryCursor.ts keeps cursor elements hidden until genuine in-viewport pointer movement and never applies cursor: none", async () => {
    const cursorSrc = stripTsComments(readUtf8(LUXURY_CURSOR_TS_PATH));

    // 17a. Never hides or overrides the native pointer with cursor: none
    assert.doesNotMatch(
      cursorSrc,
      /\bcursor\s*:\s*none\b/i,
      "src/ui/luxuryCursor.ts must never apply CSS cursor: none",
    );
    assert.doesNotMatch(
      cursorSrc,
      /\.cursor\s*=\s*["']none["']/i,
      'src/ui/luxuryCursor.ts must never assign element.style.cursor = "none"',
    );

    // 17b. Starts hidden with offscreen coordinates (never resting at top-left 0,0)
    assert.match(
      cursorSrc,
      /\blet\s+visible\s*=\s*false\b/,
      "luxuryCursor.ts must initialize visible = false before genuine pointer movement",
    );
    assert.match(
      cursorSrc,
      /\blet\s+hasPointerPosition\s*=\s*false\b/,
      "luxuryCursor.ts must initialize hasPointerPosition = false before genuine pointer movement",
    );
    const offscreenConstMatch = /\bconst\s+(OFFSCREEN_COORD)\s*=\s*(-\d+)\b/.exec(cursorSrc);
    const hasOffscreenTargetInit =
      /\blet\s+targetX\s*=\s*-\d+[\s\S]{0,120}\blet\s+targetY\s*=\s*-\d+/.test(cursorSrc) ||
      (offscreenConstMatch !== null &&
        /\blet\s+targetX\s*=\s*OFFSCREEN_COORD\b[\s\S]{0,120}\blet\s+targetY\s*=\s*OFFSCREEN_COORD\b/.test(
          cursorSrc,
        ));
    assert.ok(
      hasOffscreenTargetInit,
      "luxuryCursor.ts must park initial targetX/targetY offscreen (negative coordinates or OFFSCREEN_COORD, never 0,0)",
    );
    const hasOffscreenRingInit =
      /\blet\s+ringX\s*=\s*-\d+[\s\S]{0,120}\blet\s+ringY\s*=\s*-\d+/.test(cursorSrc) ||
      (offscreenConstMatch !== null &&
        /\blet\s+ringX\s*=\s*OFFSCREEN_COORD\b[\s\S]{0,120}\blet\s+ringY\s*=\s*OFFSCREEN_COORD\b/.test(
          cursorSrc,
        ));
    assert.ok(
      hasOffscreenRingInit,
      "luxuryCursor.ts must park initial ringX/ringY offscreen (negative coordinates or OFFSCREEN_COORD, never 0,0)",
    );

    const opacityZeroMatches = cursorSrc.match(/["']opacity\s*:\s*0["']/g) ?? [];
    assert.ok(
      opacityZeroMatches.length >= 3,
      `Expected ring, dot, and label elements to initialize with opacity:0 (found ${opacityZeroMatches.length})`,
    );

    // 17c. Behavioral check: stays invisible before genuine in-viewport mouse pointermove (even on external hover)
    class MockCursorElement {
      tagName: string;
      dataset: Record<string, string> = {};
      attributes = new Map<string, string>();
      children: MockCursorElement[] = [];
      parent: MockCursorElement | null = null;
      isConnected = true;
      textContent = "";
      offsetWidth = 84;
      listeners = new Map<string, Set<(ev: unknown) => void>>();
      private _cssText = "";
      style: Record<string, string>;

      constructor(tagName: string) {
        this.tagName = tagName.toUpperCase();
        const self = this;
        const backing: Record<string, string> = {
          opacity: "",
          visibility: "",
          transform: "",
          cursor: "",
          borderColor: "",
          backgroundColor: "",
        };
        this.style = new Proxy(backing, {
          get(target, prop) {
            if (prop === "cssText") return self._cssText;
            return target[String(prop)] ?? "";
          },
          set(target, prop, value) {
            const strVal = String(value);
            if (prop === "cssText") {
              self._cssText = strVal;
              for (const decl of strVal.split(";")) {
                const idx = decl.indexOf(":");
                if (idx === -1) continue;
                const k = decl.slice(0, idx).trim().toLowerCase();
                const v = decl.slice(idx + 1).trim();
                if (k === "opacity") target.opacity = v;
                else if (k === "visibility") target.visibility = v;
                else if (k === "transform") target.transform = v;
                else if (k === "cursor") target.cursor = v;
              }
              return true;
            }
            target[String(prop)] = strVal;
            return true;
          },
        });
      }

      setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
      }
      getAttribute(name: string): string | null {
        return this.attributes.get(name) ?? null;
      }
      appendChild(child: MockCursorElement): MockCursorElement {
        child.parent = this;
        this.children.push(child);
        return child;
      }
      remove(): void {
        if (this.parent) {
          this.parent.children = this.parent.children.filter((c) => c !== this);
          this.parent = null;
        }
      }
      closest(_selector: string): MockCursorElement | null {
        return null;
      }
      addEventListener(type: string, fn: (ev: unknown) => void): void {
        let set = this.listeners.get(type);
        if (!set) {
          set = new Set();
          this.listeners.set(type, set);
        }
        set.add(fn);
      }
      removeEventListener(type: string, fn: (ev: unknown) => void): void {
        this.listeners.get(type)?.delete(fn);
      }
      dispatch(type: string, event: unknown): void {
        for (const fn of [...(this.listeners.get(type) ?? [])]) {
          fn(event);
        }
      }
    }

    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevDocument = (globalThis as Record<string, unknown>).document;
    const prevElement = (globalThis as Record<string, unknown>).Element;

    const winListeners = new Map<string, Set<(ev: unknown) => void>>();
    const docListeners = new Map<string, Set<(ev: unknown) => void>>();
    const mockBody = new MockCursorElement("body");
    const mockDocEl = new MockCursorElement("html");
    const mockContainer = new MockCursorElement("div");

    const mockWindow = {
      innerWidth: 1440,
      innerHeight: 900,
      matchMedia: (query: string) => ({
        matches: query.includes("hover: hover") && query.includes("pointer: fine"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
      addEventListener: (type: string, fn: (ev: unknown) => void) => {
        let set = winListeners.get(type);
        if (!set) {
          set = new Set();
          winListeners.set(type, set);
        }
        set.add(fn);
      },
      removeEventListener: (type: string, fn: (ev: unknown) => void) => {
        winListeners.get(type)?.delete(fn);
      },
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
    };

    const mockDocument = {
      visibilityState: "visible",
      body: mockBody,
      documentElement: mockDocEl,
      createElement: (tag: string) => new MockCursorElement(tag),
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      elementFromPoint: () => mockBody,
      addEventListener: (type: string, fn: (ev: unknown) => void) => {
        let set = docListeners.get(type);
        if (!set) {
          set = new Set();
          docListeners.set(type, set);
        }
        set.add(fn);
      },
      removeEventListener: (type: string, fn: (ev: unknown) => void) => {
        docListeners.get(type)?.delete(fn);
      },
    };

    const findCursorEl = (role: string): MockCursorElement | undefined => {
      const root = mockContainer.children[0];
      return root?.children.find((c) => c.dataset.precisionCursor === role);
    };

    (globalThis as Record<string, unknown>).Element = MockCursorElement;
    (globalThis as Record<string, unknown>).window = mockWindow;
    (globalThis as Record<string, unknown>).document = mockDocument;

    try {
      const { createLuxuryCursor } = await import("../src/ui/luxuryCursor.ts");
      const cursor = createLuxuryCursor({
        container: mockContainer as unknown as HTMLElement,
      });

      try {
        assert.equal(cursor.isEnabled(), true, "Expected precision cursor enabled on 1440px fine-pointer desktop");

        // Before any genuine pointermove: elements (if pre-mounted) must be opacity:0 and parked offscreen (never top-left 0,0)
        for (const role of ["ring", "dot", "label"] as const) {
          const el = findCursorEl(role);
          if (el) {
            assert.equal(
              el.style.opacity,
              "0",
              `Cursor "${role}" must stay opacity:0 before genuine pointer movement`,
            );
            assert.doesNotMatch(
              el.style.transform,
              /translate3d\(\s*0(?:px)?\s*,\s*0(?:px)?/,
              `Cursor "${role}" must not sit at top-left (0,0) before pointer movement`,
            );
          }
        }

        // Programmatic 3D hover before any pointer movement must STILL keep cursor hidden
        cursor.setInteractiveHover(true, "Rubber Wheels");
        for (const role of ["ring", "dot", "label"] as const) {
          const el = findCursorEl(role);
          if (el) {
            assert.equal(
              el.style.opacity,
              "0",
              `Cursor "${role}" must stay hidden when setInteractiveHover() fires before any pointermove`,
            );
          }
        }

        // Top-left (0,0) / edge-guard pointermove and untrusted synthetic events must NEVER reveal a top-left dot
        const moveHandlers = [...(winListeners.get("pointermove") ?? [])];
        assert.ok(moveHandlers.length >= 1, "Expected luxuryCursor to register a window pointermove listener");
        for (const handler of moveHandlers) {
          handler({
            pointerType: "mouse",
            clientX: 0,
            clientY: 0,
            isTrusted: true,
            target: mockBody,
          });
          handler({
            pointerType: "mouse",
            clientX: 480,
            clientY: 320,
            isTrusted: false,
            target: mockBody,
          });
        }
        for (const role of ["ring", "dot", "label"] as const) {
          const el = findCursorEl(role);
          if (el) {
            assert.equal(
              el.style.opacity,
              "0",
              `Cursor "${role}" must stay hidden for top-left (0,0) and untrusted synthetic pointermove events`,
            );
          }
        }

        // Genuine in-viewport mouse movement reveals cursor at exact pointer coordinates
        for (const handler of moveHandlers) {
          handler({
            pointerType: "mouse",
            clientX: 480,
            clientY: 320,
            isTrusted: true,
            target: mockBody,
          });
        }

        const ringEl = findCursorEl("ring");
        const dotEl = findCursorEl("dot");
        assert.ok(ringEl && dotEl, "Expected precision cursor ring & dot elements after genuine mouse pointermove");
        assert.equal(ringEl.style.opacity, "1", "Ring must become visible after genuine in-viewport mouse move");
        assert.match(
          ringEl.style.transform,
          /translate3d\(480\.00px,320\.00px,0\)/,
          `Expected ring transform at (480, 320), got "${ringEl.style.transform}"`,
        );

        // Leaving viewport hides all cursor elements cleanly again
        mockDocEl.dispatch("mouseleave", {});
        assert.equal(ringEl.style.opacity, "0", "Ring must hide on mouseleave");
        assert.equal(dotEl.style.opacity, "0", "Dot must hide on mouseleave");

        // Native cursor is never hidden on documentElement or body
        assert.notEqual(mockBody.style.cursor.toLowerCase(), "none");
        assert.notEqual(mockDocEl.style.cursor.toLowerCase(), "none");
      } finally {
        cursor.dispose();
      }
    } finally {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
      else (globalThis as Record<string, unknown>).window = prevWindow;
      if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
      else (globalThis as Record<string, unknown>).document = prevDocument;
      if (prevElement === undefined) delete (globalThis as Record<string, unknown>).Element;
      else (globalThis as Record<string, unknown>).Element = prevElement;
    }
  });

  it("18. clearHoverLock() resets hovered component telemetry state completely on both Hero (meet-pyro) and Build (how-built) dismissals", () => {
    // 18a. PyroBotExperience.clearHoverLock() resets ALL 4 hovered telemetry fields + pointer/focus locks
    const expClearBody = findFunctionBody(experienceSrc, "clearHoverLock");
    if (!expClearBody) {
      assert.fail("PyroBotExperience.ts must define clearHoverLock()");
    }
    assert.match(
      expClearBody,
      /\bthis\.telemetryState\.hovered\.component\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear telemetryState.hovered.component = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.telemetryState\.hovered\.anchorX\s*=\s*0\b/,
      "PyroBotExperience.clearHoverLock() must reset telemetryState.hovered.anchorX = 0",
    );
    assert.match(
      expClearBody,
      /\bthis\.telemetryState\.hovered\.anchorY\s*=\s*0\b/,
      "PyroBotExperience.clearHoverLock() must reset telemetryState.hovered.anchorY = 0",
    );
    assert.match(
      expClearBody,
      /\bthis\.telemetryState\.hovered\.visible\s*=\s*false\b/,
      "PyroBotExperience.clearHoverLock() must set telemetryState.hovered.visible = false",
    );
    assert.match(
      expClearBody,
      /\bthis\.forcedHoverId\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear forcedHoverId = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.forcedHoverTargetScroll\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear forcedHoverTargetScroll = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.hoveredId\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear hoveredId = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.lastHoveredId\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear lastHoveredId = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.cachedHoveredRig\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear cachedHoveredRig = null",
    );
    assert.match(
      expClearBody,
      /\bthis\.renderer\.domElement\.style\.cursor\s*=\s*["']grab["']/,
      'PyroBotExperience.clearHoverLock() must restore canvas cursor to "grab"',
    );

    // 18b. main.ts clearHoverLock() clears all hovered component UI/telemetry state and calls experience.clearHoverLock()
    const mainClearBody = findFunctionBody(mainSrc, "clearHoverLock");
    if (!mainClearBody) {
      assert.fail("src/main.ts must define clearHoverLock()");
    }
    assert.match(
      mainClearBody,
      /\blastComponentId\s*=\s*null\b/,
      "main.ts clearHoverLock() must clear lastComponentId = null",
    );
    assert.match(
      mainClearBody,
      /\bpinnedAtScrollProgress\s*=\s*null\b/,
      "main.ts clearHoverLock() must clear pinnedAtScrollProgress = null",
    );
    assert.match(
      mainClearBody,
      /\bluxuryCursor\.setInteractiveHover\s*\(\s*false\s*,\s*["']["']\s*\)/,
      'main.ts clearHoverLock() must reset luxuryCursor.setInteractiveHover(false, "") so stale part labels never linger',
    );
    assert.match(
      mainClearBody,
      /\bhideDisassemblyPartPreview\s*\(\s*\)/,
      "main.ts clearHoverLock() must hide How It's Built disassembly preview",
    );
    assert.match(
      mainClearBody,
      /\bhideComponentCalloutElement\s*\(\s*\)/,
      "main.ts clearHoverLock() must hide Hero/Build #component-callout and #hover-pin",
    );
    assertFullHoverResetContract("main.ts clearHoverLock()", expandLocalHelpers(mainSrc, mainClearBody));

    // 18c. Hero (meet-pyro) dismissal paths (callout X button, canvas click unpin / empty click) route through clearHoverLock()
    const dismissCalloutBody = findFunctionBody(mainSrc, "dismissComponentCallout");
    if (!dismissCalloutBody) {
      assert.fail("src/main.ts must define dismissComponentCallout()");
    }
    assertFullHoverResetContract(
      "Hero dismissComponentCallout()",
      expandLocalHelpers(mainSrc, dismissCalloutBody),
    );
    assert.match(
      mainSrc,
      /calloutMobileCloseBtn\?\.\s*addEventListener\s*\(\s*["']click["'][\s\S]{0,160}\bdismissComponentCallout\s*\(\s*\)/,
      "Hero callout X close button must invoke dismissComponentCallout()",
    );

    // 18d. Build (how-built) dismissal paths (click part -> openSpecDrawer -> closeSpecDrawer / onClose / MutationObserver)
    //      all route through clearHoverLock() to clear hovered component telemetry completely
    assert.match(
      mainSrc,
      /\blastChapter\s*===\s*["']how-built["'][\s\S]{0,120}\bopenSpecDrawer\s*\(\s*picked\s*\)/,
      'Clicking a part in "how-built" must route through openSpecDrawer(picked)',
    );
    const openSpecBody = findFunctionBody(mainSrc, "openSpecDrawer");
    const closeSpecBody = findFunctionBody(mainSrc, "closeSpecDrawer");
    if (!openSpecBody || !closeSpecBody) {
      assert.fail("src/main.ts must define openSpecDrawer() and closeSpecDrawer()");
    }
    assertFullHoverResetContract(
      "Build openSpecDrawer() pre-open reset",
      expandLocalHelpers(mainSrc, openSpecBody),
    );
    assertFullHoverResetContract(
      "Build closeSpecDrawer() dismissal",
      expandLocalHelpers(mainSrc, closeSpecBody),
    );
    assert.match(
      mainSrc,
      /specObserver\s*=\s*new\s+MutationObserver\s*\([\s\S]{0,420}\bclearComponentSelection\s*\(\s*\)/,
      "Build #spec-drawer hidden MutationObserver fallback must invoke clearComponentSelection() -> clearHoverLock()",
    );
  });

  it("19. Wires desktop 1px leader-line CSS + JS cleanly between #hover-pin and #component-callout and clears it on dismiss", () => {
    const html = readUtf8(INDEX_HTML_PATH);
    const overlaysCss = stripCssComments(readUtf8(OVERLAYS_MOBILE_CSS_PATH));
    const cssRules = extractCssRulesWithMedia(overlaysCss);

    // 19a. Both #hover-pin and #component-callout exist in index.html
    assert.match(
      html,
      /<div\b[^>]*\bid=["']hover-pin["'][^>]*>/i,
      "index.html must contain #hover-pin for desktop 1px leader anchoring",
    );
    assert.match(
      html,
      /<div\b[^>]*\bid=["']component-callout["'][^>]*>/i,
      "index.html must contain #component-callout paired with #hover-pin",
    );

    // 19b. Base desktop CSS rules for #hover-pin and its 1px ::after leader stem
    const desktopRules = cssRules.filter((r) => r.mediaStack.length === 0);
    const hoverPinBase = desktopRules
      .filter(
        (r) =>
          /#hover-pin\b(?![:\w-])/.test(r.selector) &&
          !/#hover-pin::(?:before|after)\b/.test(r.selector),
      )
      .map((r) => r.body)
      .join("\n");
    assert.match(
      hoverPinBase,
      /\bpointer-events\s*:\s*none\b/i,
      "#hover-pin must set pointer-events: none so it never intercepts pointer hover or clicks",
    );

    const hoverPinAfter = desktopRules
      .filter((r) => /#hover-pin::after\b/.test(r.selector))
      .map((r) => r.body)
      .join("\n");
    assert.ok(hoverPinAfter.length > 0, "overlays-mobile.css must define #hover-pin::after 1px leader stem");
    assert.match(
      hoverPinAfter,
      /\bheight\s*:\s*1px\b/i,
      "#hover-pin::after leader line must render as a crisp 1px line",
    );
    assert.match(
      hoverPinAfter,
      /\bwidth\s*:\s*var\(\s*--leader-len\s*,\s*0px\s*\)/i,
      "#hover-pin::after must bind width to var(--leader-len, 0px)",
    );
    assert.match(
      hoverPinAfter,
      /\brotate\(\s*var\(\s*--leader-angle\s*,\s*0deg\s*\)\s*\)/i,
      "#hover-pin::after must rotate using var(--leader-angle, 0deg)",
    );
    assert.match(
      hoverPinAfter,
      /\btransform-origin\s*:\s*0(?:\s+50%|\s+center)(?:\s|;|$)/i,
      "#hover-pin::after must pivot from transform-origin: 0 50% at the reticle center",
    );
    assert.match(
      hoverPinAfter,
      /\bpointer-events\s*:\s*none\b/i,
      "#hover-pin::after must set pointer-events: none",
    );

    // 19c. #component-callout 1px horizontal elbow stub for left/right desktop placement
    const splitTopLevelSelectors = (selectorList: string): string[] => {
      const parts: string[] = [];
      let depth = 0;
      let start = 0;
      for (let i = 0; i < selectorList.length; i++) {
        const ch = selectorList[i];
        if (ch === "(" || ch === "[") depth += 1;
        else if ((ch === ")" || ch === "]") && depth > 0) depth -= 1;
        else if (ch === "," && depth === 0) {
          parts.push(selectorList.slice(start, i).trim());
          start = i + 1;
        }
      }
      parts.push(selectorList.slice(start).trim());
      return parts.filter(Boolean);
    };
    const calloutStubBase = desktopRules
      .filter((r) =>
        splitTopLevelSelectors(r.selector).some(
          (sel) =>
            /#component-callout\b/.test(sel) &&
            /data-side/.test(sel) &&
            /::before\b/.test(sel),
        ),
      )
      .map((r) => `${r.selector} { ${r.body} }`)
      .join("\n");
    assert.match(
      calloutStubBase,
      /\bheight\s*:\s*1px\b/i,
      "#component-callout [data-side]::before elbow stub must be 1px tall",
    );
    const stubWidthMatch = /\bwidth\s*:\s*(\d+(?:\.\d+)?)px\b/i.exec(calloutStubBase);
    assert.ok(
      stubWidthMatch,
      "#component-callout [data-side]::before elbow stub must declare an explicit px width",
    );
    const stubWidthPx = Number.parseFloat(stubWidthMatch[1]);
    assert.ok(
      stubWidthPx >= 16 && stubWidthPx <= 28,
      `#component-callout [data-side]::before elbow stub width (${stubWidthPx}px) must stay in 16..28px to align cleanly with the 20px JS elbow offset`,
    );
    assert.match(
      calloutStubBase,
      /#component-callout\[data-side=["']right["']\]::before[\s\S]{0,120}\bright\s*:\s*100%/i,
      '#component-callout[data-side="right"]::before must anchor flush at right: 100%',
    );
    assert.match(
      calloutStubBase,
      /#component-callout\[data-side=["']left["']\]::before[\s\S]{0,120}\bleft\s*:\s*100%/i,
      '#component-callout[data-side="left"]::before must anchor flush at left: 100%',
    );

    // 19d. Mobile <= 960px hides #hover-pin so desktop pins/leaders never leak onto mobile bottom sheets
    const mobileHoverPinRules = cssRules.filter(
      (r) =>
        r.mediaStack.some((m) => /max-width\s*:\s*960px/i.test(m)) &&
        /#hover-pin\b/.test(r.selector) &&
        /\bdisplay\s*:\s*none\b/i.test(r.body),
    );
    assert.ok(
      mobileHoverPinRules.length >= 1,
      "overlays-mobile.css must hide #hover-pin under @media (max-width: 960px)",
    );

    // 19e. JS wiring in src/main.ts computes --leader-len, --leader-angle, data-side and cleans up on dismiss
    const leaderFnBody = findFunctionBody(mainSrc, "updateCalloutLeaderLine");
    if (!leaderFnBody) {
      assert.fail("src/main.ts must define updateCalloutLeaderLine()");
    }
    assert.ok(
      /\bconst\s+(?:CALLOUT_)?STUB_LEN\s*=\s*20\b/.test(leaderFnBody) ||
        (/\bconst\s+CALLOUT_STUB_LEN\s*=\s*20\b/.test(mainSrc) &&
          /\bCALLOUT_STUB_LEN\b/.test(leaderFnBody)),
      "updateCalloutLeaderLine() must use a 20px stub constant (STUB_LEN / CALLOUT_STUB_LEN = 20) matching the 20px CSS elbow stub",
    );
    assert.match(
      leaderFnBody,
      /\bcallout\.dataset\.side\s*=\s*["']right["']/,
      'updateCalloutLeaderLine() must set callout.dataset.side = "right" when card is to the right of pin',
    );
    assert.match(
      leaderFnBody,
      /\bcallout\.dataset\.side\s*=\s*["']left["']/,
      'updateCalloutLeaderLine() must set callout.dataset.side = "left" when card is to the left of pin',
    );
    assert.match(
      leaderFnBody,
      /\bMath\.hypot\s*\(\s*dx\s*,\s*dy\s*\)/,
      "updateCalloutLeaderLine() must compute Euclidean leader length via Math.hypot(dx, dy)",
    );
    assert.match(
      leaderFnBody,
      /\bMath\.atan2\s*\(\s*dy\s*,\s*dx\s*\)/,
      "updateCalloutLeaderLine() must compute leader angle via Math.atan2(dy, dx)",
    );
    assert.match(
      leaderFnBody,
      /hoverPin\.style\.setProperty\(\s*["']--leader-len["']/,
      'updateCalloutLeaderLine() must update hoverPin.style.setProperty("--leader-len", ...)',
    );
    assert.match(
      leaderFnBody,
      /hoverPin\.style\.setProperty\(\s*["']--leader-angle["']/,
      'updateCalloutLeaderLine() must update hoverPin.style.setProperty("--leader-angle", ...)',
    );
    assert.match(
      leaderFnBody,
      /if\s*\(\s*isPortraitMobile\s*\)\s*\{[\s\S]{0,200}callout\.removeAttribute\(\s*["']data-side["']\s*\)[\s\S]{0,160}--leader-len["']\s*,\s*["']0px["']/,
      "updateCalloutLeaderLine() must clear data-side and collapse --leader-len to 0px on portrait mobile",
    );

    // 19f. Frame update invokes updateCalloutLeaderLine() and dismissal clears CSS vars + data-side
    assert.match(
      mainSrc,
      /\bupdateCalloutLeaderLine\s*\(\s*ax\s*,\s*ay\s*,\s*calloutX\s*,\s*calloutY\s*,\s*cardWidth\s*,\s*cardHeight\b/,
      "main.ts must invoke updateCalloutLeaderLine(ax, ay, calloutX, calloutY, cardWidth, cardHeight, ...) during callout positioning",
    );
    const hidePinBody = findFunctionBody(mainSrc, "hideHoverAnchorDot");
    const hideCalloutBody = findFunctionBody(mainSrc, "hideComponentCalloutElement");
    if (!hidePinBody || !hideCalloutBody) {
      assert.fail("src/main.ts must define hideHoverAnchorDot() and hideComponentCalloutElement()");
    }
    assert.match(
      hidePinBody,
      /hoverPin\.style\.removeProperty\(\s*["']--leader-len["']\s*\)/,
      'hideHoverAnchorDot() must remove "--leader-len" so no stale leader stem persists',
    );
    assert.match(
      hidePinBody,
      /hoverPin\.style\.removeProperty\(\s*["']--leader-angle["']\s*\)/,
      'hideHoverAnchorDot() must remove "--leader-angle" so no stale leader angle persists',
    );
    assert.match(
      hideCalloutBody,
      /\bhideHoverAnchorDot\s*\(\s*\)/,
      "hideComponentCalloutElement() must call hideHoverAnchorDot()",
    );
    assert.match(
      hideCalloutBody,
      /callout\.removeAttribute\(\s*["']data-side["']\s*\)/,
      'hideComponentCalloutElement() must clear data-side from #component-callout on dismiss',
    );
  });

  it("20. resumeLiveHoverAt enforces desktop hover-glide guards and stays strictly isolated from explicit dismiss paths", () => {
    // 20a. PyroBotExperience.resumeLiveHoverAt() enforces all safety & desktop hover-glide guards
    const resumeBody = findFunctionBody(experienceSrc, "resumeLiveHoverAt");
    if (!resumeBody) {
      assert.fail("src/scene/PyroBotExperience.ts must define resumeLiveHoverAt(clientX, clientY)");
    }

    assert.match(
      resumeBody,
      /\bthis\.forcedHoverId\s*!==\s*null\b/,
      "resumeLiveHoverAt() must bail out while an explicit forcedHoverId focus lock is active",
    );
    assert.match(
      resumeBody,
      /\bthis\.isDragging\b/,
      "resumeLiveHoverAt() must bail out while orbiting/dragging",
    );
    assert.match(
      resumeBody,
      /\bthis\.lastPointerType\s*===\s*["']touch["']/,
      'resumeLiveHoverAt() must reject touch pointers (desktop hover-glide only)',
    );
    assert.match(
      resumeBody,
      /!\s*Number\.isFinite\(\s*clientX\s*\)[\s\S]{0,60}!\s*Number\.isFinite\(\s*clientY\s*\)/,
      "resumeLiveHoverAt() must guard against non-finite client coordinates",
    );
    assert.match(
      resumeBody,
      /\bclientX\s*<\s*rect\.left\b[\s\S]{0,120}\bclientY\s*>\s*rect\.bottom\b/,
      "resumeLiveHoverAt() must reject pointer coordinates outside the canvas bounding rect",
    );
    assert.match(
      resumeBody,
      /\bdocument\.elementFromPoint\b[\s\S]{0,220}\btopEl\.closest\(\s*UI_OVERLAY_RAYCAST_SELECTOR\s*\)/,
      "resumeLiveHoverAt() must bail out if pointer sits over any interactive UI overlay",
    );
    assert.match(
      resumeBody,
      /\bthis\.suppressHoverUntilMove\s*=\s*false\b/,
      "resumeLiveHoverAt() must clear suppressHoverUntilMove only after passing every desktop guard",
    );
    assert.match(
      resumeBody,
      /\bthis\.pointerActive\s*=\s*true\b[\s\S]{0,160}\bthis\.pointerDirty\s*=\s*true\b/,
      "resumeLiveHoverAt() must re-enable pointerActive and mark pointerDirty for immediate raycast",
    );
    assert.match(
      resumeBody,
      /\bthis\.wakeIdle\(\s*\)/,
      "resumeLiveHoverAt() must wake the render loop so hover updates without extra movement",
    );

    // 20b. src/main.ts invokes resumeLiveHoverAt ONLY inside desktop #component-callout pointerleave hover-glide
    const resumeCallMatches = [...mainSrc.matchAll(/\bresumeLiveHoverAt\s*\(/g)];
    assert.equal(
      resumeCallMatches.length,
      1,
      `Expected exactly 1 runtime call to resumeLiveHoverAt() in src/main.ts (callout pointerleave hover-glide only), found ${resumeCallMatches.length}`,
    );

    const calloutLeaveMatch =
      /\bcallout\.addEventListener\s*\(\s*["']pointerleave["']\s*,\s*\([^)]*\)\s*=>\s*\{/.exec(mainSrc);
    if (!calloutLeaveMatch) {
      assert.fail('src/main.ts must bind a "pointerleave" listener on #component-callout');
    }
    const calloutLeaveBody = extractBalancedBlock(
      mainSrc,
      calloutLeaveMatch.index + calloutLeaveMatch[0].length - 1,
    );
    assert.match(
      calloutLeaveBody,
      /\bpinnedChipId\s*===\s*null\b/,
      "callout pointerleave must require pinnedChipId === null before calling resumeLiveHoverAt()",
    );
    assert.match(
      calloutLeaveBody,
      /\bwhyPillarHoveredComponentId\s*===\s*null\b/,
      "callout pointerleave must require whyPillarHoveredComponentId === null before calling resumeLiveHoverAt()",
    );
    assert.match(
      calloutLeaveBody,
      /!\s*callout\.hidden\b/,
      "callout pointerleave must require !callout.hidden before calling resumeLiveHoverAt()",
    );
    assert.match(
      calloutLeaveBody,
      /!\s*specDrawer\.isOpen\(\s*\)/,
      "callout pointerleave must require !specDrawer.isOpen() before calling resumeLiveHoverAt()",
    );
    assert.match(
      calloutLeaveBody,
      /\bdismissedComponentId\s*===\s*null\b/,
      "callout pointerleave must require dismissedComponentId === null before calling resumeLiveHoverAt()",
    );
    assert.match(
      calloutLeaveBody,
      /\bperformance\.now\(\s*\)\s*>=\s*calloutDismissCooldownUntil\b/,
      "callout pointerleave must respect calloutDismissCooldownUntil before calling resumeLiveHoverAt()",
    );
    assert.match(
      calloutLeaveBody,
      /!\s*isTouchOrMobileInteraction\(\s*e\.pointerType\s*\)/,
      "callout pointerleave must reject touch/mobile pointers before calling resumeLiveHoverAt()",
    );
    assert.match(
      calloutLeaveBody,
      /\bexperience\.resumeLiveHoverAt\(\s*e\.clientX\s*,\s*e\.clientY\s*\)/,
      "callout pointerleave must invoke experience.resumeLiveHoverAt(e.clientX, e.clientY) after all desktop hover-glide guards pass",
    );

    // 20c. Explicit dismiss / close / clear paths must NEVER invoke resumeLiveHoverAt()
    for (const isolatedFn of [
      "dismissComponentCallout",
      "closeSpecDrawer",
      "clearHoverLock",
      "clearComponentSelection",
    ] as const) {
      const fnBody = findFunctionBody(mainSrc, isolatedFn);
      if (!fnBody) {
        assert.fail(`src/main.ts must define ${isolatedFn}()`);
      }
      assert.doesNotMatch(
        expandLocalHelpers(mainSrc, fnBody),
        /\bresumeLiveHoverAt\s*\(/,
        `Explicit dismiss path ${isolatedFn}() must NEVER call resumeLiveHoverAt()`,
      );
    }
  });

  it("21. buildRobot.ts exports per-instance resolveHitAnchor for multi-instance parts and PyroBotExperience.ts clears hoveredHitObject cleanly on dismiss", () => {
    const buildRobotSrc = stripTsComments(readUtf8(BUILD_ROBOT_TS_PATH));

    // 21a. Structural check: BuiltFreenoveRobot declares and returns per-instance resolveHitAnchor
    assert.match(
      buildRobotSrc,
      /\bresolveHitAnchor\??\s*:\s*\(\s*componentId\s*:\s*string\s*,\s*hitObject\s*:\s*THREE\.Object3D\s*\|\s*null\s*,\s*outWorld\s*:\s*THREE\.Vector3\s*,?\s*\)\s*=>\s*boolean/,
      "BuiltFreenoveRobot interface in src/scene/buildRobot.ts must declare resolveHitAnchor(componentId, hitObject, outWorld): boolean",
    );
    const resolveHitBody = findFunctionBody(buildRobotSrc, "resolveHitAnchor");
    if (!resolveHitBody) {
      assert.fail("src/scene/buildRobot.ts must implement resolveHitAnchor()");
    }

    // 21b. Per-instance parent-chain resolution for all 3 multi-instance parts + canonical rig.anchor fallback
    assert.match(
      resolveHitBody,
      /componentId\s*===\s*["']rubber-wheels["'][\s\S]{0,80}\bwheelPivotSet\b/,
      'resolveHitAnchor() must resolve per-instance anchors for "rubber-wheels" via wheelPivotSet',
    );
    assert.match(
      resolveHitBody,
      /componentId\s*===\s*["']tt-motors["'][\s\S]{0,80}\bmotorGroupSet\b/,
      'resolveHitAnchor() must resolve per-instance anchors for "tt-motors" via motorGroupSet',
    );
    assert.match(
      resolveHitBody,
      /componentId\s*===\s*["']brass-standoffs["'][\s\S]{0,80}\bstandoffInstanceSet\b/,
      'resolveHitAnchor() must resolve per-instance anchors for "brass-standoffs" via standoffInstanceSet',
    );
    assert.match(
      resolveHitBody,
      /\bcur\.updateWorldMatrix\(\s*true\s*,\s*false\s*\)[\s\S]{0,80}\bcur\.getWorldPosition\(\s*outWorld\s*\)/,
      "resolveHitAnchor() must update world matrix and return the hit instance's live world position",
    );
    assert.match(
      resolveHitBody,
      /\brig\.anchor\.updateWorldMatrix\(\s*true\s*,\s*false\s*\)[\s\S]{0,80}\brig\.anchor\.getWorldPosition\(\s*outWorld\s*\)/,
      "resolveHitAnchor() must fall back cleanly to rig.anchor world position when hitObject is null or single-instance",
    );
    assert.match(
      buildRobotSrc,
      /\breturn\s*\{[\s\S]*\bresolveHitAnchor\b[\s\S]*\bdispose\s*,?\s*\}/,
      "buildFreenovePyroBotSteps() must return resolveHitAnchor on the built robot rig",
    );

    // 21c. PyroBotExperience.ts declares hoveredHitObject and clears it in clearHoverLock() & dismiss paths
    assert.match(
      experienceSrc,
      /\bprivate\s+hoveredHitObject\s*:\s*THREE\.Object3D\s*\|\s*null\s*=\s*null\b/,
      "PyroBotExperience.ts must track hoveredHitObject: THREE.Object3D | null",
    );
    const expClearBody = findFunctionBody(experienceSrc, "clearHoverLock");
    if (!expClearBody) {
      assert.fail("PyroBotExperience.ts must define clearHoverLock()");
    }
    assert.match(
      expClearBody,
      /\bthis\.hoveredHitObject\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear this.hoveredHitObject = null on dismiss",
    );
    assert.match(
      expClearBody,
      /\bthis\.hoveredAnchorObject\s*=\s*null\b/,
      "PyroBotExperience.clearHoverLock() must clear this.hoveredAnchorObject = null on dismiss",
    );
  });

  it("22. Wheel -> click -> X dismiss -> scroll -> hover-other never retains stale hoveredHitObject or wheel lock across chapters", () => {
    // 22a. PyroBotExperience.clearHoverLock() clears every per-instance hit & focus lock without trapping pointer re-entry
    const expClearBody = findFunctionBody(experienceSrc, "clearHoverLock");
    if (!expClearBody) {
      assert.fail("PyroBotExperience.ts must define clearHoverLock()");
    }
    for (const resetPattern of [
      /\bthis\.forcedHoverId\s*=\s*null\b/,
      /\bthis\.forcedHoverTargetScroll\s*=\s*null\b/,
      /\bthis\.hoveredId\s*=\s*null\b/,
      /\bthis\.lastHoveredId\s*=\s*null\b/,
      /\bthis\.cachedHoveredRig\s*=\s*null\b/,
      /\bthis\.hoveredHitObject\s*=\s*null\b/,
      /\bthis\.hoveredAnchorObject\s*=\s*null\b/,
      /\bthis\.pointerActive\s*=\s*false\b/,
      /\bthis\.pointerNDC\.set\(\s*-99\s*,\s*-99\s*\)/,
      /\bthis\.telemetryState\.hovered\.component\s*=\s*null\b/,
      /\bthis\.telemetryState\.hovered\.visible\s*=\s*false\b/,
    ] as const) {
      assert.match(
        expClearBody,
        resetPattern,
        `PyroBotExperience.clearHoverLock() must execute ${resetPattern} so wheel -> click -> X -> scroll -> hover-other never sticks`,
      );
    }

    // 22b. setFocusedComponent(null) also clears hoveredHitObject & hoveredAnchorObject so no stale wheel proxy survives unfocus
    const setFocusedBody = findFunctionBody(experienceSrc, "setFocusedComponent");
    if (!setFocusedBody) {
      assert.fail("PyroBotExperience.ts must define setFocusedComponent()");
    }
    assert.match(
      setFocusedBody,
      /\bthis\.hoveredHitObject\s*=\s*null\b/,
      "setFocusedComponent() must clear this.hoveredHitObject = null when unfocusing/switching components",
    );

    // 22c. main.ts dismissComponentCallout (X button), closeSpecDrawer, and scroll chapter transitions all invoke clearHoverLock()
    for (const fnName of [
      "dismissComponentCallout",
      "closeSpecDrawer",
      "clearComponentSelection",
    ] as const) {
      const fnBody = findFunctionBody(mainSrc, fnName);
      if (!fnBody) {
        assert.fail(`src/main.ts must define ${fnName}()`);
      }
      const expanded = expandLocalHelpers(mainSrc, fnBody);
      assert.match(
        expanded,
        /\bexperience(?:\?)?\.\s*clearHoverLock\s*\(\s*\)/,
        `${fnName}() must invoke experience.clearHoverLock() to clear hoveredHitObject and forcedHoverId`,
      );
      assert.match(
        expanded,
        /\bexperience(?:\?)?\.\s*setFocusedComponent\s*\(\s*null\s*\)/,
        `${fnName}() must invoke experience.setFocusedComponent(null) so scrolling and hovering other parts works immediately`,
      );
    }
  });

  it("23. P2-1: PyroBotExperience clears pointerOverUi immediately on canvas pointermove so sweeping from #hud-top activates hover on the first frame", () => {
    // 23a. UI_OVERLAY_RAYCAST_SELECTOR includes .hud-top so hovering over the top nav sets pointerOverUi cleanly
    assert.match(
      experienceSrc,
      /\bUI_OVERLAY_RAYCAST_SELECTOR\s*=\s*["'][^"']*\.hud-top\b/,
      "PyroBotExperience.ts UI_OVERLAY_RAYCAST_SELECTOR must include .hud-top",
    );

    // 23b. Canvas pointermove clears pointerOverUi immediately when the pointer target is the WebGL canvas (not a blocking UI overlay)
    const onPointerMoveBody = findFunctionBody(experienceSrc, "onPointerMove");
    if (!onPointerMoveBody) {
      assert.fail("PyroBotExperience.ts must define onPointerMove handler");
    }
    const onCanvasPointerMoveBody = findFunctionBody(experienceSrc, "onCanvasPointerMove");
    const combinedMoveHandlers = `${onPointerMoveBody}\n${onCanvasPointerMoveBody ?? ""}`;

    // Verify immediate clearing when moving onto the canvas element:
    // either explicit `targetEl === dom` -> `this.pointerOverUi = false` / `blockingUi = null`,
    // or a dedicated canvas `pointermove` listener clearing `this.pointerOverUi = false` immediately.
    const explicitDomZeroLagClear =
      /\btargetEl\s*===\s*dom\b[\s\S]{0,200}\bthis\.pointerOverUi\s*=\s*false\b/.test(
        combinedMoveHandlers,
      ) ||
      /\bthis\.pointerOverUi\s*=\s*false\b/.test(onCanvasPointerMoveBody ?? "") ||
      /\bdom\.addEventListener\s*\(\s*["']pointermove["'][\s\S]{0,260}\bthis\.pointerOverUi\s*=\s*false\b/.test(
        experienceSrc,
      );
    const targetNonDomOverlayCheck =
      /\btargetEl\s*&&\s*targetEl\s*!==\s*dom[\s\S]{0,120}\.closest\s*\(\s*UI_OVERLAY_RAYCAST_SELECTOR\s*\)[\s\S]{0,180}\bthis\.pointerOverUi\s*=\s*Boolean\s*\(/.test(
        onPointerMoveBody,
      );

    assert.ok(
      explicitDomZeroLagClear || targetNonDomOverlayCheck,
      "PyroBotExperience.ts pointermove must clear this.pointerOverUi immediately when hitting the WebGL canvas element",
    );
    assert.match(
      combinedMoveHandlers,
      /\bthis\.pointerActive\s*=\s*true\b/,
      "Canvas pointermove must immediately set this.pointerActive = true",
    );
    assert.match(
      combinedMoveHandlers,
      /\bthis\.pointerDirty\s*=\s*true\b/,
      "Canvas pointermove must immediately set this.pointerDirty = true",
    );
    assert.match(
      combinedMoveHandlers,
      /\bthis\.lastCanvasPointerMoveMs\s*=/,
      "Canvas pointermove must refresh this.lastCanvasPointerMoveMs so fresh sweeps bypass stale scroll glide gating",
    );
    assert.match(
      combinedMoveHandlers,
      /\bthis\.wakeIdle\s*\(\s*\)/,
      "Canvas pointermove must wake the render loop immediately on sweep from #hud-top",
    );

    // 23c. Verify P2-1 canvas sweep never leaves pointerOverUi stuck across pointerenter, clearHoverLock, resumeLiveHoverAt, or updateRaycasting
    for (const handlerName of ["onPointerEnter", "clearHoverLock", "resumeLiveHoverAt"] as const) {
      const body = findFunctionBody(experienceSrc, handlerName);
      if (!body) {
        assert.fail(`PyroBotExperience.ts must define ${handlerName}()`);
      }
      assert.match(
        body,
        /\bthis\.pointerOverUi\s*=\s*false\b/,
        `${handlerName}() must explicitly reset this.pointerOverUi = false`,
      );
    }

    const raycastBody = findFunctionBody(experienceSrc, "updateRaycasting");
    if (!raycastBody) {
      assert.fail("PyroBotExperience.ts must define updateRaycasting()");
    }
    assert.match(
      raycastBody,
      /!\s*this\.pointerOverUi[\s\S]{0,160}\bthis\.lastCanvasPointerMoveMs\b/,
      "updateRaycasting() must couple !this.pointerOverUi with lastCanvasPointerMoveMs for immediate first-frame raycasting after leaving #hud-top",
    );
  });

  it("24. Cross-surface wheel hover -> click -> X -> scroll -> hover-other invariants hold across Hero, Build, and Mobile", () => {
    const motionSrc = stripTsComments(readUtf8(MOTION_SYSTEM_TS_PATH));
    const overlaysCss = stripCssComments(readUtf8(OVERLAYS_MOBILE_CSS_PATH));
    const cssRules = extractCssRulesWithMedia(overlaysCss);

    // 24a. Hero (meet-pyro): clicking rubber-wheels opens/pins callout, X (#callout-mobile-close) clears all hover locks,
    //      scrolling releases pin, and moving pointer onto any of the other 13 parts immediately raycasts hitProxies
    const dismissBody = findFunctionBody(mainSrc, "dismissComponentCallout");
    if (!dismissBody) {
      assert.fail("src/main.ts must define dismissComponentCallout()");
    }
    assertFullHoverResetContract(
      "Hero wheel -> click -> X dismissComponentCallout()",
      expandLocalHelpers(mainSrc, dismissBody),
    );
    assert.match(
      mainSrc,
      /\bcalloutMobileCloseBtn\??\.addEventListener\s*\(\s*["']click["'][\s\S]{0,200}\bdismissComponentCallout\s*\(\s*\)/,
      "Hero #callout-mobile-close X button must invoke dismissComponentCallout()",
    );

    // 24b. Build (how-built): clicking wheels opens Spec Drawer, X (#spec-drawer-close) / backdrop / Escape clears hover locks,
    //      and motionSystem.ts suppresses sequential part auto-cards so wheels never re-lock during scroll
    assert.match(
      mainSrc,
      /\blastChapter\s*===\s*["']how-built["'][\s\S]{0,120}\bopenSpecDrawer\s*\(\s*picked\s*\)/,
      "Build canvas click must route through openSpecDrawer(picked)",
    );
    const closeDrawerBody = findFunctionBody(mainSrc, "closeSpecDrawer");
    if (!closeDrawerBody) {
      assert.fail("src/main.ts must define closeSpecDrawer()");
    }
    assertFullHoverResetContract(
      "Build wheel -> click -> X closeSpecDrawer()",
      expandLocalHelpers(mainSrc, closeDrawerBody),
    );
    assert.match(
      motionSrc,
      /#callout-mobile-close[\s\S]{0,120}#spec-drawer-close[\s\S]{0,160}\bhandleManualPartDismiss\s*\(\s*\)/,
      "motionSystem.ts must suppress sequential part cards on #callout-mobile-close and #spec-drawer-close clicks",
    );

    // 24c. Mobile (<= 960px / touch): touch gestures never latch pointerActive, vertical scroll clears touch hover,
    //      callout pointerleave ignores touch pointers, and mobile CSS hides desktop #hover-pin & .callout-anchor
    const onPointerMoveBody = findFunctionBody(experienceSrc, "onPointerMove");
    if (!onPointerMoveBody) {
      assert.fail("PyroBotExperience.ts must define onPointerMove");
    }
    assert.match(
      onPointerMoveBody,
      /\bif\s*\(\s*e\.pointerType\s*===\s*["']touch["']\s*\)\s*\{[\s\S]{0,200}\bthis\.pointerActive\s*=\s*false[\s\S]{0,120}\bthis\.pointerOverUi\s*=\s*false[\s\S]{0,120}\bthis\.pointerNDC\.set\s*\(\s*-99\s*,\s*-99\s*\)/,
      "Mobile touch pointermove must clear pointerActive, pointerOverUi, and park pointerNDC offscreen",
    );
    const touchMoveBody = findFunctionBody(mainSrc, "onUserTouchMove");
    if (!touchMoveBody) {
      assert.fail("src/main.ts must define onUserTouchMove");
    }
    assert.match(
      touchMoveBody,
      /\bclearHoverLock\s*\(\s*\)/,
      "Mobile touch scrolling (onUserTouchMove) must invoke clearHoverLock()",
    );
    assert.match(
      mainSrc,
      /!\s*isTouchOrMobileInteraction\s*\(\s*e\.pointerType\s*\)[\s\S]{0,120}\bexperience\.resumeLiveHoverAt\s*\(/,
      "Mobile callout dismiss/leave must never trigger desktop resumeLiveHoverAt()",
    );
    const hidesMobilePin = cssRules.some(
      (r) =>
        r.mediaStack.some((m) => /max-width\s*:\s*960px/i.test(m)) &&
        /#hover-pin\b/.test(r.selector) &&
        /\bdisplay\s*:\s*none\b/i.test(r.body),
    );
    assert.ok(hidesMobilePin, "Mobile <= 960px CSS must hide #hover-pin");

    // 24d. All 14 canonical components remain raycastable once forcedHoverId is cleared
    assert.equal(ROBOT_COMPONENTS.length, 14, "Expected all 14 PyroBot components");
    assert.ok(
      ROBOT_COMPONENTS.some((c) => c.id === "rubber-wheels") &&
        ROBOT_COMPONENTS.some((c) => c.id === "tt-motors") &&
        ROBOT_COMPONENTS.some((c) => c.id === "arduino-uno-q"),
      "ROBOT_COMPONENTS must retain rubber-wheels and distinct sibling parts for post-dismiss hovering",
    );
  });

  it("25. Round 10: PyroBotExperience un-lifted hover-lift raycast fallback prevents lower-edge strobe while guaranteeing clear on dismiss, scroll, and chapter change", () => {
    // 25a. Hover lift records group.userData.lastHoverLiftY right where hoverLiftY is computed and applied
    assert.match(
      experienceSrc,
      /\bconst\s+hoverLiftY\s*=\s*rig\.hoverAmount\s*\*\s*\([^)]+\)[\s\S]{0,120}\bgroup\.userData\.lastHoverLiftY\s*=\s*hoverLiftY\b/,
      "PyroBotExperience.ts must record group.userData.lastHoverLiftY = hoverLiftY so raycasting can compensate for vertical hover lift",
    );

    // 25b. Both updateRaycasting() and pickComponentAt() implement the un-lifted raycast fallback
    //      (temporarily shifting raycaster.ray.origin.y += liftY, intersecting this.hoveredHitObject, and restoring -= liftY)
    for (const methodName of ["updateRaycasting", "pickComponentAt"] as const) {
      const methodBody = findFunctionBody(experienceSrc, methodName);
      if (!methodBody) {
        assert.fail(`PyroBotExperience.ts must define ${methodName}()`);
      }
      assert.match(
        methodBody,
        /\bthis\.cachedHoveredRig\s*&&\s*this\.hoveredHitObject\s*&&\s*this\.hoveredHitObject\.parent\b/,
        `${methodName}() must gate un-lifted fallback on live cachedHoveredRig & connected hoveredHitObject`,
      );
      assert.match(
        methodBody,
        /\bconst\s+liftY\s*=[\s\S]{0,160}\blastHoverLiftY\b[\s\S]{0,120}\bthis\.robot\.root\.scale\.y\b/,
        `${methodName}() must scale lastHoverLiftY by this.robot.root.scale.y`,
      );
      assert.match(
        methodBody,
        /\bthis\.raycaster\.ray\.origin\.y\s*\+=\s*liftY\b[\s\S]{0,200}\bconst\s+unliftedHits\s*=\s*this\.raycaster\.intersectObject\(\s*this\.hoveredHitObject\s*,\s*false\s*,?\s*\)[\s\S]{0,120}\bthis\.raycaster\.ray\.origin\.y\s*-=\s*liftY\b/,
        `${methodName}() must shift raycaster.ray.origin.y by +liftY, intersect this.hoveredHitObject, and restore -liftY`,
      );
      assert.match(
        methodBody,
        /\bunliftedHits\.length\s*>\s*0\s*&&\s*this\.isObjectWorldVisible\(\s*this\.hoveredHitObject\s*\)/,
        `${methodName}() must verify unliftedHits.length > 0 && isObjectWorldVisible(this.hoveredHitObject) before preserving hover`,
      );
    }

    // 25c. Guaranteed clear on dismiss, scroll, and chapter change: clearing cachedHoveredRig & hoveredHitObject
    //      disarms the un-lifted fallback immediately so a dismissed or scrolled-away wheel can never linger
    const expClearBody = findFunctionBody(experienceSrc, "clearHoverLock");
    if (!expClearBody) {
      assert.fail("PyroBotExperience.ts must define clearHoverLock()");
    }
    assert.match(
      expClearBody,
      /\bthis\.cachedHoveredRig\s*=\s*null\b/,
      "clearHoverLock() must clear this.cachedHoveredRig = null to disarm un-lifted hover fallback",
    );
    assert.match(
      expClearBody,
      /\bthis\.hoveredHitObject\s*=\s*null\b/,
      "clearHoverLock() must clear this.hoveredHitObject = null to disarm un-lifted hover fallback",
    );

    const setScrollBody = findFunctionBody(experienceSrc, "setScrollProgress");
    if (!setScrollBody) {
      assert.fail("PyroBotExperience.ts must define setScrollProgress()");
    }
    assert.match(
      setScrollBody,
      /\bthis\.clearHoverLock\s*\(\s*\)/,
      "setScrollProgress() must call clearHoverLock() on scroll/chapter release so un-lifted fallback cannot retain a prior part",
    );

    const updateChapterNavBody = findFunctionBody(mainSrc, "updateChapterNav");
    if (!updateChapterNavBody) {
      assert.fail("src/main.ts must define updateChapterNav()");
    }
    assertFullHoverResetContract(
      "updateChapterNav() chapter change un-lifted fallback clear",
      expandLocalHelpers(mainSrc, updateChapterNavBody),
    );
    for (const dismissFn of ["dismissComponentCallout", "closeSpecDrawer"] as const) {
      const fnBody = findFunctionBody(mainSrc, dismissFn);
      if (!fnBody) {
        assert.fail(`src/main.ts must define ${dismissFn}()`);
      }
      assertFullHoverResetContract(
        `${dismissFn}() un-lifted fallback clear`,
        expandLocalHelpers(mainSrc, fnBody),
      );
    }
  });

  it("26. Hover/callout dismiss stays clean during the slower Reassemble -> In Action transition on the 1650vh track without locking on wheels or arm parts", () => {
    const motionSrc = stripTsComments(readUtf8(MOTION_SYSTEM_TS_PATH));
    const chaptersCss = stripCssComments(readUtf8(CHAPTERS_CSS_PATH));
    const chaptersRules = extractCssRulesWithMedia(chaptersCss);

    // 26a. Scroll track & spacer stay synchronized on the extended track (>= 1350vh, including 1650vh)
    const trackRule = chaptersRules.find(
      (r) => r.mediaStack.length === 0 && r.selector === ".scroll-track",
    );
    const spacerRule = chaptersRules.find(
      (r) => r.mediaStack.length === 0 && r.selector === ".scroll-spacer",
    );
    assert.ok(trackRule, "chapters.css must define top-level .scroll-track rule");
    assert.ok(spacerRule, "chapters.css must define top-level .scroll-spacer rule");
    const trackVhMatch = /\bmin-height\s*:\s*(\d+)vh\b/i.exec(trackRule.body);
    const spacerVhMatch = /\bheight\s*:\s*(\d+)vh\b/i.exec(spacerRule.body);
    assert.ok(trackVhMatch, ".scroll-track must declare min-height in vh");
    assert.ok(spacerVhMatch, ".scroll-spacer must declare height in vh");
    const trackVh = Number(trackVhMatch[1]);
    const spacerVh = Number(spacerVhMatch[1]);
    assert.ok(
      trackVh >= 1350 && trackVh <= 2400,
      `Expected extended scroll track height (>= 1350vh, e.g. 1650vh), got ${trackVh}vh`,
    );
    assert.equal(
      spacerVh,
      trackVh,
      ".scroll-spacer height must match .scroll-track min-height so Reassemble -> In Action scroll progress never drifts",
    );

    // 26b. Contiguous Reassemble -> In Action handoff in both PyroBotExperience and main.ts,
    //      with scroll-unlock deltas strictly smaller than the Reassemble band width
    const expBuildStageBody = findFunctionBody(experienceSrc, "resolveBuildSubStage");
    const expChapterBody = findFunctionBody(experienceSrc, "resolveChapter");
    if (!expBuildStageBody || !expChapterBody) {
      assert.fail("PyroBotExperience.ts must define resolveBuildSubStage() and resolveChapter()");
    }
    const expDataFlowEnd = Number(
      /if\s*\(\s*scroll\s*<\s*([0-9.]+)\s*\)\s*return\s*["']data-flow["']/.exec(expBuildStageBody)?.[1],
    );
    const expReassembleEnd = Number(
      /if\s*\(\s*scroll\s*<\s*([0-9.]+)\s*\)\s*return\s*["']reassemble["']/.exec(expBuildStageBody)?.[1],
    );
    const expHowBuiltEnd = Number(
      /if\s*\(\s*scroll\s*<\s*([0-9.]+)\s*\)\s*return\s*["']how-built["']/.exec(expChapterBody)?.[1],
    );
    const expInActionEnd = Number(
      /if\s*\(\s*scroll\s*<\s*([0-9.]+)\s*\)\s*return\s*["']in-action["']/.exec(expChapterBody)?.[1],
    );
    const hoverUnlockDelta = Number(
      /\bconst\s+HOVER_UNLOCK_SCROLL_DELTA\s*=\s*([0-9.]+)/.exec(experienceSrc)?.[1],
    );
    assert.ok(
      Number.isFinite(expDataFlowEnd) &&
        Number.isFinite(expReassembleEnd) &&
        Number.isFinite(expHowBuiltEnd) &&
        Number.isFinite(expInActionEnd) &&
        expReassembleEnd > expDataFlowEnd &&
        expReassembleEnd === expHowBuiltEnd &&
        expInActionEnd > expHowBuiltEnd,
      "PyroBotExperience.ts must keep a contiguous positive Reassemble band ending cleanly at the how-built -> in-action boundary",
    );
    assert.ok(
      Number.isFinite(hoverUnlockDelta) &&
        hoverUnlockDelta > 0 &&
        hoverUnlockDelta < expReassembleEnd - expDataFlowEnd,
      `HOVER_UNLOCK_SCROLL_DELTA (${hoverUnlockDelta}) must be strictly smaller than the Reassemble band (${expReassembleEnd - expDataFlowEnd})`,
    );

    const mainBuildStageBody = findFunctionBody(mainSrc, "resolveBuildStageFromProgress");
    const mainChapterBody = findFunctionBody(mainSrc, "resolveChapterFromProgress");
    if (!mainBuildStageBody || !mainChapterBody) {
      assert.fail("src/main.ts must define resolveBuildStageFromProgress() and resolveChapterFromProgress()");
    }
    const mainDataFlowEnd = Number(
      /if\s*\(\s*progress\s*<\s*([0-9.]+)\s*\)\s*return\s*["']data-flow["']/.exec(mainBuildStageBody)?.[1],
    );
    const mainReassembleEnd = Number(
      /if\s*\(\s*progress\s*<\s*([0-9.]+)\s*\)\s*return\s*["']reassemble["']/.exec(mainBuildStageBody)?.[1],
    );
    const mainHowBuiltEnd = Number(
      /if\s*\(\s*progress\s*<\s*([0-9.]+)\s*\)\s*return\s*["']how-built["']/.exec(mainChapterBody)?.[1],
    );
    const mainInActionEnd = Number(
      /if\s*\(\s*progress\s*<\s*([0-9.]+)\s*\)\s*return\s*["']in-action["']/.exec(mainChapterBody)?.[1],
    );
    const scrollPinClearDelta = Number(
      /\bconst\s+SCROLL_PIN_CLEAR_DELTA\s*=\s*([0-9.]+)/.exec(mainSrc)?.[1],
    );
    assert.ok(
      Number.isFinite(mainDataFlowEnd) &&
        Number.isFinite(mainReassembleEnd) &&
        Number.isFinite(mainHowBuiltEnd) &&
        Number.isFinite(mainInActionEnd) &&
        mainReassembleEnd > mainDataFlowEnd &&
        mainReassembleEnd === mainHowBuiltEnd &&
        mainInActionEnd > mainHowBuiltEnd,
      "src/main.ts must keep a contiguous positive Reassemble band ending cleanly at the how-built -> in-action boundary",
    );
    assert.ok(
      Number.isFinite(scrollPinClearDelta) &&
        scrollPinClearDelta > 0 &&
        scrollPinClearDelta < mainReassembleEnd - mainDataFlowEnd,
      `SCROLL_PIN_CLEAR_DELTA (${scrollPinClearDelta}) must be strictly smaller than the Reassemble band (${mainReassembleEnd - mainDataFlowEnd})`,
    );

    // 26c. Wheel (rubber-wheels) and arm parts (blanket-arm, fire-blanket) stay dynamically tracked
    //      while reassembling and clear completely without lingering locks or stale hit objects
    for (const partId of ["rubber-wheels", "blanket-arm", "fire-blanket"] as const) {
      assert.ok(
        ROBOT_COMPONENTS.some((c) => c.id === partId),
        `ROBOT_COMPONENTS must include ${partId}`,
      );
    }
    const anchorBody = findFunctionBody(experienceSrc, "resolveHoveredAnchorWorldPosition");
    const raycastBody = findFunctionBody(experienceSrc, "updateRaycasting");
    const renderFrameBody = findFunctionBody(experienceSrc, "renderFrame");
    const setScrollBody = findFunctionBody(experienceSrc, "setScrollProgress");
    if (!anchorBody || !raycastBody || !renderFrameBody || !setScrollBody) {
      assert.fail(
        "PyroBotExperience.ts must define resolveHoveredAnchorWorldPosition(), updateRaycasting(), renderFrame(), and setScrollProgress()",
      );
    }
    assert.match(
      anchorBody,
      /activeId\s*===\s*["']fire-blanket["'][\s\S]*activeId\s*===\s*["']blanket-arm["'][\s\S]*activeId\s*===\s*["']rubber-wheels["']/,
      "resolveHoveredAnchorWorldPosition() must handle live anchors for fire-blanket, blanket-arm, and rubber-wheels",
    );
    assert.match(
      raycastBody,
      /\bconst\s+isTransitioningExplode\s*=\s*explodeProgress\s*>\s*0\.005\s*&&\s*explodeProgress\s*<\s*0\.995\b[\s\S]{0,260}\bisTransitioningExplode\s*\|\|\s*isScrollSettling\b/,
      "updateRaycasting() must continuously re-cast while parts are reassembling so moving wheels/arm parts never keep a stale cached rig",
    );
    assert.match(
      raycastBody,
      /if\s*\(\s*!\s*this\.forcedHoverId\s*&&\s*!\s*this\.pointerActive\s*\)\s*\{[\s\S]{0,260}\bthis\.hoveredId\s*=\s*null\b[\s\S]{0,120}\bthis\.cachedHoveredRig\s*=\s*null\b[\s\S]{0,120}\bthis\.hoveredAnchorObject\s*=\s*null\b[\s\S]{0,120}\bthis\.hoveredHitObject\s*=\s*null\b/,
      "updateRaycasting() must clear hoveredId, cachedHoveredRig, hoveredAnchorObject, and hoveredHitObject whenever unlocked pointer is inactive",
    );
    const chapterChangeHeader =
      /\bif\s*\(\s*chapter\s*!==\s*this\.lastResolvedChapter\s*\)\s*\{/.exec(renderFrameBody);
    assert.ok(
      chapterChangeHeader,
      "renderFrame() must detect chapter !== this.lastResolvedChapter across Reassemble -> In Action",
    );
    const chapterChangeBlock = extractBalancedBlock(
      renderFrameBody,
      chapterChangeHeader.index + chapterChangeHeader[0].lastIndexOf("{"),
    );
    assert.match(
      chapterChangeBlock,
      /\bthis\.clearHoverLock\s*\(\s*\)/,
      "renderFrame() chapter transition block must call this.clearHoverLock() for locked hover state",
    );
    assert.match(
      chapterChangeBlock,
      /\bthis\.hoveredId\s*=\s*null\b[\s\S]*\bthis\.cachedHoveredRig\s*=\s*null\b[\s\S]*\bthis\.hoveredAnchorObject\s*=\s*null\b[\s\S]*\bthis\.hoveredHitObject\s*=\s*null\b/,
      "renderFrame() chapter transition block must clear unlocked hoveredId, cachedHoveredRig, hoveredAnchorObject, and hoveredHitObject",
    );
    assert.match(
      setScrollBody,
      /\bthis\.forcedHoverId\s*!==\s*null[\s\S]{0,360}\bHOVER_UNLOCK_SCROLL_DELTA[\s\S]{0,120}\bthis\.clearHoverLock\s*\(\s*\)/,
      "setScrollProgress() must clear forcedHoverId once scrolling exceeds HOVER_UNLOCK_SCROLL_DELTA",
    );

    // 26d. Stage transition (applyBuildStageUI), chapter transition (updateChapterNav), and explicit
    //      dismiss paths release any wheel/arm callout cleanly and lift cooldown once scrolling continues
    const applyStageBody = findFunctionBody(mainSrc, "applyBuildStageUI");
    const updateChapterNavBody = findFunctionBody(mainSrc, "updateChapterNav");
    const handleFrameBody = findFunctionBody(mainSrc, "handleFrame");
    if (!applyStageBody || !updateChapterNavBody || !handleFrameBody) {
      assert.fail("src/main.ts must define applyBuildStageUI(), updateChapterNav(), and handleFrame()");
    }
    assert.match(
      applyStageBody.replace(/\r\n/g, "\n"),
      /\bprevStage\s*!==\s*null[\s\S]{0,420}\bclearHoverLock\s*\(\s*\)/,
      "applyBuildStageUI() must call clearHoverLock() across Data Flow -> Reassemble stage changes",
    );
    assertFullHoverResetContract(
      "Reassemble -> In Action updateChapterNav()",
      expandLocalHelpers(mainSrc, updateChapterNavBody),
    );
    assert.match(
      updateChapterNavBody,
      /\bprevChapter\s*===\s*["']how-built["']\s*&&\s*chapter\s*!==\s*["']how-built["'][\s\S]{0,180}\bclearManualExplodeOverride\s*\(\s*\)/,
      "Leaving how-built (Reassemble) into in-action must clear manualExplodeOverride cleanly",
    );
    assert.match(
      handleFrameBody,
      /\bMath\.abs\s*\(\s*t\.scrollProgress\s*-\s*pinnedAtScrollProgress\s*\)\s*>=\s*SCROLL_PIN_CLEAR_DELTA[\s\S]{0,140}\bclearHoverLock\s*\(/,
      "handleFrame() must clear pinned wheel/arm callouts past SCROLL_PIN_CLEAR_DELTA even during slow non-Lenis scrolls",
    );
    assert.match(
      handleFrameBody,
      /\bdismissedAtScrollProgress\s*!==\s*null\s*&&\s*Math\.abs\s*\(\s*t\.scrollProgress\s*-\s*dismissedAtScrollProgress\s*\)\s*>=\s*0\.004[\s\S]{0,140}\bcalloutDismissCooldownUntil\s*=\s*0\b/,
      "handleFrame() must lift calloutDismissCooldownUntil promptly once scrolling advances past a dismiss",
    );

    // 26e. motionSystem.ts never re-locks sequential part cards during Reassemble or In Action
    const disassembleEnd = Number(
      /\bconst\s+DISASSEMBLE_END_RATIO\s*=\s*([0-9.]+)/.exec(motionSrc)?.[1],
    );
    const dataFlowEnd = Number(
      /\bconst\s+DATA_FLOW_END_RATIO\s*=\s*([0-9.]+)/.exec(motionSrc)?.[1],
    );
    const howBuiltEnd = Number(
      /\bconst\s+HOW_BUILT_END_RATIO\s*=\s*([0-9.]+)/.exec(motionSrc)?.[1],
    );
    assert.ok(
      Number.isFinite(disassembleEnd) &&
        Number.isFinite(dataFlowEnd) &&
        Number.isFinite(howBuiltEnd) &&
        howBuiltEnd > dataFlowEnd &&
        dataFlowEnd > disassembleEnd,
      "motionSystem.ts must preserve monotonic Disassemble < Data Flow < Reassemble (HOW_BUILT_END_RATIO) ordering",
    );
    const syncExplodeBody = findFunctionBody(motionSrc, "syncExplodeInternal");
    if (!syncExplodeBody) {
      assert.fail("motionSystem.ts must define syncExplodeInternal()");
    }
    assert.match(
      syncExplodeBody,
      /\bconst\s+inDisassembleWindow\s*=\s*effectiveScroll\s*>=\s*DISASSEMBLE_START_RATIO\s*&&\s*effectiveScroll\s*<=?\s*DISASSEMBLE_END_RATIO\b[\s\S]{0,360}currentChapter\s*!==\s*["']how-built["']\s*\|\|\s*!\s*inDisassembleWindow[\s\S]{0,120}\bclearSequentialPartFocus\s*\(/,
      "motionSystem.ts must invoke clearSequentialPartFocus() throughout Reassemble and In Action so sequential previews never re-lock wheels or arm parts",
    );
  });
});
