import assert from 'node:assert/strict';
import { ExtrudeGeometry, Shape } from 'three';
import { AMBIENT_SCENES } from '../src/components/ambientScenes.js';

const failures = [];
let checks = 0;
const check = (condition, message) => { checks += 1; if (!condition) failures.push(message); };
const geometryFor = fragment => {
  const shape = new Shape();
  fragment.points.forEach(([x, y], index) => index ? shape.lineTo(x, y) : shape.moveTo(x, y));
  shape.closePath();
  const bevel = fragment.bevel ?? .025;
  const geometry = new ExtrudeGeometry(shape, {
    depth: fragment.depth, bevelEnabled: bevel > 0,
    bevelSegments: 1, bevelSize: bevel, bevelThickness: bevel, steps: 1,
  });

  geometry.translate(0, 0, fragment.level);
  return geometry;
};

check(AMBIENT_SCENES.main.length === 1, 'main: one rectangular solid without an added platform or rim');
const outline = AMBIENT_SCENES.main[0].points;
const turns = outline.map((point, index) => {
  const next = outline[(index + 1) % outline.length];
  const after = outline[(index + 2) % outline.length];
  return Math.sign((next[0] - point[0]) * (after[1] - next[1]) - (next[1] - point[1]) * (after[0] - next[0]));
});
check(turns.every(turn => turn === 1), 'main: a convex outline without an inward notch or hook');
check(JSON.stringify(outline) === JSON.stringify([[-11, -5], [14, -5], [14, 8], [-11, 8]]),
  'main: the full rectangle keeps its original bounds, with four straight sides and no cut-out');

const steps = AMBIENT_SCENES.projects;
check(steps.length === 3, 'projects: three separate closed steps, not a merged staircase profile');
check(steps.every(step => !step.plane && step.points.length === 4),
  'projects: every tread and its side walls belong to the same rectangular solid');
check(new Set(steps.map(step => step.parallaxDepth)).size === 3,
  'projects: each step has a different parallax depth');
const stepBounds = steps.map(step => {
  const geometry = geometryFor(step);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox.clone();
  geometry.dispose();
  return bounds;
});
for (let index = 1; index < stepBounds.length; index++) {
  const lower = stepBounds[index - 1];
  const upper = stepBounds[index];
  check(lower.max.z - upper.min.z >= .15,
    `projects: step ${index} has a hidden skirt embedded below the supporting tread`);
  check(upper.max.z - lower.max.z >= .5,
    `projects: step ${index} keeps its visible riser, not a flattened surface`);
  const rise = upper.max.z - lower.max.z;
  const run = upper.min.x - lower.min.x;
  check(rise / run >= .45 && rise / run <= .8,
    `projects: step ${index} reads as a stair at rest, not a broad panel with a thin seam`);
  check(upper.min.x - lower.min.x >= .59 && lower.max.x - upper.max.x >= .59,
    `projects: step ${index} has hidden overlap along the direction of independent sliding`);
  check(Math.abs(upper.min.y - lower.min.y) < .00001 && Math.abs(upper.max.y - lower.max.y) < .00001,
    `projects: step ${index} shares the flight width, without a framing ledge around its sides`);
}
check(stepBounds[0].max.x - stepBounds[0].min.x <= 10,
  'projects: the flight fits the composition instead of cropping into huge disconnected-looking panels');

for (const [name, fragment] of [
  ['main', AMBIENT_SCENES.main[0]], ...steps.map((step, index) => [`projects step ${index}`, step]),
]) {
  const geometry = geometryFor(fragment);
  const positions = geometry.getAttribute('position');
  const edges = new Map();
  const key = index => [positions.getX(index), positions.getY(index), positions.getZ(index)]
    .map(value => Math.round(value * 100000)).join(',');
  for (let index = 0; index < positions.count; index += 3) {
    const keys = [key(index), key(index + 1), key(index + 2)];
    for (let side = 0; side < 3; side++) {
      const edge = [keys[side], keys[(side + 1) % 3]].sort().join('|');
      edges.set(edge, (edges.get(edge) || 0) + 1);
    }
  }
  check([...edges.values()].every(count => count === 2), `${name}: no open triangle edges that could expose a crack`);
  geometry.dispose();
}
console.log(`Ambient rectangle and staircase: ${checks - failures.length}/${checks} passed`);
assert.deepEqual(failures, []);
