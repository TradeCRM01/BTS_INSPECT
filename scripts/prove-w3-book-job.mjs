import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';

const BASE = process.env.LOOK_BASE_URL || 'http://127.0.0.1:5173';
const OUT = process.env.LOOK_OUT || 'docs/look';
mkdirSync(OUT, { recursive: true });

const SINGLE_ROW_TOOLBAR_H = 64;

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

function headerGeometry() {
  const book = Array.from(document.querySelectorAll('button')).find(b => (b.textContent || '').trim() === 'Book job');
  const view = Array.from(document.querySelectorAll('a')).find(a => (a.textContent || '').trim() === 'View job');
  const more = document.querySelector('summary[aria-label="More"]');
  const convert = document.querySelector('.hub-quote-convert');
  const close = document.querySelector('.hub-quote-close');
  const toolbar = document.querySelector('.hub-quote-toolbar');
  const act = document.querySelector('.hub-quote-editor-act');
  const closeBox = close?.getBoundingClientRect();
  const moreBox = more?.getBoundingClientRect();
  const toolbarBox = toolbar?.getBoundingClientRect();
  const actBox = act?.getBoundingClientRect();
  const wrap = act ? getComputedStyle(act).flexWrap : null;
  return {
    book: !!book,
    view: view ? view.getAttribute('href') : null,
    more: !!more,
    convert: !!convert,
    closeTop: closeBox ? Math.round(closeBox.top) : null,
    moreTop: moreBox ? Math.round(moreBox.top) : null,
    closeLeft: closeBox ? Math.round(closeBox.left) : null,
    toolbarH: toolbarBox ? Math.round(toolbarBox.height) : null,
    actH: actBox ? Math.round(actBox.height) : null,
    flexWrap: wrap,
    closeSameRow: !!(closeBox && moreBox && Math.abs(closeBox.top - moreBox.top) <= 4),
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
      { id: 'accepted-with-job', path: '/quotes?id=audit-quote-0042&auditAuth=1', widths: [320, 375, 390, 1280] },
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
        const header = await page.evaluate(headerGeometry);
        const overflowOk = metrics.docSW <= metrics.innerWidth
          && metrics.bodySW <= metrics.innerWidth
          && metrics.maxRight <= metrics.innerWidth;
        const dest = `${OUT}/w3-book-job-${spec.id}-${width}-${engineName}.png`;
        if ((width === 320 || width === 390 || width === 1280) && (engineName === 'chromium' || engineName === 'webkit')) {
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
function gateEngine(result) {
  if (!result.launched) {
    fail.push(`${result.engine} did not launch: ${result.error}`);
    return;
  }
  for (const row of result.rows || []) {
    if (row.width <= 390 && !row.overflowOk) {
      fail.push(`${result.engine} overflow ${row.case}@${row.width} ${JSON.stringify(row)}`);
    }
    if (row.width === 320) {
      const h = row.header || {};
      if (!h.closeSameRow) {
        fail.push(`${result.engine} 320 Close not on header row ${row.case} closeTop=${h.closeTop} moreTop=${h.moreTop}`);
      }
      if (typeof h.toolbarH !== 'number' || h.toolbarH > SINGLE_ROW_TOOLBAR_H) {
        fail.push(`${result.engine} 320 toolbar height ${h.toolbarH} > ${SINGLE_ROW_TOOLBAR_H} ${row.case}`);
      }
    }
  }
}
gateEngine(chromiumResult);
gateEngine(webkitResult);
console.log(JSON.stringify(payload, null, 2));
if (fail.length) {
  console.error(fail.join('\n'));
  process.exit(1);
}
