import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { launchFirefox } from './firefox.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
await access(path.join(root, 'dist/index.html'));
const server = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } });
const browser = await launchFirefox();
const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}/`;
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks += 1; };

async function mobile(permission = 'automatic', reducedMotion = 'no-preference', cachedPermission = null) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ permissionMode, cachedPermission }) => {
    localStorage.setItem('nonfeature_theme', 'dark');
    const original = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const result = original(query);
      if (query === '(pointer: coarse)') Object.defineProperty(result, 'matches', { value: true });
      if (query === '(hover: hover) and (pointer: fine)') Object.defineProperty(result, 'matches', { value: false });
      return result;
    };
    window.__permissionCalls = 0;
    Object.defineProperty(navigator, 'permissions', { value: {
      async query() {
        if (cachedPermission === null) throw new TypeError('Sensor permission query unsupported');
        return { state: cachedPermission };
      },
    } });
    const orientation = class extends Event {};
    if (permissionMode !== 'automatic') orientation.requestPermission = async () => {
      window.__permissionCalls += 1;
      if (permissionMode === 'throws') throw new Error('Sensors blocked');
      return permissionMode;
    };
    window.DeviceOrientationEvent = permissionMode === 'unsupported' ? undefined : orientation;
    window.__sendTilt = (beta, gamma) => {
      const event = new Event('deviceorientation');
      Object.assign(event, { beta, gamma });
      window.dispatchEvent(event);
    };
    let hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => hidden });
    window.__visibility = value => {
      hidden = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    let angle = 0;
    Object.defineProperty(screen.orientation, 'angle', { get: () => angle });
    window.__screenAngle = value => { angle = value; };
    window.__tiltDraws = 0;
    window.__tiltSignature = null;
    for (const method of ['drawElements', 'drawArrays']) {
      const draw = WebGL2RenderingContext.prototype[method];
      WebGL2RenderingContext.prototype[method] = function (...args) {
        const result = draw.apply(this, args);
        if (!this.canvas.classList.contains('site-ambient-canvas') || this.getParameter(this.FRAMEBUFFER_BINDING)) return result;
        window.__tiltDraws += 1;
        const pixels = new Uint8Array(this.drawingBufferWidth * this.drawingBufferHeight * 4);
        this.readPixels(0, 0, this.drawingBufferWidth, this.drawingBufferHeight, this.RGBA, this.UNSIGNED_BYTE, pixels);
        let signature = 0;
        for (let index = 0; index < pixels.length; index += 64) signature = (signature * 31 + pixels[index]) | 0;
        window.__tiltSignature = signature;
        return result;
      };
    }
  }, { permissionMode: permission, cachedPermission });
  await page.goto(`${baseUrl}#contact`);
  await page.waitForFunction(() => document.querySelector('.site-ambient-canvas')?.dataset.ready === 'true');
  await page.waitForTimeout(300);
  return { context, page, errors };
}

try {
  const automatic = await mobile();
  try {
    const { page } = automatic;
    check(await page.locator('.ambient-tilt-permission').count() === 0, 'There is no separate sensor-permission button');
    const neutral = await page.evaluate(() => window.__tiltSignature);
    const foreground = await page.locator('#contact-heading').boundingBox();
    await page.evaluate(() => { window.__sendTilt(null, null); window.__sendTilt(40, 0); });
    await page.waitForTimeout(1200);
    check(await page.evaluate(value => window.__tiltSignature === value, neutral), 'Initial device posture is neutral, invalid data is ignored');
    await page.evaluate(() => window.__sendTilt(52, 0));
    await page.waitForTimeout(1200);
    const forward = await page.evaluate(() => window.__tiltSignature);
    check(forward !== neutral, 'Forward tilt alone changes the rendered scene without sideways input');
    await page.evaluate(() => window.__sendTilt(28, 0));
    await page.waitForTimeout(1200);
    check(await page.evaluate(value => window.__tiltSignature !== value, forward), 'Backward tilt moves the scene in the opposite vertical direction');
    await page.evaluate(() => window.__sendTilt(40, 16));
    await page.waitForTimeout(1200);
    check(await page.evaluate(value => window.__tiltSignature !== value, neutral), 'Sideways tilt still works independently of pitch');
    await page.evaluate(() => window.__sendTilt(50, 16));
    await page.waitForTimeout(1200);
    check(await page.evaluate(value => window.__tiltSignature !== value, neutral), 'Real mobile WebGL pixels change with tilt');
    assert.deepEqual(await page.locator('#contact-heading').boundingBox(), foreground, 'Foreground stays fixed'); checks += 1;
    const idle = await page.evaluate(() => window.__tiltDraws);
    await page.evaluate(() => { for (let i = 0; i < 30; i++) window.__sendTilt(50.001, 16.001); });
    await page.waitForTimeout(150);
    check(await page.evaluate(value => window.__tiltDraws === value, idle), 'Sensor jitter does not keep the GPU rendering');
    await page.evaluate(() => { window.__visibility(true); window.__sendTilt(-20, -25); });
    await page.waitForTimeout(100);
    check(await page.evaluate(value => window.__tiltDraws === value, idle), 'Hidden document ignores sensor input');
    await page.evaluate(() => { window.__visibility(false); window.__sendTilt(70, 0); });
    await page.waitForTimeout(1200);
    const recalibrated = await page.evaluate(() => window.__tiltSignature);
    await page.evaluate(() => { window.__screenAngle(90); window.__sendTilt(0, 30); });
    await page.waitForTimeout(1200);
    check(await page.evaluate(value => window.__tiltSignature === value, recalibrated), 'Changing screen orientation recalibrates without jumping');
    await page.evaluate(() => window.__sendTilt(12, 30));
    await page.waitForTimeout(1200);
    check(await page.evaluate(value => window.__tiltSignature !== value, recalibrated), 'Landscape tilt still drives the scene');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(200);
    const still = await page.evaluate(() => ({ draws: window.__tiltDraws, signature: window.__tiltSignature }));
    await page.evaluate(() => window.__sendTilt(35, -20));
    await page.waitForTimeout(150);
    check(await page.evaluate(value => window.__tiltDraws === value.draws && window.__tiltSignature === value.signature, still), 'Reduced motion disables sensor-driven redraw');
    assert.deepEqual(automatic.errors, []); checks += 1;
  } finally { await automatic.context.close(); }

  for (const permission of ['granted', 'denied', 'throws']) {
    const test = await mobile(permission);
    try {
      const { page } = test;
      check(await page.evaluate(() => window.__permissionCalls === 0), 'The browser permission API is not called before a user gesture');
      const before = await page.evaluate(() => window.__tiltSignature);
      await page.evaluate(() => { window.__sendTilt(40, 0); window.__sendTilt(55, 15); });
      await page.waitForTimeout(150);
      check(await page.evaluate(value => window.__tiltSignature === value, before), 'Sensor input is ignored until permission is granted');
      check(await page.locator('.ambient-tilt-permission').count() === 0, 'A separate permission button is not rendered');
      await page.evaluate(() => document.querySelector('nav a[href="#contact"]').click());
      check(await page.evaluate(() => window.__permissionCalls === 0), 'Synthetic clicks cannot request sensor permission');
      await page.locator('nav a[href="#contact"]').click();
      await page.waitForFunction(() => window.__permissionCalls === 1);
      check(await page.evaluate(() => window.__permissionCalls === 1), 'The first trusted site interaction requests permission exactly once');
      await page.waitForTimeout(50);
      await page.evaluate(() => { window.__sendTilt(40, 0); window.__sendTilt(55, 15); });
      await page.waitForTimeout(1200);
      check(await page.evaluate(({ before, allowed }) => (window.__tiltSignature !== before) === allowed,
        { before, allowed: permission === 'granted' }), `Permission ${permission} is respected by actual rendering`);
      await page.locator('nav a[href="#projects"]').click();
      await page.locator('#projects-heading').waitFor();
      check(true, 'Navigation is usable regardless of sensor permission');
      check(await page.evaluate(() => window.__permissionCalls === 1), 'Later interactions do not repeat a granted, denied, or failed request');
      assert.deepEqual(test.errors, []); checks += 1;
    } finally { await test.context.close(); }
  }

  const cached = await mobile('granted', 'no-preference', 'granted');
  try {
    const before = await cached.page.evaluate(() => window.__tiltSignature);
    await cached.page.evaluate(() => { window.__sendTilt(40, 0); window.__sendTilt(55, 15); });
    await cached.page.waitForTimeout(1200);
    check(await cached.page.evaluate(value => window.__tiltSignature !== value, before), 'Previously granted sensors animate without any tap');
    await cached.page.locator('nav a[href="#contact"]').click();
    check(await cached.page.evaluate(() => window.__permissionCalls === 0), 'Previously granted sensors never show another permission prompt');
    assert.deepEqual(cached.errors, []); checks += 1;
  } finally { await cached.context.close(); }

  const keyboard = await mobile('granted');
  try {
    await keyboard.page.locator('nav a[href="#contact"]').focus();
    await keyboard.page.keyboard.press('Enter');
    await keyboard.page.waitForFunction(() => window.__permissionCalls === 1);
    check(await keyboard.page.evaluate(() => window.__permissionCalls === 1), 'Keyboard activation requests permission once, not again on its generated click');
    assert.deepEqual(keyboard.errors, []); checks += 1;
  } finally { await keyboard.context.close(); }

  for (const [permission, motion] of [['unsupported', 'no-preference'], ['granted', 'reduce']]) {
    const test = await mobile(permission, motion);
    try {
      check(await test.page.locator('.ambient-tilt-permission').count() === 0, 'Unavailable or reduced-motion devices show no sensor control');
      await test.page.locator('nav a[href="#contact"]').click();
      check(await test.page.evaluate(() => window.__permissionCalls === 0), 'No sensor permission request on disabled devices');
    } finally { await test.context.close(); }
  }
  console.log(`Mobile orientation browser checks: ${checks} passed (simulated sensor input, real WebGL rendering)`);
} finally {
  await browser.close();
  await server.close();
}
