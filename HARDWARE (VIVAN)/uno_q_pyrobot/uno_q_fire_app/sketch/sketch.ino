/*
 * PyroBot Fire Vision — Arduino UNO Q STM32U585 Real-Time Motion & Safety Sketch
 *
 * Board: Arduino UNO Q (STM32U585 MCU via arduino:zephyr + Arduino_RouterBridge)
 * Receives differential drive, 180-deg single-servo blanket arm, alert state,
 * and E-STOP commands from the on-board Linux MPU (python/main.py).
 *
 * Pinout (EXACT Freenove 4WD Car Shield FNK0041 wiring on Arduino UNO Q):
 *   D2  : 14"x14" fire-blanket single-servo arm PWM (Freenove PIN_SERVO = 2)
 *   D3  : Right motor direction (Freenove PIN_DIRECTION_RIGHT = 3; LOW=FWD, HIGH=REV)
 *   D4  : Left motor direction  (Freenove PIN_DIRECTION_LEFT  = 4; HIGH=FWD, LOW=REV)
 *   D5  : Right motor PWM       (Freenove PIN_MOTOR_PWM_RIGHT = 5; 0..255)
 *   D6  : Left motor PWM        (Freenove PIN_MOTOR_PWM_LEFT  = 6; 0..255)
 *   D11/D12/D13 : RGB status LEDs (plus LED_BUILTIN active-LOW indicator)
 *   A0  : On-board Freenove battery voltage sense divider (PIN_BATTERY = A0)
 *
 * Safety invariants (HARDWARE (VIVAN)/ROBOT-LINK.md):
 *   - 650 ms dead-man motor watchdog halts wheels if MPU updates stop.
 *   - RPC trigger_estop() cuts motor & servo power immediately.
 *   - No water suppression — dry fire-blanket arm only.
 */

#include <Arduino.h>
#include <Arduino_RouterBridge.h>

static constexpr uint8_t PIN_BLANKET_SERVO   = 2;  // Freenove PIN_SERVO
static constexpr uint8_t PIN_DIRECTION_RIGHT = 3;  // Freenove PIN_DIRECTION_RIGHT (LOW=fwd, HIGH=rev)
static constexpr uint8_t PIN_DIRECTION_LEFT  = 4;  // Freenove PIN_DIRECTION_LEFT  (HIGH=fwd, LOW=rev)
static constexpr uint8_t PIN_MOTOR_PWM_RIGHT = 5;  // Freenove PIN_MOTOR_PWM_RIGHT
static constexpr uint8_t PIN_MOTOR_PWM_LEFT  = 6;  // Freenove PIN_MOTOR_PWM_LEFT
static constexpr uint8_t PIN_SONIC_TRIG      = 7;  // Freenove HC-SR04 Ultrasonic TRIG
static constexpr uint8_t PIN_SONIC_ECHO      = 8;  // Freenove HC-SR04 Ultrasonic ECHO
static constexpr uint8_t PIN_LED_R           = 11;
static constexpr uint8_t PIN_LED_G           = 12;
static constexpr uint8_t PIN_LED_B           = 13;
static constexpr uint8_t PIN_BATTERY_ADC     = A0; // Freenove onboard battery divider (PIN_BATTERY = A0)

static constexpr unsigned long DEADMAN_WATCHDOG_MS = 650UL;
static constexpr unsigned long SERVO_PERIOD_US     = 20000UL;
static constexpr unsigned long SERVO_HOLD_MS       = 900UL;
static constexpr int blocked                       = 180; // Saved servo position (degrees)

// Alert state codes shared with python/main.py
static constexpr int ALERT_CLEAR         = 0;
static constexpr int ALERT_CANDLE_SAFE   = 1;
static constexpr int ALERT_FIRE_TRACKING = 2;
static constexpr int ALERT_DEPLOYING     = 3;
static constexpr int ALERT_PERSON_HOLD   = 4;
static constexpr int ALERT_ESTOP         = 5;

volatile bool g_estopLatched        = false;
volatile int g_leftPct              = 0;
volatile int g_rightPct             = 0;
volatile int g_armAngleDeg          = 0;
volatile int g_alertState           = ALERT_CLEAR;
volatile int g_distanceCm           = -1;
volatile bool g_servoActive         = false;

volatile unsigned long g_lastDriveMs      = 0;
volatile unsigned long g_servoStartMs     = 0;
volatile bool g_servoPulseImmediate       = false;
unsigned long g_lastServoPulseUs          = 0;
unsigned long g_lastBlinkMs               = 0;
unsigned long g_lastSonicMs               = 0;
bool g_blinkPhase                         = false;

static void cutMotorsNow() {
  analogWrite(PIN_MOTOR_PWM_LEFT, 0);
  analogWrite(PIN_MOTOR_PWM_RIGHT, 0);
  g_leftPct  = 0;
  g_rightPct = 0;
}

static void cutServoNow() {
  g_servoActive = false;
  digitalWrite(PIN_BLANKET_SERVO, LOW);
}

static void driveFreenoveChannel(uint8_t dirPin, uint8_t pwmPin, bool fwdHigh, int pct) {
  if (pct > 100) pct = 100;
  if (pct < -100) pct = -100;
  if (pct == 0) {
    analogWrite(pwmPin, 0);
    return;
  }
  bool forward = (pct > 0);
  digitalWrite(dirPin, (forward == fwdHigh) ? HIGH : LOW);
  int duty = (abs(pct) * 255) / 100;
  analogWrite(pwmPin, duty);
}

static void setRgb(bool r, bool g, bool b) {
  digitalWrite(PIN_LED_R, r ? HIGH : LOW);
  digitalWrite(PIN_LED_G, g ? HIGH : LOW);
  digitalWrite(PIN_LED_B, b ? HIGH : LOW);
}

// --- RPC Handlers exposed to UNO Q Linux MPU via Arduino_RouterBridge ---

bool set_drive(int leftPct, int rightPct) {
  if (g_estopLatched) {
    cutMotorsNow();
    cutServoNow();
    return false;
  }
  if (leftPct > 100) leftPct = 100;
  if (leftPct < -100) leftPct = -100;
  if (rightPct > 100) rightPct = 100;
  if (rightPct < -100) rightPct = -100;

  g_lastDriveMs = millis();
  g_leftPct     = leftPct;
  g_rightPct    = rightPct;

  if (leftPct == 0 && rightPct == 0) {
    cutMotorsNow();
    return true;
  }
  // Exact Freenove 4WD Car Shield (FNK0041) motor direction polarity verified live:
  //   Left forward  = D4 HIGH (PWM on D6)
  //   Right forward = D3 LOW  (PWM on D5)
  driveFreenoveChannel(PIN_DIRECTION_LEFT, PIN_MOTOR_PWM_LEFT, true, leftPct);
  driveFreenoveChannel(PIN_DIRECTION_RIGHT, PIN_MOTOR_PWM_RIGHT, false, rightPct);

  // Re-check E-STOP after writing pins to close TOCTOU window with concurrent trigger_estop()
  if (g_estopLatched) {
    cutMotorsNow();
    cutServoNow();
    return false;
  }
  return true;
}

bool set_arm(int angleDeg) {
  if (g_estopLatched) {
    cutMotorsNow();
    cutServoNow();
    return false;
  }
  if (angleDeg < 0) angleDeg = 0;
  if (angleDeg > blocked) angleDeg = blocked;

  g_armAngleDeg         = angleDeg;
  g_servoStartMs        = millis();
  g_servoPulseImmediate = true;
  g_servoActive         = true;

  if (g_estopLatched) {
    cutMotorsNow();
    cutServoNow();
    return false;
  }
  return true;
}

bool set_alert(int stateCode) {
  if (g_estopLatched) {
    g_alertState = ALERT_ESTOP;
    return false;
  }
  g_alertState = stateCode;
  return true;
}

bool trigger_estop() {
  g_estopLatched = true;
  g_alertState   = ALERT_ESTOP;
  cutMotorsNow();
  cutServoNow();
  return true;
}

bool clear_estop() {
  g_estopLatched = false;
  g_alertState   = ALERT_CLEAR;
  return true;
}

bool get_estop() {
  return g_estopLatched;
}

int get_arm_angle() {
  return g_armAngleDeg;
}

int get_battery_mv() {
  long sum = 0;
  for (int i = 0; i < 8; i++) {
    sum += analogRead(PIN_BATTERY_ADC);
  }
  long avg = sum / 8;
  // Freenove 4WD Car Shield A0 voltage divider (4:1 ratio) on UNO Q 3.3V 10-bit ADC (0..1023)
  long pinMv  = (avg * 3300L) / 1023L;
  long packMv = pinMv * 4L;
  if (packMv < 3500L || packMv > 10500L) {
    return -1;
  }
  return static_cast<int>(packMv);
}

int get_distance_cm() {
  // Instant non-blocking read of latest HC-SR04 ultrasonic measurement sampled in loop()
  return g_distanceCm;
}

static void sampleUltrasonicOnce() {
  // Bail cleanly if echo line is still HIGH from a prior pulse or wiring fault
  unsigned long waitLow = micros();
  while (digitalRead(PIN_SONIC_ECHO) == HIGH) {
    if (micros() - waitLow > 1000UL) {
      g_distanceCm = -1;
      return;
    }
  }

  // Bounded microsecond echo measurement (max 10 ms = ~170 cm) so Zephyr Bridge never stalls
  digitalWrite(PIN_SONIC_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(PIN_SONIC_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_SONIC_TRIG, LOW);

  unsigned long t0 = micros();
  while (digitalRead(PIN_SONIC_ECHO) == LOW) {
    if (micros() - t0 > 1800UL) {
      g_distanceCm = -1;
      return;
    }
  }
  unsigned long tStart = micros();
  while (digitalRead(PIN_SONIC_ECHO) == HIGH) {
    if (micros() - tStart > 10000UL) {
      g_distanceCm = -1;
      return;
    }
  }
  unsigned long dur = micros() - tStart;
  long cm = static_cast<long>((dur * 343UL) / 20000UL);
  g_distanceCm = (cm >= 2L && cm <= 200L) ? static_cast<int>(cm) : -1;
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH); // Active-LOW on UNO Q (HIGH = off)

  pinMode(PIN_BLANKET_SERVO, OUTPUT);
  digitalWrite(PIN_BLANKET_SERVO, LOW);

  pinMode(PIN_DIRECTION_LEFT, OUTPUT);
  pinMode(PIN_DIRECTION_RIGHT, OUTPUT);
  pinMode(PIN_MOTOR_PWM_LEFT, OUTPUT);
  pinMode(PIN_MOTOR_PWM_RIGHT, OUTPUT);
  cutMotorsNow();

  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);
  pinMode(PIN_SONIC_TRIG, OUTPUT);
  digitalWrite(PIN_SONIC_TRIG, LOW);
  pinMode(PIN_SONIC_ECHO, INPUT);
  pinMode(PIN_BATTERY_ADC, INPUT);
  setRgb(false, true, false);

  Bridge.begin();
  Bridge.provide("set_drive", set_drive);
  Bridge.provide("set_arm", set_arm);
  Bridge.provide("set_alert", set_alert);
  Bridge.provide("trigger_estop", trigger_estop);
  Bridge.provide("clear_estop", clear_estop);
  Bridge.provide("get_estop", get_estop);
  Bridge.provide("get_arm_angle", get_arm_angle);
  Bridge.provide("get_battery_mv", get_battery_mv);
  Bridge.provide("get_distance_cm", get_distance_cm);
}

void loop() {
  // 0. Enforce latched E-STOP unconditionally (closes any TOCTOU window with Zephyr RPC threads)
  if (g_estopLatched && (g_leftPct != 0 || g_rightPct != 0 || g_servoActive)) {
    cutMotorsNow();
    cutServoNow();
  }

  // Snapshot RPC-updated timestamps BEFORE reading millis() so concurrent updates never underflow
  unsigned long lastDriveMs  = g_lastDriveMs;
  unsigned long servoStartMs = g_servoStartMs;
  unsigned long nowMs        = millis();
  unsigned long nowUs        = micros();

  // 1. 650 ms dead-man motor watchdog (unsigned underflow-safe)
  if ((g_leftPct != 0 || g_rightPct != 0) &&
      nowMs >= lastDriveMs &&
      (nowMs - lastDriveMs > DEADMAN_WATCHDOG_MS)) {
    cutMotorsNow();
  }

  // 2. 50 Hz servo pulse generation while blanket arm is positioning
  if (g_servoActive && !g_estopLatched) {
    if (nowMs >= servoStartMs && (nowMs - servoStartMs >= SERVO_HOLD_MS)) {
      cutServoNow();
    } else if (g_servoPulseImmediate || (nowUs - g_lastServoPulseUs >= SERVO_PERIOD_US)) {
      g_servoPulseImmediate = false;
      g_lastServoPulseUs    = nowUs;
      int angle             = g_armAngleDeg;
      if (angle < 0) angle = 0;
      if (angle > blocked) angle = blocked;
      unsigned long pulseUs = 500UL + (static_cast<unsigned long>(angle) * 2000UL) / 180UL;
      digitalWrite(PIN_BLANKET_SERVO, HIGH);
      delayMicroseconds(pulseUs);
      digitalWrite(PIN_BLANKET_SERVO, LOW);
    }
  }

  // 3. Periodic non-blocking HC-SR04 ultrasonic sampling every 180 ms (only when servo idle)
  if (!g_servoActive && (nowMs - g_lastSonicMs >= 180UL)) {
    g_lastSonicMs = nowMs;
    sampleUltrasonicOnce();
  }

  // 4. Status LEDs feedback (non-blocking 250 ms heartbeat; A0 stays INPUT for Freenove battery divider)
  if (nowMs - g_lastBlinkMs >= 250UL) {
    g_lastBlinkMs = nowMs;
    g_blinkPhase  = !g_blinkPhase;

    switch (g_alertState) {
      case ALERT_ESTOP:
        setRgb(g_blinkPhase, false, false);
        digitalWrite(LED_BUILTIN, g_blinkPhase ? LOW : HIGH);
        break;
      case ALERT_FIRE_TRACKING:
      case ALERT_DEPLOYING:
        setRgb(true, g_blinkPhase, false);
        digitalWrite(LED_BUILTIN, LOW); // Solid ON when fire active
        break;
      case ALERT_PERSON_HOLD:
        setRgb(false, false, g_blinkPhase);
        digitalWrite(LED_BUILTIN, g_blinkPhase ? LOW : HIGH);
        break;
      case ALERT_CANDLE_SAFE:
        setRgb(true, true, false);
        digitalWrite(LED_BUILTIN, HIGH);
        break;
      default:
        setRgb(false, true, false);
        digitalWrite(LED_BUILTIN, HIGH);
        break;
    }
  }

  // Yield 1 ms to Zephyr scheduler so Arduino_RouterBridge RPCs are never starved
  delay(1);
}
