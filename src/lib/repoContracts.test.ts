import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  COMPACT_BREAKPOINT_PX,
  DURATION,
  EASE_IN_OUT,
  EASE_SMOOTH_OUT,
  PRESS_SCALE,
  Z,
} from './motion.ts';
import motionFeatures from './motionFeatures.ts';
import citylitPlugin from '../../tools/lint/citylit-rules.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

function parseCssNumber(css: string, prop: string): number {
  const match = css.match(new RegExp(`${prop}:\\s*([0-9.]+)(ms|px)?;`));
  assert.ok(match, `missing CSS variable ${prop}`);
  return Number(match[1]);
}

function parseCssCubicBezier(css: string, prop: string): number[] {
  const match = css.match(new RegExp(`${prop}:\\s*cubic-bezier\\(\\s*([^)]+)\\s*\\)`, 's'));
  assert.ok(match, `missing cubic-bezier variable ${prop}`);
  return match[1].split(',').map((s) => Number(s.trim()));
}

test('LazyMotion runs in strict mode with domMax features', async () => {
  const mainTsx = read('src/main.tsx');
  assert.match(mainTsx, /<LazyMotion\b[\s\S]*?\bstrict\b[\s\S]*?>/);

  const { domMax } = await import('motion/react');
  assert.equal(motionFeatures, domMax);
});

test('src/lib/motion.ts tokens match src/transitions.css and src/index.css', () => {
  const transitionsCss = read('src/transitions.css');
  const indexCss = read('src/index.css');

  assert.equal(parseCssNumber(transitionsCss, '--duration-stagger'), DURATION.stagger * 1000);
  assert.equal(parseCssNumber(transitionsCss, '--duration-micro'), DURATION.micro * 1000);
  assert.equal(parseCssNumber(transitionsCss, '--duration-quick'), DURATION.quick * 1000);
  assert.equal(parseCssNumber(transitionsCss, '--duration-fast'), DURATION.fast * 1000);
  assert.equal(parseCssNumber(transitionsCss, '--duration-medium'), DURATION.medium * 1000);
  assert.equal(parseCssNumber(transitionsCss, '--duration-slow'), DURATION.slow * 1000);
  assert.equal(parseCssNumber(transitionsCss, '--duration-very-slow'), DURATION.emphasis * 1000);

  assert.deepEqual(parseCssCubicBezier(transitionsCss, '--ease-smooth-out'), [...EASE_SMOOTH_OUT]);
  assert.deepEqual(parseCssCubicBezier(transitionsCss, '--ease-in-out'), [...EASE_IN_OUT]);
  assert.equal(parseCssNumber(transitionsCss, '--scale-large'), PRESS_SCALE);

  assert.equal(parseCssNumber(indexCss, '--cl-compact-max'), COMPACT_BREAKPOINT_PX);
  assert.match(
    indexCss,
    new RegExp(`@media\\s*\\(min-width:\\s*${COMPACT_BREAKPOINT_PX + 1}px\\)`)
  );

  // Verify Z stacking ladder monotonicity
  assert.ok(Z.hud < Z.modeHud && Z.modeHud < Z.transient && Z.transient < Z.sheet);
  assert.ok(Z.sheet < Z.dialog && Z.dialog < Z.menu);
});

test('format and format:check cover the same tree', () => {
  // `format` without a path reformats the whole repo, so an agent fixing one
  // file used to rewrite thirty unrelated files into its diff.
  const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
  const targets = (script: string) =>
    script.split(/\s+/).filter((token) => token !== 'oxfmt' && !token.startsWith('--'));
  assert.deepEqual(targets(pkg.scripts.format), targets(pkg.scripts['format:check']));
});

function parseOverrides(yaml: string): Record<string, string> {
  const block = yaml.match(/^overrides:\n((?:[ \t]+.*\n?)+)/m);
  assert.ok(block, 'missing overrides block');
  const entries: Record<string, string> = {};
  for (const line of block[1].split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^(?:"([^"]+)"|([^:]+?)):\s*(?:"([^"]+)"|(\S+))$/);
    assert.ok(match, `unparseable override line: ${line}`);
    entries[match[1] ?? match[2].trim()] = match[3] ?? match[4];
  }
  return entries;
}

function parseImporterSpecifiers(lockfile: string) {
  const groups: Record<string, Record<string, string>> = {
    dependencies: {},
    devDependencies: {},
  };
  // pnpm 12 writes a pinned-packageManager lockfile as two YAML documents:
  // the first `importers:` block holds only config/packageManager deps and
  // the real specifiers sit in the second document. Merge every block.
  let inImporters = false;
  let group = '';
  let name = '';
  for (const line of lockfile.split('\n')) {
    if (/^importers:\s*$/.test(line)) {
      inImporters = true;
      group = '';
      name = '';
      continue;
    }
    if (inImporters && (/^[A-Za-z]/.test(line) || line === '---')) {
      inImporters = false;
      continue;
    }
    if (!inImporters) continue;
    const groupMatch = line.match(/^    (dependencies|devDependencies):\s*$/);
    if (groupMatch) {
      group = groupMatch[1];
      name = '';
      continue;
    }
    const nameMatch = line.match(/^      ('[^']+'|[^:\s]+):\s*$/);
    if (nameMatch) {
      name = nameMatch[1].replace(/^'|'/g, '');
      continue;
    }
    const specMatch = line.match(/^        specifier:\s*(\S+)\s*$/);
    if (specMatch && group && name) {
      groups[group][name] = specMatch[1];
      name = '';
    }
  }
  assert.ok(
    Object.keys(groups.dependencies).length > 0,
    'no importer dependencies parsed from lockfile'
  );
  return groups;
}

test('pnpm-lock.yaml overrides and specifiers match package.json and pnpm-workspace.yaml', () => {
  // A stale lockfile from another branch overwrote main's on 22 Dec 2026: it
  // dropped the react-redux override and the beta.26 specifiers, so
  // `pnpm install --frozen-lockfile` failed with ERR_PNPM_LOCKFILE_CONFIG_MISMATCH
  // on Vercel. Keep the three dependency files in step at unit-test speed.
  const pkg = JSON.parse(read('package.json')) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  const lockfile = read('pnpm-lock.yaml');
  assert.deepEqual(
    parseOverrides(lockfile),
    parseOverrides(read('pnpm-workspace.yaml')),
    'pnpm-lock.yaml overrides must equal pnpm-workspace.yaml overrides'
  );
  const importer = parseImporterSpecifiers(lockfile);
  assert.deepEqual(importer.dependencies, pkg.dependencies, 'lockfile dependencies out of date');
  assert.deepEqual(
    importer.devDependencies,
    pkg.devDependencies,
    'lockfile devDependencies out of date'
  );
});

test('browser QA checks launch Chrome with software WebGL for GPU-less runners', () => {
  // Headless Chrome refuses a WebGL context without SwiftShader when there is
  // no GPU (GitHub's runners). Both checks wait on window.citylitEngine, so
  // without these flags they died with "Waiting failed: 90000ms exceeded".
  const launcher = read('scripts/qaBrowser.mjs');
  assert.match(launcher, /'--enable-unsafe-swiftshader'/);
  assert.match(launcher, /'--use-angle=swiftshader'/);
  for (const script of ['scripts/check-offline.mjs', 'scripts/smoke-browser.mjs']) {
    const text = read(script);
    assert.match(text, /launchQaBrowser\(\)/, `${script} must launch Chrome through qaBrowser.mjs`);
    assert.doesNotMatch(text, /puppeteer\.launch\(/, `${script} bypasses the QA Chrome flags`);
  }
});

test('three.js version is pinned identically in package.json and pnpm-workspace.yaml', () => {
  const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
  const workspace = read('pnpm-workspace.yaml');
  const match = workspace.match(/^\s*three:\s*"([^"]+)"/m);
  assert.ok(match, 'pnpm-workspace.yaml must pin three override');
  assert.equal(pkg.dependencies.three, match[1]);
});

test('oxlint config enforces motion, effect, a11y, and component budget rules', () => {
  const cfg = JSON.parse(read('.oxlintrc.json')) as {
    plugins: string[];
    jsPlugins: string[];
    rules: Record<string, unknown>;
    overrides: Array<{ files: string[]; rules: Record<string, unknown> }>;
  };

  assert.ok(cfg.plugins.includes('jsx-a11y'));
  assert.ok(cfg.jsPlugins.includes('./tools/lint/citylit-rules.mjs'));
  assert.equal(cfg.rules['react/set-state-in-effect'], 'error');
  assert.equal(cfg.rules['react/no-deriving-state-in-effects'], 'error');
  assert.equal(cfg.rules['react/exhaustive-effect-dependencies'], 'error');
  assert.equal(cfg.rules['citylit/no-conditional-animate-presence'], 'error');
  assert.equal(cfg.rules['citylit/no-role-button'], 'error');
  assert.equal(cfg.rules['citylit/no-arbitrary-z-index'], 'error');
  assert.ok(cfg.rules['eslint/no-restricted-imports']);

  const componentBudget = cfg.overrides.find(
    (o) =>
      o.files.includes('src/components/**/*.tsx') &&
      Array.isArray(o.rules['eslint/max-lines']) &&
      Array.isArray(o.rules['eslint/complexity'])
  );
  assert.ok(componentBudget, 'must enforce default component max-lines and complexity budget');
  assert.deepEqual(componentBudget.rules['eslint/max-lines'], ['error', { max: 300 }]);
  assert.deepEqual(componentBudget.rules['eslint/complexity'], ['error', 16]);
});

test('citylit oxlint plugin flags conditional AnimatePresence, role="button", and arbitrary z-index', () => {
  const collectReports = (ruleName: keyof typeof citylitPlugin.rules, node: unknown) => {
    const reports: string[] = [];
    const visitor = citylitPlugin.rules[ruleName].create({
      report({ message }: { message: string }) {
        reports.push(message);
      },
    });
    for (const fn of Object.values(visitor)) {
      (fn as (n: unknown) => void)(node);
    }
    return reports;
  };

  const apReports = collectReports('no-conditional-animate-presence', {
    type: 'JSXElement',
    openingElement: {
      type: 'JSXOpeningElement',
      name: { type: 'JSXIdentifier', name: 'AnimatePresence' },
    },
    parent: { type: 'LogicalExpression' },
  });
  assert.equal(apReports.length, 1);

  const roleBtnReports = collectReports('no-role-button', {
    type: 'JSXOpeningElement',
    name: {
      type: 'JSXMemberExpression',
      object: { type: 'JSXIdentifier', name: 'm' },
      property: { type: 'JSXIdentifier', name: 'div' },
    },
    attributes: [
      {
        type: 'JSXAttribute',
        name: { type: 'JSXIdentifier', name: 'role' },
        value: { type: 'Literal', value: 'button' },
      },
    ],
  });
  assert.equal(roleBtnReports.length, 1);

  const zReports = collectReports('no-arbitrary-z-index', {
    type: 'JSXAttribute',
    name: { type: 'JSXIdentifier', name: 'className' },
    value: { type: 'Literal', value: 'fixed inset-0 z-[99]' },
  });
  assert.equal(zReports.length, 1);
});
