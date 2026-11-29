# PyroBot — facts from the demo video and README

Sources: `PyroBot_Demo_2026.mp4` (30-second demo video by Shreyansh, in the
presentation folder) and the repository README.

## What PyroBot is

- PyroBot ("Pyro" for short) is a small 4WD safety rover for restaurant kitchens.
- It is built for **small kitchen fires only**, like a pan flare-up at a stove or grill.
  Small pan fires escalate fast, which is the problem it targets.
- It does **not** detect or clean up spills.
- It is a hackathon **prototype** by team LightningLogics for the Gaicom AI Hackathon 2026
  (theme: AI for Local Businesses). It is **not** a substitute for certified fire-safety
  equipment (extinguishers, suppression systems) or emergency procedures.

## Hardware

- Base: a modified Freenove 4WD car kit.
- Brain: a Qualcomm-based Arduino UNO Q.
- Camera: an on-board camera with a direct local feed.
- A distance sensor is mounted on the front.
- Arm: a 3D-printed, servo-driven arm holding a 14 x 14 inch fire blanket.
- Physical manual stop: a red button on the robot's deck gives an instant hard cutoff.

## How it detects fire

- An AI model runs **locally on the Arduino UNO Q** and spots flames in the camera feed.
- Everything happens on-board, so there is zero cloud delay and no internet is needed to detect a fire.
- (In the demo video, the detection overlay is a simulated demo.)

## What happens when it finds a fire

1. **Detect:** Pyro spots flames on-board.
2. **Halt safely:** it stops at a safe standoff distance with its arm retracted.
3. **Alert the crew:** the companion web app shows an alert, for example
   "Grill · Small fire detected — Deploy 14x14" fire blanket?" with **Dismiss** and **Confirm** buttons.
4. **Wait for a person:** Pyro **never acts until a person taps Confirm.**
5. **Deploy:** after confirmation, the servo arm swings the fire blanket over the fire
   to cut off its oxygen. A manual stop is always available.
6. **Log and reset:** the event goes into the fire log, and the blanket must be reset afterward.

## Why a fire blanket and not water

- **Never put water on a grease fire.** Water makes burning grease splatter and spread.
- A fire blanket smothers the fire by cutting off oxygen, which is safe for grease fires.

## The companion web app

The web app ("Kitchen Safety Assistant") has roles:

- **Supervisor (admin access):** manages station zones, the confirm policy, and the fire log.
- **Line chefs (line access):** get station fire alerts and can confirm with one tap.

It also includes:

- An **AI assistant** you can ask things like "Is the kitchen clear?" It reports station status,
  e.g. "All stations clear. Small grill fire resolved with the 14x14" fire blanket after the supervisor confirmed."
- A **fire log**: each incident shows the station (e.g. Grill Station — Small Fire),
  who confirmed it, what suppression was used (14x14" fire blanket), and any action
  needed (e.g. "Reset fire blanket"). Other stations like Fryers and Saute show as clear.
- Quick actions: review station zones, open the fire incident log, and a blanket reset checklist.
- Website: pyrobot-six.vercel.app

## Team

LightningLogics: Vivan, Shreyansh, Atharv, Pranav, Abhi.

| Part | Owner |
|---|---|
| Hardware | Vivan, Shreyansh |
| AI vision | Atharv |
| Web app | Pranav |
| Presentation | Abhi |
| AI assistant | Abhi |

## Safety rules the assistant must follow

- If a fire is large, spreading, or not on a single pan/small area, tell people to
  get out and call emergency services (911 in the US) right away. PyroBot is only for small fires.
- Never suggest water on a grease fire.
- Never suggest PyroBot replaces extinguishers, sprinklers, or hood suppression systems.
- PyroBot only deploys the blanket after a person confirms; the red button is the manual stop.
