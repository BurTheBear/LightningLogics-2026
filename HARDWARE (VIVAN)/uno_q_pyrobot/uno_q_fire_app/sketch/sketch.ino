/*
 * PyroBot Fire Vision — Arduino UNO Q STM32U585 Real-Time Motion & Safety Sketch
 *
 * Board: Arduino UNO Q (STM32U585 MCU via arduino:zephyr + Arduino_RouterBridge)
 * Receives differential drive, 180-deg single-servo blanket arm, alert state,
 * and E-STOP commands from the on-board Linux MPU (python/main.py).
 *
 * Pinout (matches LightningLogics-2026 Freenove 4WD / PyroBot wiring):
 *   D2  : Physical E-STOP button (active-LOW, INPUT_PULLUP, hardware ISR)
 *   D3  : 14"x14" fire-blanket single-servo arm PWM (0 deg stowed -> 180 deg deployed)
 *   D4  : Dual H-Bridge STBY enable
 *   D5  : Left motor PWM  | D7: Left IN1  | D8: Left IN2
 *   D6  : Right motor PWM | D9: Right IN1 | D10: Right IN2
 *   D11/D12/D13 : RGB status LEDs (plus LED_BUILTIN active-LOW indicator)
 *   A0  : Piezo alarm buzzer
 *
 * Safety invariants (HARDWARE (VIVAN)/ROBOT-LINK.md):
 *   - 650 ms dead-man motor watchdog halts wheels if MPU updates stop.
 *   - Physical E-STOP button or RPC trigger_estop() cuts motor & servo power immediately.
 *   - No water suppression — dry fire-blanket arm only.
 */

#include <Arduino.h>
#include <Arduino_RouterBridge.h>

static constexpr uint8_t PIN_ESTOP_BTN     = 2;
static constexpr uint8_t PIN_BLANKET_SERVO = 3;
static constexpr uint8_t PIN_MOTOR_STBY    = 4;
static constexpr uint8_t PIN_MOTOR_L_PWM   = 5;
static constexpr uint8_t PIN_MOTOR_R_PWM   = 6;
static constexpr uint8_t PIN_MOTOR_L_IN1   = 7;
static constexpr uint8_t PIN_MOTOR_L_IN2   = 8;
static constexpr uint8_t PIN_MOTOR_R_IN1   = 9;
static constexpr uint8_t PIN_MOTOR_R_IN2   = 10;
static constexpr uint8_t PIN_LED_R         = 11;
static constexpr uint8_t PIN_LED_G         = 12;
static constexpr uint8_t PIN_LED_B         = 13;
static constexpr uint8_t PIN_BUZZER        = A0;
static constexpr uint8_t PIN_BATTERY_ADC   = A1; // Optional 2S 18650 3:1 voltage divider (6.0V..8.4V -> 2.0V..2.8V)

static constexpr unsigned long DEADMAN_WATCHDOG_MS = 650UL;
static constexpr unsigned long SERVO_PERIOD_US     = 20000UL;
static constexpr unsigned long SERVO_HOLD_MS       = 900UL;

// Alert state codes shared with python/main.py
static constexpr int ALERT_CLEAR         = 0;
static constexpr int ALERT_CANDLE_SAFE   = 1;
static constexpr int ALERT_FIRE_TRACKING = 2;
static constexpr int ALERT_DEPLOYING     = 3;
static constexpr int ALERT_PERSON_HOLD   = 4;
static constexpr int ALERT_ESTOP         = 5;

volatile bool g_estopLatched = false;
int g_leftPct                = 0;
int g_rightPct               = 0;
int g_armAngleDeg            = 0;
int g_alertState             = ALERT_CLEAR;
bool g_servoActive           = false;

unsigned long g_lastDriveMs      = 0;
unsigned long g_servoActiveUntil = 0;
unsigned long g_lastServoPulseUs = 0;
unsigned long g_lastBlinkMs      = 0;
bool g_blinkPhase                = false;

static void cutMotorsNow() {
  analogWrite(PIN_MOTOR_L_PWM, 0);
  analogWrite(PIN_MOTOR_R_PWM, 0);
  digitalWrite(PIN_MOTOR_L_IN1, LOW);
  digitalWrite(PIN_MOTOR_L_IN2, LOW);
  digitalWrite(PIN_MOTOR_R_IN1, LOW);
  digitalWrite(PIN_MOTOR_R_IN2, LOW);
  digitalWrite(PIN_MOTOR_STBY, LOW);
  g_leftPct  = 0;
  g_rightPct = 0;
}

static void cutServoNow() {
  g_servoActive = false;
  digitalWrite(PIN_BLANKET_SERVO, LOW);
}

static void driveMotorChannel(uint8_t pwmPin, uint8_t in1, uint8_t in2, int pct) {
  if (pct > 100) pct = 100;
  if (pct < -100) pct = -100;
  if (pct == 0) {
    digitalWrite(in1, LOW);
    digitalWrite(in2, LOW);
    analogWrite(pwmPin, 0);
    return;
  }
  if (pct > 0) {
    digitalWrite(in1, HIGH);
    digitalWrite(in2, LOW);
  } else {
    digitalWrite(in1, LOW);
    digitalWrite(in2, HIGH);
  }
  int duty = (abs(pct) * 255) / 100;
  analogWrite(pwmPin, duty);
}

static void setRgb(bool r, bool g, bool b) {
  digitalWrite(PIN_LED_R, r ? HIGH : LOW);
  digitalWrite(PIN_LED_G, g ? HIGH : LOW);
  digitalWrite(PIN_LED_B, b ? HIGH : LOW);
}

void isrPhysicalEstop() {
  g_estopLatched = true;
  g_alertState   = ALERT_ESTOP;
  digitalWrite(PIN_MOTOR_STBY, LOW);
  digitalWrite(PIN_MOTOR_L_IN1, LOW);
  digitalWrite(PIN_MOTOR_L_IN2, LOW);
  digitalWrite(PIN_MOTOR_R_IN1, LOW);
  digitalWrite(PIN_MOTOR_R_IN2, LOW);
  analogWrite(PIN_MOTOR_L_PWM, 0);
  analogWrite(PIN_MOTOR_R_PWM, 0);
  g_servoActive = false;
  digitalWrite(PIN_BLANKET_SERVO, LOW);
}

// --- RPC Handlers exposed to UNO Q Linux MPU via Arduino_RouterBridge ---

bool set_drive(int leftPct, int rightPct) {
  if (g_estopLatched || digitalRead(PIN_ESTOP_BTN) == LOW) {
    g_estopLatched = true;
    g_alertState   = ALERT_ESTOP;
    cutMotorsNow();
    cutServoNow();
    return false;
  }
  if (leftPct > 100) leftPct = 100;
  if (leftPct < -100) leftPct = -100;
  if (rightPct > 100) rightPct = 100;
  if (rightPct < -100) rightPct = -100;

  g_leftPct     = leftPct;
  g_rightPct    = rightPct;
  g_lastDriveMs = millis();

  if (leftPct == 0 && rightPct == 0) {
    cutMotorsNow();
    return true;
  }
  digitalWrite(PIN_MOTOR_STBY, HIGH);
  driveMotorChannel(PIN_MOTOR_L_PWM, PIN_MOTOR_L_IN1, PIN_MOTOR_L_IN2, leftPct);
  driveMotorChannel(PIN_MOTOR_R_PWM, PIN_MOTOR_R_IN1, PIN_MOTOR_R_IN2, rightPct);
  return true;
}

bool set_arm(int angleDeg) {
  if (g_estopLatched || digitalRead(PIN_ESTOP_BTN) == LOW) {
    g_estopLatched = true;
    g_alertState   = ALERT_ESTOP;
    cutMotorsNow();
    cutServoNow();
    return false;
  }
  if (angleDeg < 0) angleDeg = 0;
  if (angleDeg > 180) angleDeg = 180;

  g_armAngleDeg      = angleDeg;
  g_servoActive      = true;
  g_servoActiveUntil = millis() + SERVO_HOLD_MS;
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
  if (digitalRead(PIN_ESTOP_BTN) == LOW) {
    g_estopLatched = true;
    return false;
  }
  g_estopLatched = false;
  g_alertState   = ALERT_CLEAR;
  return true;
}

bool get_estop() {
  if (digitalRead(PIN_ESTOP_BTN) == LOW) {
    g_estopLatched = true;
  }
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
  // 10-bit ADC (0..1023) @ 3.3V ref with 3:1 external voltage divider -> pack mV
  long pinMv = (avg * 3300L) / 1023L;
  long packMv = pinMv * 3L;
  // Reject floating/unconnected pin readings outside sane 2S Li-ion range (4.5V..9.5V)
  if (packMv < 4500L || packMv > 9500L) {
    return -1;
  }
  return static_cast<int>(packMv);
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH); // Active-LOW on UNO Q (HIGH = off)

  pinMode(PIN_ESTOP_BTN, INPUT_PULLUP);
  pinMode(PIN_BLANKET_SERVO, OUTPUT);
  digitalWrite(PIN_BLANKET_SERVO, LOW);

  pinMode(PIN_MOTOR_STBY, OUTPUT);
  pinMode(PIN_MOTOR_L_PWM, OUTPUT);
  pinMode(PIN_MOTOR_R_PWM, OUTPUT);
  pinMode(PIN_MOTOR_L_IN1, OUTPUT);
  pinMode(PIN_MOTOR_L_IN2, OUTPUT);
  pinMode(PIN_MOTOR_R_IN1, OUTPUT);
  pinMode(PIN_MOTOR_R_IN2, OUTPUT);
  cutMotorsNow();

  pinMode(PIN_LED_R, OUTPUT);
  pinMode(PIN_LED_G, OUTPUT);
  pinMode(PIN_LED_B, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, LOW);
  setRgb(false, true, false);

  attachInterrupt(digitalPinToInterrupt(PIN_ESTOP_BTN), isrPhysicalEstop, FALLING);

  Bridge.begin();
  Bridge.provide("set_drive", set_drive);
  Bridge.provide("set_arm", set_arm);
  Bridge.provide("set_alert", set_alert);
  Bridge.provide("trigger_estop", trigger_estop);
  Bridge.provide("clear_estop", clear_estop);
  Bridge.provide("get_estop", get_estop);
  Bridge.provide("get_arm_angle", get_arm_angle);
  Bridge.provide("get_battery_mv", get_battery_mv);
}

void loop() {
  unsigned long nowMs = millis();
  unsigned long nowUs = micros();

  // 1. Hardware E-STOP poll backup
  if (digitalRead(PIN_ESTOP_BTN) == LOW) {
    g_estopLatched = true;
    g_alertState   = ALERT_ESTOP;
    cutMotorsNow();
    cutServoNow();
  }

  // 2. 650 ms dead-man motor watchdog
  if ((g_leftPct != 0 || g_rightPct != 0) && (nowMs - g_lastDriveMs > DEADMAN_WATCHDOG_MS)) {
    cutMotorsNow();
  }

  // 3. 50 Hz servo pulse generation while blanket arm is positioning
  if (g_servoActive && !g_estopLatched) {
    if ((long)(nowMs - g_servoActiveUntil) >= 0) {
      cutServoNow();
    } else if (nowUs - g_lastServoPulseUs >= SERVO_PERIOD_US) {
      g_lastServoPulseUs = nowUs;
      unsigned long pulseUs = 500UL + (static_cast<unsigned long>(g_armAngleDeg) * 2000UL) / 180UL;
      digitalWrite(PIN_BLANKET_SERVO, HIGH);
      delayMicroseconds(pulseUs);
      digitalWrite(PIN_BLANKET_SERVO, LOW);
    }
  }

  // 4. Status LEDs & buzzer feedback (non-blocking 250 ms heartbeat)
  if (nowMs - g_lastBlinkMs >= 250UL) {
    g_lastBlinkMs = nowMs;
    g_blinkPhase  = !g_blinkPhase;

    switch (g_alertState) {
      case ALERT_ESTOP:
        setRgb(g_blinkPhase, false, false);
        digitalWrite(LED_BUILTIN, g_blinkPhase ? LOW : HIGH);
        digitalWrite(PIN_BUZZER, LOW);
        break;
      case ALERT_FIRE_TRACKING:
      case ALERT_DEPLOYING:
        setRgb(true, g_blinkPhase, false);
        digitalWrite(LED_BUILTIN, LOW); // Solid ON when fire active
        digitalWrite(PIN_BUZZER, g_blinkPhase ? HIGH : LOW);
        break;
      case ALERT_PERSON_HOLD:
        setRgb(false, false, g_blinkPhase);
        digitalWrite(LED_BUILTIN, g_blinkPhase ? LOW : HIGH);
        digitalWrite(PIN_BUZZER, LOW);
        break;
      case ALERT_CANDLE_SAFE:
        setRgb(true, true, false);
        digitalWrite(LED_BUILTIN, HIGH);
        digitalWrite(PIN_BUZZER, LOW);
        break;
      default:
        setRgb(false, true, false);
        digitalWrite(LED_BUILTIN, HIGH);
        digitalWrite(PIN_BUZZER, LOW);
        break;
    }
  }
}
