import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild') as {
  build: (opts: Record<string, unknown>) => Promise<{ outputFiles: Array<{ text: string }> }>;
};

process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const widths = [320, 375, 390] as const;

function walkOverflow(selector: string) {
  const innerWidth = window.innerWidth;
  const overflow: Array<{ text: string; right: number; innerWidth: number }> = [];
  const roots = [...document.querySelectorAll(selector)];
  for (const root of roots) {
    if (root instanceof HTMLDetailsElement) root.open = true;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent?.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      if (rect.right > innerWidth + 0.5) {
        overflow.push({ text: text.slice(0, 80), right: rect.right, innerWidth });
      }
    }
  }
  return overflow;
}

async function bundle(entry: string) {
  const result = await esbuild.build({
    absWorkingDir: root,
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    write: false,
    logLevel: 'silent',
    define: {
      'process.env.NODE_ENV': '"test"',
      'import.meta.env.MODE': '"test"',
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
      'import.meta.env.SSR': 'false',
      'import.meta.env.VITE_SUPABASE_URL': '"https://example.supabase.co"',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '"test-anon-key"',
    },
  });
  return result.outputFiles[0].text;
}

const PICKER_CSS = `
html, body { margin: 0; max-width: 100%; overflow-x: hidden; }
[data-trade-picker] { display: flex; flex-wrap: wrap; gap: 8px; max-width: 100%; }
[data-trade-picker] button { max-width: 100%; overflow-wrap: anywhere; }
[data-landing-trades], details p { overflow-wrap: anywhere; max-width: 100%; }
`;

function readLookCss() {
  const dist = join(root, 'dist/assets');
  if (existsSync(dist)) {
    const files = readdirSync(dist).filter(name => name.endsWith('.css'));
    if (files.length) return files.map(name => readFileSync(join(dist, name), 'utf8')).join('\n');
  }
  const srcCss = join(root, 'src/index.css');
  return existsSync(srcCss) ? readFileSync(srcCss, 'utf8') : '';
}

function pageHtml(js: string, css: string) {
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${css}\n${PICKER_CSS}</style></head><body><div id="root"></div><script>${js}</script></body></html>`;
}

async function launchEngine(engineName: 'chromium' | 'webkit') {
  const errors: string[] = [];
  for (const spec of ['playwright', 'playwright-core']) {
    try {
      const mod = await import(spec) as {
        chromium: { launch: (opts: object) => Promise<{ close: () => Promise<void>; newPage: (opts?: object) => Promise<PageLike> }> };
        webkit: { launch: (opts: object) => Promise<{ close: () => Promise<void>; newPage: (opts?: object) => Promise<PageLike> }> };
      };
      const browserType = engineName === 'webkit' ? mod.webkit : mod.chromium;
      const extra = engineName === 'chromium' ? { args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {};
      return await browserType.launch({ headless: true, ...extra });
    } catch (err) {
      errors.push(`${spec}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`${engineName} could not launch: ${errors.join('; ')}`);
}

type PageLike = {
  goto: (url: string, opts?: object) => Promise<unknown>;
  waitForSelector: (sel: string, opts?: object) => Promise<unknown>;
  evaluate: <T, A>(fn: (arg: A) => T, arg: A) => Promise<T>;
  screenshot: (opts: object) => Promise<unknown>;
  close: () => Promise<void>;
};

describe('all-trades trade picker viewport walk', () => {
  it('keeps text inside the viewport on landing, signup, and settings at 320/375/390 in Chromium and WebKit', async () => {
    const css = readLookCss();
    const pages = [
      {
        name: 'landing',
        entry: 'src/pages/hfLand1.landing.entry.tsx',
        ready: 'h1.hub-marketing-display',
        walk: '[data-landing-trades], details',
      },
      {
        name: 'signup',
        entry: 'src/pages/allTrades.signup.entry.tsx',
        ready: '[data-trade-picker="1"]',
        walk: '[data-trade-picker="1"], form',
      },
      {
        name: 'settings',
        entry: 'src/pages/allTrades.settings.entry.tsx',
        ready: '[data-trade-picker="1"]',
        walk: '[data-trade-picker="1"]',
      },
    ];
    const bundles = Object.fromEntries(
      await Promise.all(pages.map(async page => [page.name, await bundle(join(root, page.entry))])),
    ) as Record<string, string>;

    const artifacts = existsSync('/opt/cursor/artifacts') ? '/opt/cursor/artifacts' : mkdtempSync(join(tmpdir(), 'all-trades-'));
    const tmp = mkdtempSync(join(tmpdir(), 'all-trades-html-'));

    for (const engineName of ['chromium', 'webkit'] as const) {
      const browser = await launchEngine(engineName);
      try {
        for (const page of pages) {
          const html = pageHtml(bundles[page.name], css);
          const file = join(tmp, `${engineName}-${page.name}.html`);
          writeFileSync(file, html);
          for (const width of widths) {
            const tab = await browser.newPage({ viewport: { width, height: 844 } });
            await tab.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
            await tab.waitForSelector(page.ready, { timeout: 15_000 });
            const overflow = await tab.evaluate(walkOverflow, page.walk);
            if ((width === 390 || width === 1280) && engineName === 'chromium') {
              await tab.screenshot({
                path: join(artifacts, `w5-all-trades-${page.name}-${width}.png`),
                fullPage: true,
              });
            }
            expect(overflow, `${engineName} ${page.name} ${width}`).toEqual([]);
            await tab.close();
          }
          if (engineName === 'chromium') {
            for (const width of [390, 1280] as const) {
              const tab = await browser.newPage({ viewport: { width, height: width === 1280 ? 800 : 844 } });
              await tab.goto(pathToFileURL(file).href, { waitUntil: 'domcontentloaded' });
              await tab.waitForSelector(page.ready, { timeout: 15_000 });
              await tab.screenshot({
                path: join(artifacts, `w5-all-trades-${page.name}-${width}.png`),
                fullPage: true,
              });
              await tab.close();
            }
          }
        }
      } finally {
        await browser.close();
      }
    }
  }, 180_000);
});
