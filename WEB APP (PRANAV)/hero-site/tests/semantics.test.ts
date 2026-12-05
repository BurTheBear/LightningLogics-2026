import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT_DIR = fileURLToPath(new URL("..", import.meta.url));
const SRC_DIR = path.join(ROOT_DIR, "src");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const PUBLIC_ENV_DIR = path.join(PUBLIC_DIR, "env");
const PUBLIC_MEDIA_DIR = path.join(PUBLIC_DIR, "media");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const DIST_ENV_DIR = path.join(DIST_DIR, "env");
const STYLES_DIR = path.join(ROOT_DIR, "src", "styles");
const SCENE_DIR = path.join(ROOT_DIR, "src", "scene");
const INDEX_HTML_PATH = path.join(ROOT_DIR, "index.html");
const CONNECT_HTML_PATH = path.join(ROOT_DIR, "connect.html");
const PACKAGE_JSON_PATH = path.join(ROOT_DIR, "package.json");
const MAIN_CSS_PATH = path.join(STYLES_DIR, "main.css");
const FONTS_CSS_PATH = path.join(STYLES_DIR, "fonts.css");
const TOKENS_CSS_PATH = path.join(STYLES_DIR, "tokens-base.css");
const NAV_HERO_CSS_PATH = path.join(STYLES_DIR, "nav-hero.css");
const CHAPTERS_CSS_PATH = path.join(STYLES_DIR, "chapters.css");
const OVERLAYS_MOBILE_CSS_PATH = path.join(STYLES_DIR, "overlays-mobile.css");
const ENVIRONMENT_TS_PATH = path.join(SCENE_DIR, "environment.ts");
const FIRE_EFFECT_TS_PATH = path.join(SCENE_DIR, "fireEffect.ts");
const KITCHEN_COUNTER_TS_PATH = path.join(SCENE_DIR, "kitchenCounter.ts");
const EXPERIENCE_TS_PATH = path.join(SCENE_DIR, "PyroBotExperience.ts");
const MOTION_SYSTEM_TS_PATH = path.join(SRC_DIR, "motion", "motionSystem.ts");
const STORY_TS_PATH = path.join(SRC_DIR, "data", "story.ts");
const MAIN_TS_PATH = path.join(SRC_DIR, "main.ts");
const PHONE_CONSOLE_TS_PATH = path.join(SRC_DIR, "ui", "phoneConsole.ts");
const AI_VISION_PREVIEW_TS_PATH = path.join(SRC_DIR, "ui", "aiVisionPreview.ts");
const SPEC_DRAWER_TS_PATH = path.join(SRC_DIR, "ui", "specDrawer.ts");
const SITE_MODALS_TS_PATH = path.join(SRC_DIR, "chapters", "siteModals.ts");
const LAZY_MODULES_TS_PATH = path.join(SRC_DIR, "chapters", "lazyModules.ts");
const ACTION_FILM_PLAYER_TS_PATH = path.join(SRC_DIR, "chapters", "actionFilmPlayer.ts");
const VITE_CONFIG_PATH = path.join(ROOT_DIR, "vite.config.ts");

const REQUIRED_MEDIA_STEMS = [
  "media/pyro-studio-hero",
  "media/pyro-kitchen-1-detect",
  "media/pyro-kitchen-2-deploy",
  "media/pyro-kitchen-3-smothered",
] as const;

const INITIAL_CORE_CSS_MODULES = [
  "fonts.css",
  "tokens-base.css",
  "nav-hero.css",
  "chapters.css",
  "overlays-mobile.css",
] as const;

const LAZY_CSS_MODULES = [
  "phone-vision.css",
  "spec-drawer.css",
  "site-modals.css",
  "action-film.css",
] as const;

const REQUIRED_CSS_MODULES = [
  ...INITIAL_CORE_CSS_MODULES,
  ...LAZY_CSS_MODULES,
] as const;

function readUtf8(filePath: string): string {
  return readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function listCssFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((entry) => entry.toLowerCase().endsWith(".css"))
    .sort()
    .map((entry) => path.join(dir, entry));
}

function collectJsonLdImageUrls(node: unknown, out: string[]): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsonLdImageUrls(item, out);
    }
    return;
  }
  if (node !== null && typeof node === "object") {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === "image") {
        if (typeof value === "string") {
          out.push(value);
        } else if (Array.isArray(value)) {
          for (const entry of value) {
            if (typeof entry === "string") {
              out.push(entry);
            } else if (
              entry !== null &&
              typeof entry === "object" &&
              typeof (entry as Record<string, unknown>).url === "string"
            ) {
              out.push((entry as Record<string, unknown>).url as string);
            }
          }
        } else if (
          value !== null &&
          typeof value === "object" &&
          typeof (value as Record<string, unknown>).url === "string"
        ) {
          out.push((value as Record<string, unknown>).url as string);
        }
      } else {
        collectJsonLdImageUrls(value, out);
      }
    }
  }
}

function extractCanonicalUrl(html: string): string {
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    if (/\brel=["']canonical["']/i.test(tag)) {
      const hrefMatch = /\bhref=["']([^"']+)["']/i.exec(tag);
      if (hrefMatch) {
        return hrefMatch[1].trim();
      }
    }
  }
  assert.fail('Missing <link rel="canonical" href="..."> in index.html');
}

function extractBraceBlock(source: string, openBraceIdx: number): string {
  assert.equal(source[openBraceIdx], "{", "Expected '{' at start of brace block");
  let depth = 1;
  let i = openBraceIdx + 1;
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
    if (ch === "{") depth += 1;
    else if (ch === "}") depth -= 1;
    i += 1;
  }
  assert.equal(depth, 0, "Unbalanced braces while inspecting TypeScript block");
  return source.slice(openBraceIdx, i);
}

function extractStudioEnvironmentReturnBlock(envSrc: string): string {
  const fnMatch = /\bexport\s+function\s+createStudioEnvironment\s*\([\s\S]*?\)\s*:\s*StudioEnvironment\s*\{/.exec(
    envSrc,
  );
  assert.ok(fnMatch, "Expected `export function createStudioEnvironment(...): StudioEnvironment` in src/scene/environment.ts");
  const fnBody = extractBraceBlock(envSrc, fnMatch.index + fnMatch[0].length - 1);
  const returnMatches = [...fnBody.matchAll(/\breturn\s*\{/g)];
  assert.ok(returnMatches.length > 0, "Expected `return { ... }` in createStudioEnvironment()");
  const lastReturn = returnMatches[returnMatches.length - 1];
  return extractBraceBlock(fnBody, lastReturn.index! + lastReturn[0].length - 1);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractElementById(html: string, id: string): string {
  const openRe = new RegExp(
    `<([a-zA-Z][\\w:-]*)\\b[^>]*\\bid=["']${escapeRegExp(id)}["'][^>]*>`,
    "i",
  );
  const openMatch = openRe.exec(html);
  assert.ok(openMatch, `Missing element with id="${id}" in index.html`);

  const tagName = openMatch[1];
  const startIndex = openMatch.index;
  if (
    /\/\s*>$/.test(openMatch[0]) ||
    /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i.test(tagName)
  ) {
    return openMatch[0];
  }
  let depth = 1;
  const tagTokenRe = new RegExp(`<(/?)${escapeRegExp(tagName)}\\b[^>]*>`, "gi");
  tagTokenRe.lastIndex = startIndex + openMatch[0].length;

  let token: RegExpExecArray | null;
  while ((token = tagTokenRe.exec(html)) !== null) {
    const isClosing = token[1] === "/";
    const isSelfClosing = /\/\s*>$/.test(token[0]);
    if (isClosing) {
      depth -= 1;
      if (depth === 0) {
        return html.slice(startIndex, tagTokenRe.lastIndex);
      }
    } else if (!isSelfClosing) {
      depth += 1;
    }
  }

  assert.fail(`Unclosed <${tagName} id="${id}"> element in index.html`);
}

function stripHtmlComments(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

function stripTags(htmlFragment: string): string {
  return htmlFragment.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function extractElementsByClass(html: string, className: string): string[] {
  const results: string[] = [];
  const openRe = new RegExp(
    `<([a-zA-Z][\\w:-]*)\\b[^>]*\\bclass=["'][^"']*\\b${escapeRegExp(className)}\\b[^"']*["'][^>]*>`,
    "gi",
  );
  let openMatch: RegExpExecArray | null;
  while ((openMatch = openRe.exec(html)) !== null) {
    const tagName = openMatch[1];
    const startIndex = openMatch.index;
    if (/\/\s*>$/.test(openMatch[0])) {
      results.push(openMatch[0]);
      continue;
    }
    let depth = 1;
    const tagTokenRe = new RegExp(`<(/?)${escapeRegExp(tagName)}\\b[^>]*>`, "gi");
    tagTokenRe.lastIndex = startIndex + openMatch[0].length;
    let token: RegExpExecArray | null;
    while ((token = tagTokenRe.exec(html)) !== null) {
      const isClosing = token[1] === "/";
      const isSelfClosing = /\/\s*>$/.test(token[0]);
      if (isClosing) {
        depth -= 1;
        if (depth === 0) {
          results.push(html.slice(startIndex, tagTokenRe.lastIndex));
          break;
        }
      } else if (!isSelfClosing) {
        depth += 1;
      }
    }
  }
  return results;
}

function extractElementsByTag(html: string, tagName: string): string[] {
  const results: string[] = [];
  const openRe = new RegExp(`<${escapeRegExp(tagName)}\\b[^>]*>`, "gi");
  let openMatch: RegExpExecArray | null;
  while ((openMatch = openRe.exec(html)) !== null) {
    const startIndex = openMatch.index;
    if (/\/\s*>$/.test(openMatch[0])) {
      results.push(openMatch[0]);
      continue;
    }
    let depth = 1;
    const tagTokenRe = new RegExp(`<(/?)${escapeRegExp(tagName)}\\b[^>]*>`, "gi");
    tagTokenRe.lastIndex = startIndex + openMatch[0].length;
    let token: RegExpExecArray | null;
    while ((token = tagTokenRe.exec(html)) !== null) {
      const isClosing = token[1] === "/";
      const isSelfClosing = /\/\s*>$/.test(token[0]);
      if (isClosing) {
        depth -= 1;
        if (depth === 0) {
          results.push(html.slice(startIndex, tagTokenRe.lastIndex));
          break;
        }
      } else if (!isSelfClosing) {
        depth += 1;
      }
    }
  }
  return results;
}

interface CssRuleBlock {
  selector: string;
  body: string;
}

/**
 * Walks comment-stripped CSS (including nested @media / @supports / @layer blocks)
 * and collects leaf selector -> declaration blocks.
 */
function extractCssRuleBlocks(css: string): CssRuleBlock[] {
  const rules: CssRuleBlock[] = [];
  let i = 0;

  function parseChunk(endIndex: number): void {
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

      // Opening '{': locate matching closing '}'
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
          i += 1;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === "{") {
          depth += 1;
        } else if (ch === "}") {
          depth -= 1;
        }
        i += 1;
      }
      const bodyEnd = i - 1;

      if (/^@(?:media|supports|layer|container|document)\b/i.test(header)) {
        const saved = i;
        i = bodyStart;
        parseChunk(bodyEnd);
        i = saved;
      } else if (!header.startsWith("@")) {
        rules.push({ selector: header, body: css.slice(bodyStart, bodyEnd) });
      }
    }
  }

  parseChunk(css.length);
  return rules;
}

function selectorTargetsClassDirectly(selectorList: string, className: string): boolean {
  const targetRe = new RegExp(`\\.${escapeRegExp(className)}(?:$|[.:#[\\s]*$)`);
  return selectorList
    .split(",")
    .map((part) => part.trim())
    .some((part) => {
      const normalized = part.replace(/:[a-zA-Z-]+(?:\([^)]*\))?/g, "").trim();
      return targetRe.test(normalized);
    });
}

/**
 * Strips `@media print { ... }` blocks from comment-stripped CSS so screen
 * typography & visual invariants aren't conflated with physical print `pt` rules.
 */
function stripPrintMediaBlocks(css: string): string {
  let out = "";
  let i = 0;
  const re = /@media\s+print\b[^{]*\{/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(css)) !== null) {
    out += css.slice(i, match.index);
    let depth = 1;
    let j = match.index + match[0].length;
    let quote: string | null = null;
    while (j < css.length && depth > 0) {
      const ch = css[j];
      if (quote) {
        if (ch === "\\" && j + 1 < css.length) {
          j += 2;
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
      j += 1;
    }
    i = j;
    re.lastIndex = j;
  }
  out += css.slice(i);
  return out;
}

function splitTopLevelCommas(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  let quote: string | null = null;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (quote) {
      if (ch === "\\" && i + 1 < value.length) {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}

function parseAbsoluteCssPx(token: string): number | null {
  const trimmed = token.trim().replace(/\s*!important$/i, "").trim();
  const pxMatch = /^([+-]?\d*\.?\d+)px$/i.exec(trimmed);
  if (pxMatch) return Number.parseFloat(pxMatch[1]);
  const remMatch = /^([+-]?\d*\.?\d+)rem$/i.exec(trimmed);
  if (remMatch) return Number.parseFloat(remMatch[1]) * 16;
  return null;
}

function extractMinFontSizePx(rawValue: string): number | null {
  const cleaned = rawValue.trim().replace(/\s*!important$/i, "").trim();
  const direct = parseAbsoluteCssPx(cleaned);
  if (direct !== null) return direct;

  // var(--token, fallback)
  const varFallback = /^var\(\s*--[\w-]+\s*,\s*([^)]+)\)$/i.exec(cleaned);
  if (varFallback) {
    return parseAbsoluteCssPx(varFallback[1]);
  }

  // clamp(min, preferred, max) -> inspect min bound
  const clampMatch = /^clamp\(([\s\S]+)\)$/i.exec(cleaned);
  if (clampMatch) {
    const args = splitTopLevelCommas(clampMatch[1]);
    if (args.length >= 1) return parseAbsoluteCssPx(args[0]);
  }

  // max(a, b, ...) -> effective minimum is the largest absolute floor argument
  const maxMatch = /^max\(([\s\S]+)\)$/i.exec(cleaned);
  if (maxMatch) {
    const args = splitTopLevelCommas(maxMatch[1])
      .map((a) => parseAbsoluteCssPx(a))
      .filter((v): v is number => v !== null);
    if (args.length > 0) return Math.max(...args);
  }

  return null;
}

describe("PyroBot architectural & semantic invariants", () => {
  it("1. Consistent modern media assets exist as non-empty files in public/ (pyro-action.mp4 + AVIF/WebP pairs, no duplicate pyro-demo.mp4)", () => {
    const actionVideoPath = path.join(PUBLIC_DIR, "pyro-action.mp4");
    assert.ok(existsSync(actionVideoPath), "Missing required public/pyro-action.mp4");
    const videoStats = statSync(actionVideoPath);
    assert.ok(videoStats.isFile(), "Expected regular file for public/pyro-action.mp4");
    assert.ok(videoStats.size > 0, "public/pyro-action.mp4 must be non-empty");

    const deletedDemoPath = path.join(PUBLIC_DIR, "pyro-demo.mp4");
    assert.equal(
      existsSync(deletedDemoPath),
      false,
      "Duplicate public/pyro-demo.mp4 must be removed per SPEC §1.6",
    );

    for (const stem of REQUIRED_MEDIA_STEMS) {
      for (const ext of ["avif", "webp"] as const) {
        const relPath = `${stem}.${ext}`;
        const fullPath = path.join(PUBLIC_DIR, ...relPath.split("/"));
        assert.ok(
          existsSync(fullPath),
          `Missing required optimized media asset: public/${relPath} (SPEC §2.3)`,
        );
        const stats = statSync(fullPath);
        assert.ok(stats.isFile(), `Expected regular file for public/${relPath}`);
        assert.ok(stats.size > 0, `Public media asset must be non-empty: public/${relPath}`);
      }
    }
  });

  it("2. index.html enforces dark theme-color (#050608 or #000000), valid JSON-LD with absolute HTTPS images, dark glassmorphism (backdrop-filter: blur) with zero active -webkit-text-stroke or gradient-text in CSS, and aligned autonomous 180° pre-spread blanket copy", () => {
    const html = readUtf8(INDEX_HTML_PATH);

    // Dark theme-color="#050608" (or "#000000")
    const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
    const themeColorTag = metaTags.find((tag) => /\bname=["']theme-color["']/i.test(tag));
    assert.ok(themeColorTag, 'Missing <meta name="theme-color"> tag in index.html');
    const themeColorContent = /\bcontent=["']([^"']+)["']/i.exec(themeColorTag)?.[1]?.trim();
    const allowedDarkThemeColors = new Set(["#050608", "#000000"]);
    assert.ok(
      typeof themeColorContent === "string" &&
        allowedDarkThemeColors.has(themeColorContent.toUpperCase()),
      `Expected dark theme-color ("#050608" or "#000000"), found "${themeColorContent}"`,
    );

    // Valid JSON-LD <script type="application/ld+json"> with absolute HTTPS image URLs
    const jsonLdMatches = [
      ...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi),
    ];
    assert.ok(jsonLdMatches.length >= 1, 'Expected at least one <script type="application/ld+json"> in index.html');

    const imageUrls: string[] = [];
    for (const match of jsonLdMatches) {
      const rawJson = match[1].trim();
      assert.ok(rawJson.length > 0, "JSON-LD script block must not be empty");
      let parsed: unknown;
      assert.doesNotThrow(() => {
        parsed = JSON.parse(rawJson);
      }, "JSON-LD block must contain valid JSON");
      assert.ok(parsed !== null && typeof parsed === "object", "JSON-LD root must be a JSON object");
      assert.equal(
        (parsed as Record<string, unknown>)["@context"],
        "https://schema.org",
        'JSON-LD @context must be "https://schema.org"',
      );
      collectJsonLdImageUrls(parsed, imageUrls);
    }

    assert.ok(imageUrls.length >= 1, "JSON-LD must declare at least one image URL");
    for (const imageUrl of imageUrls) {
      let parsedUrl: URL;
      assert.doesNotThrow(() => {
        parsedUrl = new URL(imageUrl);
      }, `JSON-LD image URL must be a valid absolute URL: "${imageUrl}"`);
      assert.equal(
        parsedUrl!.protocol,
        "https:",
        `JSON-LD image URL must use absolute HTTPS: "${imageUrl}"`,
      );
      assert.ok(parsedUrl!.hostname.length > 0, `JSON-LD image URL must have a hostname: "${imageUrl}"`);
    }

    // Intentional dark glassmorphism (backdrop-filter: blur) and ZERO active -webkit-text-stroke or gradient-text across all CSS files
    const cssFiles = listCssFiles(STYLES_DIR);
    assert.ok(cssFiles.length >= REQUIRED_CSS_MODULES.length, "Expected modular CSS files in src/styles/");

    let glassmorphismRuleCount = 0;

    for (const cssFile of cssFiles) {
      const relCssPath = path.relative(ROOT_DIR, cssFile);
      const strippedCss = stripCssComments(readUtf8(cssFile));

      const backdropBlurMatches = strippedCss.match(/(?:-webkit-)?backdrop-filter\s*:\s*[^;}]*\bblur\s*\(/gi);
      if (backdropBlurMatches) {
        glassmorphismRuleCount += backdropBlurMatches.length;
      }

      for (const match of strippedCss.matchAll(
        /-webkit-text-stroke(?:-width|-color)?\s*:\s*([^;}]+)/gi,
      )) {
        const value = match[1].trim().replace(/\s*!important$/i, "").trim();
        assert.ok(
          /^(?:0(?:px)?|none)$/i.test(value),
          `Found forbidden non-zero -webkit-text-stroke in ${relCssPath}: ${match[0].trim()}`,
        );
      }

      const bgClipText = strippedCss.match(/(?:-webkit-)?background-clip\s*:\s*text\b/gi);
      assert.equal(
        bgClipText,
        null,
        `Found forbidden gradient-text anti-pattern in ${relCssPath}: ${bgClipText?.join(", ")}`,
      );

      const transparentTextFill = strippedCss.match(/-webkit-text-fill-color\s*:\s*transparent\b/gi);
      assert.equal(
        transparentTextFill,
        null,
        `Found forbidden transparent text-fill gradient-text anti-pattern in ${relCssPath}: ${transparentTextFill?.join(", ")}`,
      );
    }

    assert.ok(
      glassmorphismRuleCount >= 1,
      "Expected intentional dark glassmorphism (backdrop-filter: blur(...)) in src/styles/*.css",
    );

    // Align with autonomous >80% fire-confidence deployment, instant E-stop override,
    // and single straight 180° arm carrying a pre-spread attached fire blanket.
    const visibleHtml = stripHtmlComments(html);
    assert.doesNotMatch(
      visibleHtml,
      /asks a chef before it acts/i,
      'index.html must not contain legacy "asks a chef before it acts" wording',
    );
    assert.doesNotMatch(
      visibleHtml,
      /\b(?:claw|claws|gripper|grippers)\b/i,
      'index.html must not contain legacy "claw" or "gripper" wording (Pyro uses a single straight 180° arm with a pre-spread attached fire blanket)',
    );
    assert.match(
      visibleHtml,
      /\bautonomous(?:ly)?\b/i,
      "index.html must document autonomous deployment above 80% fire confidence",
    );
    assert.match(
      visibleHtml,
      /80%/,
      "index.html must document the 80% fire-confidence autonomous deployment threshold",
    );
    assert.match(
      visibleHtml,
      /180\s*(?:°|deg)/i,
      "index.html must document the single straight 180° pivoting blanket arm",
    );
    assert.match(
      visibleHtml,
      /(?:pre[-\s]?spread|spread[-\s]?out)/i,
      "index.html must document the pre-spread / spread-out attached fire blanket",
    );
    assert.match(
      visibleHtml,
      /e-stop|emergency stop/i,
      "index.html must document the instant Emergency Stop override",
    );
  });

  it("3. All 9 CSS modules (5 initial core + 4 lazy) exist on disk, main.css statically imports only the 5 initial core modules in canonical order, and every lazy TS owner imports its lazy CSS", () => {
    assert.ok(existsSync(MAIN_CSS_PATH), "Missing src/styles/main.css");
    const mainCss = stripCssComments(readUtf8(MAIN_CSS_PATH));

    const importedModules = [
      ...mainCss.matchAll(/@import\s+(?:url\(\s*)?["']\.\/([^"']+\.css)["']\s*\)?\s*;/g),
    ].map((match) => match[1]);

    // All 9 modular CSS files (5 initial core + 4 lazy) must exist and be non-empty on disk
    assert.equal(REQUIRED_CSS_MODULES.length, 9, "Expected 9 canonical modular CSS files (5 core + 4 lazy)");
    for (const moduleName of REQUIRED_CSS_MODULES) {
      const modulePath = path.join(STYLES_DIR, moduleName);
      assert.ok(existsSync(modulePath), `Missing modular CSS file: src/styles/${moduleName}`);
      const stats = statSync(modulePath);
      assert.ok(stats.isFile(), `Expected regular file for src/styles/${moduleName}`);
      assert.ok(stats.size > 0, `Modular CSS file must be non-empty: src/styles/${moduleName}`);
    }

    // Every statically imported local CSS file in main.css must exist and be non-empty
    for (const imported of importedModules) {
      const importedPath = path.join(STYLES_DIR, imported);
      assert.ok(existsSync(importedPath), `Imported CSS file missing on disk: src/styles/${imported}`);
      assert.ok(statSync(importedPath).size > 0, `Imported CSS file is empty: src/styles/${imported}`);
    }

    // main.css must NOT eagerly bundle ANY of the 4 lazy CSS modules into the initial Hero stylesheet
    for (const lazyModule of LAZY_CSS_MODULES) {
      assert.equal(
        importedModules.includes(lazyModule),
        false,
        `src/styles/main.css must not statically @import "./${lazyModule}" (deferred lazily by its feature module)`,
      );
    }

    // main.css must statically import ONLY the 5 initial core CSS modules in canonical cascade order
    assert.deepEqual(
      importedModules,
      [...INITIAL_CORE_CSS_MODULES],
      "src/styles/main.css must statically import the 5 initial core modular CSS files (fonts, tokens-base, nav-hero, chapters, overlays-mobile) in canonical order",
    );

    // Every lazy TS owner must import its corresponding lazy CSS file so Vite injects it on demand
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const lazyCssOwners: ReadonlyArray<readonly [string, string, string]> = [
      ["src/ui/phoneConsole.ts", PHONE_CONSOLE_TS_PATH, "phone-vision.css"],
      ["src/ui/aiVisionPreview.ts", AI_VISION_PREVIEW_TS_PATH, "phone-vision.css"],
      ["src/ui/specDrawer.ts", SPEC_DRAWER_TS_PATH, "spec-drawer.css"],
      ["src/chapters/siteModals.ts", SITE_MODALS_TS_PATH, "site-modals.css"],
      ["src/chapters/actionFilmPlayer.ts", ACTION_FILM_PLAYER_TS_PATH, "action-film.css"],
    ];

    for (const [label, filePath, cssName] of lazyCssOwners) {
      assert.ok(existsSync(filePath), `Missing lazy TS owner: ${label}`);
      const src = stripTsComments(readUtf8(filePath));
      const importRe = new RegExp(
        `^\\s*import\\s+["']\\.\\.\\/styles\\/${escapeRegExp(cssName)}["']\\s*;?`,
        "m",
      );
      assert.match(
        src,
        importRe,
        `${label} must import "../styles/${cssName}" so the lazy ${cssName} chunk loads on demand`,
      );
    }
  });

  it("4. public/robots.txt and public/sitemap.xml exist and reference the canonical URL", () => {
    const html = readUtf8(INDEX_HTML_PATH);
    const canonicalUrl = extractCanonicalUrl(html);
    const canonicalParsed = new URL(canonicalUrl);
    assert.equal(canonicalParsed.protocol, "https:", `Canonical URL must use HTTPS: ${canonicalUrl}`);

    const robotsPath = path.join(PUBLIC_DIR, "robots.txt");
    const sitemapPath = path.join(PUBLIC_DIR, "sitemap.xml");

    assert.ok(existsSync(robotsPath), "Missing public/robots.txt");
    assert.ok(existsSync(sitemapPath), "Missing public/sitemap.xml");

    const robotsTxt = readUtf8(robotsPath);
    const sitemapXml = readUtf8(sitemapPath);

    assert.ok(robotsTxt.trim().length > 0, "public/robots.txt must not be empty");
    assert.ok(sitemapXml.trim().length > 0, "public/sitemap.xml must not be empty");

    const expectedSitemapUrl = new URL("sitemap.xml", canonicalUrl).href;
    assert.match(robotsTxt, /^User-agent:\s*\*/im, "public/robots.txt must declare User-agent: *");
    assert.match(
      robotsTxt,
      new RegExp(`^Sitemap:\\s*${expectedSitemapUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "im"),
      `public/robots.txt must reference canonical sitemap URL: ${expectedSitemapUrl}`,
    );

    assert.match(sitemapXml, /<urlset\b/i, "public/sitemap.xml must contain a <urlset> root element");
    const locMatches = [...sitemapXml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    assert.ok(locMatches.length >= 1, "public/sitemap.xml must contain at least one <loc> entry");
    assert.ok(
      locMatches.includes(canonicalUrl),
      `public/sitemap.xml must reference canonical URL "${canonicalUrl}" (found: ${locMatches.join(", ")})`,
    );
  });

  it("5. index.html defines 768x432 on #ai-vision-canvas, data-signal-bus=\"wifi\" in #signal-legend, and .deploy-scrubber-row in #deploy-scrubber-bar", () => {
    const html = readUtf8(INDEX_HTML_PATH);

    // #ai-vision-canvas must declare width="768" and height="432"
    const canvasTags = html.match(/<canvas\b[^>]*>/gi) ?? [];
    const visionCanvasTag = canvasTags.find((tag) => /\bid=["']ai-vision-canvas["']/i.test(tag));
    assert.ok(visionCanvasTag, 'Missing <canvas id="ai-vision-canvas"> in index.html');
    assert.match(
      visionCanvasTag,
      /\bwidth=["']768["']/i,
      `Expected width="768" on #ai-vision-canvas, found: ${visionCanvasTag}`,
    );
    assert.match(
      visionCanvasTag,
      /\bheight=["']432["']/i,
      `Expected height="432" on #ai-vision-canvas, found: ${visionCanvasTag}`,
    );

    // #signal-legend must contain data-signal-bus="wifi"
    const signalLegendBlock = extractElementById(html, "signal-legend");
    assert.match(
      signalLegendBlock,
      /\bdata-signal-bus=["']wifi["']/i,
      'Expected data-signal-bus="wifi" inside #signal-legend in index.html',
    );

    // #deploy-scrubber-bar must contain .deploy-scrubber-row
    const deployScrubberBarBlock = extractElementById(html, "deploy-scrubber-bar");
    assert.match(
      deployScrubberBarBlock,
      /\bclass=["'][^"']*\bdeploy-scrubber-row\b[^"']*["']/i,
      "Expected .deploy-scrubber-row inside #deploy-scrubber-bar in index.html",
    );
  });

  it("6. ZERO gradient-text (background-clip set to text) anti-patterns exist across all modular CSS files", () => {
    const cssFilesToCheck = new Set<string>([
      ...REQUIRED_CSS_MODULES.map((name) => path.join(STYLES_DIR, name)),
      ...listCssFiles(STYLES_DIR),
    ]);

    for (const modulePath of cssFilesToCheck) {
      assert.ok(existsSync(modulePath), `Missing modular CSS file: ${path.relative(ROOT_DIR, modulePath)}`);

      const relCssPath = path.relative(ROOT_DIR, modulePath);
      const strippedCss = stripCssComments(readUtf8(modulePath));

      const bgClipText = strippedCss.match(/(?:-webkit-)?background-clip\s*:\s*text\b/gi);
      assert.equal(
        bgClipText,
        null,
        `Found forbidden gradient-text anti-pattern in ${relCssPath}: ${bgClipText?.join(", ")}`,
      );

      const transparentTextFill = strippedCss.match(/-webkit-text-fill-color\s*:\s*transparent\b/gi);
      assert.equal(
        transparentTextFill,
        null,
        `Found forbidden transparent text-fill gradient-text anti-pattern in ${relCssPath}: ${transparentTextFill?.join(", ")}`,
      );
    }
  });

  it("7. All 5 modal/drawer/panel close buttons render inline <svg> icons without raw unicode × text, and #btn-film-speed & #film-scrub-tooltip exist", () => {
    const html = readUtf8(INDEX_HTML_PATH);

    const closeButtonIds = [
      "command-close",
      "btn-film-close",
      "spec-drawer-close",
      "media-modal-close",
      "shortcuts-close",
    ] as const;

    for (const id of closeButtonIds) {
      const buttonBlock = extractElementById(html, id);
      assert.match(
        buttonBlock,
        /<svg\b[^>]*>[\s\S]*?<\/svg>/i,
        `Expected #${id} in index.html to render an inline <svg> icon`,
      );

      const textNodes = buttonBlock.replace(/<[^>]*>/g, "");
      assert.doesNotMatch(
        textNodes,
        /×|&times;|&#215;|&#x0*d7;/i,
        `Expected #${id} in index.html not to contain a raw unicode "×" text node`,
      );
    }

    for (const controlId of ["btn-film-speed", "film-scrub-tooltip"] as const) {
      const controlBlock = extractElementById(html, controlId);
      assert.ok(controlBlock.length > 0, `Expected #${controlId} to exist in index.html`);
    }
  });

  it('8. No <li> in #data-flow-steps carries role="button" directly, and no .chapter-dot button in #chapter-dots carries a native title= attribute', () => {
    const html = readUtf8(INDEX_HTML_PATH);

    // Valid ARIA list -> listitem -> button nesting: <li> elements in #data-flow-steps must not carry role="button" directly
    const dataFlowStepsBlock = extractElementById(html, "data-flow-steps");
    const liOpeningTags = dataFlowStepsBlock.match(/<li\b[^>]*>/gi) ?? [];
    assert.ok(liOpeningTags.length >= 1, "Expected at least one <li> element inside #data-flow-steps in index.html");

    for (const liTag of liOpeningTags) {
      assert.doesNotMatch(
        liTag,
        /(?:^|\s)role\s*=\s*(?:["']button["']|button(?:\s|>|\/|$))/i,
        `Found forbidden role="button" directly on <li> inside #data-flow-steps: ${liTag}`,
      );
    }

    // Prevent double tooltip collision with .chapter-dot::after: .chapter-dot buttons in #chapter-dots must not carry a native title= attribute
    const chapterDotsBlock = extractElementById(html, "chapter-dots");
    const buttonOpeningTags = chapterDotsBlock.match(/<button\b[^>]*>/gi) ?? [];
    const chapterDotButtons = buttonOpeningTags.filter((tag) =>
      /(?:^|\s)class\s*=\s*["'][^"']*\bchapter-dot\b[^"']*["']/i.test(tag),
    );
    assert.ok(
      chapterDotButtons.length >= 1,
      "Expected at least one .chapter-dot <button> inside #chapter-dots in index.html",
    );

    for (const buttonTag of chapterDotButtons) {
      assert.doesNotMatch(
        buttonTag,
        /(?:^|\s)title\s*=/i,
        `Found forbidden native title= attribute on .chapter-dot button inside #chapter-dots: ${buttonTag}`,
      );
    }
  });

  it("9. index.html defines #parallax-grid-veil for multi-layer parallax", () => {
    const html = readUtf8(INDEX_HTML_PATH);
    const htmlWithoutComments = stripHtmlComments(html);

    assert.match(
      htmlWithoutComments,
      /<[a-zA-Z][\w:-]*\b[^>]*\bid=["']parallax-grid-veil["'][^>]*>/i,
      "Missing #parallax-grid-veil element in index.html for multi-layer parallax",
    );
  });

  it('10. package.json defines "test": "node --test tests/*.test.ts" so npm test works (SPEC §0)', () => {
    assert.ok(existsSync(PACKAGE_JSON_PATH), "Missing package.json");
    const pkg = JSON.parse(readUtf8(PACKAGE_JSON_PATH)) as {
      scripts?: Record<string, string>;
    };
    const scripts = pkg.scripts;
    if (!scripts || typeof scripts !== "object") {
      assert.fail("package.json must define scripts");
    }
    assert.equal(
      scripts.test,
      "node --test tests/*.test.ts",
      `Expected package.json scripts.test to be "node --test tests/*.test.ts", got ${JSON.stringify(scripts.test)}`,
    );
  });

  it("11. No data-lenis-prevent or inner scroll trap on .what-editorial or .why-showcase (SPEC §1.1)", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));

    for (const panelClass of ["what-editorial", "why-showcase"] as const) {
      const openingTags =
        html.match(
          new RegExp(
            `<[a-zA-Z][\\w:-]*\\b[^>]*\\bclass=["'][^"']*\\b${escapeRegExp(panelClass)}\\b[^"']*["'][^>]*>`,
            "gi",
          ),
        ) ?? [];

      assert.ok(
        openingTags.length >= 1,
        `Expected element with class "${panelClass}" in index.html`,
      );

      for (const tag of openingTags) {
        assert.doesNotMatch(
          tag,
          /\bdata-lenis-prevent\b/i,
          `Scroll trap regression: .${panelClass} must not carry data-lenis-prevent (${tag})`,
        );
      }
    }

    for (const cssFile of listCssFiles(STYLES_DIR)) {
      const relCssPath = path.relative(ROOT_DIR, cssFile);
      const rules = extractCssRuleBlocks(stripCssComments(readUtf8(cssFile)));

      for (const rule of rules) {
        for (const panelClass of ["what-editorial", "why-showcase"] as const) {
          if (!selectorTargetsClassDirectly(rule.selector, panelClass)) continue;

          assert.doesNotMatch(
            rule.body,
            /\boverflow(?:-y)?\s*:\s*(?:auto|scroll)\b/i,
            `Inner scroll trap in ${relCssPath} (${rule.selector}): remove overflow-y/overflow auto|scroll`,
          );
          assert.doesNotMatch(
            rule.body,
            /\boverscroll-behavior(?:-y)?\s*:\s*contain\b/i,
            `Inner scroll trap in ${relCssPath} (${rule.selector}): remove overscroll-behavior: contain`,
          );

          for (const maxHeightMatch of rule.body.matchAll(/\bmax-height\s*:\s*([^;}]+)/gi)) {
            const val = maxHeightMatch[1].trim().replace(/\s*!important$/i, "").trim();
            assert.ok(
              /^(?:none|unset|initial)$/i.test(val),
              `Inner scroll trap in ${relCssPath} (${rule.selector}): remove viewport-clamping max-height: ${val}`,
            );
          }
        }
      }
    }
  });

  it('12. Both <video> elements use preload="none" with a poster, and public/pyro-demo.mp4 does not exist (SPEC §1.6 & §1.10)', () => {
    assert.equal(
      existsSync(path.join(PUBLIC_DIR, "pyro-demo.mp4")),
      false,
      "Duplicate public/pyro-demo.mp4 must not exist",
    );

    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    assert.doesNotMatch(
      html,
      /pyro-demo\.mp4/i,
      "index.html must not reference deleted pyro-demo.mp4",
    );

    const videoOpeningTags = html.match(/<video\b[^>]*>/gi) ?? [];
    assert.ok(
      videoOpeningTags.length >= 2,
      `Expected both <video> elements (#action-film-video and #pyro-demo-video) in index.html, found ${videoOpeningTags.length}`,
    );

    const requiredVideoIds = ["action-film-video", "pyro-demo-video"] as const;
    for (const videoId of requiredVideoIds) {
      assert.ok(
        videoOpeningTags.some((tag) =>
          new RegExp(`\\bid=["']${escapeRegExp(videoId)}["']`, "i").test(tag),
        ),
        `Missing <video id="${videoId}"> in index.html`,
      );
    }

    for (const tag of videoOpeningTags) {
      assert.match(
        tag,
        /\bpreload=["']none["']/i,
        `Every <video> must declare preload="none" to prevent range-request downloads on load: ${tag}`,
      );
      assert.doesNotMatch(
        tag,
        /\bpreload=["'](?:metadata|auto)["']/i,
        `Forbidden preload="metadata"|"auto" on <video>: ${tag}`,
      );
      assert.match(
        tag,
        /\bposter=["'][^"']+["']/i,
        `Every <video> must declare a poster image: ${tag}`,
      );
    }
  });

  it("13. Self-hosted Archivo WOFF2 font preload and zero Google Fonts external links (SPEC §2.5 & §3.2)", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));

    // Zero external Google Fonts links or preconnects
    assert.doesNotMatch(
      html,
      /fonts\.googleapis\.com/i,
      "index.html must not load external fonts from fonts.googleapis.com",
    );
    assert.doesNotMatch(
      html,
      /fonts\.gstatic\.com/i,
      "index.html must not preconnect to fonts.gstatic.com",
    );

    // Self-hosted Archivo WOFF2 preload link pointing to an existing file in public/
    const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];
    const archivoPreloadTag = linkTags.find(
      (tag) =>
        /\brel=["']preload["']/i.test(tag) &&
        /\bas=["']font["']/i.test(tag) &&
        /\btype=["']font\/woff2["']/i.test(tag) &&
        /\bcrossorigin\b/i.test(tag) &&
        /\bhref=["'][^"']*archivo[^"']*\.woff2["']/i.test(tag),
    );
    if (!archivoPreloadTag) {
      assert.fail(
        'index.html must include <link rel="preload" as="font" type="font/woff2" crossorigin href="...archivo...woff2">',
      );
    }

    const hrefMatch = /\bhref=["']([^"']+)["']/i.exec(archivoPreloadTag);
    if (!hrefMatch) {
      assert.fail("Archivo font preload link must have a valid href");
    }
    const href = hrefMatch[1].trim();
    assert.doesNotMatch(
      href,
      /^https?:\/\//i,
      `Archivo font preload must be self-hosted (relative path), got: ${href}`,
    );

    const relFontPath = href.replace(/^\.?\//, "");
    const fontFilePath = path.join(PUBLIC_DIR, ...relFontPath.split("/"));
    assert.ok(
      existsSync(fontFilePath),
      `Preloaded self-hosted Archivo font missing at public/${relFontPath}`,
    );
    assert.ok(
      statSync(fontFilePath).size > 0,
      `Preloaded self-hosted Archivo font is empty at public/${relFontPath}`,
    );

    // src/styles/fonts.css declares Archivo + size-adjusted Archivo Fallback
    assert.ok(existsSync(FONTS_CSS_PATH), "Missing src/styles/fonts.css");
    const fontsCss = stripCssComments(readUtf8(FONTS_CSS_PATH));
    assert.match(fontsCss, /@font-face\b/i, "src/styles/fonts.css must declare @font-face rules");
    assert.match(
      fontsCss,
      /font-family\s*:\s*["']?Archivo["']?\s*;/i,
      'src/styles/fonts.css must declare font-family: "Archivo"',
    );
    assert.match(
      fontsCss,
      /font-display\s*:\s*swap\b/i,
      "src/styles/fonts.css must use font-display: swap",
    );
    assert.match(
      fontsCss,
      /\.woff2\b/i,
      "src/styles/fonts.css must reference a self-hosted .woff2 file",
    );
    assert.match(
      fontsCss,
      /font-family\s*:\s*["']?Archivo Fallback["']?\s*;/i,
      'src/styles/fonts.css must declare a size-adjusted "Archivo Fallback" @font-face',
    );
    assert.match(
      fontsCss,
      /\bsize-adjust\s*:/i,
      'src/styles/fonts.css "Archivo Fallback" must configure size-adjust to prevent layout shift',
    );

    // src/styles/tokens-base.css wires Archivo typography
    const tokensCss = stripCssComments(readUtf8(TOKENS_CSS_PATH));
    assert.match(
      tokensCss,
      /\bArchivo\b/,
      'src/styles/tokens-base.css must reference "Archivo" typography',
    );
  });

  it("14. Real site <footer> outside .why-showcase contains safety scope and signed Team LightningLogics credits (SPEC §3.9 & §3.12)", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));

    // .why-showcase panel must no longer trap safety scope or team credits inside it
    const whyPanels = extractElementsByClass(html, "why-showcase");
    assert.ok(whyPanels.length >= 1, "Expected .why-showcase panel in index.html");
    for (const panel of whyPanels) {
      assert.doesNotMatch(
        panel,
        /\bclass=["'][^"']*\bwhy-safety-note\b[^"']*["']/i,
        ".why-safety-note must be moved out of .why-showcase into the real site <footer> (SPEC §3.9)",
      );
      assert.doesNotMatch(
        panel,
        /\bclass=["'][^"']*\bwhy-team-credits\b[^"']*["']/i,
        ".why-team-credits must be moved out of .why-showcase into the real site <footer> (SPEC §3.9)",
      );
    }

    // Identify real site <footer> outside .why-showcase
    const htmlWithoutWhyPanels = whyPanels.reduce((acc, panel) => acc.replace(panel, ""), html);
    const siteFooters = extractElementsByTag(htmlWithoutWhyPanels, "footer");
    assert.ok(
      siteFooters.length >= 1,
      "Expected a real site <footer> element outside .why-showcase (SPEC §3.12)",
    );

    const footerHtml = siteFooters.join("\n");
    const footerText = stripTags(footerHtml);

    // Honest safety scope statement
    assert.match(
      footerText,
      /small(?:,\s*|\s+)(?:contained\s+)?kitchen(?:\s+pan)?\s+fires/i,
      "Site <footer> must include the honest small-kitchen-fires-only safety scope statement",
    );
    assert.match(
      footerText,
      /not a substitute/i,
      "Site <footer> safety scope must note Pyro is not a substitute for UL-listed extinguishers / hood suppression / evacuation",
    );
    assert.match(
      footerText,
      /extinguishers/i,
      "Site <footer> safety scope must mention extinguishers",
    );
    assert.match(
      footerText,
      /hood suppression/i,
      "Site <footer> safety scope must mention hood suppression",
    );
    assert.match(
      footerText,
      /evacuation/i,
      "Site <footer> safety scope must mention evacuation",
    );

    // Team & hackathon attribution + deployed site link
    assert.match(footerText, /Team LightningLogics/i, "Site <footer> must credit Team LightningLogics");
    assert.match(footerText, /Gaicom AI Hackathon/i, "Site <footer> must credit Gaicom AI Hackathon");
    assert.match(
      footerText,
      /AI for Local Businesses/i,
      'Site <footer> must include the hackathon theme "AI for Local Businesses"',
    );
    assert.match(
      footerHtml,
      /<a\b[^>]*\bhref=["']https:\/\/pyrobot-six\.vercel\.app\/?["'][^>]*>/i,
      "Site <footer> must include a link to the deployed site https://pyrobot-six.vercel.app",
    );

    // Signed credits: all 5 members and their areas (SPEC §3.12)
    for (const member of ["Vivan", "Shreyansh", "Atharv", "Pranav", "Abhi"] as const) {
      assert.match(
        footerText,
        new RegExp(`\\b${member}\\b`),
        `Site <footer> signed credits must include ${member}`,
      );
    }
    assert.match(footerText, /\bhardware\b/i, "Site <footer> signed credits must list hardware area (Vivan & Shreyansh)");
    assert.match(footerText, /\b(?:AI\s+)?vision\b/i, "Site <footer> signed credits must list AI vision area (Atharv)");
    assert.match(footerText, /\bweb\s+app\b/i, "Site <footer> signed credits must list web app area (Pranav)");
    assert.match(
      footerText,
      /\bpresentation\b/i,
      "Site <footer> signed credits must list presentation / in-app assistant area (Abhi)",
    );
  });

  it("15. Enforces ZERO sub-13px font sizes across all screen CSS rules and --text-* tokens (SPEC §3.2)", () => {
    const violations: string[] = [];

    for (const cssFile of listCssFiles(STYLES_DIR)) {
      const relCssPath = path.relative(ROOT_DIR, cssFile);
      const screenCss = stripPrintMediaBlocks(stripCssComments(readUtf8(cssFile)));
      const rules = extractCssRuleBlocks(screenCss);

      for (const rule of rules) {
        const declarations = rule.body.split(";");
        for (const decl of declarations) {
          const colonIdx = decl.indexOf(":");
          if (colonIdx === -1) continue;
          const prop = decl.slice(0, colonIdx).trim().toLowerCase();
          const val = decl.slice(colonIdx + 1).trim();

          if (prop === "font-size" || /^--text-[\w-]+$/.test(prop)) {
            const minPx = extractMinFontSizePx(val);
            if (minPx !== null && minPx < 12.99) {
              violations.push(`${relCssPath} (${rule.selector}): ${prop}: ${val} (${minPx}px < 13px)`);
            }
          }
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Found sub-13px screen font-size / --text-* declarations:\n${violations.join("\n")}`,
    );

    // Verify --text-floor token in tokens-base.css is >= 13px (0.8125rem)
    const tokensCss = stripCssComments(readUtf8(TOKENS_CSS_PATH));
    const floorMatch = /--text-floor\s*:\s*([^;]+);/i.exec(tokensCss);
    if (!floorMatch) {
      assert.fail("Expected --text-floor token declaration in src/styles/tokens-base.css");
    }
    const floorPx = extractMinFontSizePx(floorMatch[1]);
    assert.ok(
      floorPx !== null && floorPx >= 13,
      `Expected --text-floor >= 13px (0.8125rem), got ${floorMatch[1].trim()} (${floorPx}px)`,
    );
  });

  it("16. Enforces ZERO decorative gradients and ZERO white/colored blur glows in CSS (SPEC §3.1 & §3.10)", () => {
    const allowedGradientSelectorRe =
      /(?:\.hw-explode-scrubber\b|\.deploy-scrubber\b|\.film-progress\b|input\[type=["']?range["']?\]|(?:\.cta-btn|\.cta-pill|#btn-toggle-command|\.nav-btn--primary)(?:--outline)?::before\b)/i;

    const brightGlowColorRe =
      /(?:rgba?\(\s*(?:2[0-5]\d|1[89]\d)\s*,|#f[0-9a-f]{2,5}\b|#fff(?:fff)?\b|var\(\s*--(?:ink|flame)\b|#ff6a1a\b)/i;

    const violations: string[] = [];

    for (const cssFile of listCssFiles(STYLES_DIR)) {
      const relCssPath = path.relative(ROOT_DIR, cssFile);
      const rules = extractCssRuleBlocks(stripCssComments(readUtf8(cssFile)));

      for (const rule of rules) {
        const declarations = rule.body.split(";");
        for (const decl of declarations) {
          const colonIdx = decl.indexOf(":");
          if (colonIdx === -1) continue;
          const prop = decl.slice(0, colonIdx).trim().toLowerCase();
          const val = decl.slice(colonIdx + 1).trim();

          // 1. No decorative gradients on backgrounds (only range-input fill tracks, SPEC §4.8 CTA ::before highlight,
          //    and flat identical-stop 1px corner hairline ticks like linear-gradient(C, C) ... / 10px 1px)
          if (
            (prop === "background" || prop === "background-image") &&
            /\b(?:linear|radial|conic)-gradient\s*\(/i.test(val)
          ) {
            const selectors = rule.selector.split(",").map((s) => s.trim());
            const allAllowedSelector = selectors.every((sel) => allowedGradientSelectorRe.test(sel));
            const allFlatHairlineTicks = splitTopLevelCommas(val).every((layer) => {
              const gradMatch = /^linear-gradient\(([\s\S]+)\)(?:\s+[^/]+)?\/\s*(?:1px\s+\d+px|\d+px\s+1px)\b/i.exec(
                layer.trim(),
              );
              if (!gradMatch) return false;
              const stops = splitTopLevelCommas(gradMatch[1]);
              return stops.length === 2 && stops[0] === stops[1];
            });
            if (!allAllowedSelector && !allFlatHairlineTicks) {
              violations.push(`Decorative gradient in ${relCssPath} (${rule.selector}): ${prop}: ${val}`);
            }
          }

          // 2. No white/colored blur glows in box-shadow (dark shadows & crisp 0px-blur strokes/insets are permitted)
          if (prop === "box-shadow" && !/^(?:none|inherit|initial|unset)$/i.test(val.replace(/\s*!important$/i, "").trim())) {
            for (const layer of splitTopLevelCommas(val)) {
              const lengths = layer.match(/(?:^|\s)([+-]?\d*\.?\d+)(?:px|rem|em)?(?=\s|$)/gi) ?? [];
              const blurToken = lengths[2]?.trim() ?? "0";
              const blurNum = Number.parseFloat(blurToken);
              const hasBlur = Number.isFinite(blurNum) && blurNum > 0;
              if (hasBlur && brightGlowColorRe.test(layer)) {
                violations.push(`White/bright box-shadow glow in ${relCssPath} (${rule.selector}): ${layer}`);
              }
            }
          }

          // 3. No white/colored glow in text-shadow (dark legibility shadows only)
          if (prop === "text-shadow" && !/^(?:none|inherit|initial|unset)$/i.test(val.replace(/\s*!important$/i, "").trim())) {
            if (brightGlowColorRe.test(val)) {
              violations.push(`White/bright text-shadow glow in ${relCssPath} (${rule.selector}): ${val}`);
            }
          }

          // 4. No filter: drop-shadow(...) glow halos
          if (prop === "filter" && /\bdrop-shadow\s*\(/i.test(val)) {
            violations.push(`Decorative filter drop-shadow in ${relCssPath} (${rule.selector}): ${val}`);
          }
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Found forbidden decorative gradients or white/colored glows in CSS:\n${violations.join("\n")}`,
    );
  });

  it("17. Enforces ZERO unguarded outline: none / outline: 0 rules in CSS and verifies 2px --ink :focus-visible ring (SPEC §6)", () => {
    const violations: string[] = [];

    for (const cssFile of listCssFiles(STYLES_DIR)) {
      const relCssPath = path.relative(ROOT_DIR, cssFile);
      const strippedCss = stripCssComments(readUtf8(cssFile));
      const rules = extractCssRuleBlocks(strippedCss);

      const hasCmdFormFocusWithinOutline = rules.some(
        (r) =>
          /\.cmd-form:focus-within\b/.test(r.selector) &&
          /\boutline\s*:\s*2px\s+solid\s+var\(--ink\b/i.test(r.body),
      );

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

      for (const rule of rules) {
        if (!/\boutline(?:-style|-width)?\s*:\s*(?:none|0(?:px)?)\b/i.test(rule.body)) {
          continue;
        }

        const selectors = splitTopLevelSelectors(rule.selector);
        const guardedByNotFocusVisible = selectors.every((sel) =>
          /:not\(\s*:focus-visible\s*\)/i.test(sel),
        );
        const delegatedCmdInputRing =
          hasCmdFormFocusWithinOutline &&
          selectors.every((sel) => /#cmd-input(?::focus-visible)?\s*$/i.test(sel));

        if (!guardedByNotFocusVisible && !delegatedCmdInputRing) {
          violations.push(`Unguarded outline suppression in ${relCssPath} (${rule.selector})`);
        }
      }
    }

    assert.deepEqual(
      violations,
      [],
      `Found unguarded outline: none / outline: 0 rules without a keyboard focus replacement:\n${violations.join("\n")}`,
    );

    // Verify global :focus-visible uses 2px solid var(--ink) with 3px offset in tokens-base.css
    const tokensRules = extractCssRuleBlocks(stripCssComments(readUtf8(TOKENS_CSS_PATH)));
    const globalFocusRule = tokensRules.find(
      (r) => r.selector.trim() === ":focus-visible",
    );
    if (!globalFocusRule) {
      assert.fail("Expected global :focus-visible rule in src/styles/tokens-base.css");
    }
    assert.match(
      globalFocusRule.body,
      /\boutline\s*:\s*2px\s+solid\s+var\(--ink\b/i,
      "Global :focus-visible must set outline: 2px solid var(--ink)",
    );
    assert.match(
      globalFocusRule.body,
      /\boutline-offset\s*:\s*3px\b/i,
      "Global :focus-visible must set outline-offset: 3px",
    );
  });

  it("18. Preserves all immutable DOM test IDs, dark theme-color, HTTPS JSON-LD images, and video preload='none' together", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));

    const requiredIds = [
      "ai-vision-canvas",
      "signal-legend",
      "deploy-scrubber-bar",
      "chapter-dots",
      "parallax-grid-veil",
      "signal-telemetry-layer",
      "vision-peak-temp",
      "btn-confirm-deploy",
      "extinguished-check-card",
      "cmd-estop-btn",
      "nav-connect-pyro",
      "btn-clear-thermal-pins",
      "command-close",
      "btn-film-close",
      "spec-drawer-close",
      "media-modal-close",
      "shortcuts-close",
      "action-film-video",
      "pyro-demo-video",
    ] as const;

    for (const id of requiredIds) {
      const el = extractElementById(html, id);
      assert.ok(el.length > 0, `Immutable DOM element #${id} must exist in index.html`);
    }

    // Cross-verify 482°C, 3 FLIR palettes, 768x432 canvas, wifi bus, scrubber row, and chapter dots
    assert.match(stripTags(extractElementById(html, "vision-peak-temp")), /\b482°C\b/);
    for (const palette of ["ironbow", "white_hot", "arctic"] as const) {
      assert.match(
        html,
        new RegExp(`<button\\b[^>]*\\bdata-thermal-palette=["']${palette}["'][^>]*>`, "i"),
        `Missing immutable FLIR palette button "${palette}"`,
      );
    }
    const visionCanvas = extractElementById(html, "ai-vision-canvas");
    assert.match(visionCanvas, /\bwidth=["']768["']/i);
    assert.match(visionCanvas, /\bheight=["']432["']/i);
    assert.match(extractElementById(html, "signal-legend"), /\bdata-signal-bus=["']wifi["']/i);
    assert.match(extractElementById(html, "deploy-scrubber-bar"), /\bdeploy-scrubber-row\b/);
    assert.match(extractElementById(html, "chapter-dots"), /\bchapter-dot\b/);
  });

  it("19. public/media/ carries zero multi-MB or unreferenced pyro-kitchen-*.png files", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const mediaEntries = readdirSync(PUBLIC_MEDIA_DIR);
    const MAX_FALLBACK_PNG_BYTES = 512 * 1024; // 512 KB ceiling — prevents multi-MB (2.3-2.5 MB) PNG regressions
    const MAX_TOTAL_PNG_BYTES = 1.5 * 1024 * 1024; // 1.5 MB ceiling across all public/media/*.png (down from 8.94 MB)

    const kitchenPngs = mediaEntries.filter((name) => /^pyro-kitchen-.*\.png$/i.test(name));
    for (const fileName of kitchenPngs) {
      const fullPath = path.join(PUBLIC_MEDIA_DIR, fileName);
      const sizeBytes = statSync(fullPath).size;

      // Any surviving kitchen PNG must be actively referenced (never orphaned) and strictly lean (never multi-MB)
      assert.ok(
        html.includes(fileName),
        `Unreferenced public/media/${fileName} (${(sizeBytes / 1024).toFixed(1)} KB) must be deleted`,
      );
      assert.ok(
        sizeBytes < MAX_FALLBACK_PNG_BYTES,
        `public/media/${fileName} is ${(sizeBytes / (1024 * 1024)).toFixed(2)} MB — must stay under 512 KB (no multi-MB PNG bloat)`,
      );
    }

    const allMediaPngs = mediaEntries.filter((name) => /\.png$/i.test(name));
    let totalPngBytes = 0;
    for (const fileName of allMediaPngs) {
      const sizeBytes = statSync(path.join(PUBLIC_MEDIA_DIR, fileName)).size;
      assert.ok(
        sizeBytes < MAX_FALLBACK_PNG_BYTES,
        `public/media/${fileName} is ${(sizeBytes / 1024).toFixed(1)} KB — must stay under 512 KB`,
      );
      totalPngBytes += sizeBytes;
    }
    assert.ok(
      totalPngBytes < MAX_TOTAL_PNG_BYTES,
      `Total public/media/*.png payload (${(totalPngBytes / (1024 * 1024)).toFixed(2)} MB) must stay under 1.5 MB`,
    );
  });

  it("20. environment.ts exports persistent flameLightSlot with LOD-0 X3595-safe shadow sampling, and fireEffect.ts accepts an optional external flame light", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const envSrc = stripTsComments(readUtf8(ENVIRONMENT_TS_PATH));
    const fireSrc = stripTsComments(readUtf8(FIRE_EFFECT_TS_PATH));
    const expSrc = stripTsComments(readUtf8(EXPERIENCE_TS_PATH));

    // 20a. StudioEnvironment interface declares flameLightSlot and createStudioEnvironment pre-mounts & returns it
    const envInterfaceMatch = /export\s+interface\s+StudioEnvironment\s*\{([\s\S]*?)\r?\n\}/.exec(envSrc);
    assert.ok(envInterfaceMatch, "Expected `export interface StudioEnvironment` in src/scene/environment.ts");
    assert.match(
      envInterfaceMatch[1],
      /\bflameLightSlot\??\s*:\s*THREE\.PointLight\b/,
      "StudioEnvironment interface must expose flameLightSlot?: THREE.PointLight",
    );
    assert.match(
      envSrc,
      /\bconst\s+flameLightSlot\s*=\s*new\s+THREE\.PointLight\s*\([^)]*,\s*0\b/,
      "environment.ts must pre-mount flameLightSlot = new THREE.PointLight(..., 0, ...) at intensity 0",
    );
    assert.match(
      envSrc,
      /\bscene\.add\s*\(\s*flameLightSlot\s*\)/,
      "environment.ts must mount flameLightSlot on the scene from frame 0 to keep NUM_POINT_LIGHTS constant",
    );
    const envReturnBlock = extractStudioEnvironmentReturnBlock(envSrc);
    assert.match(
      envReturnBlock,
      /\bflameLightSlot\b/,
      "createStudioEnvironment() must return flameLightSlot",
    );
    assert.match(
      envSrc,
      /\bflameLightSlot\.dispose\s*\(\s*\)/,
      "environment.ts dispose() must clean up flameLightSlot",
    );

    // 20b. X3595 guard: softbox Vogel shadow shader uses explicit LOD-0 texture2DLodEXT (zero texture2DCompare gradient loops)
    assert.match(
      envSrc,
      /\btexture2DLodEXT\s*\(\s*depths\s*,\s*uv\s*,\s*0\.0\s*\)/,
      "environment.ts shadow shader must use explicit LOD-0 texture2DLodEXT(..., 0.0) to avoid ANGLE D3D11 HLSL X3595 warnings",
    );
    const vogelStart = envSrc.indexOf("float getSoftboxVogelShadow");
    assert.ok(vogelStart !== -1, "Expected getSoftboxVogelShadow in src/scene/environment.ts");
    const vogelSlice = envSrc.slice(vogelStart, vogelStart + 3000);
    assert.doesNotMatch(
      vogelSlice,
      /\btexture2DCompare\s*\(/,
      "getSoftboxVogelShadow() must not use gradient-based texture2DCompare() (triggers HLSL X3595 warnings)",
    );

    // 20c. fireEffect.ts accepts an optional externalFlameLight and avoids mounting/disposing a duplicate light when supplied
    const fireSigMatch = /export\s+function\s+createFireCooktopRig\s*\(([\s\S]*?)\)\s*:\s*FireCooktopRig/.exec(fireSrc);
    assert.ok(fireSigMatch, "Expected `export function createFireCooktopRig(...)` in src/scene/fireEffect.ts");
    assert.match(
      fireSigMatch[1],
      /\bexternalFlameLight\?\s*:\s*THREE\.PointLight\b/,
      "createFireCooktopRig() must accept optional externalFlameLight?: THREE.PointLight",
    );
    assert.match(
      fireSrc,
      /\bconst\s+flameLight\s*=\s*externalFlameLight\s*\?\?\s*new\s+THREE\.PointLight\b/,
      "fireEffect.ts must reuse externalFlameLight when provided (falling back to new THREE.PointLight only if omitted)",
    );
    assert.match(
      fireSrc,
      /if\s*\(\s*!\s*usesExternalFlameLight\s*\)\s*\{[\s\S]{0,200}\bgroup\.add\s*\(\s*flameLight\s*\)/,
      "fireEffect.ts must not add a second PointLight to the scene when externalFlameLight is supplied",
    );
    assert.match(
      fireSrc,
      /if\s*\(\s*!\s*usesExternalFlameLight\s*\)\s*\{[\s\S]{0,120}\bflameLight\.dispose\s*\(\s*\)/,
      "fireEffect.ts dispose() must not dispose an externally owned flameLightSlot",
    );

    // 20d. PyroBotExperience passes flameLightSlot into createFireCooktopRig
    assert.match(
      expSrc,
      /\bflameLightSlot\b[\s\S]{0,500}\bcreateFire(?:Cooktop)?Rig\s*\([\s\S]{0,260}\bflameLightSlot\b/,
      "PyroBotExperience.ts must forward env.flameLightSlot into createFireCooktopRig()",
    );
  });

  it("21. kitchenCounter.ts does not instantiate a second full-scene Reflector", () => {
    const kitchenSrc = readUtf8(KITCHEN_COUNTER_TS_PATH)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

    assert.doesNotMatch(
      kitchenSrc,
      /\bimport\b[^;\n]*\bReflector\b[^;\n]*three\/examples\/jsm\/objects\/Reflector/,
      "src/scene/kitchenCounter.ts must not import three/examples/jsm/objects/Reflector.js (eliminates 2nd full-scene Reflector pass)",
    );
    assert.doesNotMatch(
      kitchenSrc,
      /\bnew\s+Reflector\s*\(/,
      "src/scene/kitchenCounter.ts must not instantiate a second full-scene Reflector",
    );
  });

  it("22. Mobile .build-stage-tabs displays all 4 stages without horizontal clipping under max-width: 960px", () => {
    // 22a. All 4 stage buttons exist inside #build-stepper in index.html
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const buildStepperHtml = extractElementById(html, "build-stepper");
    const stepPills = extractElementsByClass(buildStepperHtml, "build-step-pill");
    assert.equal(
      stepPills.length,
      4,
      `Expected all 4 .build-step-pill stage tabs inside #build-stepper, found ${stepPills.length}`,
    );

    // 22b. Inside @media ... (max-width: 960px) in overlays-mobile.css, .build-stage-tabs lays out all 4 tabs with zero horizontal clipping
    const overlaysMobileCss = stripCssComments(readUtf8(OVERLAYS_MOBILE_CSS_PATH));
    const mediaRe = /@media\b[^{]*max-width\s*:\s*960px[^{]*\{/gi;
    const mobile960Blocks: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = mediaRe.exec(overlaysMobileCss)) !== null) {
      let depth = 1;
      let j = match.index + match[0].length;
      let quote: string | null = null;
      while (j < overlaysMobileCss.length && depth > 0) {
        const ch = overlaysMobileCss[j];
        if (quote) {
          if (ch === "\\" && j + 1 < overlaysMobileCss.length) {
            j += 2;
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
        j += 1;
      }
      mobile960Blocks.push(overlaysMobileCss.slice(match.index + match[0].length, j - 1));
      mediaRe.lastIndex = j;
    }

    assert.ok(
      mobile960Blocks.length >= 1,
      "Expected @media ... (max-width: 960px) block in src/styles/overlays-mobile.css",
    );

    const mobileRules = mobile960Blocks.flatMap((block) => extractCssRuleBlocks(block));
    const stageTabsRules = mobileRules.filter((rule) =>
      /\.(?:build-stage-tabs|build-stepper)\b/.test(rule.selector),
    );
    assert.ok(
      stageTabsRules.length >= 1,
      "src/styles/overlays-mobile.css must style .build-stepper (or .build-stage-tabs) inside @media ... (max-width: 960px)",
    );

    const combinedBody = stageTabsRules.map((r) => r.body).join("\n");
    const usesWrappingOrGridLayout =
      (/\bdisplay\s*:\s*grid\b/i.test(combinedBody) &&
        /\bgrid-template-columns\s*:\s*repeat\(\s*2\s*,/i.test(combinedBody)) ||
      /\bflex-wrap\s*:\s*wrap\b/i.test(combinedBody);

    assert.ok(
      usesWrappingOrGridLayout,
      "Mobile .build-stage-tabs must use a 2-column grid or flex-wrap: wrap so all 4 stages are visible without horizontal clipping",
    );
    assert.doesNotMatch(
      combinedBody,
      /\boverflow(?:-x)?\s*:\s*(?:auto|scroll|hidden)\b/i,
      "Mobile .build-stage-tabs must not horizontally clip or require horizontal scrolling",
    );
    assert.doesNotMatch(
      combinedBody,
      /(?:-webkit-)?mask-image\s*:\s*linear-gradient\s*\(/i,
      "Mobile .build-stage-tabs must not apply a horizontal fade mask clipping stage tabs",
    );
  });

  it("23. Mobile #phone-zone-select keeps font-size >= 16px without losing CSS cascade specificity", () => {
    interface MediaRuleBlock {
      mediaStack: string[];
      selector: string;
      body: string;
    }

    function extractRulesWithMedia(css: string): MediaRuleBlock[] {
      const out: MediaRuleBlock[] = [];
      let i = 0;
      function parse(endIdx: number, mediaStack: string[]): void {
        while (i < endIdx) {
          while (i < endIdx && /\s/.test(css[i])) i += 1;
          if (i >= endIdx) break;
          const headerStart = i;
          let quote: string | null = null;
          while (i < endIdx) {
            const ch = css[i];
            if (quote) {
              if (ch === "\\" && i + 1 < endIdx) {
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
          if (i >= endIdx) break;
          const header = css.slice(headerStart, i).trim();
          if (css[i] === ";") {
            i += 1;
            continue;
          }
          const bodyStart = i + 1;
          let depth = 1;
          i += 1;
          quote = null;
          while (i < endIdx && depth > 0) {
            const ch = css[i];
            if (quote) {
              if (ch === "\\" && i + 1 < endIdx) {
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
            parse(bodyEnd, [...mediaStack, header]);
            i = saved;
          } else if (/^@(?:supports|layer|container|document)\b/i.test(header)) {
            const saved = i;
            i = bodyStart;
            parse(bodyEnd, mediaStack);
            i = saved;
          } else if (!header.startsWith("@")) {
            out.push({ mediaStack, selector: header, body: css.slice(bodyStart, bodyEnd) });
          }
        }
      }
      parse(css.length, []);
      return out;
    }

    function mediaMatchesMobile390(mediaStack: string[]): boolean {
      for (const mq of mediaStack) {
        if (/\bprint\b/i.test(mq)) return false;
        // Split comma-separated media query lists: matches if ANY branch matches 390x844 touch mobile
        const rawCond = mq.replace(/^@media\s+/i, "");
        const branches = splitTopLevelCommas(rawCond);
        const branchMatched = branches.some((branch) => {
          const minW = /\bmin-width\s*:\s*(\d+(?:\.\d+)?)px\b/i.exec(branch);
          if (minW && 390 < Number.parseFloat(minW[1])) return false;
          const maxW = /\bmax-width\s*:\s*(\d+(?:\.\d+)?)px\b/i.exec(branch);
          if (maxW && 390 > Number.parseFloat(maxW[1])) return false;
          const maxH = /\bmax-height\s*:\s*(\d+(?:\.\d+)?)px\b/i.exec(branch);
          if (maxH && 844 > Number.parseFloat(maxH[1])) return false;
          if (/\bpointer\s*:\s*fine\b/i.test(branch) && !/\bpointer\s*:\s*coarse\b/i.test(branch)) {
            return false;
          }
          if (/\bhover\s*:\s*hover\b/i.test(branch)) return false;
          return true;
        });
        if (!branchMatched) return false;
      }
      return true;
    }

    function computeSpecificity(selector: string): [number, number, number] {
      const cleaned = selector
        .replace(/:where\([^)]*\)/gi, "")
        .replace(/::[a-zA-Z-]+/g, "")
        .replace(/:(?:hover|focus|focus-visible|active|visited|disabled|checked)\b/gi, "");
      const ids = (cleaned.match(/#[a-zA-Z_-][\w-]*/g) ?? []).length;
      const classes = (cleaned.match(/\.[a-zA-Z_-][\w-]*/g) ?? []).length;
      const attrs = (cleaned.match(/\[[^\]]+\]/g) ?? []).length;
      const pseudoClasses = (cleaned.match(/:(?!not\b|is\b|where\b|has\b)[a-zA-Z-]+/g) ?? []).length;
      const strippedForElements = cleaned
        .replace(/#[a-zA-Z_-][\w-]*/g, " ")
        .replace(/\.[a-zA-Z_-][\w-]*/g, " ")
        .replace(/\[[^\]]+\]/g, " ")
        .replace(/:[a-zA-Z-]+(?:\([^)]*\))?/g, " ");
      const elements = (strippedForElements.match(/\b[a-zA-Z][a-zA-Z0-9-]*\b/g) ?? []).length;
      return [ids, classes + attrs + pseudoClasses, elements];
    }

    function compareSpecificity(a: [number, number, number], b: [number, number, number]): number {
      if (a[0] !== b[0]) return a[0] - b[0];
      if (a[1] !== b[1]) return a[1] - b[1];
      return a[2] - b[2];
    }

    // Main-page demo omits station selector & supervisor role switcher;
    // keep mobile 16px CSS cascade guard intact for any phone-zone-select styling.
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const commandPanelHtml = extractElementById(html, "command-panel");
    assert.doesNotMatch(
      commandPanelHtml,
      /<select\b[^>]*\bid=["']phone-zone-select["'][^>]*>/i,
      "Main-page demo must not include station selector (#phone-zone-select)",
    );
    assert.match(
      commandPanelHtml,
      /\bid=["']cmd-role-badge["'][^>]*>\s*[^<\s][^<]*</i,
      "Main-page demo must render a non-empty mode/role badge (#cmd-role-badge)",
    );

    // Resolve stylesheets in runtime cascade order: main.css initial modules followed by lazy phone-vision.css
    // (when phone-vision.css is dynamically injected AFTER overlays-mobile.css, its rules still must not regress below 16px)
    const mainCss = stripCssComments(readUtf8(MAIN_CSS_PATH));
    const importedModules = [
      ...mainCss.matchAll(/@import\s+(?:url\(\s*)?["']\.\/([^"']+\.css)["']\s*\)?\s*;/g),
    ].map((m) => m[1]);
    const cascadeModules = importedModules.includes("phone-vision.css")
      ? importedModules
      : [...importedModules, "phone-vision.css"];

    interface MatchedFontRule {
      file: string;
      selector: string;
      mediaStack: string[];
      value: string;
      px: number | null;
      important: boolean;
      specificity: [number, number, number];
      order: number;
    }

    const matches: MatchedFontRule[] = [];
    let order = 0;

    for (const moduleName of cascadeModules) {
      const css = stripCssComments(readUtf8(path.join(STYLES_DIR, moduleName)));
      const rules = extractRulesWithMedia(css);
      for (const rule of rules) {
        if (!mediaMatchesMobile390(rule.mediaStack)) continue;
        const selectors = splitTopLevelCommas(rule.selector);
        for (const rawSel of selectors) {
          const sel = rawSel.trim();
          // Target rules matching <select id="phone-zone-select" class="phone-zone-select">
          // (excluding pseudo-states like :hover/:focus or descendant selectors like `.phone-zone-select option`)
          if (/(?:#phone-zone-select|\.phone-zone-select)\s+\S/.test(sel)) continue;
          if (!/(?:#phone-zone-select|\.phone-zone-select)\b/.test(sel)) continue;
          if (/:(?:hover|focus|focus-visible|active)\b/i.test(sel)) continue;

          for (const decl of rule.body.split(";")) {
            const colonIdx = decl.indexOf(":");
            if (colonIdx === -1) continue;
            const prop = decl.slice(0, colonIdx).trim().toLowerCase();
            if (prop !== "font-size") continue;
            const rawVal = decl.slice(colonIdx + 1).trim();
            const important = /\s*!important$/i.test(rawVal);
            const cleanVal = rawVal.replace(/\s*!important$/i, "").trim();
            const px =
              cleanVal === "var(--text-floor)"
                ? 13
                : extractMinFontSizePx(cleanVal);
            matches.push({
              file: moduleName,
              selector: sel,
              mediaStack: rule.mediaStack,
              value: cleanVal,
              px,
              important,
              specificity: computeSpecificity(sel),
              order: order++,
            });
          }
        }
      }
    }

    assert.ok(
      matches.length >= 1,
      "Expected at least one CSS font-size rule targeting #phone-zone-select / .phone-zone-select",
    );
    assert.ok(
      matches.some((m) => m.file === "phone-vision.css"),
      "Expected mobile #phone-zone-select cascade audit to include rules from lazy phone-vision.css",
    );

    // Sort according to CSS cascade rules: !important -> specificity -> source order
    const sorted = [...matches].sort((a, b) => {
      if (a.important !== b.important) return a.important ? 1 : -1;
      const specCmp = compareSpecificity(a.specificity, b.specificity);
      if (specCmp !== 0) return specCmp;
      return a.order - b.order;
    });
    const winner = sorted[sorted.length - 1];

    assert.ok(
      winner.px !== null && winner.px >= 16,
      `Winning 390px mobile font-size for #phone-zone-select must be >= 16px (prevents iOS Safari auto-zoom), but "${winner.selector}" in ${winner.file} (${winner.mediaStack.join(" > ") || "base"}, specificity=${JSON.stringify(winner.specificity)}) won with font-size: ${winner.value} (${winner.px}px)`,
    );

    // Also verify phone-vision.css standalone cascade (when injected after overlays-mobile.css) preserves >= 16px
    const phoneVisionMatches = matches.filter((m) => m.file === "phone-vision.css");
    const phoneVisionSorted = [...phoneVisionMatches].sort((a, b) => {
      if (a.important !== b.important) return a.important ? 1 : -1;
      const specCmp = compareSpecificity(a.specificity, b.specificity);
      if (specCmp !== 0) return specCmp;
      return a.order - b.order;
    });
    const phoneVisionWinner = phoneVisionSorted[phoneVisionSorted.length - 1];
    assert.ok(
      phoneVisionWinner.px !== null && phoneVisionWinner.px >= 16,
      `Lazy phone-vision.css alone must resolve #phone-zone-select >= 16px at 390px when injected after overlays-mobile.css, got "${phoneVisionWinner.selector}" -> ${phoneVisionWinner.value} (${phoneVisionWinner.px}px)`,
    );

    // Explicitly verify a mobile @media rule matches or beats desktop specificity with >= 16px
    const mobileRule = matches.find(
      (m) => m.mediaStack.length > 0 && m.px !== null && m.px >= 16 && /#phone-zone-select\b/.test(m.selector),
    );
    assert.ok(
      mobileRule,
      "Expected a mobile @media rule targeting #phone-zone-select with font-size >= 16px preserving full selector specificity",
    );
  });

  it("24. Enforces zero dead local asset links/anchors across index.html, src/styles/*.css, and src/data/story.ts alongside zero legacy 'asks a chef before it acts' / claw / gripper copy", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const missingAssets: string[] = [];

    function checkLocalAssetPath(rawRef: string, sourceLabel: string): void {
      const ref = rawRef.trim();
      if (
        !ref ||
        ref.startsWith("#") ||
        ref.startsWith("data:") ||
        ref.startsWith("http://") ||
        ref.startsWith("https://") ||
        ref.startsWith("mailto:") ||
        ref.startsWith("tel:") ||
        ref.startsWith("javascript:")
      ) {
        return;
      }
      const noQuery = ref.split(/[?#]/)[0];
      if (!noQuery || noQuery === "/dashboard") return;

      const cleanRel = noQuery.replace(/^\.?\//, "");
      const resolvedPath =
        noQuery.startsWith("/src/") || cleanRel.endsWith(".html")
          ? path.join(ROOT_DIR, ...cleanRel.split("/"))
          : path.join(PUBLIC_DIR, ...cleanRel.split("/"));

      if (!existsSync(resolvedPath) || !statSync(resolvedPath).isFile() || statSync(resolvedPath).size <= 0) {
        missingAssets.push(`${sourceLabel}: "${ref}" -> ${path.relative(ROOT_DIR, resolvedPath)}`);
      }
    }

    // 24a. Every href / src / poster / data-src / data-poster attribute in index.html
    for (const attrMatch of html.matchAll(/\b(?:href|src|poster|data-src|data-poster)=["']([^"']+)["']/gi)) {
      checkLocalAssetPath(attrMatch[1], "index.html");
    }

    // 24b. Every srcset candidate in index.html
    for (const srcsetMatch of html.matchAll(/\bsrcset=["']([^"']+)["']/gi)) {
      for (const candidate of srcsetMatch[1].split(",")) {
        const urlPart = candidate.trim().split(/\s+/)[0];
        if (urlPart) checkLocalAssetPath(urlPart, "index.html srcset");
      }
    }

    // 24c. Every internal #fragment anchor link in index.html resolves to a real id in index.html
    const declaredIds = new Set<string>();
    for (const idMatch of html.matchAll(/\bid=["']([^"']+)["']/gi)) {
      declaredIds.add(idMatch[1]);
    }
    const brokenAnchors: string[] = [];
    for (const anchorMatch of html.matchAll(/<a\b[^>]*\bhref=["']#([^"']+)["'][^>]*>/gi)) {
      const targetId = anchorMatch[1].trim();
      if (targetId && !declaredIds.has(targetId)) {
        brokenAnchors.push(`#${targetId}`);
      }
    }
    assert.deepEqual(
      brokenAnchors,
      [],
      `Found broken internal #anchor links in index.html: ${brokenAnchors.join(", ")}`,
    );

    // 24d. Every non-data url(...) in src/styles/*.css resolves to an existing non-empty asset
    for (const cssFile of listCssFiles(STYLES_DIR)) {
      const relCss = path.relative(ROOT_DIR, cssFile);
      const strippedCss = stripCssComments(readUtf8(cssFile));
      for (const urlMatch of strippedCss.matchAll(/\burl\(\s*(['"]?)([^)'"]+)\1\s*\)/gi)) {
        checkLocalAssetPath(urlMatch[2], relCss);
      }
    }

    // 24e. Every local media/video path in src/data/story.ts resolves to an existing non-empty asset
    const storySrc = readUtf8(STORY_TS_PATH);
    for (const mediaMatch of storySrc.matchAll(/["'](\.\/(?:media\/[^"']+|pyro-[^"']+))["']/g)) {
      checkLocalAssetPath(mediaMatch[1], "src/data/story.ts");
    }

    assert.deepEqual(
      missingAssets,
      [],
      `Found dead/broken local asset references:\n${missingAssets.join("\n")}`,
    );

    // 24f. Zero legacy "asks a chef before it acts" or claw/gripper copy across HTML and product copy data
    const legacyCopyTargets: ReadonlyArray<readonly [string, string]> = [
      ["index.html", html],
      ...(existsSync(CONNECT_HTML_PATH)
        ? [["connect.html", stripHtmlComments(readUtf8(CONNECT_HTML_PATH))] as const]
        : []),
      ["src/data/story.ts", storySrc],
      ["src/data/components.ts", readUtf8(path.join(SRC_DIR, "data", "components.ts"))],
    ];
    const legacyCopyHits: string[] = [];
    for (const [label, content] of legacyCopyTargets) {
      if (/asks a chef before it acts/i.test(content)) {
        legacyCopyHits.push(`${label} ("asks a chef before it acts")`);
      }
      if (/\b(?:claw|claws|gripper|grippers)\b/i.test(content)) {
        legacyCopyHits.push(`${label} (claw/gripper)`);
      }
    }
    assert.deepEqual(
      legacyCopyHits,
      [],
      `Found forbidden legacy wording contradicting the straight 180° arm & autonomous >80% model: ${legacyCopyHits.join(", ")}`,
    );
  });

  it("25. motionSystem.ts normalizes scroll ratio against .scroll-spacer and forces kitchenBlend === 0 in Why Pyro (preventing brown-wash regression)", () => {
    const motionSrc = readUtf8(MOTION_SYSTEM_TS_PATH)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

    // 25a. Why Pyro is mapped to pure "studio" theme (never "kitchen")
    assert.match(
      motionSrc,
      /["']why-pyro["']\s*:\s*["']studio["']/,
      'motionSystem.ts CHAPTER_TO_THEME must map "why-pyro" to "studio"',
    );
    assert.match(
      motionSrc,
      /chapter\s*:\s*["']why-pyro["'][\s\S]{0,120}theme\s*:\s*["']studio["']/,
      'motionSystem.ts CHAPTER_SECTION_SELECTORS must map "why-pyro" to theme: "studio"',
    );

    // 25b. Stage scroll ratio normalizes against .scroll-spacer offsetHeight (excluding #build-log and <footer>)
    assert.match(
      motionSrc,
      /query<[^>]+>\(\s*["']\.scroll-spacer["']\s*\)/,
      'motionSystem.ts must query ".scroll-spacer" to normalize stage scroll ratio',
    );
    assert.match(
      motionSrc,
      /scrollSpacer\.offsetHeight\s*-\s*window\.innerHeight/,
      "motionSystem.ts must compute stage max scroll from scrollSpacer.offsetHeight - window.innerHeight",
    );
    assert.match(
      motionSrc,
      /const\s+handleScrollMetrics\s*=[\s\S]{0,600}scrollSpacer\s*&&\s*scrollSpacer\.offsetHeight\s*>\s*0[\s\S]{0,200}getScrollProgressFallback\s*\(\s*scrollSpacer\b/,
      "handleScrollMetrics() must normalize scroll ratio against .scroll-spacer whenever present",
    );

    // 25c. Why Pyro explicitly forces kitchenBlend === 0 (preventing lingering warm/brown wash)
    const pureStudioMatch = /function\s+isPureStudioChapter\s*\([^)]*\)\s*:\s*boolean\s*\{([\s\S]*?)\}/.exec(
      motionSrc,
    );
    assert.ok(
      pureStudioMatch,
      "motionSystem.ts must define isPureStudioChapter(chapter) covering why-pyro",
    );
    assert.match(
      pureStudioMatch[1],
      /["']why-pyro["']/,
      'isPureStudioChapter() must include "why-pyro"',
    );
    assert.match(
      motionSrc,
      /const\s+resolvedKitchenBlend\s*=\s*isPureStudioChapter\s*\(\s*currentChapter\s*\)\s*\?\s*0\s*:\s*computeKitchenBlendFromScroll\s*\(/,
      "handleScrollMetrics() must force kitchenBlend === 0 whenever currentChapter is a pure studio chapter (including why-pyro)",
    );
    assert.match(
      motionSrc,
      /if\s*\(\s*isPureStudioChapter\s*\(\s*id\s*\)\s*\)\s*\{[\s\S]{0,240}\bapplyKitchenBlend\s*\(\s*0\b/,
      "notifyChapter() must force applyKitchenBlend(0, ...) whenever entering a pure studio chapter (including why-pyro)",
    );

    // 25d. Unified 1650vh timeline boundaries in motionSystem.ts match 0.00 / 0.08 / 0.17 / 0.21 / 0.45 / 0.53 / 0.62 / 0.68 / 0.75 / 0.84 / 0.91 / 1.00
    const expectedMotionRatios: ReadonlyArray<readonly [string, number]> = [
      ["HOW_BUILT_START_RATIO", 0.17],
      ["DISASSEMBLE_START_RATIO", 0.21],
      ["DISASSEMBLE_END_RATIO", 0.45],
      ["DATA_FLOW_START_RATIO", 0.45],
      ["DATA_FLOW_END_RATIO", 0.53],
      ["HOW_BUILT_END_RATIO", 0.62],
      ["KITCHEN_CROSSFADE_START_RATIO", 0.62],
      ["KITCHEN_CROSSFADE_END_RATIO", 0.68],
    ];
    for (const [constName, expectedVal] of expectedMotionRatios) {
      const m = new RegExp(
        `\\bconst\\s+${escapeRegExp(constName)}(?:\\s*:\\s*number)?\\s*=\\s*(0\\.\\d+)(?:\\s+as\\s+const)?\\s*;`,
      ).exec(motionSrc);
      assert.ok(m, `motionSystem.ts must declare ${constName}`);
      const actualVal = Number.parseFloat(m[1]);
      assert.ok(
        Math.abs(actualVal - expectedVal) < 1e-6,
        `motionSystem.ts ${constName} must match unified 1650vh timeline (${expectedVal}), got ${actualVal}`,
      );
    }

    // Kitchen wash layer is fully hidden at blend === 0 and exit completes cleanly by <= 0.95 (while Why Pyro forces blend === 0 at >= 0.91)
    const exitEndMatch =
      /\bconst\s+KITCHEN_EXIT_END_RATIO(?:\s*:\s*number)?\s*=\s*(0\.\d+)(?:\s+as\s+const)?\s*;/.exec(
        motionSrc,
      );
    assert.ok(exitEndMatch, "motionSystem.ts must declare KITCHEN_EXIT_END_RATIO");
    const exitEnd = Number.parseFloat(exitEndMatch[1]);
    assert.ok(
      Number.isFinite(exitEnd) && exitEnd >= 0.90 && exitEnd <= 0.95,
      `KITCHEN_EXIT_END_RATIO must complete cleanly in [0.90, 0.95] on the 1650vh timeline so Why Pyro returns to pure studio, got ${exitEnd}`,
    );
    const hidesWashOnZero =
      /wash\.style\.visibility\s*=\s*[^;]*===\s*0\s*\?\s*["']hidden["']\s*:\s*["']visible["']/.test(
        motionSrc,
      ) ||
      /const\s+([a-zA-Z_$][\w$]*)\s*=\s*[^;]*===\s*0\s*\?\s*["']hidden["']\s*:\s*["']visible["']\s*;[\s\S]{0,160}wash\.style\.visibility\s*=\s*\1\b/.test(
        motionSrc,
      );
    assert.ok(
      hidesWashOnZero,
      "commitKitchenBlendValue() must hide the warm kitchen wash layer whenever blend snaps to 0",
    );
  });

  it("26. Lazy kitchen PMREM and async time-sliced kitchen & fire rig factories are present and backward-compatible", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const envSrc = stripTsComments(readUtf8(ENVIRONMENT_TS_PATH));
    const kitchenSrc = stripTsComments(readUtf8(KITCHEN_COUNTER_TS_PATH));
    const fireSrc = stripTsComments(readUtf8(FIRE_EFFECT_TS_PATH));
    const expSrc = stripTsComments(readUtf8(EXPERIENCE_TS_PATH));

    // 26a. Lazy kitchen PMREM in environment.ts (deferred out of Hero startup + backward-compatible on-demand build)
    const envInterfaceMatch = /export\s+interface\s+StudioEnvironment\s*\{([\s\S]*?)\r?\n\}/.exec(envSrc);
    assert.ok(envInterfaceMatch, "Expected `export interface StudioEnvironment` in src/scene/environment.ts");
    assert.match(
      envInterfaceMatch[1],
      /\bensureKitchenEnvReady\?\s*:\s*\(\s*\)\s*=>\s*void\b/,
      "StudioEnvironment interface must expose optional ensureKitchenEnvReady?: () => void",
    );
    assert.match(
      envSrc,
      /\blet\s+kitchenEnvRT\s*:\s*THREE\.WebGLRenderTarget\s*\|\s*null\s*=\s*null\b/,
      "environment.ts must lazily initialize kitchenEnvRT = null instead of baking kitchen PMREM on frame 0",
    );
    assert.doesNotMatch(
      envSrc,
      /\bconst\s+kitchenEnvRT\s*=\s*buildKitchenPMREM\s*\(/,
      "environment.ts must not eagerly invoke buildKitchenPMREM() during createStudioEnvironment() startup",
    );
    const ensureKitchenFnMatch = /\bconst\s+ensureKitchenEnvReady\s*=\s*\(\s*\)\s*=>\s*\{/.exec(envSrc);
    assert.ok(
      ensureKitchenFnMatch,
      "environment.ts must define const ensureKitchenEnvReady = () => { ... }",
    );
    const ensureKitchenBody = extractBraceBlock(
      envSrc,
      ensureKitchenFnMatch.index + ensureKitchenFnMatch[0].length - 1,
    );
    assert.match(
      ensureKitchenBody,
      /\bkitchenEnvRT\s*=\s*buildKitchenPMREM\s*\(\s*renderer\s*\)/,
      "environment.ts ensureKitchenEnvReady() must lazily bake kitchenEnvRT via buildKitchenPMREM(renderer) as fallback",
    );

    const applyCounterMatch = /\bconst\s+applyCounterHandoff\s*=\s*\([^)]*\)\s*=>\s*\{/.exec(envSrc);
    assert.ok(
      applyCounterMatch,
      "environment.ts must define applyCounterHandoff()",
    );
    const applyCounterBody = extractBraceBlock(
      envSrc,
      applyCounterMatch.index + applyCounterMatch[0].length - 1,
    );
    assert.match(
      applyCounterBody,
      /\bconst\s+wantKitchenEnv\b/,
      "environment.ts applyCounterHandoff() must compute wantKitchenEnv",
    );
    assert.match(
      applyCounterBody,
      /\bif\s*\([^)]*\bwantKitchenEnv\b[^)]*\)[\s\S]{0,220}\bensureKitchenEnvReady\s*\(\s*\)/,
      "environment.ts applyCounterHandoff() must auto-invoke ensureKitchenEnvReady() on demand for backward compatibility",
    );

    const envReturnBlock = extractStudioEnvironmentReturnBlock(envSrc);
    assert.match(
      envReturnBlock,
      /\bensureKitchenEnvReady\b/,
      "createStudioEnvironment() must return ensureKitchenEnvReady",
    );

    // 26b. Backward-compatible synchronous + time-sliced async kitchen counter factory in kitchenCounter.ts
    assert.match(
      kitchenSrc,
      /\bexport\s+function\s+createKitchenCounter\s*\(\s*brushedNormal\s*:\s*THREE\.CanvasTexture\s*\)\s*:\s*KitchenCounterRig\b/,
      "kitchenCounter.ts must preserve backward-compatible synchronous export createKitchenCounter(brushedNormal): KitchenCounterRig",
    );
    const asyncKitchenSig =
      /\bexport\s+async\s+function\s+createKitchenCounterAsync\s*\(([\s\S]*?)\)\s*:\s*Promise<\s*KitchenCounterRig\s*>/.exec(
        kitchenSrc,
      );
    assert.ok(
      asyncKitchenSig,
      "kitchenCounter.ts must export time-sliced async factory createKitchenCounterAsync(...): Promise<KitchenCounterRig>",
    );
    assert.match(
      asyncKitchenSig[1],
      /\byieldSlice\?\s*:\s*\(\s*\)\s*=>\s*Promise<\s*void\s*>/,
      "createKitchenCounterAsync() must accept optional yieldSlice?: () => Promise<void> for main-thread time slicing",
    );

    // 26c. Backward-compatible synchronous + time-sliced async fire cooktop factory in fireEffect.ts
    assert.match(
      fireSrc,
      /\bexport\s+function\s+createFireCooktopRig\s*\([\s\S]{0,300}\bexternalFlameLight\?\s*:\s*THREE\.PointLight[\s\S]{0,80}\)\s*:\s*FireCooktopRig\b/,
      "fireEffect.ts must preserve backward-compatible synchronous export createFireCooktopRig(..., externalFlameLight?): FireCooktopRig",
    );
    const asyncFireSig =
      /\bexport\s+async\s+function\s+createFireCooktopRigAsync\s*\(([\s\S]*?)\)\s*:\s*Promise<\s*FireCooktopRig\s*>/.exec(
        fireSrc,
      );
    assert.ok(
      asyncFireSig,
      "fireEffect.ts must export time-sliced async factory createFireCooktopRigAsync(...): Promise<FireCooktopRig>",
    );
    assert.match(
      asyncFireSig[1],
      /\bexternalFlameLight\?\s*:\s*THREE\.PointLight\b/,
      "createFireCooktopRigAsync() must accept optional externalFlameLight?: THREE.PointLight",
    );
    assert.match(
      asyncFireSig[1],
      /\byieldSlice\?\s*:\s*\(\s*\)\s*=>\s*Promise<\s*void\s*>/,
      "createFireCooktopRigAsync() must accept optional yieldSlice?: () => Promise<void> for main-thread time slicing",
    );

    // 26d. PyroBotExperience wires lazy kitchen PMREM and prefers async factories with synchronous fallbacks
    assert.match(
      expSrc,
      /\bensureKitchenEnvReadyAsync\s*\(\s*\)\s*:\s*Promise<\s*void\s*>/,
      "PyroBotExperience.ts must expose/use ensureKitchenEnvReadyAsync() for lazy kitchen PMREM warm-up",
    );
    assert.match(
      expSrc,
      /\btypeof\s+counterMod\.createKitchenCounterAsync\s*===\s*["']function["'][\s\S]{0,400}\bcreateKitchenCounterAsync\s*\([\s\S]{0,400}\bcreateKitchenCounter\s*\(/,
      "PyroBotExperience.ts must prefer createKitchenCounterAsync() with backward-compatible fallback to createKitchenCounter()",
    );
    assert.match(
      expSrc,
      /\btypeof\s+createFireCooktopRigAsync\s*===\s*["']function["'][\s\S]{0,400}\bcreateFireCooktopRigAsync\s*\([\s\S]{0,500}\bcreateFireCooktopRig\s*\(/,
      "PyroBotExperience.ts must prefer createFireCooktopRigAsync() with backward-compatible fallback to createFireCooktopRig()",
    );
  });

  it("27. src/styles/chapters.css preserves clean in-flow anchor framing for #build-log and #site-footer", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const chaptersCss = stripPrintMediaBlocks(stripCssComments(readUtf8(CHAPTERS_CSS_PATH)));
    const tokensCss = stripPrintMediaBlocks(stripCssComments(readUtf8(TOKENS_CSS_PATH)));

    // 27a. #build-log and #site-footer exist in index.html after .scroll-spacer and #build-log is linked
    const spacerIdx = html.indexOf('class="scroll-spacer"');
    const buildLogIdx = html.indexOf('id="build-log"');
    const siteFooterIdx = html.indexOf('id="site-footer"');
    assert.ok(spacerIdx !== -1, 'index.html must contain class="scroll-spacer"');
    assert.ok(
      buildLogIdx > spacerIdx,
      "index.html #build-log must appear in-flow after .scroll-spacer",
    );
    assert.ok(
      siteFooterIdx > buildLogIdx,
      "index.html #site-footer must appear in-flow after #build-log",
    );
    assert.match(
      html,
      /<a\b[^>]*\bhref=["']#build-log["'][^>]*>/i,
      'index.html must provide an anchor link to href="#build-log"',
    );

    // 27b. .scroll-track keeps auto height and matching vh min-height with .scroll-spacer so in-flow anchor sections never collide with the stage
    const chapterRules = extractCssRuleBlocks(chaptersCss);
    const trackRules = chapterRules.filter((r) =>
      selectorTargetsClassDirectly(r.selector, "scroll-track"),
    );
    const spacerRules = chapterRules.filter((r) =>
      selectorTargetsClassDirectly(r.selector, "scroll-spacer"),
    );
    const trackBody = trackRules.map((r) => r.body).join("\n");
    const spacerBody = spacerRules.map((r) => r.body).join("\n");
    assert.match(
      trackBody,
      /\bheight\s*:\s*auto\b/i,
      "chapters.css .scroll-track must keep height: auto so #build-log and #site-footer flow cleanly beneath the 3D stage",
    );
    const trackMinHeightMatch = /\bmin-height\s*:\s*(\d+(?:\.\d+)?)(?:[dsl])?vh\b/i.exec(trackBody);
    assert.ok(
      trackMinHeightMatch,
      "chapters.css .scroll-track must declare a positive vh min-height matching .scroll-spacer",
    );
    const spacerHeightMatch = /\bheight\s*:\s*(\d+(?:\.\d+)?)(?:[dsl])?vh\b/i.exec(spacerBody);
    assert.ok(
      spacerHeightMatch,
      "chapters.css .scroll-spacer must declare a positive vh height",
    );
    const trackMinVh = Number.parseFloat(trackMinHeightMatch[1]);
    const spacerVh = Number.parseFloat(spacerHeightMatch[1]);
    assert.equal(
      trackMinVh,
      1650,
      `chapters.css .scroll-track min-height (${trackMinVh}vh) must match the unified 1650vh multi-chapter scroll runway`,
    );
    assert.equal(
      trackMinVh,
      spacerVh,
      `chapters.css .scroll-track min-height (${trackMinVh}vh) must match .scroll-spacer height (${spacerVh}vh) so #build-log and #site-footer never collide with the stage`,
    );

    // 27c. Both .build-log/#build-log and .site-footer/#site-footer preserve clean in-flow framing
    const selectorMatchesTarget = (selectorList: string, className: string, idName: string): boolean => {
      const targetRe = new RegExp(`(?:\\.${escapeRegExp(className)}|#${escapeRegExp(idName)})(?:$|[.:#[\\s]*$)`);
      return splitTopLevelCommas(selectorList).some((part) => {
        const normalized = part.replace(/:[a-zA-Z-]+(?:\([^)]*\))?/g, "").trim();
        return targetRe.test(normalized);
      });
    };

    for (const [className, idName] of [
      ["build-log", "build-log"],
      ["site-footer", "site-footer"],
    ] as const) {
      const matchingRules = chapterRules.filter((r) =>
        selectorMatchesTarget(r.selector, className, idName),
      );
      assert.ok(
        matchingRules.length >= 1,
        `chapters.css must define framing rules for .${className} / #${idName}`,
      );
      const combined = matchingRules.map((r) => r.body).join("\n");

      assert.match(
        combined,
        /\bposition\s*:\s*relative\b/i,
        `chapters.css .${className} / #${idName} must remain in-flow with position: relative`,
      );
      assert.doesNotMatch(
        combined,
        /\bposition\s*:\s*(?:fixed|absolute)\b/i,
        `chapters.css .${className} / #${idName} must never be taken out of flow via fixed/absolute positioning`,
      );

      const zMatches = [...combined.matchAll(/\bz-index\s*:\s*(\d+)\b/gi)];
      assert.ok(
        zMatches.some((m) => Number.parseInt(m[1], 10) >= 20),
        `chapters.css .${className} / #${idName} must maintain z-index >= 20 to sit cleanly above the 3D canvas`,
      );
      assert.match(
        combined,
        /\bbackground(?:-color)?\s*:\s*var\(\s*--bg\s*\)/i,
        `chapters.css .${className} / #${idName} must set an opaque background-color: var(--bg) so the canvas never bleeds through`,
      );
      assert.match(
        combined,
        /\bborder-top\s*:\s*1px\s+solid\s+var\(\s*--line\s*\)/i,
        `chapters.css .${className} / #${idName} must separate cleanly with border-top: 1px solid var(--line)`,
      );
      assert.match(
        combined,
        /\bvar\(\s*--page-gutter\s*\)/,
        `chapters.css .${className} / #${idName} must align horizontally with var(--page-gutter)`,
      );
      assert.doesNotMatch(
        combined,
        /\bscroll-margin-top\s*:\s*0(?:px|rem|em)?\s*(?:;|}|$)/i,
        `chapters.css .${className} / #${idName} must never zero out scroll-margin-top (would clip anchor jumps beneath fixed nav)`,
      );
      assert.doesNotMatch(
        combined,
        /\boverflow(?:-y)?\s*:\s*(?:hidden|auto|scroll)\b/i,
        `chapters.css .${className} / #${idName} must not introduce an overflow/scroll trap`,
      );
    }

    // 27d. Positive scroll-margin-top clears the fixed navbar for #build-log and #site-footer anchor jumps
    const anchorOffsetCss = `${tokensCss}\n${chaptersCss}`;
    const scrollMarginMatches = [...anchorOffsetCss.matchAll(/\bscroll-margin-top\s*:\s*([^;}\n]+)/gi)];
    const hasNavClearingAnchorMargin = scrollMarginMatches.some((m) => {
      const val = m[1].trim();
      const px = parseAbsoluteCssPx(val) ?? extractMinFontSizePx(val);
      return (px !== null && px >= 64) || /\bvar\(\s*--nav-h\b/i.test(val);
    });
    assert.ok(
      hasNavClearingAnchorMargin,
      "CSS must maintain scroll-margin-top >= 64px (or var(--nav-h)) so #build-log and #site-footer anchor jumps clear the fixed top navbar",
    );
  });

  it("28. vite.config.ts keeps wiring-harness isolated as a split chunk and defers heavy secondary rigs (kitchen-rig, fire-rig, robot-eye, phone-console, ai-vision)", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const viteSrc = stripTsComments(readUtf8(VITE_CONFIG_PATH));
    const mainSrc = stripTsComments(readUtf8(MAIN_TS_PATH));

    // 28a. wiring-harness is isolated as its own Rollup manualChunk
    assert.match(
      viteSrc,
      /\/src\/scene\/wiringHarness\.[\s\S]{0,100}return\s+["']wiring-harness["']/,
      'vite.config.ts manualChunks must isolate /src/scene/wiringHarness. into the "wiring-harness" split chunk',
    );

    // 28b. Heavy secondary rigs & lazy UI features are each routed into dedicated split chunks
    const expectedChunkMappings: ReadonlyArray<readonly [string, RegExp]> = [
      ["kitchen-rig", /\/src\/scene\/kitchenCounter\.[\s\S]{0,120}return\s+["']kitchen-rig["']/],
      ["fire-rig", /\/src\/scene\/fireEffect\.[\s\S]{0,160}\/src\/scene\/clothSim\.[\s\S]{0,120}return\s+["']fire-rig["']/],
      ["robot-eye", /\/src\/scene\/robotEyeCam\.[\s\S]{0,120}return\s+["']robot-eye["']/],
      ["phone-console", /\/src\/ui\/phoneConsole\.[\s\S]{0,260}return\s+["']phone-console["']/],
      ["ai-vision", /\/src\/ui\/aiVisionPreview\.[\s\S]{0,120}return\s+["']ai-vision["']/],
    ];
    for (const [chunkName, pattern] of expectedChunkMappings) {
      assert.match(
        viteSrc,
        pattern,
        `vite.config.ts manualChunks must isolate "${chunkName}" as a dedicated split chunk`,
      );
    }

    // 28c. DEFERRED_PRELOAD_CHUNKS & modulePreload.resolveDependencies exclude all 5 heavy secondary chunks from Hero preload
    const deferredListMatch =
      /\bconst\s+DEFERRED_PRELOAD_CHUNKS\s*=\s*\[([\s\S]*?)\]/.exec(viteSrc);
    assert.ok(
      deferredListMatch,
      "vite.config.ts must define DEFERRED_PRELOAD_CHUNKS to keep heavy secondary rigs out of initial Hero modulepreload",
    );
    const deferredBody = deferredListMatch[1];
    for (const requiredDeferred of [
      "kitchen-rig",
      "fire-rig",
      "robot-eye",
      "phone-console",
      "ai-vision",
    ] as const) {
      assert.match(
        deferredBody,
        new RegExp(`["']${escapeRegExp(requiredDeferred)}["']`),
        `vite.config.ts DEFERRED_PRELOAD_CHUNKS must include "${requiredDeferred}"`,
      );
    }

    assert.match(
      viteSrc,
      /\bmodulePreload\s*:\s*\{[\s\S]{0,240}\bresolveDependencies\s*\([\s\S]{0,200}!\s*isDeferredPreloadDep\s*\(/,
      "vite.config.ts build.modulePreload.resolveDependencies must filter out DEFERRED_PRELOAD_CHUNKS",
    );

    // 28d. aiVisionPreview and phoneConsole are loaded via dynamic import() (never static top-level runtime imports in src/main.ts)
    const lazyModulesSrc = existsSync(LAZY_MODULES_TS_PATH)
      ? stripTsComments(readUtf8(LAZY_MODULES_TS_PATH))
      : "";
    const dynamicLoaderSources = `${mainSrc}\n${lazyModulesSrc}`;
    assert.match(
      dynamicLoaderSources,
      /\bimport\s*\(\s*["'](?:\.|\.\.)\/ui\/aiVisionPreview["']\s*\)/,
      'aiVisionPreview must be loaded via dynamic import() in src/main.ts or src/chapters/lazyModules.ts',
    );
    assert.match(
      dynamicLoaderSources,
      /\bimport\s*\(\s*["'](?:\.|\.\.)\/ui\/phoneConsole["']\s*\)/,
      'phoneConsole must be loaded via dynamic import() in src/main.ts or src/chapters/lazyModules.ts',
    );
    assert.doesNotMatch(
      mainSrc,
      /^\s*import\s+(?!type\b)[^;\n]*from\s+["']\.\/ui\/(?:aiVisionPreview|phoneConsole)["']/m,
      "src/main.ts must not statically import aiVisionPreview or phoneConsole at top level (would leak deferred chunks into Hero)",
    );
  });

  it("29. src/scene/environment.ts keeps studio reflector mobile-skipped and flameLightSlot LOD-0 safe", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\r\n/g, "\n").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const envSrc = stripTsComments(readUtf8(ENVIRONMENT_TS_PATH));

    // 29a. Mobile viewport detection starts <= 960px and skips/disposes studio reflector on every lifecycle path
    assert.match(
      envSrc,
      /\blet\s+isMobileViewport\s*=\s*(?:[^;\n]*\?\?\s*\(?\s*)?typeof\s+window\s*!==\s*["']undefined["']\s*&&\s*window\.innerWidth\s*<=\s*960\b/,
      "environment.ts must detect mobile viewports (window.innerWidth <= 960) before allocating studioReflector",
    );
    assert.match(
      envSrc,
      /\bconst\s+ensureStudioReflector\s*=\s*\(\s*\)\s*=>\s*\{[\s\S]{0,120}\bif\s*\(\s*studioReflector\s*\|\|\s*isMobileViewport\s*\)\s*return\s*;/,
      "environment.ts ensureStudioReflector() must skip allocation when isMobileViewport is true",
    );
    assert.match(
      envSrc,
      /\bconst\s+setViewportMobile\s*=\s*\([^)]*\)\s*=>\s*\{[\s\S]{0,900}\bif\s*\(\s*isMobileViewport\s*\)\s*\{[\s\S]{0,80}\bdisposeStudioReflector\s*\(\s*\)/,
      "environment.ts setViewportMobile(true) must immediately dispose any active studioReflector",
    );
    assert.match(
      envSrc,
      /\bconst\s+resizeStudioReflector\s*=\s*\([^)]*\)\s*=>\s*\{[\s\S]{0,120}\bif\s*\(\s*isMobileViewport\s*\)\s*\{[\s\S]{0,80}\bdisposeStudioReflector\s*\(\s*\)/,
      "environment.ts resizeStudioReflector() must dispose and bail out when isMobileViewport is true",
    );
    assert.match(
      envSrc,
      /\bstudioReflector\.onBeforeRender\s*=[\s\S]{0,240}\bisMobileViewport\b[\s\S]{0,120}\breturn\s*;/,
      "environment.ts studioReflector.onBeforeRender must bail out on mobile viewports",
    );
    assert.match(
      envSrc,
      /\bheroReflectorWarmupReady\s*&&\s*!isMobileViewport\s*&&\s*!studioReflector[\s\S]{0,140}\bensureStudioReflector\s*\(\s*\)/,
      "environment.ts update() must gate ensureStudioReflector() behind !isMobileViewport",
    );

    // 29b. flameLightSlot stays pre-mounted at intensity 0, shadow-free, and paired with LOD-0 shadow sampling (zero X3595 warnings)
    assert.match(
      envSrc,
      /\bconst\s+flameLightSlot\s*=\s*new\s+THREE\.PointLight\s*\([^)]*,\s*0\b/,
      "environment.ts must pre-mount flameLightSlot at intensity 0",
    );
    assert.match(
      envSrc,
      /\bscene\.add\s*\(\s*flameLightSlot\s*\)/,
      "environment.ts must keep flameLightSlot mounted from frame 0 so NUM_POINT_LIGHTS stays constant",
    );
    assert.doesNotMatch(
      envSrc,
      /\bflameLightSlot\.castShadow\s*=\s*true\b/,
      "environment.ts must never enable flameLightSlot.castShadow = true (avoids point-light cube shadow recompiles & gradient sampling)",
    );
    assert.match(
      envSrc,
      /\b(?:texture2DLodEXT|textureLod)\s*\(\s*depths\s*,\s*uv\s*,\s*0\.0\s*\)/,
      "environment.ts shadow compare helper must use explicit LOD-0 texture2DLodEXT/textureLod(..., 0.0)",
    );
    assert.doesNotMatch(
      envSrc,
      /\btexture2DCompare\s*\(/,
      "environment.ts shadow shader must never invoke implicit-gradient texture2DCompare() inside loops (prevents ANGLE D3D11 X3595 warnings)",
    );
  });

  it("30. Ch. 3 Disassemble & Data Flow cameraPresets.ts headroom framing keeps exploded blanket and arm cleanly below #hud-top", async () => {
    const {
      SCROLL_CAMERA_KEYFRAMES,
      evaluateChapterFraming,
    } = await import("../src/scene/cameraPresets.ts");
    const { ROBOT_COMPONENTS } = await import("../src/data/components.ts");

    // 30a. Keyframe pullback & lookAt elevation invariants across Ch. 3 Disassemble & Data Flow
    const howBuiltKeyframes = SCROLL_CAMERA_KEYFRAMES.filter((k) => k.chapter === "how-built");
    assert.ok(
      howBuiltKeyframes.length >= 4,
      `Expected >= 4 how-built keyframes in SCROLL_CAMERA_KEYFRAMES, found ${howBuiltKeyframes.length}`,
    );
    const explodedPeakKeyframes = howBuiltKeyframes.filter((k) => k.position[2] >= 1.72);
    assert.ok(
      explodedPeakKeyframes.length >= 3,
      `Expected >= 3 pulled-back exploded how-built keyframes (position.z >= 1.72), found ${explodedPeakKeyframes.length}`,
    );
    for (const kf of explodedPeakKeyframes) {
      assert.ok(
        kf.position[1] >= 0.44,
        `Ch. 3 keyframe u=${kf.u.toFixed(2)} position.y (${kf.position[1]}) must be >= 0.44 for headroom`,
      );
      assert.ok(
        kf.lookAt[1] >= 0.20,
        `Ch. 3 keyframe u=${kf.u.toFixed(2)} lookAt.y (${kf.lookAt[1]}) must be >= 0.20 to center the exploded vertical stack`,
      );
    }

    // 30b. Perspective projection check across 1280×720, 1440×900, and 1920×1080 desktop viewports
    const blanketMeta = ROBOT_COMPONENTS.find((c) => c.id === "fire-blanket");
    const armMeta = ROBOT_COMPONENTS.find((c) => c.id === "blanket-arm");
    assert.ok(blanketMeta && armMeta, "Expected fire-blanket and blanket-arm in ROBOT_COMPONENTS");

    // Stowed top of robot is ~0.305 m (305 mm); during full explosion the rover lifts ~0.115 m so wheels clear y=0
    const explodedApexPoints: ReadonlyArray<{ label: string; point: readonly [number, number, number] }> = [
      {
        label: "fire-blanket apex",
        point: [
          blanketMeta.explodeOffset[0],
          0.305 + blanketMeta.explodeOffset[1] + 0.115,
          blanketMeta.explodeOffset[2],
        ],
      },
      {
        label: "blanket-arm apex",
        point: [
          armMeta.explodeOffset[0],
          0.28 + armMeta.explodeOffset[1] + 0.115,
          armMeta.explodeOffset[2],
        ],
      },
    ];

    const projectWorldToScreenY = (
      worldPt: readonly [number, number, number],
      camPos: readonly [number, number, number],
      lookAt: readonly [number, number, number],
      fovDeg: number,
      viewportHeight: number,
    ): number => {
      const fx = lookAt[0] - camPos[0];
      const fy = lookAt[1] - camPos[1];
      const fz = lookAt[2] - camPos[2];
      const fLen = Math.hypot(fx, fy, fz);
      const fwdX = fx / fLen;
      const fwdY = fy / fLen;
      const fwdZ = fz / fLen;

      // right = normalize(fwd x worldUp(0,1,0)) = (-fwdZ, 0, fwdX)
      const rxRaw = -fwdZ;
      const rzRaw = fwdX;
      const rLen = Math.hypot(rxRaw, rzRaw);
      const rightX = rxRaw / rLen;
      const rightZ = rzRaw / rLen;

      // camUp = right x fwd
      const upX = -rightZ * fwdY;
      const upY = rightZ * fwdX - rightX * fwdZ;
      const upZ = rightX * fwdY;

      const vx = worldPt[0] - camPos[0];
      const vy = worldPt[1] - camPos[1];
      const vz = worldPt[2] - camPos[2];
      const depth = vx * fwdX + vy * fwdY + vz * fwdZ;
      const camY = vx * upX + vy * upY + vz * upZ;
      assert.ok(depth > 0.2, `Projected point must be in front of camera (depth=${depth})`);

      const halfTan = Math.tan(((fovDeg * Math.PI) / 180) * 0.5);
      const ndcY = camY / (depth * halfTan);
      return (1 - ndcY) * 0.5 * viewportHeight;
    };

    const HUD_TOP_CLEARANCE_PX = 80;
    const desktopViewports: ReadonlyArray<readonly [number, number]> = [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ];
    const scrollSamples = explodedPeakKeyframes.map((k) => k.u);

    for (const [vw, vh] of desktopViewports) {
      for (const u of scrollSamples) {
        const framing = evaluateChapterFraming({
          scrollProgress: u,
          viewportWidth: vw,
          viewportHeight: vh,
          explodeProgress: 1,
        });
        const scaledCam: [number, number, number] = [
          framing.lookAt[0] + (framing.cameraPosition[0] - framing.lookAt[0]) * framing.distanceScale,
          framing.lookAt[1] + (framing.cameraPosition[1] - framing.lookAt[1]) * framing.distanceScale,
          framing.lookAt[2] + (framing.cameraPosition[2] - framing.lookAt[2]) * framing.distanceScale,
        ];
        for (const { label, point } of explodedApexPoints) {
          const screenY = projectWorldToScreenY(point, scaledCam, framing.lookAt, framing.baseFov, vh);
          assert.ok(
            screenY >= HUD_TOP_CLEARANCE_PX && screenY < vh * 0.85,
            `Expected exploded ${label} at u=${u} on ${vw}×${vh} to project below #hud-top (>= ${HUD_TOP_CLEARANCE_PX}px) and inside frame, got y=${screenY.toFixed(1)}px`,
          );
        }
      }
    }

    // 30c. Chapter framing & kitchen headroom align with the unified 1650vh timeline
    //      (0.00 / 0.08 / 0.17 / 0.21 / 0.45 / 0.53 / 0.62 / 0.68 / 0.75 / 0.84 / 0.91 / 1.00)
    for (const kf of explodedPeakKeyframes) {
      assert.ok(
        kf.u >= 0.21 && kf.u <= 0.53,
        `Exploded peak keyframe u=${kf.u.toFixed(2)} must lie within Disassemble + Data Flow (0.21..0.53)`,
      );
    }

    const timelineChapterProbes: ReadonlyArray<readonly [number, string]> = [
      [0.0, "meet-pyro"],
      [0.04, "meet-pyro"],
      [0.08, "what-is-pyro"],
      [0.11, "what-is-pyro"],
      [0.17, "how-built"], // assembled (0.17..0.21)
      [0.21, "how-built"], // disassemble start (0.21..0.45)
      [0.45, "how-built"], // data-flow start (0.45..0.53)
      [0.53, "how-built"], // reassemble start (0.53..0.62)
      [0.62, "in-action"], // beat 1 approach (0.62..0.68)
      [0.68, "in-action"], // beat 2 fire (0.68..0.75)
      [0.75, "in-action"], // beat 3 deploying (0.75..0.84)
      [0.84, "in-action"], // beat 4 smothered (0.84..0.91)
      [0.91, "why-pyro"],  // why-pyro start (0.91..1.00)
      [1.0, "why-pyro"],
    ];
    for (const [u, expectedChapter] of timelineChapterProbes) {
      const framing = evaluateChapterFraming({
        scrollProgress: u,
        viewportWidth: 1440,
        viewportHeight: 900,
      });
      assert.equal(
        framing.chapter,
        expectedChapter,
        `Expected evaluateChapterFraming(u=${u.toFixed(2)}).chapter === "${expectedChapter}", got "${framing.chapter}"`,
      );
    }

    const inActionKeyframes = SCROLL_CAMERA_KEYFRAMES.filter((k) => k.chapter === "in-action");
    assert.ok(
      inActionKeyframes.length >= 8,
      `Expected >= 8 in-action keyframes covering all 4 kitchen beats (0.62..0.91), found ${inActionKeyframes.length}`,
    );
    for (const [beatLabel, beatStart, beatEnd] of [
      ["approach", 0.62, 0.68],
      ["fire", 0.68, 0.75],
      ["deploying", 0.75, 0.84],
      ["smothered", 0.84, 0.91],
    ] as const) {
      const beatFrames = inActionKeyframes.filter((k) => k.u >= beatStart && k.u < beatEnd);
      assert.ok(
        beatFrames.length >= 2,
        `Expected >= 2 in-action keyframes in kitchen beat "${beatLabel}" (${beatStart}..${beatEnd}), found ${beatFrames.length}`,
      );
    }
    for (const kf of inActionKeyframes) {
      assert.ok(
        kf.u >= 0.62 && kf.u < 0.91,
        `in-action keyframe u=${kf.u.toFixed(2)} must stay within 0.62..0.91`,
      );
      assert.ok(
        kf.position[1] <= 0.445,
        `in-action keyframe u=${kf.u.toFixed(2)} position.y (${kf.position[1]}) must stay <= 0.445m beneath the range hood lip`,
      );
      assert.ok(
        kf.position[2] <= 0.16,
        `in-action keyframe u=${kf.u.toFixed(2)} position.z (${kf.position[2]}) must stay <= 0.16m in front of the kitchen backsplash`,
      );
    }
  });

  it("31. Phone console cooling strings and visible index.html copy contain zero middle-dot separators", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const phoneSrc = stripTsComments(readUtf8(PHONE_CONSOLE_TS_PATH));
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));

    // 31a. Extract all cooling copy template literals from phoneConsole.ts
    const coolingTemplates = [
      ...phoneSrc.matchAll(/`[^`]*(?:Pan peak|Pan cooling|dry fiberglass|staged for dry smother|positioning 14×14″ blanket|pre-spread|spread-out|180°|fire blanket)[^`]*`/gi),
    ].map((m) => m[0]);

    assert.ok(
      coolingTemplates.length >= 4,
      `Expected >= 4 cooling copy template literals in src/ui/phoneConsole.ts, found ${coolingTemplates.length}`,
    );

    for (const tpl of coolingTemplates) {
      assert.doesNotMatch(
        tpl,
        /(?:\u00b7|\\u00[bB]7|&middot;|&#183;|&#x[bB]7;)/,
        `Phone console cooling string must not contain middle-dot separators: ${tpl}`,
      );
    }

    // 31b. Neither updateDeployCoolingSub nor renderDeployedCoolingCard may inject middle-dot separators
    const extractArrowBlock = (src: string, fnName: string): string => {
      const startMatch = new RegExp(`\\bconst\\s+${escapeRegExp(fnName)}\\s*=\\s*\\([^)]*\\)\\s*=>\\s*\\{`).exec(src);
      assert.ok(startMatch, `Expected ${fnName} in src/ui/phoneConsole.ts`);
      const openIdx = startMatch.index + startMatch[0].length - 1;
      let depth = 1;
      let i = openIdx + 1;
      while (i < src.length && depth > 0) {
        const ch = src[i];
        if (ch === "'" || ch === '"' || ch === "`") {
          const q = ch;
          i += 1;
          while (i < src.length) {
            if (src[i] === "\\" && i + 1 < src.length) {
              i += 2;
              continue;
            }
            if (src[i] === q) {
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
      assert.equal(depth, 0, `Unbalanced braces while extracting ${fnName}`);
      return src.slice(openIdx, i);
    };
    const updateDeployBlock = extractArrowBlock(phoneSrc, "updateDeployCoolingSub");
    const renderCoolingBlock = extractArrowBlock(phoneSrc, "renderDeployedCoolingCard");
    assert.doesNotMatch(
      updateDeployBlock,
      /(?:\u00b7|\\u00[bB]7|&middot;)/,
      "updateDeployCoolingSub() must not emit middle-dot separators",
    );
    assert.doesNotMatch(
      renderCoolingBlock,
      /(?:\u00b7|\\u00[bB]7|&middot;)/,
      "renderDeployedCoolingCard() must not emit middle-dot separators",
    );

    // 31c. index.html contains zero middle-dots, zero visible exclamation marks, and preserves &nbsp; number-unit pairs
    assert.doesNotMatch(
      html,
      /(?:\u00b7|&middot;|&#183;|&#x[bB]7;)/,
      "index.html must contain zero middle-dot separators",
    );
    const bodyHtml = html.slice(html.indexOf("<body"));
    const bodyVisibleText = bodyHtml
      .replace(/<script\b[\s\S]*?<\/script>/gi, "")
      .replace(/<style\b[\s\S]*?<\/style>/gi, "")
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
      .replace(/<[^>]+>/g, " ");
    assert.doesNotMatch(
      bodyVisibleText,
      /!/,
      "index.html visible body text must contain zero exclamation marks",
    );
    for (const requiredNbsp of [
      "~18&nbsp;ms",
      "42&nbsp;cm",
      "7.4&nbsp;V",
      "12&nbsp;s",
      "1,134&nbsp;g",
      "296×242×305&nbsp;mm",
      "±2&nbsp;s",
    ] as const) {
      assert.ok(
        html.includes(requiredNbsp),
        `index.html must preserve non-breaking space between number and unit: "${requiredNbsp}"`,
      );
    }
  });

  it("32. Vite deferred modulepreload exclusions strip signalFlowTelemetry, siteModals, actionFilmPlayer, guidedTour, and all heavy deferred chunks from initial Hero preloads", async () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const viteSrc = stripTsComments(readUtf8(VITE_CONFIG_PATH));
    const mainSrc = stripTsComments(readUtf8(MAIN_TS_PATH));

    // 32a. DEFERRED_PRELOAD_CHUNKS explicitly lists the 4 deferred chapter chunks plus all secondary rigs & lazy UI
    const deferredListMatch =
      /\bconst\s+DEFERRED_PRELOAD_CHUNKS\s*=\s*\[([\s\S]*?)\]/.exec(viteSrc);
    assert.ok(deferredListMatch, "vite.config.ts must define DEFERRED_PRELOAD_CHUNKS");
    const deferredBody = deferredListMatch[1];

    const expectedDeferredChunks = [
      "wiring-harness",
      "kitchen-rig",
      "fire-rig",
      "robot-eye",
      "build-overlays",
      "audio-foley",
      "three-export",
      "phone-console",
      "ai-vision",
      "phone-vision",
      "spec-drawer",
      "luxuryCursor",
      "three-postfx",
      "signalFlowTelemetry",
      "siteModals",
      "site-modals",
      "actionFilmPlayer",
      "action-film",
      "guidedTour",
    ] as const;

    for (const chunk of expectedDeferredChunks) {
      assert.match(
        deferredBody,
        new RegExp(`["']${escapeRegExp(chunk)}["']`),
        `vite.config.ts DEFERRED_PRELOAD_CHUNKS must exclude "${chunk}" from Hero modulepreload`,
      );
    }

    // 32b. manualChunks explicitly isolates active deferred chapter modules and shared ui-chrome (preventing hoisting into actionFilmPlayer)
    assert.match(
      viteSrc,
      /\/src\/chapters\/uiChrome\.[\s\S]{0,120}return\s+["']ui-chrome["']/,
      'vite.config.ts manualChunks must isolate /src/chapters/uiChrome. into "ui-chrome" so Rollup never hoists entry UI chrome into lazy actionFilmPlayer',
    );
    for (const chapterChunk of [
      "signalFlowTelemetry",
      "siteModals",
      "actionFilmPlayer",
    ] as const) {
      assert.match(
        viteSrc,
        new RegExp(
          `\\/src\\/chapters\\/${escapeRegExp(chapterChunk)}\\.[\\s\\S]{0,120}return\\s+["']${escapeRegExp(chapterChunk)}["']`,
        ),
        `vite.config.ts manualChunks must isolate /src/chapters/${chapterChunk}. into "${chapterChunk}"`,
      );
    }
    for (const chapterChunk of [
      "signalFlowTelemetry",
      "siteModals",
      "actionFilmPlayer",
      "guidedTour",
    ] as const) {
      assert.match(
        mainSrc,
        new RegExp(`\\bimport\\s*\\(\\s*["']\\.\\/chapters\\/${escapeRegExp(chapterChunk)}["']\\s*\\)`),
        `src/main.ts must dynamically import ./chapters/${chapterChunk}`,
      );
      assert.doesNotMatch(
        mainSrc,
        new RegExp(`^\\s*import\\s+(?!type\\b)[^;\\n]*from\\s+["']\\.\\/chapters\\/${escapeRegExp(chapterChunk)}["']`, "m"),
        `src/main.ts must not statically runtime-import ./chapters/${chapterChunk}`,
      );
    }

    // 32c. Execute build.modulePreload.resolveDependencies directly against realistic hashed chunk deps
    const viteConfigMod = await import("../vite.config.ts");
    const config = viteConfigMod.default as {
      build?: {
        modulePreload?: {
          resolveDependencies?: (
            filename: string,
            deps: string[],
            context: { hostId: string; hostType: "html" | "js" },
          ) => string[];
        };
      };
    };
    const resolveDeps = config.build?.modulePreload?.resolveDependencies;
    assert.equal(
      typeof resolveDeps,
      "function",
      "vite.config.ts must export build.modulePreload.resolveDependencies",
    );

    const heroCriticalDeps = [
      "assets/index-Hero1234.js",
      "assets/app-data-Data5678.js",
      "assets/gsap-Gsap9012.js",
      "assets/index-Css3456.css",
    ];
    const deferredDeps = [
      ...expectedDeferredChunks.map((chunk) => `assets/${chunk}-Hash0001.js`),
      ...LAZY_CSS_MODULES.map((cssFile) => `assets/${cssFile.replace(/\.css$/, "")}-Hash0001.css`),
    ];
    const resolved = resolveDeps!(
      "index.html",
      [...heroCriticalDeps, ...deferredDeps],
      { hostId: "index.html", hostType: "html" },
    );

    assert.deepEqual(
      resolved,
      heroCriticalDeps,
      "build.modulePreload.resolveDependencies must strip all deferred JS & all 4 lazy CSS chunks while keeping Hero-critical deps",
    );
  });

  it("33. public/pyro-action.webm is VP9-optimized (< 1,050 KB, never bloated 1.86 MB), unreferenced og-pyrobot.webp is removed, and index.html uses WebP fallback in <picture>", () => {
    const webmPath = path.join(PUBLIC_DIR, "pyro-action.webm");
    const mp4Path = path.join(PUBLIC_DIR, "pyro-action.mp4");
    assert.ok(existsSync(webmPath), "Missing required public/pyro-action.webm");
    assert.ok(existsSync(mp4Path), "Missing required public/pyro-action.mp4");

    const webmSize = statSync(webmPath).size;
    const mp4Size = statSync(mp4Path).size;
    const MAX_WEBM_BYTES = 1050 * 1024; // 1,050 KB hard ceiling (down from bloated 1,861 KB)

    assert.ok(webmSize > 0, "public/pyro-action.webm must be non-empty");
    assert.ok(
      webmSize < MAX_WEBM_BYTES,
      `public/pyro-action.webm is ${(webmSize / 1024).toFixed(1)} KB — must stay under 1,050 KB (never regressed to 1.86 MB)`,
    );
    assert.ok(
      webmSize <= mp4Size * 1.05,
      `public/pyro-action.webm (${(webmSize / 1024).toFixed(1)} KB) must stay smaller than or comparable to pyro-action.mp4 (${(mp4Size / 1024).toFixed(1)} KB)`,
    );

    const unusedOgWebp = path.join(PUBLIC_DIR, "og-pyrobot.webp");
    assert.equal(
      existsSync(unusedOgWebp),
      false,
      "Unreferenced public/og-pyrobot.webp must stay removed (index.html uses og-pyrobot.jpg)",
    );

    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    assert.doesNotMatch(
      html,
      /pyro-studio-hero\.png/i,
      "index.html <picture> fallbacks must point to ./media/pyro-studio-hero.webp instead of legacy PNG",
    );
    assert.ok(
      html.includes('src="./media/pyro-studio-hero.webp"'),
      'index.html must reference ./media/pyro-studio-hero.webp as picture fallback',
    );
  });

  it("34. src/styles/chapters.css and all 4 lazy CSS modules contain zero hardcoded hex colors in CSS declarations and KITCHEN_ZONES labels contain zero middle-dots", async () => {
    // 34a. Zero hardcoded hex color literals inside CSS declaration bodies across chapters.css and all 4 lazy CSS modules
    const zeroHexModules = ["chapters.css", ...LAZY_CSS_MODULES] as const;
    const hexViolations: string[] = [];

    for (const moduleName of zeroHexModules) {
      const moduleCss = stripCssComments(readUtf8(path.join(STYLES_DIR, moduleName)));
      const rules = extractCssRuleBlocks(moduleCss);
      for (const rule of rules) {
        const sanitizedBody = rule.body.replace(/url\(\s*(['"]?)[\s\S]*?\1\s*\)/gi, "url()");
        const hexMatches = sanitizedBody.match(/#[0-9a-fA-F]{3,8}\b/g);
        if (hexMatches && hexMatches.length > 0) {
          hexViolations.push(`src/styles/${moduleName} (${rule.selector.trim()}) -> ${hexMatches.join(", ")}`);
        }
      }
    }

    assert.deepEqual(
      hexViolations,
      [],
      `src/styles/chapters.css and lazy CSS modules must use design tokens with zero hardcoded hex colors:\n${hexViolations.join("\n")}`,
    );

    // 34b. Zero middle-dot separators in KITCHEN_ZONES labels in src/data/story.ts
    const { KITCHEN_ZONES } = await import("../src/data/story.ts");
    assert.ok(KITCHEN_ZONES.length >= 5, "Expected >= 5 KITCHEN_ZONES entries");
    for (const zone of KITCHEN_ZONES) {
      for (const field of ["label", "displayLabel", "shortLabel", "note"] as const) {
        assert.doesNotMatch(
          zone[field],
          /(?:\u00b7|&middot;|&#183;|&#x[bB]7;)/,
          `KITCHEN_ZONES[${zone.id}].${field} must not contain middle-dot separators: "${zone[field]}"`,
        );
      }
    }
  });

  it("35. #hud-top starts with data-chapter='meet-pyro' on Frame 0, nav-hero.css styles the Hero nav CTA as a quiet bordered surface pill, and #shortcuts-modal documents all active film shortcuts", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));

    // 35a. Initial HTML sets data-chapter="meet-pyro" on #hud-top to prevent Frame-0 duplicate white-pill FOUC
    const hudOpenMatch = /<header\b[^>]*\bid=["']hud-top["'][^>]*>/i.exec(html);
    assert.ok(hudOpenMatch, 'index.html must contain <header id="hud-top">');
    assert.match(
      hudOpenMatch[0],
      /\bdata-chapter=["']meet-pyro["']/i,
      '#hud-top must carry data-chapter="meet-pyro" in initial HTML so the quiet bordered surface nav CTA renders on Frame 0 before JS runs',
    );

    // 35b. nav-hero.css styles #hud-top[data-chapter] #nav-dashboard-cta as the brand cantaloupe Dashboard pill
    const navHeroCss = stripCssComments(readUtf8(NAV_HERO_CSS_PATH));
    const navRules = extractCssRuleBlocks(navHeroCss);
    const heroNavCtaBaseRules = navRules.filter(
      (rule) =>
        /#hud-top\b/.test(rule.selector) &&
        /\[data-chapter\b[^\]]*\]/.test(rule.selector) &&
        /#nav-dashboard-cta\b/.test(rule.selector) &&
        !/:(?:hover|active|focus|before|after)\b/.test(rule.selector),
    );
    assert.ok(
      heroNavCtaBaseRules.length >= 1,
      'src/styles/nav-hero.css must define a base rule styling #hud-top[data-chapter] #nav-dashboard-cta',
    );
    const heroNavCtaBody = heroNavCtaBaseRules.map((r) => r.body).join("\n");
    assert.match(
      heroNavCtaBody,
      /\bbackground(?:-color)?\s*:\s*#fc734d\b/i,
      "Dashboard nav CTA rule must use the brand cantaloupe #fc734d background",
    );
    assert.match(
      heroNavCtaBody,
      /\bborder(?:-color)?\s*:\s*#fc734d\b/i,
      "Dashboard nav CTA rule must use matching #fc734d border",
    );
    assert.match(
      heroNavCtaBody,
      /\bcolor\s*:\s*#02070a\b/i,
      "Dashboard nav CTA rule must render dark #02070a text on the cantaloupe pill",
    );

    // 35c. #shortcuts-modal documents all active AI Action Film shortcuts (Space/K, ←/→, 1–3, S, M, F)
    const shortcutsModalHtml = extractElementById(html, "shortcuts-modal");
    const filmGroupHtml = extractElementById(shortcutsModalHtml, "shortcuts-film-group");
    for (const requiredKbd of [
      /<kbd>\s*Space\s*<\/kbd>/i,
      /<kbd>\s*K\s*<\/kbd>/i,
      /<kbd>\s*←\s*<\/kbd>[\s\S]{0,24}<kbd>\s*→\s*<\/kbd>/i,
      /<kbd>\s*1\s*<\/kbd>\s*[–-]\s*<kbd>\s*3\s*<\/kbd>/i,
      /<kbd>\s*S\s*<\/kbd>/i,
      /<kbd>\s*M\s*<\/kbd>/i,
      /<kbd>\s*F\s*<\/kbd>/i,
    ] as const) {
      assert.match(
        filmGroupHtml,
        requiredKbd,
        `#shortcuts-modal #shortcuts-film-group must concisely document active film shortcut matching ${requiredKbd}`,
      );
    }
  });

  it("36. overlays-mobile.css places mobile Data Flow #signal-legend at order: -1 in a non-overlapping flex row under max-width: 960px", () => {
    const overlaysMobileCss = stripCssComments(readUtf8(OVERLAYS_MOBILE_CSS_PATH));
    const mediaRe = /@media\b[^{]*max-width\s*:\s*960px[^{]*\{/gi;
    const mobile960Blocks: string[] = [];
    let match: RegExpExecArray | null;
    while ((match = mediaRe.exec(overlaysMobileCss)) !== null) {
      let depth = 1;
      let j = match.index + match[0].length;
      let quote: string | null = null;
      while (j < overlaysMobileCss.length && depth > 0) {
        const ch = overlaysMobileCss[j];
        if (quote) {
          if (ch === "\\" && j + 1 < overlaysMobileCss.length) {
            j += 2;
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
        j += 1;
      }
      mobile960Blocks.push(overlaysMobileCss.slice(match.index + match[0].length, j - 1));
      mediaRe.lastIndex = j;
    }

    assert.ok(
      mobile960Blocks.length >= 1,
      "Expected @media ... (max-width: 960px) block in src/styles/overlays-mobile.css",
    );

    const mobileRules = mobile960Blocks.flatMap((block) => extractCssRuleBlocks(block));

    const dataFlowCardBody = mobileRules
      .filter((r) => /\.data-flow-card\b(?![\w-])/.test(r.selector))
      .map((r) => r.body)
      .join("\n");
    assert.match(
      dataFlowCardBody,
      /\bdisplay\s*:\s*flex\b/i,
      "Mobile .data-flow-card must use display: flex so #signal-legend order: -1 lifts cleanly above .data-flow-steps",
    );
    assert.match(
      dataFlowCardBody,
      /\bflex-direction\s*:\s*column\b/i,
      "Mobile .data-flow-card must stack vertically with flex-direction: column",
    );

    const signalLegendRules = mobileRules.filter(
      (r) =>
        /(?:#|\.)signal-legend\b(?![\w-]|::)/.test(r.selector) &&
        !/::-webkit-scrollbar/.test(r.selector),
    );
    assert.ok(
      signalLegendRules.length >= 1,
      "overlays-mobile.css must style #signal-legend / .signal-legend inside @media (max-width: 960px)",
    );
    const signalLegendBody = signalLegendRules.map((r) => r.body).join("\n");

    assert.match(
      signalLegendBody,
      /\border\s*:\s*-1\b/i,
      "Mobile Data Flow #signal-legend must declare order: -1 so bus chips sit cleanly above steps without overlap",
    );
    assert.match(
      signalLegendBody,
      /\bdisplay\s*:\s*flex\b/i,
      "Mobile Data Flow #signal-legend must override desktop grid with display: flex",
    );
    assert.match(
      signalLegendBody,
      /\bposition\s*:\s*static\b/i,
      "Mobile Data Flow #signal-legend must clear desktop position: sticky with position: static",
    );
    assert.match(
      signalLegendBody,
      /\bflex-wrap\s*:\s*(?:nowrap|wrap)\b/i,
      "Mobile Data Flow #signal-legend must configure explicit flex-wrap for a non-overlapping row",
    );

    const signalLegendItemBody = mobileRules
      .filter((r) => /\.signal-legend-item\b/.test(r.selector))
      .map((r) => r.body)
      .join("\n");
    assert.match(
      signalLegendItemBody,
      /\bmin-height\s*:\s*44px\b/i,
      "Mobile .signal-legend-item chips must preserve >= 44px touch target height",
    );
  });

  it("37. actionFilmPlayer.ts binds play/pause button state directly to actual video.paused state across play, pause, ended, and rejected autoplay", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const filmSrc = stripTsComments(readUtf8(ACTION_FILM_PLAYER_TS_PATH));

    // 37a. Playing-state predicate & syncPlayUI() derive UI strictly from actual !video.paused && !video.ended
    const syncPlayStart = /\bconst\s+syncPlayUI\s*=\s*\(\s*\)\s*=>\s*\{/.exec(filmSrc);
    assert.ok(syncPlayStart, "src/chapters/actionFilmPlayer.ts must define syncPlayUI()");
    const openIdx = syncPlayStart.index + syncPlayStart[0].length - 1;
    let depth = 1;
    let i = openIdx + 1;
    while (i < filmSrc.length && depth > 0) {
      const ch = filmSrc[i];
      if (ch === "'" || ch === '"' || ch === "`") {
        const q = ch;
        i += 1;
        while (i < filmSrc.length) {
          if (filmSrc[i] === "\\" && i + 1 < filmSrc.length) {
            i += 2;
            continue;
          }
          if (filmSrc[i] === q) {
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
    assert.equal(depth, 0, "Unbalanced braces while inspecting syncPlayUI()");
    const syncPlayBody = filmSrc.slice(openIdx, i);

    const directPausedCheck = /!\s*video\.paused\s*&&\s*!\s*video\.ended/.test(syncPlayBody);
    const delegatedPredicate =
      /\bisMediaActivelyPlaying\s*\(\s*\)/.test(syncPlayBody) &&
      /\bconst\s+isMediaActivelyPlaying\s*=[\s\S]{0,280}!\s*video\.paused[\s\S]{0,80}!\s*video\.ended/.test(
        filmSrc,
      );
    assert.ok(
      directPausedCheck || delegatedPredicate,
      "syncPlayUI() (or isMediaActivelyPlaying()) must derive playing state directly from actual !video.paused && !video.ended",
    );
    assert.match(
      syncPlayBody,
      /\bfilmPlayBtn\.classList\.toggle\(\s*["']is-playing["']\s*,\s*isPlaying\s*\)/,
      'syncPlayUI() must sync #btn-film-play .is-playing from actual video.paused state',
    );
    assert.match(
      syncPlayBody,
      /\bfilmBarPlayBtn\.classList\.toggle\(\s*["']is-playing["']\s*,\s*isPlaying\s*\)/,
      'syncPlayUI() must sync #btn-film-bar-play .is-playing from actual video.paused state',
    );
    assert.match(
      syncPlayBody,
      /\bfilmBarPlayBtn\.setAttribute\(\s*["']aria-pressed["']\s*,\s*isPlaying\s*\?\s*["']true["']\s*:\s*["']false["']\s*\)/,
      'syncPlayUI() must sync #btn-film-bar-play aria-pressed from actual video.paused state',
    );
    assert.match(
      syncPlayBody,
      /isPlaying\s*\?\s*["']Pause["']\s*:\s*["']Play["']/,
      'syncPlayUI() must switch topbar button text between "Pause" and "Play" based on actual video.paused state',
    );

    // 37b. Native <video> play/playing/pause/ended events and togglePlayback all reconcile via video.paused + syncPlayUI()
    for (const mediaEvent of ["play", "playing", "pause", "ended"] as const) {
      assert.match(
        filmSrc,
        new RegExp(
          `\\bvideo\\.addEventListener\\s*\\(\\s*["']${mediaEvent}["']\\s*,[\\s\\S]{0,420}\\bsyncPlayUI\\s*\\(\\s*\\)`,
        ),
        `actionFilmPlayer.ts must call syncPlayUI() inside video "${mediaEvent}" listener`,
      );
    }
    assert.match(
      filmSrc,
      /\bconst\s+togglePlayback\s*=\s*\(\s*\)\s*=>\s*\{[\s\S]{0,160}\bif\s*\(\s*video\.paused\s*\|\|\s*video\.ended\s*\)/,
      "togglePlayback() must branch on actual video.paused || video.ended",
    );
    assert.match(
      filmSrc,
      /\bplayPromise\s*=\s*video\.play\s*\(\s*\)[\s\S]{0,1200}\bsyncPlayUI\s*\(\s*\)/,
      "startPlayback() must invoke syncPlayUI() on both play() resolution and rejection so blocked autoplay never leaves Play/Pause desynced",
    );
  });

  it("38. PyroBotExperience.ts enforces mobile idle deferral with zero eager <= 6000ms mobile overlay/secondary timers", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const expSrc = stripTsComments(readUtf8(EXPERIENCE_TS_PATH));

    // 38a. No MOBILE_*_IDLE_DELAY_MS constant for overlay/secondary rigs may declare an eager <= 6000ms timeout
    const mobileDelayConstants = [
      ...expSrc.matchAll(/\bconst\s+(MOBILE_[A-Z0-9_]*IDLE_DELAY_MS)\s*=\s*(\d+)\s*;/g),
    ];
    for (const [, name, rawMs] of mobileDelayConstants) {
      const ms = Number.parseInt(rawMs, 10);
      assert.ok(
        ms > 6000,
        `PyroBotExperience.ts ${name} = ${ms}ms must be > 6000ms (or removed via scroll/demand-only deferral) so mobile Lighthouse TBT never incurs eager background rig builds`,
      );
    }

    // 38b. Extract scheduleLazyBuilds(...) body via brace-balanced scanning
    const schedMatch = /\bprivate\s+scheduleLazyBuilds\s*\([^)]*\)\s*:\s*void\s*\{/.exec(expSrc);
    assert.ok(schedMatch, "PyroBotExperience.ts must define scheduleLazyBuilds()");
    const openIdx = schedMatch.index + schedMatch[0].length - 1;
    let depth = 1;
    let i = openIdx + 1;
    while (i < expSrc.length && depth > 0) {
      const ch = expSrc[i];
      if (ch === "'" || ch === '"' || ch === "`") {
        const q = ch;
        i += 1;
        while (i < expSrc.length) {
          if (expSrc[i] === "\\" && i + 1 < expSrc.length) {
            i += 2;
            continue;
          }
          if (expSrc[i] === q) {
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
    assert.equal(depth, 0, "Unbalanced braces while inspecting scheduleLazyBuilds()");
    const schedBody = expSrc.slice(openIdx, i);

    // 38c. Deep-linked / scrolled starts still build immediately
    assert.match(
      schedBody,
      /\binitialScroll\s*>=\s*SECONDARY_SCROLL_TRIGGER[\s\S]{0,120}\bensureSecondaryRigsBuilt\s*\(/,
      "scheduleLazyBuilds() must preserve immediate build when deep-linked past SECONDARY_SCROLL_TRIGGER",
    );

    // 38d. Unscrolled mobile must either return early before scheduling timers OR gate both timers strictly > 6000ms
    const overlayTimerIdx = schedBody.indexOf("overlayIdleTimeoutId = window.setTimeout");
    const preTimerSlice = overlayTimerIdx === -1 ? schedBody : schedBody.slice(0, overlayTimerIdx);

    const hasMobileEarlyReturn =
      /\bif\s*\([^)]*(?:unscrolledMobile|isMobileViewport|wasMobileViewport)[^)]*\)\s*(?:\{[\s\S]{0,220}\breturn\b|return\b)/.test(
        preTimerSlice,
      );

    const mobileOverlayConstMatch = /\bconst\s+MOBILE_OVERLAY_IDLE_DELAY_MS\s*=\s*(\d+)\s*;/.exec(expSrc);
    const mobileSecondaryConstMatch = /\bconst\s+MOBILE_SECONDARY_IDLE_DELAY_MS\s*=\s*(\d+)\s*;/.exec(expSrc);
    const hasStrictLongMobileTimers =
      mobileOverlayConstMatch !== null &&
      mobileSecondaryConstMatch !== null &&
      Number.parseInt(mobileOverlayConstMatch[1], 10) > 6000 &&
      Number.parseInt(mobileSecondaryConstMatch[1], 10) > 6000 &&
      /\bMOBILE_OVERLAY_IDLE_DELAY_MS\b/.test(schedBody) &&
      /\bMOBILE_SECONDARY_IDLE_DELAY_MS\b/.test(schedBody);

    assert.ok(
      hasMobileEarlyReturn || hasStrictLongMobileTimers,
      "scheduleLazyBuilds() must defer unscrolled mobile overlay & secondary builds (either return early for scroll/demand-only loading or use mobile idle delays strictly > 6000ms)",
    );
  });

  it("39. Round 10: All 4 lazy CSS modules enforce dark glassmorphism, zero hardcoded hex, zero pill border-radius, and Vite Hero preload exclusion", async () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    // 39a. Each of the 4 lazy CSS modules carries dark glassmorphism (backdrop-filter: blur), zero hex literals, and zero 999px/9999px pill radii
    for (const moduleName of LAZY_CSS_MODULES) {
      const cssPath = path.join(STYLES_DIR, moduleName);
      assert.ok(existsSync(cssPath), `Missing lazy CSS module: src/styles/${moduleName}`);
      const strippedCss = stripCssComments(readUtf8(cssPath));

      assert.match(
        strippedCss,
        /(?:-webkit-)?backdrop-filter\s*:\s*[^;}]*\bblur\s*\(/i,
        `Lazy CSS module src/styles/${moduleName} must preserve intentional dark glassmorphism (backdrop-filter: blur(...))`,
      );

      const rules = extractCssRuleBlocks(strippedCss);
      const hexViolations: string[] = [];
      const pillViolations: string[] = [];

      for (const rule of rules) {
        const sanitizedBody = rule.body.replace(/url\(\s*(['"]?)[\s\S]*?\1\s*\)/gi, "url()");
        const hexMatches = sanitizedBody.match(/#[0-9a-fA-F]{3,8}\b/g);
        if (hexMatches && hexMatches.length > 0) {
          hexViolations.push(`${rule.selector.trim()} -> ${hexMatches.join(", ")}`);
        }
        const pillMatch = /\bborder-radius\s*:\s*[^;}]*\b9999?px\b/i.exec(sanitizedBody);
        if (pillMatch) {
          pillViolations.push(`${rule.selector.trim()} -> ${pillMatch[0].trim()}`);
        }
      }

      assert.deepEqual(
        hexViolations,
        [],
        `Lazy CSS module src/styles/${moduleName} must contain zero hardcoded hex colors:\n${hexViolations.join("\n")}`,
      );
      assert.deepEqual(
        pillViolations,
        [],
        `Lazy CSS module src/styles/${moduleName} must not use forbidden 999px/9999px pill border-radius (reserved for primary CTA only):\n${pillViolations.join("\n")}`,
      );
    }

    // 39b. vite.config.ts DEFERRED_PRELOAD_CHUNKS excludes all 4 lazy CSS module bases from Hero preload
    const viteSrc = stripTsComments(readUtf8(VITE_CONFIG_PATH));
    const deferredListMatch =
      /\bconst\s+DEFERRED_PRELOAD_CHUNKS\s*=\s*\[([\s\S]*?)\]/.exec(viteSrc);
    assert.ok(deferredListMatch, "vite.config.ts must define DEFERRED_PRELOAD_CHUNKS");
    const deferredBody = deferredListMatch[1];

    const lazyCssBases = LAZY_CSS_MODULES.map((m) => m.replace(/\.css$/, ""));
    for (const base of lazyCssBases) {
      assert.match(
        deferredBody,
        new RegExp(`["']${escapeRegExp(base)}["']`),
        `vite.config.ts DEFERRED_PRELOAD_CHUNKS must exclude lazy CSS module base "${base}" from Hero preload`,
      );
    }

    const viteConfigMod = await import("../vite.config.ts");
    const resolveDeps = (
      viteConfigMod.default as {
        build?: {
          modulePreload?: {
            resolveDependencies?: (
              filename: string,
              deps: string[],
              context: { hostId: string; hostType: "html" | "js" },
            ) => string[];
          };
        };
      }
    ).build?.modulePreload?.resolveDependencies;
    assert.equal(typeof resolveDeps, "function", "vite.config.ts must export build.modulePreload.resolveDependencies");

    const keptHeroDep = "assets/index-CoreCss1.css";
    const lazyCssAssetDeps = lazyCssBases.flatMap((base) => [
      `assets/${base}-Chunk123.css`,
      `assets/${base}.css`,
    ]);
    const filtered = resolveDeps!(
      "index.html",
      [keptHeroDep, ...lazyCssAssetDeps],
      { hostId: "index.html", hostType: "html" },
    );
    assert.deepEqual(
      filtered,
      [keptHeroDep],
      "vite.config.ts build.modulePreload.resolveDependencies must exclude all 4 lazy CSS chunks from Hero preload",
    );
  });

  it("40. Round 10: Phone console uses non-redundant 'Blanket: Deployed' ops chip label while keeping 'Blanket deployed' banner and state text", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const phoneSrc = stripTsComments(readUtf8(PHONE_CONSOLE_TS_PATH));
    const storySrc = stripTsComments(readUtf8(STORY_TS_PATH));

    // 40a. Main-page demo #command-panel preserves deploy trigger, extinguished check card, and instant E-stop
    const cmdPanelHtml = extractElementById(html, "command-panel");
    assert.match(cmdPanelHtml, /\bid=["']btn-confirm-deploy["']/i);
    assert.match(cmdPanelHtml, /\bid=["']extinguished-check-card["']/i);
    assert.match(cmdPanelHtml, /\bid=["']cmd-estop-btn["']/i);

    // 40b. phoneConsole.ts keeps BLANKET_DEPLOYED_LABEL = "Blanket deployed" for banner/state text
    //      and OPS_BLANKET_DEPLOYED = "Deployed" for the "Blanket: Deployed" ops chip
    assert.match(
      phoneSrc,
      /\bconst\s+BLANKET_DEPLOYED_LABEL\s*=\s*["']Blanket deployed["']\s*;/,
      'phoneConsole.ts must keep BLANKET_DEPLOYED_LABEL = "Blanket deployed" for banner & state text',
    );
    assert.match(
      phoneSrc,
      /\bconst\s+OPS_BLANKET_DEPLOYED\s*=\s*["']Deployed["']\s*;/,
      'phoneConsole.ts must define OPS_BLANKET_DEPLOYED = "Deployed" for non-redundant "Blanket: Deployed" ops chip',
    );

    // 40c. getStatusPresentation() pairs text: BLANKET_DEPLOYED_LABEL with blanket: OPS_BLANKET_DEPLOYED (never redundant "Blanket: Blanket deployed")
    const statusPresMatch =
      /\bfunction\s+getStatusPresentation\s*\([^)]*\)\s*:\s*StatusPresentation\s*\{/.exec(phoneSrc);
    assert.ok(statusPresMatch, "phoneConsole.ts must define getStatusPresentation()");
    let depth = 1;
    let i = statusPresMatch.index + statusPresMatch[0].length;
    while (i < phoneSrc.length && depth > 0) {
      if (phoneSrc[i] === "{") depth += 1;
      else if (phoneSrc[i] === "}") depth -= 1;
      i += 1;
    }
    const statusPresBody = phoneSrc.slice(statusPresMatch.index, i);

    assert.match(
      statusPresBody,
      /state\.status\s*===\s*["']extinguished["'][\s\S]{0,180}\btext\s*:\s*BLANKET_DEPLOYED_LABEL\b[\s\S]{0,120}\bblanket\s*:\s*OPS_BLANKET_DEPLOYED\b/,
      'getStatusPresentation() must return text: "Blanket deployed" and blanket: "Deployed" when extinguished',
    );
    assert.doesNotMatch(
      statusPresBody,
      /\bblanket\s*:\s*(?:state\.blanketLoaded\s*\?[^:\n]+:\s*)?BLANKET_DEPLOYED_LABEL\b/,
      'getStatusPresentation() must never assign "Blanket deployed" to blanket ops chip (avoids redundant "Blanket: Blanket deployed")',
    );

    // 40d. Scrubber extinguished branch & renderBlanketOpsChip keep "Blanket: Deployed" non-redundant while banner/state stays "Blanket deployed"
    assert.match(
      phoneSrc,
      /\bstatusLabel\s*=\s*BLANKET_DEPLOYED_LABEL\s*;[\s\S]{0,60}\bblanketLabel\s*=\s*OPS_BLANKET_DEPLOYED\s*;/,
      'Scrubber extinguished branch must pair statusLabel = "Blanket deployed" with blanketLabel = "Deployed"',
    );
    assert.match(
      phoneSrc,
      /`Blanket:\s*\$\{normalized\}`/,
      'renderBlanketOpsChip() fallback must format non-redundant "Blanket: ${normalized}"',
    );
    assert.match(
      storySrc,
      /\bdeployedState\s*:\s*["']Blanket deployed["']/,
      'src/data/story.ts must preserve deployedState: "Blanket deployed"',
    );
  });

  it("41. Round 10: Induction cooling hookup is wired end-to-end and src/ + index.html contain zero console.log and zero legacy theme names", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    // 41a. Induction cooling hookup across kitchenCounter.ts, PyroBotExperience.ts, and fireEffect.ts
    const kitchenSrc = stripTsComments(readUtf8(KITCHEN_COUNTER_TS_PATH));
    const expSrc = stripTsComments(readUtf8(EXPERIENCE_TS_PATH));
    const fireSrc = stripTsComments(readUtf8(FIRE_EFFECT_TS_PATH));

    assert.match(
      kitchenSrc,
      /\bsetInductionCooling\??\s*:\s*\(\s*coolProgress\s*:\s*number\s*\)\s*=>\s*void\b/,
      "KitchenCounterRig interface in src/scene/kitchenCounter.ts must declare setInductionCooling(coolProgress: number): void",
    );
    assert.match(
      kitchenSrc,
      /\bconst\s+setInductionCooling\s*=\s*\(\s*coolProgress\s*:\s*number\s*\)\s*=>\s*\{/,
      "src/scene/kitchenCounter.ts must implement setInductionCooling(coolProgress)",
    );
    assert.match(
      kitchenSrc,
      /\breturn\s*\{[\s\S]{0,360}\bsetInductionCooling\b[\s\S]{0,360}\}/,
      "createKitchenCounter() must return setInductionCooling on KitchenCounterRig",
    );

    assert.match(
      expSrc,
      /\bthis\.pendingInductionCooling\s*=\s*inductionCoolProgress\b/,
      "PyroBotExperience.ts must track pendingInductionCooling for lazy kitchen counter mount sync",
    );
    assert.match(
      expSrc,
      /\bkitchenCounterExt\.setInductionCooling\?\.\(\s*this\.pendingInductionCooling\s*\)/,
      "PyroBotExperience.ts must forward pendingInductionCooling immediately when kitchenCounter finishes mounting",
    );
    assert.match(
      expSrc,
      /\bkitchenCounterExt\.setInductionCooling\?\.\(\s*inductionCoolProgress\s*\)/,
      "PyroBotExperience.ts must forward live inductionCoolProgress updates to kitchenCounter.setInductionCooling()",
    );

    assert.match(
      fireSrc,
      /\bcoolEmberUniforms\.uIntensity\.value\s*=\s*inductionHeatSmooth\b[\s\S]{0,360}\bsyncInductionCrosshairGlow\s*\(\s*inductionHeatSmooth\s*\)/,
      "src/scene/fireEffect.ts must synchronize inductionHeatSmooth with coolEmberUniforms and induction crosshair glow",
    );

    // 41b. Zero console.log and zero legacy theme names across all of src/ and index.html
    const filesToScan: string[] = [INDEX_HTML_PATH];
    const walkSrc = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) {
          walkSrc(full);
        } else if (/\.(?:ts|tsx|js|mjs|cjs|css|html)$/i.test(entry)) {
          filesToScan.push(full);
        }
      }
    };
    walkSrc(SRC_DIR);

    const consoleLogHits: string[] = [];
    const legacyThemeHits: string[] = [];
    const legacyRawRe = /\b(?:noomo|porcelain|lux-[a-z][\w-]*)\b|--bg-(?:white|porcelain)\b/i;
    const legacyPureWhiteThemeRe = /\bpure[\s-]white\b/i;

    for (const filePath of filesToScan) {
      const rel = path.relative(ROOT_DIR, filePath);
      const raw = readUtf8(filePath);
      const isCodeFile = /\.(?:ts|tsx|js|mjs|cjs)$/i.test(filePath);
      const isCssFile = /\.css$/i.test(filePath);
      const stripped = isCodeFile
        ? stripTsComments(raw)
        : isCssFile
          ? stripCssComments(raw)
          : stripHtmlComments(raw);

      if (isCodeFile && /\bconsole\.log\s*\(/.test(stripped)) {
        consoleLogHits.push(rel);
      }
      const rawLegacyMatch = legacyRawRe.exec(raw);
      if (rawLegacyMatch) {
        legacyThemeHits.push(`${rel} (${rawLegacyMatch[0]})`);
      } else {
        // Check pure-white in index.html, CSS, and non-comment JS/TS (ignoring GLSL shader comments like "blown pure-white pixels")
        const pureWhiteTarget = isCodeFile ? stripped.replace(/`[\s\S]*?`/g, (tpl) => tpl.replace(/\/\/[^\n]*/g, "")) : stripped;
        const pureWhiteMatch = legacyPureWhiteThemeRe.exec(pureWhiteTarget);
        if (pureWhiteMatch) {
          legacyThemeHits.push(`${rel} (${pureWhiteMatch[0]})`);
        }
      }
    }

    assert.deepEqual(
      consoleLogHits,
      [],
      `Found leftover console.log() calls in production source:\n${consoleLogHits.join("\n")}`,
    );
    assert.deepEqual(
      legacyThemeHits,
      [],
      `Found legacy theme identifiers (noomo/pure-white/porcelain/--bg-white/lux-*) in production source:\n${legacyThemeHits.join("\n")}`,
    );
  });

  it("42. Pre-baked Studio IBL assets (public/env/studio-ibl-mobile-pmrem.rgbe & studio-ibl-pmrem.rgbe) are copied to dist/env/ and stay within the Hero transfer budget", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const STUDIO_DESKTOP_IBL = "studio-ibl-pmrem.rgbe";
    const STUDIO_MOBILE_IBL = "studio-ibl-mobile-pmrem.rgbe";
    const KITCHEN_IBL = "kitchen-ibl-pmrem.rgbe";
    const HERO_TRANSFER_BUDGET_BYTES = 1.5 * 1024 * 1024; // 1.5 MB immutable Hero transfer ceiling
    const MAX_DESKTOP_STUDIO_IBL_WIRE_BYTES = 160 * 1024; // hard ceiling well above 35-65 KB target
    const MAX_MOBILE_STUDIO_IBL_WIRE_BYTES = 96 * 1024; // hard ceiling well above 18-30 KB target

    const isPowerOfTwo = (n: number): boolean => n > 0 && (n & (n - 1)) === 0;

    const measureWireBytes = (filePath: string, buf: Buffer): number => {
      if (/\.(?:woff2|avif|webp|jpe?g|png)$/i.test(filePath)) {
        return buf.length;
      }
      return Math.min(buf.length, gzipSync(buf, { level: 9 }).length);
    };

    const parsePyroIblHeader = (buf: Buffer, label: string) => {
      assert.ok(buf.length > 16, `${label} must exceed the 16-byte PYROIBL1 header (got ${buf.length} bytes)`);
      const magic = buf.subarray(0, 8).toString("ascii");
      assert.equal(magic, "PYROIBL1", `${label} must start with 8-byte PYROIBL1 magic header (got "${magic}")`);
      const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      let width = view.getUint16(8, true);
      let height = view.getUint16(10, true);
      let cubeSize = view.getUint16(12, true);
      if (!(isPowerOfTwo(cubeSize) && cubeSize >= 32 && cubeSize <= 512)) {
        width = view.getUint16(8, false);
        height = view.getUint16(10, false);
        cubeSize = view.getUint16(12, false);
      }
      assert.ok(
        width >= 64 && width <= 4096 && height >= 64 && height <= 4096,
        `${label} has invalid CubeUV atlas dimensions (${width}x${height})`,
      );
      assert.ok(
        isPowerOfTwo(cubeSize) && cubeSize >= 32 && cubeSize <= 512,
        `${label} has invalid cubeSize=${cubeSize} (expected power-of-two in [32, 512])`,
      );
      return { width, height, cubeSize };
    };

    // 42a. vite.config.ts must preserve default public/ -> dist/ static asset copying
    const viteSrc = stripTsComments(readUtf8(VITE_CONFIG_PATH));
    assert.doesNotMatch(
      viteSrc,
      /\bcopyPublicDir\s*:\s*false\b/,
      "vite.config.ts must not disable build.copyPublicDir (required to copy public/env/*.rgbe to dist/env/)",
    );
    assert.doesNotMatch(
      viteSrc,
      /\bpublicDir\s*:\s*false\b/,
      "vite.config.ts must not disable publicDir (required to copy public/env/*.rgbe to dist/env/)",
    );

    // 42b. Both pre-baked Studio IBL assets exist in public/env/, carry valid PYROIBL1 headers, and stay compact
    const pubDesktopPath = path.join(PUBLIC_ENV_DIR, STUDIO_DESKTOP_IBL);
    const pubMobilePath = path.join(PUBLIC_ENV_DIR, STUDIO_MOBILE_IBL);
    assert.ok(existsSync(pubDesktopPath), `Missing required pre-baked Studio IBL asset: public/env/${STUDIO_DESKTOP_IBL}`);
    assert.ok(existsSync(pubMobilePath), `Missing required pre-baked mobile Studio IBL asset: public/env/${STUDIO_MOBILE_IBL}`);
    assert.ok(statSync(pubDesktopPath).isFile(), `Expected regular file at public/env/${STUDIO_DESKTOP_IBL}`);
    assert.ok(statSync(pubMobilePath).isFile(), `Expected regular file at public/env/${STUDIO_MOBILE_IBL}`);

    const pubDesktopBuf = readFileSync(pubDesktopPath);
    const pubMobileBuf = readFileSync(pubMobilePath);
    const desktopMeta = parsePyroIblHeader(pubDesktopBuf, `public/env/${STUDIO_DESKTOP_IBL}`);
    const mobileMeta = parsePyroIblHeader(pubMobileBuf, `public/env/${STUDIO_MOBILE_IBL}`);

    assert.ok(
      mobileMeta.cubeSize <= 128 && mobileMeta.cubeSize <= desktopMeta.cubeSize,
      `public/env/${STUDIO_MOBILE_IBL} cubeSize (${mobileMeta.cubeSize}) must be <= 128 and <= desktop cubeSize (${desktopMeta.cubeSize})`,
    );

    const desktopWireBytes = measureWireBytes(pubDesktopPath, pubDesktopBuf);
    const mobileWireBytes = measureWireBytes(pubMobilePath, pubMobileBuf);
    assert.ok(
      desktopWireBytes <= MAX_DESKTOP_STUDIO_IBL_WIRE_BYTES,
      `public/env/${STUDIO_DESKTOP_IBL} wire size ${(desktopWireBytes / 1024).toFixed(1)} KB exceeds ${(MAX_DESKTOP_STUDIO_IBL_WIRE_BYTES / 1024).toFixed(0)} KB ceiling`,
    );
    assert.ok(
      mobileWireBytes <= MAX_MOBILE_STUDIO_IBL_WIRE_BYTES,
      `public/env/${STUDIO_MOBILE_IBL} wire size ${(mobileWireBytes / 1024).toFixed(1)} KB exceeds ${(MAX_MOBILE_STUDIO_IBL_WIRE_BYTES / 1024).toFixed(0)} KB ceiling`,
    );
    assert.ok(
      mobileWireBytes <= desktopWireBytes,
      `public/env/${STUDIO_MOBILE_IBL} (${(mobileWireBytes / 1024).toFixed(1)} KB wire) must not exceed desktop ${STUDIO_DESKTOP_IBL} (${(desktopWireBytes / 1024).toFixed(1)} KB wire)`,
    );

    // Kitchen IBL (if present) must also carry a valid PYROIBL1 header and stay excluded from eager Hero preload
    const pubKitchenPath = path.join(PUBLIC_ENV_DIR, KITCHEN_IBL);
    const pubKitchenBuf = existsSync(pubKitchenPath) ? readFileSync(pubKitchenPath) : null;
    if (pubKitchenBuf) {
      parsePyroIblHeader(pubKitchenBuf, `public/env/${KITCHEN_IBL}`);
    }
    const indexHtml = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    assert.doesNotMatch(
      indexHtml,
      /<link\b[^>]*\brel=["'](?:preload|modulepreload)["'][^>]*kitchen-ibl-pmrem\.rgbe/i,
      "index.html must not eagerly preload kitchen-ibl-pmrem.rgbe on Hero boot (Ch. 3/4 lazy only)",
    );

    // 42c. When dist/ is built, both Studio IBL files are copied verbatim to dist/env/ and total Hero transfer stays < 1.5 MB
    if (existsSync(DIST_DIR)) {
      const distDesktopPath = path.join(DIST_ENV_DIR, STUDIO_DESKTOP_IBL);
      const distMobilePath = path.join(DIST_ENV_DIR, STUDIO_MOBILE_IBL);
      assert.ok(
        existsSync(distDesktopPath) && statSync(distDesktopPath).isFile(),
        `Missing built pre-baked Studio IBL copy: dist/env/${STUDIO_DESKTOP_IBL} (run vite build to sync public/env -> dist/env)`,
      );
      assert.ok(
        existsSync(distMobilePath) && statSync(distMobilePath).isFile(),
        `Missing built pre-baked mobile Studio IBL copy: dist/env/${STUDIO_MOBILE_IBL} (run vite build to sync public/env -> dist/env)`,
      );

      const distDesktopBuf = readFileSync(distDesktopPath);
      const distMobileBuf = readFileSync(distMobilePath);
      assert.equal(
        Buffer.compare(pubDesktopBuf, distDesktopBuf),
        0,
        `dist/env/${STUDIO_DESKTOP_IBL} must match public/env/${STUDIO_DESKTOP_IBL} byte-for-byte`,
      );
      assert.equal(
        Buffer.compare(pubMobileBuf, distMobileBuf),
        0,
        `dist/env/${STUDIO_MOBILE_IBL} must match public/env/${STUDIO_MOBILE_IBL} byte-for-byte`,
      );

      if (pubKitchenBuf) {
        const distKitchenPath = path.join(DIST_ENV_DIR, KITCHEN_IBL);
        assert.ok(
          existsSync(distKitchenPath) && statSync(distKitchenPath).isFile(),
          `Missing built Kitchen IBL copy: dist/env/${KITCHEN_IBL}`,
        );
        assert.equal(
          Buffer.compare(pubKitchenBuf, readFileSync(distKitchenPath)),
          0,
          `dist/env/${KITCHEN_IBL} must match public/env/${KITCHEN_IBL} byte-for-byte`,
        );
      }

      const distIndexPath = path.join(DIST_DIR, "index.html");
      if (existsSync(distIndexPath)) {
        const distHtml = readUtf8(distIndexPath);
        assert.doesNotMatch(
          distHtml,
          /<link\b[^>]*\brel=["'](?:preload|modulepreload)["'][^>]*kitchen-ibl-pmrem\.rgbe/i,
          "dist/index.html must not eagerly preload kitchen-ibl-pmrem.rgbe on Hero boot",
        );

        const heroRelFiles = new Set<string>(["index.html"]);
        for (const attrMatch of distHtml.matchAll(/(?:src|href)=["']\.\/([^"'?#]+)["']/g)) {
          const rel = attrMatch[1];
          if (rel.startsWith("assets/") || rel.startsWith("fonts/")) {
            heroRelFiles.add(rel);
          }
        }
        const distAssetsDir = path.join(DIST_DIR, "assets");
        if (existsSync(distAssetsDir)) {
          for (const assetFile of readdirSync(distAssetsDir)) {
            if (
              /^(?:PyroBotExperience|three-core|three-addons|motionSystem|prebakedIbl|prebaked-ibl|index|app-data|gsap|ui-chrome)-/.test(
                assetFile,
              )
            ) {
              heroRelFiles.add(path.posix.join("assets", assetFile));
            }
          }
        }
        if (existsSync(path.join(DIST_DIR, "media", "pyro-studio-hero.avif"))) {
          heroRelFiles.add("media/pyro-studio-hero.avif");
        }

        let heroBaseWireBytes = 0;
        for (const relFile of heroRelFiles) {
          const absFile = path.join(DIST_DIR, ...relFile.split("/"));
          if (!existsSync(absFile) || !statSync(absFile).isFile()) continue;
          heroBaseWireBytes += measureWireBytes(absFile, readFileSync(absFile));
        }

        const desktopHeroTotalBytes = heroBaseWireBytes + desktopWireBytes;
        const mobileHeroTotalBytes = heroBaseWireBytes + mobileWireBytes;

        assert.ok(
          desktopHeroTotalBytes < HERO_TRANSFER_BUDGET_BYTES,
          `Desktop Hero wire transfer (${(desktopHeroTotalBytes / 1024).toFixed(1)} KB = ${(heroBaseWireBytes / 1024).toFixed(1)} KB base + ${(desktopWireBytes / 1024).toFixed(1)} KB IBL) exceeds 1.5 MB budget`,
        );
        assert.ok(
          mobileHeroTotalBytes < HERO_TRANSFER_BUDGET_BYTES,
          `Mobile Hero wire transfer (${(mobileHeroTotalBytes / 1024).toFixed(1)} KB = ${(heroBaseWireBytes / 1024).toFixed(1)} KB base + ${(mobileWireBytes / 1024).toFixed(1)} KB IBL) exceeds 1.5 MB budget`,
        );
      }
    }
  });

  it("43. Minimal Connect page (connect.html) renders only live camera feed, alerts, and instant E-stop (no controller/telemetry clutter) with autonomous >80% copy", () => {
    assert.ok(existsSync(CONNECT_HTML_PATH), "Missing connect.html");
    const connectHtml = stripHtmlComments(readUtf8(CONNECT_HTML_PATH));

    // Semantic landmarks & accessibility basics
    assert.match(connectHtml, /<a\b[^>]*\bclass=["'][^"']*\bskip-link\b[^"']*["'][^>]*\bhref=["']#connect-main["']/i);
    assert.match(connectHtml, /<header\b[^>]*\bid=["']connect-header["']/i);
    assert.match(connectHtml, /<main\b[^>]*\bid=["']connect-main["']/i);
    assert.match(connectHtml, /<h1\b[^>]*>[\s\S]*?<\/h1>/i);

    // Required minimal Connect modules: live camera feed, fire status & alerts, instant E-stop
    for (const requiredId of [
      "camera-viewport",
      "camera-feed-img",
      "sim-camera-host",
      "camera-det-box",
      "fire-status-card",
      "estop-module",
      "btn-connect-estop",
      "btn-deck-estop",
      "btn-mobile-estop",
      "btn-clear-estop",
      "alerts-panel",
      "alerts-list",
    ] as const) {
      const el = extractElementById(connectHtml, requiredId);
      assert.ok(el.length > 0, `connect.html must include #${requiredId}`);
    }

    // Autonomous >80% straight-arm copy; zero legacy controller/human-gate/claw wording
    assert.match(connectHtml, /\bautonomous\b/i, "connect.html must describe autonomous fire deployment");
    assert.match(connectHtml, /80%/, "connect.html must state the 80% fire-confidence threshold");
    assert.doesNotMatch(connectHtml, /asks a chef before it acts/i, "connect.html must not contain legacy chef-confirmation wording");
    assert.doesNotMatch(connectHtml, /\b(?:claw|claws|gripper|grippers)\b/i, "connect.html must not contain legacy claw/gripper wording");

    // Minimal Connect page must NOT render drive controllers, joysticks, WASD keycaps, speed switches, or telemetry chips
    for (const removedControlId of [
      "control-deck",
      "rover-joystick",
      "joystick-knob",
      "motor-arc-svg",
      "speed-switch",
      "keycap-w",
      "keycap-a",
      "keycap-s",
      "keycap-d",
      "gamepad-status-pill",
      "header-battery-chip",
      "header-wifi-chip",
      "header-fps-chip",
      "cam-edge-standoff",
      "cam-edge-latency",
      "cam-edge-arm",
    ] as const) {
      assert.doesNotMatch(
        connectHtml,
        new RegExp(`\\bid=["']${escapeRegExp(removedControlId)}["']`, "i"),
        `Minimal connect.html must not render removed controller/telemetry element #${removedControlId}`,
      );
    }
  });

  it("44. #action-phase-stepper exposes all 4 scroll-triggered kitchen beats (approach, fire, deploying, smothered) and phoneConsole.ts has no unconditional entry wall-clock deploy timer", () => {
    const stripTsComments = (src: string): string =>
      src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const phoneSrc = stripTsComments(readUtf8(PHONE_CONSOLE_TS_PATH));

    // 44a. #action-phase-stepper in index.html exposes all 4 scroll-triggered kitchen beats in order
    const stepperHtml = extractElementById(html, "action-phase-stepper");
    assert.ok(stepperHtml.length > 0, "index.html must include #action-phase-stepper");
    const phaseButtons = extractElementsByTag(stepperHtml, "button");
    assert.equal(
      phaseButtons.length,
      4,
      `Expected exactly 4 phase buttons inside #action-phase-stepper, found ${phaseButtons.length}`,
    );

    const exposedPhases = phaseButtons.map((btnHtml) => {
      const m = /\bdata-action-phase=["']([^"']+)["']/i.exec(btnHtml);
      assert.ok(
        m,
        `Every button in #action-phase-stepper must declare data-action-phase: ${btnHtml}`,
      );
      assert.ok(
        stripTags(btnHtml).length > 0,
        `Every button in #action-phase-stepper must have a non-empty visible label: ${btnHtml}`,
      );
      return m[1].trim();
    });
    assert.deepEqual(
      exposedPhases,
      ["approach", "fire", "deploying", "smothered"],
      "#action-phase-stepper must expose all 4 scroll-triggered kitchen beats in order: approach, fire, deploying, smothered",
    );

    // 44b. phoneConsole.ts does NOT prematurely fire an unconditional wall-clock deploy timer on entry
    assert.doesNotMatch(
      phoneSrc,
      /\b(?:AUTO_DEPLOY_DELAY_MS|autoDeployTimerId|triggerAutonomousDeploy|syncAutonomousDeployTrigger)\b/,
      "phoneConsole.ts must not retain an unconditional wall-clock auto-deploy timer (AUTO_DEPLOY_DELAY_MS / autoDeployTimerId / syncAutonomousDeployTrigger)",
    );

    // Inspect every setTimeout(...) call in phoneConsole.ts to ensure none triggers blanket deployment
    const timeoutRe = /\bsetTimeout\s*\(/g;
    let timeoutMatch: RegExpExecArray | null;
    while ((timeoutMatch = timeoutRe.exec(phoneSrc)) !== null) {
      const openParenIdx = timeoutMatch.index + timeoutMatch[0].length - 1;
      let depth = 1;
      let idx = openParenIdx + 1;
      while (idx < phoneSrc.length && depth > 0) {
        const ch = phoneSrc[idx];
        if (ch === "'" || ch === '"' || ch === "`") {
          const quote = ch;
          idx += 1;
          while (idx < phoneSrc.length) {
            if (phoneSrc[idx] === "\\" && idx + 1 < phoneSrc.length) {
              idx += 2;
              continue;
            }
            if (phoneSrc[idx] === quote) {
              idx += 1;
              break;
            }
            idx += 1;
          }
          continue;
        }
        if (ch === "(") depth += 1;
        else if (ch === ")") depth -= 1;
        idx += 1;
      }
      const timeoutCallBody = phoneSrc.slice(openParenIdx, idx);
      assert.doesNotMatch(
        timeoutCallBody,
        /\b(?:triggerAutonomousDeploy|Deploy the fire blanket|deploy_blanket)\b/i,
        `phoneConsole.ts setTimeout() must never prematurely trigger blanket deployment on a wall-clock timer: ${timeoutCallBody.slice(0, 140)}`,
      );
    }

    // 44c. phoneConsole.ts wires scroll-driven kitchen choreography across all 4 beats
    assert.match(
      phoneSrc,
      /\bsyncScrollChoreography\b/,
      "phoneConsole.ts must expose syncScrollChoreography() so kitchen phases follow scroll position",
    );
    const phaseTypeMatch = /\bexport\s+type\s+ScrollChoreographyPhase\s*=([\s\S]*?);/.exec(phoneSrc);
    assert.ok(
      phaseTypeMatch,
      "phoneConsole.ts must export ScrollChoreographyPhase covering the 4 scroll-triggered kitchen beats",
    );
    for (const beat of ["approach", "fire", "deploying", "smothered"] as const) {
      assert.match(
        phaseTypeMatch[1],
        new RegExp(`["']${beat}["']`),
        `phoneConsole.ts ScrollChoreographyPhase must include "${beat}"`,
      );
    }
  });

  it("45. Header nav exposes the 4 canonical chapters + #nav-dashboard-cta (href='/dashboard'), footer links to ./connect.html and ./talk.html, and connect.html links to ./talk.html", () => {
    const html = stripHtmlComments(readUtf8(INDEX_HTML_PATH));
    const expectedNavLabels = [
      "What it is",
      "How it's built",
      "In action",
      "Why it matters",
    ] as const;

    // 45a. Desktop .chapter-nav inside #hud-top exposes the 4 canonical chapter links + #nav-dashboard-cta
    const hudTopHtml = extractElementById(html, "hud-top");
    const chapterNavs = extractElementsByClass(hudTopHtml, "chapter-nav");
    assert.equal(chapterNavs.length, 1, "Expected a single .chapter-nav inside #hud-top in index.html");
    const chapterNavHtml = chapterNavs[0];

    const navItemMatches = chapterNavHtml.match(/<(?:button|a)\b[^>]*>[\s\S]*?<\/(?:button|a)>/gi) ?? [];
    assert.equal(
      navItemMatches.length,
      4,
      `Expected 4 header nav items in .chapter-nav, found ${navItemMatches.length}`,
    );
    const navLabels = navItemMatches.map((item) =>
      stripTags(item).replace(/[\u2019\u2018]|&rsquo;/gi, "'"),
    );
    assert.deepEqual(
      navLabels,
      [...expectedNavLabels],
      `Expected .chapter-nav items to match the 4 canonical labels, got ${JSON.stringify(navLabels)}`,
    );

    const dashboardCtaEl = extractElementById(hudTopHtml, "nav-dashboard-cta");
    assert.match(
      dashboardCtaEl,
      /^<a\b[^>]*\bhref=["']\/dashboard["'][^>]*>/i,
      'index.html #nav-dashboard-cta must be an <a> link with href="/dashboard"',
    );

    // 45b. Footer exposes links to ./connect.html (#nav-connect-pyro) and ./talk.html
    const footerHtml = extractElementById(html, "site-footer");
    const footerConnectEl = extractElementById(footerHtml, "nav-connect-pyro");
    assert.match(
      footerConnectEl,
      /^<a\b[^>]*\bhref=["']\.\/connect\.html["'][^>]*>/i,
      'index.html footer #nav-connect-pyro must link to href="./connect.html"',
    );
    assert.match(
      footerHtml,
      /<a\b[^>]*\bhref=["']\.\/talk\.html["'][^>]*>/i,
      'index.html footer must include an <a href="./talk.html"> link',
    );

    // 45c. connect.html links to ./talk.html
    assert.ok(existsSync(CONNECT_HTML_PATH), "Missing connect.html");
    const connectHtml = stripHtmlComments(readUtf8(CONNECT_HTML_PATH));
    assert.match(
      connectHtml,
      /<a\b[^>]*\bhref=["']\.\/talk\.html["'][^>]*>/i,
      'connect.html must include an <a href="./talk.html"> link',
    );
  });
});
