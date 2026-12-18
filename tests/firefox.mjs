import { firefox } from 'playwright';

// Firefox's headless widget on Linux has no GL compositor, so WebGL2 only exists
// when it runs headful against a display (xvfb-run in CI, see deploy.yml).
// Windows and macOS create WebGL2 contexts headless, so they stay headless.
export function launchFirefox(options = {}) {
  const headful = process.platform === 'linux' && !!process.env.DISPLAY;
  return firefox.launch({ ...options, headless: !headful });
}
