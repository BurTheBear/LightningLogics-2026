import type { AssemblyGuide, Mechanism, PartRole } from '@lab/schema';
import type { FabPlan } from '@lab/sim';

/**
 * Deterministic assembly order from the part list (used when no AI is available and there is no
 * recorded example for this design). Ordered so nothing gets trapped and stored energy goes on last.
 */
export function assemblyByRule(mech: Mechanism, plan: FabPlan, hasSchematic: boolean): AssemblyGuide {
  const parts = mech.bodies.flatMap((b) => b.parts);
  const ids = (...roles: PartRole[]) => parts.filter((p) => roles.includes(p.role)).map((p) => p.id);
  const split = [...new Set(plan.plates.flatMap((p) => p.items).filter((i) => i.segment).map((i) => i.partId))];
  const energy = mech.elements.filter((e) => e.kind === 'spring' || e.kind === 'torsion' || e.kind === 'cord' || e.kind === 'piston');
  const steps: AssemblyGuide['steps'] = [];
  steps.push({
    title: 'Print and prepare',
    text: `Print ${plan.plates.length} plate${plan.plates.length === 1 ? '' : 's'}. Remove brims and supports, and test-fit every hole with an M3 bolt.${split.length ? ` ${split.length} part${split.length > 1 ? 's were' : ' was'} split to fit the bed: bolt and glue the pieces with the splice plates now, on a flat surface, and let the glue cure.` : ''}`,
    partIds: split,
    tools: ['flush cutters', 'deburring tool', 'CA glue', '2.5 mm hex key'],
    caution: null,
  });
  steps.push({ title: 'Chassis and wheels', text: 'Fit the wheels to the deck and check the car rolls straight on the floor.', partIds: [...ids('chassis', 'wheel')], tools: ['2.5 mm hex key'], caution: null });
  const elec = ids('electronics');
  steps.push({
    title: 'Electronics (battery disconnected)',
    text: hasSchematic
      ? 'Mount the controller, motor driver, regulator and IMU. Wire exactly as the revised schematic (Schematic tab); keep the servo on its own regulated rail. Upload the generated sketch over USB, then send PING and check telemetry before connecting the battery.'
      : 'Mount and wire the electronics, then upload the generated sketch and check telemetry over USB before connecting the battery.',
    partIds: elec,
    tools: ['soldering iron', 'multimeter', 'USB cable'],
    caution: 'Do not connect the battery until you have checked for shorts between VBAT and GND with a multimeter.',
  });
  const towers = ids('tower', 'bracket').filter((id) => !elec.includes(id));
  if (towers.length) steps.push({ title: 'Towers and brackets', text: 'Bolt the pivot towers to the deck. Check they are square to the deck before tightening.', partIds: towers, tools: ['2.5 mm hex key', 'square'], caution: null });
  const arm = ids('arm', 'flywheel', 'cam', 'counterweight');
  if (arm.length) steps.push({ title: 'Arm on the pivot', text: 'Press the bearings into the hub, slide the pivot bolt through tower, hub and tower, and tighten until there is no play but the arm still swings freely.', partIds: arm, tools: ['4 mm hex key', 'vice or clamp'], caution: null });
  const stop = ids('stop');
  if (stop.length) steps.push({ title: 'Arm stop', text: 'Fit the compliant stop pad where the arm lands. Swing the arm by hand to check it meets the pad squarely.', partIds: stop, tools: ['2.5 mm hex key'], caution: null });
  const holder = ids('tray', 'hook', 'piston');
  if (holder.length) steps.push({ title: 'Payload holder', text: 'Mount the tray or hook to the end of the arm. Nothing should rub when the arm swings through its full arc.', partIds: holder, tools: ['2.5 mm hex key'], caution: null });
  steps.push({
    title: 'Latch and limit switch',
    text: 'Fit the latch pin and servo. With the arm UNCOCKED, use "SERVO <deg>" from the Hardware link to find the hold and release angles and enter them in the Control code tab. The arm-cocked switch must click closed when the arm is latched.',
    partIds: parts.filter((p) => /latch|servo/i.test(p.id)).map((p) => p.id),
    tools: ['USB cable', 'small screwdriver'],
    caution: null,
  });
  if (energy.length)
    steps.push({
      title: 'Energy storage — last',
      text: `Fit the ${energy.map((e) => e.label).join(', ')} only after everything else is checked. Cock the arm by hand and engage the latch.`,
      partIds: [...new Set(parts.filter((p) => /band|spring|post/i.test(p.id)).map((p) => p.id))],
      tools: ['gloves', 'safety glasses'],
      caution: 'Stored energy. Always transport, adjust and store the robot uncocked. Never put your hand in the arm’s arc while it is latched.',
    });
  steps.push({ title: 'Load the payload and test', text: 'Fold the payload into the holder, place the robot at the start mark, ARM from the Hardware link and stand clear. Film the launch from the side at 120 fps with the floor marks in view — that footage goes back into Capture.', partIds: ids('payload'), tools: ['phone on a tripod'], caution: 'Clear 4 m in front of the robot before arming.' });
  return { title: 'Assembly guide (generated from the part list)', steps };
}
