import assert from "node:assert/strict";
import { test } from "node:test";
import { projectTilt } from "./motion.mjs";

test("device tilt follows portrait and landscape axes and stays within the visual range", () => {
  const portrait = projectTilt(0, 10, 0);
  assert.equal(portrait.x, 3.2);
  assert.equal(portrait.y, 0);
  const landscape = projectTilt(0, 10, 90);
  assert.ok(Math.abs(landscape.x) < 0.0001);
  assert.equal(landscape.y, -3.2);
  assert.deepEqual(projectTilt(90, -80, 0), { x: -8, y: 8 });
});
