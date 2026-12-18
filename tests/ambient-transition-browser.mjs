import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { launchFirefox } from './firefox.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
// Drive the real renderer with a deterministic clock, not synthetic GPU output.
const harness = `
import { Mesh, Vector3 } from 'three';
import { createAmbientRenderer } from '/src/components/ambientRenderer.js';
import { AMBIENT_SCENES } from '/src/components/ambientScenes.js';
const callbacks = new Map();
let id = 0;
let time = 0;
let records = [];
let composites = [];
const worldHistory = [];
window.worldHistory = worldHistory;
const views = new Map();
const stairMeshes = new Map();
let stairCamera;
window.requestAnimationFrame = callback => { callbacks.set(++id, callback); return id; };
window.cancelAnimationFrame = handle => callbacks.delete(handle);
performance.now = () => time;
Mesh.prototype.onBeforeRender = function (renderer, scene, camera, geometry, material) {
  if (geometry.type !== 'ExtrudeGeometry') {
    composites.push({ x: this.position.x, opacity: material.opacity, texture: material.map?.uuid, projectionX: camera.projectionMatrix.elements[12] });
    return;
  }
  const root = this.parent.parent;
  if (scene.children.indexOf(root) === 1) {
    stairMeshes.set(root.children.indexOf(this.parent), this);
    stairCamera = camera;
  }
  records.push({ scene: scene.children.indexOf(root), x: root.position.x, y: root.position.y,
    scale: root.scale.x, opacity: material.opacity, transparent: material.transparent,
    depthWrite: material.depthWrite, layers: root.children.length,
    layerX: this.parent.position.x,
    normalOffset: new Vector3(0, 0, 1).applyEuler(this.parent.rotation).dot(this.parent.position),

    normalBias: scene.children.find(child => child.isDirectionalLight && child.castShadow)?.shadow.normalBias,
    projectionX: camera.projectionMatrix.elements[12] });
  worldHistory.push(records.at(-1));
};
const canvas = document.querySelector('canvas');
const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true });
const ambient = createAmbientRenderer(canvas, gl);
const readPixels = () => {
  const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  return pixels;
};
window.readRisers = () => {
  const samples = [];
  if (stairMeshes.size !== 3 || !stairCamera) return samples;
  for (const index of [1, 2]) {
    const stairMesh = stairMeshes.get(index);
    const step = AMBIENT_SCENES.projects[index];
    const lower = AMBIENT_SCENES.projects[index - 1];
    const bottom = lower.level + lower.depth - step.level;
    const xs = step.points.map(point => point[0]);
    const ys = step.points.map(point => point[1]);
    for (let y = Math.min(...ys) + .5; y < Math.max(...ys) - .5; y += 1) for (const fraction of [.25, .5, .75]) {
      const point = new Vector3(Math.min(...xs), y, bottom + (step.depth - bottom) * fraction)
        .applyMatrix4(stairMesh.matrixWorld).project(stairCamera);
      const x = Math.floor((point.x + 1) / 2 * gl.drawingBufferWidth);
      const screenY = Math.floor((point.y + 1) / 2 * gl.drawingBufferHeight);
      if (x < 2 || x >= gl.drawingBufferWidth - 2 || screenY < 2 || screenY >= gl.drawingBufferHeight - 2) continue;
      const pixel = new Uint8Array(4);
      gl.readPixels(x, screenY, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      samples.push({ riser: index, pixel: [...pixel], contrast: Math.abs(pixel[0] - 24) + Math.abs(pixel[1] - 25) + Math.abs(pixel[2] - 27) });
    }
  }
  return samples;
};
window.stepSupport = () => {
  if (stairMeshes.size !== 3) return { count: stairMeshes.size, supported: false, spread: 0, aligned: false };
  const meshes = [...stairMeshes.entries()].sort(([a], [b]) => a - b).map(([, mesh]) => mesh);
  let supported = true;
  let aligned = true;
  for (const index of [1, 2]) {
    const lower = meshes[index - 1];
    const upper = meshes[index];
    lower.geometry.computeBoundingBox();
    upper.geometry.computeBoundingBox();
    const a = lower.geometry.boundingBox;
    const b = upper.geometry.boundingBox;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) {
      const corner = lower.worldToLocal(upper.localToWorld(new Vector3(x, y, b.min.z)));
      supported &&= corner.x > a.min.x + .05 && corner.x < a.max.x - .05 &&
        corner.y >= a.min.y - .00001 && corner.y <= a.max.y + .00001 &&
        corner.z > a.min.z && corner.z < a.max.z - .15;
      aligned &&= Math.abs(corner.y - y) < .00001;
    }
  }
  const xs = meshes.map(mesh => mesh.parent.position.x);
  return { count: meshes.length, supported, aligned, spread: (Math.max(...xs) - Math.min(...xs)) * innerHeight / 16 };
};
window.saveView = name => views.set(name, readPixels());
window.fadeError = () => {
  const actual = readPixels();
  const from = views.get('main');
  const to = views.get('projects');
  let error = 0;
  for (let index = 0; index < actual.length; index += 4) {
    for (let channel = 0; channel < 3; channel++) {
      error += Math.abs(actual[index + channel] - (from[index + channel] + to[index + channel]) / 2);
    }
  }
  return error / (actual.length / 4 * 3);
};
window.step = elapsed => {
  time += elapsed;
  records = [];
  composites = [];
  const pending = [...callbacks.values()];
  callbacks.clear();
  for (const callback of pending) callback(time);
  return { records, composites, pending: callbacks.size };
};
window.updateScene = (destination, animate = true, theme = 'dark') => ambient.update(theme, false, destination, animate);
window.sample = () => {
  const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
  gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let signature = 0;
  for (let index = 0; index < pixels.length; index += 64) signature = (signature * 31 + pixels[index]) | 0;
  return signature;
};
window.diffFromPrevious = (() => {
  let previous;
  return () => {
    const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let difference = 0;
    if (previous) for (let i = 0; i < pixels.length; i += 4) difference += Math.abs(pixels[i] - previous[i]);
    previous = pixels;
    return difference;
  };
})();
window.ambient = ambient;
window.harnessReady = true;
`;
const server = await createServer({ root, configFile: false, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{ name: 'ambient-transition-test',
    resolveId(id) { if (id === '/ambient-test.js') return '\0ambient-test'; },
    load(id) { if (id === '\0ambient-test') return harness; },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url !== '/ambient-test') return next();
        response.setHeader('Content-Type', 'text/html');
        response.end('<!DOCTYPE html><html><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{display:block;width:100%;height:100%}</style><canvas></canvas><script type="module" src="/ambient-test.js"></script></html>');
      });
    },
  }],
});
await server.listen();
const browser = await launchFirefox();
const failures = [];
let checks = 0;
const check = (condition, message) => { checks += 1; if (!condition) failures.push(message); };
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    page.on('pageerror', error => failures.push(error.message));

    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/ambient-test`);
    await page.waitForFunction(() => window.harnessReady);
    const initial = await page.evaluate(() => { updateScene('main'); return step(16); });
    const baseX = initial.records[0].x;
    const baseY = initial.records[0].y;
    const signatures = [await page.evaluate(() => sample())];
    await page.evaluate(() => {
      saveView('main');
      updateScene('projects', false);
      step(16);
      saveView('projects');
      updateScene('main', false);
      step(16);
    });
    await page.evaluate(() => updateScene('projects'));
    const frames = [];
    for (const elapsed of [16, 104, 180, 180, 80, 20, 20]) {
      frames.push(await page.evaluate(elapsed => {
        const frame = step(elapsed);
        return { ...frame, diff: diffFromPrevious(), fadeError: fadeError() };
      }, elapsed));
    }
    const geometry = await page.evaluate(() => worldHistory);


    check(geometry.every(record => record.normalBias === 0),
      `${viewport.width}px: joined surfaces keep contact shadows attached, without normal-offset light leaks`);
    check(geometry.every(record => !record.transparent && record.depthWrite && record.opacity === 1),
      `${viewport.width}px: all stair layers write depth and are opaque throughout the transition`);
    check(geometry.every(record => record.x === baseX && record.y === baseY && record.scale === 1),
      `${viewport.width}px: transitions never scale, lower or fade the actual geometry`);
    const incoming = geometry.filter(record => record.scene === 1);
    const outgoing = geometry.filter(record => record.scene === 0);
    check(incoming.length > 0 && incoming.every(record => record.projectionX === 0),
      `${viewport.width}px: incoming scene dissolves without any sideways motion`);
    check(outgoing.length > 0 && outgoing.every(record => record.projectionX === 0),
      `${viewport.width}px: outgoing scene stays fixed during the fade`);
    check(frames[2].composites.length > 0 && frames[2].composites.every(record => record.x === 0 && record.projectionX === 0),
      `${viewport.width}px: compositing never translates the finished image`);
    check(incoming.length > 0 && incoming.every(record => record.layers === 3),
      `${viewport.width}px: all three independent steps stay complete throughout the fade`);
    check(frames[2].fadeError < .8,
      `${viewport.width}px: midpoint is a crossfade of complete opaque scenes, including all steps and shadows (${frames[2].fadeError})`);
    check(frames[5].diff <= frames[4].diff * .8 + 500 && frames[6].diff <= frames[5].diff + 500,
      `${viewport.width}px: final frames settle without a late geometry/depth pop (${frames.slice(4).map(frame => frame.diff)})`);
    await page.evaluate(() => step(1000));
    signatures.push(await page.evaluate(() => sample()));
    check(await page.evaluate(() => step(100).pending === 0), `${viewport.width}px: renderer goes idle after the fade`);
    await page.evaluate(() => updateScene('main'));
    const reverse = await page.evaluate(() => step(280));
    check(reverse.composites.length > 0 && reverse.composites.every(record => record.projectionX === 0),
      `${viewport.width}px: reverse navigation also fades in place`);
    const beforeRetarget = await page.evaluate(() => sample());
    await page.evaluate(() => updateScene('contact'));
    await page.evaluate(() => step(0));
    check(await page.evaluate(before => sample() === before, beforeRetarget),
      `${viewport.width}px: rapid retarget starts at the exact currently presented frame`);
    const contact = await page.evaluate(() => step(1000));
    check(contact.records.length > 0 && contact.records.every(record => record.normalBias === .025),
      `${viewport.width}px: contact facets keep their existing shadow treatment`);
    signatures.push(await page.evaluate(() => sample()));
    await page.evaluate(() => { updateScene('docs', false); step(16); });
    signatures.push(await page.evaluate(() => sample()));
    check(new Set(signatures).size === 4, `${viewport.width}px: all four settled scenes remain distinct`);
    check(await page.evaluate(() => step(100).pending === 0), `${viewport.width}px: reduced motion swaps once without an animated tail`);
    for (const name of ['main', 'projects']) {
      const tilted = await page.evaluate(name => {
        ambient.update('dark', true, name, false);
        ambient.move(1, 1);
        const records = [];
        for (let index = 0; index < 45; index++) records.push(...step(16).records);
        return records;
      }, name);
      check(tilted.length > 0 && tilted.every(record => Math.abs(record.normalOffset) < .00001),
        `${viewport.width}px: ${name} parallax stays tangent to each slab and cannot close the separation`);
      check(tilted.length > 0 && tilted.every(record => record.layers === (name === 'projects' ? 3 : 1)),
        `${viewport.width}px: ${name} retains its requested separate solid count`);
    }
    check(await page.evaluate(() => stepSupport().spread > 8),
      `${viewport.width}px: steps really move relative to each other, not as one rigid assembly`);
    for (const [x, y] of [[0, 1], [-1, 1], [1, 1], [0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0], [0, 0]]) {
      const { risers, supported, aligned } = await page.evaluate(([x, y]) => {
        ambient.move(x, y);
        let supported = true;
        let aligned = true;
        for (let index = 0; index < 60; index++) {
          step(16);
          supported &&= stepSupport().supported;
          aligned &&= stepSupport().aligned;
        }
        return { risers: readRisers(), supported, aligned };
      }, [x, y]);
      check(supported, `${viewport.width}px: all four step corners stay embedded and supported throughout motion to (${x}, ${y})`);
      check(aligned, `${viewport.width}px: step sides stay flush without revealing framing ledges at (${x}, ${y})`);
      check(new Set(risers.map(sample => sample.riser)).size === 2 && risers.length >= 6,
        `${viewport.width}px: both staircase risers are actually visible at pointer (${x}, ${y})`);
      // Shadowed risers can approach the dark ground tone (observed contrast
      // 5), but a true uncovered pixel is exactly the ground colour (0).
      check(risers.length > 0 && risers.every(sample => sample.contrast > 2 && sample.pixel[3] === 255),
        `${viewport.width}px: real GPU pixels cover the risers without background-coloured gaps at pointer (${x}, ${y})`);
      if (x === 0 && y === 0) {
        check(risers.length > 0 && risers.every(sample => sample.contrast >= 70),
          `${viewport.width}px: stationary risers have enough tonal separation to read as surfaces, not black gaps`);
      }
    }
    check(await page.evaluate(() => step(100).pending === 0), `${viewport.width}px: independent parallax stops rendering when settled`);
    for (const short of [{ width: 844, height: 390 }, { width: 390, height: 240 }]) {
      await page.setViewportSize(short);
      const supported = await page.evaluate(() => {
        ambient.refresh();
        let supported = true;
        for (const x of [-1, 1]) for (const y of [-1, 1]) {
          ambient.move(x, y);
          for (let frame = 0; frame < 60; frame++) {
            step(16);
            supported &&= stepSupport().supported;
          }
        }
        return supported;
      });
      check(supported, `${short.width}x${short.height}: short-view parallax cannot slide a step past its support`);
    }
    await page.close();
  }
  console.log(`Ambient scene crossfade: ${checks - failures.length}/${checks} passed`);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
  await server.close();
}
