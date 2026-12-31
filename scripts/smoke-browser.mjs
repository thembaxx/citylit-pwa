#!/usr/bin/env node
/** Production-browser smoke checks for landmark selection, deep links and dialog keyboard behavior. */
import assert from 'node:assert/strict';
import { launchQaBrowser } from './qaBrowser.mjs';
import { startQaServer } from './qaServer.mjs';

const port = Number(process.env.QA_SMOKE_PORT ?? 4175);
const server = await startQaServer({ mode: 'preview', port });
let browser;
try {
  browser = await launchQaBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  // Software WebGL renders slowly on GPU-less CI runners; React effects and exit
  // animations can take tens of seconds to settle. Give every wait room for it.
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${server.url}/`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForSelector('#root');
  await page.waitForFunction(() => Boolean(window.citylitEngine?.rendererBackend), {
    timeout: 120000,
  });
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Sketching the 3D landmarks"]'),
    { timeout: 30000 }
  );

  const clickByText = async (selector, text) => {
    const clicked = await page.$$eval(
      selector,
      (elements, expected) => {
        const element = elements.find((candidate) => candidate.textContent?.trim() === expected);
        if (!(element instanceof HTMLElement)) return false;
        element.click();
        return true;
      },
      text
    );
    assert.equal(clicked, true, `could not find ${selector} with text ${text}`);
  };
  const waitForHidden = async (selector) =>
    page.waitForFunction(
      (query) => !document.querySelector(query)?.checkVisibility(),
      { timeout: 120000 },
      selector
    );

  await page.$eval('button[aria-label="Browse all landmarks"]', (button) => button.click());
  await page.waitForSelector('[role="dialog"][aria-label="Browse all landmarks"]');
  await page.waitForSelector('input[type="search"]');
  await page.$eval('input[type="search"]', (input) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, 'Union Buildings');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForSelector('button[aria-label="Visit Union Buildings"]');
  await page.$eval('button[aria-label="Visit Union Buildings"]', (button) => button.click());
  await page.waitForFunction(() => location.hash === '#union-buildings', { timeout: 30000 });
  await page.waitForFunction(() => document.body.innerText.includes('Union Buildings'));

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.citylitEngine?.rendererBackend), {
    timeout: 120000,
  });
  await page.waitForFunction(
    () => !document.querySelector('[aria-label="Sketching the 3D landmarks"]'),
    { timeout: 30000 }
  );
  assert.equal(
    await page.evaluate(() => location.hash),
    '#union-buildings',
    'landmark deep link should remain in the URL'
  );
  assert.equal(
    await page.evaluate(() => document.body.innerText.includes('Union Buildings')),
    true,
    'deep-linked landmark should render'
  );

  const sheetSelector = '[role="dialog"][aria-label="Browse all landmarks"]';
  const menuSelector = '[role="menu"][aria-label="Search actions"]';
  const openSearchActions = async () => {
    await page.locator('button[aria-label="Browse all landmarks"]').click();
    // The drawer mounts before its entrance animation and delayed autofocus
    // finish. Let the input take focus, then click once the trigger is stable.
    await page.waitForSelector(`${sheetSelector} input[type="search"]:focus`);
    await page.locator(`${sheetSelector} button[aria-label="More search actions"]`).click();
    await page.waitForSelector(`${menuSelector} [role="menuitem"]:focus`);
  };

  await openSearchActions();
  await page.keyboard.press('ArrowDown');
  assert.equal(
    await page.evaluate(() => document.activeElement?.getAttribute('role')),
    'menuitem',
    'ArrowDown should keep focus within the menu items'
  );
  await page.keyboard.press('Escape');
  await waitForHidden(menuSelector);
  await page.waitForFunction(() =>
    document.activeElement?.matches('button[aria-label="More search actions"]')
  );
  assert.equal(
    await page.$eval(
      'button[aria-label="More search actions"]',
      (el) => el === document.activeElement
    ),
    true,
    'Escape should restore focus to the menu trigger'
  );

  await page.click('button[aria-label="Close search sheet"]');
  await waitForHidden(sheetSelector);
  await page.keyboard.press('Tab');
  await openSearchActions();
  await clickByText('[role="menuitem"]', 'Settings');
  const settingsSelector = '[data-slot="dialog-content"]';
  await page.waitForSelector(settingsSelector);
  await page.keyboard.press('Escape');
  await waitForHidden(settingsSelector);

  assert.deepEqual(errors, [], `browser runtime errors: ${errors.join('; ')}`);
  console.log(
    'Browser smoke checks passed: search/selection, landmark deep link, menu keyboard and settings dialog dismissal.'
  );
} finally {
  await browser?.close();
  await server.stop();
}
