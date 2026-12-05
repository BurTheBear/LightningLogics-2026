import { COMPONENT_BY_ID, type RobotComponentMeta } from "../data/components";
import {
  buildKitchenContextBriefing,
  fetchLivePyroSnapshot,
} from "./pyroKitchenContext";
import { PYRO_STARTER_PROMPTS } from "./pyroKnowledge";
import {
  LocalAiUnsupported,
  PYRO_MODEL_NAME,
  answerPyro,
  hasWebGpuSupport,
  interruptPyroGeneration,
  isQwenLoaded,
  loadPyroModel,
  type ChatTurn,
  type LoadProgress,
  type PyroAnswer,
} from "./pyroLlm";
import type { SafetyRule } from "./pyroSafety";
import type { PyroTalkMood, PyroTalkStageController } from "./pyroTalkStage";
import {
  createVoiceInput,
  isVoiceInputSupported,
  isVoiceOutputSupported,
  speakText,
  stopSpeaking,
  type VoiceInputController,
  type VoiceState,
} from "./pyroVoice";

const IDLE_RETURN_DELAY_MS = 3500;
const PROGRESS_HIDE_DELAY_MS = 1200;
const MAX_HISTORY_TURNS = 24;
const MAX_INPUT_HEIGHT_PX = 112;

const WELCOME_MESSAGE =
  "Hi — I’m Pyro. Ask me how my passive AEGIS-DRAG floor-dragging fire blanket works with zero actuator motors, what triggers at 20% fire confidence, or any kitchen pan-fire safety question.";

const ARM_TOPIC_RE =
  /\b(aegis-?drag|passive\s*drag|floor-?drag\w*|drag\s*frame|fire\s*blanket|fiberglass\s*blanket|pre-?spread|14\s*[x×]\s*14|smother\w*|deploy\w*|auto-?deploy|20%|0\.25\s*ft|7\.62\s*cm|extinguish\w*|put\s+out\s+(?:a\s+|the\s+)?(?:pan\s+)?fire)\b/i;

const PART_QUERY_ALIASES: Readonly<Record<string, string>> = {
  arm: "blanket-arm",
  "drag-frame": "blanket-arm",
  "aegis-drag": "blanket-arm",
  blanket: "fire-blanket",
  "fire-blanket": "fire-blanket",
  uno: "arduino-uno-q",
  "uno-q": "arduino-uno-q",
  compute: "arduino-uno-q",
  camera: "ai-camera",
  vision: "ai-camera",
  ultrasonic: "ultrasonic-head",
  head: "ultrasonic-head",
  sonar: "ultrasonic-head",
  estop: "manual-stop",
  "e-stop": "manual-stop",
  stop: "manual-stop",
  "upper-deck": "upper-deck",
  deck: "upper-deck",
  shield: "freenove-shield",
  standoffs: "brass-standoffs",
  brass: "brass-standoffs",
  battery: "battery-pack",
  "lower-deck": "lower-deck",
  motors: "tt-motors",
  wheels: "rubber-wheels",
  leds: "led-and-ir",
  rgb: "led-and-ir",
  ir: "led-and-ir",
};

const MOOD_LABELS: Readonly<Record<PyroTalkMood, string>> = {
  idle: "Pyro · Ready",
  listening: "Pyro · Listening",
  thinking: "Pyro · Thinking",
  speaking: "Pyro · Speaking",
  alert: "Pyro · Safety Alert",
  "arm-demo": "Pyro · AEGIS-DRAG Demo",
};

const SAFETY_BADGE_LABELS: Readonly<Record<SafetyRule, string>> = {
  emergency: "Emergency · Call 911",
  "water-on-grease": "Grease-Fire Safety",
};

interface AssistantBubbleHandle {
  article: HTMLElement;
  meta: HTMLElement;
  engineTag: HTMLElement;
  bubble: HTMLElement;
  textEl: HTMLParagraphElement;
}

function normalizeLabel(text: string): string {
  return text.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
}

function resolvePartFromQuery(rawPart: string | null): {
  partId: string;
  meta: RobotComponentMeta | null;
} | null {
  if (!rawPart) return null;
  const cleaned = rawPart.trim().toLowerCase();
  if (!cleaned) return null;
  const canonical = PART_QUERY_ALIASES[cleaned] ?? cleaned;
  const meta = COMPONENT_BY_ID.get(canonical) ?? null;
  return { partId: meta ? meta.id : canonical, meta };
}

function buildPartQuestion(partId: string, meta: RobotComponentMeta | null): string {
  if (meta) {
    if (meta.id === "ai-camera") {
      return "Tell me about the front wide-angle camera on PyroBot and how it detects fires.";
    }
    const cleanName = normalizeLabel(meta.name);
    return `Tell me about the ${cleanName} on PyroBot.`;
  }
  const readable = partId
    .replace(/[-_]+/g, " ")
    .replace(/[^\w\s°"″/.-]/g, "")
    .trim()
    .slice(0, 60);
  return readable
    ? `Tell me about the ${readable} on PyroBot.`
    : "What hardware and AI run on PyroBot?";
}

function resolveFinalMood(question: string, answer: PyroAnswer): PyroTalkMood {
  if (answer.safety) return "alert";
  if (answer.suggestedMood === "alert") return "alert";
  if (answer.suggestedMood === "arm-demo") return "arm-demo";
  if (ARM_TOPIC_RE.test(question) || ARM_TOPIC_RE.test(answer.text)) {
    return "arm-demo";
  }
  return "speaking";
}

function engineLabelFor(answer: PyroAnswer): string {
  return answer.engine === "qwen3-webgpu" ? PYRO_MODEL_NAME : "Instant Pyro";
}

function formatProgressPercent(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.max(0, Math.min(100, Math.round(progress * 100)));
}

function initTalkApp(): void {
  const stageContainer = document.getElementById("talk-3d-stage");
  const moodPill = document.getElementById("talk-3d-mood-pill");
  const enginePill = document.getElementById("talk-engine-pill");
  const loadQwenBtn = document.getElementById("btn-load-qwen") as HTMLButtonElement | null;
  const voiceSpeakBtn = document.getElementById("btn-voice-speak") as HTMLButtonElement | null;
  const clearChatBtn = document.getElementById("btn-clear-chat") as HTMLButtonElement | null;
  const progressBox = document.getElementById("talk-model-progress");
  const progressFill = document.getElementById("talk-model-progress-fill");
  const progressText = document.getElementById("talk-model-progress-text");
  const messagesEl = document.getElementById("talk-messages");
  const startersEl = document.getElementById("talk-starters");
  const formEl = document.getElementById("talk-form") as HTMLFormElement | null;
  const inputEl = document.getElementById("talk-input") as HTMLTextAreaElement | null;
  const micBtn = document.getElementById("btn-voice-mic") as HTMLButtonElement | null;
  const sendBtn = document.getElementById("btn-talk-send") as HTMLButtonElement | null;

  let stage: PyroTalkStageController | null = null;
  let stageDisposed = false;
  let pendingFocusPartId: string | null = null;
  let currentMood: PyroTalkMood = "idle";
  let idleReturnTimer: number | null = null;
  let progressHideTimer: number | null = null;

  let qwenReady = isQwenLoaded();
  let qwenLoading = false;
  let readAloudEnabled = false;
  let isBusy = false;
  let voiceListening = false;
  let conversationEpoch = 0;

  const history: ChatTurn[] = [];
  let voiceInput: VoiceInputController | null = null;

  const clearIdleTimer = (): void => {
    if (idleReturnTimer !== null) {
      window.clearTimeout(idleReturnTimer);
      idleReturnTimer = null;
    }
  };

  const clearProgressHideTimer = (): void => {
    if (progressHideTimer !== null) {
      window.clearTimeout(progressHideTimer);
      progressHideTimer = null;
    }
  };

  const setMood = (mood: PyroTalkMood, autoReturnToIdle = false): void => {
    clearIdleTimer();
    currentMood = mood;
    stage?.setMood(mood);

    if (moodPill) {
      moodPill.dataset.mood = mood === "idle" ? "ready" : mood;
      moodPill.textContent = MOOD_LABELS[mood];
    }

    if (autoReturnToIdle && mood !== "idle") {
      idleReturnTimer = window.setTimeout(() => {
        idleReturnTimer = null;
        if (!isBusy && !voiceListening) {
          setMood("idle", false);
        }
      }, IDLE_RETURN_DELAY_MS);
    }
  };

  const scrollMessagesToBottom = (): void => {
    if (!messagesEl) return;
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };

  const resizeInput = (): void => {
    if (!inputEl) return;
    inputEl.style.height = "auto";
    const nextHeight = Math.min(inputEl.scrollHeight, MAX_INPUT_HEIGHT_PX);
    if (nextHeight > 0) {
      inputEl.style.height = `${nextHeight}px`;
    }
  };

  const setBusyState = (busy: boolean): void => {
    isBusy = busy;
    if (sendBtn) {
      sendBtn.disabled = busy;
      sendBtn.setAttribute("aria-busy", busy ? "true" : "false");
    }
    if (startersEl) {
      const chips = startersEl.querySelectorAll<HTMLButtonElement>(".talk-starter-chip");
      for (const chip of chips) {
        chip.disabled = busy;
      }
    }
  };

  const createUserBubble = (text: string): HTMLElement => {
    const article = document.createElement("article");
    article.className = "talk-msg talk-msg--user";
    article.dataset.role = "user";

    const meta = document.createElement("div");
    meta.className = "talk-msg-meta";

    const author = document.createElement("span");
    author.className = "talk-msg-author";
    author.textContent = "You";
    meta.appendChild(author);

    const bubble = document.createElement("div");
    bubble.className = "talk-msg-bubble";

    const p = document.createElement("p");
    p.textContent = text;
    bubble.appendChild(p);

    article.append(meta, bubble);
    return article;
  };

  const createAssistantBubble = (
    initialText: string,
    engineLabel: string,
    thinking = false,
  ): AssistantBubbleHandle => {
    const article = document.createElement("article");
    article.className = thinking
      ? "talk-msg talk-msg--assistant talk-msg--thinking"
      : "talk-msg talk-msg--assistant";
    article.dataset.role = "assistant";

    const meta = document.createElement("div");
    meta.className = "talk-msg-meta";

    const author = document.createElement("span");
    author.className = "talk-msg-author";
    author.setAttribute("translate", "no");
    author.textContent = "Pyro";

    const engineTag = document.createElement("span");
    engineTag.className = "talk-msg-tag";
    engineTag.textContent = engineLabel;

    meta.append(author, engineTag);

    const bubble = document.createElement("div");
    bubble.className = "talk-msg-bubble";

    const textEl = document.createElement("p");
    textEl.textContent = initialText;

    if (thinking) {
      const thinkingRow = document.createElement("div");
      thinkingRow.className = "talk-thinking";
      const dots = document.createElement("span");
      dots.className = "talk-thinking-dots";
      dots.setAttribute("aria-hidden", "true");
      dots.append(
        document.createElement("span"),
        document.createElement("span"),
        document.createElement("span"),
      );
      const label = document.createElement("span");
      label.textContent = initialText;
      thinkingRow.append(dots, label);
      bubble.appendChild(thinkingRow);
    } else {
      bubble.appendChild(textEl);
    }

    article.append(meta, bubble);
    return { article, meta, engineTag, bubble, textEl };
  };

  const setAssistantBubbleText = (handle: AssistantBubbleHandle, text: string): void => {
    if (handle.article.classList.contains("talk-msg--thinking")) {
      handle.article.classList.remove("talk-msg--thinking");
      handle.bubble.replaceChildren(handle.textEl);
    }
    handle.textEl.textContent = text;
  };

  const applySafetyBadge = (handle: AssistantBubbleHandle, rule: SafetyRule): void => {
    handle.article.classList.add(
      rule === "emergency" ? "talk-msg--emergency" : "talk-msg--safety",
    );
    handle.article.dataset.safety = rule;
    if (rule === "emergency") {
      handle.article.dataset.severity = "emergency";
    }

    const existing = handle.meta.querySelector(".talk-msg-tag--safety");
    if (existing) {
      existing.textContent = SAFETY_BADGE_LABELS[rule];
      return;
    }

    const safetyTag = document.createElement("span");
    safetyTag.className = "talk-msg-tag talk-msg-tag--safety";
    safetyTag.dataset.safety = rule;
    safetyTag.textContent = SAFETY_BADGE_LABELS[rule];
    handle.meta.appendChild(safetyTag);
  };

  const updateEnginePill = (mode: "instant" | "loading" | "qwen"): void => {
    if (!enginePill) return;
    if (mode === "qwen") {
      enginePill.dataset.engine = "qwen";
      enginePill.textContent = `${PYRO_MODEL_NAME} · Local WebGPU`;
    } else if (mode === "loading") {
      enginePill.dataset.engine = "loading";
      enginePill.textContent = `Loading ${PYRO_MODEL_NAME}…`;
    } else {
      enginePill.dataset.engine = "instant";
      enginePill.textContent = "Instant Pyro";
    }
  };

  const renderProgress = (progress: LoadProgress): void => {
    clearProgressHideTimer();
    const pct = formatProgressPercent(progress.progress);
    if (progressBox) {
      progressBox.hidden = false;
    }
    if (progressFill) {
      progressFill.style.width = `${pct}%`;
    }
    if (progressText) {
      const detail = progress.text ? progress.text.trim() : `Loading ${PYRO_MODEL_NAME}…`;
      progressText.textContent = `${pct}% · ${detail}`;
    }
  };

  const setQwenButtonUnsupported = (): void => {
    if (!loadQwenBtn) return;
    loadQwenBtn.textContent = "Instant Pyro mode";
    loadQwenBtn.disabled = true;
    loadQwenBtn.dataset.state = "unsupported";
    loadQwenBtn.setAttribute("aria-disabled", "true");
    loadQwenBtn.title =
      "WebGPU is not available in this browser — Instant Pyro answers immediately with local safety rails.";
  };

  const setQwenButtonReady = (): void => {
    if (!loadQwenBtn) return;
    loadQwenBtn.textContent = `${PYRO_MODEL_NAME} Active`;
    loadQwenBtn.disabled = true;
    loadQwenBtn.dataset.state = "ready";
    loadQwenBtn.setAttribute("aria-busy", "false");
    loadQwenBtn.setAttribute("aria-pressed", "true");
    loadQwenBtn.title = `${PYRO_MODEL_NAME} is loaded locally on WebGPU.`;
  };

  const configureQwenButton = async (): Promise<void> => {
    if (!loadQwenBtn) return;
    if (qwenReady) {
      updateEnginePill("qwen");
      setQwenButtonReady();
      return;
    }

    const supported = await hasWebGpuSupport();
    if (stageDisposed) return;

    if (supported) {
      loadQwenBtn.textContent = `Enable ${PYRO_MODEL_NAME} (WebGPU)`;
      loadQwenBtn.disabled = false;
      loadQwenBtn.dataset.state = "available";
      loadQwenBtn.title = `Download and run ${PYRO_MODEL_NAME} locally in your browser via WebGPU.`;
    } else {
      setQwenButtonUnsupported();
    }
  };

  const handleLoadQwen = async (): Promise<void> => {
    if (!loadQwenBtn || qwenReady || qwenLoading) return;
    qwenLoading = true;
    clearProgressHideTimer();

    loadQwenBtn.disabled = true;
    loadQwenBtn.dataset.state = "loading";
    loadQwenBtn.setAttribute("aria-busy", "true");
    loadQwenBtn.textContent = `Loading ${PYRO_MODEL_NAME}…`;
    updateEnginePill("loading");
    renderProgress({ progress: 0.02, text: `Initializing ${PYRO_MODEL_NAME} on WebGPU…` });

    try {
      await loadPyroModel((report) => {
        if (!stageDisposed) {
          renderProgress(report);
        }
      });

      if (stageDisposed) return;
      qwenReady = true;
      qwenLoading = false;
      updateEnginePill("qwen");
      setQwenButtonReady();
      renderProgress({ progress: 1, text: `${PYRO_MODEL_NAME} ready on local WebGPU.` });

      progressHideTimer = window.setTimeout(() => {
        progressHideTimer = null;
        if (progressBox) {
          progressBox.hidden = true;
        }
      }, PROGRESS_HIDE_DELAY_MS);
    } catch (err) {
      if (stageDisposed) return;
      qwenLoading = false;
      qwenReady = false;
      updateEnginePill("instant");
      loadQwenBtn.setAttribute("aria-busy", "false");

      if (err instanceof LocalAiUnsupported) {
        setQwenButtonUnsupported();
        if (progressBox) {
          progressBox.hidden = false;
        }
        if (progressFill) {
          progressFill.style.width = "0%";
        }
        if (progressText) {
          progressText.textContent =
            "WebGPU is unavailable in this browser — continuing in Instant Pyro mode.";
        }
      } else {
        loadQwenBtn.disabled = false;
        loadQwenBtn.dataset.state = "error";
        loadQwenBtn.textContent = `Enable ${PYRO_MODEL_NAME} (WebGPU)`;
        if (progressBox) {
          progressBox.hidden = false;
        }
        if (progressText) {
          progressText.textContent =
            "Couldn’t finish loading Qwen3 1.7B right now — Instant Pyro stays ready.";
        }
      }
    }
  };

  const populateStarterChips = (): void => {
    if (!startersEl) return;
    startersEl.replaceChildren();
    for (const prompt of PYRO_STARTER_PROMPTS) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "talk-starter-chip";
      chip.dataset.prompt = prompt;
      chip.textContent = prompt;
      startersEl.appendChild(chip);
    }
  };

  let activeTurnAbort: AbortController | null = null;

  const abortActiveGeneration = (): void => {
    if (activeTurnAbort) {
      activeTurnAbort.abort();
      activeTurnAbort = null;
    }
    interruptPyroGeneration();
  };

  const submitQuestion = async (rawQuestion: string): Promise<void> => {
    const question = rawQuestion.trim();
    if (!question || isBusy || !messagesEl) return;

    const turnEpoch = conversationEpoch;
    abortActiveGeneration();
    const turnAbort = new AbortController();
    activeTurnAbort = turnAbort;

    if (voiceListening) {
      voiceInput?.abort();
    }
    stopSpeaking();

    if (inputEl) {
      inputEl.value = "";
      resizeInput();
    }

    setBusyState(true);
    setMood("thinking", false);

    history.push({ role: "user", content: question });
    if (history.length > MAX_HISTORY_TURNS) {
      history.splice(0, history.length - MAX_HISTORY_TURNS);
    }

    messagesEl.appendChild(createUserBubble(question));
    const pendingEngineLabel = qwenReady ? PYRO_MODEL_NAME : "Instant Pyro";
    const assistantBubble = createAssistantBubble("Thinking…", pendingEngineLabel, true);
    messagesEl.appendChild(assistantBubble.article);
    scrollMessagesToBottom();

    const prefersArmDemo = ARM_TOPIC_RE.test(question);

    try {
      const snapshot = await fetchLivePyroSnapshot().catch(() => null);
      if (turnEpoch !== conversationEpoch || turnAbort.signal.aborted || stageDisposed) return;

      const briefing = buildKitchenContextBriefing(snapshot);
      let switchedToStreamingMood = false;

      const answer = await answerPyro(
        history,
        briefing,
        (streamedText) => {
          if (turnEpoch !== conversationEpoch || turnAbort.signal.aborted || stageDisposed) return;
          if (!switchedToStreamingMood && streamedText.trim().length > 0) {
            switchedToStreamingMood = true;
            setMood(prefersArmDemo ? "arm-demo" : "speaking", false);
          }
          assistantBubble.article.classList.add("is-streaming");
          setAssistantBubbleText(assistantBubble, streamedText);
          scrollMessagesToBottom();
        },
        { useQwen: qwenReady, signal: turnAbort.signal },
      );

      if (turnEpoch !== conversationEpoch || turnAbort.signal.aborted || stageDisposed) return;

      assistantBubble.article.classList.remove("is-streaming");
      assistantBubble.article.dataset.engine = answer.engine;
      assistantBubble.engineTag.textContent = engineLabelFor(answer);
      setAssistantBubbleText(assistantBubble, answer.text);

      if (answer.safety) {
        applySafetyBadge(assistantBubble, answer.safety);
      }

      history.push({ role: "assistant", content: answer.text });
      if (history.length > MAX_HISTORY_TURNS) {
        history.splice(0, history.length - MAX_HISTORY_TURNS);
      }

      const finalMood = resolveFinalMood(question, answer);
      setMood(finalMood, true);
      scrollMessagesToBottom();

      if (readAloudEnabled) {
        speakText(answer.text);
      }
    } catch {
      if (turnEpoch !== conversationEpoch || turnAbort.signal.aborted || stageDisposed) return;
      assistantBubble.article.classList.remove("is-streaming");
      assistantBubble.engineTag.textContent = "Instant Pyro";
      setAssistantBubbleText(
        assistantBubble,
        "Something interrupted that reply. Try asking again, or open Connect your Pyro for live controls.",
      );
      setMood("idle", false);
      scrollMessagesToBottom();
    } finally {
      if (activeTurnAbort === turnAbort) {
        activeTurnAbort = null;
      }
      if (turnEpoch === conversationEpoch && !stageDisposed) {
        setBusyState(false);
      }
    }
  };

  const resetConversation = (): void => {
    conversationEpoch += 1;
    abortActiveGeneration();
    clearIdleTimer();
    stopSpeaking();
    if (voiceListening) {
      voiceInput?.abort();
    }
    history.length = 0;
    pendingFocusPartId = null;
    stage?.focusPart(null);
    setBusyState(false);
    setMood("idle", false);

    if (messagesEl) {
      messagesEl.replaceChildren();
      const welcome = createAssistantBubble(
        WELCOME_MESSAGE,
        qwenReady ? PYRO_MODEL_NAME : "Instant Pyro",
        false,
      );
      messagesEl.appendChild(welcome.article);
      scrollMessagesToBottom();
    }

    if (inputEl) {
      inputEl.value = "";
      resizeInput();
      inputEl.focus();
    }
  };

  const updateMicUi = (state: VoiceState): void => {
    voiceListening = state === "listening";
    if (!micBtn) return;

    micBtn.setAttribute("aria-pressed", voiceListening ? "true" : "false");
    micBtn.classList.toggle("is-listening", voiceListening);

    if (state === "listening") {
      micBtn.title = "Listening… click to stop";
      micBtn.setAttribute("aria-label", "Stop voice input");
      setMood("listening", false);
    } else if (state === "denied") {
      micBtn.title = "Microphone access denied";
      micBtn.setAttribute("aria-label", "Microphone access denied");
      if (!isBusy) {
        setMood("idle", false);
      }
    } else if (state === "error") {
      micBtn.title = "Voice input unavailable — try again";
      micBtn.setAttribute("aria-label", "Voice input");
      if (!isBusy) {
        setMood("idle", false);
      }
    } else {
      micBtn.title = "Speak your question";
      micBtn.setAttribute("aria-label", "Voice input");
      if (!isBusy && currentMood === "listening") {
        setMood("idle", false);
      }
    }
  };

  const setupVoiceControls = (): void => {
    if (micBtn) {
      if (!isVoiceInputSupported()) {
        micBtn.hidden = true;
      } else {
        voiceInput = createVoiceInput({
          onHeard: (interimText) => {
            if (!inputEl) return;
            inputEl.value = interimText;
            resizeInput();
          },
          onDone: (finalText) => {
            const trimmed = finalText.trim();
            if (!trimmed) return;
            if (inputEl) {
              inputEl.value = trimmed;
              resizeInput();
            }
            void submitQuestion(trimmed);
          },
          onStateChange: updateMicUi,
        });

        micBtn.addEventListener("click", () => {
          if (!voiceInput) return;
          if (voiceListening) {
            voiceInput.stop();
          } else if (!isBusy) {
            stopSpeaking();
            inputEl?.focus();
            voiceInput.start();
          }
        });
      }
    }

    if (voiceSpeakBtn) {
      if (!isVoiceOutputSupported()) {
        voiceSpeakBtn.hidden = true;
      } else {
        voiceSpeakBtn.setAttribute("aria-pressed", "false");
        voiceSpeakBtn.addEventListener("click", () => {
          readAloudEnabled = !readAloudEnabled;
          voiceSpeakBtn.setAttribute("aria-pressed", readAloudEnabled ? "true" : "false");
          voiceSpeakBtn.classList.toggle("is-active", readAloudEnabled);
          if (!readAloudEnabled) {
            stopSpeaking();
          }
        });
      }
    }
  };

  const mountLive3dStage = (): void => {
    if (!stageContainer) return;
    // Defer the Three.js import by one animation frame so initial HTML/CSS paints instantaneously.
    window.requestAnimationFrame(() => {
      if (stageDisposed) return;
      void import("./pyroTalkStage")
        .then(async ({ createPyroTalkStage }) => {
          if (stageDisposed || !stageContainer) return;
          const nextStage = createPyroTalkStage();
          stage = nextStage;
          await nextStage.mount(stageContainer);
          if (stageDisposed) {
            nextStage.dispose();
            return;
          }
          nextStage.setMood(currentMood);
          if (pendingFocusPartId) {
            nextStage.focusPart(pendingFocusPartId);
          }
        })
        .catch(() => {
          // Gracefully degrade to the styled dark backdrop if WebGL fails to initialize.
        });
    });
  };

  // Wire UI interactions
  populateStarterChips();
  setupVoiceControls();
  void configureQwenButton();

  loadQwenBtn?.addEventListener("click", () => {
    void handleLoadQwen();
  });

  clearChatBtn?.addEventListener("click", () => {
    resetConversation();
  });

  startersEl?.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const chip = target.closest<HTMLButtonElement>(".talk-starter-chip");
    if (!chip || chip.disabled) return;
    const prompt = (chip.dataset.prompt ?? chip.textContent ?? "").trim();
    if (prompt) {
      void submitQuestion(prompt);
    }
  });

  formEl?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!inputEl) return;
    void submitQuestion(inputEl.value);
  });

  inputEl?.addEventListener("input", () => {
    resizeInput();
  });

  inputEl?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void submitQuestion(inputEl.value);
    }
  });

  // Lazily mount the 3D PyroBot stage right after first paint
  mountLive3dStage();

  // Handle ?part=<component-id> deep links from the showcase Spec Drawer
  const params = new URLSearchParams(window.location.search);
  const resolvedPart = resolvePartFromQuery(params.get("part"));
  if (resolvedPart) {
    pendingFocusPartId = resolvedPart.partId;
    const partQuestion = buildPartQuestion(resolvedPart.partId, resolvedPart.meta);
    window.requestAnimationFrame(() => {
      if (!stageDisposed) {
        void submitQuestion(partQuestion);
      }
    });
  }

  // Clean up Three.js WebGL context & voice controllers when leaving the page,
  // while preserving bfcache restores (event.persisted === true).
  const handlePageHide = (event: PageTransitionEvent): void => {
    clearIdleTimer();
    clearProgressHideTimer();
    abortActiveGeneration();
    voiceInput?.abort();
    stopSpeaking();
    if (!event.persisted) {
      if (stageDisposed) return;
      stageDisposed = true;
      stage?.dispose();
      stage = null;
    }
  };

  const handlePageShow = (event: PageTransitionEvent): void => {
    if (event.persisted && !stage) {
      stageDisposed = false;
      mountLive3dStage();
    }
  };

  window.addEventListener("pagehide", handlePageHide);
  window.addEventListener("pageshow", handlePageShow);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initTalkApp, { once: true });
} else {
  initTalkApp();
}
