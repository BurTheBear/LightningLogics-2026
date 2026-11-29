import type { DataTexture } from "three";
import type {
  AIVisionController,
  AIVisionPreviewOptions,
  ThermalPalette,
  VisionMode,
  VisionScenario,
} from "../ui/aiVisionPreview";
import type {
  PhoneConsoleController,
  PhoneConsoleOptions,
} from "../ui/phoneConsole";
import type { SpecDrawerController } from "../ui/specDrawer";
import type {
  ActionFilmPlayerController,
  ActionFilmPlayerOptions,
} from "./actionFilmPlayer";
import type {
  ActiveSignalBusId,
  SignalFlowTelemetryController,
  SignalFlowTelemetryOptions,
} from "./signalFlowTelemetry";
import type {
  SiteModalsController,
  SiteModalsOptions,
} from "./siteModals";
import type {
  LuxuryCursorController,
  LuxuryCursorOptions,
} from "../ui/luxuryCursor";
import type {
  RobotRole,
  RobotSimState,
  SensitivityLevel,
} from "../data/assistant";
import { KITCHEN_ZONES } from "../data/story";
import { UNSAFE_RETURN_FOCUS_SELECTOR } from "./uiChrome";

export { UNSAFE_RETURN_FOCUS_SELECTOR };

export const HERO_BOOT_GUARD_MS = 1800;
export const POST_SETTLE_IDLE_MS = 3800;
export const MOBILE_POST_SETTLE_IDLE_MS = 12000;
export const STUDIO_IBL_BOOT_TIMEOUT_MS = 1200;

export type SpeculativeChunkId =
  | "build-overlays"
  | "wiring-harness"
  | "kitchen-ibl"
  | "kitchen-rig"
  | "fire-rig"
  | "phone-console"
  | "ai-vision"
  | "spec-drawer"
  | "action-film"
  | "signal-telemetry"
  | "site-modals"
  | "luxury-cursor";

export type PrefetchUnlockReason =
  | "deep-link"
  | "scroll"
  | "interaction"
  | "post-settle-idle";

export interface PostSettlePrefetchOptions {
  /** Minimum calm post-hero window before unprompted speculative prefetch is eligible on desktop (only when requireUserIntent is false). Defaults to 3800 ms. */
  settleDelayMs?: number;
  /** Calm fallback window for unscrolled mobile viewports (<=960px or coarse pointer, scrollY < 24) when requireUserIntent is false. Defaults to 12000 ms (>= 11000 ms). */
  mobileSettleDelayMs?: number;
  /** Minimum Hero boot guard window in ms before early scroll-triggered speculative prefetch drains. Defaults to 1800 ms (bypassed on deep-link, direct control interaction, or scrolling past Hero). */
  heroBootGuardMs?: number;
  /** When true (default), strictly defer unprompted idle prefetch until explicit user scroll intent, control interaction, or deep-link so Lighthouse Hero transfer stays <=550 KB with 0 speculative TBT. */
  requireUserIntent?: boolean;
  /** Quiet pause between consecutive speculative chunks so TBT stays near zero. Defaults to 280 ms. */
  interChunkBreatherMs?: number;
  /** Optional chunk warmer overrides (primarily for testing or custom host integration). */
  chunkWarmers?: Partial<Record<SpeculativeChunkId, () => Promise<unknown>>>;
  /** Optional monotonic clock override in ms. */
  now?: () => number;
  /** Optional initial URL hash override (defaults to window.location.hash). */
  initialHash?: string;
  /** Optional mobile viewport detector override (primarily for testing or custom host integration). */
  isMobileViewport?: () => boolean;
}

export interface PostSettlePrefetchOrchestrator {
  isUnlocked: () => boolean;
  getUnlockReason: () => PrefetchUnlockReason | null;
  notifyUserInteraction: (
    reason?: Exclude<PrefetchUnlockReason, "post-settle-idle">,
  ) => void;
  notifyChapter: (chapter: string) => void;
  enqueue: (
    id: SpeculativeChunkId,
    opts?: {
      priority?: "high" | "normal";
      customTask?: () => Promise<unknown>;
    },
  ) => void;
  markWarmed: (id: SpeculativeChunkId) => void;
  isWarmed: (id: SpeculativeChunkId) => boolean;
  dispose: () => void;
}

export interface LazyAIVisionController extends AIVisionController {
  ensureLoaded: () => Promise<AIVisionController | null>;
  prefetch: () => void;
  isLoaded: () => boolean;
  setLivePeakTempC?: (tempC: number, extinguished: boolean) => void;
  destroy: () => void;
}

export interface LazyPhoneConsoleController extends PhoneConsoleController {
  ensureLoaded: () => Promise<PhoneConsoleController | null>;
  prefetch: () => void;
  isLoaded: () => boolean;
  setRole: (role: RobotRole) => void;
  setState: (patch: Partial<RobotSimState>) => void;
  destroy: () => void;
}

export interface LazySpecDrawerController extends SpecDrawerController {
  ensureLoaded: () => Promise<SpecDrawerController | null>;
  prefetch: () => void;
  isLoaded: () => boolean;
  destroy: () => void;
}

export interface LazyActionFilmPlayerController
  extends ActionFilmPlayerController {
  ensureLoaded: () => Promise<ActionFilmPlayerController | null>;
  prefetch: () => void;
  isLoaded: () => boolean;
  destroy: () => void;
}

export interface LazySignalFlowTelemetryController
  extends SignalFlowTelemetryController {
  ensureLoaded: () => Promise<SignalFlowTelemetryController | null>;
  prefetch: () => void;
  isLoaded: () => boolean;
  destroy: () => void;
}

export interface LazySiteModalsController extends SiteModalsController {
  ensureLoaded: () => Promise<SiteModalsController | null>;
  prefetch: () => void;
  isLoaded: () => boolean;
  destroy: () => void;
}

export interface LazyLuxuryCursorOptions extends LuxuryCursorOptions {
  /** Optional runtime capability override (defaults to desktop >= 960px, fine pointer, no reduced-motion). */
  canEnable?: () => boolean;
  /** Minimum Hero boot window in ms before passive desktop pointer movement loads the cursor chunk. Defaults to 1800 ms. */
  heroBootGuardMs?: number;
}

export interface LazyLuxuryCursorController extends LuxuryCursorController {
  ensureLoaded: () => Promise<LuxuryCursorController | null>;
  prefetch: () => void;
  isLoaded: () => boolean;
  destroy: () => void;
}

type PeakTempVisionController = AIVisionController & {
  setLivePeakTempC?: (tempC: number, extinguished: boolean) => void;
};

type ExtendedPhoneConsoleController = PhoneConsoleController & {
  setRole?: (role: RobotRole) => void;
  setState?: (patch: Partial<RobotSimState>) => void;
};

const LAZY_STYLE_ID = "pyro-lazy-module-styles";
const LOADING_REVEAL_DELAY_MS = 130;
const LAZY_CSS_WAIT_TIMEOUT_MS = 1800;
const AUTO_RETRY_DELAYS_MS: readonly number[] = [350, 950];
const COOLING_SETTLED_THRESHOLD_C = 72;
const PREFETCH_HOVER_DWELL_MS = 65;
const INTER_CHUNK_BREATHER_MS = 280;
const SCROLL_QUIET_MS = 220;
const IDLE_MIN_BUDGET_MS = 10;
const IDLE_MAX_DEFERRALS = 3;
const IDLE_POST_SETTLE_TIMEOUT_MS = 1800;
const IDLE_INTERACTIVE_TIMEOUT_MS = 650;
const SCROLL_UNLOCK_MIN_Y = 40;
const SCROLL_UNLOCK_DELTA_PX = 16;
const HERO_SCROLL_BYPASS_MIN_PX = 160;
const MOBILE_PREFETCH_BREAKPOINT_PX = 960;
const MOBILE_UNSCROLLED_MAX_Y = 24;

const PHONE_VISION_CSS_HINTS = ["phone-vision", "phone-console", "ai-vision"] as const;
const SPEC_DRAWER_CSS_HINTS = ["spec-drawer", "specdrawer"] as const;
const SITE_MODALS_CSS_HINTS = ["site-modals", "sitemodals"] as const;
const ACTION_FILM_CSS_HINTS = ["action-film", "actionfilmplayer"] as const;
const SIGNAL_FLOW_CSS_HINTS = ["signal-flow", "signalflowtelemetry"] as const;

const PREFETCH_WARM_CHAPTERS = ["how-built", "in-action"] as const;
const SPEC_PREFETCH_TRIGGER_SELECTOR =
  '#btn-open-specs, #btn-open-specs-why, #callout-spec-btn, [aria-controls="spec-drawer"], [data-open-specs]';
const PHONE_PREFETCH_TRIGGER_SELECTOR =
  '[data-chapter="in-action"], #btn-toggle-command, [data-open-kitchen-demo], [aria-controls="command-panel"], [data-action-mode="3d"]';
const VISION_PREFETCH_TRIGGER_SELECTOR =
  '[data-action-mode="vision"], [data-chapter="in-action"], #btn-toggle-command, [data-open-kitchen-demo]';
const FILM_PREFETCH_TRIGGER_SELECTOR =
  '[data-action-mode="film"], [data-chapter="in-action"], [data-open-kitchen-demo]';
const SIGNAL_PREFETCH_TRIGGER_SELECTOR =
  '[data-chapter="how-built"], [data-build-stage="data-flow"], #btn-toggle-signals, #signal-legend, .data-flow-step, [data-signal-bus]';
const MODALS_PREFETCH_TRIGGER_SELECTOR =
  '[data-open-media], [data-open-shortcuts], #btn-open-media, #btn-open-shortcuts, [aria-controls="media-modal"], [aria-controls="shortcuts-modal"]';
const INTERACTION_UNLOCK_SELECTOR =
  '[data-chapter="how-built"], [data-chapter="in-action"], [data-chapter="what-is-pyro"], [data-chapter="why-pyro"], [data-build-stage], [data-action-mode], [data-open-kitchen-demo], [data-open-specs], [data-open-media], [data-open-shortcuts], [data-mobile-nav-toggle], [data-nav-more-toggle], [data-signal-bus], .data-flow-step, #btn-mobile-menu, #btn-nav-more, #btn-toggle-command, #btn-open-specs, #btn-open-specs-why, #callout-spec-btn, #btn-toggle-signals, #build-stepper, #signal-legend, #action-mode-tabs, [aria-controls="command-panel"], [aria-controls="spec-drawer"], [aria-controls="media-modal"], [aria-controls="shortcuts-modal"]';

const LAZY_STYLES =
  "@keyframes plz-b{0%{transform:translate3d(-35%,0,0) scaleX(.32);opacity:.38}50%{transform:translate3d(28%,0,0) scaleX(.56);opacity:.82}100%{transform:translate3d(105%,0,0) scaleX(.32);opacity:.38}}" +
  "@keyframes plz-p{0%,100%{opacity:.46}50%{opacity:.82}}" +
  "@keyframes plz-in{from{opacity:0;transform:translate3d(0,4px,0)}to{opacity:1;transform:none}}" +
  ".plz-rel{position:relative}" +
  ".plz-track{position:absolute;inset:0 0 auto 0;height:2px;overflow:hidden;pointer-events:none;z-index:40;border-radius:inherit}" +
  ".plz-bar{display:block;width:100%;height:100%;background:var(--ink,#F3F4F6);opacity:.55;transform-origin:left center;will-change:transform,opacity;animation:plz-b 1.35s cubic-bezier(.16,1,.3,1) infinite}" +
  ".plz-pill,.plz-err{position:absolute;left:16px;right:16px;display:flex;align-items:center}" +
  ".plz-pill{bottom:14px;z-index:42;gap:8px;padding:8px 12px;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.08));background:rgba(13,16,21,.92);color:var(--ink-muted,#9AA3AE);font:500 .8125rem/1.35 inherit;pointer-events:none;animation:plz-in 160ms cubic-bezier(.22,1,.36,1) both}" +
  ".plz-dot{flex:0 0 auto;width:6px;height:6px;border-radius:50%;background:var(--ink,#F3F4F6);opacity:.55;animation:plz-p 1.5s ease-in-out infinite}" +
  ".plz-err{bottom:16px;z-index:45;flex-wrap:wrap;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(13,16,21,.96);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:var(--ink,#F3F4F6);font:.875rem/1.4 inherit;pointer-events:auto}" +
  ".plz-err-t{margin:0;flex:1 1 12rem;text-wrap:pretty}" +
  ".plz-retry{appearance:none;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-height:36px;min-width:72px;padding:6px 14px;border-radius:8px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:inherit;font:500 .875rem/1.2 inherit;white-space:nowrap;cursor:pointer;touch-action:manipulation;transition:background-color 150ms ease,border-color 150ms ease}" +
  ".plz-retry:hover{background:rgba(255,255,255,.14);border-color:rgba(255,255,255,.34)}" +
  ".plz-retry:focus-visible{outline:2px solid var(--ink,#F3F4F6);outline-offset:3px}" +
  ".plz-vision-ph,.plz-film-ph{position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(5,6,8,.82);pointer-events:none;opacity:0;transition:opacity 180ms ease}" +
  ".plz-vision-ph{background:var(--bg,#000000)}" +
  ".is-module-loading .plz-vision-ph,.is-module-loading .plz-film-ph{opacity:1}" +
  ".plz-vision-frame{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:100%;border:1px solid var(--line,rgba(255,255,255,.08));border-radius:8px}" +
  ".plz-vision-lbl{display:inline-flex;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.08));background:rgba(13,16,21,.88);color:var(--ink-muted,#9AA3AE);font:500 .8125rem/1.3 inherit;font-variant-numeric:tabular-nums}" +
  ".plz-thumb-ph{position:absolute;inset:0;z-index:2;border-radius:inherit;background:rgba(255,255,255,.05);pointer-events:none;opacity:0;transition:opacity 180ms ease}" +
  ".is-module-loading .plz-thumb-ph{opacity:1;animation:plz-p 1.8s ease-in-out infinite}" +
  "#command-panel .phone-details-content .cmd-messages{min-height:5.5rem}" +
  ".plz-msg-ph{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:8px;min-height:5.5rem;padding:12px;pointer-events:none}" +
  ".is-module-loading .plz-msg-ph .plz-sk{opacity:1;animation:plz-p 1.8s ease-in-out infinite}" +
  "#spec-drawer .spec-bom-mass{min-width:9rem}" +
  ".plz-sk-c{min-height:8.75rem}.plz-sk-r{pointer-events:none;cursor:default}" +
  ".plz-sk-g,.plz-sk-m{display:flex;flex-direction:column;gap:5px}.plz-sk-g{justify-content:center}.plz-sk-m{align-items:flex-end}" +
  ".plz-sk-ms{display:flex;align-items:center;justify-content:flex-end;gap:8px;width:100%}" +
  ".plz-sk,.plz-sk-chip,.plz-sk-pct,.plz-sk-t{opacity:0;transition:opacity 180ms ease}" +
  ".plz-sk{display:block;height:12px;border-radius:4px;background:rgba(255,255,255,.07)}.plz-sk--s{height:10px}.plz-sk--l{height:15px}" +
  ".plz-sk-t{flex:1 1 auto;min-width:3.75rem;height:3px;border-radius:2px;background:var(--line,rgba(255,255,255,.08))}" +
  ".plz-sk-chip{display:inline-block;width:4.75rem;height:22px;border-radius:8px;border:1px solid var(--line,rgba(255,255,255,.08));background:rgba(255,255,255,.04)}" +
  ".plz-sk-pct{flex:0 0 auto;width:3.3em;height:11px;border-radius:3px;background:rgba(255,255,255,.06)}" +
  ".plz-sk-bd{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border-radius:var(--radius-card,12px);border:1px solid var(--line,rgba(255,255,255,.08));background:rgba(255,255,255,.02);pointer-events:none}" +
  ".plz-sk-bd-h{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;min-height:2.45rem}" +
  ".plz-sk-bd-i{flex:1 1 16rem;display:flex;flex-direction:column;gap:6px;min-width:0}" +
  ".plz-sk-bd-tr{width:100%;height:6px;border-radius:999px;background:var(--line,rgba(255,255,255,.08))}" +
  ".plz-sk-bd-gr{display:grid;grid-template-columns:repeat(auto-fit,minmax(11.5rem,1fr));gap:8px}" +
  ".plz-sk-bd-bt{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:34px;padding:7px 10px;border-radius:var(--radius-chip,8px);border:1px solid var(--line,rgba(255,255,255,.08));background:rgba(255,255,255,.02)}" +
  "#spec-drawer.is-module-loading :is(.plz-sk,.plz-sk-chip,.plz-sk-pct){opacity:1;animation:plz-p 1.8s ease-in-out infinite}" +
  "#spec-drawer.is-module-loading .plz-sk-t{opacity:1}" +
  ".plz-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;pointer-events:none}" +
  // Zero-specificity :where(...) pre-CSS-chunk shell containment guards (0.000 CLS while lazy CSS chunks inject; never override real rules)
  ":where(#command-panel:is(.is-open,.is-visible)){position:fixed;top:clamp(5rem,50% + 1.25rem,54%);right:var(--page-gutter,1.5rem);z-index:42;width:min(25rem,36vw);max-height:calc(100dvh - 6.5rem);opacity:1;visibility:visible;pointer-events:auto;transform:translate3d(0,-50%,0);contain:layout style}" +
  ":where(#command-panel .phone-bezel){display:flex;flex-direction:column;padding:var(--panel-pad,32px);border:1px solid var(--line,rgba(255,255,255,.08));border-radius:var(--radius-panel,20px);background:var(--surface-glass,rgba(13,16,21,.8));-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:var(--ink,#F3F4F6)}" +
  ":where(#action-vision-overlay.is-visible){position:absolute;inset:0;z-index:26;display:flex;align-items:center;justify-content:flex-end;padding:clamp(5rem,8.5vh,6rem) var(--page-gutter,1.5rem) 24px;opacity:1;visibility:visible;pointer-events:none;contain:layout style}" +
  ":where(#action-vision-overlay .vision-card){display:flex;flex-direction:column;gap:16px;width:min(30rem,44vw);max-width:calc(100vw - 2rem);max-height:calc(100dvh - 7rem);padding:var(--panel-pad,32px);border:1px solid var(--line,rgba(255,255,255,.08));border-radius:var(--radius-panel,20px);background:var(--surface-glass,rgba(13,16,21,.8));-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:var(--ink,#F3F4F6);pointer-events:auto}" +
  ":where(#action-vision-overlay .vision-viewport){position:relative;width:100%;aspect-ratio:16/9;border-radius:var(--radius-card,12px);overflow:hidden;background:var(--bg,#000)}" +
  ":where(#ai-vision-canvas){display:block;width:100%;height:100%}" +
  ":where(#spec-drawer:not([hidden])){position:fixed;inset:0;z-index:80;display:flex;justify-content:flex-end;contain:layout style}" +
  ":where(.spec-drawer-backdrop){position:absolute;inset:0;background:rgba(0,0,0,.74);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}" +
  ":where(.spec-drawer-panel){position:relative;z-index:1;display:flex;flex-direction:column;width:min(44rem,96vw);height:100%;overflow:hidden;border-left:1px solid var(--line,rgba(255,255,255,.08));border-radius:var(--radius-panel,20px) 0 0 var(--radius-panel,20px);background:rgba(13,16,21,.92);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);color:var(--ink,#F3F4F6)}" +
  ":where(.spec-drawer-header){flex:0 0 auto;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:24px 32px 20px;border-bottom:1px solid var(--line,rgba(255,255,255,.08))}" +
  ":where(.spec-drawer-body){flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:24px;overflow-y:auto;padding:24px 32px 32px}" +
  ":where(.spec-hero-banner){margin:0;overflow:hidden;border-radius:var(--radius-card,12px);border:1px solid var(--line,rgba(255,255,255,.08))}" +
  ":where(.spec-hero-banner img){width:100%;aspect-ratio:16/9;object-fit:cover}" +
  ":where(.spec-overview-grid){display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:12px}" +
  ":where(.spec-table-wrap){width:100%;overflow-x:auto;border-radius:var(--radius-card,12px);border:1px solid var(--line,rgba(255,255,255,.08))}" +
  ":where(.spec-bom-table){width:100%;border-collapse:collapse;text-align:left}" +
  ":where(#media-modal:not([hidden]),#shortcuts-modal:not([hidden])){position:fixed;inset:0;z-index:85;display:flex;align-items:center;justify-content:center;padding:16px;contain:layout style}" +
  ":where(.media-modal-backdrop,.shortcuts-modal-backdrop){position:absolute;inset:0;background:rgba(0,0,0,.74);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}" +
  ":where(.media-modal-card,.shortcuts-modal-card){position:relative;z-index:1;display:flex;flex-direction:column;max-height:min(90dvh,54rem);overflow:hidden;border:1px solid var(--line,rgba(255,255,255,.08));border-radius:var(--radius-panel,20px);background:rgba(13,16,21,.92);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);color:var(--ink,#F3F4F6)}" +
  ":where(.media-modal-card){width:min(60rem,100%)}" +
  ":where(.shortcuts-modal-card){width:min(36rem,100%)}" +
  ":where(.media-modal-header,.shortcuts-modal-header){flex:0 0 auto;display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:24px 32px 20px;border-bottom:1px solid var(--line,rgba(255,255,255,.08))}" +
  ":where(.media-modal-body){flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:20px;overflow-y:auto;padding:24px 32px}" +
  ":where(.media-video-frame){position:relative;width:100%;aspect-ratio:16/9;overflow:hidden;border-radius:var(--radius-card,12px);border:1px solid var(--line,rgba(255,255,255,.08));background:var(--bg,#000)}" +
  ":where(.media-photo-placeholder){position:relative;aspect-ratio:16/10;overflow:hidden;background:var(--bg,#000)}" +
  ":where(.shortcuts-list){margin:0;padding:20px 32px 24px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 16px;overflow-y:auto}" +
  ":where(#action-film-overlay:not([hidden])){position:absolute;inset:0;z-index:28;display:grid;place-items:center;padding:clamp(9rem,36dvh - 7.2rem,13.5rem) var(--page-gutter,1.5rem) clamp(1rem,2.5dvh,2rem);background:rgba(0,0,0,.92);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);contain:layout style}" +
  ":where(#action-film-overlay .action-film-card){display:flex;flex-direction:column;gap:clamp(.5rem,2.5dvh - .625rem,.75rem);width:min(50rem,78vw,calc((100dvh - 16.5rem) * 16 / 9));max-width:calc(100vw - 2 * var(--page-gutter,1.5rem));padding:clamp(.75rem,2.5dvh - .375rem,1rem);border:1px solid var(--line,rgba(255,255,255,.08));border-radius:var(--radius-panel,20px);background:var(--surface-glass,rgba(13,16,21,.8))}" +
  ":where(#action-film-overlay .action-film-frame){position:relative;width:100%;aspect-ratio:16/9;overflow:hidden;background:var(--bg,#000)}" +
  "@media (max-width:960px){:where(.spec-drawer-panel){width:100vw;max-width:100vw;border-left:0;border-radius:0}:where(.spec-drawer-header,.media-modal-header,.shortcuts-modal-header){padding:20px}:where(.spec-drawer-body,.media-modal-body){padding:20px;gap:16px}:where(#command-panel:is(.is-open,.is-visible)){top:auto;bottom:0;left:0;right:0;width:100%;max-height:min(64dvh,28.5rem);transform:none}}" +
  "@media (max-width:960px),(pointer:coarse){.plz-retry{min-height:44px;min-width:44px;padding:10px 16px}.plz-sk-bd-bt{min-height:44px}}" +
  "@media (forced-colors:active){.plz-bar{background:Highlight;opacity:1}.plz-pill,.plz-err,.plz-retry{border-color:CanvasText}}" +
  "@media (prefers-reduced-motion:reduce){.plz-bar{animation:none;opacity:.35;transform:scaleX(1)}.plz-pill,.plz-dot{animation:none}.plz-dot{opacity:.6}.plz-sk,.plz-sk-chip,.plz-sk-pct,.plz-sk-t,.plz-vision-ph,.plz-film-ph,.plz-thumb-ph{transition:none}.is-module-loading .plz-thumb-ph,.is-module-loading .plz-msg-ph .plz-sk,#spec-drawer.is-module-loading :is(.plz-sk,.plz-sk-chip,.plz-sk-pct){animation:none;opacity:.6}}";

let lazyStyleRefCount = 0;

function acquireLazyStyles(): () => void {
  if (typeof document === "undefined" || !document.head) return () => {};
  lazyStyleRefCount += 1;
  if (!document.getElementById(LAZY_STYLE_ID)) {
    const style = document.createElement("style");
    style.id = LAZY_STYLE_ID;
    style.textContent = LAZY_STYLES;
    document.head.appendChild(style);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lazyStyleRefCount = Math.max(0, lazyStyleRefCount - 1);
    if (lazyStyleRefCount === 0) {
      document.getElementById(LAZY_STYLE_ID)?.remove();
    }
  };
}

function findMatchingLazyStylesheetLinks(
  hints: readonly string[],
): HTMLLinkElement[] {
  if (typeof document === "undefined" || !document.head || hints.length === 0) {
    return [];
  }
  const links = document.head.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"]',
  );
  const matched: HTMLLinkElement[] = [];
  for (let i = 0; i < links.length; i += 1) {
    const link = links[i];
    const href = (link.getAttribute("href") ?? link.href ?? "").toLowerCase();
    if (!href) continue;
    for (let j = 0; j < hints.length; j += 1) {
      if (href.includes(hints[j].toLowerCase())) {
        matched.push(link);
        break;
      }
    }
  }
  return matched;
}

function purgeErroredLazyStylesheets(hints?: readonly string[]): void {
  if (!hints || hints.length === 0) return;
  for (const link of findMatchingLazyStylesheetLinks(hints)) {
    if (link.sheet === null && link.dataset.lazyCssError === "true") {
      link.remove();
    }
  }
}

function waitForLazyStylesheets(
  hints: readonly string[] | undefined,
  isStale: () => boolean,
): Promise<void> {
  if (!hints || hints.length === 0 || isStale()) {
    return Promise.resolve();
  }
  const pending = findMatchingLazyStylesheetLinks(hints).filter(
    (link) => link.sheet === null && link.dataset.lazyCssError !== "true",
  );
  if (pending.length === 0) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    let remaining = pending.length;
    let settled = false;
    const cleanups: Array<() => void> = [];
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      for (const cleanup of cleanups) cleanup();
      resolve();
    };
    const timeoutId = setTimeout(finish, LAZY_CSS_WAIT_TIMEOUT_MS);
    const onOneDone = (link: HTMLLinkElement, failed: boolean) => {
      if (failed) {
        link.dataset.lazyCssError = "true";
      }
      remaining -= 1;
      if (remaining <= 0 || isStale()) {
        finish();
      }
    };
    for (const link of pending) {
      if (link.sheet !== null) {
        onOneDone(link, false);
        continue;
      }
      const onLoad = () => onOneDone(link, false);
      const onError = () => onOneDone(link, true);
      link.addEventListener("load", onLoad, { once: true });
      link.addEventListener("error", onError, { once: true });
      cleanups.push(() => {
        link.removeEventListener("load", onLoad);
        link.removeEventListener("error", onError);
      });
    }
  });
}

function mk<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  ...kids: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (kids.length) n.append(...kids);
  return n;
}

function getNowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" && document.visibilityState === "hidden"
  );
}

function shouldSkipBackgroundPrefetch(): boolean {
  if (isBrowserOffline()) return true;
  if (typeof navigator === "undefined") return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (conn?.saveData) return true;
  if (conn?.effectiveType === "slow-2g" || conn?.effectiveType === "2g") {
    return true;
  }
  return false;
}

function getCurrentScrollY(): number {
  if (typeof window === "undefined") return 0;
  const y = window.scrollY ?? window.pageYOffset ?? 0;
  return Number.isFinite(y) && y > 0 ? y : 0;
}

function isMobilePrefetchViewport(): boolean {
  if (typeof window === "undefined") return false;
  const innerWidth =
    typeof window.innerWidth === "number" && window.innerWidth > 0
      ? window.innerWidth
      : typeof document !== "undefined" && document.documentElement
        ? document.documentElement.clientWidth
        : 0;
  if (innerWidth > 0 && innerWidth <= MOBILE_PREFETCH_BREAKPOINT_PX) {
    return true;
  }
  if (typeof window.matchMedia === "function") {
    try {
      if (
        window.matchMedia(`(max-width: ${MOBILE_PREFETCH_BREAKPOINT_PX}px)`)
          .matches ||
        window.matchMedia("(pointer: coarse)").matches
      ) {
        return true;
      }
    } catch {
      // Ignore matchMedia errors in restricted environments
    }
  }
  return false;
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest(
      '[contenteditable="true"], [contenteditable=""], [role="textbox"], [role="searchbox"], [role="combobox"]',
    ),
  );
}

function isDeepLinkHash(rawHash?: string): boolean {
  const source =
    rawHash ??
    (typeof window !== "undefined" ? window.location?.hash ?? "" : "");
  const cleaned = source.replace(/^#/, "").trim().toLowerCase();
  if (!cleaned) return false;
  return (
    cleaned !== "meet-pyro" &&
    cleaned !== "top" &&
    cleaned !== "stage-sticky" &&
    cleaned !== "main-content"
  );
}

function resolveChapterFromHash(rawHash?: string): string {
  const source =
    rawHash ??
    (typeof window !== "undefined" ? window.location?.hash ?? "" : "");
  const cleaned = source.replace(/^#/, "").trim().toLowerCase();
  if (
    cleaned === "in-action" ||
    cleaned === "ai-vision" ||
    cleaned === "talk-to-pyro" ||
    cleaned === "action-film"
  ) {
    return "in-action";
  }
  if (
    cleaned === "how-built" ||
    cleaned === "hardware" ||
    cleaned === "data-flow"
  ) {
    return "how-built";
  }
  if (cleaned === "what-is-pyro") {
    return "what-is-pyro";
  }
  if (
    cleaned === "why-pyro" ||
    cleaned === "build-log" ||
    cleaned === "site-footer" ||
    cleaned === "spec-drawer" ||
    cleaned === "specs"
  ) {
    return "why-pyro";
  }
  return "meet-pyro";
}

function getDeepLinkPriorityChunks(
  rawHash?: string,
): readonly SpeculativeChunkId[] {
  const source =
    rawHash ??
    (typeof window !== "undefined" ? window.location?.hash ?? "" : "");
  const cleaned = source.replace(/^#/, "").trim().toLowerCase();
  switch (cleaned) {
    case "ai-vision":
      return ["ai-vision", "kitchen-ibl", "kitchen-rig", "fire-rig"];
    case "talk-to-pyro":
      return ["phone-console", "kitchen-ibl", "kitchen-rig", "fire-rig"];
    case "action-film":
      return ["action-film"];
    case "data-flow":
      return ["signal-telemetry", "wiring-harness"];
    case "spec-drawer":
    case "specs":
      return ["spec-drawer"];
    default:
      return [];
  }
}

function getChapterPrefetchPlan(
  chapter: string,
  userInteracted: boolean,
): readonly SpeculativeChunkId[] {
  switch (chapter) {
    case "what-is-pyro":
      return [
        "build-overlays",
        "wiring-harness",
        "signal-telemetry",
        "kitchen-rig",
        "fire-rig",
      ];
    case "how-built":
      return [
        "build-overlays",
        "wiring-harness",
        "signal-telemetry",
        "kitchen-ibl",
        "kitchen-rig",
        "fire-rig",
        "phone-console",
        "ai-vision",
        "spec-drawer",
      ];
    case "in-action":
      return [
        "kitchen-ibl",
        "kitchen-rig",
        "fire-rig",
        "phone-console",
        "ai-vision",
        "action-film",
      ];
    case "why-pyro":
      return ["spec-drawer", "site-modals"];
    default:
      // Calm post-hero idle warms ONLY the immediate next chapter's lightweight chunks
      // ("build-overlays", then "wiring-harness") one at a time; scrolling/interacting
      // expands progressively toward In Action so Lighthouse 0-3.5s TBT stays zero.
      return userInteracted
        ? [
            "build-overlays",
            "wiring-harness",
            "signal-telemetry",
            "kitchen-rig",
            "fire-rig",
            "phone-console",
            "ai-vision",
          ]
        : ["build-overlays", "wiring-harness"];
  }
}

type PrebakedIblModule = typeof import("../scene/prebakedIbl");

let prebakedIblModPromise: Promise<PrebakedIblModule> | null = null;
let prebakedIblModResolved: PrebakedIblModule | null = null;
let studioIblBootPromise: Promise<DataTexture | null> | null = null;
let kitchenIblPrefetchPromise: Promise<DataTexture | null> | null = null;

function loadPrebakedIblModule(): Promise<PrebakedIblModule> {
  if (!prebakedIblModPromise) {
    prebakedIblModPromise = import("../scene/prebakedIbl").then(
      (mod) => {
        prebakedIblModResolved = mod;
        return mod;
      },
      (err) => {
        prebakedIblModPromise = null;
        throw err;
      },
    );
  }
  return prebakedIblModPromise;
}

function resolveEarlyStudioIblUrl(isMobile: boolean): string {
  const saveData =
    typeof navigator !== "undefined" &&
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
      ?.saveData === true;
  const fileName =
    isMobile || saveData
      ? "studio-ibl-mobile-pmrem.rgbe"
      : "studio-ibl-pmrem.rgbe";
  const envBase =
    typeof import.meta !== "undefined"
      ? (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env
          ?.BASE_URL
      : undefined;
  const rawBase = envBase && envBase.length > 0 ? envBase : "./";
  const normalizedBase = rawBase.endsWith("/") ? rawBase : `${rawBase}/`;
  return `${normalizedBase}env/${fileName}`;
}

/**
 * Starts parallel HTTP fetch of the static pre-baked Studio CubeUV PMREM atlas at bootstrap
 * BEFORE `three-core` finishes downloading, while keeping `prebakedIbl` dynamically imported
 * so `three-core` stays out of the synchronous Hero entry bundle.
 */
export function prefetchStudioIblEarly(
  isMobile = typeof window !== "undefined" &&
    window.innerWidth <= MOBILE_PREFETCH_BREAKPOINT_PX,
): Promise<DataTexture | null> {
  if (!studioIblBootPromise) {
    const rawBufferPromise: Promise<ArrayBuffer | null> =
      typeof fetch === "function"
        ? fetch(resolveEarlyStudioIblUrl(isMobile), {
            credentials: "same-origin",
          })
            .then((res) => (res && res.ok ? res.arrayBuffer() : null))
            .catch(() => null)
        : Promise.resolve(null);

    studioIblBootPromise = loadPrebakedIblModule()
      .then((mod) =>
        mod.prefetchPrebakedIbl("studio", isMobile, rawBufferPromise),
      )
      .catch(() => null);
  }
  return studioIblBootPromise;
}

/**
 * Awaits the in-flight Studio IBL prefetch up to `timeoutMs` without cancelling the
 * underlying fetch so Frame 1 never stalls if the network is slow or offline.
 */
export function awaitStudioIblWithTimeout(
  promise: Promise<DataTexture | null>,
  timeoutMs = STUDIO_IBL_BOOT_TIMEOUT_MS,
): Promise<DataTexture | null> {
  if (timeoutMs <= 0) {
    return Promise.resolve(null);
  }
  return new Promise<DataTexture | null>((resolve) => {
    let settled = false;
    const timerId = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(null);
    }, timeoutMs);
    promise.then(
      (tex) => {
        if (settled) return;
        settled = true;
        clearTimeout(timerId);
        resolve(tex);
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timerId);
        resolve(null);
      },
    );
  });
}

/**
 * Lazily prefetches the Chapter 4 Kitchen pre-baked CubeUV PMREM atlas when approaching
 * Chapter 3/4 or clicking "Try the kitchen demo". Never runs on unscrolled Hero boot.
 */
export function prefetchKitchenIblLazy(): Promise<DataTexture | null> {
  if (!kitchenIblPrefetchPromise) {
    kitchenIblPrefetchPromise = loadPrebakedIblModule()
      .then((mod) => mod.prefetchPrebakedIbl("kitchen"))
      .then((tex) => {
        if (tex) {
          sharedPrefetchOrchestrator?.markWarmed("kitchen-ibl");
        } else {
          kitchenIblPrefetchPromise = null;
        }
        return tex;
      })
      .catch(() => {
        kitchenIblPrefetchPromise = null;
        return null;
      });
  }
  return kitchenIblPrefetchPromise;
}

export function disposePrebakedIblPrefetchCache(): void {
  studioIblBootPromise = null;
  kitchenIblPrefetchPromise = null;
  prebakedIblModResolved?.disposePrebakedIblCache();
}

const DEFAULT_CHUNK_WARMERS: Record<
  SpeculativeChunkId,
  () => Promise<unknown>
> = {
  "build-overlays": () =>
    import("../scene/explodedGuides").then(() =>
      import("../scene/sensorOverlay"),
    ),
  "wiring-harness": () => import("../scene/wiringHarness"),
  "kitchen-ibl": () => prefetchKitchenIblLazy(),
  "kitchen-rig": () => import("../scene/kitchenCounter"),
  "fire-rig": () => import("../scene/fireEffect"),
  "phone-console": () => import("../ui/phoneConsole"),
  "ai-vision": () => import("../ui/aiVisionPreview"),
  "spec-drawer": () => import("../ui/specDrawer"),
  "action-film": () => import("./actionFilmPlayer"),
  "signal-telemetry": () => import("./signalFlowTelemetry"),
  "site-modals": () => import("./siteModals"),
  "luxury-cursor": () => import("../ui/luxuryCursor"),
};

interface IdleHandle {
  cancel: () => void;
}

function scheduleIdleTask(
  task: (deadline?: IdleDeadline) => void,
  timeoutMs: number,
  fallbackDelayMs = 120,
): IdleHandle {
  if (typeof window === "undefined") {
    const timerId = setTimeout(() => task(undefined), fallbackDelayMs);
    return {
      cancel: () => clearTimeout(timerId),
    };
  }
  let done = false;
  const run = (deadline?: IdleDeadline) => {
    if (done) return;
    done = true;
    task(deadline);
  };
  const win = window as Window & {
    requestIdleCallback?: (
      cb: IdleRequestCallback,
      opts?: IdleRequestOptions,
    ) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === "function") {
    const id = win.requestIdleCallback((deadline) => run(deadline), {
      timeout: timeoutMs,
    });
    return {
      cancel: () => {
        if (done) return;
        done = true;
        win.cancelIdleCallback?.(id);
      },
    };
  }
  const timerId = window.setTimeout(() => run(undefined), fallbackDelayMs);
  return {
    cancel: () => {
      if (done) return;
      done = true;
      window.clearTimeout(timerId);
    },
  };
}

export function createPostSettlePrefetchOrchestrator(
  options: PostSettlePrefetchOptions = {},
): PostSettlePrefetchOrchestrator {
  const settleDelayMs = Math.max(
    0,
    options.settleDelayMs ?? POST_SETTLE_IDLE_MS,
  );
  const mobileSettleDelayMs =
    options.mobileSettleDelayMs !== undefined
      ? Math.max(0, options.mobileSettleDelayMs)
      : Math.max(MOBILE_POST_SETTLE_IDLE_MS, settleDelayMs);
  const heroBootGuardMs = Math.max(
    0,
    options.heroBootGuardMs ?? HERO_BOOT_GUARD_MS,
  );
  const requireUserIntent = options.requireUserIntent ?? true;
  const interChunkBreatherMs = Math.max(
    0,
    options.interChunkBreatherMs ?? INTER_CHUNK_BREATHER_MS,
  );
  const now = options.now ?? getNowMs;
  const checkMobileViewport =
    options.isMobileViewport ?? isMobilePrefetchViewport;
  const warmers: Record<SpeculativeChunkId, () => Promise<unknown>> = {
    ...DEFAULT_CHUNK_WARMERS,
    ...options.chunkWarmers,
  };

  const bootMs = now();
  const initialScrollY = getCurrentScrollY();

  let disposed = false;
  let unlocked = false;
  let unlockReason: PrefetchUnlockReason | null = null;
  let userInteracted = false;
  let settleTimerElapsed = false;
  let currentChapter = resolveChapterFromHash(options.initialHash);
  let lastScrollActivityMs = -Infinity;
  let idleDeferrals = 0;

  let settleTimerId: ReturnType<typeof setTimeout> | null = null;
  let breatherTimerId: ReturnType<typeof setTimeout> | null = null;
  let idleHandle: IdleHandle | null = null;
  let listenerAbort: AbortController | null = null;
  let stageObserver: MutationObserver | null = null;

  const queue: SpeculativeChunkId[] = [];
  const customTasks = new Map<SpeculativeChunkId, () => Promise<unknown>>();
  const warmedChunks = new Set<SpeculativeChunkId>();
  const failedChunks = new Set<SpeculativeChunkId>();
  let inFlightChunk: SpeculativeChunkId | null = null;

  const isUnscrolledMobile = (): boolean =>
    !userInteracted &&
    checkMobileViewport() &&
    getCurrentScrollY() < MOBILE_UNSCROLLED_MAX_Y &&
    !isDeepLinkHash(options.initialHash) &&
    !isDeepLinkHash();

  const getActiveSettleDelayMs = (): number =>
    isUnscrolledMobile() ? mobileSettleDelayMs : settleDelayMs;

  const getScrollUnlockMinY = (): number =>
    checkMobileViewport() ? MOBILE_UNSCROLLED_MAX_Y : SCROLL_UNLOCK_MIN_Y;

  const clearTimers = () => {
    if (settleTimerId !== null) {
      clearTimeout(settleTimerId);
      settleTimerId = null;
    }
    if (breatherTimerId !== null) {
      clearTimeout(breatherTimerId);
      breatherTimerId = null;
    }
    idleHandle?.cancel();
    idleHandle = null;
  };

  const enqueueInternal = (
    id: SpeculativeChunkId,
    priority: "high" | "normal",
    customTask?: () => Promise<unknown>,
  ) => {
    if (disposed || warmedChunks.has(id) || inFlightChunk === id) return;
    if (customTask) {
      customTasks.set(id, customTask);
    }
    // Explicit high-priority re-enqueue can recover a previously failed speculative warm-up
    if (priority === "high") {
      failedChunks.delete(id);
    } else if (failedChunks.has(id)) {
      return;
    }
    const existingIdx = queue.indexOf(id);
    if (existingIdx !== -1) {
      if (priority === "high" && existingIdx > 0) {
        queue.splice(existingIdx, 1);
        queue.unshift(id);
      }
      return;
    }
    if (priority === "high") {
      queue.unshift(id);
    } else {
      queue.push(id);
    }
  };

  const enqueueChapterPlan = (
    chapter: string,
    priority: "high" | "normal" = "normal",
  ) => {
    const plan = getChapterPrefetchPlan(chapter, userInteracted);
    if (priority === "high") {
      for (let i = plan.length - 1; i >= 0; i -= 1) {
        enqueueInternal(plan[i], "high");
      }
    } else {
      for (const id of plan) {
        enqueueInternal(id, "normal");
      }
    }
  };

  const promoteChunksHigh = (chunks: readonly SpeculativeChunkId[]) => {
    for (let i = chunks.length - 1; i >= 0; i -= 1) {
      enqueueInternal(chunks[i], "high");
    }
  };

  const getHeroBootRemainingMs = (): number => {
    if (unlockReason === "deep-link" || unlockReason === "interaction") {
      return 0;
    }
    if (currentChapter !== "meet-pyro") {
      return 0;
    }
    const viewportH =
      typeof window !== "undefined" &&
      typeof window.innerHeight === "number" &&
      window.innerHeight > 0
        ? window.innerHeight
        : 0;
    const bypassThreshold = Math.max(
      HERO_SCROLL_BYPASS_MIN_PX,
      Math.round(viewportH * 0.35),
    );
    if (getCurrentScrollY() >= bypassThreshold) {
      return 0;
    }
    return Math.max(0, heroBootGuardMs - (now() - bootMs));
  };

  const scheduleNextDrain = (delayMs = 0) => {
    if (
      disposed ||
      !unlocked ||
      inFlightChunk !== null ||
      queue.length === 0 ||
      idleHandle !== null ||
      breatherTimerId !== null
    ) {
      return;
    }
    if (isDocumentHidden() || shouldSkipBackgroundPrefetch()) {
      return;
    }

    const sinceScroll = now() - lastScrollActivityMs;
    const scrollWait =
      sinceScroll >= 0 && sinceScroll < SCROLL_QUIET_MS
        ? SCROLL_QUIET_MS - sinceScroll
        : 0;
    const heroBootWait = getHeroBootRemainingMs();
    const docLoadingWait =
      unlockReason !== "deep-link" &&
      unlockReason !== "interaction" &&
      typeof document !== "undefined" &&
      document.readyState === "loading"
        ? Math.max(250, heroBootWait)
        : 0;
    const totalWait = Math.max(delayMs, scrollWait, heroBootWait, docLoadingWait);

    if (totalWait > 0) {
      breatherTimerId = setTimeout(() => {
        breatherTimerId = null;
        scheduleNextDrain(0);
      }, totalWait);
      return;
    }

    const timeoutMs =
      unlockReason === "post-settle-idle"
        ? IDLE_POST_SETTLE_TIMEOUT_MS
        : IDLE_INTERACTIVE_TIMEOUT_MS;

    idleHandle = scheduleIdleTask(
      (deadline) => {
        idleHandle = null;
        if (disposed || !unlocked || inFlightChunk !== null) return;
        if (isDocumentHidden() || shouldSkipBackgroundPrefetch()) return;

        // Re-check scroll quietness before parsing a chunk so scroll stays locked at 60 fps
        const quietGap = now() - lastScrollActivityMs;
        if (quietGap >= 0 && quietGap < SCROLL_QUIET_MS) {
          scheduleNextDrain(SCROLL_QUIET_MS - quietGap);
          return;
        }

        // Respect idle frame budget to prevent main-thread long tasks (TBT)
        if (
          deadline &&
          !deadline.didTimeout &&
          typeof deadline.timeRemaining === "function" &&
          deadline.timeRemaining() < IDLE_MIN_BUDGET_MS &&
          idleDeferrals < IDLE_MAX_DEFERRALS
        ) {
          idleDeferrals += 1;
          scheduleNextDrain(80);
          return;
        }
        idleDeferrals = 0;

        let nextId: SpeculativeChunkId | undefined;
        while (queue.length > 0) {
          const candidate = queue.shift();
          if (
            candidate &&
            !warmedChunks.has(candidate) &&
            !failedChunks.has(candidate)
          ) {
            nextId = candidate;
            break;
          }
        }
        if (!nextId) return;

        const id = nextId;
        inFlightChunk = id;
        const task = customTasks.get(id) ?? warmers[id];
        Promise.resolve()
          .then(() => task())
          .then(
            () => {
              warmedChunks.add(id);
              customTasks.delete(id);
            },
            () => {
              failedChunks.add(id);
            },
          )
          .finally(() => {
            if (inFlightChunk === id) {
              inFlightChunk = null;
            }
            if (!disposed && queue.length > 0) {
              scheduleNextDrain(interChunkBreatherMs);
            }
          });
      },
      timeoutMs,
      Math.max(40, Math.min(180, interChunkBreatherMs)),
    );
  };

  const unlock = (reason: PrefetchUnlockReason) => {
    if (disposed) return;
    if (reason !== "post-settle-idle") {
      userInteracted = true;
    }
    if (!unlocked) {
      unlocked = true;
      unlockReason = reason;
      // Clear any pending calm-settle timer, breather, or idle callback so
      // immediate interactive/scroll/deep-link unlocks drain without stalling.
      clearTimers();
      enqueueChapterPlan(
        currentChapter,
        reason === "deep-link" ? "high" : "normal",
      );
      if (reason === "deep-link") {
        promoteChunksHigh(getDeepLinkPriorityChunks(options.initialHash));
      }
    } else if (reason !== "post-settle-idle") {
      // User just interacted after calm post-settle idle: expand plan toward In Action
      enqueueChapterPlan(currentChapter, "normal");
    }
    scheduleNextDrain(0);
  };

  const armSettleTimer = () => {
    if (disposed || unlocked) return;
    if (settleTimerId !== null) {
      clearTimeout(settleTimerId);
      settleTimerId = null;
    }
    const remainingMs = Math.max(0, getActiveSettleDelayMs() - (now() - bootMs));
    settleTimerElapsed = remainingMs === 0;
    settleTimerId = setTimeout(() => {
      settleTimerId = null;
      settleTimerElapsed = true;
      tryCalmPostSettleUnlock();
    }, remainingMs);
  };

  const tryCalmPostSettleUnlock = () => {
    if (disposed || unlocked) return;
    if (isDocumentHidden() || shouldSkipBackgroundPrefetch()) return;
    const requiredDelayMs = getActiveSettleDelayMs();
    const elapsed = now() - bootMs;
    if (elapsed < requiredDelayMs) {
      settleTimerElapsed = false;
      if (settleTimerId === null) {
        settleTimerId = setTimeout(() => {
          settleTimerId = null;
          settleTimerElapsed = true;
          tryCalmPostSettleUnlock();
        }, Math.max(0, requiredDelayMs - elapsed));
      }
      return;
    }
    if (idleHandle !== null) return;
    idleHandle = scheduleIdleTask(
      (deadline) => {
        idleHandle = null;
        if (disposed || unlocked) return;
        if (isDocumentHidden() || shouldSkipBackgroundPrefetch()) return;
        const latestRequiredMs = getActiveSettleDelayMs();
        if (now() - bootMs < latestRequiredMs) {
          tryCalmPostSettleUnlock();
          return;
        }
        if (
          deadline &&
          !deadline.didTimeout &&
          typeof deadline.timeRemaining === "function" &&
          deadline.timeRemaining() < IDLE_MIN_BUDGET_MS &&
          idleDeferrals < IDLE_MAX_DEFERRALS
        ) {
          idleDeferrals += 1;
          breatherTimerId = setTimeout(() => {
            breatherTimerId = null;
            tryCalmPostSettleUnlock();
          }, 120);
          return;
        }
        idleDeferrals = 0;
        unlock("post-settle-idle");
      },
      IDLE_POST_SETTLE_TIMEOUT_MS,
      120,
    );
  };

  // Immediate unlock ONLY on deep-link URL hash or already-scrolled viewport.
  // By default (requireUserIntent = true), speculative idle prefetch stays strictly
  // deferred until user scroll intent or control interaction so initial Hero transfer
  // stays <=550 KB with 0 speculative network or parse work during Lighthouse Hero boot.
  // Callers that explicitly pass requireUserIntent: false retain the timed calm settle fallback.
  if (isDeepLinkHash(options.initialHash)) {
    unlock("deep-link");
  } else if (initialScrollY >= getScrollUnlockMinY()) {
    unlock("scroll");
  } else if (!requireUserIntent) {
    armSettleTimer();
  }

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const stageSticky = document.getElementById("stage-sticky");
    if (stageSticky?.dataset.chapter) {
      currentChapter = stageSticky.dataset.chapter;
    }

    if (stageSticky && typeof MutationObserver !== "undefined") {
      stageObserver = new MutationObserver(() => {
        if (disposed) return;
        const nextChapter = stageSticky.dataset.chapter;
        if (!nextChapter || nextChapter === currentChapter) return;
        currentChapter = nextChapter;
        if (
          !unlocked &&
          nextChapter !== "meet-pyro" &&
          (getCurrentScrollY() >= getScrollUnlockMinY() || isDeepLinkHash())
        ) {
          unlock(isDeepLinkHash() ? "deep-link" : "scroll");
          return;
        }
        if (unlocked) {
          enqueueChapterPlan(nextChapter, "normal");
          scheduleNextDrain(0);
        }
      });
      stageObserver.observe(stageSticky, {
        attributes: true,
        attributeFilter: ["data-chapter"],
      });
    }

    if (typeof AbortController !== "undefined") {
      listenerAbort = new AbortController();
      const { signal } = listenerAbort;

      const onScrollLike = () => {
        if (disposed) return;
        lastScrollActivityMs = now();
        if (!unlocked || !userInteracted) {
          unlock("scroll");
        }
      };

      window.addEventListener("wheel", onScrollLike, {
        passive: true,
        signal,
      });
      window.addEventListener("touchmove", onScrollLike, {
        passive: true,
        signal,
      });
      window.addEventListener(
        "scroll",
        () => {
          if (disposed) return;
          const y = getCurrentScrollY();
          if (
            y >= getScrollUnlockMinY() ||
            Math.abs(y - initialScrollY) >= SCROLL_UNLOCK_DELTA_PX
          ) {
            lastScrollActivityMs = now();
            if (!unlocked || !userInteracted) {
              unlock("scroll");
            }
          }
        },
        { passive: true, signal },
      );

      window.addEventListener(
        "resize",
        () => {
          if (disposed || unlocked || requireUserIntent) return;
          if (settleTimerId !== null || settleTimerElapsed) {
            armSettleTimer();
          }
        },
        { passive: true, signal },
      );

      if (document.readyState !== "complete") {
        window.addEventListener(
          "load",
          () => {
            if (disposed) return;
            if (unlocked && queue.length > 0) {
              scheduleNextDrain(0);
            }
          },
          { once: true, passive: true, signal },
        );
      }

      const handleControlInteraction = (target: EventTarget | null) => {
        if (disposed || !(target instanceof HTMLElement)) return;
        const control = target.closest<HTMLElement>(INTERACTION_UNLOCK_SELECTOR);
        if (!control) return;
        if (
          control.matches(
            '[data-chapter="in-action"], [data-action-mode], [data-open-kitchen-demo], #btn-toggle-command, [aria-controls="command-panel"]',
          )
        ) {
          enqueueChapterPlan("in-action", "high");
          const actionMode = control.getAttribute("data-action-mode");
          if (actionMode === "film") {
            enqueueInternal("action-film", "high");
          } else if (actionMode === "vision") {
            enqueueInternal("ai-vision", "high");
          } else if (
            actionMode === "3d" ||
            control.matches(
              '#btn-toggle-command, [aria-controls="command-panel"], [data-open-kitchen-demo]',
            )
          ) {
            enqueueInternal("kitchen-ibl", "high");
            enqueueInternal("phone-console", "high");
          }
        } else if (
          control.matches(
            '[data-chapter="how-built"], [data-build-stage], #build-stepper, #signal-legend, #btn-toggle-signals, .data-flow-step, [data-signal-bus]',
          )
        ) {
          enqueueChapterPlan("how-built", "high");
          if (
            control.matches(
              '[data-build-stage="data-flow"], #signal-legend, #btn-toggle-signals, .data-flow-step, [data-signal-bus]',
            )
          ) {
            promoteChunksHigh(["signal-telemetry", "wiring-harness"]);
          }
        } else if (control.matches('[data-chapter="what-is-pyro"]')) {
          enqueueChapterPlan("what-is-pyro", "high");
        } else if (control.matches('[data-chapter="why-pyro"]')) {
          enqueueChapterPlan("why-pyro", "high");
        } else if (control.matches(SPEC_PREFETCH_TRIGGER_SELECTOR)) {
          enqueueInternal("spec-drawer", "high");
        } else if (
          control.matches(MODALS_PREFETCH_TRIGGER_SELECTOR) ||
          control.matches("#btn-nav-more, [data-nav-more-toggle]")
        ) {
          enqueueInternal("site-modals", "high");
        }
        unlock("interaction");
      };

      document.addEventListener(
        "pointerdown",
        (e) => handleControlInteraction(e.target),
        { passive: true, capture: true, signal },
      );
      document.addEventListener(
        "click",
        (e) => handleControlInteraction(e.target),
        { passive: true, capture: true, signal },
      );
      document.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Enter" || e.key === " ") {
            handleControlInteraction(e.target);
          } else if (
            (e.key === "PageDown" || e.key === "ArrowDown" || e.key === "End") &&
            !isEditableKeyboardTarget(e.target)
          ) {
            lastScrollActivityMs = now();
            if (!unlocked || !userInteracted) {
              unlock("scroll");
            }
          }
        },
        { passive: true, capture: true, signal },
      );

      window.addEventListener(
        "hashchange",
        () => {
          if (disposed || !isDeepLinkHash()) return;
          currentChapter = resolveChapterFromHash();
          enqueueChapterPlan(currentChapter, "high");
          promoteChunksHigh(getDeepLinkPriorityChunks());
          unlock("deep-link");
        },
        { passive: true, signal },
      );

      document.addEventListener(
        "visibilitychange",
        () => {
          if (disposed) return;
          if (isDocumentHidden()) {
            idleHandle?.cancel();
            idleHandle = null;
            if (breatherTimerId !== null) {
              clearTimeout(breatherTimerId);
              breatherTimerId = null;
            }
            return;
          }
          if (!unlocked && !requireUserIntent && settleTimerElapsed) {
            tryCalmPostSettleUnlock();
          } else if (unlocked) {
            scheduleNextDrain(interChunkBreatherMs);
          }
        },
        { passive: true, signal },
      );

      window.addEventListener(
        "online",
        () => {
          if (disposed) return;
          failedChunks.clear();
          if (!unlocked && !requireUserIntent && settleTimerElapsed) {
            tryCalmPostSettleUnlock();
          } else if (unlocked) {
            scheduleNextDrain(interChunkBreatherMs);
          }
        },
        { passive: true, signal },
      );
    }
  }

  return {
    isUnlocked: () => unlocked,
    getUnlockReason: () => unlockReason,
    notifyUserInteraction: (reason = "interaction") => {
      if (reason === "scroll") {
        lastScrollActivityMs = now();
      }
      unlock(reason);
    },
    notifyChapter: (chapter: string) => {
      if (disposed || !chapter) return;
      currentChapter = chapter;
      if (unlocked) {
        enqueueChapterPlan(chapter, "normal");
        scheduleNextDrain(0);
      }
    },
    enqueue: (id, opts) => {
      if (disposed) return;
      enqueueInternal(id, opts?.priority ?? "normal", opts?.customTask);
      if (unlocked) {
        scheduleNextDrain(0);
      }
    },
    markWarmed: (id) => {
      warmedChunks.add(id);
      failedChunks.delete(id);
      customTasks.delete(id);
      const idx = queue.indexOf(id);
      if (idx !== -1) queue.splice(idx, 1);
    },
    isWarmed: (id) => warmedChunks.has(id),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      clearTimers();
      stageObserver?.disconnect();
      stageObserver = null;
      listenerAbort?.abort();
      listenerAbort = null;
      queue.length = 0;
      customTasks.clear();
      inFlightChunk = null;
    },
  };
}

let sharedPrefetchOrchestrator: PostSettlePrefetchOrchestrator | null = null;
let sharedPrefetchRefCount = 0;

export function getSharedPostSettlePrefetchOrchestrator(): PostSettlePrefetchOrchestrator {
  if (!sharedPrefetchOrchestrator) {
    sharedPrefetchOrchestrator = createPostSettlePrefetchOrchestrator();
  }
  return sharedPrefetchOrchestrator;
}

function acquireSharedPrefetchOrchestrator(): {
  orchestrator: PostSettlePrefetchOrchestrator;
  release: () => void;
} {
  const orchestrator = getSharedPostSettlePrefetchOrchestrator();
  sharedPrefetchRefCount += 1;
  let released = false;
  return {
    orchestrator,
    release: () => {
      if (released) return;
      released = true;
      sharedPrefetchRefCount = Math.max(0, sharedPrefetchRefCount - 1);
      if (sharedPrefetchRefCount === 0 && sharedPrefetchOrchestrator) {
        const current = sharedPrefetchOrchestrator;
        sharedPrefetchOrchestrator = null;
        current.dispose();
      }
    },
  };
}

interface AnticipatoryPrefetchHandle {
  warmNow: () => void;
  markLoaded: () => void;
  dispose: () => void;
}

function attachAnticipatoryPrefetch(cfg: {
  chunkId: SpeculativeChunkId;
  chapters: readonly string[];
  triggerSelector: string;
  isSettled: () => boolean;
  onWarm: () => Promise<unknown> | void;
}): AnticipatoryPrefetchHandle {
  const shared = acquireSharedPrefetchOrchestrator();
  let disposed = false;
  let queued = false;
  let dwellTimerId: ReturnType<typeof setTimeout> | null = null;
  let activeTrigger: HTMLElement | null = null;
  let stageObserver: MutationObserver | null = null;
  let listenerAbort: AbortController | null = null;

  const clearDwell = () => {
    if (dwellTimerId !== null) {
      clearTimeout(dwellTimerId);
      dwellTimerId = null;
    }
    activeTrigger = null;
  };

  const detachObservers = () => {
    clearDwell();
    stageObserver?.disconnect();
    stageObserver = null;
    listenerAbort?.abort();
    listenerAbort = null;
  };

  const enqueueOnOrchestrator = (priority: "high" | "normal") => {
    if (
      disposed ||
      queued ||
      cfg.isSettled() ||
      shouldSkipBackgroundPrefetch()
    ) {
      if (cfg.isSettled()) detachObservers();
      return;
    }
    queued = true;
    detachObservers();
    shared.orchestrator.enqueue(cfg.chunkId, {
      priority,
      customTask: () => {
        if (disposed || cfg.isSettled() || shouldSkipBackgroundPrefetch()) {
          return Promise.resolve();
        }
        return Promise.resolve(cfg.onWarm());
      },
    });
  };

  const warmNow = () => {
    enqueueOnOrchestrator("high");
  };

  const markLoaded = () => {
    queued = true;
    detachObservers();
    shared.orchestrator.markWarmed(cfg.chunkId);
  };

  if (typeof document !== "undefined" && typeof window !== "undefined") {
    // 1. Chapter-entry warm-up: strictly respects the post-settle gate and serializes through
    //    the shared orchestrator so chunks warm gently one at a time without spiking TBT.
    const stageSticky = document.getElementById("stage-sticky");
    if (stageSticky && typeof MutationObserver !== "undefined") {
      stageObserver = new MutationObserver(() => {
        if (disposed || queued || cfg.isSettled()) {
          detachObservers();
          return;
        }
        const chapter = stageSticky.dataset.chapter;
        if (chapter && cfg.chapters.includes(chapter)) {
          shared.orchestrator.notifyChapter(chapter);
          enqueueOnOrchestrator("normal");
        }
      });
      stageObserver.observe(stageSticky, {
        attributes: true,
        attributeFilter: ["data-chapter"],
      });
    }

    // 2. Desktop hover & keyboard-focus intent warm-up on explicit triggers.
    //    Passive hover/focus NEVER bypasses the 0–3.8 s initial Lighthouse settle gate:
    //    it parks high-priority intent in the orchestrator and runs once unlocked.
    if (typeof AbortController !== "undefined") {
      listenerAbort = new AbortController();
      const { signal } = listenerAbort;

      const isCoarseOnlyDevice = () =>
        typeof window.matchMedia === "function" &&
        window.matchMedia("(hover: none) and (pointer: coarse)").matches;

      const armTriggerDwell = (trigger: HTMLElement) => {
        if (
          disposed ||
          queued ||
          cfg.isSettled() ||
          shouldSkipBackgroundPrefetch()
        ) {
          if (cfg.isSettled()) detachObservers();
          return;
        }
        if (activeTrigger === trigger && dwellTimerId !== null) return;
        clearDwell();
        activeTrigger = trigger;
        dwellTimerId = setTimeout(() => {
          dwellTimerId = null;
          activeTrigger = null;
          enqueueOnOrchestrator("high");
        }, PREFETCH_HOVER_DWELL_MS);
      };

      document.addEventListener(
        "pointerover",
        (e) => {
          if (disposed || queued || cfg.isSettled()) {
            if (cfg.isSettled()) detachObservers();
            return;
          }
          if (e.pointerType === "touch" || isCoarseOnlyDevice()) return;
          const target = e.target as HTMLElement | null;
          const trigger = target?.closest<HTMLElement>(cfg.triggerSelector) ?? null;
          if (trigger) {
            armTriggerDwell(trigger);
          }
        },
        { passive: true, signal },
      );

      document.addEventListener(
        "pointerout",
        (e) => {
          if (!activeTrigger) return;
          const related = e.relatedTarget as Node | null;
          if (!related || !activeTrigger.contains(related)) {
            clearDwell();
          }
        },
        { passive: true, signal },
      );

      document.addEventListener(
        "focusin",
        (e) => {
          if (disposed || queued || cfg.isSettled()) {
            if (cfg.isSettled()) detachObservers();
            return;
          }
          const target = e.target as HTMLElement | null;
          const trigger = target?.closest<HTMLElement>(cfg.triggerSelector) ?? null;
          if (trigger) {
            armTriggerDwell(trigger);
          }
        },
        { passive: true, signal },
      );

      document.addEventListener(
        "focusout",
        (e) => {
          if (!activeTrigger) return;
          const related = e.relatedTarget as Node | null;
          if (!related || !activeTrigger.contains(related)) {
            clearDwell();
          }
        },
        { passive: true, signal },
      );
    }
  }

  return {
    warmNow,
    markLoaded,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      detachObservers();
      shared.release();
    },
  };
}

function isTransientImportError(err: unknown): boolean {
  if (isBrowserOffline()) return false;
  if (err instanceof SyntaxError || err instanceof ReferenceError) return false;
  return true;
}

interface LazyOverlayUi {
  ensureStyles: () => void;
  isLoading: () => boolean;
  setLoading: (loading: boolean, status?: string, pill?: string) => void;
  updateLoadingMessage: (status?: string, pill?: string) => void;
  setError: (msg: string, onRetry: () => void, focusRetry?: boolean) => void;
  clearError: () => void;
  dispose: () => void;
}

function createLazyOverlayUi(
  containerEl: HTMLElement | null,
  innerSurfaceSelector: string,
): LazyOverlayUi {
  let disposed = false;
  let releaseStyles: (() => void) | null = null;
  let revealTimerId: ReturnType<typeof setTimeout> | null = null;
  let trackEl: HTMLDivElement | null = null;
  let pillEl: HTMLDivElement | null = null;
  let pillLabelEl: HTMLSpanElement | null = null;
  let errorEl: HTMLDivElement | null = null;
  let srEl: HTMLSpanElement | null = null;
  let relHost: HTMLElement | null = null;
  let loadingActive = false;
  let pendingStatus: string | undefined;
  let pendingPill: string | undefined;

  const ensureStyles = () => {
    if (disposed) return;
    releaseStyles ??= acquireLazyStyles();
  };

  const getSurface = () =>
    containerEl?.querySelector<HTMLElement>(innerSurfaceSelector) ?? containerEl;

  const ensureRel = (surface: HTMLElement) => {
    const pos =
      typeof window !== "undefined" && typeof window.getComputedStyle === "function"
        ? window.getComputedStyle(surface).position
        : surface === containerEl
          ? ""
          : "static";
    if (pos === "static") {
      surface.classList.add("plz-rel");
      relHost = surface;
    }
  };

  const releaseRelIfIdle = () => {
    if (relHost && !trackEl && !pillEl && !errorEl) {
      relHost.classList.remove("plz-rel");
      relHost = null;
    }
  };

  const clearTimer = () => {
    if (revealTimerId !== null) {
      clearTimeout(revealTimerId);
      revealTimerId = null;
    }
  };

  const announce = (text: string) => {
    if (!containerEl || typeof document === "undefined") return;
    if (!srEl?.isConnected) {
      srEl = mk("span", "plz-sr");
      srEl.setAttribute("role", "status");
      srEl.setAttribute("aria-live", "polite");
      srEl.setAttribute("aria-atomic", "true");
      containerEl.appendChild(srEl);
    }
    srEl.textContent = text;
  };

  const removeChrome = () => {
    clearTimer();
    trackEl?.remove();
    pillEl?.remove();
    trackEl = null;
    pillEl = null;
    pillLabelEl = null;
    releaseRelIfIdle();
  };

  const clearError = () => {
    errorEl?.remove();
    errorEl = null;
    if (containerEl) delete containerEl.dataset.moduleError;
    releaseRelIfIdle();
  };

  const revealChrome = (status?: string, pill?: string) => {
    if (
      disposed ||
      !containerEl ||
      !loadingActive ||
      containerEl.dataset.moduleLoading !== "true"
    ) {
      return;
    }
    ensureStyles();
    containerEl.classList.add("is-module-loading");
    if (status) announce(status);
    const surface = getSurface();
    if (!surface || typeof document === "undefined") return;
    ensureRel(surface);

    if (!trackEl?.isConnected) {
      trackEl = mk("div", "plz-track", mk("span", "plz-bar"));
      trackEl.setAttribute("aria-hidden", "true");
      surface.appendChild(trackEl);
    }
    const label = pill ?? status;
    if (label) {
      if (!pillEl?.isConnected) {
        pillLabelEl = mk("span", "", label);
        pillEl = mk("div", "plz-pill", mk("span", "plz-dot"), pillLabelEl);
        pillEl.setAttribute("aria-hidden", "true");
        surface.appendChild(pillEl);
      } else if (pillLabelEl) {
        pillLabelEl.textContent = label;
      }
    }
  };

  const setLoading = (loading: boolean, status?: string, pill?: string) => {
    if (disposed) return;
    loadingActive = loading;
    if (!containerEl) return;
    if (!loading) {
      pendingStatus = undefined;
      pendingPill = undefined;
      containerEl.classList.remove("is-module-loading");
      containerEl.removeAttribute("aria-busy");
      delete containerEl.dataset.moduleLoading;
      removeChrome();
      if (srEl) srEl.textContent = "";
      return;
    }
    clearError();
    clearTimer();
    pendingStatus = status;
    pendingPill = pill;
    containerEl.setAttribute("aria-busy", "true");
    containerEl.dataset.moduleLoading = "true";
    revealTimerId = setTimeout(() => {
      revealTimerId = null;
      revealChrome(pendingStatus, pendingPill);
    }, LOADING_REVEAL_DELAY_MS);
  };

  const updateLoadingMessage = (status?: string, pill?: string) => {
    if (disposed || !loadingActive || !containerEl) return;
    pendingStatus = status ?? pendingStatus;
    pendingPill = pill ?? pendingPill;
    if (containerEl.classList.contains("is-module-loading")) {
      revealChrome(pendingStatus, pendingPill);
    }
  };

  const setError = (msg: string, onRetry: () => void, focusRetry = false) => {
    if (disposed || !containerEl || typeof document === "undefined") return;
    setLoading(false);
    clearError();
    const surface = getSurface();
    if (!surface) return;
    ensureStyles();
    ensureRel(surface);
    containerEl.dataset.moduleError = "true";
    announce(`${msg} Select Retry to try again.`);

    const retryBtn = mk("button", "plz-retry", "Retry");
    retryBtn.type = "button";
    retryBtn.dataset.lazyRetry = "true";
    retryBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!disposed) onRetry();
    });
    errorEl = mk("div", "plz-err", mk("p", "plz-err-t", msg), retryBtn);
    errorEl.setAttribute("role", "alert");
    surface.appendChild(errorEl);
    if (focusRetry) retryBtn.focus({ preventScroll: true });
  };

  const dispose = () => {
    if (disposed) return;
    setLoading(false);
    clearError();
    disposed = true;
    srEl?.remove();
    srEl = null;
    relHost?.classList.remove("plz-rel");
    relHost = null;
    releaseStyles?.();
    releaseStyles = null;
  };

  return {
    ensureStyles,
    isLoading: () => loadingActive,
    setLoading,
    updateLoadingMessage,
    setError,
    clearError,
    dispose,
  };
}

function createActionQueue<T>() {
  const ops: Array<{ key?: string; run: (ctrl: T) => void }> = [];
  let lastBarrierIdx = -1;

  const findCoalesceIndex = (key: string): number => {
    for (let i = ops.length - 1; i > lastBarrierIdx; i -= 1) {
      if (ops[i].key === key) return i;
    }
    return -1;
  };

  return {
    push(run: (ctrl: T) => void, key?: string) {
      if (!key) {
        ops.push({ run });
        lastBarrierIdx = ops.length - 1;
        return;
      }
      const existingIdx = findCoalesceIndex(key);
      if (existingIdx !== -1) {
        ops.splice(existingIdx, 1);
      }
      ops.push({ key, run });
    },
    removeByKey(key: string) {
      const existingIdx = findCoalesceIndex(key);
      if (existingIdx !== -1) {
        ops.splice(existingIdx, 1);
      }
    },
    flush(ctrl: T, isDisposed: () => boolean) {
      const batch = ops.splice(0);
      lastBarrierIdx = -1;
      for (const op of batch) {
        if (isDisposed()) return;
        op.run(ctrl);
      }
    },
    clear() {
      ops.length = 0;
      lastBarrierIdx = -1;
    },
  };
}

function safeDisposeInstance(ctrl: { dispose: () => void } | null | undefined) {
  if (!ctrl) return;
  try {
    ctrl.dispose();
  } catch {
    // Ignore teardown errors from discarded stale chunks
  }
}

function createLazyLoader<T extends { dispose: () => void }>(cfg: {
  containerEl?: HTMLElement | null;
  overlayUi: LazyOverlayUi;
  cssChunkHints?: readonly string[];
  loadingStatus: string;
  loadingPill: string;
  errorMessage: string;
  offlineMessage?: string;
  load: (isStale: () => boolean) => Promise<T | null>;
  shouldShowLoading?: () => boolean;
  shouldAbortRetry?: () => boolean;
  onBeforeLoad?: () => void;
  onMounted?: (ctrl: T) => void;
  onError?: (retry: () => void, offline: boolean) => void;
  onDispose?: () => void;
}) {
  let instance: T | null = null;
  let loadPromise: Promise<T | null> | null = null;
  let disposed = false;
  let loadGen = 0;
  let retryTimerId: ReturnType<typeof setTimeout> | null = null;
  let cancelRetrySleep: (() => void) | null = null;
  let onlineAbort: AbortController | null = null;

  const setCssState = (state: "loading" | "ready" | "error" | null) => {
    if (!cfg.containerEl) return;
    if (state === null) {
      delete cfg.containerEl.dataset.lazyCssState;
    } else {
      cfg.containerEl.dataset.lazyCssState = state;
    }
  };

  const detachOnlineRecovery = () => {
    onlineAbort?.abort();
    onlineAbort = null;
  };

  const cancelPendingRetry = () => {
    if (retryTimerId !== null) {
      clearTimeout(retryTimerId);
      retryTimerId = null;
    }
    if (cancelRetrySleep) {
      const cancel = cancelRetrySleep;
      cancelRetrySleep = null;
      cancel();
    }
  };

  const sleepCancellable = (ms: number, isStale: () => boolean): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      if (isStale()) {
        resolve(false);
        return;
      }
      let settled = false;
      const finish = (completed: boolean) => {
        if (settled) return;
        settled = true;
        if (retryTimerId !== null) {
          clearTimeout(retryTimerId);
          retryTimerId = null;
        }
        cancelRetrySleep = null;
        resolve(completed);
      };
      cancelRetrySleep = () => finish(false);
      retryTimerId = setTimeout(() => finish(!isStale()), ms);
    });

  const armOnlineAutoRetry = () => {
    detachOnlineRecovery();
    if (
      disposed ||
      typeof window === "undefined" ||
      typeof AbortController === "undefined"
    ) {
      return;
    }
    onlineAbort = new AbortController();
    window.addEventListener(
      "online",
      () => {
        detachOnlineRecovery();
        if (disposed || instance || loadPromise) return;
        if (cfg.shouldAbortRetry?.()) return;
        void ensureLoaded();
      },
      { once: true, signal: onlineAbort.signal },
    );
  };

  const ensureLoaded = (): Promise<T | null> => {
    if (disposed) return Promise.resolve(null);
    if (instance) return Promise.resolve(instance);
    if (loadPromise) {
      if (cfg.shouldShowLoading ? cfg.shouldShowLoading() : true) {
        cfg.onBeforeLoad?.();
        if (!cfg.overlayUi.isLoading()) {
          cfg.overlayUi.setLoading(true, cfg.loadingStatus, cfg.loadingPill);
        }
      }
      return loadPromise;
    }

    detachOnlineRecovery();
    loadGen += 1;
    const gen = loadGen;
    const wasConnectedAtStart = Boolean(cfg.containerEl?.isConnected);
    const isDetached = () =>
      wasConnectedAtStart && Boolean(cfg.containerEl && !cfg.containerEl.isConnected);
    const isStale = () => disposed || gen !== loadGen || isDetached();

    cfg.onBeforeLoad?.();
    setCssState("loading");
    if (cfg.shouldShowLoading ? cfg.shouldShowLoading() : true) {
      cfg.overlayUi.setLoading(true, cfg.loadingStatus, cfg.loadingPill);
    }

    const retry = () => {
      if (disposed || isDetached()) return;
      detachOnlineRecovery();
      purgeErroredLazyStylesheets(cfg.cssChunkHints);
      void ensureLoaded();
    };

    const runWithRecovery = async (): Promise<T | null> => {
      let attempt = 0;
      for (;;) {
        if (isStale()) return null;
        try {
          const ctrl = await cfg.load(isStale);
          if (isStale()) {
            safeDisposeInstance(ctrl);
            if (!disposed && !isDetached()) cfg.overlayUi.setLoading(false);
            return null;
          }
          if (!ctrl) {
            cfg.overlayUi.setLoading(false);
            return null;
          }
          await waitForLazyStylesheets(cfg.cssChunkHints, isStale);
          if (isStale()) {
            safeDisposeInstance(ctrl);
            if (!disposed && !isDetached()) cfg.overlayUi.setLoading(false);
            return null;
          }
          instance = ctrl;
          setCssState("ready");
          cfg.overlayUi.setLoading(false);
          cfg.overlayUi.clearError();
          cfg.onMounted?.(ctrl);
          if (disposed || isDetached()) {
            return null;
          }
          return ctrl;
        } catch (err) {
          if (isStale()) {
            if (!disposed && !isDetached()) cfg.overlayUi.setLoading(false);
            return null;
          }
          purgeErroredLazyStylesheets(cfg.cssChunkHints);
          const delayMs = AUTO_RETRY_DELAYS_MS[attempt];
          const canAutoRetry =
            typeof delayMs === "number" &&
            isTransientImportError(err) &&
            !(cfg.shouldAbortRetry?.() ?? false);

          if (canAutoRetry) {
            attempt += 1;
            cfg.overlayUi.updateLoadingMessage(
              "Connection interrupted. Retrying…",
              "Retrying…",
            );
            const ok = await sleepCancellable(delayMs, isStale);
            if (!ok || isStale()) {
              if (!disposed && !isDetached()) cfg.overlayUi.setLoading(false);
              return null;
            }
            if (cfg.shouldAbortRetry?.()) {
              cfg.overlayUi.setLoading(false);
              return null;
            }
            continue;
          }

          const offline = isBrowserOffline();
          if (cfg.shouldAbortRetry?.()) {
            setCssState(null);
            cfg.overlayUi.setLoading(false);
            return null;
          }
          setCssState("error");
          if (cfg.onError) {
            cfg.onError(retry, offline);
          } else {
            const msg = offline
              ? (cfg.offlineMessage ?? "Offline. Reconnect and select Retry.")
              : cfg.errorMessage;
            cfg.overlayUi.setError(msg, retry);
          }
          armOnlineAutoRetry();
          return null;
        }
      }
    };

    const p = runWithRecovery().finally(() => {
      if (loadPromise === p) {
        loadPromise = null;
      }
    });

    return (loadPromise = p);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    loadGen += 1;
    loadPromise = null;
    cancelPendingRetry();
    detachOnlineRecovery();
    setCssState(null);
    cfg.onDispose?.();
    cfg.overlayUi.dispose();
    const inst = instance;
    instance = null;
    safeDisposeInstance(inst);
  };

  return {
    ensureLoaded,
    dispose,
    cancelPendingRetry: () => {
      detachOnlineRecovery();
      cancelPendingRetry();
    },
    getInstance: () => instance,
    isLoaded: () => instance !== null,
    isPending: () => loadPromise !== null,
    isDisposed: () => disposed,
  };
}

function replayDomClick(containerEl: HTMLElement | null, selector: string) {
  const el =
    containerEl?.querySelector<HTMLElement>(selector) ??
    (typeof document !== "undefined"
      ? document.querySelector<HTMLElement>(selector)
      : null);
  if (el && !("disabled" in el && (el as HTMLButtonElement).disabled)) {
    el.click();
  }
}

function syncPressedGroup(
  containerEl: HTMLElement | null,
  selector: string,
  activeBtn: HTMLElement,
) {
  containerEl?.querySelectorAll<HTMLElement>(selector).forEach((btn) => {
    const active = btn === activeBtn;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function syncPressedGroupByAttr(
  containerEl: HTMLElement | null,
  attr: string,
  value: string,
) {
  const activeBtn = containerEl?.querySelector<HTMLElement>(`[${attr}="${value}"]`);
  if (activeBtn) {
    syncPressedGroup(containerEl, `[${attr}]`, activeBtn);
  }
}

function isUnsafeReturnFocus(el: HTMLElement | null): boolean {
  return Boolean(el?.closest(UNSAFE_RETURN_FOCUS_SELECTOR));
}

function isSafePreLoadReturnFocus(
  el: HTMLElement | null,
  drawerEl: HTMLElement | null,
): el is HTMLElement {
  if (
    !el ||
    !el.isConnected ||
    el === document.body ||
    el === document.documentElement ||
    drawerEl?.contains(el) ||
    isUnsafeReturnFocus(el) ||
    el.hasAttribute("hidden") ||
    el.closest('[hidden], [aria-hidden="true"], [inert]') ||
    ("disabled" in el && Boolean((el as HTMLButtonElement).disabled)) ||
    el.getClientRects().length === 0
  ) {
    return false;
  }
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    const s = window.getComputedStyle(el);
    if (
      s.display === "none" ||
      s.visibility === "hidden" ||
      s.pointerEvents === "none" ||
      Number.parseFloat(s.opacity) === 0
    ) {
      return false;
    }
  }
  return true;
}

const VISION_GROUPS = [
  ["data-vision-scenario", "visionScenario", "scen"],
  ["data-vision-mode", "visionMode", "mode"],
  ["data-thermal-palette", "thermalPalette", "pal"],
] as const;

function syncPreLoadVisionPeakTempDom(
  containerEl: HTMLElement | null,
  tempC: number,
  extinguished: boolean,
) {
  const el =
    containerEl?.querySelector<HTMLElement>("#vision-peak-temp") ??
    (typeof document !== "undefined"
      ? document.getElementById("vision-peak-temp")
      : null);
  if (!el) return;
  const rounded = Math.round(Math.max(0, Math.min(999, tempC)));
  const nextText = `${rounded}°C`;
  if (el.textContent !== nextText) {
    el.textContent = nextText;
  }
  el.dataset.tempC = String(rounded);
  el.dataset.extinguished = String(extinguished);
}

function syncPreLoadVisionFireDom(
  containerEl: HTMLElement | null,
  fireActive: boolean,
  confidence: number,
  standoffCm: number,
  inferenceMs: number,
  extinguished: boolean,
) {
  if (!containerEl) return;
  const isFire = fireActive && !extinguished;
  let clampedConf: number | null = null;
  const confEl = containerEl.querySelector<HTMLElement>("#vision-conf-value");
  if (Number.isFinite(confidence)) {
    const normalized = confidence <= 1 && confidence > 0 ? confidence * 100 : confidence;
    clampedConf = Math.max(0, Math.min(100, normalized));
    if (confEl) {
      confEl.textContent = `${clampedConf.toFixed(1)}%`;
    }
  }
  const fillEl = containerEl.querySelector<HTMLElement>("#vision-conf-fill");
  if (fillEl) {
    fillEl.classList.toggle("is-fire", isFire);
    fillEl.classList.toggle("is-clear", !isFire);
    fillEl.dataset.state = isFire ? "fire" : "clear";
    if (clampedConf !== null) {
      fillEl.style.transform = `scaleX(${(clampedConf / 100).toFixed(4)})`;
    }
  }
  const infEl = containerEl.querySelector<HTMLElement>("#vision-inference-ms");
  if (infEl && Number.isFinite(inferenceMs)) {
    infEl.textContent = `~${Math.round(inferenceMs)}\u00A0ms`;
  }
  const standEl = containerEl.querySelector<HTMLElement>("#vision-standoff-cm");
  if (standEl && Number.isFinite(standoffCm)) {
    standEl.textContent = `${Math.round(standoffCm)}\u00A0cm`;
  }
}

export function createLazyAIVision(
  options: AIVisionPreviewOptions,
  containerEl: HTMLElement | null,
  loader?: () => Promise<AIVisionController>,
): LazyAIVisionController {
  const overlayUi = createLazyOverlayUi(containerEl, ".vision-card");
  let captureAbort: AbortController | null = null;
  let desiredVisible = false;
  let hasVisibleUpdate = false;
  let pendingPovToggleParity = false;
  let visionSeq = 0;

  let pendingSensitivity: SensitivityLevel | undefined;
  let pendingZone: { label: string; id?: string } | undefined;
  let pendingMode:
    | { kind: "api"; mode: VisionMode }
    | { kind: "click"; selector: string }
    | undefined;
  let pendingPalette:
    | { kind: "api"; palette: ThermalPalette }
    | { kind: "click"; selector: string }
    | undefined;
  let pendingRoverPov:
    | { kind: "api"; active: boolean }
    | { kind: "toggle" }
    | undefined;
  let pendingScenario:
    | { kind: "api"; scenario: VisionScenario; seq: number }
    | { kind: "click"; selector: string; seq: number }
    | undefined;
  let pendingFireState:
    | {
        fireActive: boolean;
        confidence: number;
        standoffCm: number;
        inferenceMs: number;
        extinguished: boolean;
        seq: number;
      }
    | undefined;
  let pendingPeakTemp:
    | { tempC: number; extinguished: boolean; seq: number }
    | undefined;
  let pendingClearPins = false;
  let pendingEyeFrameReady = false;

  const clearPendingVisionState = () => {
    hasVisibleUpdate = false;
    pendingPovToggleParity = false;
    pendingSensitivity = undefined;
    pendingZone = undefined;
    pendingMode = undefined;
    pendingPalette = undefined;
    pendingRoverPov = undefined;
    pendingScenario = undefined;
    pendingFireState = undefined;
    pendingPeakTemp = undefined;
    pendingClearPins = false;
    pendingEyeFrameReady = false;
  };

  const flushPendingVisionState = (ctrl: AIVisionController) => {
    if (handle.isDisposed()) return;
    const sens = pendingSensitivity;
    const zone = pendingZone;
    const mode = pendingMode;
    const palette = pendingPalette;
    const roverPov = pendingRoverPov;
    const scenario = pendingScenario;
    const fireState = pendingFireState;
    const peakTemp = pendingPeakTemp;
    const clearPins = pendingClearPins;
    const shouldSetVisible = hasVisibleUpdate;
    const targetVisible = desiredVisible;
    const eyeReady = pendingEyeFrameReady;

    clearPendingVisionState();

    // 1. Apply static/configuration state BEFORE setVisible so frame 0 renders deterministically
    if (sens !== undefined) {
      ctrl.setSensitivity(sens);
      if (handle.isDisposed()) return;
    }
    if (zone !== undefined) {
      ctrl.setZone(zone.label, zone.id);
      if (handle.isDisposed()) return;
    }
    if (mode !== undefined) {
      if (mode.kind === "api") ctrl.setMode(mode.mode);
      else replayDomClick(containerEl, mode.selector);
      if (handle.isDisposed()) return;
    }
    if (palette !== undefined) {
      if (palette.kind === "api") ctrl.setThermalPalette(palette.palette);
      else replayDomClick(containerEl, palette.selector);
      if (handle.isDisposed()) return;
    }
    if (roverPov !== undefined) {
      if (roverPov.kind === "api") ctrl.setRoverPovActive(roverPov.active);
      else replayDomClick(containerEl, "#btn-toggle-rover-pov");
      if (handle.isDisposed()) return;
    }

    // 2. Replay scenario, fireState, and peakTemp in exact causal sequence
    const orderedThermalOps: Array<{ seq: number; run: () => void }> = [];
    if (scenario !== undefined) {
      orderedThermalOps.push({
        seq: scenario.seq,
        run: () => {
          if (scenario.kind === "api") ctrl.setScenario(scenario.scenario);
          else replayDomClick(containerEl, scenario.selector);
        },
      });
    }
    if (fireState !== undefined) {
      orderedThermalOps.push({
        seq: fireState.seq,
        run: () => {
          ctrl.setFireState(
            fireState.fireActive,
            fireState.confidence,
            fireState.standoffCm,
            fireState.inferenceMs,
            fireState.extinguished,
          );
        },
      });
    }
    if (peakTemp !== undefined) {
      orderedThermalOps.push({
        seq: peakTemp.seq,
        run: () => {
          const ext = ctrl as PeakTempVisionController;
          if (typeof ext.setLivePeakTempC === "function") {
            ext.setLivePeakTempC(peakTemp.tempC, peakTemp.extinguished);
          } else {
            syncPreLoadVisionPeakTempDom(
              containerEl,
              peakTemp.tempC,
              peakTemp.extinguished,
            );
          }
        },
      });
    }
    orderedThermalOps.sort((a, b) => a.seq - b.seq);
    for (const op of orderedThermalOps) {
      op.run();
      if (handle.isDisposed()) return;
    }

    if (clearPins) {
      replayDomClick(containerEl, "#btn-clear-thermal-pins");
      if (handle.isDisposed()) return;
    }

    // 3. Reveal after configuration state is locked in (zero wrong-state flash)
    if (shouldSetVisible) {
      ctrl.setVisible(targetVisible);
      if (handle.isDisposed()) return;
    }

    // 4. Preserve queued DOM peak temperature if controller lacks native setLivePeakTempC
    //    and setVisible/syncTelemetryDom would otherwise overwrite #vision-peak-temp.
    if (peakTemp !== undefined) {
      const ext = ctrl as PeakTempVisionController;
      const latestResetSeq = Math.max(
        scenario?.seq ?? -1,
        fireState?.seq ?? -1,
      );
      if (
        typeof ext.setLivePeakTempC !== "function" &&
        peakTemp.seq >= latestResetSeq
      ) {
        syncPreLoadVisionPeakTempDom(
          containerEl,
          peakTemp.tempC,
          peakTemp.extinguished,
        );
      }
    }

    if (eyeReady && !handle.isDisposed()) {
      ctrl.notifyEyeFrameReady?.();
    }
  };

  const detachCapture = () => {
    captureAbort?.abort();
    captureAbort = null;
  };

  const setVisionPlaceholder = (show: boolean) => {
    if (!containerEl || typeof document === "undefined") return;
    const viewport = containerEl.querySelector<HTMLElement>(".vision-viewport");
    if (!viewport) return;
    if (!show) {
      viewport
        .querySelectorAll("[data-lazy-placeholder='true']")
        .forEach((n) => n.remove());
      viewport.classList.remove("plz-rel");
      return;
    }
    overlayUi.ensureStyles();
    if (viewport.querySelector("[data-lazy-placeholder='true']")) return;
    if (
      typeof window !== "undefined" &&
      typeof window.getComputedStyle === "function" &&
      window.getComputedStyle(viewport).position === "static"
    ) {
      viewport.classList.add("plz-rel");
    }
    const ph = mk(
      "div",
      "plz-vision-ph",
      mk(
        "div",
        "plz-vision-frame",
        mk("span", "plz-vision-lbl", mk("span", "plz-dot"), "Initializing optic…"),
      ),
    );
    ph.dataset.lazyPlaceholder = "true";
    ph.setAttribute("aria-hidden", "true");
    viewport.appendChild(ph);
  };

  const syncPaletteRowVisibility = (mode: string) => {
    const paletteRow =
      containerEl?.querySelector<HTMLElement>("#vision-palette-row") ?? null;
    if (paletteRow) {
      paletteRow.hidden = mode !== "thermal";
    }
  };

  const isOverlayHidden = () =>
    !desiredVisible && Boolean(containerEl?.hidden);

  let prefetchHandle: AnticipatoryPrefetchHandle | null = null;

  const handle = createLazyLoader<AIVisionController>({
    containerEl,
    overlayUi,
    cssChunkHints: PHONE_VISION_CSS_HINTS,
    loadingStatus: "Loading AI vision lens…",
    loadingPill: "Loading AI vision…",
    errorMessage: "Unable to load AI vision module.",
    load: async (isStale) => {
      if (isStale()) return null;
      if (loader) {
        const ctrl = await loader();
        if (isStale()) {
          safeDisposeInstance(ctrl);
          return null;
        }
        return ctrl;
      }
      const mod = await import("../ui/aiVisionPreview");
      if (isStale()) return null;
      await waitForLazyStylesheets(PHONE_VISION_CSS_HINTS, isStale);
      if (isStale()) return null;
      setVisionPlaceholder(false);
      return mod.initAIVisionPreview(options);
    },
    shouldShowLoading: () => !isOverlayHidden(),
    shouldAbortRetry: () => isOverlayHidden(),
    onBeforeLoad: () => {
      if (!isOverlayHidden()) {
        overlayUi.ensureStyles();
        setVisionPlaceholder(true);
      }
    },
    onMounted: (ctrl) => {
      prefetchHandle?.markLoaded();
      detachCapture();
      setVisionPlaceholder(false);
      flushPendingVisionState(ctrl);
    },
    onError: (retry, offline) => {
      setVisionPlaceholder(false);
      if (isOverlayHidden()) {
        overlayUi.setLoading(false);
        return;
      }
      const msg = offline
        ? "Offline. Reconnect and select Retry."
        : "Unable to load AI vision module.";
      overlayUi.setError(msg, retry);
    },
    onDispose: () => {
      prefetchHandle?.dispose();
      prefetchHandle = null;
      detachCapture();
      setVisionPlaceholder(false);
      desiredVisible = false;
      clearPendingVisionState();
    },
  });

  prefetchHandle = attachAnticipatoryPrefetch({
    chunkId: "ai-vision",
    chapters: PREFETCH_WARM_CHAPTERS,
    triggerSelector: VISION_PREFETCH_TRIGGER_SELECTOR,
    isSettled: () => handle.isDisposed() || handle.isLoaded() || handle.isPending(),
    onWarm: () => handle.ensureLoaded(),
  });

  if (containerEl && typeof AbortController !== "undefined") {
    captureAbort = new AbortController();
    containerEl.addEventListener(
      "click",
      (e) => {
        if (handle.isLoaded() || handle.isDisposed()) return;
        const target = e.target as HTMLElement | null;
        if (!target || target.closest("[data-lazy-retry='true']")) return;

        for (const [attr, dataKey, groupKey] of VISION_GROUPS) {
          const btn = target.closest<HTMLElement>(`[${attr}]`);
          if (btn && containerEl.contains(btn)) {
            const val = btn.dataset[dataKey];
            if (val) {
              e.stopPropagation();
              syncPressedGroup(containerEl, `[${attr}]`, btn);
              const sel = `[${attr}="${val}"]`;
              if (groupKey === "mode") {
                syncPaletteRowVisibility(val);
                pendingMode = { kind: "click", selector: sel };
              } else if (groupKey === "pal") {
                pendingPalette = { kind: "click", selector: sel };
              } else if (groupKey === "scen") {
                pendingScenario = {
                  kind: "click",
                  selector: sel,
                  seq: ++visionSeq,
                };
              }
              void handle.ensureLoaded();
            }
            return;
          }
        }

        const povBtn = target.closest<HTMLElement>("#btn-toggle-rover-pov");
        if (povBtn && containerEl.contains(povBtn)) {
          e.stopPropagation();
          pendingPovToggleParity = !pendingPovToggleParity;
          const nextPressed = povBtn.getAttribute("aria-pressed") !== "true";
          povBtn.classList.toggle("is-active", nextPressed);
          povBtn.setAttribute("aria-pressed", nextPressed ? "true" : "false");
          pendingRoverPov = pendingPovToggleParity
            ? { kind: "toggle" }
            : undefined;
          void handle.ensureLoaded();
          return;
        }

        const clearPinsBtn = target.closest<HTMLElement>("#btn-clear-thermal-pins");
        if (clearPinsBtn && containerEl.contains(clearPinsBtn)) {
          e.stopPropagation();
          pendingClearPins = true;
          void handle.ensureLoaded();
          return;
        }
      },
      { capture: true, signal: captureAbort.signal },
    );
  }

  return {
    ensureLoaded: handle.ensureLoaded,
    prefetch: () => prefetchHandle?.warmNow(),
    isLoaded: handle.isLoaded,
    setFireState: (a, b, c, d, e = false) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.setFireState(a, b, c, d, e);
        return;
      }
      syncPreLoadVisionFireDom(containerEl, a, b, c, d, e);
      pendingFireState = {
        fireActive: a,
        confidence: b,
        standoffCm: c,
        inferenceMs: d,
        extinguished: e,
        seq: ++visionSeq,
      };
    },
    setZone: (label, id) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.setZone(label, id);
        return;
      }
      pendingZone = { label, id };
    },
    setMode: (mode) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.setMode(mode);
        return;
      }
      syncPressedGroupByAttr(containerEl, "data-vision-mode", mode);
      syncPaletteRowVisibility(mode);
      pendingMode = { kind: "api", mode };
    },
    setThermalPalette: (p) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.setThermalPalette(p);
        return;
      }
      syncPressedGroupByAttr(containerEl, "data-thermal-palette", p);
      pendingPalette = { kind: "api", palette: p };
    },
    setScenario: (s) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.setScenario(s);
        return;
      }
      syncPressedGroupByAttr(containerEl, "data-vision-scenario", s);
      pendingScenario = { kind: "api", scenario: s, seq: ++visionSeq };
    },
    setSensitivity: (l) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.setSensitivity(l);
        return;
      }
      pendingSensitivity = l;
    },
    setRoverPovActive: (a) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.setRoverPovActive(a);
        return;
      }
      pendingPovToggleParity = false;
      const povBtn = containerEl?.querySelector<HTMLElement>("#btn-toggle-rover-pov");
      if (povBtn) {
        povBtn.classList.toggle("is-active", a);
        povBtn.setAttribute("aria-pressed", a ? "true" : "false");
      }
      pendingRoverPov = { kind: "api", active: a };
    },
    setVisible: (v) => {
      if (handle.isDisposed()) return;
      desiredVisible = v;
      const inst = handle.getInstance();
      if (inst) {
        inst.setVisible(v);
        return;
      }
      hasVisibleUpdate = true;
      if (!v) {
        handle.cancelPendingRetry();
        setVisionPlaceholder(false);
        overlayUi.setLoading(false);
        overlayUi.clearError();
      } else {
        overlayUi.ensureStyles();
        void handle.ensureLoaded();
      }
    },
    setLivePeakTempC: (tempC, extinguished) => {
      if (!Number.isFinite(tempC) || handle.isDisposed()) return;
      const rounded = Math.round(Math.max(0, Math.min(999, tempC)));
      const inst = handle.getInstance();
      if (inst) {
        const ext = inst as PeakTempVisionController;
        if (typeof ext.setLivePeakTempC === "function") {
          ext.setLivePeakTempC(rounded, extinguished);
        } else {
          syncPreLoadVisionPeakTempDom(containerEl, rounded, extinguished);
        }
        return;
      }
      syncPreLoadVisionPeakTempDom(containerEl, rounded, extinguished);
      pendingPeakTemp = { tempC: rounded, extinguished, seq: ++visionSeq };
    },
    notifyEyeFrameReady: () => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.notifyEyeFrameReady?.();
        return;
      }
      pendingEyeFrameReady = true;
    },
    dispose: handle.dispose,
    destroy: handle.dispose,
  };
}

function createInitialFallbackSimState(): RobotSimState {
  const z = KITCHEN_ZONES[0];
  return {
    status: "fire_detected",
    fireActive: true,
    zoneId: z?.id ?? "grill",
    fireZone: z?.displayLabel ?? "Grill, pan 2",
    confidence: 96.4,
    blanketLoaded: true,
    manualStop: false,
    batteryPct: 86,
    standoffCm: z?.defaultStandoffCm ?? 42,
    inferenceMs: 18,
    role: "chef",
    sensitivity: "medium",
  };
}

function syncPreLoadPanTempDom(
  containerEl: HTMLElement | null,
  tempC: number,
  extinguished: boolean,
) {
  const tempEl =
    containerEl?.querySelector<HTMLElement>("#phone-ops-temp") ??
    (typeof document !== "undefined"
      ? document.getElementById("phone-ops-temp")
      : null);
  if (!tempEl) return;
  const rounded = Math.round(Math.max(0, Math.min(999, tempC)));
  const isCooling = extinguished && rounded > COOLING_SETTLED_THRESHOLD_C;
  tempEl.textContent = isCooling ? `Pan ${rounded}°C ↓` : `Pan ${rounded}°C`;
  tempEl.dataset.tempC = String(rounded);
  tempEl.dataset.extinguished = String(extinguished);
  tempEl.dataset.cooling = String(isCooling);
}

function syncPreLoadConfidenceDom(
  containerEl: HTMLElement | null,
  pct: number,
  fireActive: boolean,
) {
  if (!containerEl || !Number.isFinite(pct)) return;
  const clamped = Math.max(0, Math.min(100, pct));
  const confText = `${clamped.toFixed(1)}%`;
  const metricEl = containerEl.querySelector<HTMLElement>("#cmd-confidence");
  if (metricEl) metricEl.textContent = confText;
  if (fireActive) {
    const subEl = containerEl.querySelector<HTMLElement>("#push-alert-sub");
    if (subEl) subEl.textContent = `${confText} confidence`;
  }
}

const PHONE_REPLAY_SELECTORS = [
  "#btn-toggle-quick",
  "#btn-toggle-json",
  "#btn-alert-slow-mo",
  "#btn-reset-blanket-quick",
  "#btn-reignite-quick",
  '[data-mobile-reset="true"]',
  '[data-mobile-reignite="true"]',
] as const;

export function createLazyPhoneConsole(
  options: PhoneConsoleOptions,
  containerEl: HTMLElement | null,
  onLoaded?: (ctrl: PhoneConsoleController) => void,
  loader?: () => Promise<PhoneConsoleController>,
): LazyPhoneConsoleController {
  const overlayUi = createLazyOverlayUi(containerEl, ".phone-bezel");
  const queue = createActionQueue<PhoneConsoleController>();
  const fallbackState = createInitialFallbackSimState();
  let pendingThumb = false;
  let captureAbort: AbortController | null = null;
  const detachCapture = () => {
    captureAbort?.abort();
    captureAbort = null;
  };

  const setPhonePlaceholders = (show: boolean) => {
    if (!containerEl || typeof document === "undefined") return;
    const thumbWrap = containerEl.querySelector<HTMLElement>(".push-alert-thumb");
    const messagesEl = containerEl.querySelector<HTMLElement>("#cmd-messages");
    const detailsEl = containerEl.querySelector<HTMLDetailsElement>(
      "#phone-details-disclosure",
    );

    if (!show) {
      containerEl
        .querySelectorAll("[data-lazy-placeholder='true']")
        .forEach((n) => n.remove());
      thumbWrap?.classList.remove("plz-rel");
      return;
    }

    overlayUi.ensureStyles();
    if (thumbWrap && !thumbWrap.querySelector("[data-lazy-placeholder='true']")) {
      thumbWrap.classList.add("plz-rel");
      const thumbPh = mk("div", "plz-thumb-ph");
      thumbPh.dataset.lazyPlaceholder = "true";
      thumbPh.setAttribute("aria-hidden", "true");
      thumbWrap.appendChild(thumbPh);
    }

    if (
      messagesEl &&
      detailsEl?.open &&
      messagesEl.childElementCount === 0
    ) {
      const msgPh = mk(
        "div",
        "plz-msg-ph",
        mkSkel("78%"),
        mkSkel("54%", "s"),
      );
      msgPh.dataset.lazyPlaceholder = "true";
      msgPh.setAttribute("aria-hidden", "true");
      messagesEl.appendChild(msgPh);
    }
  };

  const applyZoneFallback = (zoneId: string) => {
    const z = KITCHEN_ZONES.find((item) => item.id === zoneId);
    if (!z) return;
    fallbackState.zoneId = z.id;
    fallbackState.fireZone = z.displayLabel;
    fallbackState.standoffCm = z.defaultStandoffCm;
    if (containerEl) {
      const sel = containerEl.querySelector<HTMLSelectElement>("#phone-zone-select");
      if (sel && sel.value !== z.id) sel.value = z.id;
      const standoffEl = containerEl.querySelector<HTMLElement>("#phone-ops-standoff");
      if (standoffEl) standoffEl.textContent = `${z.defaultStandoffCm}\u00A0cm`;
      if (fallbackState.fireActive) {
        const titleEl = containerEl.querySelector<HTMLElement>("#push-alert-title");
        if (titleEl) {
          titleEl.textContent = `Small pan fire at ${z.displayLabel}. Deploy the blanket?`;
        }
      }
    }
  };

  const isPanelHidden = (): boolean => {
    if (!containerEl) return true;
    if (containerEl.hidden) return true;
    if (containerEl.getAttribute("aria-hidden") === "true") return true;
    if (containerEl.hasAttribute("inert")) return true;
    if (
      containerEl.id === "command-panel" &&
      !containerEl.classList.contains("is-open") &&
      !containerEl.classList.contains("is-visible")
    ) {
      return true;
    }
    return false;
  };

  const applyRoleToController = (ctrl: PhoneConsoleController, role: RobotRole) => {
    const ext = ctrl as ExtendedPhoneConsoleController;
    if (typeof ext.setRole === "function") {
      ext.setRole(role);
      return;
    }
    const sel = role === "supervisor" ? "#role-btn-supervisor" : "#role-btn-chef";
    replayDomClick(containerEl, sel);
  };

  let prefetchHandle: AnticipatoryPrefetchHandle | null = null;

  const handle = createLazyLoader<PhoneConsoleController>({
    containerEl,
    overlayUi,
    cssChunkHints: PHONE_VISION_CSS_HINTS,
    loadingStatus: "Loading kitchen safety phone console…",
    loadingPill: "Loading console…",
    errorMessage: "Unable to load phone console.",
    load: async (isStale) => {
      if (isStale()) return null;
      if (loader) {
        const ctrl = await loader();
        if (isStale()) {
          safeDisposeInstance(ctrl);
          return null;
        }
        return ctrl;
      }
      const mod = await import("../ui/phoneConsole");
      if (isStale()) return null;
      await waitForLazyStylesheets(PHONE_VISION_CSS_HINTS, isStale);
      if (isStale()) return null;
      setPhonePlaceholders(false);
      return mod.initPhoneConsole(options);
    },
    shouldShowLoading: () => !isPanelHidden(),
    shouldAbortRetry: () => isPanelHidden(),
    onBeforeLoad: () => {
      if (!isPanelHidden()) {
        overlayUi.ensureStyles();
        setPhonePlaceholders(true);
      }
    },
    onMounted: (ctrl) => {
      prefetchHandle?.markLoaded();
      detachCapture();
      setPhonePlaceholders(false);
      queue.flush(ctrl, handle.isDisposed);
      if (pendingThumb && !handle.isDisposed()) {
        pendingThumb = false;
        ctrl.refreshAlertThumb();
      }
      if (!handle.isDisposed()) onLoaded?.(ctrl);
    },
    onError: (retry, offline) => {
      setPhonePlaceholders(false);
      if (isPanelHidden()) {
        overlayUi.setLoading(false);
        return;
      }
      const msg = offline
        ? "Offline. Reconnect and select Retry."
        : "Unable to load phone console.";
      overlayUi.setError(msg, retry);
    },
    onDispose: () => {
      prefetchHandle?.dispose();
      prefetchHandle = null;
      detachCapture();
      setPhonePlaceholders(false);
      queue.clear();
      pendingThumb = false;
    },
  });

  prefetchHandle = attachAnticipatoryPrefetch({
    chunkId: "phone-console",
    chapters: PREFETCH_WARM_CHAPTERS,
    triggerSelector: PHONE_PREFETCH_TRIGGER_SELECTOR,
    isSettled: () => handle.isDisposed() || handle.isLoaded() || handle.isPending(),
    onWarm: () => handle.ensureLoaded(),
  });

  if (containerEl && typeof AbortController !== "undefined") {
    captureAbort = new AbortController();
    const { signal } = captureAbort;
    const inside = (el: HTMLElement | null): el is HTMLElement =>
      Boolean(el && containerEl.contains(el));

    containerEl.addEventListener(
      "click",
      (e) => {
        if (handle.isLoaded() || handle.isDisposed()) return;
        const target = e.target as HTMLElement | null;
        if (!target || target.closest("[data-lazy-retry='true']")) return;

        const roleBtn = target.closest<HTMLElement>("[data-role]");
        if (inside(roleBtn)) {
          e.stopPropagation();
          const role: RobotRole =
            roleBtn.dataset.role === "supervisor" ? "supervisor" : "chef";
          fallbackState.role = role;
          syncPressedGroup(containerEl, "[data-role]", roleBtn);
          queue.push((c) => applyRoleToController(c, role), "role");
          void handle.ensureLoaded();
          return;
        }

        const supTabBtn = target.closest<HTMLElement>("[data-sup-tab]");
        if (inside(supTabBtn)) {
          e.stopPropagation();
          const sel =
            supTabBtn.dataset.supTab === "config"
              ? "#sup-tab-config"
              : "#sup-tab-console";
          queue.push(() => replayDomClick(containerEl, sel), "supTab");
          void handle.ensureLoaded();
          return;
        }

        const sensBtn = target.closest<HTMLElement>("[data-sensitivity]");
        if (inside(sensBtn)) {
          e.stopPropagation();
          const raw = sensBtn.dataset.sensitivity;
          const level: SensitivityLevel =
            raw === "low" || raw === "high" ? raw : "medium";
          fallbackState.sensitivity = level;
          syncPressedGroup(containerEl, "[data-sensitivity]", sensBtn);
          queue.push(
            () => replayDomClick(containerEl, `[data-sensitivity="${level}"]`),
            "sens",
          );
          void handle.ensureLoaded();
          return;
        }

        const queryMsg = target.closest("#btn-confirm-deploy")
          ? "You have permission to deploy the fire blanket"
          : target.closest("#btn-hold-dismiss")
            ? "Hold / Dismiss"
            : null;
        if (queryMsg) {
          e.stopPropagation();
          queue.push((c) => c.sendQuery(queryMsg));
          void handle.ensureLoaded();
          return;
        }

        if (target.closest("#cmd-estop-btn")) {
          e.stopPropagation();
          fallbackState.manualStop = !fallbackState.manualStop;
          fallbackState.status = fallbackState.manualStop
            ? "estopped"
            : fallbackState.fireActive
              ? "fire_detected"
              : "patrolling";
          queue.push(() => replayDomClick(containerEl, "#cmd-estop-btn"));
          void handle.ensureLoaded();
          return;
        }

        for (const sel of PHONE_REPLAY_SELECTORS) {
          if (inside(target.closest<HTMLElement>(sel))) {
            e.stopPropagation();
            queue.push(() => replayDomClick(containerEl, sel));
            void handle.ensureLoaded();
            return;
          }
        }
      },
      { capture: true, signal },
    );

    const zoneSelect =
      containerEl.querySelector<HTMLSelectElement>("#phone-zone-select");
    zoneSelect?.addEventListener(
      "change",
      () => {
        if (handle.isLoaded() || handle.isDisposed()) return;
        const zoneId = zoneSelect.value;
        applyZoneFallback(zoneId);
        queue.push((c) => c.setZone(zoneId), "zone");
        void handle.ensureLoaded();
      },
      { signal },
    );

    const detailsEl = containerEl.querySelector<HTMLDetailsElement>(
      "#phone-details-disclosure",
    );
    detailsEl?.addEventListener(
      "toggle",
      () => {
        if (handle.isLoaded() || handle.isDisposed()) return;
        const open = detailsEl.open;
        if (open) setPhonePlaceholders(true);
        queue.push((c) => c.setDetailsOpen?.(open), "details");
        void handle.ensureLoaded();
      },
      { signal },
    );

    const cmdForm = containerEl.querySelector<HTMLFormElement>("#cmd-form");
    cmdForm?.addEventListener(
      "submit",
      (e) => {
        if (handle.isLoaded() || handle.isDisposed()) return;
        e.preventDefault();
        e.stopPropagation();
        const input = containerEl.querySelector<HTMLInputElement>("#cmd-input");
        const text = input?.value.trim() ?? "";
        if (!text) return;
        if (input) input.value = "";
        queue.push((c) => c.sendQuery(text));
        void handle.ensureLoaded();
      },
      { capture: true, signal },
    );
  }

  const dispatch = (
    fn: (c: PhoneConsoleController) => void,
    onQueued?: () => void,
    key?: string,
    eager = false,
  ) => {
    if (handle.isDisposed()) return;
    const inst = handle.getInstance();
    if (inst) {
      fn(inst);
      return;
    }
    onQueued?.();
    queue.push(fn, key);
    if (eager) void handle.ensureLoaded();
  };

  return {
    syncScrollChoreography: (phase, scrollDeployProgress, fireActive, blanketDeployed) =>
      dispatch(
        (c) => c.syncScrollChoreography?.(phase, scrollDeployProgress, fireActive, blanketDeployed),
        () => {
          fallbackState.fireActive = fireActive;
        },
        "scrollChoreography",
      ),
    ensureLoaded: handle.ensureLoaded,
    prefetch: () => prefetchHandle?.warmNow(),
    isLoaded: handle.isLoaded,
    getState() {
      const inst = handle.getInstance();
      return inst ? inst.getState() : { ...fallbackState };
    },
    setRole: (role) =>
      dispatch(
        (c) => applyRoleToController(c, role),
        () => {
          fallbackState.role = role;
          if (containerEl) containerEl.dataset.role = role;
          syncPressedGroupByAttr(containerEl, "data-role", role);
        },
        "role",
      ),
    setState: (patch) => {
      const snapshot: Partial<RobotSimState> = { ...patch };
      dispatch(
        (c) => {
          const ext = c as ExtendedPhoneConsoleController;
          if (typeof ext.setState === "function") {
            ext.setState(snapshot);
            return;
          }
          if (snapshot.role !== undefined) {
            applyRoleToController(c, snapshot.role);
          }
          if (snapshot.sensitivity !== undefined) {
            replayDomClick(
              containerEl,
              `[data-sensitivity="${snapshot.sensitivity}"]`,
            );
          }
          if (snapshot.zoneId !== undefined) {
            c.setZone(snapshot.zoneId);
          }
          if (
            snapshot.standoffCm !== undefined &&
            Number.isFinite(snapshot.standoffCm)
          ) {
            const slider =
              containerEl?.querySelector<HTMLInputElement>(
                "#sup-standoff-slider",
              ) ??
              (typeof document !== "undefined"
                ? (document.getElementById(
                    "sup-standoff-slider",
                  ) as HTMLInputElement | null)
                : null);
            if (slider) {
              slider.value = String(Math.round(snapshot.standoffCm));
              slider.dispatchEvent(new Event("input", { bubbles: true }));
            }
          }
          if (snapshot.fireActive !== undefined) {
            c.syncExternalFireToggle(snapshot.fireActive);
          }
          if (snapshot.confidence !== undefined) {
            c.setLiveConfidence(snapshot.confidence);
          }
          if (
            snapshot.manualStop !== undefined &&
            c.getState().manualStop !== snapshot.manualStop
          ) {
            const estopBtn =
              containerEl?.querySelector<HTMLElement>("#cmd-estop-btn") ??
              (typeof document !== "undefined"
                ? document.getElementById("cmd-estop-btn")
                : null);
            if (estopBtn) {
              estopBtn.click();
            } else {
              c.sendQuery(
                snapshot.manualStop
                  ? "Trigger manual emergency stop"
                  : "Reset manual stop",
              );
            }
          }
        },
        () => {
          if (snapshot.zoneId !== undefined) {
            applyZoneFallback(snapshot.zoneId);
          }
          Object.assign(fallbackState, snapshot);
          if (snapshot.role !== undefined) {
            if (containerEl) containerEl.dataset.role = snapshot.role;
            syncPressedGroupByAttr(containerEl, "data-role", snapshot.role);
          }
          if (snapshot.sensitivity !== undefined) {
            syncPressedGroupByAttr(
              containerEl,
              "data-sensitivity",
              snapshot.sensitivity,
            );
          }
          if (snapshot.confidence !== undefined) {
            syncPreLoadConfidenceDom(
              containerEl,
              snapshot.confidence,
              fallbackState.fireActive,
            );
          }
        },
      );
    },
    sendQuery: (text) => dispatch((c) => c.sendQuery(text), undefined, undefined, true),
    onDeploymentFinished: () =>
      dispatch(
        (c) => c.onDeploymentFinished(),
        () => {
          fallbackState.status = "extinguished";
          fallbackState.fireActive = false;
          fallbackState.blanketLoaded = false;
          fallbackState.confidence = 0;
        },
      ),
    syncExternalFireToggle: (fireActive) =>
      dispatch(
        (c) => c.syncExternalFireToggle(fireActive),
        () => {
          fallbackState.fireActive = fireActive;
          if (fireActive) {
            if (!fallbackState.manualStop) fallbackState.status = "fire_detected";
            fallbackState.blanketLoaded = true;
            if (fallbackState.confidence <= 0) fallbackState.confidence = 96.4;
          } else {
            if (
              !fallbackState.manualStop &&
              fallbackState.status !== "extinguished"
            ) {
              fallbackState.status = "patrolling";
            }
            fallbackState.confidence = 0;
          }
        },
      ),
    setZone: (zoneId) =>
      dispatch((c) => c.setZone(zoneId), () => applyZoneFallback(zoneId), "zone"),
    setLiveConfidence: (pct) =>
      dispatch(
        (c) => c.setLiveConfidence(pct),
        () => {
          fallbackState.confidence = pct;
          syncPreLoadConfidenceDom(containerEl, pct, fallbackState.fireActive);
        },
        "conf",
      ),
    setLivePanTempC: (tempC, extinguished) => {
      if (!Number.isFinite(tempC)) return;
      dispatch(
        (c) => c.setLivePanTempC(tempC, extinguished),
        () => syncPreLoadPanTempDom(containerEl, tempC, extinguished),
        "temp",
      );
    },
    recordFalseAlarmRejected: (label, tempC, confidencePct) =>
      dispatch((c) => c.recordFalseAlarmRejected(label, tempC, confidencePct)),
    refreshAlertThumb() {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) inst.refreshAlertThumb();
      else pendingThumb = true;
    },
    setDetailsOpen: (open) =>
      dispatch(
        (c) => c.setDetailsOpen?.(open),
        () => {
          const detailsEl = containerEl?.querySelector<HTMLDetailsElement>(
            "#phone-details-disclosure",
          );
          if (detailsEl && detailsEl.open !== open) {
            detailsEl.open = open;
          }
        },
        "details",
      ),
    dispose: handle.dispose,
    destroy: handle.dispose,
  };
}

function mkSkel(width: string, mod = ""): HTMLSpanElement {
  const el = mk("span", mod ? `plz-sk plz-sk--${mod}` : "plz-sk");
  el.style.width = width;
  return el;
}

function mkSkelGroup(minH: string, ...kids: Node[]): HTMLSpanElement {
  const el = mk("span", "plz-sk-g", ...kids);
  el.style.minHeight = minH;
  return el;
}

function populateSpecOverviewPlaceholders(grid: HTMLElement) {
  if (typeof document === "undefined" || grid.childElementCount > 0) return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 6; i += 1) {
    const card = mk(
      "div",
      "spec-overview-card plz-sk-c",
      mkSkelGroup("1.1875rem", mkSkel("38%", "s")),
      mkSkelGroup("2.625rem", mkSkel("88%", "l"), mkSkel("56%", "l")),
      mkSkelGroup("2.5rem", mkSkel("94%"), mkSkel("64%")),
    );
    card.dataset.lazyPlaceholder = "true";
    card.setAttribute("aria-hidden", "true");
    frag.appendChild(card);
  }
  grid.appendChild(frag);
}

function populateSpecBomPlaceholders(bomBody: HTMLElement) {
  if (typeof document === "undefined" || bomBody.childElementCount > 0) return;
  // Matching 5-column placeholder rows keep <tfoot> anchored for 0 CLS
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 14; i += 1) {
    const tr = mk(
      "tr",
      "spec-bom-row plz-sk-r",
      mk("td", "spec-bom-index tabular", String(i + 1).padStart(2, "0")),
      mk("td", "spec-bom-name", mkSkelGroup("2.4rem", mkSkel("76%"), mkSkel("58%", "s"))),
      mk("td", "spec-bom-subsystem", mk("span", "plz-sk-chip")),
      mk("td", "spec-bom-spec", mkSkel("88%")),
      mk(
        "td",
        "spec-bom-mass tabular",
        mk(
          "div",
          "plz-sk-m",
          mkSkel("3.4rem"),
          mk("div", "plz-sk-ms", mk("span", "plz-sk-t"), mk("span", "plz-sk-pct")),
        ),
      ),
    );
    tr.dataset.lazyPlaceholder = "true";
    tr.setAttribute("aria-hidden", "true");
    frag.appendChild(tr);
  }
  bomBody.appendChild(frag);
}

function populateSpecMassBreakdownPlaceholder(bomSection: HTMLElement) {
  if (
    typeof document === "undefined" ||
    bomSection.querySelector(".bom-mass-breakdown")
  ) {
    return;
  }
  // Reserve the exact subsystem mass breakdown card footprint ABOVE .spec-table-wrap
  // (matching initSpecDrawer's insertBefore placement) for 0 CLS on mount.
  const groupGrid = mk("div", "plz-sk-bd-gr");
  for (let i = 0; i < 4; i += 1) {
    groupGrid.appendChild(
      mk("div", "plz-sk-bd-bt", mkSkel("56%", "s"), mkSkel("24%", "s")),
    );
  }
  const headInfo = mk(
    "div",
    "plz-sk-bd-i",
    mkSkel("10.5rem", "s"),
    mkSkel("14rem", "s"),
  );
  const breakdown = mk(
    "div",
    "bom-mass-breakdown plz-sk-bd",
    mk("div", "plz-sk-bd-h", headInfo, mkSkel("4.5rem", "s")),
    mk("div", "plz-sk-bd-tr"),
    groupGrid,
  );
  breakdown.dataset.lazyPlaceholder = "true";
  breakdown.setAttribute("aria-hidden", "true");
  const tableWrap = bomSection.querySelector<HTMLElement>(".spec-table-wrap");
  if (tableWrap) {
    bomSection.insertBefore(breakdown, tableWrap);
  } else {
    bomSection.appendChild(breakdown);
  }
}

function hasHigherPriorityModalOpen(): boolean {
  if (typeof document === "undefined") return false;
  const mediaModal = document.getElementById("media-modal");
  const shortcutsModal = document.getElementById("shortcuts-modal");
  return Boolean(
    (mediaModal && !mediaModal.hidden) ||
      (shortcutsModal && !shortcutsModal.hidden),
  );
}

export function createLazySpecDrawer(
  factory: () => Promise<SpecDrawerController>,
  drawerEl: HTMLElement | null,
  onFallbackClose?: () => void,
  onOpened?: () => void,
): LazySpecDrawerController {
  const overlayUi = createLazyOverlayUi(drawerEl, ".spec-drawer-panel");
  let pendingOpen = false;
  let pendingHighlightId: string | undefined;
  let pendingExportSel: "#btn-export-csv" | "#btn-export-glb" | null = null;
  let preLoadReturnFocusEl: HTMLElement | null = null;
  let preLoadAbort: AbortController | null = null;

  const resetPending = () => {
    pendingOpen = false;
    pendingHighlightId = undefined;
    pendingExportSel = null;
    preLoadReturnFocusEl = null;
  };

  const setSpecPlaceholders = (show: boolean, busy: boolean) => {
    if (!drawerEl) return;
    if (show) overlayUi.ensureStyles();
    for (const [sel, fill] of [
      ["#spec-overview-grid", populateSpecOverviewPlaceholders],
      ["#spec-bom-body", populateSpecBomPlaceholders],
      [".spec-bom-section", populateSpecMassBreakdownPlaceholder],
    ] as const) {
      const el = drawerEl.querySelector<HTMLElement>(sel);
      if (!el) continue;
      if (show) {
        fill(el);
        if (busy) el.setAttribute("aria-busy", "true");
        else el.removeAttribute("aria-busy");
      } else {
        el.removeAttribute("aria-busy");
        el.querySelectorAll("[data-lazy-placeholder='true']").forEach((n) => n.remove());
      }
    }
  };

  const detachCloseGuards = () => {
    preLoadAbort?.abort();
    preLoadAbort = null;
  };

  const blurUnsafeOrDrawerFocus = () => {
    if (typeof document === "undefined") return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      (drawerEl?.contains(active) || isUnsafeReturnFocus(active))
    ) {
      active.blur();
    }
  };

  const hideDrawerDom = () => {
    if (!drawerEl) return;
    drawerEl.classList.remove("is-open", "is-bars-ready");
    drawerEl.hidden = true;
    drawerEl.setAttribute("aria-hidden", "true");
  };

  const closeBeforeLoaded = () => {
    const returnEl = preLoadReturnFocusEl;
    resetPending();
    detachCloseGuards();
    handle.cancelPendingRetry();
    setSpecPlaceholders(false, false);
    overlayUi.setLoading(false);
    overlayUi.clearError();
    blurUnsafeOrDrawerFocus();
    hideDrawerDom();
    onFallbackClose?.();

    if (isSafePreLoadReturnFocus(returnEl, drawerEl)) {
      returnEl.focus({ preventScroll: true });
    } else {
      blurUnsafeOrDrawerFocus();
    }
  };

  const attachCloseGuards = () => {
    detachCloseGuards();
    if (!drawerEl || handle.isLoaded() || typeof AbortController === "undefined") {
      return;
    }
    preLoadAbort = new AbortController();
    const { signal } = preLoadAbort;

    drawerEl.addEventListener(
      "click",
      (e) => {
        if (handle.isLoaded()) return;
        const target = e.target as HTMLElement | null;
        if (!target || target.closest("[data-lazy-retry='true']")) return;
        const exportSel = target.closest("#btn-export-csv")
          ? "#btn-export-csv"
          : target.closest("#btn-export-glb")
            ? "#btn-export-glb"
            : null;
        if (exportSel) {
          e.preventDefault();
          e.stopPropagation();
          pendingExportSel = exportSel;
          void handle.ensureLoaded();
          return;
        }
        if (
          target === drawerEl ||
          target.classList.contains("spec-drawer-backdrop") ||
          target.id === "spec-drawer-backdrop" ||
          target.hasAttribute("data-close-specs") ||
          Boolean(target.closest("[data-close-specs], #spec-drawer-close"))
        ) {
          e.preventDefault();
          e.stopPropagation();
          closeBeforeLoaded();
        }
      },
      { capture: true, signal },
    );

    document.addEventListener(
      "keydown",
      (e) => {
        if (
          handle.isLoaded() ||
          !pendingOpen ||
          e.key !== "Escape" ||
          hasHigherPriorityModalOpen()
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        closeBeforeLoaded();
      },
      { signal },
    );
  };

  let prefetchHandle: AnticipatoryPrefetchHandle | null = null;

  const handle = createLazyLoader<SpecDrawerController>({
    containerEl: drawerEl,
    overlayUi,
    cssChunkHints: SPEC_DRAWER_CSS_HINTS,
    loadingStatus: "Loading full parts list and specifications…",
    loadingPill: "Loading specifications…",
    errorMessage: "Unable to load specifications.",
    load: async (isStale) => {
      if (isStale()) return null;
      const ctrl = await factory();
      if (isStale()) {
        safeDisposeInstance(ctrl);
        return null;
      }
      return ctrl;
    },
    shouldShowLoading: () => pendingOpen,
    shouldAbortRetry: () => !pendingOpen,
    onBeforeLoad: () => {
      if (pendingOpen) {
        overlayUi.ensureStyles();
        setSpecPlaceholders(true, true);
      }
    },
    onMounted: (ctrl) => {
      prefetchHandle?.markLoaded();
      detachCloseGuards();
      setSpecPlaceholders(false, false);
      if (!pendingOpen) return;

      const highlight = pendingHighlightId;
      const queuedExport = pendingExportSel;
      const savedReturnEl = preLoadReturnFocusEl;
      resetPending();

      if (
        typeof document !== "undefined" &&
        isSafePreLoadReturnFocus(savedReturnEl, drawerEl)
      ) {
        const active = document.activeElement;
        if (
          !active ||
          active === document.body ||
          active === document.documentElement ||
          drawerEl?.contains(active)
        ) {
          savedReturnEl.focus({ preventScroll: true });
        }
      }

      ctrl.open(highlight);
      onOpened?.();

      if (queuedExport && !handle.isDisposed()) {
        replayDomClick(drawerEl, queuedExport);
      }
    },
    onError: (retry, offline) => {
      if (pendingOpen) {
        setSpecPlaceholders(true, false);
        attachCloseGuards();
        const msg = offline
          ? "Offline. Reconnect and select Retry."
          : "Unable to load specifications.";
        overlayUi.setError(msg, retry, true);
      } else {
        detachCloseGuards();
        setSpecPlaceholders(false, false);
        overlayUi.setLoading(false);
      }
    },
    onDispose: () => {
      prefetchHandle?.dispose();
      prefetchHandle = null;
      resetPending();
      detachCloseGuards();
      setSpecPlaceholders(false, false);
    },
  });

  prefetchHandle = attachAnticipatoryPrefetch({
    chunkId: "spec-drawer",
    chapters: PREFETCH_WARM_CHAPTERS,
    triggerSelector: SPEC_PREFETCH_TRIGGER_SELECTOR,
    isSettled: () => handle.isDisposed() || handle.isLoaded() || handle.isPending(),
    onWarm: () => handle.ensureLoaded(),
  });

  return {
    ensureLoaded: handle.ensureLoaded,
    prefetch: () => prefetchHandle?.warmNow(),
    isLoaded: handle.isLoaded,
    open(highlightComponentId?: string) {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        overlayUi.clearError();
        inst.open(highlightComponentId);
        onOpened?.();
        return;
      }
      if (!pendingOpen) {
        const active =
          typeof document !== "undefined" &&
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        preLoadReturnFocusEl = isSafePreLoadReturnFocus(active, drawerEl)
          ? active
          : null;
      }
      pendingOpen = true;
      pendingHighlightId = highlightComponentId;
      if (drawerEl) {
        setSpecPlaceholders(true, true);
        drawerEl.hidden = false;
        drawerEl.setAttribute("aria-hidden", "false");
        drawerEl.classList.add("is-open");
        const closeBtn = drawerEl.querySelector<HTMLElement>("#spec-drawer-close");
        closeBtn?.focus({ preventScroll: true });
      }
      attachCloseGuards();
      void handle.ensureLoaded();
    },
    close() {
      const inst = handle.getInstance();
      if (!inst) {
        closeBeforeLoaded();
        return;
      }
      const wasOpen = inst.isOpen();
      resetPending();
      detachCloseGuards();
      overlayUi.setLoading(false);
      overlayUi.clearError();
      inst.close();
      if (!wasOpen) {
        blurUnsafeOrDrawerFocus();
        hideDrawerDom();
        onFallbackClose?.();
      }
    },
    isOpen() {
      const inst = handle.getInstance();
      return inst ? inst.isOpen() : pendingOpen || Boolean(drawerEl && !drawerEl.hidden);
    },
    dispose: handle.dispose,
    destroy: handle.dispose,
  };
}

const FILM_REPLAY_SELECTORS = [
  "#btn-film-play",
  "#btn-film-bar-play",
  "#btn-film-mute",
  "#btn-film-speed",
  "#btn-film-fullscreen",
  "#film-beat-1",
  "#film-beat-2",
  "#film-beat-3",
] as const;

export function createLazyActionFilmPlayer(
  options: ActionFilmPlayerOptions,
  containerEl: HTMLElement | null = options.overlay,
  loader?: () => Promise<ActionFilmPlayerController>,
): LazyActionFilmPlayerController {
  const hostEl = containerEl ?? options.overlay;
  const overlayUi = createLazyOverlayUi(hostEl, ".action-film-card");
  const queue = createActionQueue<ActionFilmPlayerController>();
  let desiredOpen = false;
  let pendingSeekSec: number | null | undefined;
  let pendingPaused = false;
  let captureAbort: AbortController | null = null;

  const detachCapture = () => {
    captureAbort?.abort();
    captureAbort = null;
  };

  const setFilmPlaceholder = (show: boolean) => {
    if (!hostEl || typeof document === "undefined") return;
    const frame = hostEl.querySelector<HTMLElement>(".action-film-frame");
    if (!frame) return;
    if (!show) {
      frame
        .querySelectorAll("[data-lazy-placeholder='true']")
        .forEach((n) => n.remove());
      frame.classList.remove("plz-rel");
      return;
    }
    overlayUi.ensureStyles();
    if (frame.querySelector("[data-lazy-placeholder='true']")) return;
    if (
      typeof window !== "undefined" &&
      typeof window.getComputedStyle === "function" &&
      window.getComputedStyle(frame).position === "static"
    ) {
      frame.classList.add("plz-rel");
    }
    const ph = mk(
      "div",
      "plz-film-ph",
      mk(
        "div",
        "plz-vision-frame",
        mk(
          "span",
          "plz-vision-lbl",
          mk("span", "plz-dot"),
          "Preparing cinema player…",
        ),
      ),
    );
    ph.dataset.lazyPlaceholder = "true";
    ph.setAttribute("aria-hidden", "true");
    frame.appendChild(ph);
  };

  const isOverlayHidden = () => !desiredOpen && Boolean(hostEl?.hidden);

  let prefetchHandle: AnticipatoryPrefetchHandle | null = null;

  const handle = createLazyLoader<ActionFilmPlayerController>({
    containerEl: hostEl,
    overlayUi,
    cssChunkHints: ACTION_FILM_CSS_HINTS,
    loadingStatus: "Loading AI action film player…",
    loadingPill: "Loading film player…",
    errorMessage: "Unable to load AI action film player.",
    load: async (isStale) => {
      if (isStale() || options.isDisposed()) return null;
      if (loader) {
        const ctrl = await loader();
        if (isStale() || options.isDisposed()) {
          safeDisposeInstance(ctrl);
          return null;
        }
        return ctrl;
      }
      const mod = await import("./actionFilmPlayer");
      if (isStale() || options.isDisposed()) return null;
      await waitForLazyStylesheets(ACTION_FILM_CSS_HINTS, isStale);
      if (isStale() || options.isDisposed()) return null;
      setFilmPlaceholder(false);
      return mod.createActionFilmPlayer(options);
    },
    shouldShowLoading: () => !isOverlayHidden(),
    shouldAbortRetry: () => isOverlayHidden(),
    onBeforeLoad: () => {
      if (!isOverlayHidden()) {
        overlayUi.ensureStyles();
        setFilmPlaceholder(true);
      }
    },
    onMounted: (ctrl) => {
      prefetchHandle?.markLoaded();
      detachCapture();
      setFilmPlaceholder(false);
      const shouldPauseAfterOpen = pendingPaused;
      pendingPaused = false;
      if (desiredOpen && !handle.isDisposed()) {
        const seek = pendingSeekSec;
        pendingSeekSec = undefined;
        ctrl.open(seek);
        if (shouldPauseAfterOpen && !handle.isDisposed()) {
          ctrl.pause();
        }
      } else {
        pendingSeekSec = undefined;
      }
      queue.flush(ctrl, handle.isDisposed);
    },
    onError: (retry, offline) => {
      setFilmPlaceholder(false);
      if (isOverlayHidden()) {
        overlayUi.setLoading(false);
        return;
      }
      const msg = offline
        ? "Offline. Reconnect and select Retry."
        : "Unable to load AI action film player.";
      overlayUi.setError(msg, retry);
    },
    onDispose: () => {
      prefetchHandle?.dispose();
      prefetchHandle = null;
      detachCapture();
      setFilmPlaceholder(false);
      desiredOpen = false;
      pendingSeekSec = undefined;
      pendingPaused = false;
      queue.clear();
    },
  });

  prefetchHandle = attachAnticipatoryPrefetch({
    chunkId: "action-film",
    chapters: ["in-action"] as const,
    triggerSelector: FILM_PREFETCH_TRIGGER_SELECTOR,
    isSettled: () =>
      handle.isDisposed() || handle.isLoaded() || handle.isPending(),
    onWarm: () => handle.ensureLoaded(),
  });

  if (hostEl && typeof AbortController !== "undefined") {
    captureAbort = new AbortController();
    hostEl.addEventListener(
      "click",
      (e) => {
        if (handle.isLoaded() || handle.isDisposed()) return;
        const target = e.target as HTMLElement | null;
        if (!target || target.closest("[data-lazy-retry='true']")) return;
        if (target.closest("[data-close-action-film], #btn-film-close")) {
          desiredOpen = false;
          pendingSeekSec = undefined;
          pendingPaused = false;
          handle.cancelPendingRetry();
          setFilmPlaceholder(false);
          overlayUi.setLoading(false);
          overlayUi.clearError();
          return;
        }
        for (const sel of FILM_REPLAY_SELECTORS) {
          const btn = target.closest<HTMLElement>(sel);
          if (btn && hostEl.contains(btn)) {
            e.stopPropagation();
            queue.push(() => replayDomClick(hostEl, sel));
            void handle.ensureLoaded();
            return;
          }
        }
      },
      { capture: true, signal: captureAbort.signal },
    );
  }

  return {
    ensureLoaded: handle.ensureLoaded,
    prefetch: () => prefetchHandle?.warmNow(),
    isLoaded: handle.isLoaded,
    open(seekSec?: number | null) {
      if (handle.isDisposed()) return;
      desiredOpen = true;
      pendingPaused = false;
      const inst = handle.getInstance();
      if (inst) {
        overlayUi.clearError();
        inst.open(seekSec);
        return;
      }
      overlayUi.ensureStyles();
      pendingSeekSec = seekSec;
      void handle.ensureLoaded();
    },
    close() {
      desiredOpen = false;
      pendingSeekSec = undefined;
      pendingPaused = false;
      queue.clear();
      const inst = handle.getInstance();
      if (inst) {
        inst.close();
        return;
      }
      handle.cancelPendingRetry();
      setFilmPlaceholder(false);
      overlayUi.setLoading(false);
      overlayUi.clearError();
      if (options.video && !options.video.paused) {
        options.video.pause();
      }
    },
    pause() {
      const inst = handle.getInstance();
      if (inst) {
        inst.pause();
        return;
      }
      if (desiredOpen) {
        pendingPaused = true;
      }
      if (options.video && !options.video.paused) {
        options.video.pause();
      }
    },
    stepTicker() {
      handle.getInstance()?.stepTicker();
    },
    handleKeydown(e, activeEl, canvasMount) {
      const inst = handle.getInstance();
      if (inst) {
        inst.handleKeydown(e, activeEl, canvasMount);
      }
    },
    dispose: handle.dispose,
    destroy: handle.dispose,
  };
}

const SIGNAL_VALID_BUS_IDS: ReadonlySet<string> = new Set<ActiveSignalBusId>([
  "power",
  "csi",
  "ultrasonic",
  "wifi",
  "estop",
  "pwm",
]);

const SIGNAL_FLOW_STEP_BUS_FALLBACK: Record<string, readonly ActiveSignalBusId[]> =
  {
    "camera-to-unoq": ["csi", "ultrasonic"],
    "unoq-to-phone": ["wifi"],
    "phone-to-arm": ["pwm"],
    "phone-to-actuators": ["pwm"],
    "power-and-estop": ["power", "estop"],
    "estop-power-loop": ["power", "estop"],
  };

function parsePreLoadSignalBuses(
  el: HTMLElement,
): readonly ActiveSignalBusId[] | null {
  const rawList = el.dataset.signalBuses ?? el.dataset.signalBus;
  if (rawList) {
    const out: ActiveSignalBusId[] = [];
    for (const part of rawList.split(/[,\s]+/)) {
      const id = part.trim().toLowerCase();
      if (
        SIGNAL_VALID_BUS_IDS.has(id) &&
        !out.includes(id as ActiveSignalBusId)
      ) {
        out.push(id as ActiveSignalBusId);
      }
    }
    if (out.length > 0) return out;
  }
  const flowId = el.dataset.flowId?.trim().toLowerCase();
  if (flowId && SIGNAL_FLOW_STEP_BUS_FALLBACK[flowId]) {
    return SIGNAL_FLOW_STEP_BUS_FALLBACK[flowId];
  }
  return null;
}

function samePreLoadBusTuple(
  a: readonly ActiveSignalBusId[] | null,
  b: readonly ActiveSignalBusId[] | null,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function createLazySignalFlowTelemetry(
  options: SignalFlowTelemetryOptions,
  containerEl?: HTMLElement | null,
  loader?: () => Promise<SignalFlowTelemetryController>,
): LazySignalFlowTelemetryController {
  const cardEl =
    containerEl ??
    options.dataFlowStepsEl?.closest<HTMLElement>("#data-flow-card, .data-flow-card") ??
    options.signalTelemetryLayer;
  const overlayUi = createLazyOverlayUi(cardEl, ".data-flow-card");
  const queue = createActionQueue<SignalFlowTelemetryController>();
  let captureAbort: AbortController | null = null;
  let pending3dHover: ActiveSignalBusId | null = null;
  let pendingPinnedBuses: readonly ActiveSignalBusId[] | null = null;
  let pendingClickSeq = 0;

  const detachCapture = () => {
    captureAbort?.abort();
    captureAbort = null;
  };

  const syncPreLoadBusDom = (pinned: readonly ActiveSignalBusId[] | null) => {
    if (typeof document === "undefined") return;
    const pinnedList = pinned ?? [];
    const legendContainer = document.getElementById("signal-legend");
    const legendEls = legendContainer
      ? legendContainer.querySelectorAll<HTMLElement>(
          ".signal-legend-item[data-signal-bus]",
        )
      : cardEl?.querySelectorAll<HTMLElement>(
          ".signal-legend-item[data-signal-bus]",
        );
    legendEls?.forEach((el) => {
      const bus = el.dataset.signalBus as ActiveSignalBusId | undefined;
      const active = Boolean(bus && pinnedList.includes(bus));
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const stepHost = options.dataFlowStepsEl ?? cardEl;
    stepHost?.querySelectorAll<HTMLElement>(".data-flow-step").forEach((el) => {
      const stepBuses = parsePreLoadSignalBuses(el);
      const isPinned =
        Boolean(stepBuses && stepBuses.length > 0) &&
        samePreLoadBusTuple(pinned, stepBuses);
      const isActive =
        Boolean(stepBuses && stepBuses.length > 0) &&
        pinnedList.length > 0 &&
        stepBuses!.some((b) => pinnedList.includes(b));
      el.classList.toggle("is-active", isActive);
      el.setAttribute("aria-pressed", isPinned ? "true" : "false");
    });
  };

  const isContainerVisible = () =>
    Boolean(cardEl && !cardEl.hidden && cardEl.getAttribute("aria-hidden") !== "true");

  let prefetchHandle: AnticipatoryPrefetchHandle | null = null;

  const handle = createLazyLoader<SignalFlowTelemetryController>({
    containerEl: cardEl,
    overlayUi,
    cssChunkHints: SIGNAL_FLOW_CSS_HINTS,
    loadingStatus: "Loading signal flow telemetry…",
    loadingPill: "",
    errorMessage: "Unable to load signal flow telemetry.",
    load: async (isStale) => {
      if (isStale() || options.isDisposed()) return null;
      if (loader) {
        const ctrl = await loader();
        if (isStale() || options.isDisposed()) {
          safeDisposeInstance(ctrl);
          return null;
        }
        return ctrl;
      }
      const mod = await import("./signalFlowTelemetry");
      if (isStale() || options.isDisposed()) return null;
      await waitForLazyStylesheets(SIGNAL_FLOW_CSS_HINTS, isStale);
      if (isStale() || options.isDisposed()) return null;
      return mod.createSignalFlowTelemetryController(options);
    },
    shouldShowLoading: () => isContainerVisible(),
    shouldAbortRetry: () => !isContainerVisible(),
    onMounted: (ctrl) => {
      prefetchHandle?.markLoaded();
      detachCapture();
      pending3dHover = null;
      pendingPinnedBuses = null;
      queue.flush(ctrl, handle.isDisposed);
    },
    onError: (retry, offline) => {
      if (!isContainerVisible()) {
        overlayUi.setLoading(false);
        return;
      }
      const msg = offline
        ? "Offline. Reconnect and select Retry."
        : "Unable to load signal flow telemetry.";
      overlayUi.setError(msg, retry);
    },
    onDispose: () => {
      prefetchHandle?.dispose();
      prefetchHandle = null;
      detachCapture();
      pending3dHover = null;
      pendingPinnedBuses = null;
      pendingClickSeq = 0;
      queue.clear();
    },
  });

  prefetchHandle = attachAnticipatoryPrefetch({
    chunkId: "signal-telemetry",
    chapters: ["what-is-pyro", "how-built"] as const,
    triggerSelector: SIGNAL_PREFETCH_TRIGGER_SELECTOR,
    isSettled: () =>
      handle.isDisposed() || handle.isLoaded() || handle.isPending(),
    onWarm: () => handle.ensureLoaded(),
  });

  if (typeof document !== "undefined" && typeof AbortController !== "undefined") {
    const captureRoots = new Set<HTMLElement>();
    if (cardEl) captureRoots.add(cardEl);
    if (options.dataFlowStepsEl) captureRoots.add(options.dataFlowStepsEl);
    const legendEl = document.getElementById("signal-legend");
    if (legendEl) captureRoots.add(legendEl);

    if (captureRoots.size > 0) {
      captureAbort = new AbortController();
      const { signal } = captureAbort;
      const handlePreLoadSignalClick = (e: Event) => {
        if (handle.isLoaded() || handle.isDisposed()) return;
        const target = e.target as HTMLElement | null;
        if (!target || target.closest("[data-lazy-retry='true']")) return;
        const legendBtn = target.closest<HTMLElement>(
          ".signal-legend-item[data-signal-bus]",
        );
        const stepBtn = legendBtn
          ? null
          : target.closest<HTMLElement>(".data-flow-step");
        const clickedEl = legendBtn ?? stepBtn;
        if (!clickedEl) return;
        const buses = parsePreLoadSignalBuses(clickedEl);
        if (!buses || buses.length === 0) return;

        e.stopPropagation();
        pendingPinnedBuses = samePreLoadBusTuple(pendingPinnedBuses, buses)
          ? null
          : buses;
        syncPreLoadBusDom(pendingPinnedBuses);
        queue.push(() => {
          if (
            clickedEl.isConnected &&
            !("disabled" in clickedEl && (clickedEl as HTMLButtonElement).disabled)
          ) {
            clickedEl.click();
          }
        });
        void handle.ensureLoaded();
      };

      for (const root of captureRoots) {
        let containedByAnother = false;
        for (const other of captureRoots) {
          if (other !== root && other.contains(root)) {
            containedByAnother = true;
            break;
          }
        }
        if (!containedByAnother) {
          root.addEventListener("click", handlePreLoadSignalClick, {
            capture: true,
            signal,
          });
        }
      }
    }
  }

  const dispatch = (
    fn: (ctrl: SignalFlowTelemetryController) => void,
    key?: string,
    eager = false,
  ) => {
    if (handle.isDisposed()) return;
    const inst = handle.getInstance();
    if (inst) {
      fn(inst);
      return;
    }
    queue.push(fn, key);
    if (eager) void handle.ensureLoaded();
  };

  return {
    ensureLoaded: handle.ensureLoaded,
    prefetch: () => prefetchHandle?.warmNow(),
    isLoaded: handle.isLoaded,
    updateChips: () => {
      handle.getInstance()?.updateChips();
    },
    applyHighlight: () => dispatch((c) => c.applyHighlight(), "apply"),
    clearHighlight: () => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.clearHighlight();
        return;
      }
      pending3dHover = null;
      pendingPinnedBuses = null;
      syncPreLoadBusDom(null);
      queue.clear();
      queue.push((c) => c.clearHighlight());
    },
    on3dHover: (bus) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.on3dHover(bus);
        return;
      }
      pending3dHover =
        bus && SIGNAL_VALID_BUS_IDS.has(bus) ? bus : null;
      queue.push((c) => c.on3dHover(bus), "hover");
    },
    on3dClick: (bus) => {
      if (handle.isDisposed()) return;
      const inst = handle.getInstance();
      if (inst) {
        inst.on3dClick(bus);
        return;
      }
      pendingClickSeq += 1;
      if (bus && SIGNAL_VALID_BUS_IDS.has(bus)) {
        const busTuple: readonly ActiveSignalBusId[] = [bus];
        if (samePreLoadBusTuple(pendingPinnedBuses, busTuple)) {
          pendingPinnedBuses = null;
          if (pending3dHover === bus) pending3dHover = null;
        } else {
          pendingPinnedBuses = busTuple;
        }
      } else {
        pendingPinnedBuses = null;
        pending3dHover = null;
      }
      syncPreLoadBusDom(pendingPinnedBuses);
      queue.push((c) => c.on3dClick(bus));
      void handle.ensureLoaded();
    },
    hasPinnedBus: () => {
      const inst = handle.getInstance();
      return inst
        ? inst.hasPinnedBus()
        : Boolean(pendingPinnedBuses && pendingPinnedBuses.length > 0);
    },
    getClickSeq: () => {
      const inst = handle.getInstance();
      return inst ? Math.max(inst.getClickSeq(), pendingClickSeq) : pendingClickSeq;
    },
    getEffectiveBuses: (): readonly ActiveSignalBusId[] | null => {
      const inst = handle.getInstance();
      if (inst) return inst.getEffectiveBuses();
      if (pending3dHover) return [pending3dHover];
      return pendingPinnedBuses;
    },
    clearSizeCache: () => {
      handle.getInstance()?.clearSizeCache();
    },
    dispose: handle.dispose,
    destroy: handle.dispose,
  };
}

function setLazyModalInert(el: HTMLElement | null, inert: boolean): void {
  if (!el) return;
  if ("inert" in el) {
    (el as HTMLElement & { inert: boolean }).inert = inert;
  }
  if (inert) {
    el.setAttribute("inert", "");
  } else {
    el.removeAttribute("inert");
  }
}

export function createLazySiteModals(
  options: SiteModalsOptions,
  loader?: () => Promise<SiteModalsController>,
): LazySiteModalsController {
  const mediaOverlayUi = createLazyOverlayUi(
    options.mediaModal,
    ".media-modal-card",
  );
  const shortcutsOverlayUi = createLazyOverlayUi(
    options.shortcutsModal,
    ".shortcuts-modal-card",
  );

  let pendingModal: "media" | "shortcuts" | null = null;
  let pendingTrigger: HTMLElement | null = null;
  let pendingMediaActionSel: string | null = null;
  let preLoadReturnFocusEl: HTMLElement | null = null;
  let preLoadAbort: AbortController | null = null;

  const getActiveOverlayUi = (): LazyOverlayUi =>
    pendingModal === "shortcuts" ? shortcutsOverlayUi : mediaOverlayUi;

  const getActiveModalEl = (): HTMLElement | null =>
    pendingModal === "shortcuts"
      ? options.shortcutsModal
      : pendingModal === "media"
        ? options.mediaModal
        : null;

  const detachCloseGuards = () => {
    preLoadAbort?.abort();
    preLoadAbort = null;
  };

  const hideModalDom = (el: HTMLElement | null) => {
    if (!el) return;
    el.classList.remove("is-open");
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    setLazyModalInert(el, true);
  };

  const closeBeforeLoaded = (kind?: "media" | "shortcuts") => {
    if (kind && pendingModal && pendingModal !== kind) return;
    const targetEl =
      kind === "media"
        ? options.mediaModal
        : kind === "shortcuts"
          ? options.shortcutsModal
          : getActiveModalEl();
    const returnEl = preLoadReturnFocusEl;
    pendingModal = null;
    pendingTrigger = null;
    pendingMediaActionSel = null;
    preLoadReturnFocusEl = null;
    detachCloseGuards();
    handle.cancelPendingRetry();
    mediaOverlayUi.setLoading(false);
    mediaOverlayUi.clearError();
    shortcutsOverlayUi.setLoading(false);
    shortcutsOverlayUi.clearError();

    if (typeof document !== "undefined") {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (targetEl?.contains(active) || isUnsafeReturnFocus(active))
      ) {
        active.blur();
      }
    }
    hideModalDom(targetEl);
    options.onVisibilityChange();

    if (isSafePreLoadReturnFocus(returnEl, targetEl)) {
      returnEl.focus({ preventScroll: true });
    }
  };

  const attachCloseGuards = (kind: "media" | "shortcuts") => {
    detachCloseGuards();
    const modalEl =
      kind === "media" ? options.mediaModal : options.shortcutsModal;
    if (!modalEl || handle.isLoaded() || typeof AbortController === "undefined") {
      return;
    }
    preLoadAbort = new AbortController();
    const { signal } = preLoadAbort;

    modalEl.addEventListener(
      "click",
      (e) => {
        if (handle.isLoaded()) return;
        const target = e.target as HTMLElement | null;
        if (!target || target.closest("[data-lazy-retry='true']")) return;
        const isClose =
          target === modalEl ||
          target.hasAttribute("data-close-media") ||
          target.hasAttribute("data-close-shortcuts") ||
          Boolean(
            target.closest(
              "[data-close-media], [data-close-shortcuts], #media-modal-close, #shortcuts-close",
            ),
          );
        if (isClose) {
          e.preventDefault();
          e.stopPropagation();
          closeBeforeLoaded(kind);
          return;
        }
        if (kind === "media") {
          const previewBtn = target.closest<HTMLElement>("#btn-media-preview-3d");
          if (previewBtn && modalEl.contains(previewBtn)) {
            e.preventDefault();
            e.stopPropagation();
            pendingMediaActionSel = "#btn-media-preview-3d";
            void handle.ensureLoaded();
            return;
          }
          const photoCard = target.closest<HTMLElement>(
            ".media-photo-card[data-inspect-part]",
          );
          const partId = photoCard?.dataset.inspectPart;
          if (photoCard && partId && modalEl.contains(photoCard)) {
            e.preventDefault();
            e.stopPropagation();
            pendingMediaActionSel = `.media-photo-card[data-inspect-part="${partId}"]`;
            void handle.ensureLoaded();
            return;
          }
        }
      },
      { capture: true, signal },
    );

    document.addEventListener(
      "keydown",
      (e) => {
        if (handle.isLoaded() || pendingModal !== kind || e.key !== "Escape") {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        closeBeforeLoaded(kind);
      },
      { signal },
    );
  };

  // Delegate overlay feedback to whichever modal is currently open
  const delegatedOverlayUi: LazyOverlayUi = {
    ensureStyles: () => getActiveOverlayUi().ensureStyles(),
    isLoading: () =>
      mediaOverlayUi.isLoading() || shortcutsOverlayUi.isLoading(),
    setLoading: (loading, status, pill) => {
      if (!loading) {
        mediaOverlayUi.setLoading(false);
        shortcutsOverlayUi.setLoading(false);
        return;
      }
      if (pendingModal) {
        getActiveOverlayUi().setLoading(true, status, pill);
      }
    },
    updateLoadingMessage: (status, pill) => {
      if (pendingModal) {
        getActiveOverlayUi().updateLoadingMessage(status, pill);
      }
    },
    setError: (msg, onRetry, focusRetry) => {
      if (pendingModal) {
        getActiveOverlayUi().setError(msg, onRetry, focusRetry);
      }
    },
    clearError: () => {
      mediaOverlayUi.clearError();
      shortcutsOverlayUi.clearError();
    },
    dispose: () => {
      mediaOverlayUi.dispose();
      shortcutsOverlayUi.dispose();
    },
  };

  let prefetchHandle: AnticipatoryPrefetchHandle | null = null;

  const handle = createLazyLoader<SiteModalsController>({
    containerEl: options.mediaModal ?? options.shortcutsModal,
    overlayUi: delegatedOverlayUi,
    cssChunkHints: SITE_MODALS_CSS_HINTS,
    loadingStatus: "Loading dialog controls…",
    loadingPill: "Loading dialog…",
    errorMessage: "Unable to load dialog module.",
    load: async (isStale) => {
      if (isStale()) return null;
      if (loader) {
        const ctrl = await loader();
        if (isStale()) {
          safeDisposeInstance(ctrl);
          return null;
        }
        return ctrl;
      }
      const mod = await import("./siteModals");
      if (isStale()) return null;
      await waitForLazyStylesheets(SITE_MODALS_CSS_HINTS, isStale);
      if (isStale()) return null;
      return mod.createSiteModalsController(options);
    },
    shouldShowLoading: () => pendingModal !== null,
    shouldAbortRetry: () => pendingModal === null,
    onMounted: (ctrl) => {
      prefetchHandle?.markLoaded();
      detachCloseGuards();
      const target = pendingModal;
      const effectiveTrigger = pendingTrigger ?? preLoadReturnFocusEl;
      const queuedActionSel = pendingMediaActionSel;
      pendingModal = null;
      pendingTrigger = null;
      pendingMediaActionSel = null;
      preLoadReturnFocusEl = null;
      if (target === "media") {
        ctrl.openMedia(effectiveTrigger);
        if (queuedActionSel && !handle.isDisposed()) {
          replayDomClick(options.mediaModal, queuedActionSel);
        }
      } else if (target === "shortcuts") {
        ctrl.openShortcuts(effectiveTrigger);
      }
    },
    onError: (retry, offline) => {
      if (!pendingModal) {
        detachCloseGuards();
        delegatedOverlayUi.setLoading(false);
        return;
      }
      attachCloseGuards(pendingModal);
      const msg = offline
        ? "Offline. Reconnect and select Retry."
        : "Unable to load dialog module.";
      delegatedOverlayUi.setError(msg, retry, true);
    },
    onDispose: () => {
      prefetchHandle?.dispose();
      prefetchHandle = null;
      pendingModal = null;
      pendingTrigger = null;
      pendingMediaActionSel = null;
      preLoadReturnFocusEl = null;
      detachCloseGuards();
    },
  });

  prefetchHandle = attachAnticipatoryPrefetch({
    chunkId: "site-modals",
    chapters: ["why-pyro"] as const,
    triggerSelector: MODALS_PREFETCH_TRIGGER_SELECTOR,
    isSettled: () =>
      handle.isDisposed() || handle.isLoaded() || handle.isPending(),
    onWarm: () => handle.ensureLoaded(),
  });

  const openModalKind = (
    kind: "media" | "shortcuts",
    trigger?: HTMLElement | null,
  ) => {
    if (handle.isDisposed()) return;
    const inst = handle.getInstance();
    if (inst) {
      delegatedOverlayUi.clearError();
      if (kind === "media") inst.openMedia(trigger);
      else inst.openShortcuts(trigger);
      return;
    }

    const otherEl =
      kind === "media" ? options.shortcutsModal : options.mediaModal;
    if (otherEl && !otherEl.hidden) {
      hideModalDom(otherEl);
    }

    const modalEl =
      kind === "media" ? options.mediaModal : options.shortcutsModal;
    const closeBtn =
      kind === "media" ? options.mediaModalClose : options.shortcutsClose;

    const fallbackActive =
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const candidateReturn = trigger ?? fallbackActive;
    preLoadReturnFocusEl = isSafePreLoadReturnFocus(candidateReturn, modalEl)
      ? candidateReturn
      : null;

    pendingModal = kind;
    pendingTrigger = trigger ?? null;
    // Inject zero-specificity :where(...) modal shell geometry BEFORE unhiding so
    // cold-opening before lazy site-modals.css arrives never shifts layout (0.000 CLS).
    delegatedOverlayUi.ensureStyles();
    options.onBeforeOpen();
    if (modalEl) {
      modalEl.hidden = false;
      modalEl.setAttribute("aria-hidden", "false");
      setLazyModalInert(modalEl, false);
      modalEl.classList.add("is-open");
      closeBtn?.focus({ preventScroll: true });
    }
    options.onVisibilityChange();
    attachCloseGuards(kind);
    void handle.ensureLoaded();
  };

  return {
    ensureLoaded: handle.ensureLoaded,
    prefetch: () => prefetchHandle?.warmNow(),
    isLoaded: handle.isLoaded,
    openMedia: (trigger) => openModalKind("media", trigger),
    closeMedia: () => {
      const inst = handle.getInstance();
      if (inst) {
        pendingModal = null;
        pendingTrigger = null;
        detachCloseGuards();
        mediaOverlayUi.setLoading(false);
        mediaOverlayUi.clearError();
        inst.closeMedia();
      } else {
        closeBeforeLoaded("media");
      }
    },
    openShortcuts: (trigger) => openModalKind("shortcuts", trigger),
    closeShortcuts: () => {
      const inst = handle.getInstance();
      if (inst) {
        pendingModal = null;
        pendingTrigger = null;
        detachCloseGuards();
        shortcutsOverlayUi.setLoading(false);
        shortcutsOverlayUi.clearError();
        inst.closeShortcuts();
      } else {
        closeBeforeLoaded("shortcuts");
      }
    },
    isMediaOpen: () => {
      const inst = handle.getInstance();
      return inst
        ? inst.isMediaOpen()
        : pendingModal === "media" || Boolean(options.mediaModal && !options.mediaModal.hidden);
    },
    isShortcutsOpen: () => {
      const inst = handle.getInstance();
      return inst
        ? inst.isShortcutsOpen()
        : pendingModal === "shortcuts" ||
            Boolean(options.shortcutsModal && !options.shortcutsModal.hidden);
    },
    dispose: handle.dispose,
    destroy: handle.dispose,
  };
}

function canUseDesktopFineCursor(): boolean {
  if (typeof window === "undefined") return false;
  if (
    typeof window.innerWidth === "number" &&
    window.innerWidth > 0 &&
    window.innerWidth < MOBILE_PREFETCH_BREAKPOINT_PX
  ) {
    return false;
  }
  if (typeof window.matchMedia !== "function") return true;
  try {
    return (
      window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
      !window.matchMedia("(pointer: coarse)").matches &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  } catch {
    return false;
  }
}

export function createLazyLuxuryCursor(
  options: LazyLuxuryCursorOptions = {},
  loader?: () => Promise<LuxuryCursorController>,
): LazyLuxuryCursorController {
  const canEnable = options.canEnable ?? canUseDesktopFineCursor;
  const heroBootGuardMs = Math.max(
    0,
    options.heroBootGuardMs ?? HERO_BOOT_GUARD_MS,
  );
  const bootMs = getNowMs();
  const shared = acquireSharedPrefetchOrchestrator();

  let instance: LuxuryCursorController | null = null;
  let loadPromise: Promise<LuxuryCursorController | null> | null = null;
  let disposed = false;
  let loadGen = 0;
  let pendingHoverActive = false;
  let pendingHoverLabel = "";
  let pointerAbort: AbortController | null = null;
  let idleHandle: IdleHandle | null = null;
  let bootGuardTimerId: ReturnType<typeof setTimeout> | null = null;
  let onlineAbort: AbortController | null = null;

  const clearScheduled = () => {
    if (bootGuardTimerId !== null) {
      clearTimeout(bootGuardTimerId);
      bootGuardTimerId = null;
    }
    idleHandle?.cancel();
    idleHandle = null;
  };

  const detachPointerListeners = () => {
    pointerAbort?.abort();
    pointerAbort = null;
  };

  const detachOnlineRecovery = () => {
    onlineAbort?.abort();
    onlineAbort = null;
  };

  const ensureLoaded = (): Promise<LuxuryCursorController | null> => {
    if (disposed || !canEnable()) return Promise.resolve(null);
    if (instance) return Promise.resolve(instance);
    if (loadPromise) return loadPromise;

    clearScheduled();
    detachPointerListeners();
    detachOnlineRecovery();
    loadGen += 1;
    const gen = loadGen;
    const isStale = () => disposed || gen !== loadGen || !canEnable();

    const p = (async (): Promise<LuxuryCursorController | null> => {
      try {
        const ctrl = loader
          ? await loader()
          : await import("../ui/luxuryCursor").then((mod) =>
              mod.createLuxuryCursor(options),
            );
        if (isStale()) {
          safeDisposeInstance(ctrl);
          return null;
        }
        instance = ctrl;
        shared.orchestrator.markWarmed("luxury-cursor");
        if (pendingHoverActive || pendingHoverLabel) {
          ctrl.setInteractiveHover(pendingHoverActive, pendingHoverLabel);
        }
        return ctrl;
      } catch {
        // Silent graceful degradation: never render an error banner or shift layout
        // for a decorative desktop hairline cursor; allow clean recovery once online.
        if (
          !disposed &&
          typeof window !== "undefined" &&
          typeof AbortController !== "undefined"
        ) {
          onlineAbort = new AbortController();
          window.addEventListener(
            "online",
            () => {
              detachOnlineRecovery();
              if (!disposed && !instance && !loadPromise && canEnable()) {
                attachDesktopPointerTrigger();
              }
            },
            { once: true, signal: onlineAbort.signal },
          );
        }
        return null;
      }
    })().finally(() => {
      if (loadPromise === p) {
        loadPromise = null;
      }
    });

    return (loadPromise = p);
  };

  const scheduleAfterHeroBoot = () => {
    if (disposed || instance || loadPromise || !canEnable()) return;
    if (bootGuardTimerId !== null || idleHandle !== null) return;
    const remainingMs = Math.max(0, heroBootGuardMs - (getNowMs() - bootMs));
    const triggerIdle = () => {
      if (disposed || instance || loadPromise || !canEnable()) return;
      idleHandle = scheduleIdleTask(
        () => {
          idleHandle = null;
          if (!disposed && !instance && !loadPromise && canEnable()) {
            void ensureLoaded();
          }
        },
        IDLE_INTERACTIVE_TIMEOUT_MS,
        80,
      );
    };
    if (remainingMs > 0) {
      bootGuardTimerId = setTimeout(() => {
        bootGuardTimerId = null;
        triggerIdle();
      }, remainingMs);
    } else {
      triggerIdle();
    }
  };

  const attachDesktopPointerTrigger = () => {
    if (
      disposed ||
      instance ||
      loadPromise ||
      pointerAbort !== null ||
      typeof window === "undefined" ||
      typeof AbortController === "undefined" ||
      !canEnable()
    ) {
      return;
    }
    // Load strictly on genuine desktop pointer movement after Hero boot guard (never on
    // an eager boot timer), so Lighthouse Hero boot incurs 0 bytes and 0 ms TBT.
    pointerAbort = new AbortController();
    window.addEventListener(
      "pointermove",
      (e) => {
        if (disposed || instance || loadPromise) {
          detachPointerListeners();
          return;
        }
        if (e.pointerType === "touch" || !canEnable()) return;
        detachPointerListeners();
        scheduleAfterHeroBoot();
      },
      { passive: true, signal: pointerAbort.signal },
    );
  };

  attachDesktopPointerTrigger();

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    loadGen += 1;
    loadPromise = null;
    pendingHoverActive = false;
    pendingHoverLabel = "";
    clearScheduled();
    detachPointerListeners();
    detachOnlineRecovery();
    shared.release();
    const inst = instance;
    instance = null;
    safeDisposeInstance(inst);
  };

  return {
    ensureLoaded,
    prefetch: () => {
      if (
        disposed ||
        instance ||
        loadPromise ||
        !canEnable() ||
        shouldSkipBackgroundPrefetch()
      ) {
        return;
      }
      shared.orchestrator.enqueue("luxury-cursor", {
        priority: "normal",
        customTask: () => ensureLoaded(),
      });
    },
    isLoaded: () => instance !== null,
    setInteractiveHover(active: boolean, label = "") {
      if (disposed) return;
      pendingHoverActive = active;
      pendingHoverLabel = active ? label : "";
      if (instance) {
        instance.setInteractiveHover(active, label);
      } else if (active && canEnable()) {
        void ensureLoaded();
      }
    },
    isEnabled: () => instance?.isEnabled() ?? false,
    dispose,
    destroy: dispose,
  };
}



