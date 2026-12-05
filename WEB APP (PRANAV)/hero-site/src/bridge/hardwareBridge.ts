/**
 * Zero-dependency hardware telemetry bridge for PyroBot 4WD + Qualcomm Arduino UNO Q.
 *
 * Transports:
 * 1. Web Serial API (USB-C CDC @ 115200 baud, newline-delimited JSON packets)
 * 2. Companion WebSocket bridge (opt-in `wss://...` URL)
 * 3. Automatic fallback to `"digital_twin"` simulation mode when no physical hardware is connected
 *
 * Safety invariants:
 * - Hardwired NC E-Stop interlock takes highest priority, latches immediately,
 *   persists across disconnects and reconnects, purges queued non-E-Stop packets,
 *   and blocks every deploy/motion command until an explicit `clearEstop()` reset.
 * - Deploy commands require a single-use, bridge-issued human confirmation token/nonce
 *   that cannot be forged, bypassed, or replayed across requests, E-Stops, or reconnects.
 * - Browsers without `navigator.serial` (or with blocked serial permissions) degrade
 *   silently to `"digital_twin"` mode with zero console errors.
 */

export type HardwarePacketType = "fire" | "clear" | "estop";

export type HardwareBridgeMode = "digital_twin" | "web_serial" | "websocket";

export type HardwareConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export interface HardwarePacket {
  /** Canonical telemetry event kind: fire detection, clear patrol, or highest-priority E-Stop. */
  type: HardwarePacketType;
  /** Flame detection confidence normalized and clamped to [0, 1]. */
  confidence: number;
  /** HC-SR04 ultrasonic standoff distance in cm, clamped to [5, 400]. */
  standoff_cm: number;
  /** Optional kitchen zone identifier reported by UNO Q firmware. */
  zone?: string;
  /** Optional on-device AI inference latency in milliseconds (clamped >= 0). */
  inference_ms?: number;
  /** Optional battery percentage (clamped 0..100). */
  battery_pct?: number;
  /** Optional radiometric peak pan temperature in Celsius (clamped -50..2000). */
  peak_temp_c?: number;
  /** Optional firmware/host timestamp (epoch ms or ISO-8601 string). */
  timestamp?: number | string;
  /** Optional diagnostic or E-Stop reason string. */
  reason?: string;
}

export interface HardwarePacketMeta {
  source: HardwareBridgeMode;
  receivedAt: number;
  estopOverrideApplied: boolean;
}

export type HardwareBridgeErrorCode =
  | "serial_unsupported"
  | "serial_cancelled"
  | "serial_open_failed"
  | "serial_read_error"
  | "serial_write_error"
  | "ws_unsupported"
  | "ws_invalid_url"
  | "ws_connect_failed"
  | "ws_timeout"
  | "ws_error"
  | "reconnect_throttled"
  | "estop_interlock_active"
  | "confirmation_required"
  | "confirmation_invalid"
  | "confirmation_expired"
  | "confirmation_replayed"
  | "confirmation_revoked"
  | "confirmation_zone_mismatch"
  | "confirmation_action_mismatch"
  | "disposed";

export interface HumanConfirmationTokenOptions {
  /** Optional kitchen zone binding (e.g. `"grill"`). When set, deploy payload must match. */
  zone?: string;
  /** Optional command action binding (default: `"deploy_blanket"`). */
  action?: string;
  /** Optional operator display name recorded with the token. */
  operator?: string;
  /** Token lifetime in ms (clamped to [1000, 60000], default: 15000). */
  ttlMs?: number;
}

export interface HumanConfirmationToken {
  /** Opaque single-use confirmation token to attach to a deploy command. */
  token: string;
  /** Single-use cryptographic random hex nonce embedded in the token. */
  nonce: string;
  /** Bound action identifier (normalized lowercase). */
  action: string;
  /** Optional bound zone identifier. */
  zone?: string;
  /** Optional operator name. */
  operator?: string;
  /** Epoch ms when issued. */
  issuedAt: number;
  /** Epoch ms when token expires. */
  expiresAt: number;
}

export type HumanConfirmationFailureCode =
  | "estop_interlock_active"
  | "disposed"
  | "confirmation_required"
  | "confirmation_invalid"
  | "confirmation_expired"
  | "confirmation_replayed"
  | "confirmation_revoked"
  | "confirmation_zone_mismatch"
  | "confirmation_action_mismatch";

export interface HumanConfirmationVerifyResult {
  valid: boolean;
  reason?: HumanConfirmationFailureCode;
  nonce?: string;
  zone?: string;
  action?: string;
  operator?: string;
  /** Remaining lifetime in ms when valid (or 0 when expired). */
  remainingMs?: number;
}

export interface ConfirmedDeployPayloadFields {
  cmd?: string;
  zone?: string;
  standoffCm?: number;
  sensitivity?: string;
  timestamp?: string | number;
  extra?: Record<string, unknown>;
}

export interface ConfirmedDeployCommandOptions extends ConfirmedDeployPayloadFields {
  /** Single-use token or nonce issued by `issueHumanConfirmationToken()`. */
  confirmationToken: string | HumanConfirmationToken;
}

export interface ConfirmedDeployResult {
  ok: boolean;
  nonce?: string;
  errorCode?: HardwareBridgeErrorCode;
  errorMessage?: string;
}

export interface HardwareBridgeResourceCounts {
  timers: number;
  queuedWrites: number;
  pendingConfirmations: number;
  hasReader: boolean;
  hasWriter: boolean;
  hasPort: boolean;
  hasSocket: boolean;
  serialBufferChars: number;
  wsBufferChars: number;
}

export interface HardwareBridgeError {
  code: HardwareBridgeErrorCode;
  message: string;
  cause?: unknown;
}

export interface HardwareBridgeState {
  mode: HardwareBridgeMode;
  status: HardwareConnectionStatus;
  connected: boolean;
  estopLatched: boolean;
  webSerialSupported: boolean;
  websocketUrl: string | null;
  lastPacket: HardwarePacket | null;
  lastPacketAt: number | null;
  packetsReceived: number;
  malformedPacketsDropped: number;
  statusLabel: string;
  lastError: string | null;
  lastErrorCode: HardwareBridgeErrorCode | null;
}

/** Minimal structural Web Serial types so this module stays zero-dependency under strict TS. */
export interface SerialPortFilter {
  usbVendorId?: number;
  usbProductId?: number;
}

export interface SerialOpenOptions {
  baudRate: number;
  dataBits?: 7 | 8;
  stopBits?: 1 | 2;
  parity?: "none" | "even" | "odd";
  bufferSize?: number;
  flowControl?: "none" | "hardware";
}

export interface SerialPortLike {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(options: SerialOpenOptions): Promise<void>;
  close(): Promise<void>;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
  addEventListener?: (
    type: string,
    listener: (event: Event) => void,
  ) => void;
  removeEventListener?: (
    type: string,
    listener: (event: Event) => void,
  ) => void;
}

export interface SerialLike {
  requestPort(options?: { filters?: SerialPortFilter[] }): Promise<SerialPortLike>;
  getPorts?: () => Promise<SerialPortLike[]>;
  addEventListener?: (
    type: string,
    listener: (event: Event) => void,
  ) => void;
  removeEventListener?: (
    type: string,
    listener: (event: Event) => void,
  ) => void;
}

export interface WebSocketLike {
  readonly readyState: number;
  readonly OPEN?: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string | ArrayBufferLike | Blob | ArrayBufferView): void;
  close(code?: number, reason?: string): void;
}

export interface CompanionWsUrlValidationOptions {
  /**
   * When true, permits plaintext `ws://` ONLY for loopback hosts (`localhost`, `127.0.0.1`, `[::1]`).
   * Defaults to `false` (strictly requires `wss://`). Non-loopback `ws://` is always rejected.
   */
  allowLoopbackInsecureWs?: boolean;
  /**
   * When true, restricts the companion host to loopback, RFC-1918 LAN, IPv6 ULA/link-local,
   * or local mDNS/intranet hostnames (`.local`, `.lan`, `.home.arpa`, single-label LAN names).
   * Defaults to `false`.
   */
  requireLocalOrLan?: boolean;
}

export interface HardwareBridgeOptions {
  /** USB-C CDC serial baud rate for Qualcomm Arduino UNO Q (default: 115200). */
  baudRate?: number;
  /** Optional USB VID/PID filters for Web Serial port picker. */
  serialFilters?: SerialPortFilter[];
  /** Opt-in Companion WebSocket URL (must use `wss://` unless `allowLoopbackInsecureWs` is set for loopback). */
  websocketUrl?: string;
  /** Restrict Companion WebSocket URLs to loopback/LAN/mDNS hosts only (default: false). */
  requireLocalOrLanWs?: boolean;
  /** Permit plaintext `ws://` only for loopback hosts (`localhost` / `127.0.0.1` / `[::1]`) (default: false). */
  allowLoopbackInsecureWs?: boolean;
  /** Handshake timeout in ms for Companion WebSocket connections (default: 6000). */
  connectTimeoutMs?: number;
  /** Minimum reconnect cooldown in ms after a transport failure or unexpected disconnect (default: 1000, 0 disables). */
  reconnectThrottleMs?: number;
  /** Maximum exponential reconnect backoff ceiling in ms (default: 16000). */
  maxReconnectBackoffMs?: number;
  /** Opt-in automatic exponential-backoff reconnect for unexpected Companion WebSocket drops (default: false). */
  autoReconnect?: boolean;
  /** Maximum consecutive automatic WebSocket reconnect attempts when `autoReconnect` is enabled (default: 5). */
  maxAutoReconnectAttempts?: number;
  /** Initial packet subscriber. */
  onPacket?: (packet: HardwarePacket, meta: HardwarePacketMeta) => void;
  /** Initial highest-priority E-Stop subscriber. */
  onEstop?: (packet: HardwarePacket, meta: HardwarePacketMeta) => void;
  /** Initial bridge state subscriber. */
  onStateChange?: (state: HardwareBridgeState) => void;
  /** Initial error subscriber. */
  onError?: (error: HardwareBridgeError) => void;
  /** Optional Serial provider override for tests. */
  serialProvider?: SerialLike | null;
  /** Optional WebSocket factory override for tests. */
  webSocketFactory?: (url: string) => WebSocketLike;
}

export interface SerialConnectOverrides {
  baudRate?: number;
  filters?: SerialPortFilter[];
  /** Optional already-authorized SerialPort handle (skips browser port picker). */
  port?: SerialPortLike;
}

export interface AutoConnectOptions {
  baudRate?: number;
  filters?: SerialPortFilter[];
  websocketUrl?: string;
}

export interface ReconnectOptions {
  /** Clear active exponential backoff before retrying (useful for explicit user retry actions). */
  force?: boolean;
}

export interface HardwareBridge {
  /** Connect to a physical Qualcomm Arduino UNO Q over USB-C Web Serial. */
  connectSerial(overrides?: SerialConnectOverrides): Promise<boolean>;
  /** Connect to an opt-in Companion WebSocket bridge (`wss://...`). */
  connectWebSocket(url?: string): Promise<boolean>;
  /** Prefer Web Serial when supported, then opt-in `wss://`, else fall back to `"digital_twin"`. */
  connect(options?: AutoConnectOptions): Promise<HardwareBridgeMode>;
  /** Reconnect using the most recently established transport while preserving E-Stop latch state. */
  reconnect(options?: ReconnectOptions): Promise<boolean>;
  /** Clear reconnect exponential backoff for one or both transports. */
  resetReconnectBackoff(transport?: "web_serial" | "websocket"): void;
  /** Cleanly disconnect active Serial or WebSocket transport and return to `"digital_twin"` mode. */
  disconnect(): Promise<void>;
  /** Send a newline-delimited JSON command to active hardware (no-op returning false in digital twin mode). */
  sendCommand(payload: Record<string, unknown>): Promise<boolean>;
  /** Ergonomic single-use human-confirmed deploy helper returning typed outcome and error code. */
  sendConfirmedDeploy(options: ConfirmedDeployCommandOptions): Promise<ConfirmedDeployResult>;
  /** Issue a single-use, TTL-bounded human confirmation token/nonce for deploy authorization. */
  issueHumanConfirmationToken(
    options?: HumanConfirmationTokenOptions,
  ): HumanConfirmationToken | null;
  /** Inspect a human confirmation token/nonce without consuming it (returns typed reason + remainingMs). */
  peekConfirmationToken(
    tokenOrNonce: string,
    expected?: { zone?: string; action?: string },
  ): HumanConfirmationVerifyResult;
  /** Synchronously validate and atomically consume a human confirmation token/nonce (single-use). */
  verifyAndConsumeConfirmationToken(
    tokenOrNonce: string,
    expected?: { zone?: string; action?: string },
  ): HumanConfirmationVerifyResult;
  /** Revoke all pending unconsumed human confirmation tokens immediately. */
  revokeHumanConfirmationTokens(): void;
  /** Engage highest-priority E-Stop immediately and notify connected hardware if present. */
  triggerEstop(reason?: string): Promise<void>;
  /** Explicitly release the E-Stop latch after operator inspection. */
  clearEstop(): void;
  /** Feed a simulated packet while in `"digital_twin"` mode (ignored when real hardware is connected). */
  ingestDigitalTwinPacket(rawOrPacket: string | HardwarePacket): HardwarePacket | null;
  /** Subscribe to normalized telemetry packets (with E-Stop override enforced). */
  onPacket(listener: (packet: HardwarePacket, meta: HardwarePacketMeta) => void): () => void;
  /** Subscribe specifically to highest-priority E-Stop events. */
  onEstop(listener: (packet: HardwarePacket, meta: HardwarePacketMeta) => void): () => void;
  /** Subscribe to bridge mode/connection/latch state transitions. */
  onStateChange(listener: (state: HardwareBridgeState) => void): () => void;
  /** Subscribe to non-throwing structured transport/validation errors. */
  onError(listener: (error: HardwareBridgeError) => void): () => void;
  /** Read current bridge state snapshot. */
  getState(): HardwareBridgeState;
  /** Read the most recent structured error (code + message), or null when clear. */
  getLastError(): HardwareBridgeError | null;
  /** Current active mode (`"digital_twin" | "web_serial" | "websocket"`). */
  getMode(): HardwareBridgeMode;
  /** True only when a physical Web Serial or Companion WebSocket transport is active. */
  isConnected(): boolean;
  /** True while highest-priority E-Stop override is latched. */
  isEstopLatched(): boolean;
  /** Graceful Web Serial capability flag. */
  isWebSerialSupported(): boolean;
  /** Remaining reconnect throttle backoff in ms for a transport (or max of both when omitted). */
  getReconnectBackoffMs(transport?: "web_serial" | "websocket"): number;
  /** Diagnostic counts of live internal handles (all zero/false after clean disconnect/dispose). */
  getActiveResourceCounts(): HardwareBridgeResourceCounts;
  /** Disconnect cleanly and release all listeners. */
  dispose(): Promise<void>;
}

export const HARDWARE_PACKET_LIMITS = {
  confidenceMin: 0,
  confidenceMax: 1,
  standoffCmMin: 5,
  standoffCmMax: 400,
  defaultStandoffCm: 42,
  maxPacketBytes: 8192,
  maxLineBufferChars: 16384,
  maxSerialChunkBytes: 16384,
  maxWsUrlLength: 2048,
  defaultBaudRate: 115200,
  defaultConnectTimeoutMs: 6000,
  defaultReconnectThrottleMs: 1_000,
  maxReconnectBackoffMs: 16_000,
  defaultMaxAutoReconnectAttempts: 5,
  defaultConfirmationTtlMs: 15_000,
  minConfirmationTtlMs: 1_000,
  maxConfirmationTtlMs: 60_000,
  maxPendingConfirmationTokens: 8,
  maxConsumedConfirmationNonces: 256,
  maxOutboundQueueLength: 32,
  cleanupTimeoutMs: 1_500,
  writeTimeoutMs: 3_000,
} as const;

const DIGITAL_TWIN_LABEL = "Digital twin, ready for USB-C UNO Q";
const WS_OPEN_READY_STATE = 1;
const WS_CLOSING_READY_STATE = 2;
const WS_CLOSED_READY_STATE = 3;
const MIN_CONNECT_TIMEOUT_MS = 50;
const MAX_CONNECT_TIMEOUT_MS = 60_000;
const MAX_VALID_EPOCH_MS = 8_640_000_000_000_000;
const MAX_PAYLOAD_SCAN_DEPTH = 4;
const MAX_PAYLOAD_SCAN_NODES = 64;
const SHARED_TEXT_ENCODER = new TextEncoder();
const FORBIDDEN_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]+/g;
const TOKEN_SEPARATOR_RE = /[\s-]+/g;
const DEPLOY_TOKEN_RE =
  /^(?:deploy|release_blanket|blanket_release|drop_blanket|blanket_drop|launch_blanket|fire_blanket|smother|extinguish|suppress|suppress_fire|actuate_arm|arm_deploy|arm_release|release_arm|trigger_deploy|dispense)$/;
const MOTION_TOKEN_RE =
  /^(?:move|drive|forward|backward|reverse|turn|rotate|steer|motor|motors|wheel|wheels|servo|arm|pan|tilt|navigate|approach|patrol_move|velocity|twist|pwm|throttle|jog|home_arm|set_motors|set_servo|actuator|actuate)$/;
const DEPLOY_BOOLEAN_FLAGS = [
  "deploy",
  "deploy_blanket",
  "release_blanket",
  "blanket_deploy",
  "blanket_release",
  "drop_blanket",
  "blanket_drop",
  "actuate_blanket",
  "actuate_arm",
  "arm_release",
  "release_arm",
  "suppress_fire",
  "smother",
  "extinguish",
  "dispense",
] as const;
const ESTOP_RESET_FLAGS = [
  "clear",
  "reset",
  "clear_estop",
  "reset_estop",
  "release_estop",
  "resume",
] as const;

let fallbackNonceCounter = 0;

function clamp(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  return clamped === 0 ? 0 : clamped;
}

function ownProp(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function isPacketType(value: unknown): value is HardwarePacketType {
  return value === "fire" || value === "clear" || value === "estop";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isTruthySafetyFlag(value: unknown): boolean {
  if (value === true || value === 1) {
    return true;
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  }
  return false;
}

const CAMEL_BOUNDARY_RE = /([a-z0-9])([A-Z])/g;
const RAW_WS_CONTROL_OR_SPACE_RE = /[\u0000-\u0020\u007F]/;
const IPV4_DOTTED_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV4_MAPPED_HEX_RE = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i;
const IPV4_MAPPED_DOTTED_RE = /^::ffff:(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i;
const IPV6_LINK_LOCAL_RE = /^fe[89ab][0-9a-f]:/i;
const IPV6_ULA_RE = /^f[cd][0-9a-f]{2}:/i;
const FORBIDDEN_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.goog",
]);
const NC_ESTOP_ACTIVE_HIGH_KEYS = [
  "estop",
  "e_stop",
  "emergency_stop",
  "estop_latched",
  "nc_estop_open",
  "nc_interlock_open",
  "hardware_estop",
] as const;
const NC_ESTOP_ACTIVE_LOW_KEYS = [
  "nc_estop_closed",
  "nc_interlock_closed",
  "estop_circuit_closed",
  "interlock_closed",
  "safety_loop_closed",
] as const;
const NC_ESTOP_STATE_KEYS = [
  "estop_state",
  "interlock_state",
  "interlock",
] as const;

function normalizeCommandToken(raw: string): string {
  return raw
    .trim()
    .replace(CAMEL_BOUNDARY_RE, "$1_$2")
    .toLowerCase()
    .replace(TOKEN_SEPARATOR_RE, "_");
}

function isNcActiveHighTripped(value: unknown): boolean {
  if (value === undefined) return false;
  if (value === false || value === 0) return false;
  if (value === true || value === 1) return true;
  if (typeof value === "string") {
    const norm = value.trim().toLowerCase();
    if (norm === "false" || norm === "0" || norm === "no" || norm === "clear" || norm === "closed" || norm === "ok") {
      return false;
    }
    if (norm === "true" || norm === "1" || norm === "yes" || norm === "open" || norm === "tripped" || norm === "active" || norm === "latched" || norm === "estop") {
      return true;
    }
  }
  // Fail-safe: any corrupted non-boolean value on an explicit E-Stop flag trips interlock
  return true;
}

function isNcActiveLowOpen(value: unknown): boolean {
  if (value === undefined) return false;
  if (value === true || value === 1) return false;
  if (value === false || value === 0) return true;
  if (typeof value === "string") {
    const norm = value.trim().toLowerCase();
    if (norm === "true" || norm === "1" || norm === "yes" || norm === "closed" || norm === "ok") {
      return false;
    }
    if (norm === "false" || norm === "0" || norm === "no" || norm === "open" || norm === "tripped" || norm === "broken" || norm === "fault") {
      return true;
    }
  }
  // Fail-safe: an unreadable NC continuity reading must never be assumed closed
  return true;
}

function isNcStateFieldTripped(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value === "string") {
    const norm = value.trim().toLowerCase();
    if (norm === "closed" || norm === "ok" || norm === "clear" || norm === "armed" || norm === "normal") {
      return false;
    }
    if (norm === "open" || norm === "tripped" || norm === "estop" || norm === "latched" || norm === "fault" || norm === "broken") {
      return true;
    }
  }
  return true;
}

function detectNcInterlockOpen(rawObj: Record<string, unknown>): boolean {
  for (const key of NC_ESTOP_ACTIVE_HIGH_KEYS) {
    if (isNcActiveHighTripped(ownProp(rawObj, key))) {
      return true;
    }
  }
  for (const key of NC_ESTOP_ACTIVE_LOW_KEYS) {
    if (isNcActiveLowOpen(ownProp(rawObj, key))) {
      return true;
    }
  }
  for (const key of NC_ESTOP_STATE_KEYS) {
    if (isNcStateFieldTripped(ownProp(rawObj, key))) {
      return true;
    }
  }
  return false;
}

function parseFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sanitizeOptionalString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const cleaned = value.replace(CONTROL_CHARS_RE, " ").trim();
  if (cleaned.length === 0) {
    return undefined;
  }
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateSecureNonce(): string {
  try {
    const cryptoApi = (
      globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }
    ).crypto;
    if (cryptoApi && typeof cryptoApi.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      cryptoApi.getRandomValues(bytes);
      let hex = "";
      for (let i = 0; i < bytes.length; i += 1) {
        hex += bytes[i].toString(16).padStart(2, "0");
      }
      return hex;
    }
  } catch {
    // Fall through to deterministic-free counter + timestamp + random fallback
  }
  fallbackNonceCounter += 1;
  const partA = Date.now().toString(16).padStart(12, "0");
  const partB = fallbackNonceCounter.toString(16).padStart(8, "0");
  const partC = Math.floor(Math.random() * 0xffffffffffff)
    .toString(16)
    .padStart(12, "0");
  return `${partA}${partB}${partC}`.slice(0, 32);
}

function addBoundedSetEntry(set: Set<string>, value: string, maxSize: number): void {
  if (set.has(value)) {
    return;
  }
  set.add(value);
  while (set.size > maxSize) {
    const oldest = set.values().next().value;
    if (oldest === undefined) break;
    set.delete(oldest);
  }
}

function setContainsConstantTime(set: Set<string>, candidate: string): boolean {
  let matched = false;
  for (const entry of set) {
    if (constantTimeEqual(entry, candidate)) {
      matched = true;
    }
  }
  return matched;
}

function collectCommandTokens(payload: Record<string, unknown>): string[] {
  const fields = ["cmd", "action", "type", "command"] as const;
  const tokens: string[] = [];
  for (const field of fields) {
    const raw = ownProp(payload, field);
    if (typeof raw === "string") {
      const normalized = normalizeCommandToken(raw);
      if (normalized.length > 0) {
        tokens.push(normalized);
      }
    }
  }
  return tokens;
}

function walkPayloadRecords(
  root: Record<string, unknown>,
  visitor: (record: Record<string, unknown>) => boolean,
): boolean {
  const seen = new Set<object>();
  const stack: Array<{ node: unknown; depth: number }> = [{ node: root, depth: 0 }];
  let visited = 0;

  while (stack.length > 0 && visited < MAX_PAYLOAD_SCAN_NODES) {
    const current = stack.pop();
    if (!current || current.depth > MAX_PAYLOAD_SCAN_DEPTH) {
      continue;
    }
    const { node, depth } = current;
    if (typeof node !== "object" || node === null) {
      continue;
    }
    if (seen.has(node)) {
      continue;
    }
    seen.add(node);
    visited += 1;

    if (Array.isArray(node)) {
      if (depth < MAX_PAYLOAD_SCAN_DEPTH) {
        for (let i = 0; i < node.length && i < MAX_PAYLOAD_SCAN_NODES; i += 1) {
          stack.push({ node: node[i], depth: depth + 1 });
        }
      }
      continue;
    }

    if (!isPlainRecord(node)) {
      continue;
    }

    if (visitor(node)) {
      return true;
    }

    if (depth < MAX_PAYLOAD_SCAN_DEPTH) {
      for (const key of Object.keys(node)) {
        if (FORBIDDEN_OBJECT_KEYS.has(key)) continue;
        const child = node[key];
        if (typeof child === "object" && child !== null) {
          stack.push({ node: child, depth: depth + 1 });
        }
      }
    }
  }

  return false;
}

function matchesDeployToken(token: string): boolean {
  const canonical = normalizeCommandToken(token);
  return (
    DEPLOY_TOKEN_RE.test(canonical) ||
    canonical.includes("deploy") ||
    canonical.includes("release_blanket") ||
    canonical.includes("blanket_release") ||
    canonical.includes("drop_blanket") ||
    canonical.includes("blanket_drop") ||
    canonical.includes("launch_blanket") ||
    canonical.includes("fire_blanket") ||
    canonical.includes("smother") ||
    canonical.includes("extinguish") ||
    canonical.includes("suppress") ||
    canonical.includes("actuate_arm") ||
    canonical.includes("arm_release") ||
    canonical.includes("release_arm") ||
    canonical.includes("dispense")
  );
}

const LEGACY_SERVO_ARM_CMD_RE =
  /^(?:arm|servo|set_servo|home_arm|actuate_arm|arm_deploy|arm_release|release_arm)$/;

function isLegacyServoArmCommand(payload: Record<string, unknown>): boolean {
  const tokens = collectCommandTokens(payload);
  return tokens.some((token) => LEGACY_SERVO_ARM_CMD_RE.test(token));
}

function isDeployCommandPayload(payload: Record<string, unknown>): boolean {
  return walkPayloadRecords(payload, (record) => {
    const tokens = collectCommandTokens(record);
    for (const token of tokens) {
      if (matchesDeployToken(token)) {
        return true;
      }
    }
    for (const flag of DEPLOY_BOOLEAN_FLAGS) {
      if (isTruthySafetyFlag(ownProp(record, flag))) {
        return true;
      }
    }
    return false;
  });
}

const MOTION_SEGMENT_RE =
  /(?:^|_)(?:move|drive|forward|backward|reverse|turn|rotate|steer|motor|motors|wheel|wheels|servo|arm|pan|tilt|navigate|approach|patrol|velocity|twist|pwm|throttle|jog|actuator|actuate|gripper|claw)(?:_|$)/;

function isMotionCommandPayload(payload: Record<string, unknown>): boolean {
  return walkPayloadRecords(payload, (record) => {
    const tokens = collectCommandTokens(record);
    for (const token of tokens) {
      if (MOTION_TOKEN_RE.test(token) || MOTION_SEGMENT_RE.test(token)) {
        return true;
      }
    }
    return false;
  });
}

function hasEstopResetFlag(payload: Record<string, unknown>): boolean {
  return walkPayloadRecords(payload, (record) => {
    for (const flag of ESTOP_RESET_FLAGS) {
      if (isTruthySafetyFlag(ownProp(record, flag))) {
        return true;
      }
    }
    const tokens = collectCommandTokens(record);
    for (const token of tokens) {
      if (
        token.includes("clear_estop") ||
        token.includes("reset_estop") ||
        token.includes("release_estop") ||
        token === "reset_system"
      ) {
        return true;
      }
    }
    return false;
  });
}

function isEstopActionToken(token: string): boolean {
  return (
    token === "estop" ||
    token === "e_stop" ||
    token === "emergency_stop" ||
    token === "manual_stop"
  );
}

function isPureEstopCommandPayload(payload: Record<string, unknown>): boolean {
  if (
    isDeployCommandPayload(payload) ||
    isMotionCommandPayload(payload) ||
    hasEstopResetFlag(payload)
  ) {
    return false;
  }

  let hasEstopToken = false;
  let hasNonEstopCommand = false;
  walkPayloadRecords(payload, (record) => {
    const tokens = collectCommandTokens(record);
    for (const token of tokens) {
      if (isEstopActionToken(token)) {
        hasEstopToken = true;
      } else if (token !== "command") {
        hasNonEstopCommand = true;
        return true;
      }
    }
    return false;
  });

  return hasEstopToken && !hasNonEstopCommand;
}

function resolveDeployActionName(payload: Record<string, unknown>): string {
  let found: string | null = null;
  walkPayloadRecords(payload, (record) => {
    for (const field of ["cmd", "action", "command", "type"] as const) {
      const raw = ownProp(record, field);
      if (typeof raw === "string") {
        const normalized = normalizeCommandToken(raw);
        if (normalized.length > 0 && matchesDeployToken(normalized)) {
          found = normalized;
          return true;
        }
      }
    }
    return false;
  });
  return found ?? "deploy_blanket";
}

interface OutboundSanitizeBudget {
  nodes: number;
  exceeded: boolean;
}

function sanitizeOutboundValue(
  value: unknown,
  depth: number,
  seen: Set<object>,
  budget: OutboundSanitizeBudget,
): unknown {
  if (budget.exceeded) {
    return undefined;
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (depth >= MAX_PAYLOAD_SCAN_DEPTH || seen.has(value)) {
    return undefined;
  }
  budget.nodes += 1;
  if (budget.nodes > MAX_PAYLOAD_SCAN_NODES) {
    budget.exceeded = true;
    return undefined;
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (value.length > MAX_PAYLOAD_SCAN_NODES) {
        budget.exceeded = true;
        return undefined;
      }
      const out: unknown[] = [];
      for (let i = 0; i < value.length; i += 1) {
        const cleaned = sanitizeOutboundValue(value[i], depth + 1, seen, budget);
        if (budget.exceeded) {
          return undefined;
        }
        if (cleaned !== undefined) {
          out.push(cleaned);
        }
      }
      return out;
    }
    if (!isPlainRecord(value)) {
      return undefined;
    }
    const clean: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        continue;
      }
      const cleaned = sanitizeOutboundValue(value[key], depth + 1, seen, budget);
      if (budget.exceeded) {
        return undefined;
      }
      if (cleaned !== undefined) {
        clean[key] = cleaned;
      }
    }
    return clean;
  } finally {
    seen.delete(value);
  }
}

function sanitizeOutboundPayload(payload: Record<string, unknown>): Record<string, unknown> | null {
  const budget: OutboundSanitizeBudget = { nodes: 0, exceeded: false };
  const cleaned = sanitizeOutboundValue(payload, 0, new Set<object>(), budget);
  if (budget.exceeded || !isPlainRecord(cleaned)) {
    return null;
  }
  return cleaned;
}

function normalizePacketObject(rawObj: Record<string, unknown>): HardwarePacket | null {
  let packetType: HardwarePacketType | null = null;
  const rawType = ownProp(rawObj, "type");
  const rawState = ownProp(rawObj, "state");

  // Hardwired Normally Closed (NC) interlock opens on button press, wire break, or unreadable GPIO
  const ncInterlockOpen = detectNcInterlockOpen(rawObj);

  if (ncInterlockOpen || rawType === "estop" || rawState === "estop") {
    packetType = "estop";
  } else if (rawType !== undefined) {
    if (!isPacketType(rawType)) {
      return null;
    }
    if (rawState !== undefined && rawState !== rawType) {
      return null;
    }
    packetType = rawType;
  } else if (rawState !== undefined) {
    if (!isPacketType(rawState)) {
      return null;
    }
    packetType = rawState;
  }

  if (packetType === null) {
    return null;
  }

  const isEstopPacket = packetType === "estop";

  let confidence: number;
  const rawConfidence = ownProp(rawObj, "confidence");
  if (rawConfidence !== undefined) {
    const num = parseFiniteNumber(rawConfidence);
    if (num === null) {
      if (!isEstopPacket) {
        return null;
      }
      // Fail-safe: never drop an E-Stop frame because an auxiliary numeric field was garbled
      confidence = 1;
    } else {
      confidence = clamp(
        num,
        HARDWARE_PACKET_LIMITS.confidenceMin,
        HARDWARE_PACKET_LIMITS.confidenceMax,
      );
    }
  } else {
    confidence = isEstopPacket ? 1 : 0;
  }

  let standoffCm: number;
  const rawStandoff = ownProp(rawObj, "standoff_cm");
  if (rawStandoff !== undefined) {
    const num = parseFiniteNumber(rawStandoff);
    if (num === null) {
      if (!isEstopPacket) {
        return null;
      }
      standoffCm = HARDWARE_PACKET_LIMITS.defaultStandoffCm;
    } else {
      standoffCm = clamp(
        num,
        HARDWARE_PACKET_LIMITS.standoffCmMin,
        HARDWARE_PACKET_LIMITS.standoffCmMax,
      );
    }
  } else {
    standoffCm = HARDWARE_PACKET_LIMITS.defaultStandoffCm;
  }

  const packet: HardwarePacket = {
    type: packetType,
    confidence,
    standoff_cm: standoffCm,
  };

  const rawZone = ownProp(rawObj, "zone");
  if (rawZone !== undefined) {
    if (typeof rawZone !== "string") {
      if (!isEstopPacket) {
        return null;
      }
    } else {
      const zone = sanitizeOptionalString(rawZone, 64);
      if (zone !== undefined) {
        packet.zone = zone;
      }
    }
  }

  const rawInferenceMs = ownProp(rawObj, "inference_ms");
  if (rawInferenceMs !== undefined) {
    const inferenceMs = parseFiniteNumber(rawInferenceMs);
    if (inferenceMs === null) {
      if (!isEstopPacket) {
        return null;
      }
    } else {
      packet.inference_ms = clamp(inferenceMs, 0, 10000);
    }
  }

  const rawBatteryPct = ownProp(rawObj, "battery_pct");
  if (rawBatteryPct !== undefined) {
    const batteryPct = parseFiniteNumber(rawBatteryPct);
    if (batteryPct === null) {
      if (!isEstopPacket) {
        return null;
      }
    } else {
      packet.battery_pct = clamp(batteryPct, 0, 100);
    }
  }

  const rawPeakTempC = ownProp(rawObj, "peak_temp_c");
  if (rawPeakTempC !== undefined) {
    const peakTempC = parseFiniteNumber(rawPeakTempC);
    if (peakTempC === null) {
      if (!isEstopPacket) {
        return null;
      }
    } else {
      packet.peak_temp_c = clamp(peakTempC, -50, 2000);
    }
  }

  const rawTimestamp = ownProp(rawObj, "timestamp");
  if (rawTimestamp !== undefined) {
    if (
      typeof rawTimestamp === "number" &&
      Number.isFinite(rawTimestamp) &&
      rawTimestamp >= 0 &&
      rawTimestamp <= MAX_VALID_EPOCH_MS
    ) {
      packet.timestamp = rawTimestamp === 0 ? 0 : rawTimestamp;
    } else if (typeof rawTimestamp === "string") {
      const tsStr = sanitizeOptionalString(rawTimestamp, 64);
      if (tsStr !== undefined) {
        packet.timestamp = tsStr;
      } else if (!isEstopPacket) {
        return null;
      }
    } else if (!isEstopPacket) {
      return null;
    }
  }

  const rawReason = ownProp(rawObj, "reason");
  if (rawReason !== undefined && typeof rawReason !== "string" && !isEstopPacket) {
    return null;
  }
  const reason =
    sanitizeOptionalString(rawReason, 160) ??
    (ncInterlockOpen ? "Hardwired NC E-Stop interlock open" : undefined);
  if (reason !== undefined) {
    packet.reason = reason;
  }

  return packet;
}

/**
 * Pure, side-effect-free packet parser for newline-delimited UNO Q JSON telemetry.
 *
 * - Accepts `"fire" | "clear" | "estop"` (via `type`, or `state` fallback when `type` is omitted)
 * - Clamps `confidence` to `[0, 1]` and `standoff_cm` to `[5, 400]`
 * - Safely rejects malformed JSON, oversized payloads, non-objects, and invalid numeric fields
 */
export function parseHardwarePacket(raw: string): HardwarePacket | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > HARDWARE_PACKET_LIMITS.maxPacketBytes) {
    return null;
  }
  if (
    trimmed.length > HARDWARE_PACKET_LIMITS.maxPacketBytes / 3 &&
    SHARED_TEXT_ENCODER.encode(trimmed).byteLength > HARDWARE_PACKET_LIMITS.maxPacketBytes
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (!isPlainRecord(parsed)) {
    return null;
  }

  return normalizePacketObject(parsed);
}

/** Graceful runtime check for Web Serial API (`navigator.serial.requestPort`). */
export function isWebSerialSupported(nav?: unknown): boolean {
  try {
    const target =
      nav !== undefined
        ? nav
        : typeof navigator !== "undefined"
          ? navigator
          : undefined;
    if (!target || typeof target !== "object") {
      return false;
    }
    const serial = (target as { serial?: unknown }).serial;
    return (
      typeof serial === "object" &&
      serial !== null &&
      typeof (serial as SerialLike).requestPort === "function"
    );
  } catch {
    return false;
  }
}

function stripIpv6Brackets(hostname: string): string {
  const lower = hostname.trim().toLowerCase();
  if (lower.startsWith("[") && lower.endsWith("]")) {
    return lower.slice(1, -1);
  }
  return lower;
}

function extractIpv4Octets(hostname: string): [number, number, number, number] | null {
  const bare = stripIpv6Brackets(hostname);
  const v4 = IPV4_DOTTED_RE.exec(bare);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    const c = Number(v4[3]);
    const d = Number(v4[4]);
    if (a <= 255 && b <= 255 && c <= 255 && d <= 255) {
      return [a, b, c, d];
    }
    return null;
  }

  const mappedHex = IPV4_MAPPED_HEX_RE.exec(bare);
  if (mappedHex) {
    const hi = Number.parseInt(mappedHex[1], 16);
    const lo = Number.parseInt(mappedHex[2], 16);
    return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
  }

  const mappedDotted = IPV4_MAPPED_DOTTED_RE.exec(bare);
  if (mappedDotted) {
    const a = Number(mappedDotted[1]);
    const b = Number(mappedDotted[2]);
    const c = Number(mappedDotted[3]);
    const d = Number(mappedDotted[4]);
    if (a <= 255 && b <= 255 && c <= 255 && d <= 255) {
      return [a, b, c, d];
    }
  }

  return null;
}

function isForbiddenCompanionHost(hostname: string): boolean {
  const bare = stripIpv6Brackets(hostname);
  if (
    bare.length === 0 ||
    bare.startsWith(".") ||
    bare.endsWith(".") ||
    bare.includes("..") ||
    FORBIDDEN_HOSTNAMES.has(bare)
  ) {
    return true;
  }

  if (bare === "::" || bare === "0:0:0:0:0:0:0:0" || bare === "fd00:ec2::254") {
    return true;
  }

  const octets = extractIpv4Octets(bare);
  if (octets) {
    const [a, b, c, d] = octets;
    // Block unspecified 0.0.0.0/8, limited broadcast 255.255.255.255, and cloud IMDS 169.254.169.254
    if (a === 0) return true;
    if (a === 255 && b === 255 && c === 255 && d === 255) return true;
    if (a === 169 && b === 254 && c === 169 && d === 254) return true;
  }

  return false;
}

/** Returns true for loopback hostnames (`localhost`, `*.localhost`, `127.0.0.0/8`, `::1`). */
export function isLoopbackHost(hostname: string): boolean {
  if (typeof hostname !== "string") return false;
  const bare = stripIpv6Brackets(hostname);
  if (bare === "localhost" || bare.endsWith(".localhost")) {
    return true;
  }
  if (bare === "::1" || bare === "0:0:0:0:0:0:0:1") {
    return true;
  }
  const octets = extractIpv4Octets(bare);
  return octets !== null && octets[0] === 127;
}

/**
 * Returns true for loopback, RFC-1918 private LAN, IPv6 ULA/link-local, mDNS (`.local`),
 * `.lan`, `.home.arpa`, or single-label local network hostnames (excluding forbidden SSRF/IMDS hosts).
 */
export function isLocalOrLanHost(hostname: string): boolean {
  if (typeof hostname !== "string" || isForbiddenCompanionHost(hostname)) {
    return false;
  }
  if (isLoopbackHost(hostname)) {
    return true;
  }

  const bare = stripIpv6Brackets(hostname);
  const octets = extractIpv4Octets(bare);
  if (octets) {
    const [a, b] = octets;
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }

  if (bare.includes(":")) {
    return IPV6_ULA_RE.test(bare) || IPV6_LINK_LOCAL_RE.test(bare);
  }

  if (
    bare.endsWith(".local") ||
    bare.endsWith(".lan") ||
    bare.endsWith(".home.arpa") ||
    !bare.includes(".")
  ) {
    return true;
  }

  return false;
}

/**
 * Validates an opt-in Companion WebSocket URL.
 *
 * - Strictly requires `wss://` by default (optional `allowLoopbackInsecureWs` allows `ws://` ONLY for loopback)
 * - Rejects control chars, embedded whitespace, fragments (RFC 6455 §3), userinfo (`@`), port `0`,
 *   wildcard/broadcast IPs, and cloud metadata SSRF hosts
 * - Optional `requireLocalOrLan` restricts targets to loopback/LAN/mDNS hosts
 */
export function validateCompanionWsUrl(
  rawUrl: string,
  options?: CompanionWsUrlValidationOptions,
): string | null {
  if (typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > HARDWARE_PACKET_LIMITS.maxWsUrlLength ||
    RAW_WS_CONTROL_OR_SPACE_RE.test(trimmed) ||
    trimmed.includes("#")
  ) {
    return null;
  }

  const schemeSep = trimmed.indexOf("://");
  if (schemeSep <= 0) {
    return null;
  }
  const authorityStart = schemeSep + 3;
  const authorityEndCandidates = [
    trimmed.indexOf("/", authorityStart),
    trimmed.indexOf("?", authorityStart),
    trimmed.indexOf("#", authorityStart),
  ].filter((idx) => idx !== -1);
  const authorityEnd =
    authorityEndCandidates.length > 0
      ? Math.min(...authorityEndCandidates)
      : trimmed.length;
  const authority = trimmed.slice(authorityStart, authorityEnd);
  if (authority.length === 0 || authority.includes("@")) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.hostname.length === 0 || parsed.hash.length > 0) {
    return null;
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    return null;
  }
  if (parsed.port === "0") {
    return null;
  }
  if (isForbiddenCompanionHost(parsed.hostname)) {
    return null;
  }

  if (parsed.protocol === "wss:") {
    // Allowed
  } else if (
    parsed.protocol === "ws:" &&
    options?.allowLoopbackInsecureWs === true &&
    isLoopbackHost(parsed.hostname)
  ) {
    // Explicit loopback-only ws:// opt-in
  } else {
    return null;
  }

  if (options?.requireLocalOrLan === true && !isLocalOrLanHost(parsed.hostname)) {
    return null;
  }

  return parsed.toString();
}

function getDefaultSerialProvider(): SerialLike | null {
  try {
    if (!isWebSerialSupported()) {
      return null;
    }
    return (navigator as unknown as { serial: SerialLike }).serial;
  } catch {
    return null;
  }
}

function isUserCancelError(err: unknown): boolean {
  if (err && typeof err === "object" && "name" in err) {
    const name = String((err as { name?: unknown }).name);
    return name === "NotFoundError" || name === "AbortError";
  }
  return false;
}

function isAlreadyOpenError(err: unknown): boolean {
  if (err && typeof err === "object" && "name" in err) {
    return String((err as { name?: unknown }).name) === "InvalidStateError";
  }
  return false;
}

function createTextDecoder(): TextDecoder {
  return new TextDecoder("utf-8", { fatal: false });
}

/** Builds a canonical human-confirmed blanket deploy command payload for `sendCommand()`. */
export function buildConfirmedDeployPayload(
  tokenOrObject: HumanConfirmationToken | string,
  fields: ConfirmedDeployPayloadFields = {},
): Record<string, unknown> {
  const isTokenObj = typeof tokenOrObject === "object" && tokenOrObject !== null;
  const confirmationToken = isTokenObj ? tokenOrObject.token : String(tokenOrObject ?? "");
  const defaultAction =
    isTokenObj && typeof tokenOrObject.action === "string" && tokenOrObject.action.length > 0
      ? tokenOrObject.action
      : "deploy_blanket";
  const cmd = normalizeCommandToken(
    sanitizeOptionalString(fields.cmd, 64) ?? defaultAction,
  );
  const zone =
    sanitizeOptionalString(fields.zone, 64) ??
    (isTokenObj ? sanitizeOptionalString(tokenOrObject.zone, 64) : undefined);

  const sanitizedExtra =
    fields.extra && isPlainRecord(fields.extra)
      ? sanitizeOutboundPayload(fields.extra)
      : null;

  const payload: Record<string, unknown> = {
    ...(sanitizedExtra ?? {}),
    type: "command",
    cmd,
    confirmationToken,
    human_confirmed: true,
    timestamp: fields.timestamp ?? new Date().toISOString(),
  };

  if (zone !== undefined) {
    payload.zone = zone;
  }
  if (typeof fields.standoffCm === "number" && Number.isFinite(fields.standoffCm)) {
    payload.standoff_cm = clamp(
      fields.standoffCm,
      HARDWARE_PACKET_LIMITS.standoffCmMin,
      HARDWARE_PACKET_LIMITS.standoffCmMax,
    );
  }
  const sensitivity = sanitizeOptionalString(fields.sensitivity, 32);
  if (sensitivity !== undefined) {
    payload.sensitivity = sensitivity;
  }
  if (isTokenObj) {
    const operator = sanitizeOptionalString(tokenOrObject.operator, 96);
    if (operator !== undefined && payload.operator === undefined) {
      payload.operator = operator;
    }
  }

  return payload;
}

export function createHardwareBridge(options: HardwareBridgeOptions = {}): HardwareBridge {
  const defaultBaudRate =
    typeof options.baudRate === "number" &&
    Number.isFinite(options.baudRate) &&
    options.baudRate > 0
      ? Math.round(options.baudRate)
      : HARDWARE_PACKET_LIMITS.defaultBaudRate;
  const defaultSerialFilters = options.serialFilters;
  const defaultWebsocketUrl = options.websocketUrl ?? "";
  const wsUrlValidationOptions: CompanionWsUrlValidationOptions = {
    allowLoopbackInsecureWs: options.allowLoopbackInsecureWs === true,
    requireLocalOrLan: options.requireLocalOrLanWs === true,
  };
  const connectTimeoutMs =
    typeof options.connectTimeoutMs === "number" && Number.isFinite(options.connectTimeoutMs)
      ? clamp(Math.round(options.connectTimeoutMs), MIN_CONNECT_TIMEOUT_MS, MAX_CONNECT_TIMEOUT_MS)
      : HARDWARE_PACKET_LIMITS.defaultConnectTimeoutMs;
  const baseReconnectThrottleMs =
    typeof options.reconnectThrottleMs === "number" &&
    Number.isFinite(options.reconnectThrottleMs)
      ? clamp(Math.round(options.reconnectThrottleMs), 0, 30_000)
      : HARDWARE_PACKET_LIMITS.defaultReconnectThrottleMs;
  const maxReconnectBackoffMs =
    typeof options.maxReconnectBackoffMs === "number" &&
    Number.isFinite(options.maxReconnectBackoffMs)
      ? clamp(Math.round(options.maxReconnectBackoffMs), baseReconnectThrottleMs, 60_000)
      : Math.max(baseReconnectThrottleMs, HARDWARE_PACKET_LIMITS.maxReconnectBackoffMs);
  const autoReconnectEnabled = options.autoReconnect === true;
  const maxAutoReconnectAttempts =
    typeof options.maxAutoReconnectAttempts === "number" &&
    Number.isFinite(options.maxAutoReconnectAttempts)
      ? clamp(Math.round(options.maxAutoReconnectAttempts), 0, 20)
      : HARDWARE_PACKET_LIMITS.defaultMaxAutoReconnectAttempts;

  const throttleState: Record<
    "web_serial" | "websocket",
    { failures: number; nextAllowedAt: number }
  > = {
    web_serial: { failures: 0, nextAllowedAt: 0 },
    websocket: { failures: 0, nextAllowedAt: 0 },
  };

  const getReconnectBackoffMs = (
    transport?: "web_serial" | "websocket",
  ): number => {
    const now = Date.now();
    if (transport) {
      return Math.max(0, throttleState[transport].nextAllowedAt - now);
    }
    return Math.max(
      0,
      throttleState.web_serial.nextAllowedAt - now,
      throttleState.websocket.nextAllowedAt - now,
    );
  };

  const recordTransportFailure = (transport: "web_serial" | "websocket"): void => {
    if (baseReconnectThrottleMs <= 0) {
      return;
    }
    const entry = throttleState[transport];
    entry.failures = Math.min(entry.failures + 1, 10);
    const delayMs = Math.min(
      maxReconnectBackoffMs,
      baseReconnectThrottleMs * Math.pow(2, Math.min(entry.failures - 1, 6)),
    );
    entry.nextAllowedAt = Date.now() + delayMs;
  };

  const resetTransportThrottle = (transport?: "web_serial" | "websocket"): void => {
    if (transport) {
      throttleState[transport].failures = 0;
      throttleState[transport].nextAllowedAt = 0;
      return;
    }
    throttleState.web_serial.failures = 0;
    throttleState.web_serial.nextAllowedAt = 0;
    throttleState.websocket.failures = 0;
    throttleState.websocket.nextAllowedAt = 0;
  };

  const packetListeners = new Set<(packet: HardwarePacket, meta: HardwarePacketMeta) => void>();
  const estopListeners = new Set<(packet: HardwarePacket, meta: HardwarePacketMeta) => void>();
  const stateListeners = new Set<(state: HardwareBridgeState) => void>();
  const errorListeners = new Set<(error: HardwareBridgeError) => void>();

  if (options.onPacket) packetListeners.add(options.onPacket);
  if (options.onEstop) estopListeners.add(options.onEstop);
  if (options.onStateChange) stateListeners.add(options.onStateChange);
  if (options.onError) errorListeners.add(options.onError);

  const resolveSerialProvider = (): SerialLike | null => {
    if (options.serialProvider !== undefined) {
      return options.serialProvider;
    }
    return getDefaultSerialProvider();
  };

  const hasWebSerial = (): boolean => {
    const provider = resolveSerialProvider();
    return provider !== null && typeof provider.requestPort === "function";
  };

  let disposed = false;
  let connectionEpoch = 0;
  let estopReason: string | null = null;

  // Track every scheduled timeout so disconnect(), reconnect, and dispose() leave zero stale timers
  const activeTimers = new Set<ReturnType<typeof globalThis.setTimeout>>();
  const scheduleTimer = (fn: () => void, delayMs: number): ReturnType<typeof globalThis.setTimeout> => {
    const id = globalThis.setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, delayMs);
    activeTimers.add(id);
    return id;
  };
  const clearTimer = (id: ReturnType<typeof globalThis.setTimeout> | null): void => {
    if (id === null) return;
    activeTimers.delete(id);
    globalThis.clearTimeout(id);
  };
  const clearAllTimers = (): void => {
    for (const id of activeTimers) {
      globalThis.clearTimeout(id);
    }
    activeTimers.clear();
  };

  /** Bounds async cleanup operations (e.g. wedged USB drivers) while clearing its timer immediately on fast resolution. */
  const awaitBoundedCleanup = async (
    action: () => Promise<unknown> | void,
    timeoutMs: number = HARDWARE_PACKET_LIMITS.cleanupTimeoutMs,
  ): Promise<void> => {
    let task: Promise<unknown>;
    try {
      task = Promise.resolve(action());
    } catch {
      return;
    }

    let timerId: ReturnType<typeof globalThis.setTimeout> | null = null;
    try {
      await Promise.race([
        task.then(
          () => undefined,
          () => undefined,
        ),
        new Promise<void>((resolve) => {
          timerId = scheduleTimer(() => {
            timerId = null;
            resolve();
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timerId !== null) {
        clearTimer(timerId);
        timerId = null;
      }
    }
  };

  // Single-use human confirmation token/nonce state (bounded memory, synchronous anti-replay)
  interface InternalConfirmationRecord {
    token: string;
    nonce: string;
    action: string;
    zone?: string;
    operator?: string;
    epoch: number;
    issuedAt: number;
    expiresAt: number;
  }

  let confirmationSeq = 0;
  const pendingConfirmations = new Map<string, InternalConfirmationRecord>();
  const consumedConfirmationNonces = new Set<string>();
  const expiredConfirmationNonces = new Set<string>();
  const revokedConfirmationNonces = new Set<string>();

  const revokeAllPendingConfirmations = (): void => {
    if (pendingConfirmations.size === 0) {
      return;
    }
    for (const record of pendingConfirmations.values()) {
      addBoundedSetEntry(
        revokedConfirmationNonces,
        record.nonce,
        HARDWARE_PACKET_LIMITS.maxConsumedConfirmationNonces,
      );
    }
    pendingConfirmations.clear();
  };

  // E-Stop-preempting serialized outbound write queue
  interface OutboundWriteEntry {
    serialized: string;
    isEstop: boolean;
    epoch: number;
    resolve: (ok: boolean) => void;
  }

  const outboundQueue: OutboundWriteEntry[] = [];
  let drainingOutboundQueue = false;

  const purgeQueuedNonEstopWrites = (
    emitInterlockError: boolean,
  ): void => {
    if (outboundQueue.length === 0) {
      return;
    }
    let writeIdx = 0;
    let purgedCount = 0;
    for (let i = 0; i < outboundQueue.length; i += 1) {
      const entry = outboundQueue[i];
      if (entry.isEstop) {
        outboundQueue[writeIdx] = entry;
        writeIdx += 1;
      } else {
        purgedCount += 1;
        entry.resolve(false);
      }
    }
    outboundQueue.length = writeIdx;
    if (emitInterlockError && purgedCount > 0) {
      emitError(
        "estop_interlock_active",
        "Hardwired NC E-Stop interlock active; purged queued non-E-Stop hardware commands.",
      );
    }
  };

  const purgeAllQueuedWrites = (): void => {
    if (outboundQueue.length === 0) {
      return;
    }
    const pending = outboundQueue.splice(0, outboundQueue.length);
    for (const entry of pending) {
      entry.resolve(false);
    }
  };

  // Active transport references
  let activePort: SerialPortLike | null = null;
  let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let activeWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;
  let activeWriterIsEstop = false;
  let activeReadLoop: Promise<void> | null = null;
  let removeSerialDisconnectListener: (() => void) | null = null;
  let serialLineBuffer = "";
  let serialDiscardingOversizedLine = false;

  let activeSocket: WebSocketLike | null = null;
  let wsLineBuffer = "";
  let wsDiscardingOversizedLine = false;
  let cancelPendingWsConnect: (() => void) | null = null;

  // Reconnect memory & opt-in backoff scheduler state
  let lastConnectedTransport: "web_serial" | "websocket" | null = null;
  let lastConnectedWsUrl: string | null = validateCompanionWsUrl(
    defaultWebsocketUrl,
    wsUrlValidationOptions,
  );
  let lastConnectedSerialOverrides: { baudRate: number; filters?: SerialPortFilter[] } | null = null;
  let autoReconnectAttempts = 0;
  let pendingReconnectTimerId: ReturnType<typeof globalThis.setTimeout> | null = null;
  let lastErrorRecord: HardwareBridgeError | null = null;

  const cancelScheduledReconnect = (): void => {
    if (pendingReconnectTimerId !== null) {
      clearTimer(pendingReconnectTimerId);
      pendingReconnectTimerId = null;
    }
  };

  const state: HardwareBridgeState = {
    mode: "digital_twin",
    status: "disconnected",
    connected: false,
    estopLatched: false,
    webSerialSupported: hasWebSerial(),
    websocketUrl: validateCompanionWsUrl(defaultWebsocketUrl, wsUrlValidationOptions),
    lastPacket: null,
    lastPacketAt: null,
    packetsReceived: 0,
    malformedPacketsDropped: 0,
    statusLabel: DIGITAL_TWIN_LABEL,
    lastError: null,
    lastErrorCode: null,
  };

  const clearLastError = (): void => {
    lastErrorRecord = null;
    state.lastError = null;
    state.lastErrorCode = null;
  };

  const getStateSnapshot = (): HardwareBridgeState => ({
    ...state,
    webSerialSupported: hasWebSerial(),
    lastPacket: state.lastPacket ? { ...state.lastPacket } : null,
  });

  const emitState = (): void => {
    if (disposed || stateListeners.size === 0) return;
    const snapshot = getStateSnapshot();
    for (const listener of stateListeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber exceptions from hardware I/O loops
      }
    }
  };

  const emitError = (
    code: HardwareBridgeErrorCode,
    message: string,
    cause?: unknown,
  ): void => {
    const payload: HardwareBridgeError =
      cause !== undefined ? { code, message, cause } : { code, message };
    lastErrorRecord = payload;
    state.lastError = message;
    state.lastErrorCode = code;
    if (disposed || errorListeners.size === 0) return;
    for (const listener of errorListeners) {
      try {
        listener(payload);
      } catch {
        // Isolate subscriber exceptions
      }
    }
  };

  const engageEstopLatch = (reason?: string): void => {
    state.estopLatched = true;
    const safeReason = sanitizeOptionalString(reason, 160);
    if (safeReason !== undefined) {
      estopReason = safeReason;
    } else if (estopReason === null) {
      estopReason = "Hardwired NC E-Stop interlock active";
    }
    // Synchronously invalidate every pending confirmation token and purge queued deploy/motion writes
    revokeAllPendingConfirmations();
    purgeQueuedNonEstopWrites(false);
    // Abort any in-flight non-E-Stop serial write so urgent E-Stop frames are never starved
    if (activeWriter && !activeWriterIsEstop) {
      const staleWriter = activeWriter;
      try {
        void Promise.resolve(staleWriter.abort()).catch(() => undefined);
      } catch {
        // Ignore writer abort errors
      }
    }
  };

  const dispatchPacket = (
    packet: HardwarePacket,
    source: HardwareBridgeMode,
  ): HardwarePacket => {
    const receivedAt = Date.now();
    const isIncomingEstop = packet.type === "estop";

    if (isIncomingEstop) {
      engageEstopLatch(packet.reason);
    }

    const estopOverrideApplied = !isIncomingEstop && state.estopLatched;
    const effectivePacket: HardwarePacket = estopOverrideApplied
      ? {
          ...packet,
          type: "estop",
          reason: estopReason
            ? `E-Stop highest-priority override active (${estopReason})`
            : "E-Stop highest-priority override active",
        }
      : { ...packet };

    state.lastPacket = effectivePacket;
    state.lastPacketAt = receivedAt;
    state.packetsReceived += 1;

    const meta: HardwarePacketMeta = {
      source,
      receivedAt,
      estopOverrideApplied,
    };

    // Highest-priority E-Stop listeners fire before standard telemetry listeners
    if (isIncomingEstop && !disposed && estopListeners.size > 0) {
      for (const listener of estopListeners) {
        try {
          listener({ ...effectivePacket }, meta);
        } catch {
          // Never allow subscriber errors to block E-Stop propagation
        }
      }
    }

    if (!disposed && packetListeners.size > 0) {
      for (const listener of packetListeners) {
        try {
          listener({ ...effectivePacket }, meta);
        } catch {
          // Isolate subscriber errors
        }
      }
    }

    emitState();
    return effectivePacket;
  };

  const dispatchBatchWithEstopPriority = (
    lines: string[],
    source: HardwareBridgeMode,
  ): void => {
    const parsedPackets: HardwarePacket[] = [];
    let dropped = 0;

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      const packet = parseHardwarePacket(trimmed);
      if (packet === null) {
        dropped += 1;
      } else {
        parsedPackets.push(packet);
      }
    }

    if (dropped > 0) {
      state.malformedPacketsDropped += dropped;
    }

    if (parsedPackets.length === 0) {
      if (dropped > 0) {
        emitState();
      }
      return;
    }

    // Process E-Stop packets first so buffered fire/clear frames in the same chunk
    // cannot transiently activate actuators before the E-Stop latch engages.
    const estopPackets: HardwarePacket[] = [];
    const regularPackets: HardwarePacket[] = [];
    for (const pkt of parsedPackets) {
      if (pkt.type === "estop") {
        estopPackets.push(pkt);
      } else {
        regularPackets.push(pkt);
      }
    }

    for (const pkt of estopPackets) {
      dispatchPacket(pkt, source);
    }
    for (const pkt of regularPackets) {
      dispatchPacket(pkt, source);
    }
  };

  const consumeDelimitedChunk = (
    chunkText: string,
    source: "web_serial" | "websocket",
  ): void => {
    let buffer = source === "web_serial" ? serialLineBuffer : wsLineBuffer;
    let discarding =
      source === "web_serial"
        ? serialDiscardingOversizedLine
        : wsDiscardingOversizedLine;
    let droppedOversized = 0;

    let incoming = chunkText;
    if (discarding) {
      const recoveryNewline = incoming.indexOf("\n");
      if (recoveryNewline === -1) {
        return;
      }
      incoming = incoming.slice(recoveryNewline + 1);
      discarding = false;
      buffer = "";
    }

    if (incoming.length === 0) {
      if (source === "web_serial") {
        serialLineBuffer = buffer;
        serialDiscardingOversizedLine = discarding;
      } else {
        wsLineBuffer = buffer;
        wsDiscardingOversizedLine = discarding;
      }
      return;
    }

    const lines: string[] = [];
    let cursor = 0;
    while (cursor < incoming.length) {
      const newlineIndex = incoming.indexOf("\n", cursor);
      if (newlineIndex === -1) {
        const tail = incoming.slice(cursor);
        if (buffer.length + tail.length > HARDWARE_PACKET_LIMITS.maxLineBufferChars) {
          buffer = "";
          discarding = true;
          droppedOversized += 1;
        } else {
          buffer += tail;
        }
        break;
      }

      const segmentLen = newlineIndex - cursor;
      if (buffer.length + segmentLen > HARDWARE_PACKET_LIMITS.maxLineBufferChars) {
        buffer = "";
        droppedOversized += 1;
      } else {
        let line = buffer + incoming.slice(cursor, newlineIndex);
        buffer = "";
        if (line.endsWith("\r")) {
          line = line.slice(0, -1);
        }
        lines.push(line);
      }
      cursor = newlineIndex + 1;
    }

    if (source === "web_serial") {
      serialLineBuffer = buffer;
      serialDiscardingOversizedLine = discarding;
    } else {
      wsLineBuffer = buffer;
      wsDiscardingOversizedLine = discarding;
    }

    if (droppedOversized > 0) {
      state.malformedPacketsDropped += droppedOversized;
      if (lines.length === 0) {
        emitState();
      }
    }

    if (lines.length > 0) {
      dispatchBatchWithEstopPriority(lines, source);
    }
  };

  const setDigitalTwinFallback = (
    statusLabel = DIGITAL_TWIN_LABEL,
    status: HardwareConnectionStatus = "disconnected",
  ): void => {
    const changed =
      state.mode !== "digital_twin" ||
      state.status !== status ||
      state.connected !== false ||
      state.statusLabel !== statusLabel;
    state.mode = "digital_twin";
    state.status = status;
    state.connected = false;
    state.statusLabel = statusLabel;
    if (changed) {
      emitState();
    }
  };

  const detachSocketHandlers = (ws: WebSocketLike): void => {
    ws.onopen = null;
    ws.onmessage = null;
    ws.onerror = null;
    ws.onclose = null;
  };

  const closeSocketQuietly = (
    ws: WebSocketLike,
    reason = "Hardware bridge disconnected",
  ): void => {
    detachSocketHandlers(ws);
    try {
      if (
        ws.readyState !== WS_CLOSING_READY_STATE &&
        ws.readyState !== WS_CLOSED_READY_STATE
      ) {
        ws.close(1000, reason);
      }
    } catch {
      // Ignore already-closed WebSocket errors
    }
  };

  const cleanupSocket = (): void => {
    const cancelPending = cancelPendingWsConnect;
    cancelPendingWsConnect = null;
    if (cancelPending) {
      try {
        cancelPending();
      } catch {
        // Ignore settlement cleanup errors
      }
    }

    const ws = activeSocket;
    activeSocket = null;
    wsLineBuffer = "";
    wsDiscardingOversizedLine = false;
    if (!ws) return;

    closeSocketQuietly(ws, "Hardware bridge disconnected");
  };

  const cleanupSerial = async (): Promise<void> => {
    const removeListener = removeSerialDisconnectListener;
    removeSerialDisconnectListener = null;
    if (removeListener) {
      try {
        removeListener();
      } catch {
        // Ignore listener removal errors
      }
    }

    const writer = activeWriter;
    activeWriter = null;
    if (writer) {
      await awaitBoundedCleanup(() => writer.abort());
      try {
        writer.releaseLock();
      } catch {
        // Ignore lock release errors
      }
    }

    const reader = activeReader;
    activeReader = null;
    if (reader) {
      await awaitBoundedCleanup(() => reader.cancel());
    }

    const loop = activeReadLoop;
    activeReadLoop = null;
    if (loop) {
      await awaitBoundedCleanup(() => loop);
    }

    const port = activePort;
    activePort = null;
    serialLineBuffer = "";
    serialDiscardingOversizedLine = false;
    if (port) {
      await awaitBoundedCleanup(() => port.close());
    }
  };

  const disconnectInternal = async (
    fallbackToDigitalTwin: boolean,
    preserveEpoch = false,
  ): Promise<void> => {
    if (!preserveEpoch) {
      connectionEpoch += 1;
    }
    const targetEpoch = connectionEpoch;
    cancelScheduledReconnect();
    revokeAllPendingConfirmations();
    purgeAllQueuedWrites();
    cleanupSocket();
    try {
      await cleanupSerial();
    } catch {
      // Never allow unexpected transport teardown anomalies to reject disconnect
    }

    if (targetEpoch === connectionEpoch) {
      clearAllTimers();
    }

    if (fallbackToDigitalTwin && !disposed) {
      setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
    }
  };

  const writeSerializedFrameNow = async (
    entry: OutboundWriteEntry,
  ): Promise<boolean> => {
    if (
      disposed ||
      !state.connected ||
      entry.epoch !== connectionEpoch ||
      (state.estopLatched && !entry.isEstop)
    ) {
      return false;
    }

    if (state.mode === "web_serial" && activePort) {
      let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
      let writeTimerId: ReturnType<typeof globalThis.setTimeout> | null = null;
      try {
        const writable = activePort.writable;
        if (!writable) {
          return false;
        }
        writer = writable.getWriter();
        activeWriter = writer;
        activeWriterIsEstop = entry.isEstop;
        const encoded = SHARED_TEXT_ENCODER.encode(entry.serialized);
        const writeSettled = Promise.resolve(writer.write(encoded)).then(
          () => ({ timedOut: false, failed: false, error: undefined as unknown }),
          (err) => ({ timedOut: false, failed: true, error: err }),
        );
        const writeOutcome = await Promise.race([
          writeSettled,
          new Promise<{ timedOut: boolean; failed: boolean; error: unknown }>((resolve) => {
            writeTimerId = scheduleTimer(() => {
              writeTimerId = null;
              resolve({ timedOut: true, failed: false, error: undefined });
            }, HARDWARE_PACKET_LIMITS.writeTimeoutMs);
          }),
        ]);
        if (writeOutcome.timedOut) {
          await awaitBoundedCleanup(() => writer?.abort());
          if (!disposed && entry.epoch === connectionEpoch) {
            emitError(
              "serial_write_error",
              "Timed out writing command to Arduino UNO Q serial port.",
            );
          }
          return false;
        }
        if (writeOutcome.failed) {
          if (!disposed && entry.epoch === connectionEpoch) {
            emitError(
              "serial_write_error",
              "Failed to write command to Arduino UNO Q serial port.",
              writeOutcome.error,
            );
          }
          return false;
        }
        return true;
      } catch (err) {
        if (!disposed && entry.epoch === connectionEpoch) {
          emitError(
            "serial_write_error",
            "Failed to write command to Arduino UNO Q serial port.",
            err,
          );
        }
        return false;
      } finally {
        if (writeTimerId !== null) {
          clearTimer(writeTimerId);
          writeTimerId = null;
        }
        if (activeWriter === writer) {
          activeWriter = null;
          activeWriterIsEstop = false;
        }
        if (writer) {
          try {
            writer.releaseLock();
          } catch {
            // Ignore lock release errors
          }
        }
      }
    }

    if (state.mode === "websocket" && activeSocket) {
      const openState = activeSocket.OPEN ?? WS_OPEN_READY_STATE;
      if (activeSocket.readyState !== openState) {
        if (
          activeSocket.readyState >= WS_CLOSING_READY_STATE &&
          !disposed &&
          entry.epoch === connectionEpoch
        ) {
          connectionEpoch += 1;
          recordTransportFailure("websocket");
          revokeAllPendingConfirmations();
          purgeAllQueuedWrites();
          cleanupSocket();
          setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
          scheduleAutoWebSocketReconnect();
        }
        return false;
      }
      try {
        activeSocket.send(entry.serialized);
        return true;
      } catch (err) {
        if (!disposed && entry.epoch === connectionEpoch) {
          const isDeadSocket = activeSocket.readyState >= WS_CLOSING_READY_STATE;
          emitError(
            "ws_error",
            "Failed to send command over Companion WebSocket bridge.",
            err,
          );
          if (isDeadSocket) {
            connectionEpoch += 1;
            recordTransportFailure("websocket");
            revokeAllPendingConfirmations();
            purgeAllQueuedWrites();
            cleanupSocket();
            setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
            scheduleAutoWebSocketReconnect();
          }
        }
        return false;
      }
    }

    return false;
  };

  const drainOutboundQueue = async (): Promise<void> => {
    if (drainingOutboundQueue) {
      return;
    }
    drainingOutboundQueue = true;
    try {
      while (outboundQueue.length > 0) {
        const next = outboundQueue.shift();
        if (!next) break;
        let ok = false;
        try {
          ok = await writeSerializedFrameNow(next);
        } catch {
          ok = false;
        }
        next.resolve(ok);
      }
    } finally {
      drainingOutboundQueue = false;
      if (outboundQueue.length > 0) {
        void drainOutboundQueue().catch(() => undefined);
      }
    }
  };

  const enqueueSerializedWrite = (
    serialized: string,
    isEstop: boolean,
  ): Promise<boolean> => {
    if (disposed || !state.connected) {
      return Promise.resolve(false);
    }
    if (state.estopLatched && !isEstop) {
      return Promise.resolve(false);
    }
    if (!isEstop && outboundQueue.length >= HARDWARE_PACKET_LIMITS.maxOutboundQueueLength) {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      const entry: OutboundWriteEntry = {
        serialized,
        isEstop,
        epoch: connectionEpoch,
        resolve,
      };
      if (isEstop) {
        purgeQueuedNonEstopWrites(false);
        outboundQueue.unshift(entry);
      } else {
        outboundQueue.push(entry);
      }
      void drainOutboundQueue().catch(() => undefined);
    });
  };

  const syncLatchedEstopOnConnect = (): void => {
    if (!state.estopLatched || !state.connected || disposed) {
      return;
    }
    const reason = estopReason ?? "Hardwired NC E-Stop interlock active";
    try {
      const serialized = `${JSON.stringify({
        type: "estop",
        cmd: "estop",
        reason,
      })}\n`;
      void enqueueSerializedWrite(serialized, true).catch(() => false);
    } catch {
      // Ignore serialization failure
    }
  };

  const runSerialReadLoop = async (
    port: SerialPortLike,
    epoch: number,
  ): Promise<void> => {
    const decoder = createTextDecoder();
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let startedReading = false;

    try {
      const readable = port.readable;
      if (!readable) {
        return;
      }
      reader = readable.getReader();
      activeReader = reader;
      startedReading = true;

      while (!disposed && epoch === connectionEpoch) {
        const result = await reader.read();
        if (epoch !== connectionEpoch || disposed) {
          break;
        }
        if (result.value && result.value.byteLength > 0) {
          const chunk = result.value;
          const step = HARDWARE_PACKET_LIMITS.maxSerialChunkBytes;
          if (chunk.byteLength <= step) {
            const decoded = decoder.decode(chunk, { stream: true });
            if (decoded.length > 0) {
              consumeDelimitedChunk(decoded, "web_serial");
            }
          } else {
            for (let offset = 0; offset < chunk.byteLength; offset += step) {
              if (epoch !== connectionEpoch || disposed) {
                break;
              }
              const slice = chunk.subarray(
                offset,
                Math.min(offset + step, chunk.byteLength),
              );
              const decoded = decoder.decode(slice, { stream: true });
              if (decoded.length > 0) {
                consumeDelimitedChunk(decoded, "web_serial");
              }
            }
          }
        }
        if (result.done) {
          const tail = decoder.decode();
          if (serialDiscardingOversizedLine) {
            serialDiscardingOversizedLine = false;
            serialLineBuffer = "";
          } else if (tail.length > 0 || serialLineBuffer.length > 0) {
            consumeDelimitedChunk(`${tail}\n`, "web_serial");
          }
          break;
        }
      }
    } catch (err) {
      startedReading = true;
      if (!disposed && epoch === connectionEpoch) {
        emitError(
          "serial_read_error",
          "USB-C serial stream interrupted; falling back to Digital Twin mode.",
          err,
        );
      }
    } finally {
      if (activeReader === reader) {
        activeReader = null;
      }
      if (reader) {
        try {
          reader.releaseLock();
        } catch {
          // Ignore lock release errors
        }
      }

      // Unexpected stream EOF, read error, or unplug while still the active connection -> clean fallback
      if (startedReading && !disposed && epoch === connectionEpoch) {
        activeReadLoop = null;
        recordTransportFailure("web_serial");
        await disconnectInternal(true).catch(() => undefined);
      }
    }
  };

  const connectSerial = async (
    overrides?: SerialConnectOverrides,
  ): Promise<boolean> => {
    if (disposed) {
      emitError("disposed", "Hardware bridge has been disposed.");
      return false;
    }

    const serial = resolveSerialProvider();
    const hasPreauthorizedPort =
      overrides?.port !== undefined &&
      overrides.port !== null &&
      typeof overrides.port.open === "function" &&
      typeof overrides.port.close === "function";

    if (!hasPreauthorizedPort && (!serial || typeof serial.requestPort !== "function")) {
      emitError(
        "serial_unsupported",
        "Web Serial API is unavailable in this browser; staying in Digital Twin mode.",
      );
      if (!state.connected) {
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
      }
      return false;
    }

    const throttleRemainingMs = getReconnectBackoffMs("web_serial");
    if (throttleRemainingMs > 0) {
      emitError(
        "reconnect_throttled",
        `USB-C reconnect throttled; retry in ${throttleRemainingMs}\u00A0ms.`,
      );
      if (!state.connected) {
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
      }
      return false;
    }

    cancelScheduledReconnect();
    const epoch = ++connectionEpoch;
    await disconnectInternal(false, true);
    if (epoch !== connectionEpoch || disposed) {
      return false;
    }
    const rawBaudRate = overrides?.baudRate ?? defaultBaudRate;
    const baudRate =
      typeof rawBaudRate === "number" && Number.isFinite(rawBaudRate) && rawBaudRate > 0
        ? Math.round(rawBaudRate)
        : defaultBaudRate;
    const filters = overrides?.filters ?? defaultSerialFilters;

    state.status = "connecting";
    state.connected = false;
    clearLastError();
    state.statusLabel = "Requesting USB-C Arduino UNO Q port…";
    emitState();

    let port: SerialPortLike;
    if (hasPreauthorizedPort && overrides?.port) {
      port = overrides.port;
    } else {
      try {
        port = await serial!.requestPort(
          filters && filters.length > 0 ? { filters } : undefined,
        );
      } catch (err) {
        if (epoch !== connectionEpoch || disposed) {
          return false;
        }
        if (isUserCancelError(err)) {
          emitError(
            "serial_cancelled",
            "USB-C port selection cancelled; Digital Twin mode active.",
            err,
          );
        } else {
          recordTransportFailure("web_serial");
          emitError(
            "serial_open_failed",
            "Unable to request USB-C serial port; Digital Twin mode active.",
            err,
          );
        }
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
        return false;
      }
    }

    if (epoch !== connectionEpoch || disposed) {
      return false;
    }

    if (!port || typeof port.open !== "function" || typeof port.close !== "function") {
      recordTransportFailure("web_serial");
      emitError(
        "serial_open_failed",
        "USB-C serial provider returned an invalid port handle; Digital Twin mode active.",
      );
      setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "error");
      return false;
    }

    try {
      await port.open({ baudRate });
    } catch (err) {
      if (!isAlreadyOpenError(err)) {
        if (epoch === connectionEpoch && !disposed) {
          recordTransportFailure("web_serial");
          emitError(
            "serial_open_failed",
            `Failed to open Arduino UNO Q serial port at ${baudRate}\u00A0baud.`,
            err,
          );
          setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "error");
        }
        return false;
      }
    }

    if (epoch !== connectionEpoch || disposed) {
      await awaitBoundedCleanup(() => port.close());
      return false;
    }

    activePort = port;
    serialLineBuffer = "";
    serialDiscardingOversizedLine = false;

    const handleHardwareUnplug = (event: Event) => {
      if (epoch !== connectionEpoch || disposed) return;
      const evtPort = (event as { port?: unknown }).port ?? event.target;
      if (evtPort && evtPort !== port && evtPort !== serial) return;
      recordTransportFailure("web_serial");
      void disconnectInternal(true).catch(() => undefined);
    };

    const unplugCleanups: Array<() => void> = [];
    if (typeof port.addEventListener === "function") {
      try {
        port.addEventListener("disconnect", handleHardwareUnplug);
        unplugCleanups.push(() => {
          port.removeEventListener?.("disconnect", handleHardwareUnplug);
        });
      } catch {
        // Ignore non-standard event target errors
      }
    }
    if (serial && typeof serial.addEventListener === "function") {
      try {
        serial.addEventListener("disconnect", handleHardwareUnplug);
        unplugCleanups.push(() => {
          serial.removeEventListener?.("disconnect", handleHardwareUnplug);
        });
      } catch {
        // Ignore non-standard event target errors
      }
    }
    if (unplugCleanups.length > 0) {
      removeSerialDisconnectListener = () => {
        for (const fn of unplugCleanups) {
          try {
            fn();
          } catch {
            // Ignore listener cleanup errors
          }
        }
      };
    }

    resetTransportThrottle("web_serial");
    autoReconnectAttempts = 0;
    lastConnectedTransport = "web_serial";
    lastConnectedSerialOverrides = { baudRate, filters };
    state.mode = "web_serial";
    state.status = "connected";
    state.connected = true;
    clearLastError();
    state.statusLabel = `USB-C bridge active on Arduino UNO Q (${baudRate}\u00A0baud)`;
    emitState();

    syncLatchedEstopOnConnect();
    activeReadLoop = runSerialReadLoop(port, epoch).catch(() => undefined);
    return true;
  };

  let scheduleAutoWebSocketReconnect = (): void => {
    if (
      !autoReconnectEnabled ||
      disposed ||
      !lastConnectedWsUrl ||
      autoReconnectAttempts >= maxAutoReconnectAttempts
    ) {
      return;
    }
    if (pendingReconnectTimerId !== null) {
      return;
    }
    const targetUrl = lastConnectedWsUrl;
    const ceilingMs =
      maxReconnectBackoffMs > 0
        ? maxReconnectBackoffMs
        : HARDWARE_PACKET_LIMITS.maxReconnectBackoffMs;
    const expFallbackMs = Math.min(
      ceilingMs,
      25 * Math.pow(2, Math.min(autoReconnectAttempts, 10)),
    );
    const delayMs = Math.min(
      ceilingMs,
      Math.max(getReconnectBackoffMs("websocket"), baseReconnectThrottleMs, expFallbackMs),
    );
    const scheduledEpoch = connectionEpoch;
    pendingReconnectTimerId = scheduleTimer(() => {
      pendingReconnectTimerId = null;
      if (disposed || scheduledEpoch !== connectionEpoch || state.connected) {
        return;
      }
      autoReconnectAttempts += 1;
      // Clear only nextAllowedAt so 1-2 ms timer jitter does not falsely trip reconnect_throttled,
      // while keeping failure count intact for exponential backoff if this attempt also fails.
      throttleState.websocket.nextAllowedAt = 0;
      void connectWebSocketInternal(targetUrl, true).catch(() => false);
    }, delayMs);
  };

  const connectWebSocketInternal = async (
    url: string | undefined,
    isAutoRetry: boolean,
  ): Promise<boolean> => {
    if (disposed) {
      emitError("disposed", "Hardware bridge has been disposed.");
      return false;
    }

    const candidate = url ?? defaultWebsocketUrl;
    const validatedUrl = validateCompanionWsUrl(candidate, wsUrlValidationOptions);
    if (!validatedUrl) {
      emitError(
        "ws_invalid_url",
        wsUrlValidationOptions.requireLocalOrLan
          ? "Companion WebSocket bridge requires a valid local/LAN wss:// URL."
          : "Companion WebSocket bridge requires an explicit opt-in wss:// URL.",
      );
      if (!state.connected) {
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
      }
      return false;
    }

    const createSocket =
      options.webSocketFactory ??
      (() => {
        try {
          if (typeof WebSocket !== "undefined") {
            return (targetUrl: string): WebSocketLike => new WebSocket(targetUrl);
          }
        } catch {
          // Ignore restricted global WebSocket access
        }
        return null;
      })();

    if (!createSocket) {
      emitError(
        "ws_unsupported",
        "WebSocket API is unavailable in this environment; Digital Twin mode active.",
      );
      if (!state.connected) {
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
      }
      return false;
    }

    const throttleRemainingMs = getReconnectBackoffMs("websocket");
    if (throttleRemainingMs > 0) {
      emitError(
        "reconnect_throttled",
        `Companion WebSocket reconnect throttled; retry in ${throttleRemainingMs}\u00A0ms.`,
      );
      if (!state.connected) {
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
      }
      return false;
    }

    if (!isAutoRetry) {
      autoReconnectAttempts = 0;
    }
    cancelScheduledReconnect();
    const epoch = ++connectionEpoch;
    await disconnectInternal(false, true);
    if (epoch !== connectionEpoch || disposed) {
      return false;
    }

    state.websocketUrl = validatedUrl;
    state.status = "connecting";
    state.connected = false;
    clearLastError();
    state.statusLabel = "Connecting companion WebSocket bridge…";
    emitState();

    const binaryDecoder = createTextDecoder();

    const processWebSocketTextFrame = (text: string): void => {
      if (text.includes("\n")) {
        consumeDelimitedChunk(text, "websocket");
        return;
      }
      if (wsDiscardingOversizedLine) {
        // Standalone frame without newline recovers if it is itself a complete valid packet
        const recovered = parseHardwarePacket(text);
        if (recovered !== null) {
          wsDiscardingOversizedLine = false;
          wsLineBuffer = "";
          dispatchPacket(recovered, "websocket");
        }
        return;
      }
      if (wsLineBuffer.length > 0) {
        const combined = wsLineBuffer + text;
        if (combined.length > HARDWARE_PACKET_LIMITS.maxLineBufferChars) {
          wsLineBuffer = "";
          state.malformedPacketsDropped += 1;
          emitState();
          return;
        }
        const parsedCombined = parseHardwarePacket(combined);
        if (parsedCombined !== null) {
          wsLineBuffer = "";
          dispatchPacket(parsedCombined, "websocket");
          return;
        }
        // Rescue a complete standalone packet if wsLineBuffer held trailing garbage
        const parsedStandalone = parseHardwarePacket(text);
        if (parsedStandalone !== null) {
          wsLineBuffer = "";
          state.malformedPacketsDropped += 1;
          dispatchPacket(parsedStandalone, "websocket");
          return;
        }
        if (combined.trimStart().startsWith("{")) {
          wsLineBuffer = combined;
          return;
        }
        wsLineBuffer = "";
        state.malformedPacketsDropped += 1;
        emitState();
        return;
      }
      if (text.trim().length === 0) {
        return;
      }
      dispatchBatchWithEstopPriority([text], "websocket");
    };

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
      let ws: WebSocketLike;

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (timeoutId !== null) {
          clearTimer(timeoutId);
          timeoutId = null;
        }
        if (cancelPendingWsConnect === cancelHandshake) {
          cancelPendingWsConnect = null;
        }
        resolve(ok);
      };

      const cancelHandshake = () => {
        finish(false);
      };
      cancelPendingWsConnect = cancelHandshake;

      timeoutId = scheduleTimer(() => {
        timeoutId = null;
        if (settled) return;
        if (cancelPendingWsConnect === cancelHandshake) {
          cancelPendingWsConnect = null;
        }
        if (epoch === connectionEpoch && !disposed) {
          connectionEpoch += 1;
          recordTransportFailure("websocket");
          revokeAllPendingConfirmations();
          purgeAllQueuedWrites();
          cleanupSocket();
          emitError(
            "ws_timeout",
            `Companion WebSocket bridge timed out after ${connectTimeoutMs}\u00A0ms; digital twin active.`,
          );
          setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
          if (isAutoRetry) {
            scheduleAutoWebSocketReconnect();
          }
        }
        finish(false);
      }, connectTimeoutMs);

      try {
        ws = createSocket(validatedUrl);
      } catch (err) {
        if (epoch === connectionEpoch && !disposed) {
          connectionEpoch += 1;
          recordTransportFailure("websocket");
          revokeAllPendingConfirmations();
          purgeAllQueuedWrites();
          emitError(
            "ws_connect_failed",
            "Failed to open Companion WebSocket bridge; Digital Twin mode active.",
            err,
          );
          setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "error");
          if (isAutoRetry) {
            scheduleAutoWebSocketReconnect();
          }
        }
        finish(false);
        return;
      }

      if (!ws || typeof ws.send !== "function" || typeof ws.close !== "function") {
        if (epoch === connectionEpoch && !disposed) {
          connectionEpoch += 1;
          recordTransportFailure("websocket");
          revokeAllPendingConfirmations();
          purgeAllQueuedWrites();
          emitError(
            "ws_connect_failed",
            "Companion WebSocket factory returned an invalid socket; Digital Twin mode active.",
          );
          setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "error");
          if (isAutoRetry) {
            scheduleAutoWebSocketReconnect();
          }
        }
        finish(false);
        return;
      }

      if (epoch !== connectionEpoch || disposed) {
        closeSocketQuietly(ws, "Stale connection");
        finish(false);
        return;
      }

      activeSocket = ws;
      wsLineBuffer = "";
      wsDiscardingOversizedLine = false;

      const handleOpen = () => {
        if (epoch !== connectionEpoch || disposed) {
          closeSocketQuietly(ws, "Stale connection");
          finish(false);
          return;
        }
        if (settled) {
          return;
        }
        resetTransportThrottle("websocket");
        autoReconnectAttempts = 0;
        lastConnectedTransport = "websocket";
        lastConnectedWsUrl = validatedUrl;
        state.mode = "websocket";
        state.status = "connected";
        state.connected = true;
        clearLastError();
        state.statusLabel = "Companion WebSocket bridge active on Arduino UNO Q";
        emitState();
        syncLatchedEstopOnConnect();
        finish(true);
      };

      ws.onopen = handleOpen;

      ws.onmessage = (event: MessageEvent) => {
        if (epoch !== connectionEpoch || disposed) return;
        const maxFrameSize = HARDWARE_PACKET_LIMITS.maxLineBufferChars * 2;
        try {
          const data: unknown = event ? event.data : undefined;

          if (typeof data === "string") {
            if (data.length > maxFrameSize) {
              wsLineBuffer = "";
              wsDiscardingOversizedLine = false;
              state.malformedPacketsDropped += 1;
              emitState();
              return;
            }
            processWebSocketTextFrame(data);
          } else if (data instanceof ArrayBuffer) {
            if (data.byteLength > maxFrameSize) {
              wsLineBuffer = "";
              wsDiscardingOversizedLine = false;
              state.malformedPacketsDropped += 1;
              emitState();
              return;
            }
            const text = binaryDecoder.decode(new Uint8Array(data));
            processWebSocketTextFrame(text);
          } else if (ArrayBuffer.isView(data)) {
            if (data.byteLength > maxFrameSize) {
              wsLineBuffer = "";
              wsDiscardingOversizedLine = false;
              state.malformedPacketsDropped += 1;
              emitState();
              return;
            }
            const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            const text = binaryDecoder.decode(bytes);
            processWebSocketTextFrame(text);
          } else if (
            data &&
            typeof data === "object" &&
            typeof (data as { arrayBuffer?: unknown }).arrayBuffer === "function"
          ) {
            const blobLike = data as { size?: unknown; arrayBuffer: () => Promise<ArrayBuffer> };
            if (typeof blobLike.size === "number" && blobLike.size > maxFrameSize) {
              wsLineBuffer = "";
              wsDiscardingOversizedLine = false;
              state.malformedPacketsDropped += 1;
              emitState();
              return;
            }
            void Promise.resolve(blobLike.arrayBuffer()).then(
              (buf) => {
                if (epoch !== connectionEpoch || disposed) return;
                if (!(buf instanceof ArrayBuffer) || buf.byteLength > maxFrameSize) {
                  wsLineBuffer = "";
                  wsDiscardingOversizedLine = false;
                  state.malformedPacketsDropped += 1;
                  emitState();
                  return;
                }
                const text = binaryDecoder.decode(new Uint8Array(buf));
                processWebSocketTextFrame(text);
              },
              () => {
                if (epoch !== connectionEpoch || disposed) return;
                state.malformedPacketsDropped += 1;
                emitState();
              },
            );
          } else {
            state.malformedPacketsDropped += 1;
            emitState();
          }
        } catch {
          state.malformedPacketsDropped += 1;
          emitState();
        }
      };

      ws.onerror = (event: Event) => {
        if (epoch !== connectionEpoch || disposed) return;
        const willFallback = !settled || ws.readyState >= WS_CLOSING_READY_STATE;
        const wasConnected = settled;
        emitError(
          settled ? "ws_error" : "ws_connect_failed",
          willFallback
            ? "Companion WebSocket bridge error; falling back to Digital Twin mode."
            : "Companion WebSocket bridge encountered a transport error.",
          event,
        );
        if (willFallback) {
          if (cancelPendingWsConnect === cancelHandshake) {
            cancelPendingWsConnect = null;
          }
          connectionEpoch += 1;
          recordTransportFailure("websocket");
          revokeAllPendingConfirmations();
          purgeAllQueuedWrites();
          cleanupSocket();
          setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
          finish(false);
          if (wasConnected || isAutoRetry) {
            scheduleAutoWebSocketReconnect();
          }
        }
      };

      ws.onclose = () => {
        if (epoch !== connectionEpoch || disposed) {
          finish(false);
          return;
        }
        const wasConnected = settled;
        if (wsLineBuffer.trim().length > 0) {
          consumeDelimitedChunk("\n", "websocket");
        }
        if (epoch !== connectionEpoch || disposed) {
          finish(false);
          return;
        }
        if (cancelPendingWsConnect === cancelHandshake) {
          cancelPendingWsConnect = null;
        }
        connectionEpoch += 1;
        recordTransportFailure("websocket");
        revokeAllPendingConfirmations();
        purgeAllQueuedWrites();
        cleanupSocket();
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
        finish(false);
        if (wasConnected || isAutoRetry) {
          scheduleAutoWebSocketReconnect();
        }
      };

      const openState = ws.OPEN ?? WS_OPEN_READY_STATE;
      if (ws.readyState === openState) {
        handleOpen();
      } else if (ws.readyState >= WS_CLOSING_READY_STATE) {
        if (cancelPendingWsConnect === cancelHandshake) {
          cancelPendingWsConnect = null;
        }
        connectionEpoch += 1;
        recordTransportFailure("websocket");
        revokeAllPendingConfirmations();
        purgeAllQueuedWrites();
        cleanupSocket();
        setDigitalTwinFallback(DIGITAL_TWIN_LABEL, "disconnected");
        finish(false);
        if (isAutoRetry) {
          scheduleAutoWebSocketReconnect();
        }
      }
    });
  };

  const connectWebSocket = async (url?: string): Promise<boolean> =>
    connectWebSocketInternal(url, false);

  const connect = async (
    connectOptions?: AutoConnectOptions,
  ): Promise<HardwareBridgeMode> => {
    if (disposed) {
      return "digital_twin";
    }

    if (hasWebSerial()) {
      const serialOk = await connectSerial({
        baudRate: connectOptions?.baudRate,
        filters: connectOptions?.filters,
      });
      if (serialOk) {
        return "web_serial";
      }
    }

    const wsUrl = connectOptions?.websocketUrl ?? defaultWebsocketUrl;
    if (validateCompanionWsUrl(wsUrl, wsUrlValidationOptions)) {
      const wsOk = await connectWebSocket(wsUrl);
      if (wsOk) {
        return "websocket";
      }
    }

    if (state.mode !== "digital_twin" || state.connected) {
      await disconnectInternal(true);
    }
    return "digital_twin";
  };

  const reconnect = async (reconnectOptions?: ReconnectOptions): Promise<boolean> => {
    if (disposed) {
      emitError("disposed", "Hardware bridge has been disposed.");
      return false;
    }

    cancelScheduledReconnect();
    autoReconnectAttempts = 0;

    if (reconnectOptions?.force) {
      resetTransportThrottle();
    }

    if (lastConnectedTransport === "websocket") {
      const targetUrl = lastConnectedWsUrl ?? defaultWebsocketUrl;
      return connectWebSocket(targetUrl);
    }

    if (lastConnectedTransport === "web_serial") {
      const serial = resolveSerialProvider();
      const baseOverrides = lastConnectedSerialOverrides ?? {
        baudRate: defaultBaudRate,
        filters: defaultSerialFilters,
      };
      if (serial && typeof serial.getPorts === "function") {
        try {
          const grantedPorts = await serial.getPorts();
          if (Array.isArray(grantedPorts) && grantedPorts.length > 0 && grantedPorts[0]) {
            const directOk = await connectSerial({
              ...baseOverrides,
              port: grantedPorts[0],
            });
            if (directOk) {
              return true;
            }
          }
        } catch {
          // Fall back cleanly to standard connectSerial() port request
        }
      }
      return connectSerial(baseOverrides);
    }

    const mode = await connect({
      baudRate: defaultBaudRate,
      filters: defaultSerialFilters,
      websocketUrl: lastConnectedWsUrl ?? defaultWebsocketUrl,
    });
    return mode !== "digital_twin";
  };

  const issueHumanConfirmationToken = (
    tokenOptions: HumanConfirmationTokenOptions = {},
  ): HumanConfirmationToken | null => {
    if (disposed) {
      emitError("disposed", "Hardware bridge has been disposed.");
      return null;
    }
    if (state.estopLatched) {
      emitError(
        "estop_interlock_active",
        "Cannot issue human confirmation token while hardwired NC E-Stop interlock is latched.",
      );
      return null;
    }

    const now = Date.now();
    // Prune any stale-epoch or already-expired pending tokens before issuing a fresh one
    for (const [key, rec] of pendingConfirmations.entries()) {
      if (rec.epoch !== connectionEpoch) {
        pendingConfirmations.delete(key);
        addBoundedSetEntry(
          revokedConfirmationNonces,
          rec.nonce,
          HARDWARE_PACKET_LIMITS.maxConsumedConfirmationNonces,
        );
      } else if (now >= rec.expiresAt) {
        pendingConfirmations.delete(key);
        addBoundedSetEntry(
          expiredConfirmationNonces,
          rec.nonce,
          HARDWARE_PACKET_LIMITS.maxConsumedConfirmationNonces,
        );
      }
    }

    const rawTtl = tokenOptions.ttlMs;
    const ttlMs =
      typeof rawTtl === "number" && Number.isFinite(rawTtl)
        ? clamp(
            Math.round(rawTtl),
            HARDWARE_PACKET_LIMITS.minConfirmationTtlMs,
            HARDWARE_PACKET_LIMITS.maxConfirmationTtlMs,
          )
        : HARDWARE_PACKET_LIMITS.defaultConfirmationTtlMs;

    const action = normalizeCommandToken(
      sanitizeOptionalString(tokenOptions.action, 64) ?? "deploy_blanket",
    );
    const zone = sanitizeOptionalString(tokenOptions.zone, 64);
    const operator = sanitizeOptionalString(tokenOptions.operator, 96);

    confirmationSeq += 1;
    const nonce = generateSecureNonce();
    const token = `hc_${connectionEpoch.toString(36)}_${confirmationSeq.toString(36)}_${nonce}`;
    const record: InternalConfirmationRecord = {
      token,
      nonce,
      action,
      ...(zone !== undefined ? { zone } : {}),
      ...(operator !== undefined ? { operator } : {}),
      epoch: connectionEpoch,
      issuedAt: now,
      expiresAt: now + ttlMs,
    };

    // Keep pending token registry strictly bounded by evicting oldest pending entry
    while (pendingConfirmations.size >= HARDWARE_PACKET_LIMITS.maxPendingConfirmationTokens) {
      const oldestKey = pendingConfirmations.keys().next().value;
      if (oldestKey === undefined) break;
      const evicted = pendingConfirmations.get(oldestKey);
      pendingConfirmations.delete(oldestKey);
      if (evicted) {
        addBoundedSetEntry(
          revokedConfirmationNonces,
          evicted.nonce,
          HARDWARE_PACKET_LIMITS.maxConsumedConfirmationNonces,
        );
      }
    }

    pendingConfirmations.set(nonce, record);

    return {
      token: record.token,
      nonce: record.nonce,
      action: record.action,
      ...(record.zone !== undefined ? { zone: record.zone } : {}),
      ...(record.operator !== undefined ? { operator: record.operator } : {}),
      issuedAt: record.issuedAt,
      expiresAt: record.expiresAt,
    };
  };

  const extractCandidateNonce = (tokenOrNonce: string): string => {
    const trimmed = tokenOrNonce.trim();
    if (trimmed.startsWith("hc_")) {
      const parts = trimmed.split("_");
      if (parts.length === 4 && parts[3].length > 0) {
        return parts[3];
      }
    }
    return trimmed;
  };

  const evaluateConfirmationToken = (
    tokenOrNonce: string,
    expected: { zone?: string; action?: string } | undefined,
    consume: boolean,
  ): HumanConfirmationVerifyResult => {
    if (disposed) {
      return { valid: false, reason: "disposed" };
    }
    if (state.estopLatched) {
      return { valid: false, reason: "estop_interlock_active" };
    }
    if (typeof tokenOrNonce !== "string") {
      return { valid: false, reason: "confirmation_required" };
    }
    const trimmed = tokenOrNonce.trim();
    if (trimmed.length === 0) {
      return { valid: false, reason: "confirmation_required" };
    }

    const candidateNonce = extractCandidateNonce(trimmed);
    let matchedRecord: InternalConfirmationRecord | null = null;
    for (const record of pendingConfirmations.values()) {
      const matchesFull = constantTimeEqual(record.token, trimmed);
      const matchesNonce = constantTimeEqual(record.nonce, trimmed);
      if (matchesFull || matchesNonce) {
        matchedRecord = record;
      }
    }

    if (!matchedRecord) {
      if (setContainsConstantTime(consumedConfirmationNonces, candidateNonce)) {
        return { valid: false, reason: "confirmation_replayed" };
      }
      if (setContainsConstantTime(expiredConfirmationNonces, candidateNonce)) {
        return { valid: false, reason: "confirmation_expired", remainingMs: 0 };
      }
      if (setContainsConstantTime(revokedConfirmationNonces, candidateNonce)) {
        return { valid: false, reason: "confirmation_revoked" };
      }
      return { valid: false, reason: "confirmation_invalid" };
    }

    if (matchedRecord.epoch !== connectionEpoch) {
      pendingConfirmations.delete(matchedRecord.nonce);
      addBoundedSetEntry(
        revokedConfirmationNonces,
        matchedRecord.nonce,
        HARDWARE_PACKET_LIMITS.maxConsumedConfirmationNonces,
      );
      return { valid: false, reason: "confirmation_revoked" };
    }

    const now = Date.now();
    if (now >= matchedRecord.expiresAt) {
      pendingConfirmations.delete(matchedRecord.nonce);
      addBoundedSetEntry(
        expiredConfirmationNonces,
        matchedRecord.nonce,
        HARDWARE_PACKET_LIMITS.maxConsumedConfirmationNonces,
      );
      return { valid: false, reason: "confirmation_expired", remainingMs: 0 };
    }

    const expectedZone = sanitizeOptionalString(expected?.zone, 64);
    if (matchedRecord.zone !== undefined) {
      if (
        expectedZone === undefined ||
        expectedZone.toLowerCase() !== matchedRecord.zone.toLowerCase()
      ) {
        return { valid: false, reason: "confirmation_zone_mismatch" };
      }
    }

    const rawExpectedAction = sanitizeOptionalString(expected?.action, 64);
    const expectedAction =
      rawExpectedAction !== undefined
        ? normalizeCommandToken(rawExpectedAction)
        : undefined;
    if (expectedAction !== undefined && expectedAction !== matchedRecord.action) {
      return { valid: false, reason: "confirmation_action_mismatch" };
    }

    if (consume) {
      // Atomically consume before returning so concurrent calls cannot double-spend
      pendingConfirmations.delete(matchedRecord.nonce);
      addBoundedSetEntry(
        consumedConfirmationNonces,
        matchedRecord.nonce,
        HARDWARE_PACKET_LIMITS.maxConsumedConfirmationNonces,
      );
    }

    return {
      valid: true,
      nonce: matchedRecord.nonce,
      action: matchedRecord.action,
      ...(matchedRecord.zone !== undefined ? { zone: matchedRecord.zone } : {}),
      ...(matchedRecord.operator !== undefined ? { operator: matchedRecord.operator } : {}),
      remainingMs: Math.max(0, matchedRecord.expiresAt - now),
    };
  };

  const peekConfirmationToken = (
    tokenOrNonce: string,
    expected?: { zone?: string; action?: string },
  ): HumanConfirmationVerifyResult => evaluateConfirmationToken(tokenOrNonce, expected, false);

  const verifyAndConsumeConfirmationToken = (
    tokenOrNonce: string,
    expected?: { zone?: string; action?: string },
  ): HumanConfirmationVerifyResult => evaluateConfirmationToken(tokenOrNonce, expected, true);

  const extractPayloadConfirmationToken = (
    payload: Record<string, unknown>,
  ): { ok: true; token: string | null } | { ok: false } => {
    const tokenFields = [
      "confirmationToken",
      "confirmation_token",
      "confirmationNonce",
      "confirmation_nonce",
      "nonce",
    ] as const;

    let resolved: string | null = null;
    let resolvedNonce: string | null = null;
    for (const field of tokenFields) {
      const raw = ownProp(payload, field);
      if (raw === undefined) continue;
      if (typeof raw !== "string") {
        return { ok: false };
      }
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        return { ok: false };
      }
      const candidateNonce = extractCandidateNonce(trimmed);
      if (resolved !== null && resolvedNonce !== null) {
        const sameLiteral = constantTimeEqual(resolved, trimmed);
        const samePair =
          !sameLiteral &&
          resolved.startsWith("hc_") !== trimmed.startsWith("hc_") &&
          constantTimeEqual(resolvedNonce, candidateNonce);
        if (!sameLiteral && !samePair) {
          return { ok: false };
        }
        // Prefer the full `hc_...` token when paired with its matching bare nonce
        if (samePair && trimmed.startsWith("hc_")) {
          resolved = trimmed;
        }
      } else {
        resolved = trimmed;
        resolvedNonce = candidateNonce;
      }
    }
    return { ok: true, token: resolved };
  };

  const sendCommand = async (
    payload: Record<string, unknown>,
  ): Promise<boolean> => {
    if (disposed || !isPlainRecord(payload)) {
      return false;
    }

    let sanitized: Record<string, unknown>;
    let isEstop: boolean;
    try {
      const cleaned = sanitizeOutboundPayload(payload);
      if (cleaned === null) {
        return false;
      }
      sanitized = cleaned;
      isEstop = isPureEstopCommandPayload(sanitized);
    } catch {
      return false;
    }

    // Reject legacy servo-arm actuation commands (PyroBot uses 100% passive AEGIS-DRAG floor-dragging blanket, zero arm motors)
    if (!isEstop && isLegacyServoArmCommand(sanitized)) {
      return false;
    }

    // Hardwired NC E-Stop interlock takes absolute precedence over every deploy/motion/non-estop command
    if (state.estopLatched && !isEstop) {
      emitError(
        "estop_interlock_active",
        "Command blocked because hardwired NC E-Stop interlock is latched.",
      );
      return false;
    }

    // Direct E-Stop command immediately latches local interlock and cuts queued actuator commands
    if (isEstop) {
      const wasLatched = state.estopLatched;
      const reason =
        sanitizeOptionalString(ownProp(sanitized, "reason"), 160) ??
        "Manual E-Stop command issued";
      engageEstopLatch(reason);
      if (!wasLatched) {
        emitState();
      }
    }

    // Deploy commands ALWAYS require a valid, single-use, bridge-issued human confirmation token/nonce
    // before any transport check so unconfirmed deployments can never pass silently even in digital twin mode.
    if (isDeployCommandPayload(sanitized)) {
      if (
        ownProp(sanitized, "human_confirmed") === false ||
        ownProp(sanitized, "humanConfirmed") === false
      ) {
        emitError(
          "confirmation_required",
          "Deploy command blocked: explicit human confirmation was denied.",
        );
        return false;
      }

      const extracted = extractPayloadConfirmationToken(sanitized);
      if (!extracted.ok) {
        emitError(
          "confirmation_invalid",
          "Deploy command rejected: malformed or conflicting human confirmation token.",
        );
        return false;
      }
      if (extracted.token === null) {
        emitError(
          "confirmation_required",
          "Deploy command blocked: explicit single-use human confirmation token is required.",
        );
        return false;
      }

      const payloadZone = sanitizeOptionalString(ownProp(sanitized, "zone"), 64);
      const deployAction = resolveDeployActionName(sanitized);

      if (!state.connected) {
        const preview = peekConfirmationToken(extracted.token, {
          zone: payloadZone,
          action: deployAction,
        });
        if (!preview.valid) {
          const errorCode: HardwareBridgeErrorCode =
            preview.reason ?? "confirmation_invalid";
          emitError(
            errorCode,
            `Deploy command blocked: human confirmation verification failed (${errorCode}).`,
          );
        }
        return false;
      }

      const verification = verifyAndConsumeConfirmationToken(extracted.token, {
        zone: payloadZone,
        action: deployAction,
      });

      if (!verification.valid) {
        const errorCode: HardwareBridgeErrorCode =
          verification.reason ?? "confirmation_invalid";
        emitError(
          errorCode,
          `Deploy command blocked: human confirmation verification failed (${errorCode}).`,
        );
        return false;
      }

      sanitized.human_confirmed = true;
      sanitized.confirmation_nonce = verification.nonce;
      if (
        verification.operator !== undefined &&
        ownProp(sanitized, "operator") === undefined
      ) {
        sanitized.operator = verification.operator;
      }
    }

    if (!state.connected) {
      return false;
    }

    let serialized: string;
    try {
      serialized = `${JSON.stringify(sanitized)}\n`;
    } catch {
      return false;
    }

    if (
      !isEstop &&
      (serialized.length > HARDWARE_PACKET_LIMITS.maxPacketBytes ||
        (serialized.length > HARDWARE_PACKET_LIMITS.maxPacketBytes / 3 &&
          SHARED_TEXT_ENCODER.encode(serialized).byteLength >
            HARDWARE_PACKET_LIMITS.maxPacketBytes))
    ) {
      return false;
    }

    return enqueueSerializedWrite(serialized, isEstop);
  };

  const sendConfirmedDeploy = async (
    deployOptions: ConfirmedDeployCommandOptions,
  ): Promise<ConfirmedDeployResult> => {
    if (disposed) {
      const message = "Hardware bridge has been disposed.";
      emitError("disposed", message);
      return { ok: false, errorCode: "disposed", errorMessage: message };
    }
    if (state.estopLatched) {
      const message =
        "Deploy command blocked because hardwired NC E-Stop interlock is latched.";
      emitError("estop_interlock_active", message);
      return {
        ok: false,
        errorCode: "estop_interlock_active",
        errorMessage: message,
      };
    }
    if (!deployOptions || typeof deployOptions !== "object") {
      const message =
        "Deploy command blocked: explicit single-use human confirmation token is required.";
      emitError("confirmation_required", message);
      return {
        ok: false,
        errorCode: "confirmation_required",
        errorMessage: message,
      };
    }

    const payload = buildConfirmedDeployPayload(
      deployOptions.confirmationToken,
      deployOptions,
    );
    const tokenStr =
      typeof payload.confirmationToken === "string" ? payload.confirmationToken : "";
    const candidateNonce =
      tokenStr.trim().length > 0 ? extractCandidateNonce(tokenStr) : undefined;

    const prevError = lastErrorRecord;
    const ok = await sendCommand(payload);
    if (ok) {
      return {
        ok: true,
        ...(candidateNonce ? { nonce: candidateNonce } : {}),
      };
    }

    const err = lastErrorRecord !== prevError ? lastErrorRecord : null;
    if (err) {
      return {
        ok: false,
        errorCode: err.code,
        errorMessage: err.message,
      };
    }
    return {
      ok: false,
      errorMessage: state.connected
        ? "Deploy command could not be transmitted to hardware."
        : "Hardware bridge is in Digital Twin mode; no physical transport connected.",
    };
  };

  const triggerEstop = async (reason = "Manual E-Stop triggered"): Promise<void> => {
    const safeReason = sanitizeOptionalString(reason, 160) ?? "Manual E-Stop triggered";
    if (disposed) {
      engageEstopLatch(safeReason);
      return;
    }

    const estopPacket: HardwarePacket = {
      type: "estop",
      confidence: 1,
      standoff_cm: state.lastPacket?.standoff_cm ?? HARDWARE_PACKET_LIMITS.defaultStandoffCm,
      timestamp: Date.now(),
      reason: safeReason,
    };

    dispatchPacket(estopPacket, state.mode);

    if (state.connected) {
      await sendCommand({ type: "estop", cmd: "estop", reason: safeReason });
    }
  };

  const clearEstop = (): void => {
    if (disposed || !state.estopLatched) {
      return;
    }
    revokeAllPendingConfirmations();
    state.estopLatched = false;
    estopReason = null;
    emitState();
    if (state.connected) {
      void sendCommand({ type: "command", cmd: "clear_estop" }).catch(() => false);
    }
  };

  const ingestDigitalTwinPacket = (
    rawOrPacket: string | HardwarePacket,
  ): HardwarePacket | null => {
    if (disposed || state.mode !== "digital_twin") {
      return null;
    }

    let parsed: HardwarePacket | null = null;
    try {
      parsed =
        typeof rawOrPacket === "string"
          ? parseHardwarePacket(rawOrPacket)
          : isPlainRecord(rawOrPacket)
            ? normalizePacketObject(rawOrPacket)
            : null;
    } catch {
      parsed = null;
    }

    if (!parsed) {
      state.malformedPacketsDropped += 1;
      emitState();
      return null;
    }

    return dispatchPacket(parsed, "digital_twin");
  };

  const disconnect = async (): Promise<void> => {
    clearLastError();
    autoReconnectAttempts = 0;
    cancelScheduledReconnect();
    resetTransportThrottle();
    await disconnectInternal(true);
  };

  let disposePromise: Promise<void> | null = null;

  const dispose = async (): Promise<void> => {
    if (disposePromise) {
      return disposePromise;
    }
    disposed = true;
    disposePromise = (async () => {
      autoReconnectAttempts = 0;
      cancelScheduledReconnect();
      resetTransportThrottle();
      revokeAllPendingConfirmations();
      purgeAllQueuedWrites();
      clearAllTimers();
      await disconnectInternal(false);
      clearAllTimers();
      state.mode = "digital_twin";
      state.status = "disconnected";
      state.connected = false;
      state.statusLabel = DIGITAL_TWIN_LABEL;
      packetListeners.clear();
      estopListeners.clear();
      stateListeners.clear();
      errorListeners.clear();
    })();
    return disposePromise;
  };

  return {
    connectSerial,
    connectWebSocket,
    connect,
    reconnect,
    resetReconnectBackoff: resetTransportThrottle,
    disconnect,
    sendCommand,
    sendConfirmedDeploy,
    issueHumanConfirmationToken,
    peekConfirmationToken,
    verifyAndConsumeConfirmationToken,
    revokeHumanConfirmationTokens: revokeAllPendingConfirmations,
    triggerEstop,
    clearEstop,
    ingestDigitalTwinPacket,
    onPacket(listener) {
      if (disposed) return () => {};
      packetListeners.add(listener);
      return () => {
        packetListeners.delete(listener);
      };
    },
    onEstop(listener) {
      if (disposed) return () => {};
      estopListeners.add(listener);
      return () => {
        estopListeners.delete(listener);
      };
    },
    onStateChange(listener) {
      if (disposed) return () => {};
      stateListeners.add(listener);
      return () => {
        stateListeners.delete(listener);
      };
    },
    onError(listener) {
      if (disposed) return () => {};
      errorListeners.add(listener);
      return () => {
        errorListeners.delete(listener);
      };
    },
    getState: getStateSnapshot,
    getLastError: () => (lastErrorRecord ? { ...lastErrorRecord } : null),
    getMode: () => state.mode,
    isConnected: () => state.connected,
    isEstopLatched: () => state.estopLatched,
    isWebSerialSupported: hasWebSerial,
    getReconnectBackoffMs,
    getActiveResourceCounts: () => ({
      timers: activeTimers.size,
      queuedWrites: outboundQueue.length,
      pendingConfirmations: pendingConfirmations.size,
      hasReader: activeReader !== null,
      hasWriter: activeWriter !== null,
      hasPort: activePort !== null,
      hasSocket: activeSocket !== null,
      serialBufferChars: serialLineBuffer.length,
      wsBufferChars: wsLineBuffer.length,
    }),
    dispose,
  };
}
