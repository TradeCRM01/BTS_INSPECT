import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSync } from 'esbuild';

export const ABN_NUDGE_WIDTHS = [320, 375, 390] as const;

export type AbnNudgeEngine = 'chromium' | 'webkit';

export type AbnNudgeBrowser = {
  newPage: (opts?: { viewport?: { width: number; height: number } }) => Promise<{
    goto: (url: string) => Promise<unknown>;
    evaluate: <T>(fn: () => T) => Promise<T>;
    close: () => Promise<void>;
  }>;
  close: () => Promise<void>;
};

export type AbnNudgeTextHit = { text: string; right: number; innerWidth: number };

const chromeCandidates = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  '/home/ubuntu/.cache/ms-playwright/chromium-1148/chrome-linux64/chrome',
  '/home/ubuntu/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((path): path is string => !!path && existsSync(path));

export function buildInvoiceSheetAbnKickerFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'invoice-abn-nudge-'));
  const entry = join(dir, 'harness.tsx');
  const bundle = join(dir, 'harness.js');
  const html = join(dir, 'sheet.html');
  writeFileSync(entry, `import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { InvoiceSheetAbnKicker } from ${JSON.stringify(join(process.cwd(), 'src/components/invoicing/InvoiceSheetAbnKicker.tsx'))};

createRoot(document.getElementById('root')!).render(
  <MemoryRouter>
    <div className="hub-invoice-sheet">
      <header className="hub-invoice-masthead">
        <div className="hub-invoice-banner">
          <InvoiceSheetAbnKicker abn={null} />
          <h2 className="hub-invoice-editor-title">INV-0042</h2>
        </div>
      </header>
    </div>
  </MemoryRouter>,
);
`);
  buildSync({
    absWorkingDir: process.cwd(),
    entryPoints: [entry],
    outfile: bundle,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    nodePaths: [join(process.cwd(), 'node_modules')],
    loader: { '.ts': 'ts', '.tsx': 'tsx' },
    define: { 'process.env.NODE_ENV': '"test"' },
  });
  const indexCss = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8');
  const firstBlock = (selector: string) => {
    const match = indexCss.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{[^}]+\\}`));
    return match?.[0] ?? '';
  };
  const sheetBlocks = [
    firstBlock('.hub-invoice-sheet'),
    firstBlock('.hub-invoice-masthead'),
    firstBlock('.hub-invoice-banner'),
    firstBlock('.hub-invoice-abn-nudge'),
    firstBlock('.hub-invoice-abn-nudge-link'),
  ].join('\n');
  writeFileSync(html, `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
html, body { margin: 0; background: #F5F0E6; font-family: system-ui, sans-serif; }
* { box-sizing: border-box; }
${sheetBlocks}
.hub-invoice-sheet { overflow: visible; }
.hub-invoice-masthead { grid-template-columns: minmax(0, 1fr); }
</style>
</head>
<body>
  <div id="root"></div>
  <script src="./harness.js"></script>
</body>
</html>`);
  return pathToFileURL(html).href;
}

export function invoiceAbnNudgeTextHits(): AbnNudgeTextHit[] {
  const innerWidth = window.innerWidth;
  const hits: AbnNudgeTextHit[] = [];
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

export async function launchAbnNudgeEngine(engine: AbnNudgeEngine): Promise<AbnNudgeBrowser> {
  const errors: string[] = [];
  for (const spec of ['playwright', 'playwright-core']) {
    try {
      const mod = await import(spec) as Record<string, { launch: (opts: { headless: boolean; executablePath?: string }) => Promise<AbnNudgeBrowser> }>;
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
  throw new Error(`${engine} launch failed: ${errors.join('; ')}`);
}

export async function walkInvoiceAbnNudge(browser: AbnNudgeBrowser, fixtureUrl: string, engine: AbnNudgeEngine) {
  const { expect } = await import('vitest');
  for (const width of ABN_NUDGE_WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.goto(fixtureUrl);
    const mounted = await page.evaluate(() => !!document.querySelector('.hub-invoice-abn-nudge-link'));
    expect(mounted, `${engine} mounted InvoiceSheetAbnKicker at ${width}`).toBe(true);
    const href = await page.evaluate(() => document.querySelector('.hub-invoice-abn-nudge-link')?.getAttribute('href'));
    expect(href).toBe('/settings/company#company-abn');
    const overflow = await page.evaluate(() => {
      const innerWidth = window.innerWidth;
      const link = document.querySelector('.hub-invoice-abn-nudge-link');
      const linkRight = link?.getBoundingClientRect().right ?? 0;
      const hits = [] as { text: string; right: number; innerWidth: number }[];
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
      return { hits, linkRight, innerWidth };
    });
    await page.close();
    expect(overflow.linkRight, `${engine} Add ABN right edge at ${width}`).toBeLessThanOrEqual(overflow.innerWidth);
    expect(overflow.hits, `${engine} text past innerWidth at ${width}`).toEqual([]);
  }
}
