import "../styles/action-film.css";
import gsap from "gsap";
import { deferVideoElement, ensureVideoSourceLoaded } from "./uiChrome";

interface FilmChapterDefinition {
  readonly id: string;
  readonly fallbackSeekSec: number;
  readonly fallbackTitle: string;
  readonly shortName: string;
}

interface FilmChapterEntry {
  readonly index: number;
  readonly el: HTMLButtonElement;
  readonly fallbackSeekSec: number;
  readonly fallbackTitle: string;
  readonly shortName: string;
}

interface VideoWithWebkitFullscreen extends HTMLVideoElement {
  webkitEnterFullscreen?: () => void;
}

const FILM_CHAPTER_DEFINITIONS: readonly FilmChapterDefinition[] = [
  {
    id: "film-beat-1",
    fallbackSeekSec: 0.0,
    fallbackTitle: "1 Detect",
    shortName: "Detect",
  },
  {
    id: "film-beat-2",
    fallbackSeekSec: 5.0,
    fallbackTitle: "2 Auto-deploy",
    shortName: "Auto-deploy",
  },
  {
    id: "film-beat-3",
    fallbackSeekSec: 9.0,
    fallbackTitle: "3 Smother",
    shortName: "Smother",
  },
] as const;

const FILM_FALLBACK_DURATION_SEC = 12;
const FILM_PLAYBACK_RATES = [0.5, 1, 1.25, 1.5] as const;
const FILM_DEFAULT_PLAYBACK_RATE = 1;
const FILM_KEYBOARD_SEEK_STEP_SEC = 2;
const FILM_KEYBOARD_FINE_SEEK_STEP_SEC = 0.5;
const FILM_CHAPTER_SNAP_TOLERANCE_SEC = 0.05;
const FILM_CHAPTER_SNAP_RADIUS_PX = 9;
const FILM_START_SNAP_RADIUS_PX = 6;
const FILM_END_REPLAY_THRESHOLD_SEC = 0.06;
const FILM_DRAG_SEEK_EPSILON_SEC = 0.025;
const FILM_CARD_TOOLTIP_INSET_PX = 8;
const FILM_KEY_TOOLTIP_HOLD_MS = 1400;
const FILM_VEIL_FADE_MS = 240;
const FILM_VEIL_REDUCED_FADE_MS = 120;

interface TrackHitResult {
  readonly sec: number;
  readonly frac: number;
  readonly snappedChapterIndex: number | null;
}

export interface ActionFilmPlayerOptions {
  overlay: HTMLElement | null;
  video: HTMLVideoElement | null;
  source: HTMLSourceElement | null;
  videoUrl: string;
  signal: AbortSignal;
  isDisposed: () => boolean;
  onUserInteraction: () => void;
}

export interface ActionFilmPlayerController {
  open: (seekSec?: number | null) => void;
  close: () => void;
  pause: () => void;
  stepTicker: () => void;
  handleKeydown: (
    e: KeyboardEvent,
    activeEl: Element | null,
    canvasMount: HTMLElement | null,
  ) => void;
  dispose: () => void;
}

function getEl<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isEditableElement(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (el.isContentEditable) return true;
  const contentEditable = el.getAttribute("contenteditable");
  if (
    contentEditable === "" ||
    contentEditable === "true" ||
    contentEditable === "plaintext-only"
  ) {
    return true;
  }
  const role = el.getAttribute("role");
  if (
    role === "textbox" ||
    role === "searchbox" ||
    role === "combobox" ||
    role === "spinbutton"
  ) {
    return true;
  }
  return Boolean(
    el.closest(
      '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"], [role="textbox"], [role="searchbox"], [role="combobox"], [role="spinbutton"]',
    ),
  );
}

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" && document.visibilityState === "hidden"
  );
}

function formatFilmClock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalSec = Math.round(safe);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatFilmDisplayClock(seconds: number, duration: number): string {
  const safeDur =
    Number.isFinite(duration) && duration > 0
      ? duration
      : FILM_FALLBACK_DURATION_SEC;
  const safe =
    Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, safeDur) : 0;
  const totalSec =
    safeDur - safe <= FILM_CHAPTER_SNAP_TOLERANCE_SEC + 0.01
      ? Math.round(safeDur)
      : Math.floor(safe + FILM_CHAPTER_SNAP_TOLERANCE_SEC);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatFilmShortClock(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalSec = Math.round(safe);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatFilmScrubTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalTenths = Math.round(safe * 10);
  const totalWholeSec = Math.floor(totalTenths / 10);
  const tenth = totalTenths % 10;
  const mins = Math.floor(totalWholeSec / 60);
  const secs = totalWholeSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}.${tenth}`;
}

function formatPlaybackRateLabel(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : String(rounded)}×`;
}

function resolveSpeedIndex(rate: number): number {
  const exactIdx = FILM_PLAYBACK_RATES.findIndex(
    (candidate) => Math.abs(candidate - rate) < 0.02,
  );
  if (exactIdx !== -1) return exactIdx;
  let closestIdx = 0;
  let smallestDiff = Number.POSITIVE_INFINITY;
  for (let i = 0; i < FILM_PLAYBACK_RATES.length; i++) {
    const diff = Math.abs(FILM_PLAYBACK_RATES[i] - rate);
    if (diff < smallestDiff) {
      smallestDiff = diff;
      closestIdx = i;
    }
  }
  return closestIdx;
}

function setButtonLabelPreservingIcons(
  btn: HTMLElement,
  labelSelector: string,
  nextText: string,
): void {
  const explicitLabel = btn.querySelector<HTMLElement>(labelSelector);
  if (explicitLabel) {
    explicitLabel.textContent = nextText;
    return;
  }
  const genericTextSpan = Array.from(btn.children).find(
    (child): child is HTMLElement =>
      child.tagName === "SPAN" &&
      child.childElementCount === 0 &&
      child.getAttribute("aria-hidden") !== "true" &&
      !child.classList.contains("sr-only"),
  );
  if (genericTextSpan) {
    genericTextSpan.textContent = nextText;
    return;
  }
  if (btn.childElementCount === 0) {
    btn.textContent = nextText;
    return;
  }
  const textNode = Array.from(btn.childNodes).find(
    (node): node is Text =>
      node.nodeType === Node.TEXT_NODE &&
      (node.nodeValue ?? "").trim().length > 0,
  );
  if (textNode) {
    const leadingSpace = /^\s+/.test(textNode.nodeValue ?? "") ? " " : "";
    textNode.nodeValue = `${leadingSpace}${nextText}`;
  }
}

export function createActionFilmPlayer(
  options: ActionFilmPlayerOptions,
): ActionFilmPlayerController {
  const {
    overlay,
    video,
    source,
    videoUrl,
    signal,
    isDisposed,
    onUserInteraction,
  } = options;

  const mediaVideo = video as VideoWithWebkitFullscreen | null;
  const filmCard =
    overlay?.querySelector<HTMLElement>(".action-film-card") ?? null;
  const filmFrame =
    video?.closest<HTMLElement>(".action-film-frame") ??
    overlay?.querySelector<HTMLElement>(".action-film-frame") ??
    null;

  if (filmCard) {
    if (!filmCard.hasAttribute("role")) {
      filmCard.setAttribute("role", "region");
    }
    if (!filmCard.hasAttribute("aria-label")) {
      filmCard.setAttribute("aria-label", "AI action film player");
    }
    if (!filmCard.hasAttribute("tabindex")) {
      filmCard.tabIndex = -1;
    }
  }

  const filmPlayBtn = getEl<HTMLButtonElement>("btn-film-play");
  const filmBarPlayBtn = getEl<HTMLButtonElement>("btn-film-bar-play");
  const btnFilmSpeed = getEl<HTMLButtonElement>("btn-film-speed");
  if (btnFilmSpeed) {
    btnFilmSpeed.classList.add("tabular");
    btnFilmSpeed.style.fontVariantNumeric = "tabular-nums";
    btnFilmSpeed.style.minWidth = "3.5rem";
  }
  const btnFilmMute = getEl<HTMLButtonElement>("btn-film-mute");
  const filmFullscreenBtn = getEl<HTMLButtonElement>("btn-film-fullscreen");
  const btnFilmClose =
    getEl<HTMLButtonElement>("btn-film-close") ??
    overlay?.querySelector<HTMLButtonElement>("[data-close-action-film]") ??
    null;
  const filmProgressTrack = getEl<HTMLElement>("film-progress-track");
  const savedTrackTouchAction = filmProgressTrack?.style.touchAction ?? "";
  if (filmProgressTrack) {
    filmProgressTrack.style.touchAction = "none";
  }
  const filmProgressFill = getEl<HTMLElement>("film-progress-fill");
  const filmProgressHover =
    filmProgressTrack?.querySelector<HTMLElement>(".film-progress-hover") ??
    null;
  if (filmProgressHover) {
    filmProgressHover.style.left = "0px";
    filmProgressHover.style.willChange = "transform, opacity";
  }
  const filmProgressThumb: HTMLElement | null = (() => {
    if (!filmProgressTrack) return null;
    const existing = filmProgressTrack.querySelector<HTMLElement>(
      ".film-progress-thumb",
    );
    if (existing) return existing;
    const created = document.createElement("span");
    created.className = "film-progress-thumb";
    created.setAttribute("aria-hidden", "true");
    filmProgressTrack.appendChild(created);
    return created;
  })();
  const savedThumbStyles = filmProgressThumb
    ? {
        transition: filmProgressThumb.style.transition,
        willChange: filmProgressThumb.style.willChange,
        left: filmProgressThumb.style.left,
        transform: filmProgressThumb.style.transform,
      }
    : null;
  const syncThumbMotionStyle = () => {
    if (!filmProgressThumb) return;
    // Remove CSS transform transition so thumb locks 0ms sub-pixel to fill bar & pointer drags
    filmProgressThumb.style.transition = prefersReducedMotion()
      ? "none"
      : "opacity 160ms ease";
    filmProgressThumb.style.willChange = "transform, opacity";
  };
  syncThumbMotionStyle();
  const filmScrubTooltip = getEl<HTMLElement>("film-scrub-tooltip");
  let tooltipTimeEl: HTMLElement | null = null;
  let tooltipBeatEl: HTMLElement | null = null;
  const syncTooltipMotionStyle = () => {
    if (!filmScrubTooltip) return;
    filmScrubTooltip.style.transition = prefersReducedMotion()
      ? "none"
      : "opacity 160ms cubic-bezier(0.16, 1, 0.3, 1), visibility 160ms linear";
  };
  if (filmScrubTooltip) {
    if (!filmScrubTooltip.classList.contains("is-visible")) {
      filmScrubTooltip.hidden = true;
    }
    filmScrubTooltip.style.left = "0px";
    filmScrubTooltip.style.willChange = "transform, opacity";
    syncTooltipMotionStyle();

    tooltipTimeEl = filmScrubTooltip.querySelector<HTMLElement>(
      "[data-scrub-time], .film-scrub-time",
    );
    tooltipBeatEl = filmScrubTooltip.querySelector<HTMLElement>(
      "[data-scrub-beat], .film-scrub-beat",
    );
    if (!tooltipTimeEl || !tooltipBeatEl) {
      filmScrubTooltip.textContent = "";
      tooltipTimeEl = document.createElement("span");
      tooltipTimeEl.className = "film-scrub-time tabular";
      tooltipTimeEl.dataset.scrubTime = "true";
      tooltipTimeEl.style.fontVariantNumeric = "tabular-nums";

      tooltipBeatEl = document.createElement("span");
      tooltipBeatEl.className = "film-scrub-beat";
      tooltipBeatEl.dataset.scrubBeat = "true";
      tooltipBeatEl.style.fontWeight = "500";
      tooltipBeatEl.style.opacity = "0.78";
      tooltipBeatEl.style.marginLeft = "0.25em";

      filmScrubTooltip.append(
        tooltipTimeEl,
        document.createTextNode(" "),
        tooltipBeatEl,
      );
    } else {
      tooltipTimeEl.style.fontVariantNumeric = "tabular-nums";
    }
  }
  const filmTopbarEyebrow =
    overlay?.querySelector<HTMLElement>(".film-topbar-eyebrow") ?? null;
  const filmTimeReadout = getEl<HTMLElement>("film-time-readout");

  const liveRegion: HTMLElement | null = (() => {
    if (!filmCard) return null;
    const existing = filmCard.querySelector<HTMLElement>(
      "[data-film-live-status]",
    );
    if (existing) return existing;
    const region = document.createElement("span");
    region.className = "sr-only";
    region.dataset.filmLiveStatus = "true";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    region.setAttribute("aria-atomic", "true");
    filmCard.appendChild(region);
    return region;
  })();

  const filmChapters: FilmChapterEntry[] = FILM_CHAPTER_DEFINITIONS.map(
    (def, index) => {
      const el = getEl<HTMLButtonElement>(def.id);
      if (!el) return null;
      return {
        index,
        el,
        fallbackSeekSec: def.fallbackSeekSec,
        fallbackTitle: def.fallbackTitle,
        shortName: def.shortName,
      };
    },
  ).filter((entry): entry is FilmChapterEntry => entry !== null);

  // Strictly preserve preload="none" and zero eager src before first open/play/seek so 0 bytes fetch on Hero load
  if (video && video.dataset.lazyLoaded !== "true") {
    deferVideoElement(video, source, videoUrl);
  }

  let isOpen = false;
  let filmProgressActive = false;
  let hasPlayingConfirmed = false;
  let isMediaWaiting = false;
  let lastObservedPlayingTime = -1;
  let lastRequestedSeekSec: number | null = null;
  let lastRequestedSeekAtMs = 0;
  let filmTrackDragging = false;
  let filmTrackHovering = false;
  let pointerOverTrack = false;
  let wasPlayingBeforeDrag = false;
  let filmTrackPointerId: number | null = null;
  let scrubPreviewSec: number | null = null;
  let scrubSnappedChapterIndex: number | null = null;
  let lastAppliedDragSeekSec = -1;
  let pendingDragSeekSec: number | null = null;
  let pendingDragSeekSnappedChapter: number | null = null;
  let pendingDragSeekRaf: number | null = null;
  let lastFilmNotchDuration = -1;
  let lastSnappedNotchIndex = -1;
  let pendingFilmSeekSec: number | null = null;
  let pendingFilmSeekAutoplay = false;
  let lastAnnouncedMessage = "";
  let pendingAnnounceRaf: number | null = null;
  let wasFilmFullscreen = false;
  let desiredPlaybackRate: number = FILM_DEFAULT_PLAYBACK_RATE;
  let playbackSessionToken = 0;
  let pendingPlayPromise: Promise<void> | null = null;

  // Smooth GPU-composited FLIP pill for chapter beat buttons (1 Detect / 2 Auto-deploy / 3 Smother)
  const filmBeatsGroup =
    filmChapters[0]?.el.closest<HTMLElement>(".film-beats") ??
    overlay?.querySelector<HTMLElement>(".film-beats") ??
    null;
  const savedBeatGroupStyles = filmBeatsGroup
    ? {
        position: filmBeatsGroup.style.position,
        isolation: filmBeatsGroup.style.isolation,
      }
    : null;
  const savedBeatButtonStyles = filmChapters.map((chapter) => ({
    el: chapter.el,
    position: chapter.el.style.position,
    zIndex: chapter.el.style.zIndex,
    backgroundColor: chapter.el.style.backgroundColor,
  }));
  const beatFlipPill: HTMLElement | null = (() => {
    if (!filmBeatsGroup || filmChapters.length === 0) return null;
    if (!filmBeatsGroup.style.position) {
      filmBeatsGroup.style.position = "relative";
    }
    filmBeatsGroup.style.isolation = "isolate";
    for (const chapter of filmChapters) {
      if (!chapter.el.style.position) {
        chapter.el.style.position = "relative";
      }
      chapter.el.style.zIndex = "1";
    }
    const existing = filmBeatsGroup.querySelector<HTMLElement>(
      "[data-film-beat-pill]",
    );
    const pill = existing ?? document.createElement("span");
    pill.className = "film-beat-flip-pill";
    pill.dataset.filmBeatPill = "true";
    pill.setAttribute("aria-hidden", "true");
    pill.style.opacity = "0";
    if (!existing) {
      filmBeatsGroup.insertBefore(pill, filmBeatsGroup.firstChild);
    }
    return pill;
  })();

  interface BeatButtonRect {
    x: number;
    y: number;
    width: number;
    height: number;
  }
  let cachedBeatRects: BeatButtonRect[] = [];
  let beatPillBaseW = 0;
  let beatPillBaseH = 0;
  let beatMetricsDirty = true;
  let beatPillMountedIndex = -1;
  let pendingLayoutSyncRaf: number | null = null;

  // Cached timeline & tooltip geometry to guarantee zero layout reflow during scrub/drag
  let cachedTrackLeft = 0;
  let cachedTrackWidth = 0;
  let cachedMinTooltipLeftPx = 0;
  let cachedMaxTooltipRightPx = 0;
  let trackMetricsDirty = true;
  const cachedTooltipWidths = new Map<number, number>();
  let lastTooltipChapterIndex = -1;
  let lastTooltipFrac = 0;
  let lastTooltipTimeStr = "";
  let lastTooltipBeatTitle = "";
  let scrubResizeObserver: ResizeObserver | null = null;

  // Cached DOM state to avoid redundant 60fps writes inside stepTicker()
  let cachedNotches: HTMLElement[] = [];
  let lastRenderedRatio = -1;
  let lastRenderedTimeText = "";
  let lastRenderedAriaNow = "";
  let lastRenderedAriaMax = "";
  let lastActiveChapterIndex = -1;
  let lastNotchPassedMask = -1;

  // Poster-to-video handoff state (prevents blank black flash before first decoded frame)
  let posterVeilEl: HTMLImageElement | null = null;
  let hasDecodedFirstFrame = false;
  let awaitingSeekFrame = false;
  let pendingVideoFrameCbId: number | null = null;
  let pendingRevealRaf1: number | null = null;
  let pendingRevealRaf2: number | null = null;
  let posterVeilHideTimer: ReturnType<typeof window.setTimeout> | null = null;
  let keyboardTooltipTimer: ReturnType<typeof window.setTimeout> | null = null;
  const handledKeyEvents = new WeakSet<KeyboardEvent>();

  const cancelPendingAnnounce = () => {
    if (pendingAnnounceRaf !== null) {
      window.cancelAnimationFrame(pendingAnnounceRaf);
      pendingAnnounceRaf = null;
    }
  };

  const announce = (message: string) => {
    if (!liveRegion || !message) return;
    cancelPendingAnnounce();
    if (message === lastAnnouncedMessage) {
      // Clear on current frame and re-apply on next frame so screen readers reliably re-announce identical status
      liveRegion.textContent = "";
      pendingAnnounceRaf = window.requestAnimationFrame(() => {
        pendingAnnounceRaf = null;
        if (liveRegion && !isDisposed()) {
          liveRegion.textContent = message;
        }
      });
      return;
    }
    lastAnnouncedMessage = message;
    liveRegion.textContent = message;
  };

  const getDuration = (): number => {
    const rawDur = video?.duration ?? FILM_FALLBACK_DURATION_SEC;
    return Number.isFinite(rawDur) && rawDur > 0
      ? rawDur
      : FILM_FALLBACK_DURATION_SEC;
  };

  const getChapterSeekSec = (chapter: FilmChapterEntry): number => {
    const parsed = Number.parseFloat(chapter.el.dataset.filmSeek ?? "");
    const rawSeek = Number.isFinite(parsed)
      ? Math.max(0, parsed)
      : chapter.fallbackSeekSec;
    const baseSeek = chapter.index === 0 && rawSeek <= 0.5 ? 0.0 : rawSeek;
    const duration = getDuration();
    return Math.min(baseSeek, Math.max(0, duration));
  };

  const getChapterName = (chapter: FilmChapterEntry): string => {
    const labelSpan = chapter.el.querySelector<HTMLElement>(
      "span:not(.film-beat-time)",
    );
    const rawText = labelSpan?.textContent?.trim();
    if (!rawText) return chapter.shortName;
    const stripped = rawText.replace(/^\d+\s+/, "").trim();
    return stripped || chapter.shortName;
  };

  const resolveChapterAt = (
    sec: number,
    toleranceSec = 0,
  ): { index: number; shortName: string; displayTitle: string; seekSec: number } => {
    if (filmChapters.length === 0) {
      let fallbackIdx = 0;
      for (let i = 0; i < FILM_CHAPTER_DEFINITIONS.length; i++) {
        const threshold =
          i === 0
            ? 0
            : Math.max(
                0,
                FILM_CHAPTER_DEFINITIONS[i].fallbackSeekSec - toleranceSec,
              );
        if (sec >= threshold) {
          fallbackIdx = i;
        }
      }
      const def = FILM_CHAPTER_DEFINITIONS[fallbackIdx];
      return {
        index: fallbackIdx,
        shortName: def.shortName,
        displayTitle: def.fallbackTitle,
        seekSec: def.fallbackSeekSec,
      };
    }

    let matchedIdx = 0;
    for (let i = 0; i < filmChapters.length; i++) {
      const seekSec = getChapterSeekSec(filmChapters[i]);
      const threshold = i === 0 ? 0 : Math.max(0, seekSec - toleranceSec);
      if (sec >= threshold) {
        matchedIdx = i;
      }
    }
    const chapter = filmChapters[matchedIdx];
    const labelSpan = chapter.el.querySelector<HTMLElement>(
      "span:not(.film-beat-time)",
    );
    const displayTitle =
      labelSpan?.textContent?.trim() || chapter.fallbackTitle;
    return {
      index: matchedIdx,
      shortName: getChapterName(chapter),
      displayTitle,
      seekSec: getChapterSeekSec(chapter),
    };
  };

  const cancelFirstFrameReveal = () => {
    if (pendingVideoFrameCbId !== null && mediaVideo?.cancelVideoFrameCallback) {
      try {
        mediaVideo.cancelVideoFrameCallback(pendingVideoFrameCbId);
      } catch {
        // Ignore cancellation errors if media was reset
      }
    }
    pendingVideoFrameCbId = null;

    if (pendingRevealRaf1 !== null) {
      window.cancelAnimationFrame(pendingRevealRaf1);
      pendingRevealRaf1 = null;
    }
    if (pendingRevealRaf2 !== null) {
      window.cancelAnimationFrame(pendingRevealRaf2);
      pendingRevealRaf2 = null;
    }
    if (posterVeilHideTimer !== null) {
      window.clearTimeout(posterVeilHideTimer);
      posterVeilHideTimer = null;
    }
  };

  const clearKeyboardTooltipTimer = () => {
    if (keyboardTooltipTimer !== null) {
      window.clearTimeout(keyboardTooltipTimer);
      keyboardTooltipTimer = null;
    }
  };

  const cancelPendingDragSeek = () => {
    if (pendingDragSeekRaf !== null) {
      window.cancelAnimationFrame(pendingDragSeekRaf);
      pendingDragSeekRaf = null;
    }
    pendingDragSeekSec = null;
    pendingDragSeekSnappedChapter = null;
  };

  const cancelAllPendingAsyncWork = () => {
    cancelFirstFrameReveal();
    cancelPendingDragSeek();
    cancelPendingAnnounce();
    clearKeyboardTooltipTimer();
    if (pendingLayoutSyncRaf !== null) {
      window.cancelAnimationFrame(pendingLayoutSyncRaf);
      pendingLayoutSyncRaf = null;
    }
    if (beatFlipPill) {
      gsap.killTweensOf(beatFlipPill);
    }
  };

  const ensurePosterVeil = (): HTMLImageElement | null => {
    if (!filmFrame || !video) return null;
    if (posterVeilEl && filmFrame.contains(posterVeilEl)) {
      return posterVeilEl;
    }
    const existing = filmFrame.querySelector<HTMLImageElement>(
      ".film-poster-veil",
    );
    const img = existing ?? document.createElement("img");
    img.className = "film-poster-veil";
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.decoding = "sync";
    if ("fetchPriority" in img) {
      (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority =
        "high";
    }
    img.style.opacity = "1";
    // Keep transparent until the WebP poster decodes so the instant inline SVG flame poster stays visible
    img.classList.toggle("is-loaded", img.complete && img.naturalWidth > 0);

    if (!existing) {
      img.addEventListener(
        "load",
        () => {
          img.classList.add("is-loaded");
          const deferredPoster = video.dataset.poster?.trim();
          if (deferredPoster && video.getAttribute("poster") !== deferredPoster) {
            video.poster = deferredPoster;
          }
        },
        { signal },
      );
      img.addEventListener(
        "error",
        () => {
          img.hidden = true;
          img.style.opacity = "0";
        },
        { signal },
      );
      video.insertAdjacentElement("afterend", img);
    }

    posterVeilEl = img;
    return img;
  };

  const showPosterVeil = () => {
    cancelFirstFrameReveal();
    hasDecodedFirstFrame = false;
    const veil = ensurePosterVeil();
    if (!veil || !video) return;
    const deferredPoster = video.dataset.poster?.trim();
    if (deferredPoster && veil.getAttribute("src") !== deferredPoster) {
      veil.src = deferredPoster;
    }
    veil.style.transition = "none";
    veil.hidden = false;
    veil.style.opacity = "1";
  };

  const revealDecodedVideoFrame = () => {
    if (isDisposed() || !isOpen || awaitingSeekFrame) return;
    if (hasDecodedFirstFrame) return;
    if (!video || video.readyState < 2) return;
    hasDecodedFirstFrame = true;

    const veil = posterVeilEl;
    if (!veil || veil.hidden) return;

    const fadeMs = prefersReducedMotion()
      ? FILM_VEIL_REDUCED_FADE_MS
      : FILM_VEIL_FADE_MS;
    veil.style.transition = `opacity ${fadeMs}ms cubic-bezier(0.16, 1, 0.3, 1)`;
    veil.style.opacity = "0";
    if (posterVeilHideTimer !== null) {
      window.clearTimeout(posterVeilHideTimer);
    }
    posterVeilHideTimer = window.setTimeout(() => {
      posterVeilHideTimer = null;
      if (hasDecodedFirstFrame && posterVeilEl) {
        posterVeilEl.hidden = true;
      }
    }, fadeMs + 30);
  };

  const armFirstFrameReveal = () => {
    if (!mediaVideo || isDisposed() || !isOpen) return;
    if (hasDecodedFirstFrame && !awaitingSeekFrame) return;
    cancelFirstFrameReveal();

    // Only wait on requestVideoFrameCallback while actively playing;
    // when paused (e.g. autoplay blocked or paused scrub), rVFC does not fire,
    // so fall back to dual-rAF once readyState >= 2 to avoid trapping the veil.
    if (
      !mediaVideo.paused &&
      !mediaVideo.ended &&
      typeof mediaVideo.requestVideoFrameCallback === "function"
    ) {
      pendingVideoFrameCbId = mediaVideo.requestVideoFrameCallback(() => {
        pendingVideoFrameCbId = null;
        if (isDisposed() || !isOpen) return;
        if (awaitingSeekFrame || mediaVideo.readyState < 2) {
          armFirstFrameReveal();
          return;
        }
        revealDecodedVideoFrame();
      });
      return;
    }

    if (mediaVideo.readyState >= 2 && !awaitingSeekFrame) {
      pendingRevealRaf1 = window.requestAnimationFrame(() => {
        pendingRevealRaf1 = null;
        pendingRevealRaf2 = window.requestAnimationFrame(() => {
          pendingRevealRaf2 = null;
          revealDecodedVideoFrame();
        });
      });
    }
  };

  const activateVideo = () => {
    if (!video) return;
    if (!hasDecodedFirstFrame || video.readyState < 2) {
      showPosterVeil();
    }
    ensureVideoSourceLoaded(video, source, videoUrl);
    if (video.preload === "none") {
      video.preload = "metadata";
      video.setAttribute("preload", "metadata");
    }
    if (video.error || (video.readyState === 0 && video.networkState === 0)) {
      video.load();
    }
    if (Math.abs(video.playbackRate - desiredPlaybackRate) > 0.01) {
      video.playbackRate = desiredPlaybackRate;
      video.defaultPlaybackRate = desiredPlaybackRate;
    }
  };

  const syncDurationBadge = () => {
    if (!filmTopbarEyebrow || !video) return;
    const rawDur = video.duration;
    if (!Number.isFinite(rawDur) || rawDur <= 0) return;
    const roundedSec = Math.max(1, Math.round(rawDur));
    filmTopbarEyebrow.textContent = `AI action film, 1080p, ${roundedSec}\u00A0s`;
  };

  const ensureChapterNotches = (): HTMLElement[] => {
    if (!filmProgressTrack) return [];
    const existing = Array.from(
      filmProgressTrack.querySelectorAll<HTMLElement>(
        ".film-beat-notch, .film-progress-notch, .film-progress-tick",
      ),
    );
    const targetCount = Math.max(
      filmChapters.length,
      FILM_CHAPTER_DEFINITIONS.length,
    );
    if (existing.length >= targetCount) return existing;

    const insertBeforeEl =
      filmProgressTrack.querySelector<HTMLElement>(".film-progress-hover") ??
      filmProgressThumb;
    for (let i = existing.length; i < targetCount; i++) {
      const notch = document.createElement("span");
      notch.className = "film-beat-notch";
      notch.dataset.beatTick = String(i + 1);
      notch.setAttribute("aria-hidden", "true");
      if (insertBeforeEl) {
        filmProgressTrack.insertBefore(notch, insertBeforeEl);
      } else {
        filmProgressTrack.appendChild(notch);
      }
      existing.push(notch);
    }
    return existing;
  };

  const syncBeatNotches = (currentDisplaySec?: number) => {
    if (!filmProgressTrack) return;
    const duration = getDuration();
    if (!(duration > 0)) return;
    lastFilmNotchDuration = duration;

    const notches = ensureChapterNotches();
    cachedNotches = notches;
    lastNotchPassedMask = -1;
    if (notches.length === 0) return;

    const chapterSeeks =
      filmChapters.length > 0
        ? filmChapters.map((chapter) => ({
            seekSec: getChapterSeekSec(chapter),
            name: getChapterName(chapter),
          }))
        : FILM_CHAPTER_DEFINITIONS.map((def) => ({
            seekSec: Math.min(def.fallbackSeekSec, duration),
            name: def.shortName,
          }));
    const nonZeroSeeks = chapterSeeks.filter((entry) => entry.seekSec > 0);
    const compareSec =
      currentDisplaySec ??
      scrubPreviewSec ??
      pendingFilmSeekSec ??
      video?.currentTime ??
      0;

    let passedMask = 0;
    notches.forEach((notch, idx) => {
      let resolved: { seekSec: number; name: string } | null = null;
      if (notch.dataset.beatTick) {
        const tickNum = Number.parseInt(notch.dataset.beatTick, 10);
        if (
          Number.isFinite(tickNum) &&
          tickNum >= 1 &&
          tickNum <= chapterSeeks.length
        ) {
          resolved = chapterSeeks[tickNum - 1];
        }
      } else if (notch.dataset.beatIndex) {
        const beatIdx = Number.parseInt(notch.dataset.beatIndex, 10);
        if (
          Number.isFinite(beatIdx) &&
          beatIdx >= 0 &&
          beatIdx < chapterSeeks.length
        ) {
          resolved = chapterSeeks[beatIdx];
        }
      } else {
        const explicitSeek = Number.parseFloat(notch.dataset.filmSeek ?? "");
        if (Number.isFinite(explicitSeek)) {
          resolved = {
            seekSec: Math.max(0, Math.min(explicitSeek, duration)),
            name: resolveChapterAt(explicitSeek, FILM_CHAPTER_SNAP_TOLERANCE_SEC).shortName,
          };
        } else if (notches.length === chapterSeeks.length) {
          resolved = chapterSeeks[idx] ?? null;
        } else if (notches.length === nonZeroSeeks.length) {
          resolved = nonZeroSeeks[idx] ?? null;
        } else {
          resolved = chapterSeeks[idx + 1] ?? chapterSeeks[idx] ?? null;
        }
      }

      if (resolved) {
        const pct = Math.max(
          0,
          Math.min(100, (resolved.seekSec / duration) * 100),
        );
        notch.style.left = `${pct.toFixed(4)}%`;
        notch.dataset.filmSeek = resolved.seekSec.toFixed(2);
        notch.dataset.chapterName = resolved.name;
        const isPassed =
          resolved.seekSec > 0 &&
          compareSec >= resolved.seekSec - FILM_CHAPTER_SNAP_TOLERANCE_SEC;
        if (isPassed) {
          passedMask |= 1 << idx;
        }
        notch.classList.toggle("is-passed", isPassed);
      }
    });
    lastNotchPassedMask = passedMask;

    for (const chapter of filmChapters) {
      const timeEl = chapter.el.querySelector<HTMLElement>(".film-beat-time");
      if (timeEl) {
        timeEl.textContent = formatFilmShortClock(getChapterSeekSec(chapter));
      }
    }
  };

  const isMediaActivelyPlaying = (): boolean =>
    Boolean(
      video &&
        isOpen &&
        !isDisposed() &&
        !isDocumentHidden() &&
        !video.paused &&
        !video.ended &&
        !isMediaWaiting &&
        hasPlayingConfirmed &&
        video.readyState >= 2,
    );

  const syncPlayButtonIcons = (btn: HTMLElement | null, isPlaying: boolean) => {
    if (!btn) return;
    const playIcon = btn.querySelector<SVGElement>(".film-icon-play");
    const pauseIcon = btn.querySelector<SVGElement>(".film-icon-pause");
    if (playIcon) {
      playIcon.style.display = isPlaying ? "none" : "block";
    }
    if (pauseIcon) {
      pauseIcon.style.display = isPlaying ? "block" : "none";
    }
  };

  const syncPlayUI = () => {
    const isPlaying = Boolean(
      video &&
        isOpen &&
        !isDisposed() &&
        !isDocumentHidden() &&
        !video.paused &&
        !video.ended &&
        !isMediaWaiting &&
        hasPlayingConfirmed &&
        video.readyState >= 2,
    );
    const playbackState = isPlaying
      ? "playing"
      : video?.ended
        ? "ended"
        : isMediaWaiting && video && !video.paused
          ? "waiting"
          : "paused";
    if (filmPlayBtn) {
      filmPlayBtn.classList.toggle("is-playing", isPlaying);
      filmPlayBtn.setAttribute("aria-pressed", isPlaying ? "true" : "false");
      filmPlayBtn.setAttribute(
        "aria-label",
        isPlaying ? "Pause AI action film" : "Play AI action film",
      );
      filmPlayBtn.dataset.playbackState = playbackState;
      syncPlayButtonIcons(filmPlayBtn, isPlaying);
    }
    if (filmBarPlayBtn) {
      filmBarPlayBtn.classList.toggle("is-playing", isPlaying);
      filmBarPlayBtn.classList.toggle("is-active", isPlaying);
      filmBarPlayBtn.setAttribute("aria-pressed", isPlaying ? "true" : "false");
      filmBarPlayBtn.setAttribute(
        "aria-label",
        isPlaying ? "Pause AI action film" : "Play AI action film",
      );
      filmBarPlayBtn.dataset.playbackState = playbackState;
      syncPlayButtonIcons(filmBarPlayBtn, isPlaying);
      setButtonLabelPreservingIcons(
        filmBarPlayBtn,
        "[data-play-label], .film-play-label, .film-bar-play-label, .film-btn-label",
        isPlaying ? "Pause" : "Play",
      );
    }
    overlay?.classList.toggle("is-playing", isPlaying);
    filmCard?.classList.toggle("is-playing", isPlaying);
    filmFrame?.classList.toggle("is-playing", isPlaying);
    if (video?.parentElement && video.parentElement !== filmFrame) {
      video.parentElement.classList.toggle("is-playing", isPlaying);
    }
  };

  const syncThumbPosition = (ratio: number) => {
    if (!filmProgressThumb) return;
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    if (cachedTrackWidth > 0) {
      const xPx = clampedRatio * cachedTrackWidth;
      const scale = filmTrackDragging || pointerOverTrack ? 1.16 : 0.92;
      filmProgressThumb.style.left = "0px";
      filmProgressThumb.style.transform = `translate3d(${xPx.toFixed(2)}px, -50%, 0) translateX(-50%) scale(${scale})`;
    } else {
      filmProgressThumb.style.left = `${(clampedRatio * 100).toFixed(3)}%`;
      filmProgressThumb.style.transform = "";
    }
  };

  const refreshBeatPillMetrics = () => {
    if (!filmBeatsGroup || !beatFlipPill || filmChapters.length === 0) return;
    const groupRect = filmBeatsGroup.getBoundingClientRect();
    if (groupRect.width <= 0 || groupRect.height <= 0) {
      cachedBeatRects = [];
      beatPillBaseW = 0;
      beatPillBaseH = 0;
      beatMetricsDirty = true;
      return;
    }
    const nextRects: BeatButtonRect[] = [];
    for (const chapter of filmChapters) {
      const btnRect = chapter.el.getBoundingClientRect();
      if (btnRect.width <= 0 || btnRect.height <= 0) {
        cachedBeatRects = [];
        beatPillBaseW = 0;
        beatPillBaseH = 0;
        beatMetricsDirty = true;
        return;
      }
      nextRects.push({
        x: btnRect.left - groupRect.left,
        y: btnRect.top - groupRect.top,
        width: btnRect.width,
        height: btnRect.height,
      });
    }
    cachedBeatRects = nextRects;
    beatPillBaseW = nextRects[0].width;
    beatPillBaseH = nextRects[0].height;
    beatFlipPill.style.width = `${beatPillBaseW.toFixed(2)}px`;
    beatFlipPill.style.height = `${beatPillBaseH.toFixed(2)}px`;
    beatMetricsDirty = false;
  };

  const syncBeatPill = (activeIndex: number, animate: boolean) => {
    if (!beatFlipPill || filmChapters.length === 0) return;
    // Skip forced layout reads while the Action Film overlay is closed
    if (!isOpen) return;
    if (beatMetricsDirty || cachedBeatRects.length !== filmChapters.length) {
      refreshBeatPillMetrics();
    }
    const clampedIdx = Math.max(0, Math.min(filmChapters.length - 1, activeIndex));
    const targetRect = cachedBeatRects[clampedIdx];
    if (!targetRect || beatPillBaseW <= 0 || beatPillBaseH <= 0) {
      beatFlipPill.style.opacity = "0";
      for (const chapter of filmChapters) {
        chapter.el.style.backgroundColor = "";
      }
      return;
    }

    for (let i = 0; i < filmChapters.length; i++) {
      filmChapters[i].el.style.backgroundColor =
        i === clampedIdx ? "transparent" : "";
    }
    beatFlipPill.style.opacity = "1";

    const scaleX = targetRect.width / beatPillBaseW;
    const scaleY = targetRect.height / beatPillBaseH;
    const shouldAnimate =
      animate &&
      isOpen &&
      !prefersReducedMotion() &&
      beatPillMountedIndex >= 0 &&
      beatPillMountedIndex !== clampedIdx;

    if (!shouldAnimate) {
      gsap.killTweensOf(beatFlipPill);
      gsap.set(beatFlipPill, {
        x: targetRect.x,
        y: targetRect.y,
        scaleX,
        scaleY,
        force3D: true,
      });
    } else {
      gsap.to(beatFlipPill, {
        x: targetRect.x,
        y: targetRect.y,
        scaleX,
        scaleY,
        duration: filmTrackDragging ? 0.18 : 0.34,
        ease: filmTrackDragging ? "power3.out" : "expo.out",
        overwrite: "auto",
        force3D: true,
      });
    }
    beatPillMountedIndex = clampedIdx;
  };

  const scheduleLayoutSync = () => {
    if (!isOpen || isDisposed() || pendingLayoutSyncRaf !== null) return;
    pendingLayoutSyncRaf = window.requestAnimationFrame(() => {
      pendingLayoutSyncRaf = null;
      if (!isOpen || isDisposed()) return;
      refreshTrackMetrics();
      if (lastRenderedRatio >= 0) {
        syncThumbPosition(lastRenderedRatio);
      }
      beatMetricsDirty = true;
      if (lastActiveChapterIndex >= 0) {
        syncBeatPill(lastActiveChapterIndex, false);
      }
    });
  };

  const syncSnappedNotchHighlight = (snappedChapterIndex: number | null) => {
    const nextIdx = snappedChapterIndex ?? -1;
    if (nextIdx === lastSnappedNotchIndex) return;
    lastSnappedNotchIndex = nextIdx;
    for (let i = 0; i < cachedNotches.length; i++) {
      const notch = cachedNotches[i];
      const tickNum = Number.parseInt(notch.dataset.beatTick ?? "", 10);
      const chapterIdx = Number.isFinite(tickNum) ? tickNum - 1 : i;
      const isSnapped = nextIdx >= 0 && chapterIdx === nextIdx;
      notch.classList.toggle("is-snapped", isSnapped);
    }
  };

  const syncFullscreenUI = (announceTransition = false) => {
    const fsEl = document.fullscreenElement;
    const isFs = Boolean(
      fsEl && (fsEl === video || (overlay && overlay.contains(fsEl))),
    );
    if (announceTransition && isFs !== wasFilmFullscreen) {
      announce(isFs ? "Entered fullscreen" : "Exited fullscreen");
    }
    wasFilmFullscreen = isFs;
    if (!filmFullscreenBtn) return;
    filmFullscreenBtn.classList.toggle("is-active", isFs);
    filmFullscreenBtn.setAttribute("aria-pressed", isFs ? "true" : "false");
    filmFullscreenBtn.setAttribute(
      "aria-label",
      isFs
        ? "Exit fullscreen AI action film"
        : "Enter fullscreen AI action film",
    );
    setButtonLabelPreservingIcons(
      filmFullscreenBtn,
      "[data-fullscreen-label], .film-fullscreen-label, .film-btn-label",
      isFs ? "Exit" : "Fullscreen",
    );
  };

  const exitFilmFullscreenIfActive = () => {
    const fsEl = document.fullscreenElement;
    if (fsEl && (fsEl === video || (overlay && overlay.contains(fsEl)))) {
      void document.exitFullscreen?.().catch(() => {
        syncFullscreenUI();
      });
    }
  };

  const toggleFullscreen = () => {
    if (!mediaVideo) return;
    onUserInteraction();
    const fsEl = document.fullscreenElement;
    if (fsEl) {
      void document.exitFullscreen?.().catch(() => {
        syncFullscreenUI();
      });
      return;
    }
    const target = filmCard ?? mediaVideo;
    if (typeof target.requestFullscreen === "function") {
      void target.requestFullscreen().catch(() => {
        mediaVideo.webkitEnterFullscreen?.();
      });
    } else {
      mediaVideo.webkitEnterFullscreen?.();
    }
  };

  const syncProgressUI = (
    overrideSec?: number,
    forcedChapterIndex?: number,
  ) => {
    const duration = getDuration();
    const rawCurrent =
      overrideSec ??
      scrubPreviewSec ??
      (pendingFilmSeekSec !== null ? pendingFilmSeekSec : video?.currentTime ?? 0);
    const current = Math.max(0, Math.min(duration, rawCurrent));

    if (Math.abs(duration - lastFilmNotchDuration) > 0.001) {
      syncBeatNotches(current);
    } else if (cachedNotches.length > 0) {
      let passedMask = 0;
      for (let i = 0; i < cachedNotches.length; i++) {
        const seekSec = Number.parseFloat(cachedNotches[i].dataset.filmSeek ?? "");
        if (
          Number.isFinite(seekSec) &&
          seekSec > 0 &&
          current >= seekSec - FILM_CHAPTER_SNAP_TOLERANCE_SEC
        ) {
          passedMask |= 1 << i;
        }
      }
      if (passedMask !== lastNotchPassedMask) {
        lastNotchPassedMask = passedMask;
        for (let i = 0; i < cachedNotches.length; i++) {
          const isPassed = (passedMask & (1 << i)) !== 0;
          cachedNotches[i].classList.toggle("is-passed", isPassed);
        }
      }
    }

    const ratio = duration > 0 ? Math.max(0, Math.min(1, current / duration)) : 0;
    if (Math.abs(ratio - lastRenderedRatio) > 0.0002) {
      lastRenderedRatio = ratio;
      const pctStr = `${(ratio * 100).toFixed(3)}%`;
      if (filmProgressFill) {
        filmProgressFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
      syncThumbPosition(ratio);
      if (filmProgressTrack) {
        filmProgressTrack.style.setProperty("--film-progress", pctStr);
      }
    }

    const resolvedChapter = resolveChapterAt(
      current,
      FILM_CHAPTER_SNAP_TOLERANCE_SEC,
    );
    const activeChapter =
      forcedChapterIndex !== undefined &&
      forcedChapterIndex >= 0 &&
      forcedChapterIndex <
        Math.max(filmChapters.length, FILM_CHAPTER_DEFINITIONS.length)
        ? (() => {
            const chapter = filmChapters[forcedChapterIndex];
            if (chapter) {
              const labelSpan = chapter.el.querySelector<HTMLElement>(
                "span:not(.film-beat-time)",
              );
              return {
                index: forcedChapterIndex,
                shortName: getChapterName(chapter),
                displayTitle:
                  labelSpan?.textContent?.trim() || chapter.fallbackTitle,
                seekSec: getChapterSeekSec(chapter),
              };
            }
            const def = FILM_CHAPTER_DEFINITIONS[forcedChapterIndex];
            return {
              index: forcedChapterIndex,
              shortName: def.shortName,
              displayTitle: def.fallbackTitle,
              seekSec: def.fallbackSeekSec,
            };
          })()
        : resolvedChapter;

    const timeText = `${formatFilmDisplayClock(current, duration)} / ${formatFilmClock(duration)}`;
    const ariaMax = String(Math.round(duration));
    const ariaNow = current.toFixed(1);

    if (filmProgressTrack) {
      if (ariaMax !== lastRenderedAriaMax) {
        lastRenderedAriaMax = ariaMax;
        filmProgressTrack.setAttribute("aria-valuemax", ariaMax);
      }
      if (
        ariaNow !== lastRenderedAriaNow ||
        activeChapter.index !== lastActiveChapterIndex
      ) {
        lastRenderedAriaNow = ariaNow;
        filmProgressTrack.setAttribute("aria-valuenow", ariaNow);
        filmProgressTrack.setAttribute(
          "aria-valuetext",
          `${timeText}, ${activeChapter.displayTitle}`,
        );
      }
    }

    if (filmTimeReadout && timeText !== lastRenderedTimeText) {
      lastRenderedTimeText = timeText;
      filmTimeReadout.textContent = timeText;
    }

    if (activeChapter.index !== lastActiveChapterIndex) {
      const hadPreviousChapter = lastActiveChapterIndex !== -1;
      lastActiveChapterIndex = activeChapter.index;
      filmChapters.forEach((chapter, idx) => {
        const isActive = idx === activeChapter.index;
        chapter.el.classList.toggle("is-active", isActive);
        chapter.el.setAttribute("aria-pressed", isActive ? "true" : "false");
      });
      syncBeatPill(activeChapter.index, isOpen && hadPreviousChapter);
    }
  };

  const refreshTrackMetrics = () => {
    if (!filmProgressTrack) return;
    const trackRect = filmProgressTrack.getBoundingClientRect();
    cachedTrackLeft = trackRect.left;
    cachedTrackWidth = trackRect.width;
    if (filmCard && trackRect.width > 0) {
      const cardRect = filmCard.getBoundingClientRect();
      if (cardRect.width > 0) {
        const cardSafeLeft = cardRect.left + FILM_CARD_TOOLTIP_INSET_PX;
        const cardSafeRight = cardRect.right - FILM_CARD_TOOLTIP_INSET_PX;
        cachedMinTooltipLeftPx = Math.max(0, cardSafeLeft - trackRect.left);
        cachedMaxTooltipRightPx = Math.min(
          trackRect.width,
          cardSafeRight - trackRect.left,
        );
      } else {
        cachedMinTooltipLeftPx = 0;
        cachedMaxTooltipRightPx = trackRect.width;
      }
    } else {
      cachedMinTooltipLeftPx = 0;
      cachedMaxTooltipRightPx = trackRect.width;
    }
    if (filmScrubTooltip && cachedMaxTooltipRightPx > cachedMinTooltipLeftPx) {
      filmScrubTooltip.style.maxWidth = `${Math.max(48, Math.floor(cachedMaxTooltipRightPx - cachedMinTooltipLeftPx))}px`;
    }
    trackMetricsDirty = false;
  };

  const getTooltipWidth = (
    chapterIndex: number,
    timeStr: string,
    displayTitle: string,
  ): number => {
    const cached = cachedTooltipWidths.get(chapterIndex);
    if (cached !== undefined && cached > 0) return cached;

    // Measure once per chapter index (max 3 total per layout) for pixel-exact
    // clamping on the very first hover/scrub frame with zero ongoing reflow.
    if (filmScrubTooltip && !filmScrubTooltip.hidden) {
      const measured =
        filmScrubTooltip.getBoundingClientRect().width ||
        filmScrubTooltip.offsetWidth;
      if (measured > 0) {
        cachedTooltipWidths.set(chapterIndex, measured);
        return measured;
      }
    }

    const charCount = timeStr.length + 1 + displayTitle.length;
    return Math.ceil(charCount * 7.8 + 18);
  };

  const applyScrubTooltipTransform = (frac: number, tooltipWidth: number) => {
    if (!filmScrubTooltip) return;
    const clampedFrac = Math.max(0, Math.min(1, frac));
    if (cachedTrackWidth > 0) {
      const span = cachedMaxTooltipRightPx - cachedMinTooltipLeftPx;
      let clampedLeftPx: number;
      if (tooltipWidth > 0 && span > 0) {
        if (tooltipWidth >= span) {
          clampedLeftPx = cachedMinTooltipLeftPx + (span - tooltipWidth) * 0.5;
        } else {
          const desiredLeftPx =
            clampedFrac * cachedTrackWidth - tooltipWidth * 0.5;
          clampedLeftPx = Math.max(
            cachedMinTooltipLeftPx,
            Math.min(cachedMaxTooltipRightPx - tooltipWidth, desiredLeftPx),
          );
        }
      } else {
        clampedLeftPx = clampedFrac * cachedTrackWidth;
      }
      filmScrubTooltip.style.transform = `translate3d(${clampedLeftPx.toFixed(1)}px, 0, 0)`;
    } else {
      const fallbackPct = Math.max(12, Math.min(88, clampedFrac * 100));
      filmScrubTooltip.style.setProperty(
        "--scrub-x",
        `${fallbackPct.toFixed(2)}%`,
      );
    }
  };

  const hideScrubHover = (forceHidden = false) => {
    clearKeyboardTooltipTimer();
    const wasHovering = filmTrackHovering;
    filmTrackHovering = false;
    syncSnappedNotchHighlight(null);
    filmProgressTrack?.classList.remove("is-hovering");
    if (filmScrubTooltip) {
      filmScrubTooltip.classList.remove("is-visible");
      if (forceHidden) {
        filmScrubTooltip.hidden = true;
      }
    }
    if (wasHovering) {
      syncProgressUI();
    }
  };

  const resolveTrackPosition = (
    clientX: number,
    disableSnap = false,
  ): TrackHitResult => {
    const duration = getDuration();
    if (cachedTrackWidth <= 0 || !(duration > 0)) {
      return { sec: 0, frac: 0, snappedChapterIndex: null };
    }
    const rawFrac = Math.max(
      0,
      Math.min(1, (clientX - cachedTrackLeft) / cachedTrackWidth),
    );
    const rawPx = rawFrac * cachedTrackWidth;

    if (!disableSnap) {
      const chapterCount = Math.max(
        filmChapters.length,
        FILM_CHAPTER_DEFINITIONS.length,
      );
      let bestIndex: number | null = null;
      let bestSeekSec = 0;
      let bestDistPx = Number.POSITIVE_INFINITY;

      for (let i = 0; i < chapterCount; i++) {
        const chapter = filmChapters[i];
        const seekSec = chapter
          ? getChapterSeekSec(chapter)
          : Math.min(
              FILM_CHAPTER_DEFINITIONS[i]?.fallbackSeekSec ?? 0,
              duration,
            );
        const markerPx = (seekSec / duration) * cachedTrackWidth;
        const snapRadius =
          seekSec > 0 ? FILM_CHAPTER_SNAP_RADIUS_PX : FILM_START_SNAP_RADIUS_PX;
        const distPx = Math.abs(rawPx - markerPx);
        if (distPx <= snapRadius && distPx < bestDistPx) {
          bestDistPx = distPx;
          bestIndex = i;
          bestSeekSec = seekSec;
        }
      }

      if (bestIndex !== null) {
        return {
          sec: bestSeekSec,
          frac: Math.max(0, Math.min(1, bestSeekSec / duration)),
          snappedChapterIndex: bestIndex,
        };
      }
    }

    return {
      sec: rawFrac * duration,
      frac: rawFrac,
      snappedChapterIndex: null,
    };
  };

  const positionAndShowScrubTooltip = (
    hoverSec: number,
    frac: number,
    snappedChapterIndex: number | null = null,
  ) => {
    if (!filmProgressTrack) return;
    const clampedFrac = Math.max(0, Math.min(1, frac));
    const pctStr = `${(clampedFrac * 100).toFixed(3)}%`;

    filmTrackHovering = true;
    filmProgressTrack.classList.add("is-hovering");
    syncSnappedNotchHighlight(snappedChapterIndex);
    if (filmProgressHover && cachedTrackWidth > 0) {
      filmProgressHover.style.transform = `translate3d(${Math.max(0, clampedFrac * cachedTrackWidth - 0.5).toFixed(1)}px, 0, 0)`;
    } else {
      filmProgressTrack.style.setProperty("--hover-x", pctStr);
    }

    if (filmScrubTooltip) {
      const timeStr = formatFilmScrubTime(hoverSec);
      const chapter =
        snappedChapterIndex !== null &&
        snappedChapterIndex >= 0 &&
        snappedChapterIndex < filmChapters.length
          ? (() => {
              const ch = filmChapters[snappedChapterIndex];
              const labelSpan = ch.el.querySelector<HTMLElement>(
                "span:not(.film-beat-time)",
              );
              return {
                index: snappedChapterIndex,
                shortName: getChapterName(ch),
                displayTitle:
                  labelSpan?.textContent?.trim() || ch.fallbackTitle,
                seekSec: getChapterSeekSec(ch),
              };
            })()
          : resolveChapterAt(hoverSec, FILM_CHAPTER_SNAP_TOLERANCE_SEC);
      lastTooltipChapterIndex = chapter.index;
      lastTooltipFrac = clampedFrac;

      if (tooltipTimeEl && tooltipBeatEl) {
        if (timeStr !== lastTooltipTimeStr) {
          lastTooltipTimeStr = timeStr;
          tooltipTimeEl.textContent = timeStr;
        }
        if (chapter.displayTitle !== lastTooltipBeatTitle) {
          lastTooltipBeatTitle = chapter.displayTitle;
          tooltipBeatEl.textContent = chapter.displayTitle;
        }
      } else {
        const nextText = `${timeStr} ${chapter.displayTitle}`;
        if (nextText !== lastTooltipTimeStr) {
          lastTooltipTimeStr = nextText;
          filmScrubTooltip.textContent = nextText;
        }
      }

      if (filmScrubTooltip.hidden) {
        filmScrubTooltip.hidden = false;
      }
      const tooltipWidth = getTooltipWidth(
        chapter.index,
        timeStr,
        chapter.displayTitle,
      );
      applyScrubTooltipTransform(clampedFrac, tooltipWidth);
      filmScrubTooltip.classList.add("is-visible");
    }
  };

  const updateScrubHover = (
    clientX: number,
    refreshMetrics = false,
    disableSnap = false,
  ) => {
    if (!filmProgressTrack) return;
    clearKeyboardTooltipTimer();
    if (refreshMetrics || trackMetricsDirty || cachedTrackWidth <= 0) {
      refreshTrackMetrics();
    }
    if (cachedTrackWidth <= 0) return;
    const hit = resolveTrackPosition(clientX, disableSnap);
    positionAndShowScrubTooltip(hit.sec, hit.frac, hit.snappedChapterIndex);
  };

  const showScrubPreviewAtSec = (
    targetSec: number,
    autoHideMs = 0,
    snappedChapterIndex: number | null = null,
  ) => {
    if (!filmProgressTrack) return;
    clearKeyboardTooltipTimer();
    if (trackMetricsDirty || cachedTrackWidth <= 0) {
      refreshTrackMetrics();
    }
    const duration = getDuration();
    const clampedSec = Math.max(0, Math.min(duration, targetSec));
    const frac = duration > 0 ? clampedSec / duration : 0;
    positionAndShowScrubTooltip(clampedSec, frac, snappedChapterIndex);

    if (autoHideMs > 0) {
      keyboardTooltipTimer = window.setTimeout(() => {
        keyboardTooltipTimer = null;
        if (!filmTrackDragging && !pointerOverTrack) {
          hideScrubHover();
        }
      }, autoHideMs);
    }
  };

  let scrubResizeObserving = false;
  const startScrubResizeObserver = () => {
    if (scrubResizeObserving || typeof ResizeObserver === "undefined") return;
    if (!scrubResizeObserver) {
      scrubResizeObserver = new ResizeObserver((entries) => {
        if (isDisposed()) return;
        let layoutChanged = false;
        for (const entry of entries) {
          if (entry.target === filmScrubTooltip) {
            const boxWidth =
              entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
            if (boxWidth > 0 && lastTooltipChapterIndex >= 0) {
              const prev = cachedTooltipWidths.get(lastTooltipChapterIndex);
              if (prev === undefined || Math.abs(prev - boxWidth) > 0.5) {
                cachedTooltipWidths.set(lastTooltipChapterIndex, boxWidth);
                if (filmTrackHovering && cachedTrackWidth > 0) {
                  applyScrubTooltipTransform(lastTooltipFrac, boxWidth);
                }
              }
            }
          } else {
            trackMetricsDirty = true;
            beatMetricsDirty = true;
            cachedTooltipWidths.clear();
            layoutChanged = true;
          }
        }
        if (layoutChanged && isOpen) {
          scheduleLayoutSync();
        }
      });
      signal.addEventListener(
        "abort",
        () => {
          scrubResizeObserver?.disconnect();
          scrubResizeObserver = null;
          scrubResizeObserving = false;
        },
        { once: true },
      );
    }
    if (filmProgressTrack) scrubResizeObserver.observe(filmProgressTrack);
    if (filmCard) scrubResizeObserver.observe(filmCard);
    if (filmBeatsGroup) scrubResizeObserver.observe(filmBeatsGroup);
    if (filmScrubTooltip) scrubResizeObserver.observe(filmScrubTooltip);
    scrubResizeObserving = true;
  };
  const stopScrubResizeObserver = () => {
    if (!scrubResizeObserving) return;
    scrubResizeObserver?.disconnect();
    scrubResizeObserving = false;
  };

  const syncMuteUI = () => {
    if (!btnFilmMute || !video) return;
    const isMuted = video.muted;
    btnFilmMute.classList.toggle("is-muted", isMuted);
    btnFilmMute.classList.toggle("is-active", !isMuted);
    btnFilmMute.setAttribute("aria-pressed", isMuted ? "true" : "false");
    btnFilmMute.setAttribute(
      "aria-label",
      isMuted ? "Unmute audio" : "Mute audio",
    );
    const mutedIcon = btnFilmMute.querySelector<SVGElement>(".film-icon-muted");
    const unmutedIcon =
      btnFilmMute.querySelector<SVGElement>(".film-icon-unmuted");
    if (mutedIcon) {
      mutedIcon.style.display = isMuted ? "block" : "none";
    }
    if (unmutedIcon) {
      unmutedIcon.style.display = isMuted ? "none" : "block";
    }
    setButtonLabelPreservingIcons(
      btnFilmMute,
      "[data-mute-label], .film-mute-label, .film-btn-label",
      isMuted ? "Muted" : "Sound on",
    );
  };

  const toggleMute = () => {
    if (!video) return;
    onUserInteraction();
    video.muted = !video.muted;
    syncMuteUI();
    announce(video.muted ? "Muted" : "Sound on");
  };

  const syncSpeedUI = () => {
    if (!btnFilmSpeed) return;
    const rate =
      video && Number.isFinite(video.playbackRate) && video.playbackRate > 0
        ? video.playbackRate
        : desiredPlaybackRate;
    const idx = resolveSpeedIndex(rate);
    const activeRate =
      Math.abs(FILM_PLAYBACK_RATES[idx] - rate) < 0.02
        ? FILM_PLAYBACK_RATES[idx]
        : rate;
    const nextRate =
      FILM_PLAYBACK_RATES[(idx + 1) % FILM_PLAYBACK_RATES.length];
    const isCustomRate = Math.abs(activeRate - 1) > 0.02;
    const label = formatPlaybackRateLabel(activeRate);
    const nextLabel = formatPlaybackRateLabel(nextRate);

    btnFilmSpeed.dataset.speed = String(activeRate);
    btnFilmSpeed.classList.toggle("is-active", isCustomRate);
    btnFilmSpeed.setAttribute("aria-pressed", isCustomRate ? "true" : "false");
    btnFilmSpeed.setAttribute(
      "aria-label",
      `Playback speed ${label}, switch to ${nextLabel}`,
    );
    setButtonLabelPreservingIcons(
      btnFilmSpeed,
      "[data-speed-label], .film-speed-label, .film-btn-label",
      label,
    );
  };

  const cycleSpeed = () => {
    if (!video) return;
    onUserInteraction();
    const currentIdx = resolveSpeedIndex(video.playbackRate || desiredPlaybackRate);
    const nextRate =
      FILM_PLAYBACK_RATES[(currentIdx + 1) % FILM_PLAYBACK_RATES.length];
    desiredPlaybackRate = nextRate;
    video.playbackRate = nextRate;
    video.defaultPlaybackRate = nextRate;
    syncSpeedUI();
    announce(`Playback speed ${formatPlaybackRateLabel(nextRate)}`);
  };

  const startPlayback = () => {
    if (!video || isDisposed() || !isOpen || isDocumentHidden()) return;
    const token = ++playbackSessionToken;
    activateVideo();
    const rawDur = video.duration;
    const isNearEnd =
      Number.isFinite(rawDur) &&
      rawDur > 0 &&
      video.currentTime >= rawDur - FILM_END_REPLAY_THRESHOLD_SEC;
    if (video.ended || isNearEnd) {
      try {
        video.currentTime = 0;
        lastObservedPlayingTime = 0;
        lastRequestedSeekSec = 0;
        lastRequestedSeekAtMs = performance.now();
        syncProgressUI(0, 0);
      } catch {
        // Ignore seek errors before metadata is loaded
      }
    }
    if (!isMediaActivelyPlaying()) {
      hasPlayingConfirmed = false;
      filmProgressActive = false;
      syncPlayUI();
    }
    if (!hasDecodedFirstFrame) {
      armFirstFrameReveal();
    }
    let playPromise: Promise<void> | undefined;
    try {
      playPromise = video.play();
    } catch {
      hasPlayingConfirmed = false;
      isMediaWaiting = false;
      filmProgressActive = false;
      syncPlayUI();
      return;
    }
    if (playPromise && typeof playPromise.then === "function") {
      pendingPlayPromise = playPromise;
      void playPromise.then(
        () => {
          if (pendingPlayPromise === playPromise) {
            pendingPlayPromise = null;
          }
          if (
            token !== playbackSessionToken ||
            !isOpen ||
            isDisposed() ||
            isDocumentHidden()
          ) {
            if (!video.paused) {
              video.pause();
            }
            hasPlayingConfirmed = false;
            isMediaWaiting = false;
            filmProgressActive = false;
            syncPlayUI();
            return;
          }
          if (Math.abs(video.playbackRate - desiredPlaybackRate) > 0.01) {
            video.playbackRate = desiredPlaybackRate;
          }
          // When play() resolves cleanly on buffered media, confirm active playback immediately
          // while still keeping rejected/paused/ended states strictly derived from !video.paused && !video.ended.
          if (
            !video.paused &&
            !video.ended &&
            !isMediaWaiting &&
            video.readyState >= 3
          ) {
            hasPlayingConfirmed = true;
            filmProgressActive = true;
            lastObservedPlayingTime = video.currentTime;
          }
          if (!hasDecodedFirstFrame && !awaitingSeekFrame) {
            armFirstFrameReveal();
          }
          syncPlayUI();
        },
        () => {
          // Swallow AbortError (rapid tab switch / pause) and NotAllowedError cleanly
          if (pendingPlayPromise === playPromise) {
            pendingPlayPromise = null;
          }
          hasPlayingConfirmed = false;
          isMediaWaiting = false;
          filmProgressActive = false;
          syncPlayUI();
          if (
            isOpen &&
            !isDocumentHidden() &&
            !hasDecodedFirstFrame &&
            !awaitingSeekFrame &&
            video.readyState >= 2
          ) {
            armFirstFrameReveal();
          }
        },
      );
    }
  };

  const applySeek = (
    targetSec: number,
    autoplay = true,
    forcedChapterIndex?: number,
  ) => {
    if (!video) return;
    activateVideo();
    const safeTarget = Math.max(0, targetSec);
    if (video.readyState >= 1) {
      pendingFilmSeekSec = null;
      pendingFilmSeekAutoplay = false;
      const rawDur = video.duration;
      const clampedSec =
        Number.isFinite(rawDur) && rawDur > 0
          ? Math.min(safeTarget, Math.max(0, rawDur - 0.05))
          : safeTarget;
      const currentPos = Number.isFinite(video.currentTime)
        ? video.currentTime
        : 0;
      const needsSeekFrame =
        !hasDecodedFirstFrame && Math.abs(currentPos - clampedSec) > 0.02;
      if (needsSeekFrame) {
        awaitingSeekFrame = true;
      }
      lastRequestedSeekSec = clampedSec;
      lastRequestedSeekAtMs = performance.now();
      try {
        video.currentTime = clampedSec;
        lastAppliedDragSeekSec = clampedSec;
        lastObservedPlayingTime = clampedSec;
        if (needsSeekFrame && !video.seeking) {
          awaitingSeekFrame = false;
        }
      } catch {
        awaitingSeekFrame = false;
      }
      syncProgressUI(clampedSec, forcedChapterIndex);
      if (autoplay && isOpen && !isDocumentHidden()) {
        if (!isMediaActivelyPlaying()) {
          startPlayback();
        } else {
          filmProgressActive = true;
          syncPlayUI();
        }
      } else if (!hasDecodedFirstFrame && !awaitingSeekFrame) {
        armFirstFrameReveal();
      }
    } else {
      pendingFilmSeekSec = safeTarget;
      pendingFilmSeekAutoplay = autoplay;
      lastRequestedSeekSec = safeTarget;
      lastRequestedSeekAtMs = performance.now();
      if (safeTarget > 0.05) {
        awaitingSeekFrame = true;
      }
      syncProgressUI(safeTarget, forcedChapterIndex);
    }
  };

  const scheduleDragSeek = (
    targetSec: number,
    snappedChapterIndex: number | null = null,
  ) => {
    pendingDragSeekSec = targetSec;
    pendingDragSeekSnappedChapter = snappedChapterIndex;
    if (pendingDragSeekRaf !== null) return;
    pendingDragSeekRaf = window.requestAnimationFrame(() => {
      pendingDragSeekRaf = null;
      if (!filmTrackDragging || pendingDragSeekSec === null || isDisposed()) {
        pendingDragSeekSec = null;
        pendingDragSeekSnappedChapter = null;
        return;
      }
      const sec = pendingDragSeekSec;
      const snappedIdx = pendingDragSeekSnappedChapter;
      pendingDragSeekSec = null;
      pendingDragSeekSnappedChapter = null;
      const forceChapterSnap =
        snappedIdx !== null &&
        (lastAppliedDragSeekSec < 0 || Math.abs(sec - lastAppliedDragSeekSec) > 0.001);
      if (
        forceChapterSnap ||
        lastAppliedDragSeekSec < 0 ||
        Math.abs(sec - lastAppliedDragSeekSec) >= FILM_DRAG_SEEK_EPSILON_SEC
      ) {
        applySeek(sec, false, snappedIdx ?? undefined);
      }
    });
  };

  const togglePlayback = () => {
    if (!video) return;
    onUserInteraction();
    if (video.paused || video.ended) {
      if (!isOpen) isOpen = true;
      startPlayback();
      announce("Playing");
    } else {
      playbackSessionToken++;
      hasPlayingConfirmed = false;
      isMediaWaiting = false;
      filmProgressActive = false;
      video.pause();
      syncPlayUI();
      announce("Paused");
    }
  };

  const jumpToChapter = (chapterIndex: number, showTooltip = false) => {
    if (!video) return;
    if (!isOpen) isOpen = true;
    cancelActiveDrag();
    const totalChapters = Math.max(
      filmChapters.length,
      FILM_CHAPTER_DEFINITIONS.length,
    );
    const clampedIndex = Math.max(0, Math.min(totalChapters - 1, chapterIndex));
    const chapter = filmChapters[clampedIndex];
    const seekSec = chapter
      ? getChapterSeekSec(chapter)
      : FILM_CHAPTER_DEFINITIONS[clampedIndex]?.fallbackSeekSec ?? 0;
    const chapterName = chapter
      ? getChapterName(chapter)
      : FILM_CHAPTER_DEFINITIONS[clampedIndex]?.shortName ?? "Detect";
    const shouldAutoplay = !prefersReducedMotion() || isMediaActivelyPlaying();
    onUserInteraction();
    applySeek(seekSec, shouldAutoplay, clampedIndex);
    if (showTooltip) {
      showScrubPreviewAtSec(seekSec, FILM_KEY_TOOLTIP_HOLD_MS, clampedIndex);
    }
    announce(
      `Chapter ${clampedIndex + 1} ${chapterName}, ${formatFilmShortClock(seekSec)}`,
    );
  };

  const getEffectiveCurrentSec = (): number => {
    if (scrubPreviewSec !== null) return scrubPreviewSec;
    if (pendingFilmSeekSec !== null) return pendingFilmSeekSec;
    const rawCurrent = video?.currentTime ?? 0;
    if (
      lastRequestedSeekSec !== null &&
      (video?.seeking ||
        (Math.abs(rawCurrent - lastRequestedSeekSec) > 0.25 &&
          performance.now() - lastRequestedSeekAtMs < 180))
    ) {
      return lastRequestedSeekSec;
    }
    return rawCurrent;
  };

  const stepChapter = (delta: -1 | 1) => {
    if (!video) return;
    const currentSec = getEffectiveCurrentSec();
    const active = resolveChapterAt(currentSec, FILM_CHAPTER_SNAP_TOLERANCE_SEC);
    jumpToChapter(active.index + delta, true);
  };

  const seekByDelta = (deltaSec: number) => {
    if (!video) return;
    onUserInteraction();
    const baseSec = getEffectiveCurrentSec();
    const duration = getDuration();
    const nextSec = Math.max(0, Math.min(duration, baseSec + deltaSec));
    const preservePlayback =
      isMediaActivelyPlaying() ||
      (pendingFilmSeekSec !== null && pendingFilmSeekAutoplay);
    applySeek(nextSec, preservePlayback);
    showScrubPreviewAtSec(nextSec, FILM_KEY_TOOLTIP_HOLD_MS);
    const chapter = resolveChapterAt(nextSec, FILM_CHAPTER_SNAP_TOLERANCE_SEC);
    announce(`${formatFilmShortClock(nextSec)}, ${chapter.displayTitle}`);
  };

  const seekToBoundary = (edge: "start" | "end") => {
    if (!video) return;
    onUserInteraction();
    const target = edge === "start" ? 0 : getDuration();
    const forcedChapter =
      edge === "start"
        ? 0
        : Math.max(
            0,
            Math.max(filmChapters.length, FILM_CHAPTER_DEFINITIONS.length) - 1,
          );
    const preservePlayback =
      edge === "start" &&
      (isMediaActivelyPlaying() ||
        (pendingFilmSeekSec !== null && pendingFilmSeekAutoplay));
    applySeek(target, preservePlayback, forcedChapter);
    showScrubPreviewAtSec(
      target,
      FILM_KEY_TOOLTIP_HOLD_MS,
      edge === "start" ? 0 : null,
    );
    const chapter = resolveChapterAt(target, FILM_CHAPTER_SNAP_TOLERANCE_SEC);
    announce(
      `${edge === "start" ? "Start of film" : "End of film"}, ${formatFilmShortClock(target)}, ${chapter.displayTitle}`,
    );
  };

  const seekFromClientX = (
    clientX: number,
    immediate = false,
    refreshMetrics = false,
    disableSnap = false,
  ): TrackHitResult | null => {
    if (!video || !filmProgressTrack) return null;
    if (refreshMetrics || trackMetricsDirty || cachedTrackWidth <= 0) {
      refreshTrackMetrics();
    }
    if (cachedTrackWidth <= 0) return null;
    const hit = resolveTrackPosition(clientX, disableSnap);
    scrubPreviewSec = hit.sec;
    scrubSnappedChapterIndex = hit.snappedChapterIndex;
    syncProgressUI(hit.sec, hit.snappedChapterIndex ?? undefined);
    if (immediate) {
      cancelPendingDragSeek();
      applySeek(hit.sec, false, hit.snappedChapterIndex ?? undefined);
    } else {
      scheduleDragSeek(hit.sec, hit.snappedChapterIndex);
    }
    return hit;
  };

  const cancelActiveDrag = () => {
    cancelPendingDragSeek();
    if (!filmTrackDragging) return;
    filmTrackDragging = false;
    wasPlayingBeforeDrag = false;
    scrubPreviewSec = null;
    scrubSnappedChapterIndex = null;
    lastAppliedDragSeekSec = -1;
    syncSnappedNotchHighlight(null);
    const pid = filmTrackPointerId;
    filmTrackPointerId = null;
    filmProgressTrack?.classList.remove("is-dragging");
    if (
      pid !== null &&
      filmProgressTrack &&
      filmProgressTrack.hasPointerCapture?.(pid)
    ) {
      try {
        filmProgressTrack.releasePointerCapture(pid);
      } catch {
        // Ignore release errors
      }
    }
  };

  const pauseForLifecycle = () => {
    playbackSessionToken++;
    filmProgressActive = false;
    hasPlayingConfirmed = false;
    isMediaWaiting = false;
    lastObservedPlayingTime = -1;
    lastRequestedSeekSec = null;
    cancelActiveDrag();
    cancelAllPendingAsyncWork();
    if (video) {
      if (!video.paused) {
        video.pause();
      }
      syncPlayUI();
      syncProgressUI();
    }
  };

  filmPlayBtn?.addEventListener("click", togglePlayback, { signal });
  filmBarPlayBtn?.addEventListener("click", togglePlayback, { signal });
  btnFilmSpeed?.addEventListener("click", cycleSpeed, { signal });
  btnFilmMute?.addEventListener("click", toggleMute, { signal });
  filmFullscreenBtn?.addEventListener("click", toggleFullscreen, { signal });
  document.addEventListener(
    "fullscreenchange",
    () => {
      trackMetricsDirty = true;
      beatMetricsDirty = true;
      cachedTooltipWidths.clear();
      syncFullscreenUI(true);
      scheduleLayoutSync();
    },
    { signal },
  );
  window.addEventListener(
    "resize",
    () => {
      trackMetricsDirty = true;
      beatMetricsDirty = true;
      cachedTooltipWidths.clear();
      scheduleLayoutSync();
    },
    { signal, passive: true },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (isDocumentHidden()) {
        pauseForLifecycle();
        return;
      }
      if (!isOpen || isDisposed() || !video) return;
      if (!video.paused && !video.ended && video.readyState >= 2 && !isMediaWaiting) {
        hasPlayingConfirmed = true;
        filmProgressActive = true;
      } else {
        hasPlayingConfirmed = false;
        filmProgressActive = false;
      }
      syncPlayUI();
      syncProgressUI();
      syncMuteUI();
      syncSpeedUI();
      syncFullscreenUI();
      scheduleLayoutSync();
      if (!hasDecodedFirstFrame && !awaitingSeekFrame && video.readyState >= 2) {
        armFirstFrameReveal();
      }
    },
    { signal },
  );
  window.addEventListener("pagehide", pauseForLifecycle, { signal });

  video?.addEventListener(
    "click",
    () => {
      // Move focus onto the film card so keyboard shortcuts (Space, K, arrows, 1-3, M, F)
      // stay active without re-activating secondary topbar buttons.
      const active = document.activeElement;
      if (
        filmCard &&
        active instanceof HTMLButtonElement &&
        active !== filmPlayBtn &&
        active !== filmBarPlayBtn &&
        overlay?.contains(active)
      ) {
        filmCard.focus({ preventScroll: true });
      }
      togglePlayback();
    },
    { signal },
  );

  for (const chapter of filmChapters) {
    chapter.el.addEventListener(
      "click",
      () => {
        jumpToChapter(chapter.index, false);
      },
      { signal },
    );
    chapter.el.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType === "touch" || filmTrackDragging) return;
        showScrubPreviewAtSec(getChapterSeekSec(chapter), 0, chapter.index);
      },
      { signal },
    );
    chapter.el.addEventListener(
      "pointerleave",
      () => {
        if (filmTrackDragging) return;
        hideScrubHover();
      },
      { signal },
    );
  }

  if (filmProgressTrack) {
    filmProgressTrack.removeAttribute("aria-hidden");
    if (!filmProgressTrack.hasAttribute("role")) {
      filmProgressTrack.setAttribute("role", "slider");
    }
    if (!filmProgressTrack.hasAttribute("tabindex")) {
      filmProgressTrack.tabIndex = 0;
    }

    filmProgressTrack.addEventListener(
      "pointerenter",
      (e) => {
        if (e.pointerType === "touch") return;
        pointerOverTrack = true;
        if (!filmTrackDragging) {
          updateScrubHover(e.clientX, true, e.shiftKey);
        }
        if (lastRenderedRatio >= 0) {
          syncThumbPosition(lastRenderedRatio);
        }
      },
      { signal },
    );

    filmProgressTrack.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0 || !video) return;
        onUserInteraction();
        clearKeyboardTooltipTimer();
        refreshTrackMetrics();
        wasPlayingBeforeDrag = isMediaActivelyPlaying();
        if (wasPlayingBeforeDrag || !video.paused) {
          playbackSessionToken++;
          hasPlayingConfirmed = false;
          isMediaWaiting = false;
          filmProgressActive = false;
          video.pause();
          syncPlayUI();
        }
        filmTrackDragging = true;
        filmTrackPointerId = e.pointerId;
        filmProgressTrack.classList.add("is-dragging");
        try {
          filmProgressTrack.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture errors on synthetic events
        }
        const hit = seekFromClientX(e.clientX, true, false, e.shiftKey);
        if (hit) {
          positionAndShowScrubTooltip(
            hit.sec,
            hit.frac,
            hit.snappedChapterIndex,
          );
        } else {
          updateScrubHover(e.clientX, false, e.shiftKey);
        }
        if (lastRenderedRatio >= 0) {
          syncThumbPosition(lastRenderedRatio);
        }
      },
      { signal },
    );

    filmProgressTrack.addEventListener(
      "pointermove",
      (e) => {
        if (filmTrackDragging) {
          if (
            filmTrackPointerId !== null &&
            e.pointerId !== filmTrackPointerId
          ) {
            return;
          }
          const hit = seekFromClientX(e.clientX, false, false, e.shiftKey);
          if (hit) {
            positionAndShowScrubTooltip(
              hit.sec,
              hit.frac,
              hit.snappedChapterIndex,
            );
          } else {
            updateScrubHover(e.clientX, false, e.shiftKey);
          }
          return;
        }
        if (e.pointerType === "touch") return;
        pointerOverTrack = true;
        updateScrubHover(e.clientX, false, e.shiftKey);
      },
      { signal },
    );

    filmProgressTrack.addEventListener(
      "pointerleave",
      () => {
        pointerOverTrack = false;
        if (lastRenderedRatio >= 0) {
          syncThumbPosition(lastRenderedRatio);
        }
        if (filmTrackDragging) return;
        hideScrubHover();
      },
      { signal },
    );

    const endDrag = (e: PointerEvent) => {
      if (!filmTrackDragging) return;
      if (filmTrackPointerId !== null && e.pointerId !== filmTrackPointerId) {
        return;
      }
      const resumePlayback =
        wasPlayingBeforeDrag && isOpen && e.type !== "pointercancel";
      const finalSec = scrubPreviewSec;
      const finalSnappedChapter = scrubSnappedChapterIndex;
      cancelActiveDrag();

      if (finalSec !== null) {
        applySeek(finalSec, resumePlayback, finalSnappedChapter ?? undefined);
      } else if (resumePlayback) {
        startPlayback();
      }

      const rect = filmProgressTrack.getBoundingClientRect();
      const insideTrack =
        e.type !== "pointercancel" &&
        e.pointerType !== "touch" &&
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top - 12 &&
        e.clientY <= rect.bottom + 12;
      pointerOverTrack = insideTrack;
      if (lastRenderedRatio >= 0) {
        syncThumbPosition(lastRenderedRatio);
      }
      if (insideTrack) {
        updateScrubHover(e.clientX, false, e.shiftKey);
        syncProgressUI();
      } else {
        hideScrubHover();
      }
    };

    filmProgressTrack.addEventListener("pointerup", endDrag, { signal });
    filmProgressTrack.addEventListener("pointercancel", endDrag, { signal });
    filmProgressTrack.addEventListener("lostpointercapture", endDrag, {
      signal,
    });

    filmProgressTrack.addEventListener(
      "keydown",
      (e) => {
        if (!video || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
        const targetEl = e.target instanceof Element ? e.target : null;
        if (isEditableElement(targetEl)) return;
        const step = e.shiftKey
          ? FILM_KEYBOARD_FINE_SEEK_STEP_SEC
          : FILM_KEYBOARD_SEEK_STEP_SEC;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
          e.preventDefault();
          e.stopPropagation();
          handledKeyEvents.add(e);
          seekByDelta(-step);
        } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
          e.preventDefault();
          e.stopPropagation();
          handledKeyEvents.add(e);
          seekByDelta(step);
        } else if (e.key === "PageUp") {
          e.preventDefault();
          e.stopPropagation();
          handledKeyEvents.add(e);
          stepChapter(1);
        } else if (e.key === "PageDown") {
          e.preventDefault();
          e.stopPropagation();
          handledKeyEvents.add(e);
          stepChapter(-1);
        } else if (e.key === "Home") {
          e.preventDefault();
          e.stopPropagation();
          handledKeyEvents.add(e);
          seekToBoundary("start");
        } else if (e.key === "End") {
          e.preventDefault();
          e.stopPropagation();
          handledKeyEvents.add(e);
          seekToBoundary("end");
        } else if (
          e.key === " " ||
          e.key === "Spacebar" ||
          e.code === "Space" ||
          e.key === "Enter"
        ) {
          e.preventDefault();
          e.stopPropagation();
          handledKeyEvents.add(e);
          if (!e.repeat) {
            togglePlayback();
          }
        }
      },
      { signal },
    );
  }

  const hasExternalModalOpen = (): boolean => {
    const openDialogs = document.querySelectorAll<HTMLElement>(
      '[role="dialog"][aria-modal="true"]:not([hidden]):not([aria-hidden="true"])',
    );
    for (const dialog of openDialogs) {
      if (!overlay || (dialog !== overlay && !overlay.contains(dialog))) {
        return true;
      }
    }
    return false;
  };

  const isFilmFullscreen = (): boolean => {
    const fsEl = document.fullscreenElement;
    return Boolean(
      fsEl && (fsEl === video || (overlay && overlay.contains(fsEl))),
    );
  };

  const processKeydown = (
    e: KeyboardEvent,
    activeEl: Element | null,
    _canvasMount: HTMLElement | null,
    allowEscapeClose = true,
  ) => {
    if (handledKeyEvents.has(e) || e.defaultPrevented || e.isComposing) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const targetEl = e.target instanceof Element ? e.target : null;
    if (isEditableElement(activeEl) || isEditableElement(targetEl)) return;
    if (overlay?.hasAttribute("inert") || hasExternalModalOpen()) return;

    const overlayVisible = Boolean(
      isOpen ||
        (overlay && !overlay.hidden && overlay.classList.contains("is-visible")),
    );
    if (!overlayVisible) return;

    if (e.key === "Escape") {
      if (isFilmFullscreen()) {
        e.preventDefault();
        e.stopPropagation();
        handledKeyEvents.add(e);
        exitFilmFullscreenIfActive();
        return;
      }
      if (allowEscapeClose) {
        e.preventDefault();
        e.stopPropagation();
        handledKeyEvents.add(e);
        if (btnFilmClose) {
          btnFilmClose.click();
        } else {
          pauseForLifecycle();
        }
      }
      return;
    }

    const lower = e.key.toLowerCase();

    if (e.key === " " || e.key === "Spacebar" || e.code === "Space") {
      const isOtherInteractiveControl =
        (activeEl instanceof HTMLButtonElement &&
          activeEl !== filmPlayBtn &&
          activeEl !== filmBarPlayBtn &&
          activeEl.id !== "action-mode-film") ||
        activeEl instanceof HTMLAnchorElement;
      if (!isOtherInteractiveControl) {
        e.preventDefault();
        e.stopPropagation();
        handledKeyEvents.add(e);
        if (!e.repeat) {
          togglePlayback();
        }
      }
      return;
    }

    if (lower === "k") {
      e.preventDefault();
      e.stopPropagation();
      handledKeyEvents.add(e);
      if (!e.repeat) {
        togglePlayback();
      }
      return;
    }

    if (
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight" ||
      lower === "j" ||
      lower === "l"
    ) {
      e.preventDefault();
      e.stopPropagation();
      handledKeyEvents.add(e);
      const step = e.shiftKey
        ? FILM_KEYBOARD_FINE_SEEK_STEP_SEC
        : FILM_KEYBOARD_SEEK_STEP_SEC;
      const isBackward = e.key === "ArrowLeft" || lower === "j";
      seekByDelta(isBackward ? -step : step);
      return;
    }

    if (e.key === "Home" || e.key === "End" || (!e.shiftKey && e.key === "0")) {
      e.preventDefault();
      e.stopPropagation();
      handledKeyEvents.add(e);
      seekToBoundary(e.key === "End" ? "end" : "start");
      return;
    }

    if (!e.shiftKey && (e.key === "1" || e.key === "2" || e.key === "3")) {
      e.preventDefault();
      e.stopPropagation();
      handledKeyEvents.add(e);
      if (!e.repeat) {
        jumpToChapter(Number(e.key) - 1, true);
      }
      return;
    }

    if (lower === "m") {
      e.preventDefault();
      e.stopPropagation();
      handledKeyEvents.add(e);
      if (!e.repeat) {
        toggleMute();
      }
      return;
    }

    if (lower === "s") {
      e.preventDefault();
      e.stopPropagation();
      handledKeyEvents.add(e);
      if (!e.repeat) {
        cycleSpeed();
      }
      return;
    }

    if (lower === "f") {
      e.preventDefault();
      e.stopPropagation();
      handledKeyEvents.add(e);
      if (!e.repeat) {
        toggleFullscreen();
      }
    }
  };

  overlay?.addEventListener(
    "keydown",
    (e) => {
      // Allow non-fullscreen Escape to bubble to main.ts's strict topmost Escape priority stack
      processKeydown(e, document.activeElement, null, false);
    },
    { signal },
  );

  if (video) {
    video.addEventListener(
      "play",
      () => {
        if (!isOpen || isDisposed() || isDocumentHidden()) {
          video.pause();
          hasPlayingConfirmed = false;
          isMediaWaiting = false;
          filmProgressActive = false;
          syncPlayUI();
          return;
        }
        // Never optimistically flip to "Pause" on "play" before "playing" confirms real playback.
        syncPlayUI();
        if (!hasDecodedFirstFrame) {
          armFirstFrameReveal();
        }
      },
      { signal },
    );
    video.addEventListener(
      "playing",
      () => {
        if (!isOpen || isDisposed() || isDocumentHidden()) {
          video.pause();
          hasPlayingConfirmed = false;
          isMediaWaiting = false;
          filmProgressActive = false;
          syncPlayUI();
          return;
        }
        if (video.paused || video.ended) {
          hasPlayingConfirmed = false;
          filmProgressActive = false;
          syncPlayUI();
          return;
        }
        if (Math.abs(video.playbackRate - desiredPlaybackRate) > 0.01) {
          video.playbackRate = desiredPlaybackRate;
        }
        isMediaWaiting = false;
        hasPlayingConfirmed = true;
        lastObservedPlayingTime = video.currentTime;
        lastRequestedSeekSec = null;
        filmProgressActive = true;
        if (awaitingSeekFrame && !video.seeking && video.readyState >= 2) {
          awaitingSeekFrame = false;
        }
        syncPlayUI();
        if (!hasDecodedFirstFrame && !awaitingSeekFrame) {
          armFirstFrameReveal();
        }
      },
      { signal },
    );
    video.addEventListener(
      "waiting",
      () => {
        isMediaWaiting = true;
        hasPlayingConfirmed = false;
        filmProgressActive = false;
        syncPlayUI();
      },
      { signal },
    );
    video.addEventListener(
      "stalled",
      () => {
        if (video.readyState < 3) {
          isMediaWaiting = true;
          hasPlayingConfirmed = false;
          filmProgressActive = false;
          syncPlayUI();
        }
      },
      { signal },
    );
    video.addEventListener(
      "emptied",
      () => {
        isMediaWaiting = false;
        hasPlayingConfirmed = false;
        filmProgressActive = false;
        syncPlayUI();
      },
      { signal },
    );
    video.addEventListener(
      "error",
      () => {
        isMediaWaiting = false;
        hasPlayingConfirmed = false;
        filmProgressActive = false;
        syncPlayUI();
      },
      { signal },
    );
    video.addEventListener(
      "loadeddata",
      () => {
        if (!isOpen || isDisposed()) return;
        if (!hasDecodedFirstFrame && !awaitingSeekFrame) {
          armFirstFrameReveal();
        }
      },
      { signal },
    );
    const handleBufferReady = () => {
      syncBeatNotches();
      if (
        isOpen &&
        !isDisposed() &&
        !isDocumentHidden() &&
        !video.paused &&
        !video.ended &&
        video.readyState >= 3
      ) {
        isMediaWaiting = false;
        hasPlayingConfirmed = true;
        filmProgressActive = true;
        syncPlayUI();
      }
      if (isOpen && !hasDecodedFirstFrame && !awaitingSeekFrame) {
        armFirstFrameReveal();
      }
    };
    video.addEventListener("canplay", handleBufferReady, { signal });
    video.addEventListener("canplaythrough", handleBufferReady, { signal });
    video.addEventListener(
      "pause",
      () => {
        hasPlayingConfirmed = false;
        isMediaWaiting = false;
        filmProgressActive = false;
        syncPlayUI();
        if (!filmTrackDragging) {
          syncProgressUI();
        }
        if (
          isOpen &&
          !hasDecodedFirstFrame &&
          !awaitingSeekFrame &&
          video.readyState >= 2
        ) {
          armFirstFrameReveal();
        }
      },
      { signal },
    );
    video.addEventListener(
      "ended",
      () => {
        hasPlayingConfirmed = false;
        isMediaWaiting = false;
        filmProgressActive = false;
        syncPlayUI();
        syncProgressUI();
      },
      { signal },
    );
    video.addEventListener(
      "timeupdate",
      () => {
        if (
          isOpen &&
          !isDisposed() &&
          !isDocumentHidden() &&
          !video.paused &&
          !video.ended &&
          video.readyState >= 3 &&
          !filmTrackDragging
        ) {
          const nowSec = video.currentTime;
          if (
            lastObservedPlayingTime >= 0 &&
            nowSec > lastObservedPlayingTime + 0.01 &&
            !hasPlayingConfirmed
          ) {
            isMediaWaiting = false;
            hasPlayingConfirmed = true;
            filmProgressActive = true;
            syncPlayUI();
          }
          lastObservedPlayingTime = nowSec;
        }
        if (!filmTrackDragging) {
          syncProgressUI();
        }
        if (awaitingSeekFrame && !video.seeking && video.readyState >= 2) {
          awaitingSeekFrame = false;
        }
        if (
          isOpen &&
          !hasDecodedFirstFrame &&
          !awaitingSeekFrame &&
          video.readyState >= 2 &&
          video.currentTime > 0
        ) {
          armFirstFrameReveal();
        }
      },
      { signal },
    );
    video.addEventListener(
      "loadedmetadata",
      () => {
        syncBeatNotches();
        syncDurationBadge();
        if (Math.abs(video.playbackRate - desiredPlaybackRate) > 0.01) {
          video.playbackRate = desiredPlaybackRate;
        }
        if (pendingFilmSeekSec !== null && isOpen) {
          const sec = pendingFilmSeekSec;
          const autoplay = pendingFilmSeekAutoplay;
          pendingFilmSeekSec = null;
          pendingFilmSeekAutoplay = false;
          applySeek(sec, autoplay);
        } else {
          syncProgressUI();
        }
      },
      { signal },
    );
    video.addEventListener(
      "durationchange",
      () => {
        syncBeatNotches();
        syncDurationBadge();
        if (!filmTrackDragging) {
          syncProgressUI();
        }
      },
      { signal },
    );
    video.addEventListener(
      "seeked",
      () => {
        awaitingSeekFrame = false;
        lastRequestedSeekSec = null;
        lastObservedPlayingTime = video.currentTime;
        if (
          isOpen &&
          !isDisposed() &&
          !isDocumentHidden() &&
          !video.paused &&
          !video.ended &&
          video.readyState >= 3
        ) {
          isMediaWaiting = false;
          hasPlayingConfirmed = true;
          filmProgressActive = true;
          syncPlayUI();
        }
        if (!filmTrackDragging) {
          syncProgressUI();
        }
        if (isOpen && !hasDecodedFirstFrame) {
          armFirstFrameReveal();
        }
      },
      { signal },
    );
    video.addEventListener("volumechange", syncMuteUI, { signal });
    video.addEventListener("ratechange", syncSpeedUI, { signal });

    syncPlayUI();
    syncMuteUI();
    syncSpeedUI();
    syncFullscreenUI();
    syncDurationBadge();
    syncBeatNotches();
    syncProgressUI();
  }

  return {
    open(seekSec?: number | null) {
      isOpen = true;
      playbackSessionToken++;
      hasPlayingConfirmed = false;
      isMediaWaiting = false;
      lastObservedPlayingTime = -1;
      lastRequestedSeekSec = null;
      filmProgressActive = false;
      cancelActiveDrag();
      clearKeyboardTooltipTimer();
      pointerOverTrack = false;
      trackMetricsDirty = true;
      beatMetricsDirty = true;
      beatPillMountedIndex = -1;
      cachedTooltipWidths.clear();
      syncTooltipMotionStyle();
      syncThumbMotionStyle();
      startScrubResizeObserver();
      hideScrubHover(false);
      syncPlayUI();

      if (filmScrubTooltip) {
        const initialSec =
          typeof seekSec === "number" && Number.isFinite(seekSec)
            ? Math.max(0, seekSec)
            : video?.currentTime ?? 0;
        const initialChapter = resolveChapterAt(
          initialSec,
          FILM_CHAPTER_SNAP_TOLERANCE_SEC,
        );
        const initialTimeStr = formatFilmScrubTime(initialSec);
        lastTooltipChapterIndex = initialChapter.index;
        lastTooltipTimeStr = initialTimeStr;
        lastTooltipBeatTitle = initialChapter.displayTitle;
        if (tooltipTimeEl && tooltipBeatEl) {
          tooltipTimeEl.textContent = initialTimeStr;
          tooltipBeatEl.textContent = initialChapter.displayTitle;
        }
        // Keep unhidden (opacity: 0; visibility: hidden) while open so hover/scrubbing
        // transitions smoothly via GPU compositor with zero layout reflow.
        filmScrubTooltip.style.transform = "translate3d(0px, 0, 0)";
        filmScrubTooltip.hidden = false;
      }

      if (!video) return;
      activateVideo();
      syncMuteUI();
      syncSpeedUI();
      syncBeatNotches();
      refreshTrackMetrics();
      syncThumbPosition(lastRenderedRatio >= 0 ? lastRenderedRatio : 0);
      const allowAutoplay = !prefersReducedMotion() && !isDocumentHidden();
      if (typeof seekSec === "number" && Number.isFinite(seekSec)) {
        applySeek(seekSec, allowAutoplay);
      } else {
        awaitingSeekFrame = false;
        syncProgressUI();
        if (allowAutoplay) {
          startPlayback();
        } else if (video.readyState >= 2) {
          armFirstFrameReveal();
        }
      }
      syncBeatPill(
        lastActiveChapterIndex >= 0 ? lastActiveChapterIndex : 0,
        false,
      );
      scheduleLayoutSync();
    },
    close() {
      isOpen = false;
      playbackSessionToken++;
      hasPlayingConfirmed = false;
      isMediaWaiting = false;
      lastObservedPlayingTime = -1;
      lastRequestedSeekSec = null;
      pendingFilmSeekSec = null;
      pendingFilmSeekAutoplay = false;
      awaitingSeekFrame = false;
      filmProgressActive = false;
      pointerOverTrack = false;
      stopScrubResizeObserver();
      cancelActiveDrag();
      cancelAllPendingAsyncWork();
      hideScrubHover(true);
      exitFilmFullscreenIfActive();

      if (video) {
        if (!video.paused) {
          video.pause();
        }
        video.preload = "none";
        video.setAttribute("preload", "none");
        // Preserve already-decoded frames across rapid tab switches to avoid black flashes
        // and media abort storms; snap completed poster veil hidden or keep it armed if not yet decoded.
        if (posterVeilEl) {
          posterVeilEl.style.transition = "none";
          if (hasDecodedFirstFrame) {
            posterVeilEl.style.opacity = "0";
            posterVeilEl.hidden = true;
          } else {
            posterVeilEl.hidden = false;
            posterVeilEl.style.opacity = "1";
          }
        }
        syncPlayUI();
        syncProgressUI();
      }
    },
    pause() {
      pauseForLifecycle();
    },
    stepTicker() {
      if (!filmProgressActive || isDisposed()) return;
      const overlayStillVisible = Boolean(
        isOpen &&
          (!overlay ||
            (!overlay.hidden && overlay.classList.contains("is-visible"))),
      );
      if (
        !overlayStillVisible ||
        isDocumentHidden() ||
        !video ||
        video.paused ||
        video.ended ||
        isMediaWaiting ||
        !hasPlayingConfirmed
      ) {
        if (video && !video.paused && (isDocumentHidden() || !overlayStillVisible)) {
          video.pause();
        }
        filmProgressActive = false;
        if (!overlayStillVisible || isDocumentHidden()) {
          hasPlayingConfirmed = false;
          isMediaWaiting = false;
        }
        syncPlayUI();
        if (!filmTrackDragging) {
          syncProgressUI();
        }
        return;
      }
      if (!filmTrackDragging) {
        syncProgressUI();
      }
    },
    handleKeydown(
      e: KeyboardEvent,
      activeEl: Element | null,
      canvasMount: HTMLElement | null,
    ) {
      processKeydown(e, activeEl, canvasMount);
    },
    dispose() {
      isOpen = false;
      playbackSessionToken++;
      hasPlayingConfirmed = false;
      isMediaWaiting = false;
      lastObservedPlayingTime = -1;
      lastRequestedSeekSec = null;
      filmProgressActive = false;
      pendingFilmSeekSec = null;
      pendingFilmSeekAutoplay = false;
      awaitingSeekFrame = false;
      pointerOverTrack = false;
      scrubResizeObserver?.disconnect();
      scrubResizeObserver = null;
      scrubResizeObserving = false;
      cachedTooltipWidths.clear();
      cancelActiveDrag();
      cancelAllPendingAsyncWork();
      hideScrubHover(true);
      exitFilmFullscreenIfActive();
      if (filmProgressTrack) {
        filmProgressTrack.style.touchAction = savedTrackTouchAction;
      }
      if (filmProgressThumb && savedThumbStyles) {
        filmProgressThumb.style.transition = savedThumbStyles.transition;
        filmProgressThumb.style.willChange = savedThumbStyles.willChange;
        filmProgressThumb.style.left = savedThumbStyles.left;
        filmProgressThumb.style.transform = savedThumbStyles.transform;
      }
      for (const notch of cachedNotches) {
        notch.classList.remove("is-snapped");
        notch.style.transform = "";
        notch.style.transition = "";
      }
      if (beatFlipPill) {
        gsap.killTweensOf(beatFlipPill);
        if (beatFlipPill.parentElement) {
          beatFlipPill.remove();
        }
      }
      if (filmBeatsGroup && savedBeatGroupStyles) {
        filmBeatsGroup.style.position = savedBeatGroupStyles.position;
        filmBeatsGroup.style.isolation = savedBeatGroupStyles.isolation;
      }
      for (const saved of savedBeatButtonStyles) {
        saved.el.style.position = saved.position;
        saved.el.style.zIndex = saved.zIndex;
        saved.el.style.backgroundColor = saved.backgroundColor;
      }
      if (video) {
        video.pause();
        deferVideoElement(video, source, videoUrl);
      }
      if (posterVeilEl && posterVeilEl.parentElement) {
        posterVeilEl.remove();
      }
      posterVeilEl = null;
      if (liveRegion && liveRegion.parentElement) {
        liveRegion.remove();
      }
    },
  };
}
