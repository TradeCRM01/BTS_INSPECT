import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, webkit } from 'playwright';

const BASE = process.env.LOOK_BASE_URL || 'http://127.0.0.1:5173';
const OUT = process.env.LOOK_OUT || 'docs/look';
mkdirSync(OUT, { recursive: true });
mkdirSync('/opt/cursor/artifacts', { recursive: true });

const PRIMARY = `${BASE}/jobs/audit-doc-job?auditAuth=1&look=mark-done`;
const SECONDARY = `${BASE}/jobs/audit-doc-job?auditAuth=1&look=mark-done-jha`;

function cors() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
  };
}

async function stubSupabase(page) {
  await page.route(/YOUR_PROJECT_REF\.supabase\.co|supabase\.co/, async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (!/supabase|YOUR_PROJECT_REF/.test(url)) return route.continue();
    if (method === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: cors() });
    }
    if (/\/rest\/v1\/jobs/.test(url) && (method === 'PATCH' || method === 'POST')) {
      return route.fulfill({ status: 204, headers: { ...cors(), 'content-type': 'application/json' }, body: '' });
    }
    if (/\/rest\/v1\/job_visit_notes/.test(url) && method === 'POST') {
      const row = {
        id: 'look-note-1',
        company_id: '00000000-0000-0000-0000-000000000001',
        job_id: 'audit-doc-job',
        author_id: '00000000-0000-0000-0000-000000000002',
        author_name: 'QA',
        body: 'Done:\nHung the gates and tidied the posts.\n\nLeft to do:\nAll done',
        outcome: 'all_done',
        created_at: '2026-12-08T00:00:00.000Z',
      };
      return route.fulfill({
        status: 201,
        headers: { ...cors(), 'content-type': 'application/json' },
        body: JSON.stringify(row),
      });
    }
    return route.fulfill({
      status: 200,
      headers: { ...cors(), 'content-type': 'application/json' },
      body: '[]',
    });
  });
}

async function applySafeArea(page, top) {
  await page.addInitScript(() => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = ((q) => {
      if (String(q).includes('display-mode: standalone')) {
        return {
          matches: true,
          media: q,
          onchange: null,
          addListener() {},
          removeListener() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() { return false; },
        };
      }
      return orig(q);
    });
  });
  await page.addInitScript((inset) => {
    const re = /env\(\s*safe-area-inset-top(?:\s*,\s*[^)]+)?\s*\)/g;
    const patch = () => {
      for (const sheet of [...document.styleSheets]) {
        let rules;
        try { rules = [...sheet.cssRules]; } catch { continue; }
        for (const rule of rules) {
          if (!rule.style) continue;
          for (const prop of [...rule.style]) {
            const val = rule.style.getPropertyValue(prop);
            if (val.includes('safe-area-inset-top')) {
              rule.style.setProperty(prop, val.replace(re, `${inset}px`), rule.style.getPropertyPriority(prop));
            }
          }
        }
      }
    };
    document.addEventListener('DOMContentLoaded', patch);
    setTimeout(patch, 50);
    setTimeout(patch, 400);
  }, top);
}

function overflowReport() {
  const width = window.innerWidth;
  const textOverflow = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.textContent?.trim();
    if (!text) continue;
    const parent = node.parentElement;
    if (!parent) continue;
    if (parent.closest('[hidden], [role="tablist"], .job-sheet-tabs, .job-notes-tabs')) continue;
    const ps = getComputedStyle(parent);
    if (ps.display === 'none' || ps.visibility === 'hidden') continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()];
    for (const r of rects) {
      if (r.width < 1 || r.height < 1) continue;
      if (r.right > width + 1) {
        textOverflow.push({ text: text.slice(0, 40), right: Math.round(r.right), width });
      }
    }
  }
  const mark = document.querySelector('[data-mark-done]');
  const status = document.querySelector('select[aria-label="Job status"]');
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { h: Math.round(r.height), w: Math.round(r.width), top: Math.round(r.top) };
  };
  const header = document.querySelector('.hub-jobs-sheet-bar, .hub-jobs-document header, .hub-jobs-hero');
  return {
    innerWidth: width,
    docScroll: document.documentElement.scrollWidth,
    bodyScroll: document.body.scrollWidth,
    textOverflow: textOverflow.slice(0, 8),
    mark: box(mark),
    status: box(status),
    headerTop: header ? Math.round(header.getBoundingClientRect().top) : null,
    heroTop: (() => {
      const h = document.querySelector('.hub-jobs-hero');
      return h ? Math.round(h.getBoundingClientRect().top) : null;
    })(),
    primary: document.querySelector('.hub-jobs-tools .btn-primary')?.textContent?.trim() ?? null,
  };
}

async function openSheet(page, url) {
  await stubSupabase(page);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hub-jobs-hero', { timeout: 25000 });
  await page.waitForFunction(() => !document.querySelector('[data-job-next-held]'), null, { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

async function saveShot(page, name) {
  const a = `${OUT}/${name}.png`;
  const b = `/opt/cursor/artifacts/${name}.png`;
  await page.screenshot({ path: a, fullPage: false });
  await page.screenshot({ path: b, fullPage: false });
  return a;
}

const results = [];
const engines = [
  ['chromium', chromium],
  ['webkit', webkit],
];
const widths = [320, 375, 390, 1280];

let failed = false;

for (const [engineName, engine] of engines) {
  const browser = await engine.launch({
    headless: true,
    ...(engineName === 'chromium' ? { args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {}),
  });
  try {
    for (const width of widths) {
      const height = width >= 1280 ? 800 : 844;
      const context = await browser.newContext({
        viewport: { width, height },
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await openSheet(page, PRIMARY);
      const report = await page.evaluate(overflowReport);
      const phone = width <= 390;
      const checks = {
        engine: engineName,
        width,
        overflow: report.docScroll <= width && report.bodyScroll <= width && report.textOverflow.length === 0,
        markH: report.mark?.h ?? 0,
        statusH: report.status?.h ?? 0,
        tap44: phone ? (report.mark?.h >= 44 && report.status?.h >= 44) : true,
        primary: report.primary,
      };
      if (!checks.overflow || !checks.tap44) failed = true;
      results.push({ kind: 'sheet', ...checks, report });
      if (engineName === 'chromium' && (width === 390 || width === 1280)) {
        await saveShot(page, `w2-mark-done-scheduled-${width}`);
      }
      if (engineName === 'webkit' && width === 390) {
        await saveShot(page, `w2-mark-done-scheduled-390-webkit`);
      }

      if (width === 390 || width === 1280) {
        await page.getByRole('tab', { name: /Paperwork/ }).click();
        await page.waitForSelector('form.job-notes-compose textarea[data-visit-section="done"]', { state: 'visible', timeout: 8000 });
        const trayBox = await page.evaluate(() => {
          const width = window.innerWidth;
          const roots = [
            document.querySelector('form.job-notes-compose'),
            document.querySelector('.hub-jobs-tools'),
            document.querySelector('.hub-jobs-status-whisper'),
          ].filter(Boolean);
          const hits = [];
          for (const root of roots) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
            let node;
            while ((node = walker.nextNode())) {
              const text = node.textContent?.trim();
              if (!text) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              for (const r of range.getClientRects()) {
                if (r.width < 1) continue;
                if (r.right > width + 1) hits.push({ text: text.slice(0, 40), right: Math.round(r.right) });
              }
            }
          }
          return {
            docScroll: document.documentElement.scrollWidth,
            bodyScroll: document.body.scrollWidth,
            hits,
          };
        });
        const trayOk = trayBox.docScroll <= width && trayBox.bodyScroll <= width && trayBox.hits.length === 0;
        results.push({ kind: 'tray', engine: engineName, width, overflow: trayOk, ...trayBox });
        if (!trayOk) failed = true;
      }
      await context.close();
    }

    if (engineName === 'chromium') {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await openSheet(page, PRIMARY);
      await page.click('[data-mark-done]');
      await page.waitForTimeout(500);
      await saveShot(page, 'w2-mark-done-toast-390');
      await page.screenshot({ path: `${OUT}/w2-mark-done-toast-1280-hold.png`, fullPage: false }).catch(() => {});
      await context.close();

      const context1280 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page1280 = await context1280.newPage();
      await openSheet(page1280, PRIMARY);
      await page1280.click('[data-mark-done]');
      await page1280.waitForTimeout(500);
      await saveShot(page1280, 'w2-mark-done-toast-1280');
      await page1280.waitForFunction(() => document.querySelector('.hub-jobs-tools .btn-primary')?.textContent?.includes('Invoice'), null, { timeout: 8000 }).catch(() => {});
      await saveShot(page1280, 'w2-mark-done-invoice-1280');
      await context1280.close();

      const contextInv = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageInv = await contextInv.newPage();
      await openSheet(pageInv, PRIMARY);
      await pageInv.click('[data-mark-done]');
      await pageInv.waitForFunction(() => document.querySelector('.hub-jobs-tools .btn-primary')?.textContent?.includes('Invoice'), null, { timeout: 8000 }).catch(() => {});
      await saveShot(pageInv, 'w2-mark-done-invoice-390');
      await contextInv.close();

      const contextTray = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageTray = await contextTray.newPage();
      await openSheet(pageTray, PRIMARY);
      await pageTray.getByRole('tab', { name: /Paperwork/ }).click();
      await pageTray.fill('textarea[data-visit-section="done"]', 'Hung the gates and tidied the posts.');
      await pageTray.click('[data-outcome="all_done"]');
      await saveShot(pageTray, 'w2-mark-done-all-done-tray-390');
      await pageTray.click('button.job-visit-post');
      await pageTray.waitForTimeout(600);
      await saveShot(pageTray, 'w2-mark-done-all-done-toast-390');
      await contextTray.close();

      const contextTrayL = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const pageTrayL = await contextTrayL.newPage();
      await openSheet(pageTrayL, PRIMARY);
      await pageTrayL.getByRole('tab', { name: /Paperwork/ }).click();
      await pageTrayL.fill('textarea[data-visit-section="done"]', 'Hung the gates and tidied the posts.');
      await pageTrayL.click('[data-outcome="all_done"]');
      await saveShot(pageTrayL, 'w2-mark-done-all-done-tray-1280');
      await pageTrayL.click('button.job-visit-post');
      await pageTrayL.waitForTimeout(600);
      await saveShot(pageTrayL, 'w2-mark-done-all-done-toast-1280');
      await contextTrayL.close();

      const contextSec = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const pageSec = await contextSec.newPage();
      await openSheet(pageSec, SECONDARY);
      await saveShot(pageSec, 'w2-mark-done-secondary-390');
      await contextSec.close();
      const contextSecL = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const pageSecL = await contextSecL.newPage();
      await openSheet(pageSecL, SECONDARY);
      await saveShot(pageSecL, 'w2-mark-done-secondary-1280');
      await contextSecL.close();
    }

    const stand = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const standPage = await stand.newPage();
    await applySafeArea(standPage, 47);
    await openSheet(standPage, PRIMARY);
    await standPage.waitForTimeout(500);
    const standReport = await standPage.evaluate(overflowReport);
    const headerOk = (standReport.heroTop ?? 0) >= 47;
    results.push({ kind: 'standalone47', engine: engineName, headerOk, ...standReport });
    if (!headerOk) failed = true;
    if (engineName === 'chromium') await saveShot(standPage, 'w2-mark-done-standalone-47');
    await stand.close();
  } finally {
    await browser.close();
  }
}

writeFileSync(`${OUT}/w2-mark-done-a4.json`, JSON.stringify({ failed, results }, null, 2));
console.log(JSON.stringify({ failed, results }, null, 2));
if (failed) process.exit(1);
