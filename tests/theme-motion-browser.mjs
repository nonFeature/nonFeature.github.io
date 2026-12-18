import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { launchFirefox } from './firefox.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const server = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } });
const browser = await launchFirefox();
const baseUrl = `http://127.0.0.1:${server.httpServer.address().port}/`;
const failures = [];
let checks = 0;
const check = (condition, message) => { checks += 1; if (!condition) failures.push(message); };

async function setup(reducedMotion = 'no-preference', fallback = false) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion });
  const page = await context.newPage();
  page.on('pageerror', error => failures.push(error.message));
  await page.addInitScript(fallback => {
    localStorage.setItem('nonfeature_theme', 'dark');
    if (fallback) delete HTMLElement.prototype.popover;
    window.__paletteSamples = [];
    for (const method of ['drawElements', 'drawArrays']) {
      const draw = WebGL2RenderingContext.prototype[method];
      WebGL2RenderingContext.prototype[method] = function (...args) {
        const result = draw.apply(this, args);
        if (!this.canvas.classList.contains('site-ambient-canvas') || this.getParameter(this.FRAMEBUFFER_BINDING)) return result;
        const pixel = new Uint8Array(4);
        this.readPixels(0, 0, 1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel);
        window.__paletteSamples.push([...pixel]);
        return result;
      };
    }
  }, fallback);
  await page.goto(`${baseUrl}#contact`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.querySelector('.site-ambient-canvas')?.dataset.ready === 'true');
  await page.waitForTimeout(400);
  return { context, page };
}

try {
  for (const fallback of [false, true]) {
    const { context, page } = await setup('no-preference', fallback);
    try {
      const panel = page.locator('#theme-options');
      const toggle = page.locator('.theme-toggle');
      await toggle.click();
      await panel.waitFor({ state: 'visible' });
      await panel.evaluate(async node => { await Promise.all(node.getAnimations().map(a => a.finished.catch(() => {}))); });
      const shape = await page.locator('.theme-option').evaluateAll(buttons => buttons.map(button => ({
        radius: getComputedStyle(button).borderRadius,
        transition: getComputedStyle(button).transitionProperty,
      })));
      check(new Set(shape.map(item => item.radius)).size === 1 && shape.every(item => !item.transition.includes('border-radius')),
        `No shape-morph effect on theme options (fallback=${fallback})`);
      const exit = await page.evaluate(() => {
        document.querySelector('.theme-option[aria-label="Светлая тема"]').click();
        return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
          const panel = document.querySelector('#theme-options');
          const animations = panel.getAnimations();
          resolve({ visible: getComputedStyle(panel).display !== 'none',
            closing: animations.some(a => a.effect.getKeyframes().some(frame => frame.clipPath || frame.opacity)) });
        })));
      });
      check(exit.visible && exit.closing, `Choosing a theme plays the reverse collapse before hiding (fallback=${fallback})`);
      const mid = await page.evaluate(() => {
        const root = document.documentElement;
        const colors = root.getAnimations().filter(a => a.transitionProperty?.startsWith('--site-'));
        for (const animation of colors) { animation.pause(); animation.currentTime = animation.effect.getTiming().duration / 2; }
        const color = getComputedStyle(document.body).backgroundColor;
        const probe = document.createElement('span');
        probe.style.color = color;
        document.body.append(probe);
        const middle = getComputedStyle(probe).color;
        probe.remove();
        for (const animation of colors) animation.play();
        return { count: colors.length, middle };
      });
      check(mid.count >= 6, `UI theme colors interpolate together instead of being replaced (fallback=${fallback})`);
      const middleColor = await page.evaluate(color => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d');
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      }, mid.middle);
      check(middleColor.every(channel => channel > 35 && channel < 240),
        `The actual UI background has an intermediate color (fallback=${fallback})`);
      await panel.waitFor({ state: 'hidden' });
      await page.waitForTimeout(500);
      const samples = await page.evaluate(() => window.__paletteSamples.map(pixel => pixel.slice(0, 3).join(',')));
      check(new Set(samples).size >= 4, `WebGL background renders intermediate palette colors (fallback=${fallback})`);
      check(await toggle.evaluate(node => node === document.activeElement), 'Closing returns focus to the theme control');
      const idle = await page.evaluate(() => window.__paletteSamples.length);
      await page.waitForTimeout(120);
      check(await page.evaluate(before => window.__paletteSamples.length === before, idle), 'Palette transition stops rendering once settled');
      await toggle.click();
      await panel.waitFor({ state: 'visible' });
      await panel.evaluate(async node => { await Promise.all(node.getAnimations().map(a => a.finished.catch(() => {}))); });
      await page.keyboard.press('Escape');
      await panel.waitFor({ state: 'hidden' });
      check(await toggle.evaluate(node => node === document.activeElement), 'Escape closes and retains trigger focus');
      const reopened = await page.evaluate(async () => {
        const toggle = document.querySelector('.theme-toggle');
        toggle.click();
        await new Promise(requestAnimationFrame);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        toggle.click();
        await new Promise(resolve => setTimeout(resolve, 350));
        const panel = document.querySelector('#theme-options');
        return { hidden: panel.hidden, open: panel.dataset.open, inert: panel.inert };
      });
      check(!reopened.hidden && reopened.open === 'true' && !reopened.inert,
        `Reopening during reverse animation cancels stale closing: ${JSON.stringify(reopened)}`);
      await page.locator('main h1').click();
      await panel.waitFor({ state: 'hidden' });
      check(await toggle.getAttribute('aria-expanded') === 'false', 'Outside click completes the reverse collapse');
    } finally { await context.close(); }
  }
  const { context, page } = await setup('reduce');
  try {
    await page.locator('.theme-toggle').click();
    await page.locator('#theme-options').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Светлая тема', exact: true }).click();
    await page.locator('#theme-options').waitFor({ state: 'hidden' });
    check(await page.evaluate(() => !document.documentElement.getAnimations().some(a => a.transitionProperty?.startsWith('--site-'))),
      'Reduced motion disables color interpolation');
    await page.waitForTimeout(200);
    const samples = await page.evaluate(() => new Set(window.__paletteSamples.map(pixel => pixel.slice(0, 3).join(','))).size);
    check(samples <= 2, 'Reduced motion replaces the WebGL palette without animated intermediate colors');
  } finally { await context.close(); }
  console.log(`Theme reverse/color animation: ${checks - failures.length}/${checks} passed`);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
  await server.close();
}
