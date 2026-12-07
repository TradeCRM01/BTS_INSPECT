import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const WIDTHS = [320, 375, 390] as const;

type Engine = 'chromium' | 'webkit';

type BrowserHandle = {
  newPage: (opts?: { viewport?: { width: number; height: number } }) => Promise<{
    goto: (url: string) => Promise<unknown>;
    evaluate: <T>(fn: () => T) => Promise<T>;
    close: () => Promise<void>;
  }>;
  close: () => Promise<void>;
};

type TextHit = { text: string; right: number; innerWidth: number };

const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8');

function fixtureHtml(): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>${css}</style>
<style>
  body { margin: 0; background: #F5F0E6; }
</style>
</head>
<body>
  <div class="hub-invoice-sheet">
    <header class="hub-invoice-masthead">
      <div class="hub-invoice-masthead-brand"></div>
      <div class="hub-invoice-banner">
        <p class="hub-invoice-kicker">Invoice</p>
        <p class="hub-invoice-abn-nudge">
          Add your ABN so this prints as a tax invoice
          <a class="hub-invoice-abn-nudge-link" href="/settings/company#company-abn">Add ABN</a>
        </p>
        <h2 class="hub-invoice-editor-title">INV-0042</h2>
        <p class="hub-invoice-banner-meta">Draft · Due 8 Dec 2026</p>
      </div>
    </header>
  </div>
</body>
</html>`;
}

function textHits(): TextHit[] {
  const innerWidth = window.innerWidth;
  const hits: TextHit[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (text) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.width > 0.5 && r.height > 0.5 && r.right > innerWidth) {
          hits.push({ text: text.slice(0, 80), right: r.right, innerWidth });
        }
      }
    }
    node = walker.nextNode();
  }
  return hits;
}

const chromeCandidates = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/home/ubuntu/.cache/ms-playwright/chromium-1148/chrome-linux64/chrome',
  '/home/ubuntu/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((path): path is string => !!path && existsSync(path));

async function launchEngine(engine: Engine): Promise<BrowserHandle | { skipped: string }> {
  const errors: string[] = [];
  for (const spec of ['playwright', 'playwright-core']) {
    try {
      const mod = await import(spec) as Record<string, { launch: (opts: { headless: boolean; executablePath?: string }) => Promise<BrowserHandle> }>;
      const launcher = mod[engine];
      if (!launcher) {
        errors.push(`${spec}: no ${engine}`);
        continue;
      }
      const opts: { headless: boolean; executablePath?: string } = { headless: true };
      if (engine === 'chromium' && chromeCandidates[0]) opts.executablePath = chromeCandidates[0];
      return await launcher.launch(opts);
    } catch (err) {
      errors.push(`${spec}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { skipped: `${engine} launch failed: ${errors.join('; ')}` };
}

let chromiumBrowser: BrowserHandle | null = null;
let webkitBrowser: BrowserHandle | null = null;
let webkitSkip = '';
const fixtureUrl = pathToFileURL(join(mkdtempSync(join(tmpdir(), 'invoice-abn-nudge-')), 'sheet.html')).href;

beforeAll(async () => {
  writeFileSync(new URL(fixtureUrl), fixtureHtml());
  const chrome = await launchEngine('chromium');
  if ('skipped' in chrome) throw new Error(chrome.skipped);
  chromiumBrowser = chrome;
  const wk = await launchEngine('webkit');
  if ('skipped' in wk) webkitSkip = wk.skipped;
  else webkitBrowser = wk;
}, 60000);

afterAll(async () => {
  await chromiumBrowser?.close();
  await webkitBrowser?.close();
});

async function walk(browser: BrowserHandle, engine: Engine) {
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.goto(fixtureUrl);
    const hits = await page.evaluate(textHits);
    await page.close();
    expect(hits, `${engine} text past innerWidth at ${width}`).toEqual([]);
  }
}

describe('invoice sheet ABN nudge text-past-viewport', () => {
  it('Chromium 320/375/390: no text node client rect past innerWidth', async () => {
    expect(chromiumBrowser).toBeTruthy();
    await walk(chromiumBrowser!, 'chromium');
  }, 60000);

  it('WebKit 320/375/390: no text node client rect past innerWidth', async (ctx) => {
    if (!webkitBrowser) {
      console.warn(`WebKit did not launch on this VM — not counted as passed. ${webkitSkip || 'unknown'}`);
      ctx.skip();
      return;
    }
    await walk(webkitBrowser, 'webkit');
  }, 60000);
});
