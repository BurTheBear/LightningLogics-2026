import "../styles/site-modals.css";
import {
  deferVideoElement,
  ensureVideoSourceLoaded,
  UNSAFE_RETURN_FOCUS_SELECTOR,
} from "./uiChrome";

export interface SiteModalsOptions {
  signal: AbortSignal;
  mediaModal: HTMLElement | null;
  mediaModalClose: HTMLButtonElement | null;
  btnMediaPreview3d: HTMLButtonElement | null;
  mediaVideo: HTMLVideoElement | null;
  mediaVideoSource: HTMLSourceElement | null;
  mediaVideoFallback: HTMLElement | null;
  mediaVideoUrl: string;
  shortcutsModal: HTMLElement | null;
  shortcutsClose: HTMLButtonElement | null;
  onBeforeOpen: () => void;
  onVisibilityChange: () => void;
  onInspectPart: (partId: string) => void;
  onPreview3d: () => void;
}

export interface SiteModalsController {
  openMedia: (trigger?: HTMLElement | null) => void;
  closeMedia: () => void;
  openShortcuts: (trigger?: HTMLElement | null) => void;
  closeShortcuts: () => void;
  isMediaOpen: () => boolean;
  isShortcutsOpen: () => boolean;
  dispose: () => void;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "video[controls]",
  "audio[controls]",
  "summary",
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

const UNSAFE_MODAL_RETURN_FOCUS_SELECTOR = `${UNSAFE_RETURN_FOCUS_SELECTOR}, .callout-anchor, [data-part-id]`;

const OVERLAY_CONTAINER_SELECTOR =
  "#media-modal, #shortcuts-modal, #spec-drawer, #mobile-nav-sheet";

interface MediaGalleryPhaseDef {
  readonly index: number;
  readonly fallbackSeekSec: number;
  readonly startRatio: number;
  readonly timeLabel: string;
  readonly tagLabel: string;
  readonly partId: string;
  readonly title: string;
  readonly description: string;
  readonly inspectLabel: string;
  readonly tooltip: string;
  readonly imageAlt: string;
}

const KITCHEN_SEQUENCE_SUMMARY =
  "Approach → Fire lock >20% → AEGIS-DRAG pass (0.25\u00A0ft) → Smothered";
const MEDIA_FALLBACK_DURATION_SEC = 12;
const MEDIA_PHASE_TOLERANCE_SEC = 0.12;
const MEDIA_MODAL_SUBTITLE = `4-beat scroll-triggered kitchen sequence: ${KITCHEN_SEQUENCE_SUMMARY}.`;
const SHORTCUTS_MODAL_SUBTITLE = `Controls for 3D disassembly and the 4-beat kitchen sequence (${KITCHEN_SEQUENCE_SUMMARY}). Open Talk to Pyro or Connect your Pyro from the top bar.`;
const MEDIA_VIDEO_ARIA_LABEL =
  "PyroBot 4WD 4-beat kitchen sequence film: Approach, Fire lock >20% local detection on Logitech C925e, passive AEGIS-DRAG yellow 14×14-inch fiberglass blanket stop at exact 0.25 ft (7.62 cm) camera-to-fire so the front yellow blanket covers the fire directly with 0 arm motors, and Smothered seal with instant Emergency Stop override";
const MEDIA_MODAL_FALLBACK_DESCRIPTION = `Preview the 4-beat scroll-triggered kitchen sequence (${KITCHEN_SEQUENCE_SUMMARY}) with instant Emergency Stop override, or continue to Talk to Pyro and Connect your Pyro.`;
const MEDIA_VIDEO_TRANSCRIPT_SUMMARY =
  "Visual summary (silent 12\u00A0s film): 0:00 Approach & local Fire lock >20% on elevated Logitech C925e mast; 0:05 autonomous 4WD AEGIS-DRAG pass to exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire so the front yellow passive 14×14″ fiberglass blanket covers the fire directly with 0 arm motors while instant E-stop stays live; 0:09 Smothered dry with zero water. Continue on Talk to Pyro for safety Q&A or Connect your Pyro for live rover controls.";

const MEDIA_GALLERY_PHASES: readonly MediaGalleryPhaseDef[] = [
  {
    index: 0,
    fallbackSeekSec: 0,
    startRatio: 0 / MEDIA_FALLBACK_DURATION_SEC,
    timeLabel: "0:00",
    tagLabel: "1 Approach & >20%",
    partId: "ai-camera",
    title: "Approach → Fire lock >20%",
    description:
      "Pyro tracks the flame via elevated Logitech C925e vision and fixed HC-SR04, locking active 4WD tank-pivot pursuit >20% locally.",
    inspectLabel: "Inspect Logitech C925e in 3D",
    tooltip:
      "0:00 — Approach → Fire lock >20% on local UNO Q YOLO26n vision",
    imageAlt:
      "PyroBot 4WD approaching the cooktop and locking onto a pan fire above 20% local confidence via Logitech C925e",
  },
  {
    index: 1,
    fallbackSeekSec: 5,
    startRatio: 5 / MEDIA_FALLBACK_DURATION_SEC,
    timeLabel: "0:05",
    tagLabel: "2 AEGIS-DRAG pass",
    partId: "fire-blanket",
    title: "AEGIS-DRAG pass (0.25\u00A0ft)",
    description:
      "Above 20% confidence, active 4WD tank-pivot turning and pursuit stop at exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire so the front yellow passive 14×14″ blanket covers the fire directly (0 arm motors)—instant E-stop stays ready.",
    inspectLabel: "Inspect AEGIS-DRAG in 3D",
    tooltip:
      "0:05 — Passive AEGIS-DRAG floor-dragging 14×14″ fiberglass blanket pass (0 arm motors)",
    imageAlt:
      "PyroBot 4WD executing its passive AEGIS-DRAG floor-dragging 14×14-inch fiberglass fire blanket pass with 0 arm motors",
  },
  {
    index: 2,
    fallbackSeekSec: 9,
    startRatio: 9 / MEDIA_FALLBACK_DURATION_SEC,
    timeLabel: "0:09",
    tagLabel: "3 Smothered",
    partId: "upper-deck",
    title: "Smothered",
    description:
      "Pre-spread 14×14″ dry woven fiberglass seals oxygen cleanly with zero water while hardwired E-stop remains active.",
    inspectLabel: "Inspect chassis in 3D",
    tooltip:
      "0:09 — Smothered dry with the passive AEGIS-DRAG 14×14″ fiberglass blanket",
    imageAlt:
      "Pre-spread 14×14-inch dry woven fiberglass fire blanket sealing the smothered pan on a dark stainless steel cooktop",
  },
] as const;

function syncModalHeaderSubtitle(
  modal: HTMLElement | null,
  headerSelector: string,
  subtitleId: string,
  text: string,
): void {
  if (!modal) return;
  let subtitle = modal.querySelector<HTMLElement>(`#${subtitleId}`);
  if (!subtitle) {
    const headerTitleWrap = modal.querySelector<HTMLElement>(
      `${headerSelector} > div`,
    );
    if (!headerTitleWrap) return;
    subtitle = document.createElement("p");
    subtitle.id = subtitleId;
    subtitle.className = "media-video-summary";
    subtitle.style.marginTop = "6px";
    headerTitleWrap.appendChild(subtitle);
  }
  subtitle.textContent = text;
  modal.setAttribute("aria-describedby", subtitleId);
}

function resolveMediaPhaseSeekSec(
  phase: MediaGalleryPhaseDef,
  video: HTMLVideoElement | null,
): number {
  const duration =
    video && Number.isFinite(video.duration) && video.duration > 0
      ? video.duration
      : MEDIA_FALLBACK_DURATION_SEC;
  const raw =
    Math.abs(duration - MEDIA_FALLBACK_DURATION_SEC) <= 0.75
      ? phase.fallbackSeekSec
      : phase.startRatio * duration;
  return Math.max(0, Math.min(Math.max(0, duration - 0.05), raw));
}

function resolveActiveMediaPhaseIndex(
  currentTime: number,
  video: HTMLVideoElement | null,
): number {
  const safeTime = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0;
  let activeIdx = 0;
  for (let i = 0; i < MEDIA_GALLERY_PHASES.length; i++) {
    const threshold = resolveMediaPhaseSeekSec(MEDIA_GALLERY_PHASES[i], video);
    if (safeTime + MEDIA_PHASE_TOLERANCE_SEC >= threshold) {
      activeIdx = i;
    }
  }
  return activeIdx;
}

function setContainerInert(el: HTMLElement | null, inert: boolean): void {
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

function hasInertAncestor(el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node) {
    if (
      node.hasAttribute("inert") ||
      (node as HTMLElement & { inert?: boolean }).inert === true
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

const MODAL_BACKDROP_INERT_IDS = new Set([
  "hud-top",
  "site-footer",
  "skip-link",
]);

function hasNonBackdropInertAncestor(el: HTMLElement): boolean {
  let node: HTMLElement | null = el;
  while (node) {
    const isInert =
      node.hasAttribute("inert") ||
      (node as HTMLElement & { inert?: boolean }).inert === true;
    if (isInert) {
      const isModalBackdropShell =
        MODAL_BACKDROP_INERT_IDS.has(node.id) ||
        node.classList.contains("scroll-track");
      if (!isModalBackdropShell) return true;
    }
    node = node.parentElement;
  }
  return false;
}

function isElementVisibleFocusable(
  el: HTMLElement | null,
  allowModalBackdropInert = false,
): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  if (el.hasAttribute("hidden")) return false;
  if (
    !allowModalBackdropInert &&
    (el.hasAttribute("inert") ||
      (el as HTMLElement & { inert?: boolean }).inert === true)
  ) {
    return false;
  }
  if (el.closest('[hidden], [aria-hidden="true"]')) {
    return false;
  }
  if (
    allowModalBackdropInert
      ? hasNonBackdropInertAncestor(el)
      : hasInertAncestor(el)
  ) {
    return false;
  }
  if (
    ("disabled" in el && Boolean((el as HTMLButtonElement).disabled)) ||
    el.getAttribute("aria-disabled") === "true"
  ) {
    return false;
  }
  if (el.getClientRects().length === 0) return false;
  const style = window.getComputedStyle(el);
  return (
    style.visibility !== "hidden" &&
    style.display !== "none" &&
    Number.parseFloat(style.opacity) > 0
  );
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => isElementVisibleFocusable(el),
  );
}

function focusModalContainerFallback(container: HTMLElement): void {
  const card =
    container.querySelector<HTMLElement>(
      ".media-modal-card, .shortcuts-modal-card",
    ) ?? container;
  if (!card.hasAttribute("tabindex")) {
    card.setAttribute("tabindex", "-1");
  }
  card.focus({ preventScroll: true });
}

function focusInitialModalElement(
  container: HTMLElement,
  preferred: HTMLButtonElement | null,
): void {
  if (isElementVisibleFocusable(preferred)) {
    preferred.focus({ preventScroll: true });
    return;
  }
  const focusables = getFocusableElements(container);
  if (focusables.length > 0) {
    focusables[0].focus({ preventScroll: true });
    return;
  }
  focusModalContainerFallback(container);
}

const INLINE_CLOSE_SVG_NS = "http://www.w3.org/2000/svg";

function ensureInlineSvgCloseButton(btn: HTMLButtonElement | null): void {
  if (!btn || typeof document === "undefined") return;
  const existingSvg = btn.querySelector("svg");
  if (existingSvg) {
    existingSvg.setAttribute("aria-hidden", "true");
    existingSvg.setAttribute("focusable", "false");
    return;
  }
  const svg = document.createElementNS(INLINE_CLOSE_SVG_NS, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(INLINE_CLOSE_SVG_NS, "path");
  path.setAttribute("d", "M4 4L12 12M12 4L4 12");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.5");
  path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);
  btn.replaceChildren(svg);
}

function trapFocusInside(container: HTMLElement, e: KeyboardEvent): void {
  if (e.defaultPrevented) return;
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) {
    e.preventDefault();
    e.stopPropagation();
    focusModalContainerFallback(container);
    return;
  }
  if (focusables.length === 1) {
    e.preventDefault();
    e.stopPropagation();
    focusables[0].focus({ preventScroll: true });
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;
  const activeIdx = active ? focusables.indexOf(active) : -1;
  const focusOutsideOrOnCard =
    !active ||
    !container.contains(active) ||
    active === container ||
    active.matches(".media-modal-card, .shortcuts-modal-card");

  if (e.shiftKey) {
    if (activeIdx === 0 || (activeIdx === -1 && focusOutsideOrOnCard)) {
      e.preventDefault();
      e.stopPropagation();
      last.focus({ preventScroll: true });
    }
  } else if (
    activeIdx >= focusables.length - 1 ||
    (activeIdx === -1 && focusOutsideOrOnCard)
  ) {
    e.preventDefault();
    e.stopPropagation();
    first.focus({ preventScroll: true });
  }
}

function isSafeModalReturnTarget(
  candidate: HTMLElement | null,
  excludeModal?: HTMLElement | null,
  allowModalBackdropInert = false,
): candidate is HTMLElement {
  if (!candidate || !candidate.isConnected) return false;
  if (candidate === document.body || candidate === document.documentElement) {
    return false;
  }
  if (excludeModal && excludeModal.contains(candidate)) return false;
  if (candidate.closest(OVERLAY_CONTAINER_SELECTOR)) return false;
  if (candidate.closest(UNSAFE_MODAL_RETURN_FOCUS_SELECTOR)) return false;
  return isElementVisibleFocusable(candidate, allowModalBackdropInert);
}

function resolveSafeModalReturnFocus(
  trigger?: HTMLElement | null,
  excludeModal?: HTMLElement | null,
): HTMLElement | null {
  const raw =
    trigger ??
    (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  if (!raw || !raw.isConnected) return null;
  if (raw.closest("#nav-more-menu")) {
    const navMoreBtn = document.getElementById("btn-nav-more");
    if (isSafeModalReturnTarget(navMoreBtn, excludeModal, true)) return navMoreBtn;
    const mobileMenuBtn = document.getElementById("btn-mobile-menu");
    return isSafeModalReturnTarget(mobileMenuBtn, excludeModal, true)
      ? mobileMenuBtn
      : null;
  }
  if (raw.closest("#mobile-nav-sheet")) {
    const mobileMenuBtn = document.getElementById("btn-mobile-menu");
    return isSafeModalReturnTarget(mobileMenuBtn, excludeModal, true)
      ? mobileMenuBtn
      : null;
  }
  if (raw.closest("#hw-view-menu")) {
    const viewMenuBtn = document.getElementById("btn-view-menu");
    return isSafeModalReturnTarget(viewMenuBtn, excludeModal, true)
      ? viewMenuBtn
      : null;
  }
  return isSafeModalReturnTarget(raw, excludeModal, true) ? raw : null;
}

function restoreSafeModalFocus(
  captured: HTMLElement | null,
  fallbackIds: readonly string[],
  closedModal: HTMLElement,
): void {
  const active = document.activeElement as HTMLElement | null;
  if (
    active &&
    active !== document.body &&
    active !== document.documentElement &&
    (closedModal.contains(active) ||
      Boolean(active.closest(UNSAFE_MODAL_RETURN_FOCUS_SELECTOR)))
  ) {
    active.blur();
  }

  if (isSafeModalReturnTarget(captured, closedModal)) {
    captured.focus({ preventScroll: true });
    return;
  }

  for (const id of fallbackIds) {
    const fallback = document.getElementById(id);
    if (isSafeModalReturnTarget(fallback, closedModal)) {
      fallback.focus({ preventScroll: true });
      return;
    }
  }
}

function syncActiveShortcutsList(shortcutsModal: HTMLElement | null): void {
  if (!shortcutsModal) return;

  const canvasMount = document.getElementById("canvas-mount");
  const webglFallback = document.getElementById("webgl-fallback");
  const has3d = Boolean(canvasMount) && (!webglFallback || webglFallback.hidden);

  const hasChapters = Boolean(
    document.querySelector("#chapter-dots .chapter-dot, .nav-pill[data-chapter]"),
  );
  const hasCameraPresets =
    has3d &&
    Boolean(
      document.querySelector(
        "#camera-preset-bar [data-camera-preset], #camera-preset-bar .camera-preset-btn",
      ),
    );
  const hasRoverPov =
    has3d && Boolean(document.getElementById("btn-toggle-rover-pov"));
  const hasSensors =
    has3d && Boolean(document.getElementById("btn-toggle-sensors"));
  const hasCadGuides =
    has3d && Boolean(document.getElementById("btn-toggle-guides"));
  const hasSignalFlow =
    has3d &&
    Boolean(
      document.getElementById("btn-toggle-signals") ||
        document.getElementById("data-flow-card"),
    );
  const hasXRay = has3d && Boolean(document.getElementById("btn-toggle-xray"));
  const hasAudio = Boolean(document.getElementById("btn-toggle-audio"));
  const hasSpecs = Boolean(document.getElementById("spec-drawer"));
  const hasEstop = Boolean(
    document.getElementById("cmd-estop-btn") ||
      document.getElementById("command-panel"),
  );

  const filmGroup = shortcutsModal.querySelector<HTMLElement>(
    "#shortcuts-film-group",
  );
  const hasFilm = Boolean(document.getElementById("action-film-video"));
  const hasFilmBeats =
    hasFilm && Boolean(document.querySelector(".film-beat-btn"));
  const hasFilmSpeed =
    hasFilm && Boolean(document.getElementById("btn-film-speed"));
  const hasFilmMute =
    hasFilm && Boolean(document.getElementById("btn-film-mute"));
  const hasFilmFullscreen =
    hasFilm && Boolean(document.getElementById("btn-film-fullscreen"));

  let visibleFilmRows = 0;

  shortcutsModal
    .querySelectorAll<HTMLElement>(".shortcut-row")
    .forEach((row) => {
      const insideFilmGroup = Boolean(filmGroup && filmGroup.contains(row));
      const keys = Array.from(row.querySelectorAll("kbd")).map((k) =>
        (k.textContent ?? "").trim().toUpperCase(),
      );
      const keySig = keys.join(" ");

      let active = false;

      if (insideFilmGroup) {
        if (!hasFilm) {
          active = false;
        } else if (keySig === "SPACE" || keySig === "SPACE K") {
          active = true;
          const desc = row.querySelector("dd");
          if (desc) {
            desc.textContent =
              keySig === "SPACE K"
                ? "Play or pause film"
                : "Play or pause film (or K)";
          }
        } else if (keySig === "1 3") {
          active = hasFilmBeats;
          const desc = row.querySelector("dd");
          if (desc) {
            desc.textContent = "Jump beat (>20%, AEGIS-DRAG pass, Smothered)";
          }
        } else if (keySig === "S") {
          active = hasFilmSpeed;
          const desc = row.querySelector("dd");
          if (desc) {
            desc.textContent = "Cycle 0.5×, 1×, 1.25×, or 1.5× speed";
          }
        } else if (keySig === "← →") {
          active = true;
          const desc = row.querySelector("dd");
          if (desc) {
            desc.textContent = "Seek ±2\u00A0s (Shift ±0.5\u00A0s)";
          }
        } else if (keySig === "HOME END") {
          active = true;
        } else if (keySig === "M") {
          active = hasFilmMute;
        } else if (keySig === "F") {
          active = hasFilmFullscreen;
        }
        row.hidden = !active;
        if (active) visibleFilmRows++;
        return;
      }

      if (keySig === "1 5") {
        active = hasChapters;
        const desc = row.querySelector("dd");
        if (desc) {
          desc.textContent = "Switch chapters (disassembly & 4-beat kitchen)";
        }
      } else if (keySig === "ARROWS" || keySig === "R") {
        active = has3d;
      } else if (keySig === "V") {
        active = hasRoverPov;
      } else if (keySig === "[ ]" || keySig === "[" || keySig === "]") {
        active = hasCameraPresets;
      } else if (keySig === "S") {
        active = hasSensors;
      } else if (keySig === "D") {
        active = hasCadGuides;
      } else if (keySig === "F") {
        active = hasSignalFlow;
      } else if (keySig === "X") {
        active = hasXRay;
      } else if (keySig === "M") {
        active = hasAudio;
      } else if (keySig === "B") {
        active = hasSpecs;
      } else if (keySig === "E") {
        active = hasEstop;
        const desc = row.querySelector("dd");
        if (desc) {
          desc.textContent = "Instant Emergency Stop override";
        }
      } else if (keySig === "?" || keySig === "ESC") {
        active = true;
      }

      row.hidden = !active;
    });

  if (filmGroup) {
    filmGroup.hidden = !hasFilm || visibleFilmRows === 0;
  }
}

function isMobileNavSheetOpen(): boolean {
  const sheet = document.getElementById("mobile-nav-sheet");
  return Boolean(sheet && !sheet.hidden && sheet.classList.contains("is-open"));
}

function activateDeferredVideo(
  video: HTMLVideoElement | null,
  primarySource: HTMLSourceElement | null,
  fallbackUrl: string,
): void {
  if (!video) return;
  const deferredPoster = video.dataset.poster?.trim();
  if (deferredPoster && video.getAttribute("poster") !== deferredPoster) {
    video.poster = deferredPoster;
  }
  ensureVideoSourceLoaded(video, primarySource, fallbackUrl);
}

function pauseAndResetMediaVideo(video: HTMLVideoElement | null): void {
  if (!video) return;
  try {
    video.pause();
  } catch {
    // Ignore pause errors on detached or uninitialized media elements
  }
  if (video.readyState === 0 || video.error) {
    // Abort any incomplete or errored fetch and restore strict preload="none"
    const sources = Array.from(video.querySelectorAll<HTMLSourceElement>("source"));
    let detached = false;
    for (const srcEl of sources) {
      if (srcEl.hasAttribute("src")) {
        if (!srcEl.dataset.src) {
          const existing = srcEl.getAttribute("src")?.trim();
          if (existing) srcEl.dataset.src = existing;
        }
        srcEl.removeAttribute("src");
        detached = true;
      }
    }
    if (video.hasAttribute("src")) {
      if (!video.dataset.src) {
        const existing = video.getAttribute("src")?.trim();
        if (existing) video.dataset.src = existing;
      }
      video.removeAttribute("src");
      detached = true;
    }
    delete video.dataset.lazyLoaded;
    video.preload = "none";
    video.setAttribute("preload", "none");
    if (detached) {
      video.load();
    }
    return;
  }
  video.preload = "none";
  video.setAttribute("preload", "none");
  try {
    if (video.currentTime !== 0) {
      video.currentTime = 0;
    }
  } catch {
    // Ignore seek errors if media is temporarily unseekable
  }
}

export function createSiteModalsController(
  options: SiteModalsOptions,
): SiteModalsController {
  const {
    signal,
    mediaModal,
    mediaModalClose,
    btnMediaPreview3d,
    mediaVideo,
    mediaVideoSource,
    mediaVideoFallback,
    mediaVideoUrl,
    shortcutsModal,
    shortcutsClose,
    onBeforeOpen,
    onVisibilityChange,
    onInspectPart,
    onPreview3d,
  } = options;

  let mediaModalCard: HTMLElement | null = null;
  let shortcutsModalCard: HTMLElement | null = null;
  let mediaGalleryCards: HTMLButtonElement[] = [];
  let mediaModalPrepared = false;
  let shortcutsModalPrepared = false;

  const syncMediaModalContent = (): void => {
    syncModalHeaderSubtitle(
      mediaModal,
      ".media-modal-header",
      "media-modal-subtitle",
      MEDIA_MODAL_SUBTITLE,
    );
    if (mediaVideo) {
      mediaVideo.setAttribute("aria-label", MEDIA_VIDEO_ARIA_LABEL);
    }
    const fallbackCopy = mediaVideoFallback?.querySelector<HTMLElement>("p");
    if (fallbackCopy) {
      fallbackCopy.textContent = MEDIA_MODAL_FALLBACK_DESCRIPTION;
    }
    const transcriptEl = mediaModal?.querySelector<HTMLElement>(
      "#media-video-transcript",
    );
    if (transcriptEl) {
      transcriptEl.textContent = MEDIA_VIDEO_TRANSCRIPT_SUMMARY;
    }
    mediaGalleryCards.forEach((card, idx) => {
      const phase = MEDIA_GALLERY_PHASES[idx];
      if (!phase) return;
      card.title = phase.tooltip;
      const tagEl = card.querySelector<HTMLElement>(".photo-tag");
      if (tagEl) {
        tagEl.textContent = phase.tagLabel;
      }
      const titleEl = card.querySelector<HTMLElement>("figcaption strong");
      if (titleEl) {
        titleEl.textContent = phase.title;
      }
      const descEl = card.querySelector<HTMLElement>(
        "figcaption span:not(.media-inspect-hint)",
      );
      if (descEl) {
        descEl.textContent = phase.description;
      }
      const hintEl = card.querySelector<HTMLElement>(".media-inspect-hint");
      if (hintEl) {
        hintEl.dataset.inspectLabel = phase.inspectLabel;
      }
      const imgEl = card.querySelector<HTMLImageElement>("img");
      if (imgEl) {
        imgEl.alt = phase.imageAlt;
      }
    });
  };

  const ensureMediaModalPrepared = (): void => {
    if (mediaModalPrepared) return;
    mediaModalPrepared = true;
    mediaModalCard =
      mediaModal?.querySelector<HTMLElement>(".media-modal-card") ?? null;
    mediaGalleryCards = mediaModal
      ? Array.from(
          mediaModal.querySelectorAll<HTMLButtonElement>(".media-photo-card"),
        )
      : [];
    syncMediaModalContent();
    syncMediaGalleryLabels(false);
    setActiveMediaPhase(0);
    ensureInlineSvgCloseButton(mediaModalClose);
  };

  const ensureShortcutsModalPrepared = (): void => {
    if (shortcutsModalPrepared) return;
    shortcutsModalPrepared = true;
    shortcutsModalCard =
      shortcutsModal?.querySelector<HTMLElement>(".shortcuts-modal-card") ??
      null;
    syncModalHeaderSubtitle(
      shortcutsModal,
      ".shortcuts-modal-header",
      "shortcuts-modal-subtitle",
      SHORTCUTS_MODAL_SUBTITLE,
    );
    ensureInlineSvgCloseButton(shortcutsClose);
  };

  let lastMediaTrigger: HTMLElement | null = null;
  let lastShortcutsTrigger: HTMLElement | null = null;
  let closingModalGuard: HTMLElement | null = null;
  let pointerDownInsideMediaCard = false;
  let pointerDownInsideShortcutsCard = false;
  let activeMediaPhaseIndex = 0;
  let mediaSeekToken = 0;
  let mediaVideoHasError = false;

  // Scroll-lock state with zero-layout-shift scrollbar compensation
  let scrollLockActive = false;
  let lockedHtmlOverflowOurselves = false;
  let savedHtmlOverflow = "";
  let savedBodyOverflow = "";
  let savedBodyOverscroll = "";
  let savedBodyPaddingRight = "";
  let savedHudPaddingRight = "";
  let lockedHudEl: HTMLElement | null = null;

  const isMediaOpen = (): boolean => Boolean(mediaModal && !mediaModal.hidden);
  const isShortcutsOpen = (): boolean =>
    Boolean(shortcutsModal && !shortcutsModal.hidden);

  const acquireScrollLockPreVisibility = (): void => {
    if (scrollLockActive) return;
    const docEl = document.documentElement;
    const body = document.body;
    if (!docEl || !body) return;

    const scrollbarW = Math.max(0, window.innerWidth - docEl.clientWidth);
    const gutter = window.getComputedStyle(docEl).scrollbarGutter ?? "";
    const compPx = gutter.includes("stable") ? 0 : scrollbarW;

    savedBodyOverflow = body.style.overflow;
    savedBodyOverscroll = body.style.overscrollBehavior;
    savedBodyPaddingRight = body.style.paddingRight;

    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "contain";

    if (compPx > 0) {
      const currentBodyPr =
        Number.parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${currentBodyPr + compPx}px`;

      const hudTop = document.getElementById("hud-top");
      if (hudTop) {
        lockedHudEl = hudTop;
        savedHudPaddingRight = hudTop.style.paddingRight;
        const currentHudPr =
          Number.parseFloat(window.getComputedStyle(hudTop).paddingRight) || 0;
        hudTop.style.paddingRight = `${currentHudPr + compPx}px`;
      }
    }

    scrollLockActive = true;
  };

  const ensureHtmlOverflowLockedPostVisibility = (): void => {
    if (!scrollLockActive) return;
    const docEl = document.documentElement;
    if (!docEl) return;
    if (docEl.style.overflow !== "hidden") {
      savedHtmlOverflow = docEl.style.overflow;
      docEl.style.overflow = "hidden";
      lockedHtmlOverflowOurselves = true;
    }
  };

  const releaseScrollLock = (): void => {
    if (!scrollLockActive) return;
    scrollLockActive = false;

    const docEl = document.documentElement;
    if (docEl && lockedHtmlOverflowOurselves) {
      if (savedHtmlOverflow) {
        docEl.style.overflow = savedHtmlOverflow;
      } else {
        docEl.style.removeProperty("overflow");
      }
      lockedHtmlOverflowOurselves = false;
      savedHtmlOverflow = "";
    }

    const body = document.body;
    if (body) {
      if (savedBodyOverflow) {
        body.style.overflow = savedBodyOverflow;
      } else {
        body.style.removeProperty("overflow");
      }
      if (savedBodyOverscroll) {
        body.style.overscrollBehavior = savedBodyOverscroll;
      } else {
        body.style.removeProperty("overscroll-behavior");
      }
      if (savedBodyPaddingRight) {
        body.style.paddingRight = savedBodyPaddingRight;
      } else {
        body.style.removeProperty("padding-right");
      }
    }

    if (lockedHudEl) {
      if (savedHudPaddingRight) {
        lockedHudEl.style.paddingRight = savedHudPaddingRight;
      } else {
        lockedHudEl.style.removeProperty("padding-right");
      }
      lockedHudEl = null;
      savedHudPaddingRight = "";
    }
  };

  const syncMediaGalleryLabels = (useFallbackInspect: boolean): void => {
    mediaGalleryCards.forEach((card, idx) => {
      const phase = MEDIA_GALLERY_PHASES[idx];
      if (!phase) return;
      card.dataset.phaseIndex = String(phase.index);
      card.dataset.seekSec = String(phase.fallbackSeekSec);
      const hintEl = card.querySelector<HTMLElement>(".media-inspect-hint");
      if (!hintEl) return;
      if (!hintEl.dataset.inspectLabel) {
        hintEl.dataset.inspectLabel = hintEl.textContent?.trim() || "";
      }
      hintEl.textContent = useFallbackInspect
        ? hintEl.dataset.inspectLabel || "Inspect in 3D"
        : `Jump to ${phase.timeLabel}`;
    });
  };

  const setActiveMediaPhase = (phaseIndex: number): void => {
    const clamped = Math.max(
      0,
      Math.min(Math.max(0, mediaGalleryCards.length - 1), phaseIndex),
    );
    activeMediaPhaseIndex = clamped;
    mediaGalleryCards.forEach((card, idx) => {
      const isActive = idx === clamped;
      card.classList.toggle("is-active", isActive);
      card.setAttribute("aria-pressed", isActive ? "true" : "false");
    });
  };

  const seekMediaToPhase = (phaseIndex: number): void => {
    const phase = MEDIA_GALLERY_PHASES[phaseIndex];
    if (!phase) return;
    setActiveMediaPhase(phaseIndex);

    if (!mediaVideo) return;
    mediaSeekToken += 1;
    const token = mediaSeekToken;
    activateDeferredVideo(mediaVideo, mediaVideoSource, mediaVideoUrl);

    const applySeekAndPlay = (): void => {
      if (token !== mediaSeekToken || !isMediaOpen() || !mediaVideo) return;
      const targetSec = resolveMediaPhaseSeekSec(phase, mediaVideo);
      try {
        mediaVideo.currentTime = targetSec;
      } catch {
        // Ignore transient seek failure while metadata settles
      }
      setActiveMediaPhase(phaseIndex);
      try {
        const playResult = mediaVideo.play();
        if (playResult && typeof playResult.catch === "function") {
          void playResult.catch(() => {
            // Autoplay/play rejection is non-fatal; paused frame remains at targetSec
          });
        }
      } catch {
        // Ignore synchronous play errors in headless or restricted environments
      }
    };

    if (mediaVideo.readyState >= 1) {
      applySeekAndPlay();
    } else {
      mediaVideo.addEventListener("loadedmetadata", applySeekAndPlay, {
        once: true,
        signal,
      });
    }
  };

  // Guarantee zero video bytes are fetched while #media-modal is closed
  if (mediaVideo && !isMediaOpen()) {
    deferVideoElement(mediaVideo, mediaVideoSource, mediaVideoUrl);
  }

  // Initialize closed modals as inert; defer gallery/shortcuts DOM scans until first modal open
  if (mediaModal) {
    const mediaOpenNow = isMediaOpen();
    setContainerInert(mediaModal, !mediaOpenNow);
    if (mediaOpenNow) {
      ensureMediaModalPrepared();
    }
  }
  if (shortcutsModal) {
    const shortcutsOpenNow = isShortcutsOpen();
    setContainerInert(shortcutsModal, !shortcutsOpenNow);
    if (shortcutsOpenNow) {
      ensureShortcutsModalPrepared();
      syncActiveShortcutsList(shortcutsModal);
    }
  }

  if (mediaVideo) {
    const syncPhaseFromPlayback = (): void => {
      if (!isMediaOpen()) return;
      const nextIdx = resolveActiveMediaPhaseIndex(
        mediaVideo.currentTime,
        mediaVideo,
      );
      if (nextIdx !== activeMediaPhaseIndex) {
        setActiveMediaPhase(nextIdx);
      }
    };
    mediaVideo.addEventListener("timeupdate", syncPhaseFromPlayback, { signal });
    mediaVideo.addEventListener("seeked", syncPhaseFromPlayback, { signal });
  }

  if (mediaVideo && mediaVideoFallback) {
    mediaVideo.addEventListener(
      "loadeddata",
      () => {
        mediaVideoHasError = false;
        mediaVideoFallback.hidden = true;
        syncMediaGalleryLabels(false);
      },
      { signal },
    );
    mediaVideo.addEventListener(
      "error",
      () => {
        mediaVideoHasError = true;
        mediaVideoFallback.hidden = false;
        syncMediaGalleryLabels(true);
      },
      { signal },
    );
    mediaVideoSource?.addEventListener(
      "error",
      () => {
        mediaVideoHasError = true;
        mediaVideoFallback.hidden = false;
        syncMediaGalleryLabels(true);
      },
      { signal },
    );
  }

  mediaVideo?.addEventListener(
    "play",
    () => {
      activateDeferredVideo(mediaVideo, mediaVideoSource, mediaVideoUrl);
    },
    { signal },
  );

  const closeMediaInternal = (opts?: {
    restoreFocus?: boolean;
    keepScrollLock?: boolean;
  }): void => {
    if (!mediaModal || mediaModal.hidden) return;
    const restoreFocus = opts?.restoreFocus !== false;
    const keepScrollLock = opts?.keepScrollLock === true;
    const captured = lastMediaTrigger;
    lastMediaTrigger = null;

    closingModalGuard = mediaModal;
    pointerDownInsideMediaCard = false;
    mediaSeekToken += 1;
    try {
      pauseAndResetMediaVideo(mediaVideo);
      setActiveMediaPhase(0);
      mediaModal.classList.remove("is-open");
      mediaModal.hidden = true;
      mediaModal.setAttribute("aria-hidden", "true");
      setContainerInert(mediaModal, true);
      document
        .getElementById("btn-open-media")
        ?.setAttribute("aria-expanded", "false");
      onVisibilityChange();
      if (!keepScrollLock && !isShortcutsOpen()) {
        releaseScrollLock();
      }
      if (restoreFocus) {
        restoreSafeModalFocus(
          captured,
          ["btn-open-media", "btn-nav-more", "btn-mobile-menu", "brand-reset"],
          mediaModal,
        );
      }
    } finally {
      closingModalGuard = null;
    }
  };

  const closeShortcutsInternal = (opts?: {
    restoreFocus?: boolean;
    keepScrollLock?: boolean;
  }): void => {
    if (!shortcutsModal || shortcutsModal.hidden) return;
    const restoreFocus = opts?.restoreFocus !== false;
    const keepScrollLock = opts?.keepScrollLock === true;
    const captured = lastShortcutsTrigger;
    lastShortcutsTrigger = null;

    closingModalGuard = shortcutsModal;
    pointerDownInsideShortcutsCard = false;
    try {
      shortcutsModal.classList.remove("is-open");
      shortcutsModal.hidden = true;
      shortcutsModal.setAttribute("aria-hidden", "true");
      setContainerInert(shortcutsModal, true);
      document
        .getElementById("btn-open-shortcuts")
        ?.setAttribute("aria-expanded", "false");
      onVisibilityChange();
      if (!keepScrollLock && !isMediaOpen()) {
        releaseScrollLock();
      }
      if (restoreFocus) {
        restoreSafeModalFocus(
          captured,
          ["btn-nav-more", "btn-mobile-menu", "brand-reset"],
          shortcutsModal,
        );
      }
    } finally {
      closingModalGuard = null;
    }
  };

  const closeMedia = (): void => {
    closeMediaInternal({ restoreFocus: true, keepScrollLock: false });
  };

  const closeShortcuts = (): void => {
    closeShortcutsInternal({ restoreFocus: true, keepScrollLock: false });
  };

  const openMedia = (trigger?: HTMLElement | null): void => {
    if (!mediaModal) return;
    ensureMediaModalPrepared();
    const inheritedTrigger = isShortcutsOpen() ? lastShortcutsTrigger : null;
    lastMediaTrigger =
      resolveSafeModalReturnFocus(trigger, mediaModal) ??
      (isSafeModalReturnTarget(inheritedTrigger, mediaModal, true)
        ? inheritedTrigger
        : null);
    pointerDownInsideMediaCard = false;
    closeShortcutsInternal({ restoreFocus: false, keepScrollLock: true });
    onBeforeOpen();
    ensureInlineSvgCloseButton(mediaModalClose);
    acquireScrollLockPreVisibility();
    if (
      mediaVideoFallback &&
      (!mediaVideo || mediaVideo.dataset.lazyLoaded !== "true" || !mediaVideo.error)
    ) {
      mediaVideoHasError = false;
      mediaVideoFallback.hidden = true;
      syncMediaGalleryLabels(false);
    }
    setActiveMediaPhase(0);
    activateDeferredVideo(mediaVideo, mediaVideoSource, mediaVideoUrl);
    setContainerInert(mediaModal, false);
    mediaModal.hidden = false;
    mediaModal.classList.add("is-open");
    mediaModal.setAttribute("aria-hidden", "false");
    document
      .getElementById("btn-open-media")
      ?.setAttribute("aria-expanded", "true");
    const mediaBody = mediaModal.querySelector<HTMLElement>(".media-modal-body");
    if (mediaBody) mediaBody.scrollTop = 0;
    onVisibilityChange();
    ensureHtmlOverflowLockedPostVisibility();
    focusInitialModalElement(mediaModal, mediaModalClose);
  };

  const openShortcuts = (trigger?: HTMLElement | null): void => {
    if (!shortcutsModal) return;
    ensureShortcutsModalPrepared();
    const inheritedTrigger = isMediaOpen() ? lastMediaTrigger : null;
    lastShortcutsTrigger =
      resolveSafeModalReturnFocus(trigger, shortcutsModal) ??
      (isSafeModalReturnTarget(inheritedTrigger, shortcutsModal, true)
        ? inheritedTrigger
        : null);
    pointerDownInsideShortcutsCard = false;
    closeMediaInternal({ restoreFocus: false, keepScrollLock: true });
    onBeforeOpen();
    ensureInlineSvgCloseButton(shortcutsClose);
    syncActiveShortcutsList(shortcutsModal);
    acquireScrollLockPreVisibility();
    setContainerInert(shortcutsModal, false);
    shortcutsModal.hidden = false;
    shortcutsModal.classList.add("is-open");
    shortcutsModal.setAttribute("aria-hidden", "false");
    document
      .getElementById("btn-open-shortcuts")
      ?.setAttribute("aria-expanded", "true");
    shortcutsModal
      .querySelectorAll<HTMLElement>(".shortcuts-list")
      .forEach((list) => {
        list.scrollTop = 0;
      });
    onVisibilityChange();
    ensureHtmlOverflowLockedPostVisibility();
    focusInitialModalElement(shortcutsModal, shortcutsClose);
  };

  mediaModalClose?.addEventListener("click", closeMedia, { signal });
  mediaModal?.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target as HTMLElement | null;
      pointerDownInsideMediaCard = Boolean(
        target && mediaModalCard && mediaModalCard.contains(target),
      );
    },
    { signal },
  );
  mediaModal?.addEventListener(
    "pointercancel",
    () => {
      pointerDownInsideMediaCard = false;
    },
    { signal },
  );
  mediaModal?.addEventListener(
    "click",
    (e) => {
      const startedInsideCard = pointerDownInsideMediaCard;
      pointerDownInsideMediaCard = false;
      const target = e.target as HTMLElement | null;
      if (
        !startedInsideCard &&
        (target === mediaModal ||
          target?.dataset.closeMedia === "true" ||
          (target && mediaModalCard && !mediaModalCard.contains(target)))
      ) {
        closeMedia();
        return;
      }
      const galleryCard = target?.closest<HTMLButtonElement>(".media-photo-card");
      if (galleryCard) {
        const cardIdx = mediaGalleryCards.indexOf(galleryCard);
        const videoUnavailable =
          !mediaVideo ||
          mediaVideoHasError ||
          Boolean(mediaVideo.error) ||
          Boolean(mediaVideoFallback && !mediaVideoFallback.hidden);
        if (cardIdx !== -1 && !videoUnavailable) {
          e.preventDefault();
          seekMediaToPhase(cardIdx);
          return;
        }
      }
      const inspectTrigger = target?.closest<HTMLElement>("[data-inspect-part]");
      const partId = inspectTrigger?.dataset.inspectPart?.trim();
      if (partId) {
        e.preventDefault();
        closeMediaInternal({ restoreFocus: false, keepScrollLock: false });
        onInspectPart(partId);
      }
    },
    { signal },
  );

  btnMediaPreview3d?.addEventListener(
    "click",
    () => {
      closeMediaInternal({ restoreFocus: false, keepScrollLock: false });
      onPreview3d();
    },
    { signal },
  );

  shortcutsClose?.addEventListener("click", closeShortcuts, { signal });
  shortcutsModal?.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target as HTMLElement | null;
      pointerDownInsideShortcutsCard = Boolean(
        target && shortcutsModalCard && shortcutsModalCard.contains(target),
      );
    },
    { signal },
  );
  shortcutsModal?.addEventListener(
    "pointercancel",
    () => {
      pointerDownInsideShortcutsCard = false;
    },
    { signal },
  );
  shortcutsModal?.addEventListener(
    "click",
    (e) => {
      const startedInsideCard = pointerDownInsideShortcutsCard;
      pointerDownInsideShortcutsCard = false;
      const target = e.target as HTMLElement | null;
      if (
        !startedInsideCard &&
        (target === shortcutsModal ||
          target?.dataset.closeShortcuts === "true" ||
          (target && shortcutsModalCard && !shortcutsModalCard.contains(target)))
      ) {
        closeShortcuts();
      }
    },
    { signal },
  );

  // Capture-phase Tab focus trap + keyboard scroll for overflowing shortcuts list
  document.addEventListener(
    "keydown",
    (e) => {
      if (isMobileNavSheetOpen()) return;
      if (e.key === "Tab") {
        if (isMediaOpen() && mediaModal) {
          trapFocusInside(mediaModal, e);
        } else if (isShortcutsOpen() && shortcutsModal) {
          trapFocusInside(shortcutsModal, e);
        }
        return;
      }

      if (
        isShortcutsOpen() &&
        shortcutsModal &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const list =
          Array.from(
            shortcutsModal.querySelectorAll<HTMLElement>(".shortcuts-list"),
          ).find((el) => !el.hidden && el.scrollHeight > el.clientHeight + 2) ??
          null;
        if (list) {
          const step = 48;
          const pageStep = Math.max(120, Math.round(list.clientHeight * 0.8));
          if (e.key === "ArrowDown") {
            e.preventDefault();
            list.scrollTop += step;
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            list.scrollTop -= step;
          } else if (e.key === "PageDown") {
            e.preventDefault();
            list.scrollTop += pageStep;
          } else if (e.key === "PageUp") {
            e.preventDefault();
            list.scrollTop -= pageStep;
          } else if (e.key === "Home") {
            e.preventDefault();
            list.scrollTop = 0;
          } else if (e.key === "End") {
            e.preventDefault();
            list.scrollTop = list.scrollHeight;
          }
        }
      }
    },
    { capture: true, signal },
  );

  // Authoritative capture-phase Escape dismissal for #media-modal and #shortcuts-modal
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        if (e.defaultPrevented || document.fullscreenElement) return;
        if (isMobileNavSheetOpen()) return;
        if (isMediaOpen()) {
          e.preventDefault();
          e.stopPropagation();
          closeMedia();
          return;
        }
        if (isShortcutsOpen()) {
          e.preventDefault();
          e.stopPropagation();
          closeShortcuts();
        }
      }
    },
    { capture: true, signal },
  );

  // Capture-phase focusin containment shield:
  // 1) Blocks any focus escape outside an open #media-modal or #shortcuts-modal.
  // 2) Synchronously blocks unsafe focus restoration into #component-callout or #hover-pin during close.
  document.addEventListener(
    "focusin",
    (e) => {
      const target = e.target as HTMLElement | null;

      if (
        closingModalGuard &&
        target &&
        target.closest(UNSAFE_MODAL_RETURN_FOCUS_SELECTOR)
      ) {
        e.stopImmediatePropagation();
        target.blur();
        return;
      }

      if (isMobileNavSheetOpen()) return;

      if (isMediaOpen() && mediaModal) {
        if (target && mediaModal.contains(target)) return;
        focusInitialModalElement(mediaModal, mediaModalClose);
        return;
      }

      if (isShortcutsOpen() && shortcutsModal) {
        if (target && shortcutsModal.contains(target)) return;
        focusInitialModalElement(shortcutsModal, shortcutsClose);
      }
    },
    { capture: true, signal },
  );

  return {
    openMedia,
    closeMedia,
    openShortcuts,
    closeShortcuts,
    isMediaOpen,
    isShortcutsOpen,
    dispose() {
      mediaSeekToken += 1;
      pauseAndResetMediaVideo(mediaVideo);
      if (mediaModal) {
        mediaModal.classList.remove("is-open");
        mediaModal.hidden = true;
        mediaModal.setAttribute("aria-hidden", "true");
        setContainerInert(mediaModal, true);
      }
      if (shortcutsModal) {
        shortcutsModal.classList.remove("is-open");
        shortcutsModal.hidden = true;
        shortcutsModal.setAttribute("aria-hidden", "true");
        setContainerInert(shortcutsModal, true);
      }
      document
        .getElementById("btn-open-media")
        ?.setAttribute("aria-expanded", "false");
      document
        .getElementById("btn-open-shortcuts")
        ?.setAttribute("aria-expanded", "false");
      releaseScrollLock();
      lastMediaTrigger = null;
      lastShortcutsTrigger = null;
      closingModalGuard = null;
      pointerDownInsideMediaCard = false;
      pointerDownInsideShortcutsCard = false;
    },
  };
}
