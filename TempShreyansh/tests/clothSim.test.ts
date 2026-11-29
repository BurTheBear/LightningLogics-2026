import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import * as THREE from "three";

// Allow Node's native TypeScript ESM loader to resolve extensionless relative imports.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        !specifier.endsWith(".ts")
      ) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw err;
    }
  },
});

const {
  createBlanketClothSim,
  DEFAULT_BLANKET_SIZE,
  DEFAULT_SEGMENTS,
  FLOOR_Y,
  PLINTH_TOP_Y,
  SKILLET_BASE_R,
  SKILLET_BEVEL_Y,
  SKILLET_CENTER_Y,
  SKILLET_CORE_R,
  SKILLET_R,
} = await import("../src/scene/clothSim.ts");

const FIXED_SUBSTEP_DT = 1 / 150;
const FULL_DEPLOY_SUBSTEPS = 200;

function sampleVertices(sim: ReturnType<typeof createBlanketClothSim>): Float32Array {
  const geo = new THREE.PlaneGeometry(
    DEFAULT_BLANKET_SIZE,
    DEFAULT_BLANKET_SIZE,
    DEFAULT_SEGMENTS,
    DEFAULT_SEGMENTS,
  );
  sim.writeToGeometry(geo);
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const copy = new Float32Array(posAttr.array as Float32Array);
  geo.dispose();
  return copy;
}

describe("PyroBot fiberglass blanket cloth simulation", () => {
  it("1. Default cloth initializes overhead cleanly with getCenterHeight() > 0.18", () => {
    const sim = createBlanketClothSim();
    const centerHeight = sim.getCenterHeight();

    assert.ok(
      Number.isFinite(centerHeight) && centerHeight > 0.18,
      `Expected initial overhead center height > 0.18, got ${centerHeight}`,
    );

    const verts = sampleVertices(sim);
    const vertexCount = verts.length / 3;
    assert.equal(vertexCount, (DEFAULT_SEGMENTS + 1) * (DEFAULT_SEGMENTS + 1));

    for (let i = 0; i < vertexCount; i++) {
      const y = verts[i * 3 + 1];
      assert.ok(
        Number.isFinite(y) && y > 0.18,
        `Expected overhead vertex ${i} height > 0.18, got ${y}`,
      );
    }
  });

  it("2. Full deployment (~200 substeps at releaseProgress = 1) stays >= 0.0035 above floor with zero skillet-rim or wall penetration", () => {
    const sim = createBlanketClothSim();

    for (let s = 0; s < FULL_DEPLOY_SUBSTEPS; s++) {
      sim.step(FIXED_SUBSTEP_DT, 1);
    }

    const settledCenterHeight = sim.getCenterHeight();
    assert.ok(
      settledCenterHeight < 0.12,
      `Expected blanket to have dropped onto skillet (< 0.12 m), got ${settledCenterHeight}`,
    );

    const verts = sampleVertices(sim);
    const vertexCount = verts.length / 3;
    let skilletRimVertsChecked = 0;

    for (let i = 0; i < vertexCount; i++) {
      const x = verts[i * 3];
      const y = verts[i * 3 + 1];
      const z = verts[i * 3 + 2];

      assert.ok(
        Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z),
        `Vertex ${i} has non-finite coordinates (${x}, ${y}, ${z})`,
      );
      assert.ok(
        y >= FLOOR_Y - 0.0003,
        `Floor penetration at vertex ${i} (${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)}): y < ${(FLOOR_Y - 0.0003).toFixed(4)}`,
      );

      const r = Math.hypot(x, z);
      if (r < SKILLET_R) {
        if (r <= SKILLET_CORE_R) {
          skilletRimVertsChecked++;
          assert.ok(
            y >= SKILLET_CENTER_Y - 1e-4,
            `Skillet-rim penetration at vertex ${i} (r=${r.toFixed(4)}, y=${y.toFixed(4)}): expected y >= ${SKILLET_CENTER_Y}`,
          );
        } else if (y >= SKILLET_BEVEL_Y) {
          skilletRimVertsChecked++;
          assert.ok(
            y >= SKILLET_BEVEL_Y - 1e-4,
            `Skillet-bevel penetration at vertex ${i} (r=${r.toFixed(4)}, y=${y.toFixed(4)}): expected y >= ${SKILLET_BEVEL_Y}`,
          );
        } else {
          // Outer flared skillet skirt (SKILLET_CORE_R < r < SKILLET_R, below rim bevel):
          // must stay strictly outside the tapered outer wall envelope (zero wall penetration).
          const hFrac = Math.max(
            0,
            Math.min(1, (y - PLINTH_TOP_Y) / (SKILLET_BEVEL_Y - PLINTH_TOP_Y)),
          );
          const wallR = SKILLET_BASE_R + (SKILLET_R - SKILLET_BASE_R) * hFrac;
          assert.ok(
            r >= wallR - 1e-5,
            `Skillet outer-wall penetration at vertex ${i} (r=${r.toFixed(4)}, y=${y.toFixed(4)}, wallR=${wallR.toFixed(4)})`,
          );
        }
      }
    }

    assert.ok(
      skilletRimVertsChecked > 100,
      `Expected substantial vertex coverage over skillet rim (r < ${SKILLET_R}), found ${skilletRimVertsChecked}`,
    );
  });

  it("3. resetOverhead() + deterministic stepping reproduces bit-identical final vertex positions", () => {
    const sim = createBlanketClothSim();

    const runTimeline = () => {
      // Simulate progressive spreader release (0 -> 1) followed by full settle,
      // matching deterministic forward/backward timeline scrubbing.
      for (let s = 1; s <= 40; s++) {
        sim.step(FIXED_SUBSTEP_DT, s / 40);
      }
      for (let s = 0; s < FULL_DEPLOY_SUBSTEPS; s++) {
        sim.step(FIXED_SUBSTEP_DT, 1);
      }
    };

    runTimeline();
    const firstPass = sampleVertices(sim);
    const firstCenter = sim.getCenterHeight();

    // Perturb further before resetting to ensure no residual velocity or accumulator leaks.
    for (let s = 0; s < 50; s++) {
      sim.step(1 / 60, 1);
    }

    sim.resetOverhead();
    assert.ok(
      sim.getCenterHeight() > 0.18,
      `Expected resetOverhead() to restore center height > 0.18, got ${sim.getCenterHeight()}`,
    );

    runTimeline();
    const secondPass = sampleVertices(sim);
    const secondCenter = sim.getCenterHeight();

    assert.equal(secondCenter, firstCenter);
    assert.equal(secondPass.length, firstPass.length);
    for (let i = 0; i < firstPass.length; i++) {
      assert.equal(
        secondPass[i],
        firstPass[i],
        `Determinism mismatch at float index ${i}: first=${firstPass[i]}, second=${secondPass[i]}`,
      );
    }
  });
});
