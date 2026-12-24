import puppeteer from 'puppeteer';

/**
 * Chrome flags for the browser QA checks.
 *
 * Headless Chrome refuses to create a WebGL context on a machine without a GPU
 * (GitHub's Linux runners) unless SwiftShader is allowed explicitly. Without a
 * WebGL context the 3D engine never boots, `window.citylitEngine` stays unset
 * and the checks time out waiting for it. The probe scripts pass the same
 * flags; keeping them here keeps the checks in step.
 */
export const QA_BROWSER_ARGS = [
  '--no-sandbox',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
];

export function launchQaBrowser() {
  return puppeteer.launch({ headless: true, args: QA_BROWSER_ARGS });
}
