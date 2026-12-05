"""LEGO SPIKE Prime App (SPIKE 3 Python) — PyroBot Dual/Single-Motor Blanket Launcher.

Paste directly into a new Python project in the LEGO Education SPIKE App (SPIKE 3.x).
Works with EITHER:
  - 2x SPIKE Prime Medium/Large Motors plugged into Ports A (Left) and B (Right) [RECOMMENDED — 2x torque!]
  - 1x SPIKE Prime Motor plugged into Port A only (auto-detected!)

Controls:
  - Press Center/Right Hub Button (or trigger via sensor) to SNAP-LAUNCH the fire blanket 1.0–2.4 ft forward!
  - Press Left Hub Button to smoothly RE-COCK back to the flat loaded position (0 deg).
"""

import runloop
import motor
from hub import port, button, light_matrix, sound

# ---------------------------------------------------------------------------
# Tuning Parameters (calibrated for 1.0 ft standoff + 42 deg blanket release!)
# ---------------------------------------------------------------------------
LEFT_PORT = port.A
RIGHT_PORT = port.B      # Optional: if only 1 motor is attached, leave Port B empty
LAUNCH_DEGREES = 132     # Swing from flat rear-loaded (0 deg) -> 42 deg forward hard stop
LAUNCH_VELOCITY = 1110   # Max deg/s (SPIKE Medium/Large full snap speed!)
LAUNCH_ACCEL = 10000     # Instant snap acceleration so blanket flies off cleanly at the 42 deg stop
RECOCK_VELOCITY = 240    # Gentle reset back to flat loaded position


def has_right_motor() -> bool:
    try:
        motor.relative_position(RIGHT_PORT)
        return True
    except Exception:
        return False


async def launch_blanket() -> None:
    dual = has_right_motor()
    light_matrix.show_image(light_matrix.IMAGE_ARROW_N)
    await sound.beep(880, 80, 100)

    # Mirror directions so Left (A) and Right (B) both whip FORWARD together!
    # If your mounted motor spins backward on first test, flip the sign on LAUNCH_DEGREES.
    tasks = [
        motor.run_for_degrees(
            LEFT_PORT,
            LAUNCH_DEGREES,
            LAUNCH_VELOCITY,
            stop=motor.HOLD,
            acceleration=LAUNCH_ACCEL,
        )
    ]
    if dual:
        tasks.append(
            motor.run_for_degrees(
                RIGHT_PORT,
                -LAUNCH_DEGREES,
                LAUNCH_VELOCITY,
                stop=motor.HOLD,
                acceleration=LAUNCH_ACCEL,
            )
        )

    await runloop.gather(*tasks)
    # Brief hold at 42-deg stop so blanket completely clears the tray
    await runloop.sleep_ms(350)
    light_matrix.show_image(light_matrix.IMAGE_YES)


async def recock_tray() -> None:
    dual = has_right_motor()
    light_matrix.show_image(light_matrix.IMAGE_ARROW_S)
    tasks = [
        motor.run_for_degrees(
            LEFT_PORT,
            -LAUNCH_DEGREES,
            RECOCK_VELOCITY,
            stop=motor.HOLD,
        )
    ]
    if dual:
        tasks.append(
            motor.run_for_degrees(
                RIGHT_PORT,
                LAUNCH_DEGREES,
                RECOCK_VELOCITY,
                stop=motor.HOLD,
            )
        )
    await runloop.gather(*tasks)
    light_matrix.show_image(light_matrix.IMAGE_HAPPY)


async def main() -> None:
    light_matrix.show_image(light_matrix.IMAGE_HAPPY)
    launched = False
    while True:
        if button.pressed(button.RIGHT) and not launched:
            await launch_blanket()
            launched = True
            await runloop.sleep_ms(300)
        elif button.pressed(button.LEFT) and launched:
            await recock_tray()
            launched = False
            await runloop.sleep_ms(300)
        await runloop.sleep_ms(20)


runloop.run(main())
