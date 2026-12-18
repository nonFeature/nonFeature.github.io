import { access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firefox } from 'playwright';
import { preview } from 'vite';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const widths = [320, 390, 599, 600, 767, 768, 839, 840, 1280, 1920];
const failures = [];
let assertions = 0;
let passed = 0;
const browserErrors = [];

function check(name, condition, detail = '') {
  assertions += 1;
  if (condition) passed += 1;
  else failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

async function openPage(browser, baseUrl, width, height = 900, reducedMotion = 'no-preference') {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`));
  await page.addInitScript(() => {
    localStorage.clear();
    localStorage.setItem('md3_theme', 'dark');
  });
  await page.goto(`${baseUrl}#main`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('main h1') &&
    document.querySelector('nav[aria-label="Основная"] a[aria-current="page"][href="#main"]'));
  return { context, page };
}

function colorLuminance(rgb) {
  return rgb.map(value => value / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
}

async function runLayout(page, width, height = 900) {
  const measurements = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Основная"]');
    const main = document.querySelector('main');
    const header = document.querySelector('.site-desktop-header');
    const content = document.querySelector('.destination-pane');
    const links = [...(nav?.querySelectorAll('a.site-navigation-link') || [])];
    const labels = links.map(link => {
      const label = link.querySelector('.site-navigation-label');
      if (!label) return null;
      const range = document.createRange();
      range.selectNodeContents(label);
      const textRect = range.getBoundingClientRect();
      const linkRect = link.getBoundingClientRect();
      return {
        textWidth: textRect.width,
        textHeight: textRect.height,
        linkWidth: linkRect.width,
        linkHeight: linkRect.height,
      };
    });
    const heading = main?.querySelector('h1');
    const color = variable => {
      const probe = document.createElement('span');
      probe.style.color = `var(${variable})`;
      document.body.append(probe);
      const values = getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(Number);
      probe.remove();
      return values;
    };
    const rect = element => {
      if (!element) return null;
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    return {
      links: links.length,
      labels,
      heading: rect(heading),
      header: rect(header),
      main: rect(main),
      content: rect(content),
      mobileHeader: rect(document.querySelector('.site-mobile-header')),
      bottomBar: rect(document.querySelector('.site-bottom-bar')),
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
      verticalOverflow: document.documentElement.scrollHeight > innerHeight,
      maxVerticalScroll: Math.max(0, document.scrollingElement.scrollHeight - innerHeight),
      contentBottomAtScrollEnd: content ? content.getBoundingClientRect().bottom -
        Math.max(0, document.scrollingElement.scrollHeight - innerHeight) : null,
      navCount: document.querySelectorAll('nav').length,
      mainCount: document.querySelectorAll('main').length,
      expandable: nav?.querySelector('[aria-expanded]') !== null,
      oldMaterialElements: [...document.querySelectorAll('*')].filter(element =>
        /^(md-|m-navigation-)/.test(element.localName)).length,
      colors: ['--site-text', '--site-muted', '--site-accent', '--site-bg', '--site-surface']
        .map(variable => color(variable)),
    };
  });
  check(`${width}x${height}: exactly one main landmark`, measurements.mainCount === 1);
  check(`${width}x${height}: one labeled navigation tree`, measurements.navCount === 1 && measurements.links === 4);
  check(`${width}x${height}: no expandable navigation`, !measurements.expandable);
  check(`${width}x${height}: no Material Web custom elements`, measurements.oldMaterialElements === 0);
  check(`${width}x${height}: no horizontal page overflow`, !measurements.horizontalOverflow);
  check(`${width}x${height}: all labels fit without clipping`, measurements.labels.length === 4 && measurements.labels.every(label =>
    label && label.textWidth <= label.linkWidth + 1 && label.textHeight <= label.linkHeight + 1));
  check(`${width}x${height}: every link has a 48px target`, measurements.labels.every(label => label?.linkHeight >= 48));
  check(`${width}x${height}: a real h1 is visible and readable`, !!measurements.heading &&
    measurements.heading.width > 0 && measurements.heading.height > 0 && measurements.heading.width <= measurements.main.width + 1);

  if (width >= 768) {
    check(`${width}px: top desktop header is visible`, !!measurements.header && measurements.header.width >= width - 1);
    check(`${width}px: content starts below the header`, !!measurements.content && measurements.content.y >= measurements.header.y + measurements.header.height - 1);
    check(`${width}px: no mobile navigation bar`, !measurements.bottomBar && !measurements.mobileHeader);
    check(`${width}px: short desktop pages have no unnecessary vertical scrollbar`, !measurements.verticalOverflow);
  } else {
    check(`${width}px: no desktop header is mounted`, !measurements.header);
    check(`${width}px: fixed mobile header and bottom navigation are visible`,
      !!measurements.mobileHeader && !!measurements.bottomBar && measurements.bottomBar.height >= 64);
    check(`${width}px: long content remains reachable above the bottom navigation`,
      measurements.contentBottomAtScrollEnd !== null && measurements.contentBottomAtScrollEnd <= measurements.bottomBar.y + 1,
    `content=${JSON.stringify(measurements.content)}, end=${measurements.contentBottomAtScrollEnd}, scroll=${measurements.maxVerticalScroll}, footer=${JSON.stringify(measurements.bottomBar)}`);
  }

  const luminances = measurements.colors.map(colorLuminance);
  for (const [foregroundIndex, backgroundIndex, label] of [
    [0, 3, 'text/background'], [1, 4, 'muted/surface'], [2, 3, 'accent/background'],
  ]) {
    const [lighter, darker] = [luminances[foregroundIndex], luminances[backgroundIndex]].sort((a, b) => b - a);
    check(`${width}px: ${label} contrast is at least 4.5:1`, (lighter + 0.05) / (darker + 0.05) >= 4.5);
  }
  return measurements;
}

async function runFunctional(page, width) {
  const destinations = [
    ['main', 'Главная', 'home-heading'],
    ['projects', 'Проекты', 'projects-heading'],
    ['docs', 'Справка', 'docs-heading'],
    ['contact', 'Связь', 'contact-heading'],
  ];
  for (const [id, label, headingId] of destinations) {
    const link = page.locator(`nav[aria-label="Основная"] a.site-navigation-link[href="#${id}"]`);
    await link.click();
    await page.waitForFunction(([expectedId, expectedTitle, expectedHeading]) =>
      location.hash === `#${expectedId}` && document.title === `${expectedTitle} — nonFeature` &&
      !!document.querySelector(`main h1#${expectedHeading}`), [id, label, headingId]);
    check(`${width}px: native link navigates to #${id}`, await page.evaluate(expectedId => location.hash === `#${expectedId}`, id));
    check(`${width}px: #${id} alone is aria-current`, await page.locator('nav a[aria-current="page"]').getAttribute('href') === `#${id}`);
  }

  const contacts = page.locator('ul.contact-list > li > a.contact-link');
  check(`${width}px: two native contact links are present`, await contacts.count() === 2);
  check(`${width}px: contact URLs and safe new-tab behavior are preserved`, await contacts.evaluateAll(links =>
    links.map(link => `${link.getAttribute('href')}|${link.target}|${link.rel}`)
      .join('~') === 'https://t.me/nonfeature|_blank|noopener noreferrer~https://github.com/nonFeature|_blank|noopener noreferrer'));
  check(`${width}px: contact copy is unchanged`, await contacts.locator('.contact-link-label').allTextContents()
    .then(labels => labels.join('|') === 'ТГ-канал (мёртвый)|Орга на гитхабе'));
  check(`${width}px: organization link uses corporate_fare`,
    await contacts.nth(1).evaluate(link => link.querySelector('.contact-link-icon .material-icon')?.textContent) === '\uF1D0');
  check(`${width}px: contact navigation uses alternate_email`,
    await page.locator('nav a[href="#contact"] .material-icon').textContent() === '\uE0E6');
  const pageGeometry = await page.evaluate(() => {
    const rect = selector => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const { x, y, width, height, bottom } = element.getBoundingClientRect();
      return { x, y, width, height, bottom };
    };
    const navigation = rect('.site-header .site-navigation');
    return {
      navigation, viewport: innerWidth,
      links: rect('.contact-list'),
      bottomBar: rect('.site-bottom-bar'),
    };
  });
  if (width >= 992) {
    check(`${width}px: desktop navigation is centered in the viewport`,
      Math.abs(pageGeometry.navigation.x + pageGeometry.navigation.width / 2 - width / 2) <= 32);
  }
  if (width < 768) {
    check(`${width}px: contact links clear the fixed bottom navigation`,
      pageGeometry.links.bottom <= pageGeometry.bottomBar.y - 8,
      `links=${JSON.stringify(pageGeometry.links)}, nav=${JSON.stringify(pageGeometry.bottomBar)}`);
  }

  const design = await page.evaluate(async () => {
    await document.fonts.ready;
    const font = selector => {
      const element = document.querySelector(selector);
      return element ? getComputedStyle(element).fontFamily : '';
    };
    const navigation = document.querySelector('nav[aria-label="Основная"]');
    const header = document.querySelector('.site-desktop-header');
    const mobileHeader = document.querySelector('.site-mobile-header');
    const bottomBar = document.querySelector('.site-bottom-bar');
    return {
      eyebrow: document.querySelector('.contact-eyebrow')?.textContent.trim(),
      caption: document.querySelector('.contact-caption')?.textContent.trim(),
      graphics: document.querySelectorAll('.isometric-composition, .isometric-card').length,
      duplicateBrand: document.querySelectorAll('.contact-eyebrow, .site-page-footer').length,
      wordmarks: document.querySelectorAll('.site-brand-name').length,
      linkSurfaces: [...document.querySelectorAll('.contact-link')].map(link => ({
        background: getComputedStyle(link).backgroundColor,
        border: getComputedStyle(link).borderTopWidth,
        shadow: getComputedStyle(link).boxShadow,
      })),
      headingFont: font('.contact-heading'),
      navigationFont: font('.site-navigation-label'),
      wordmarkFont: font('.site-brand-name'),
      urlFont: font('.contact-link-description'),
      desktopHeader: !!header && getComputedStyle(header).display !== 'none',
      mobileHeader: !!mobileHeader && getComputedStyle(mobileHeader).display !== 'none',
      bottomBar: !!bottomBar && getComputedStyle(bottomBar).display !== 'none',
      navigationInDesktopHeader: !!header?.contains(navigation),

    };
  });
  check(`${width}px: selected Manrope is used for the page heading`, /Manrope/i.test(design.headingFont));
  check(`${width}px: Manrope is used for navigation labels`, /Manrope/i.test(design.navigationFont));
  check(`${width}px: Feature Mono is kept for the wordmark`, /Feature Mono/i.test(design.wordmarkFont));
  check(`${width}px: IBM Plex Mono is used for URLs`, /IBM Plex Mono/i.test(design.urlFont));
  check(`${width}px: links page has no decorative cards`, design.graphics === 0);
  check(`${width}px: only the header wordmark remains`, design.duplicateBrand === 0 && design.wordmarks === 1);
  check(`${width}px: redundant eyebrow and caption are removed`, !design.eyebrow && !design.caption);
  check(`${width}px: links have no card backgrounds, borders or shadows`, design.linkSurfaces.every(surface =>
    surface.background === 'rgba(0, 0, 0, 0)' && surface.border === '0px' && surface.shadow === 'none'));
  const headerGlass = await page.locator('.site-header').evaluate(header => {
    const panel = getComputedStyle(header);
    return {
      transparent: panel.backgroundColor === 'rgba(0, 0, 0, 0)',
      zones: [...header.querySelectorAll('.header-glass-zone')].filter(zone => !zone.hidden)
        .map(zone => ({ width: zone.getBoundingClientRect().width, layers: [...zone.children]
          .map(layer => ({ blur: getComputedStyle(layer).backdropFilter, mask: getComputedStyle(layer).maskImage })) })),
    };
  });
  check(`${width}px: header blur is local to its controls and progressively feathered`,
    headerGlass.transparent && headerGlass.zones.length === (width >= 768 ? 3 : 2) &&
    headerGlass.zones.every(zone => zone.width > 0 && zone.width < width &&
      zone.layers.length === 3 && zone.layers.every(layer => layer.mask.includes('radial-gradient')) &&
      zone.layers.map(layer => layer.blur).join('|') === 'blur(3px)|blur(8px)|blur(18px)'), JSON.stringify(headerGlass));
  const github = contacts.nth(1);
  await github.hover();
  const hover = await github.evaluate(async link => {
    await Promise.all(link.getAnimations().map(animation => animation.finished.catch(() => {})));
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--site-raised)';
    probe.style.color = 'var(--site-muted)';
    document.body.append(probe);
    const expected = getComputedStyle(probe);
    const linkRect = link.getBoundingClientRect();
    const rowRect = link.parentElement.getBoundingClientRect();
    const sideExtension = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const result = {
      background: getComputedStyle(link).backgroundColor,
      expectedBackground: expected.backgroundColor,
      decoration: getComputedStyle(link.querySelector('.contact-link-label')).textDecorationLine,
      arrow: getComputedStyle(link.querySelector('.contact-link-arrow')).color,
      expectedArrow: expected.color,
      extendsSideways: Math.abs(rowRect.left - linkRect.left - sideExtension) <= 1 &&
        Math.abs(linkRect.right - rowRect.right - sideExtension) <= 1,
      contentAligned: Math.abs(link.querySelector('.contact-link-icon').getBoundingClientRect().left - rowRect.left) <= 1,
    };
    probe.remove();
    return result;
  });
  check(`${width}px: original hover highlights the link background`, hover.background === hover.expectedBackground);
  check(`${width}px: original hover leaves the label and arrow unchanged`,
    hover.decoration === 'none' && hover.arrow === hover.expectedArrow);
  check(`${width}px: hover extends sideways without shifting the link content`, hover.extendsSideways && hover.contentAligned);
  await page.mouse.move(0, 0);
  if (width >= 768) {
    check(`${width}px: navigation moves to the desktop top header`, design.desktopHeader &&
      design.navigationInDesktopHeader && !design.mobileHeader && !design.bottomBar);
  } else {
    check(`${width}px: mobile keeps a header and fixed bottom navigation`,
      design.mobileHeader && design.bottomBar && !design.desktopHeader);

  }

  await runLayout(page, width);
  const fontStatus = await page.evaluate(() => [...document.fonts].map(font => ({ family: font.family, status: font.status })));
  check(`${width}px: all four fonts have loaded`,
    ['Manrope', 'Feature Mono', 'IBM Plex Mono', 'Material Icons'].every(family =>
      fontStatus.some(font => font.family === family && font.status === 'loaded')));

  const fontSources = await page.evaluate(() => ({
    stylesheets: [...document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.href),
    resources: performance.getEntriesByType('resource').map(resource => resource.name),
  }));
  check(`${width}px: public font families are configured through Google Fonts`,
    fontSources.stylesheets.some(url => {
      const stylesheet = new URL(url);
      const families = stylesheet.searchParams.getAll('family').join('|');
      return stylesheet.hostname === 'fonts.googleapis.com' &&
        ['Manrope', 'IBM Plex Mono', 'Material Icons'].every(family => families.includes(family));
    }));
  check(`${width}px: font binaries are fetched from Google Fonts`,
    fontSources.resources.some(url => new URL(url).hostname === 'fonts.gstatic.com'));
  check(`${width}px: only Feature Mono is bundled locally`,
    fontSources.resources.some(url => url.includes('FeatureMono-Medium')) &&
    !fontSources.resources.some(url => new URL(url).origin === new URL(page.url()).origin &&
      /Manrope-Variable|IBMPlexMono-Regular|MaterialIcons-Regular/.test(url)));

  const themes = new Set();
  const surfaces = new Set();
  for (let index = 0; index < 3; index += 1) {
    await page.locator('html').evaluate(async root => {
      await Promise.all(root.getAnimations().map(animation => animation.finished.catch(() => {})));
    });
    const theme = await page.locator('html').getAttribute('data-theme');
    const toggle = page.locator('button.theme-toggle');
    themes.add(theme);
    surfaces.add(await page.locator('body').evaluate(element => getComputedStyle(element).backgroundColor));
    check(`${width}px: ${theme} preference persists under the Mantine-era key`,
      await page.evaluate(() => localStorage.getItem('nonfeature_theme')) === theme);
    check(`${width}px: the legacy theme key is migrated away`,
      await page.evaluate(() => localStorage.getItem('md3_theme') === null));
    check(`${width}px: ${theme} selects the matching Mantine color scheme`,
      await page.locator('html').getAttribute('data-mantine-color-scheme') === (theme === 'light' ? 'light' : 'dark'));
    check(`${width}px: one accessible theme toggle exists`, await toggle.count() === 1 &&
      !!(await toggle.getAttribute('aria-label'))?.startsWith('Сменить тему. Текущая:'));
    if (theme === 'amoled') check(`${width}px: AMOLED is truly black`,
      await page.locator('body').evaluate(element => getComputedStyle(element).backgroundColor) === 'rgb(0, 0, 0)');
    const collapsed = await toggle.boundingBox();
    await toggle.click();
    await page.locator('#theme-options').waitFor({ state: 'visible' });
    await page.locator('#theme-options').evaluate(async panel => {
      await Promise.all(panel.getAnimations().map(animation => animation.finished.catch(() => {})));
    });
    const selectedTarget = await page.locator('.theme-option[aria-pressed="true"]').boundingBox();
    check(`${width}px: theme button unfolds in place rather than opening a separate dropdown`,
      Math.abs(selectedTarget.x + selectedTarget.width / 2 - collapsed.x - collapsed.width / 2) < 1 &&
      Math.abs(selectedTarget.y + selectedTarget.height / 2 - collapsed.y - collapsed.height / 2) < 1);
    const picker = await page.locator('#theme-options').evaluate(panel => {
      const buttons = [...panel.querySelectorAll('.theme-option')];
      const rect = panel.getBoundingClientRect();
      return {
        width: rect.width, height: rect.height,
        iconsOnly: buttons.every(button => [...button.children].every(child =>
          child.classList.contains('material-icon') || child.classList.contains('sr-only'))),
        vertical: buttons.every((button, index) => !index ||
          button.getBoundingClientRect().top >= buttons[index - 1].getBoundingClientRect().bottom),
        selected: buttons.filter(button => button.getAttribute('aria-pressed') === 'true').map(button => {
          const style = getComputedStyle(button);
          return { radius: parseFloat(style.borderRadius), size: button.getBoundingClientRect().width,
            background: style.backgroundColor };
        }),
      };
    });
    check(`${width}px: theme control remains a narrow vertical icon-only expansion`,
      picker.width <= 96 && picker.height > picker.width * 2 && picker.iconsOnly && picker.vertical,
      JSON.stringify(picker));
    check(`${width}px: the selected theme has a fixed, softly rounded target`,
      picker.selected.length === 1 && picker.selected[0].radius > 0 && picker.selected[0].radius < picker.selected[0].size / 2,
      JSON.stringify(picker.selected));
    const nextTheme = theme === 'dark' ? 'amoled' : theme === 'amoled' ? 'light' : 'dark';
    const nextLabel = nextTheme === 'dark' ? 'Тёмная тема' : nextTheme === 'light' ? 'Светлая тема' : 'AMOLED (Чёрная)';
    await page.getByRole('button', { name: nextLabel, exact: true }).click();
    await page.waitForFunction(previous => document.documentElement.dataset.theme !== previous, theme);
    await page.locator('#theme-options').waitFor({ state: 'hidden' });
    check(`${width}px: theme choice closes the panel and restores focus`,
      await page.locator('#theme-options').isHidden() && await toggle.evaluate(element => element === document.activeElement));
  }
  check(`${width}px: all three saved themes are available`, ['light', 'dark', 'amoled'].every(theme => themes.has(theme)));
  check(`${width}px: all three theme backgrounds differ`, surfaces.size === 3);
  check(`${width}px: theme control cycles back`, await page.locator('html').getAttribute('data-theme') === 'dark');
  await page.locator('nav a.site-navigation-link[href="#main"]').click();
}

async function runKeyboardAndHistory(browser, baseUrl) {
  const { context, page } = await openPage(browser, baseUrl, 1280);
  try {
    const home = page.locator('nav a.site-navigation-link[href="#main"]');
    await home.focus();
    await page.keyboard.press('Tab');
    check('Tab follows visual navigation order', await page.evaluate(() => document.activeElement?.getAttribute('href') === '#projects'));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.hash === '#projects' && document.title.startsWith('Проекты'));
    check('Enter activates the focused native link', await page.evaluate(() => location.hash === '#projects'));
    await page.locator('nav a.site-navigation-link[href="#docs"]').click();
    await page.waitForFunction(() => location.hash === '#docs');
    await page.goBack();
    await page.waitForFunction(() => location.hash === '#projects' &&
      document.querySelector('nav a[aria-current="page"]')?.getAttribute('href') === '#projects');
    check('Browser Back restores the prior destination and selected link',
      await page.locator('nav a[aria-current="page"]').getAttribute('href') === '#projects');
    await page.goForward();
    await page.waitForFunction(() => location.hash === '#docs' &&
      document.querySelector('nav a[aria-current="page"]')?.getAttribute('href') === '#docs');
    check('Browser Forward restores the next hash destination', await page.evaluate(() => location.hash === '#docs'));
    await page.evaluate(() => {
      for (const id of ['main', 'contact', 'projects']) {
        document.querySelector(`nav a[href="#${id}"]`).click();
      }
    });
    await page.waitForFunction(() => location.hash === '#projects' &&
      document.querySelector('nav a[aria-current="page"]')?.getAttribute('href') === '#projects');
    check('Rapid navigation settles on the last destination', await page.evaluate(() => location.hash === '#projects'));

    const toggle = page.locator('.theme-toggle');
    await toggle.focus();
    await page.keyboard.press('Enter');
    await page.locator('#theme-options').waitFor({ state: 'visible' });
    check('Keyboard opens the theme chooser', await toggle.getAttribute('aria-expanded') === 'true');
    await page.keyboard.press('Escape');
    await page.locator('#theme-options').waitFor({ state: 'hidden' });
    check('Escape dismisses the chooser and restores focus',
      await toggle.evaluate(element => element === document.activeElement));
    await toggle.click();
    await page.locator('#theme-options').waitFor({ state: 'visible' });
    await page.locator('main h1').click();
    await page.locator('#theme-options').waitFor({ state: 'hidden' });
    check('Clicking outside dismisses the theme chooser', true);

    await page.locator('nav a[href="#contact"]').click();
    await page.locator('#contact-heading').waitFor();
    await page.locator('.skip-link').focus();
    await page.keyboard.press('Enter');
    check('Skip link focuses main without changing the destination', await page.evaluate(() =>
      document.activeElement?.id === 'main-content' && location.hash === '#contact'));
  } catch (error) {
    check('Keyboard and history navigation completed', false, error.message);
  } finally {
    await context.close();
  }
}

async function runSocialReveal(browser, baseUrl) {
  const { context, page } = await openPage(browser, baseUrl, 1440, 1000);
  try {
    await page.evaluate(() => {
      window.__logoDraws = 0;
      for (const method of ['drawArrays', 'drawElements']) {
        const original = WebGL2RenderingContext.prototype[method];
        WebGL2RenderingContext.prototype[method] = function (...args) {
          const result = original.apply(this, args);
          if (this.canvas.classList.contains('social-logo')) window.__logoDraws += 1;
          return result;
        };
      }
    });
    await page.locator('nav a[href="#contact"]').click();
    await page.locator('#contact-heading').waitFor();
    const stage = page.locator('.social-logo-stage');
    check('Social reveal has a non-interactive decorative stage', await stage.count() === 1 &&
      await stage.getAttribute('aria-hidden') === 'true');
    if (await stage.count() !== 1) return;
    const canvas = stage.locator('canvas.social-logo');
    check('Social logos use one WebGL canvas, not static SVG layers',
      await canvas.count() === 1 && await stage.locator('svg').count() === 0);
    if (await canvas.count() !== 1) return;
    const visibleLogos = () => canvas.evaluateAll(logos => logos
      .filter(logo => getComputedStyle(logo).opacity === '1')
      .map(logo => logo.dataset.social));
    check('Social logos are hidden until a link is hovered', (await visibleLogos()).length === 0);
    check('Hidden logos do not initialize a GPU renderer', await page.evaluate(() => window.__logoDraws === 0));
    for (const social of ['telegram', 'github']) {
      const link = page.locator(`.contact-link-${social}`);
      await link.hover();
      await page.waitForFunction(expected => [...document.querySelectorAll('.social-logo')]
        .filter(logo => getComputedStyle(logo).opacity === '1')
        .map(logo => logo.dataset.social).join() === expected, social);
      check(`Hovering ${social} reveals only its 3D logo`, (await visibleLogos()).join() === social);
      check(`${social} is rendered by a real WebGL 2 context`, await canvas.evaluate(element => {
        const gl = element.getContext('webgl2');
        return gl instanceof WebGL2RenderingContext && !gl.isContextLost();
      }));
      const before = await page.evaluate(() => window.__logoDraws);
      await page.waitForFunction(previous => window.__logoDraws > previous + 4, before);
      check(`${social} animates through GPU draw calls`, await page.evaluate(previous =>
        window.__logoDraws > previous + 4, before));
      const geometry = await stage.evaluate(element => {
        const stageRect = element.getBoundingClientRect();
        const linksRect = document.querySelector('.contact-list').getBoundingClientRect();
        return {
          besideLinks: stageRect.left >= linksRect.right + 16,
          inViewport: stageRect.right <= innerWidth,
          decorative: getComputedStyle(element).pointerEvents === 'none',
        };
      });
      check(`${social} logo appears beside links without covering them`,
        geometry.besideLinks && geometry.inViewport && geometry.decorative);
    }
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => [...document.querySelectorAll('.social-logo')]
      .every(logo => getComputedStyle(logo).opacity === '0'));
    check('Social logos disappear after leaving the links', (await visibleLogos()).length === 0);
    const stopped = await page.evaluate(() => window.__logoDraws);
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 150)));
    check('The GPU animation stops when no link is active', await page.evaluate(previous =>
      window.__logoDraws === previous, stopped));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('.contact-link-github').focus();
    await page.keyboard.press('Shift+Tab');
    await page.waitForFunction(() => document.querySelector('.social-logo')?.dataset.social === 'telegram');
    check('Keyboard focus reveals the Telegram WebGL model', true);
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.querySelector('.social-logo')?.dataset.social === 'github');
    check('Tab switches the WebGL model to GitHub', true);
    const reducedDraws = await page.evaluate(() => window.__logoDraws);
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 150)));
    check('Reduced motion renders without a running animation', await page.evaluate(previous =>
      window.__logoDraws === previous, reducedDraws));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => !document.querySelector('.social-logo')?.dataset.social);
    check('Narrow layout stops and hides the GPU decoration', await stage.isHidden());
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator('.contact-link-github').focus();
    await page.waitForFunction(() => document.querySelector('.social-logo')?.dataset.social === 'github');
    await canvas.evaluate(element => {
      window.__loseLogoContext = element.getContext('webgl2').getExtension('WEBGL_lose_context');
      window.__loseLogoContext.loseContext();
    });
    await page.waitForFunction(() => !document.querySelector('.social-logo')?.dataset.social);
    check('Context loss hides the decoration without affecting links', await page.locator('.contact-link').count() === 2);
    await page.evaluate(() => window.__loseLogoContext.restoreContext());
    await page.waitForFunction(() => document.querySelector('.social-logo')?.dataset.social === 'github');
    check('The WebGL logo recovers after context restoration', true);
  } catch (error) {
    check('Social reveal suite completed', false, error.stack || error.message);
  } finally {
    await context.close();
  }
}

async function runSocialUnavailable(browser, baseUrl) {
  const { context, page } = await openPage(browser, baseUrl, 1440, 1000);
  try {
    await page.evaluate(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
        return kind.startsWith('webgl') ? null : original.call(this, kind, ...options);
      };
    });
    await page.locator('nav a[href="#contact"]').click();
    await page.locator('.contact-link-telegram').hover();
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 300)));
    check('Without WebGL the decoration remains hidden',
      await page.locator('.social-logo').getAttribute('data-social') === null);
    check('Without WebGL both safe external links remain usable',
      await page.locator('.contact-link[target="_blank"][rel="noopener noreferrer"]').count() === 2);
    await page.locator('nav a[href="#main"]').click();
    await page.locator('#home-heading').waitFor();
    check('Without WebGL navigation remains usable', true);
  } catch (error) {
    check('WebGL-unavailable fallback completed', false, error.message);
  } finally {
    await context.close();
  }
}

async function runAmbientBackground(browser, baseUrl) {
  const { context, page } = await openPage(browser, baseUrl, 1440, 900);
  try {
    const canvas = page.locator('canvas.site-ambient-canvas');
    await page.waitForFunction(() => document.querySelector('canvas.site-ambient-canvas')?.dataset.ready === 'true');
    check('Ambient scene has exactly one full-viewport WebGL canvas', await canvas.count() === 1 &&
      await canvas.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return rect.width === innerWidth && rect.height === innerHeight &&
          getComputedStyle(element.parentElement).pointerEvents === 'none';
      }));
    await canvas.evaluate(element => {
      const gl = element.getContext('webgl2');
      for (const method of ['drawArrays', 'drawElements']) {
        const original = gl[method].bind(gl);
        gl[method] = (...args) => {
          const result = original(...args);
          if (gl.getParameter(gl.FRAMEBUFFER_BINDING)) return result;
          // Read inside the frame: the browser may clear a presented back buffer.
          const width = gl.drawingBufferWidth;
          const height = gl.drawingBufferHeight;
          const pixels = new Uint8Array(width * height * 4);
          gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          const colors = new Set();
          for (let y = 4; y < height; y += Math.max(1, Math.floor(height / 12))) {
            for (let x = 4; x < width; x += Math.max(1, Math.floor(width / 16))) {
              const index = (y * width + x) * 4;
              colors.add(`${pixels[index]},${pixels[index + 1]},${pixels[index + 2]}`);
            }
          }
          let signature = 0;
          for (let index = 0; index < pixels.length; index += 64) {
            signature = (signature * 31 + pixels[index]) | 0;
          }
          window.__ambientPixels = { context: gl instanceof WebGL2RenderingContext, colors: colors.size, signature };
          return result;
        };
      }
    });
    await page.mouse.move(1000, 550);
    await page.waitForFunction(() => window.__ambientPixels);
    const samples = await page.evaluate(() => window.__ambientPixels);
    check('Background is drawn by WebGL and contains visible tonal relief',
      samples?.context && samples.colors >= 3, JSON.stringify(samples));
    await canvas.evaluate(element => { window.__ambientCanvas = element; });
    await page.locator('nav a[href="#projects"]').click();
    await page.locator('#projects-heading').waitFor();
    check('The same WebGL scene persists across page navigation',
      await page.evaluate(() => window.__ambientCanvas === document.querySelector('canvas.site-ambient-canvas')));
    await page.evaluate(() => {
      window.__ambientDraws = 0;
      const gl = document.querySelector('canvas.site-ambient-canvas').getContext('webgl2');
      for (const method of ['drawArrays', 'drawElements']) {
        const original = gl[method].bind(gl);
        gl[method] = (...args) => { window.__ambientDraws += 1; return original(...args); };
      }
    });
    const sceneSignatures = new Map();
    for (const [destination, heading] of [
      ['main', '#home-heading'],
      ['projects', '#projects-heading'],
      ['docs', '#docs-heading'],
      ['contact', '#contact-heading'],
    ]) {
      const startDraws = await page.evaluate(() => window.__ambientDraws);
      await page.locator(`nav a[href="#${destination}"]`).click();
      await page.locator(heading).waitFor();
      await page.waitForFunction(expected =>
        document.querySelector('.site-ambient-canvas')?.dataset.destination === expected, destination);
      check(`The ${destination} section receives its own isometric backdrop`,
        await canvas.getAttribute('data-destination') === destination);
      const progressDraws = await page.evaluate(() => window.__ambientDraws);
      await page.waitForTimeout(180);
      check(`Changing to ${destination} animates a continuous scene transition`,
        progressDraws >= startDraws && await page.evaluate(previous => window.__ambientDraws > previous, progressDraws));
      await page.waitForTimeout(900);
      sceneSignatures.set(destination, await page.evaluate(() => window.__ambientPixels.signature));
      check(`The ${destination} backdrop keeps the original canvas`,
        await page.evaluate(() => window.__ambientCanvas === document.querySelector('.site-ambient-canvas')));
    }
    check('Each section produces a distinct rendered scene', new Set(sceneSignatures.values()).size === 4,
      JSON.stringify([...sceneSignatures]));
    await page.mouse.move(1300, 650);
    await page.waitForTimeout(1400);
    const beforeParallax = await page.evaluate(() => window.__ambientPixels.signature);
    const initialDraws = await page.evaluate(() => window.__ambientDraws);
    await page.mouse.move(120, 300);
    await page.waitForFunction(() => window.__ambientDraws > 0);
    check('Pointer movement refreshes the ambient WebGL scene', await page.evaluate(() => window.__ambientDraws > 0));
    await page.waitForTimeout(160);
    const easedDraws = await page.evaluate(() => window.__ambientDraws);
    await page.waitForTimeout(160);
    check('Parallax eases towards the pointer instead of jumping in a single frame',
      await page.evaluate(previous => window.__ambientDraws > previous, easedDraws) && easedDraws > initialDraws);
    await page.waitForTimeout(1200);
    check('Pointer parallax changes the actual rendered background pixels',
      await page.evaluate(previous => window.__ambientPixels.signature !== previous, beforeParallax));
    const draws = await page.evaluate(() => window.__ambientDraws);
    await page.waitForTimeout(180);
    check('Ambient WebGL stays idle instead of running a perpetual frame loop',
      await page.evaluate(previous => window.__ambientDraws === previous, draws));
    await page.locator('.theme-toggle').click();
    await page.locator('#theme-options').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Светлая тема', exact: true }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light' &&
      document.querySelector('canvas.site-ambient-canvas')?.dataset.theme === 'light');
    check('Ambient materials update with the selected site theme', true);
    await canvas.evaluate(element => {
      window.__ambientLoss = element.getContext('webgl2').getExtension('WEBGL_lose_context');
      window.__ambientLoss.loseContext();
    });
    await page.waitForFunction(() => !document.querySelector('.site-ambient-canvas')?.dataset.ready);
    check('Ambient context loss leaves the navigation accessible', await page.locator('nav a').count() === 4);
    await page.evaluate(() => window.__ambientLoss.restoreContext());
    await page.waitForFunction(() => document.querySelector('.site-ambient-canvas')?.dataset.ready === 'true');
    check('Ambient scene recovers after WebGL context restoration', true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('.site-ambient-canvas');
      return canvas.clientWidth === 390 && canvas.width > 0 && canvas.dataset.ready === 'true';
    });
    check('The ambient canvas fills mobile without page overflow', await canvas.evaluate(element =>
      element.getBoundingClientRect().height === innerHeight && document.documentElement.scrollWidth <= innerWidth));
  } catch (error) {
    check('Ambient WebGL browser suite completed', false, error.stack || error.message);
  } finally {
    await context.close();
  }

  const reduced = await openPage(browser, baseUrl, 1280, 900, 'reduce');
  try {
    const canvas = reduced.page.locator('canvas.site-ambient-canvas');
    await reduced.page.waitForFunction(() => document.querySelector('canvas.site-ambient-canvas')?.dataset.ready === 'true');
    await reduced.page.evaluate(() => {
      const element = document.querySelector('canvas.site-ambient-canvas');
      window.__ambientDraws = 0;
      const gl = element.getContext('webgl2');
      const original = gl.drawElements.bind(gl);
      gl.drawElements = (...args) => { window.__ambientDraws += 1; return original(...args); };
    });
    await reduced.page.mouse.move(50, 100);
    await reduced.page.waitForTimeout(100);
    check('Reduced motion leaves the ambient camera fixed', await reduced.page.evaluate(() => window.__ambientDraws === 0));
    check('Reduced-motion mode keeps its static relief visible',
      await canvas.evaluate(element => element.dataset.ready === 'true'));
  } catch (error) {
    check('Reduced-motion ambient WebGL completed', false, error.stack || error.message);
  } finally {
    await reduced.context.close();
  }
}

async function runTextZoom(browser, baseUrl, width) {
  const { context, page } = await openPage(browser, baseUrl, width);
  try {
    const before = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await page.evaluate(value => { document.documentElement.style.fontSize = `${value * 2}px`; }, before);
    const after = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    check(`${width}px: root text zoom doubles font size`, Math.abs(after - before * 2) < 0.1);
    await runLayout(page, width);
    check(`${width}px at 2x text zoom: no horizontal page overflow`,
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('nav a[href="#contact"]').click();
    await page.locator('#contact-heading').waitFor();
    await page.evaluate(() => document.fonts.ready);
    check(`${width}px contact page at 2x text zoom: no horizontal overflow`,
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    check(`${width}px contact page at 2x text zoom: URLs fit their link targets`,
      await page.locator('.contact-link-description').evaluateAll(elements => elements.every(element =>
        element.scrollWidth <= element.clientWidth + 1)));
  } catch (error) {
    check(`${width}px at 2x text zoom completed`, false, error.message);
  } finally {
    await context.close();
  }
}

async function runMotionAndFallback(browser, baseUrl) {
  const reduced = await openPage(browser, baseUrl, 1280, 900, 'reduce');
  let fallback;
  try {
    check('Reduced-motion preference is exposed', await reduced.page.evaluate(() =>
      matchMedia('(prefers-reduced-motion: reduce)').matches));
    await reduced.page.evaluate(() => {
      window.__transitionCalls = 0;
      document.startViewTransition = () => {
        window.__transitionCalls += 1;
        return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition() {} };
      };
    });
    await reduced.page.locator('nav a.site-navigation-link[href="#projects"]').click();
    await reduced.page.waitForFunction(() => location.hash === '#projects');
    check('Reduced-motion navigation skips animated transitions', await reduced.page.evaluate(() => window.__transitionCalls === 0));

    fallback = await openPage(browser, baseUrl, 1280);
    await fallback.page.evaluate(() => { document.startViewTransition = undefined; });
    await fallback.page.locator('nav a.site-navigation-link[href="#docs"]').click();
    await fallback.page.waitForFunction(() => location.hash === '#docs' &&
      document.querySelector('nav a[aria-current="page"]')?.getAttribute('href') === '#docs');
    check('Navigation works when View Transitions are unavailable', await fallback.page.evaluate(() => location.hash === '#docs'));
  } catch (error) {
    check('Reduced motion and View Transitions fallback completed', false, error.message);
  } finally {
    await reduced.context.close();
    await fallback?.context.close();
  }
}

async function main() {
  await access(path.join(root, 'dist/index.html'));
  const server = await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } });
  let browser;
  try {
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Vite preview did not bind an HTTP port');
    const baseUrl = `http://127.0.0.1:${address.port}/`;
    browser = await firefox.launch({ headless: true });
    for (const width of widths) {
      let context;
      try {
        ({ context } = await openPage(browser, baseUrl, width));
        const page = context.pages()[0];
        check(`${width}px viewport is active`, await page.evaluate(expected => innerWidth === expected, width));
        await runLayout(page, width);
        await runFunctional(page, width);
      } catch (error) {
        check(`${width}px browser suite completed`, false, error.message);
      } finally {
        await context?.close();
      }
    }
    await runKeyboardAndHistory(browser, baseUrl);
    await runSocialReveal(browser, baseUrl);
    await runSocialUnavailable(browser, baseUrl);
    await runAmbientBackground(browser, baseUrl);
    await runTextZoom(browser, baseUrl, 320);
    await runTextZoom(browser, baseUrl, 1280);
    await runMotionAndFallback(browser, baseUrl);
  } finally {
    await browser?.close();
    await server.close();
  }
  for (const error of browserErrors) check('No browser console or runtime error', false, error);
  console.log(`Firefox nonFeature: ${passed}/${assertions} assertions passed; ${assertions - passed} failed.`);
  if (failures.length) {
    console.error(failures.map(failure => `  FAIL ${failure}`).join('\n'));
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(`Mantine browser suite failed: ${error.stack || error}`);
  process.exitCode = 1;
});
