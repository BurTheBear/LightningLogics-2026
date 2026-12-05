import { KITCHEN_ZONES, formatKitchenZoneLabel, type KitchenZone } from "./story";
import type { ComplianceEventType } from "./telemetryStore";

export type RobotRole = "chef" | "supervisor";

export type SensitivityLevel = "low" | "medium" | "high";

export type RobotAlertState =
  | "patrolling"
  | "scanning"
  | "fire_detected"
  | "deploying"
  | "extinguished"
  | "estopped";

export type RobotCommand =
  | "scan"
  | "ignite_fire"
  | "deploy_blanket"
  | "manual_stop"
  | "reset_system"
  | "dismiss_alert";

export interface IncidentLogEntry {
  id: string;
  time: string;
  zone: string;
  event: string;
  tone: "ok" | "alert" | "deploy" | "stop";
}

export interface RobotSimState {
  status: RobotAlertState;
  fireActive: boolean;
  zoneId: string;
  fireZone: string;
  confidence: number;
  blanketLoaded: boolean;
  manualStop: boolean;
  batteryPct: number;
  standoffCm: number;
  inferenceMs: number;
  role: RobotRole;
  sensitivity: SensitivityLevel;
}

export interface DetectionEventJson {
  type: "fire" | "clear";
  confidence: number;
  zone: string;
  standoff_cm: number;
  sensitivity: SensitivityLevel;
  human_confirmed: boolean;
  blanket_status: "loaded" | "deploying" | "deployed";
  timestamp: string;
}

export interface AssistantReply {
  reply: string;
  nextState: RobotSimState;
  robotCommand?: RobotCommand;
  badgeText: string;
  badgeTone: "ok" | "alert" | "deploy" | "stop";
  logEvent?: string;
  complianceType?: ComplianceEventType;
}

const DEFAULT_ZONE: KitchenZone = KITCHEN_ZONES[0];

function resolveZoneById(zoneId: string): KitchenZone {
  return KITCHEN_ZONES.find((z) => z.id === zoneId) ?? DEFAULT_ZONE;
}

function matchZoneInQuery(queryLower: string): KitchenZone | undefined {
  return KITCHEN_ZONES.find(
    (z) =>
      queryLower.includes(z.id) ||
      queryLower.includes(z.shortLabel.toLowerCase()) ||
      queryLower.includes(z.displayLabel.toLowerCase()) ||
      queryLower.includes(z.label.toLowerCase()),
  );
}

export const BASE_FIRE_CONFIDENCE = 96.4;
export const AUTO_DEPLOY_THRESHOLD_PCT = 20;

export function computeEffectiveConfidence(
  baseConf: number,
  sensitivity: SensitivityLevel,
  fireActive: boolean,
): number {
  if (!fireActive) return 0;
  const delta = sensitivity === "low" ? -4.2 : sensitivity === "high" ? 2.4 : 0;
  const clamped = Math.max(0, Math.min(99.4, baseConf + delta));
  return Number(clamped.toFixed(1));
}

function simulatedConfidenceForSensitivity(sensitivity: SensitivityLevel): number {
  return computeEffectiveConfidence(BASE_FIRE_CONFIDENCE, sensitivity, true);
}

export const INITIAL_SIM_STATE: RobotSimState = {
  status: "fire_detected",
  fireActive: true,
  zoneId: DEFAULT_ZONE.id,
  fireZone: DEFAULT_ZONE.label,
  confidence: 96.4,
  blanketLoaded: true,
  manualStop: false,
  batteryPct: 86,
  standoffCm: DEFAULT_ZONE.defaultStandoffCm,
  inferenceMs: 18,
  role: "chef",
  sensitivity: "medium",
};

export const ASSISTANT_STATE_LABELS = {
  deployAction: "Deploy blanket",
  deploying: "Deploying…",
  deployed: "Blanket deployed",
  holdAction: "Hold",
  holding: "Holding. Pyro is still watching.",
} as const;

export function formatFireAlertReply(zoneLabel: string, confidence: number): string {
  const cleanZone = formatKitchenZoneLabel(zoneLabel);
  if (confidence > AUTO_DEPLOY_THRESHOLD_PCT) {
    return `Small kitchen fire at ${cleanZone} (${confidence.toFixed(1)}% confidence, above 20% fire threshold). Automatically locking active 4WD tank-pivot pursuit to 0.25\u00A0ft (7.62\u00A0cm) calibrated standoff to deploy the passive AEGIS-DRAG floor-dragging 14×14″ fire blanket — always moving even with people in view, with instant hardware and app E-stop and Hold ready.`;
  }
  return `Possible flare-up at ${cleanZone} (${confidence.toFixed(1)}% confidence, at or below 20% auto-deploy threshold). Monitoring locally on Qualcomm Arduino UNO Q under the 70% thermal cap; instant E-stop and manual deploy stay ready.`;
}

export const INITIAL_ALERT_REPLY = formatFireAlertReply(
  INITIAL_SIM_STATE.fireZone,
  INITIAL_SIM_STATE.confidence,
);

export const QUICK_PROMPTS: { label: string; prompt: string; accent?: boolean }[] = [
  { label: "Is there a fire?", prompt: "Is there a fire?" },
  {
    label: "Deploy blanket",
    prompt: "Deploy the passive AEGIS-DRAG fire blanket now",
    accent: true,
  },
  { label: "Hold", prompt: "Hold" },
  { label: "Simulate a pan fire", prompt: "Simulate a pan fire" },
  { label: "Manual E-stop", prompt: "Manual emergency stop" },
  { label: "Reset and reload blanket", prompt: "Reset and reload blanket" },
  { label: "Do you clean spills?", prompt: "Do you clean spills?" },
];

export function buildDetectionEventJson(state: RobotSimState): DetectionEventJson {
  const confidence = state.fireActive
    ? Number((state.confidence > 1 ? state.confidence / 100 : state.confidence).toFixed(3))
    : 0;

  let blanket_status: DetectionEventJson["blanket_status"] = "loaded";
  if (state.status === "deploying") {
    blanket_status = "deploying";
  } else if (!state.blanketLoaded) {
    blanket_status = "deployed";
  }

  return {
    type: state.fireActive ? "fire" : "clear",
    confidence,
    zone: state.fireZone,
    standoff_cm: state.standoffCm,
    sensitivity: state.sensitivity,
    human_confirmed: state.status === "deploying" || state.status === "extinguished",
    blanket_status,
    timestamp: new Date().toISOString(),
  };
}

export function completeDeploymentState(current: RobotSimState): RobotSimState {
  if (current.status !== "deploying" || current.manualStop) {
    return { ...current };
  }

  return {
    ...current,
    status: "extinguished",
    fireActive: false,
    confidence: 0,
    blanketLoaded: false,
  };
}

function isExplanatoryQuestion(q: string): boolean {
  if (q.endsWith("?")) {
    return true;
  }
  return /^(?:how\s+(?:does|do|did|much|many|fast|far|close|hot|big|heavy|long|is|are|to|would|could|can)\b|why\s+(?:does|do|did|is|are|would|won['’]t|doesn['’]t|don['’]t|can['’]t|no|not|use|carry|dry)\b|what(?:['’]s|\s+(?:is|are|does|do|did|about|kind|happens|if|temp|temperature|camera|sensor|sensors|board|battery|parts))\b|when\s+(?:does|do|will|is|can)\b|where\s+(?:does|do|is|can)\b|who\s+(?:built|made|created|is|are|can|designed)\b|which\b|(?:is|are)\s+(?:it|pyro|this|you|there|deployment|the\s+(?:robot|rover|arm|blanket|e-?stop|pan|camera|thermal|prototype))\b|(?:will|would|could|should)\s+(?:it|pyro|you|a\s+(?:person|human|chef|supervisor)|the\s+(?:robot|rover|arm|blanket|e-?stop))\b|(?:does|do)\s+(?:it|pyro|you|a\s+(?:person|human|chef|supervisor)|the\s+(?:robot|rover|e-?stop|blanket|camera))\b|can\s+(?:it|pyro|you|i)\b|(?:explain|describe)\b|tell\s+me\s+(?:about|how|why|what|if|whether)\b)/.test(
    q,
  );
}

export function processRobotQuery(input: string, current: RobotSimState): AssistantReply {
  const q = input.trim().toLowerCase();
  const activeZone = resolveZoneById(current.zoneId);
  const activeZoneDisplay = formatKitchenZoneLabel(activeZone);
  const currentZoneDisplay = formatKitchenZoneLabel(current.fireZone);
  const isQuestion = isExplanatoryQuestion(q);

  if (!q) {
    return {
      reply:
        "Ready on the local link. At 20% local UNO Q fire confidence, Pyro locks active 4WD tank-pivot pursuit to 0.25\u00A0ft (7.62\u00A0cm) and deploys its passive AEGIS-DRAG floor-dragging 14×14″ fire blanket with zero motorized arms and zero water — ask “Is there a fire?”, trigger “Deploy blanket” or “Hold”, simulate a pan fire, or hit the instant E-stop.",
      nextState: { ...current },
      badgeText: "Awaiting command",
      badgeTone: "ok",
    };
  }

  // 1. Reset / reload / retract / clear emergency stop (imperative commands only; never clears on standby questions)
  if (
    !isQuestion &&
    /\b(reset|reload|retract|resume|restart|stow|(?:return|go|back)\s+to\s+standby|^standby$|clear\s*(the\s*)?(e-?stop|stop|emergency|fault)|release\s*(the\s*)?(e-?stop|stop))\b/.test(
      q,
    )
  ) {
    const wasStopped = current.manualStop;
    const standbyStandoff = Math.max(activeZone.defaultStandoffCm + 12, 54);
    return {
      reply: wasStopped
        ? `Manual emergency stop cleared. Passive AEGIS-DRAG frame reset (<5\u00A0s, zero actuators to re-home) with a fresh pre-spread 14×14″ (35.5\u00A0cm) dry fiberglass blanket mounted on the FNK0041 chassis, and 4WD drive motors re-enabled. ${activeZoneDisplay} is clear and Pyro is back on standby.`
        : `System reset. Passive AEGIS-DRAG frame reloaded (<5\u00A0s) with a fresh pre-spread 14×14″ (35.5\u00A0cm) dry fiberglass blanket mounted cleanly on the FNK0041 chassis, and the station is clear. Pyro is watching ${activeZoneDisplay} on standby.`,
      nextState: {
        ...current,
        status: "patrolling",
        fireActive: false,
        zoneId: activeZone.id,
        fireZone: activeZone.label,
        confidence: 0,
        blanketLoaded: true,
        manualStop: false,
        standoffCm: standbyStandoff,
      },
      robotCommand: "reset_system",
      badgeText: "System reset",
      badgeTone: "ok",
      logEvent: wasStopped
        ? "Manual E-stop cleared, AEGIS-DRAG 14×14″ passive blanket reloaded"
        : "System reset, AEGIS-DRAG 14×14″ passive blanket reloaded",
      complianceType: "system_reset",
    };
  }

  // 2. Manual emergency stop / halt / kill switch (imperative commands; questions about E-stop do not mutate state)
  if (
    !isQuestion &&
    /\b(e-?stop|emergency\s*stop|manual\s*stop|kill\s*switch|halt|freeze|cut\s*power|shut\s*down|stop\s*(everything|now|all|robot|immediately))\b/.test(
      q,
    )
  ) {
    const midDeployNote =
      current.status === "deploying"
        ? ` Passive AEGIS-DRAG approach halted mid-run; the pre-spread dry blanket remains staged clear and the flare-up at ${currentZoneDisplay} is still active.`
        : "";
    return {
      reply: `Manual emergency stop engaged. All four FNK0041 drive motors are halted and locked out in under 15\u00A0ms alongside the 650\u00A0ms STM32 dead-man watchdog.${midDeployNote} Say “Reset and reload blanket” once the area is safe.`,
      nextState: {
        ...current,
        status: "estopped",
        manualStop: true,
      },
      robotCommand: "manual_stop",
      badgeText: "Manual E-stop engaged",
      badgeTone: "stop",
      logEvent: "Manual E-stop engaged, 4WD drive motors locked out",
      complianceType: "manual_estop",
    };
  }

  // 3. Spills / water / mop questions (allow "Why dry blanket instead of water?" to route to 7c)
  const isWhyDryBlanketQuery =
    /\bwhy\b.*\b(dry|blanket|fiberglass)\b|\b(dry\s*blanket|fiberglass\s*blanket)\b.*\bwhy\b/.test(
      q,
    ) &&
    !/\b(spill|spills|mop|mopper|mopping|spray|wet|puddle|clean\s*up|floor\s*clean|wipe|liquid)\b/.test(
      q,
    );
  if (
    !isWhyDryBlanketQuery &&
    /\b(spill|spills|mop|mopper|mopping|water|spray|wet|puddle|clean\s*up|floor\s*clean|wipe|liquid|grease\s*water)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "No. Pyro is built for small, contained kitchen pan fires only. It does zero spill cleanup, does not mop floors, and carries zero water because water spreads grease and electrical fires. At 20% local UNO Q vision confidence, it tracks with active 4WD tank-pivot turning to 0.25\u00A0ft (7.62\u00A0cm) even with people in view and deploys its 100% passive AEGIS-DRAG floor-dragging 14×14″ (35.5\u00A0cm) dry woven fiberglass fire blanket — zero motorized arms, zero actuator motors, and an instant hardware and app E-stop always ready. This is a hackathon prototype and not a substitute for UL-300 commercial hood suppression systems, certified fire extinguishers, or calling 911.",
      nextState: { ...current },
      badgeText: "Fire only, zero water",
      badgeTone: "ok",
    };
  }

  // 4. Simulate / ignite / test small pan fire
  if (
    !isQuestion &&
    /\b(simulate|ignite|demo\s*fire|spark\s*(a\s*)?fire|(start|light|trigger|create|test)\s*(a\s*)?(small\s*)?(demo\s*)?(pan\s*)?fire|test\s*flare)\b/.test(
      q,
    )
  ) {
    const targetZone = matchZoneInQuery(q) ?? activeZone;
    const conf = simulatedConfidenceForSensitivity(current.sensitivity);
    return {
      reply: formatFireAlertReply(targetZone.displayLabel, conf),
      nextState: {
        ...current,
        status: "fire_detected",
        fireActive: true,
        zoneId: targetZone.id,
        fireZone: targetZone.label,
        confidence: conf,
        blanketLoaded: true,
        manualStop: false,
        standoffCm: targetZone.defaultStandoffCm,
      },
      robotCommand: "ignite_fire",
      badgeText: `Pan fire (${conf.toFixed(1)}%)`,
      badgeTone: "alert",
      logEvent:
        conf > AUTO_DEPLOY_THRESHOLD_PCT
          ? `Small flame detected (${conf.toFixed(1)}%), above 20% autonomous follow threshold`
          : `Small flame detected (${conf.toFixed(1)}%), monitoring at or below 20% threshold`,
      complianceType: "detection",
    };
  }

  // 5. Hold / dismiss / pause auto-deploy (imperative only; questions explain without mutating)
  if (
    !isQuestion &&
    /\b(hold\s*\/?\s*dismiss|dismiss(\s*alert)?|do\s*not\s*deploy|don['’]t\s*deploy|dont\s*deploy|deny|cancel|abort|hold(\s*off|\s*deployment)?|stand\s*down|false\s*alarm|not\s*now|no\s*,?\s*(don['’]t|do\s*not|wait|stop|thanks?))\b/.test(
      q,
    )
  ) {
    if (current.manualStop) {
      return {
        reply:
          "Manual emergency stop is active. All four FNK0041 drive motors stay locked out with the passive AEGIS-DRAG 14×14″ blanket held stowed in standby.",
        nextState: { ...current },
        badgeText: "Manual E-stop active",
        badgeTone: "stop",
      };
    }

    if (current.status === "deploying") {
      return {
        reply:
          "Deploying… Pyro is already executing its passive AEGIS-DRAG floor-dragging run to 0.25\u00A0ft (7.62\u00A0cm). Press the manual E-stop to halt all four drive motors immediately.",
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    return {
      reply: `Holding. Pyro is still watching. Autonomous 20%-lock pursuit is paused and the passive AEGIS-DRAG 14×14″ dry blanket stays stowed at ${current.standoffCm}\u00A0cm standoff until you resume or trigger deployment.`,
      nextState: { ...current },
      robotCommand: "dismiss_alert",
      badgeText: "Holding",
      badgeTone: "ok",
      logEvent: "Holding, autonomous pursuit paused and AEGIS-DRAG blanket stays stowed",
      complianceType: "false_alarm_rejected",
    };
  }

  // 6. Deploy / smother / extinguish command (imperative trigger; auto-deploy also fires at >=20% confidence)
  if (
    !isQuestion &&
    /\b(permission|deploy(\s*(the\s*)?(passive\s*)?(aegis[-\s]?drag\s*)?(fire\s*)?blanket)?|smother|confirm|go\s*ahead|put\s*it\s*out|extinguish|authorize|approve|approved|yes|yeah|yep|(drop|use|release|drape|drag|throw)\s*(the\s*)?(passive\s*)?(aegis[-\s]?drag\s*)?(fire\s*)?blanket|cover\s*(the\s*)?(fire|pan|flame))\b/.test(
      q,
    )
  ) {
    if (current.manualStop) {
      return {
        reply:
          "Deployment blocked while manual emergency stop is active. Say “Reset and reload blanket” once the area is safe to clear the E-stop.",
        nextState: { ...current },
        badgeText: "Blocked by E-stop",
        badgeTone: "stop",
        logEvent: "Deployment blocked, manual E-stop active",
      };
    }

    if (current.status === "deploying") {
      return {
        reply: `Deploying… Tracking with active 4WD tank-pivot turning to 0.25\u00A0ft (7.62\u00A0cm) calibrated standoff to lay the passive AEGIS-DRAG floor-dragging 14×14″ dry fiberglass blanket over ${currentZoneDisplay}.`,
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    if (!current.blanketLoaded) {
      return {
        reply:
          "Blanket deployed over the test zone. Say “Reset and reload blanket” for a fast <5\u00A0s passive AEGIS-DRAG reset with a fresh pre-spread 14×14″ blanket.",
        nextState: { ...current },
        badgeText: "Blanket deployed",
        badgeTone: "ok",
      };
    }

    if (!current.fireActive) {
      return {
        reply:
          "No active flame on the Logitech C925e feed, so the passive AEGIS-DRAG blanket stays staged in standby. Say “Simulate a pan fire” to run a test.",
        nextState: { ...current },
        badgeText: "No active flame",
        badgeTone: "ok",
      };
    }

    return {
      reply: `Deploying… Above 20% fire confidence from ${current.standoffCm}\u00A0cm, braking smoothly to calibrated 0.25\u00A0ft (7.62\u00A0cm) standoff to deploy the 100% passive AEGIS-DRAG floor-dragging 14×14″ dry fiberglass fire blanket onto ${currentZoneDisplay} with zero motorized arms and zero water — instant E-stop stays ready.`,
      nextState: {
        ...current,
        status: "deploying",
        fireActive: true,
        blanketLoaded: true,
      },
      robotCommand: "deploy_blanket",
      badgeText: "Deploying…",
      badgeTone: "deploy",
      logEvent: "Deploying passive AEGIS-DRAG 14×14″ floor-dragging fiberglass blanket to 0.25 ft (7.62 cm)",
      complianceType: "human_confirm",
    };
  }

  // 7a. Team and hackathon credits (checked before hardware/fire queries so "Who built the hardware?" or "Who built the AI vision?" resolves accurately)
  if (
    /\b(team|who\s*built|who\s*made|creators?|hackathon|gaicom|lightning\s*logics|vivan|shreyansh|atharv|pranav|abhi|credits?)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Built by Team LightningLogics for the Gaicom AI Hackathon — AI for Local Businesses. Vivan and Shreyansh built the Freenove FNK0041 and passive AEGIS-DRAG hardware, Atharv built the on-device YOLO26n AI vision, Pranav built the web app and 3D showcase, and Abhi built the presentation and this in-app assistant.",
      nextState: { ...current },
      badgeText: "Team credits",
      badgeTone: "ok",
    };
  }

  // 7b. Honest prototype scope (price, purchase, certification, warranty, shipping, extinguishers, hood systems, large fires)
  if (
    /\b(price|pricing|cost|buy|purchase|order|pre-?order|warranty|warranties|ship(?:ping)?|release\s*date|launch\s*date|certif(?:ied|ication)|ul[\s-]?listed|ul[-\s]?300|nfpa|nsf|osha|approv(?:ed|al)|for\s*sale|commercial|real\s*product|customers?|testimonials?|reviews?|how\s*many\s*(restaurants?|kitchens?|units?)|extinguishers?|hood\s*(?:suppression|systems?)|(?:large|big|major|structural)\s*(?:fires?|flames?)|replace|substitutes?|evacuat\w*|911)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Pyro is a hackathon prototype, not a commercial product. There is no price, customer count, warranty, shipping date, or UL certification. It is built for small, contained kitchen pan fires only using 100% passive AEGIS-DRAG dry fiberglass smothering (zero water) and is not a substitute for UL-300 commercial hood suppression systems, UL-listed fire extinguishers, or calling 911 and emergency evacuation.",
      nextState: { ...current },
      badgeText: "Prototype scope",
      badgeTone: "ok",
    };
  }

  // 7c. Why dry fiberglass blanket, passive AEGIS-DRAG, and grease fires (quick reply: "Why dry blanket?")
  if (
    /\bwhy\b.*\b(dry|blanket|fiberglass|passive|aegis|drag)\b|\b(dry\s*blanket|fiberglass\s*blanket|aegis[-\s]?drag)\b.*\bwhy\b|\bgrease\s*fires?\b|\b(how|what)\b.*\b(smother|extinguish|put\s*out)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Water boils on hot cooking oil and splatters grease fires everywhere. Pyro carries zero water and zero actuator motors: at 20% on-device UNO Q vision confidence, it tracks with active 4WD tank-pivot turning to 0.25\u00A0ft (7.62\u00A0cm) and smothers small flames with its 100% passive AEGIS-DRAG floor-dragging 14×14″ (35.5\u00A0cm) woven fiberglass fire blanket — zero motorized arms to strip or stall, <5\u00A0s reset, and an instant hardware and app E-stop always ready.",
      nextState: { ...current },
      badgeText: "Passive AEGIS-DRAG, zero water",
      badgeTone: "ok",
    };
  }

  // 7d. Live Qualcomm Arduino UNO Q telemetry (quick reply: "UNO Q telemetry")
  if (/\b(telemetry|json|uno\s*q\s*(status|metrics|stats|info)|diagnostics?|websocket|ws\/camera|ws\/control)\b/.test(q)) {
    const blanketState =
      current.status === "deploying"
        ? "deploying"
        : current.blanketLoaded
          ? "loaded"
          : "deployed";
    const flameSummary = current.fireActive
      ? `active flame at ${currentZoneDisplay} (${current.confidence.toFixed(1)}% confidence)`
      : `${currentZoneDisplay} clear`;
    const thresholdNote = current.fireActive
      ? current.confidence > AUTO_DEPLOY_THRESHOLD_PCT
        ? "above 20% fire lock threshold"
        : "at or below 20% fire lock threshold"
      : "standby (>20% fire lock armed)";
    const estopSummary = current.manualStop ? "manual E-stop engaged" : "E-stop clear";
    return {
      reply: `Qualcomm Arduino UNO Q local telemetry: ${flameSummary} (${thresholdNote}), ~${current.inferenceMs}\u00A0ms local YOLO26n inference under 70% CPU & GPU thermal cap, sub-50\u00A0ms /ws/camera & /ws/control, ${current.standoffCm}\u00A0cm live standoff (0.25\u00A0ft / 7.62\u00A0cm calibrated stop target), ${current.sensitivity} sensitivity, passive AEGIS-DRAG blanket ${blanketState}, ${estopSummary}, 2S 18650 drive pack ${current.batteryPct}% + isolated 2″×3″ USB-C bank.`,
      nextState: { ...current },
      badgeText: `UNO Q (<50\u00A0ms WS, ≤70% cap)`,
      badgeTone: current.manualStop ? "stop" : current.fireActive ? "alert" : "ok",
    };
  }

  // 7e. Standoff / ultrasonic rangefinder check (quick reply: "Check standoff")
  if (/\b(standoff|stand-off|rangefinder|distance|0\.27\s*ft|8\.2\s*cm|1\.0\s*ft|30\.5\s*cm|how\s*(close|far))\b/.test(q)) {
    if (current.manualStop) {
      return {
        reply: `Manual E-stop is active, so Pyro is halted at ${current.standoffCm}\u00A0cm from ${currentZoneDisplay}. All four FNK0041 drive motors stay locked out until you reset.`,
        nextState: { ...current },
        badgeText: "Manual E-stop active",
        badgeTone: "stop",
      };
    }

    if (current.status === "deploying") {
      return {
        reply: `Deploying… Braking smoothly from ${current.standoffCm}\u00A0cm to the calibrated 0.25\u00A0ft (7.62\u00A0cm) stop target at ${currentZoneDisplay} to position the passive AEGIS-DRAG floor-dragging 14×14″ dry fiberglass blanket.`,
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    if (current.fireActive) {
      return {
        reply: `Fused Logitech C925e (16.0\u00A0cm mast, 70.42° HFOV) and fixed HC-SR04 (D7/D8) standoff is ${current.standoffCm}\u00A0cm from ${currentZoneDisplay}, braking proportionally to the calibrated 0.25\u00A0ft (7.62\u00A0cm) fire stop with a <26\u00A0cm front patrol bumper guard — instant E-stop and Hold stay ready.`,
        nextState: { ...current },
        badgeText: `Standoff ${current.standoffCm}\u00A0cm → 0.25\u00A0ft`,
        badgeTone: "alert",
      };
    }

    const blanketNote = current.blanketLoaded
      ? "Passive AEGIS-DRAG 14×14″ fiberglass blanket mounted cleanly on the FNK0041 frame and ready on standby."
      : "Blanket deployed; say “Reset and reload blanket” for a <5\u00A0s passive AEGIS-DRAG reload.";
    return {
      reply: `Fixed HC-SR04 (D7/D8) and Logitech C925e standoff reads ${current.standoffCm}\u00A0cm at ${currentZoneDisplay} (calibrated 0.25\u00A0ft / 7.62\u00A0cm stop target, <26\u00A0cm front patrol guard). ${blanketNote}`,
      nextState: { ...current },
      badgeText: `Standoff ${current.standoffCm}\u00A0cm`,
      badgeTone: "ok",
    };
  }

  // 7f. Simulated thermal / temperature / FLIR / IR camera honesty
  if (
    /\b(temp|temperature|thermal\s*(?:overlay|camera|view|vision)|degrees|482|68°?c|how\s*hot|residual\s*heat|flir|infrared\s*camera|ir\s*camera|heat\s*camera)\b/.test(
      q,
    )
  ) {
    if (current.fireActive) {
      return {
        reply: `The simulated AI Vision thermal overlay reads 482°C peak on the active flare-up at ${currentZoneDisplay}. The physical prototype detects flames optically on its elevated Logitech C925e mast running local YOLO26n on Qualcomm Arduino UNO Q (20% lock, active 4WD tank-pivot pursuit to 0.25\u00A0ft / 7.62\u00A0cm, passive AEGIS-DRAG blanket), with an instant E-stop always ready.`,
        nextState: { ...current },
        badgeText: "Simulated 482°C peak",
        badgeTone: "alert",
      };
    }
    if (current.status === "extinguished" || !current.blanketLoaded) {
      return {
        reply: `No active flame at ${currentZoneDisplay}. After smothering, the simulated AI Vision thermal overlay cools toward 68°C residual heat and ambient; the physical prototype detects flames optically on its elevated Logitech C925e webcam mast.`,
        nextState: { ...current },
        badgeText: "Simulated 68°C residual",
        badgeTone: "ok",
      };
    }
    return {
      reply: `No active flame at ${currentZoneDisplay}. The simulated AI Vision thermal overlay reads ambient (27°C); the physical prototype detects flames optically on its elevated Logitech C925e webcam mast.`,
      nextState: { ...current },
      badgeText: "Thermal clear",
      badgeTone: "ok",
    };
  }

  // 7g. Direct battery / dual-rail power / 2″×3″ power bank bay / 70% thermal cap check
  if (/\b(battery|power\s*bank|2[″"']?\s*[x×]\s*3|dual[-\s]?rail|thermal\s*cap|70\s*%|cpu|gpu)\b/.test(q) && !/\b(fire|flame|scan)\b/.test(q)) {
    const statusNote = current.manualStop
      ? "Manual E-stop is engaged, locking out all four 4WD motor channels."
      : current.fireActive
        ? `Small kitchen fire active at ${currentZoneDisplay} (${current.confidence.toFixed(1)}% confidence).`
        : `${currentZoneDisplay} is clear on standby.`;
    return {
      reply: `Dual-rail power is healthy: the 2S 18650 drive pack is at ${current.batteryPct}% (7.4\u00A0V nominal, A0 >5.80\u00A0V lockout) while a dedicated 2″×3″ USB-C power bank bay isolates clean 5\u00A0V compute power for the UNO Q and Logitech C925e mast under a strict 70% CPU & GPU thermal cap. ${statusNote}`,
      nextState: { ...current },
      badgeText: `Battery ${current.batteryPct}% · ≤70% cap`,
      badgeTone: current.manualStop ? "stop" : current.fireActive ? "alert" : "ok",
    };
  }

  // 7h. Chef vs supervisor console roles (checked before auto-deploy/E-stop regex so role comparison queries resolve here)
  if (
    /\b(roles?|supervisor|line\s*chef\s*(?:view|mode|vs\.?|and\s*supervisor)|chef\s*(?:view|mode|vs\.?\s*supervisor|and\s*supervisor)|who\s*can\s*confirm)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Line chef view surfaces sub-50\u00A0ms station alerts, 20%-lock pursuit status, and calibrated 0.25\u00A0ft (7.62\u00A0cm) distance telemetry, plus instant /ws/control E-stop, Hold, and manual AEGIS-DRAG deploy controls. Supervisor view adds kitchen zone selection, alert sensitivity (low, medium, high), supervisor-gated E-stop clear, thermal cap health, and timestamped incident logs.",
      nextState: { ...current },
      badgeText: "Console roles",
      badgeTone: "ok",
    };
  }

  // 7i. 20% autonomous pursuit, passive AEGIS-DRAG, people-in-view policy, reset instructions, and hardwired E-stop safety model (read-only explanation)
  if (
    isQuestion &&
    /\b(reset|reload|retract|clear\s*(?:the\s*)?(?:e-?stop|stop))\b/.test(q) &&
    !/\b(by\s*itself|on\s*its\s*own|automatic(?:ally)?|confirm(?:ation)?|permission|deploy)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "To clear a manual E-stop or reset after a run, verify the station is safe and say “Reset and reload blanket”. With zero actuator motors to re-home, the passive AEGIS-DRAG frame takes under 5 seconds to mount a fresh pre-spread 14×14″ (35.5\u00A0cm) dry fiberglass blanket and return Pyro to standby.",
      nextState: { ...current },
      badgeText: "Reset and reload",
      badgeTone: current.manualStop ? "stop" : "ok",
    };
  }

  if (
    (isQuestion &&
      /\b(e-?stop|emergency\s*stop|manual\s*stop|kill\s*switch|confirm(?:ation)?|permission|deploy|hold|dismiss|human|person|people|crowd|chef|automatic(?:ally)?|by\s*itself|by\s*yourself|on\s*its\s*own|self-?driv\w*|self-?act\w*|unattended|independent(?:ly)?|reset|dead[-\s]?straight|tank[-\s]?pivot|35\s*%|50\s*%)\b/.test(
        q,
      )) ||
    /\b(by\s*itself|by\s*yourself|on\s*its\s*own|automatic(?:ally)?|self-?driv\w*|self-?act\w*|unattended|human[\s-]in[\s-]the[\s-]loop|without\s*(?:a\s*)?(?:person|human|chef|permission|confirm)|people\s+(?:in\s+view|nearby|present|around))\b/.test(
      q,
    )
  ) {
    const estopStatus = current.manualStop ? "engaged right now" : "clear right now";
    return {
      reply: `At 20% local on-device UNO Q fire confidence, Pyro locks active 4WD tank-pivot pursuit (symmetric straight PWM inside ±14%, forward arc-steering, and ≥80% tank-pivot turning) — always moving to respond to fire even when people are in view — and brakes cleanly to 0.25\u00A0ft (7.62\u00A0cm) to deploy its 100% passive AEGIS-DRAG floor-dragging 14×14″ dry fiberglass fire blanket with zero motorized arms, zero actuator motors, and no human permission required. An instant <15\u00A0ms /ws/control app Emergency Stop, a hardwired normally closed red mushroom E-stop, and a 650\u00A0ms STM32 dead-man motor watchdog stay ready at all times (${estopStatus}).`,
      nextState: { ...current },
      badgeText: "20% lock · AEGIS-DRAG + E-stop",
      badgeTone: current.manualStop ? "stop" : "ok",
    };
  }

  // 7j. Local detection speed, sub-50 ms WebSockets, cloud, Wi-Fi, and 70% thermal cap questions
  if (
    /\b(how\s*fast|detection\s*(?:speed|time|rate)|response\s*time|local\s*detection|on-?device\s*detection|latency|sub-?50|50\s*ms)\b/.test(
      q,
    )
  ) {
    return {
      reply: `Local YOLO26n flame detection runs on the Qualcomm Arduino UNO Q in about ${current.inferenceMs}\u00A0ms under a strict 70% CPU & GPU thermal cap with zero cloud round-trips, paired with sub-50\u00A0ms /ws/camera video and <15\u00A0ms /ws/control drive & E-stop. At 20% fire confidence, Pyro tracks with active 4WD tank-pivot turning to 0.25\u00A0ft (7.62\u00A0cm) and deploys its passive AEGIS-DRAG blanket while keeping instant E-stop ready.`,
      nextState: { ...current },
      badgeText: `~${current.inferenceMs}\u00A0ms AI · <50\u00A0ms WS`,
      badgeTone: "ok",
    };
  }

  if (/\b(cloud|internet|offline|wi-?fi|subscription|monthly\s*fees?)\b/.test(q)) {
    return {
      reply:
        "YOLO26n fire detection, 20%-lock active 4WD tank-pivot pursuit, and 0.25\u00A0ft (7.62\u00A0cm) braking run 100% locally on the Qualcomm Arduino UNO Q under a 70% thermal cap with no cloud round-trips or monthly fees. Local Wi-Fi streams sub-50\u00A0ms /ws/camera video and /ws/control Emergency Stop overrides to every client.",
      nextState: { ...current },
      badgeText: "Local edge AI, no cloud",
      badgeTone: "ok",
    };
  }

  // 7k. Prototype mass, dimensions, and part count
  if (
    /\b(weigh|weight|mass|heavy|dimensions?|how\s*big|size|how\s*many\s*parts|bom|parts\s*list)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "The assembled AEGIS-DRAG prototype has 14 modular parts, weighs 1,134\u00A0g, and measures 296×242×305\u00A0mm on a Freenove 4WD Smart Car (FNK0041) with a dedicated 2″×3″ USB-C power bank bay and elevated Logitech C925e webcam mast. Open the Full parts list in How it’s built to inspect every component.",
      nextState: { ...current },
      badgeText: "14 parts, 1,134\u00A0g",
      badgeTone: "ok",
    };
  }

  // 7l. Kitchen zones and monitored stations
  if (
    /\b(zones?|stations?|where\s*do\s*you\s*(?:watch|patrol|monitor)|which\s*(?:kitchen\s*)?(?:areas?|zones?|stations?))\b/.test(
      q,
    )
  ) {
    const zoneList = KITCHEN_ZONES.map((z) => z.displayLabel).join(", ");
    return {
      reply: `Pyro monitors five kitchen stations (${zoneList}) and brakes proportionally to a calibrated 0.25\u00A0ft (7.62\u00A0cm) fire standoff stop. Active station is ${currentZoneDisplay} at ${current.standoffCm}\u00A0cm.`,
      nextState: { ...current },
      badgeText: "5 kitchen zones",
      badgeTone: current.fireActive ? "alert" : "ok",
    };
  }

  // 8. Fire status check / scan / kitchen clear / standby status
  if (
    /\b(is\s*there\s*(a\s*)?fire|any\s*fire|fire\s*right\s*now|check|scan|status|kitchen\s*clear|report|what\s*do\s*you\s*see|flame|detect|alert|standby|patrol(?:ling)?)\b/.test(
      q,
    )
  ) {
    if (current.manualStop) {
      const fireNote = current.fireActive
        ? `An active flame was last detected at ${currentZoneDisplay} (${current.confidence.toFixed(1)}% confidence)`
        : "No open flame is active";
      return {
        reply: `Manual emergency stop is active, so all four FNK0041 drive motors are locked out. ${fireNote}, and the 2S 18650 drive pack is at ${current.batteryPct}%. Say “Reset and reload blanket” once safe.`,
        nextState: { ...current },
        badgeText: "Manual E-stop active",
        badgeTone: "stop",
      };
    }

    if (current.status === "deploying") {
      return {
        reply: `Deploying… Pyro is executing active 4WD tank-pivot pursuit to 0.25\u00A0ft (7.62\u00A0cm) to lay its passive AEGIS-DRAG floor-dragging 14×14″ dry fiberglass blanket over ${currentZoneDisplay}.`,
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    if (current.fireActive) {
      return {
        reply: formatFireAlertReply(currentZoneDisplay, current.confidence),
        nextState: {
          ...current,
          status: "fire_detected",
        },
        robotCommand: "scan",
        badgeText: `Fire alert (${current.confidence.toFixed(1)}%)`,
        badgeTone: "alert",
        logEvent: `Local UNO Q scan: flame active (${current.confidence.toFixed(1)}%)`,
      };
    }

    if (current.status === "extinguished" || !current.blanketLoaded) {
      return {
        reply: `Blanket deployed. ${currentZoneDisplay} is covered by the passive AEGIS-DRAG 14×14″ dry fiberglass blanket and the Logitech C925e feed sees no open flame (2S pack ${current.batteryPct}%). Say “Reset and reload blanket” for a <5\u00A0s manual reload back to standby.`,
        nextState: {
          ...current,
          status: "extinguished",
        },
        badgeText: "Blanket deployed",
        badgeTone: "ok",
      };
    }

    return {
      reply: `Scanning ${currentZoneDisplay}… Kitchen clear. No open flame on the Logitech C925e mast, passive AEGIS-DRAG 14×14″ blanket mounted on the FNK0041 frame, 2S drive pack ${current.batteryPct}%. Say “Simulate a pan fire” to run a test.`,
      nextState: {
        ...current,
        status: "patrolling",
        confidence: 0,
      },
      robotCommand: "scan",
      badgeText: "Kitchen clear",
      badgeTone: "ok",
      logEvent: "Local UNO Q scan: zone clear",
    };
  }

  // 9. Hardware / architecture / AEGIS-DRAG / safety specs
  if (
    /\b(hardware|spec|specs|board|car|arduino|uno\s*q|qualcomm|freenove|fnk0041|4wd|aegis|drag|passive|arm|actuator|ultrasonic|hc-?sr04|camera|c925e|logitech|mast|vision|yolo|fiberglass|blanket|prototype|safety|human|how\s*(do\s*you|does\s*it)\s*work|who\s*are\s*you|what\s*are\s*you|model|inference|sensor|sensors|motor|motors|chassis|architecture)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "PyroBot (AEGIS-DRAG Edition) runs on a Freenove 4WD Smart Car (FNK0041, Ø65\u00A0mm wheels) with a dedicated 2″×3″ USB-C power bank bay, an elevated Logitech C925e webcam mast (16.0\u00A0cm, 70.42° HFOV), fixed HC-SR04 sonar (D7/D8), and a Qualcomm Arduino UNO Q (Dragonwing QRB2210 + STM32U585) executing local YOLO26n fire vision under a 70% CPU & GPU thermal cap. At 20% confidence it locks active 4WD tank-pivot pursuit even with people in view, stops cleanly at 0.25\u00A0ft (7.62\u00A0cm), and deploys its 100% passive floor-dragging 14×14″ (35.5\u00A0cm) dry woven fiberglass fire blanket with zero motorized arms and zero actuator motors, backed by sub-50\u00A0ms /ws/camera & /ws/control, an instant hardwired and app E-stop, and a 650\u00A0ms MCU dead-man watchdog. Small kitchen fires only, zero water, no spill cleanup, and not a substitute for UL-300 hood systems, certified extinguishers, or calling 911.",
      nextState: { ...current },
      badgeText: "AEGIS-DRAG architecture",
      badgeTone: "ok",
    };
  }

  // 10. Helpful fallback
  return {
    reply:
      "I answer small kitchen fire commands on the local link. Try “Is there a fire?”, “Check standoff”, “Why dry blanket?”, “UNO Q telemetry”, “Deploy blanket”, “Hold”, or “Manual E-stop”.",
    nextState: { ...current },
    badgeText: "Command help",
    badgeTone: "ok",
  };
}

