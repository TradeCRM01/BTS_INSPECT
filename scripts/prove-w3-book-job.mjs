import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';

const BASE = process.env.LOOK_BASE_URL || 'http://127.0.0.1:5173';
const OUT = process.env.LOOK_OUT || 'docs/look';
mkdirSync(OUT, { recursive: true });

function overflowMeasure() {
  const iw = window.innerWidth;
  const docSW = document.documentElement.scrollWidth;
  const bodySW = document.body.scrollWidth;
  let maxRight = 0;
  const overflows = [];
  const root = document.querySelector('.hub-quote-editor, .overlay-panel-xl, .hub-quote-sheet') || document.body;
  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width === 0 && rect.height === 0) continue;
        maxRight = Math.max(maxRight, rect.right);
        if (rect.right > iw) {
          overflows.push({ text: text.slice(0, 80), right: rect.right });
        }
      }
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      for (const child of node.childNodes) walk(child);
    }
  };
  walk(root);
  return {
    innerWidth: iw,
    docSW,
    bodySW,
    maxRight,
    overflows,
    overflow: docSW > iw || bodySW > iw || overflows.length > 0,
  };
}

async function walkEngine(engineName, launch) {
  let browser;
  try {
    browser = await launch();
  } catch (err) {
    return { engine: engineName, launched: false, error: String(err) };
  }
  const rows = [];
  const shots = [];
  try {
    const cases = [
      { id: 'accepted-no-job', path: '/quotes?id=audit-quote-convert&auditAuth=1', widths: [320, 375, 390, 1280] },
      { id: 'accepted-with-job', path: '/quotes?id=audit-quote-0042&auditAuth=1', widths: [390, 1280] },
    ];
    for (const spec of cases) {
      for (const width of spec.widths) {
        const height = width >= 1280 ? 800 : 844;
        const context = await browser.newContext({
          viewport: { width, height },
          deviceScaleFactor: 1,
          locale: 'en-AU',
          ...(width <= 400 ? { isMobile: true, hasTouch: true } : {}),
        });
        const page = await context.newPage();
        await page.goto(`${BASE}${spec.path}`, { waitUntil: 'networkidle', timeout: 45000 });
        await page.waitForSelector('.hub-quote-sheet', { timeout: 25000 });
        await page.waitForTimeout(400);
        const metrics = await page.evaluate(overflowMeasure);
        const header = await page.evaluate(() => {
          const book = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').trim() === 'Book job');
          const view = Array.from(document.querySelectorAll('a')).find(a => (a.textContent || '').trim() === 'View job');
          const more = document.querySelector('summary[aria-label="More"]');
          const convert = document.querySelector('.hub-quote-convert');
          return {
            book: !!book,
            view: view ? view.getAttribute('href') : null,
            more: !!more,
            convert: !!convert,
          };
        });
        const overflowOk = metrics.docSW <= metrics.innerWidth
          && metrics.bodySW <= metrics.innerWidth
          && metrics.maxRight <= metrics.innerWidth;
        const dest = `${OUT}/w3-book-job-${spec.id}-${width}-${engineName}.png`;
        if ((width === 390 || width === 1280) && engineName === 'chromium') {
          await page.screenshot({ path: dest, type: 'png', fullPage: false });
          shots.push(dest);
        }
        rows.push({
          engine: engineName,
          case: spec.id,
          width,
          overflowOk,
          ...metrics,
          header,
        });
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  return { engine: engineName, launched: true, rows, shots };
}

const chromiumResult = await walkEngine('chromium', () => chromium.launch({ headless: true }));
let webkitResult;
try {
  webkitResult = await walkEngine('webkit', () => webkit.launch({ headless: true }));
} catch (err) {
  webkitResult = { engine: 'webkit', launched: false, error: String(err) };
}

const payload = { chromium: chromiumResult, webkit: webkitResult };
writeFileSync(`${OUT}/w3-book-job-overflow.json`, `${JSON.stringify(payload, null, 2)}\n`);
const fail = [];
if (!chromiumResult.launched) fail.push(`chromium did not launch: ${chromiumResult.error}`);
else {
  for (const row of chromiumResult.rows || []) {
    if (row.width <= 390 && !row.overflowOk) fail.push(`chromium overflow ${row.case}@${row.width} ${JSON.stringify(row)}`);
  }
}
if (!webkitResult.launched) {
  console.error(`WebKit did not launch: ${webkitResult.error}`);
} else {
  for (const row of webkitResult.rows || []) {
    if (row.width <= 390 && !row.overflowOk) fail.push(`webkit overflow ${row.case}@${row.width} ${JSON.stringify(row)}`);
  }
}
console.log(JSON.stringify(payload, null, 2));
if (fail.length) {
  console.error(fail.join('\n'));
  process.exit(1);
}
