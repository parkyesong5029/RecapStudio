#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { HELP_SCENARIOS } from './scenario.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = path.join(ROOT, 'gui/help/img');
const CHROME_PATH = process.env.CHROME_PATH || '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const WORKSPACE = process.env.RECAP_CAPTURE_WORKSPACE || ROOT;
const PORT = Number(process.env.RECAP_HELP_PORT || 8791);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const VERIFY_DET = process.argv.includes('--verify-determinism');

function findRecapCoreBin() {
  if (process.env.RECAP_TEST_CORE) return path.resolve(process.env.RECAP_TEST_CORE);
  const cands = [
    path.join(ROOT, 'rust-core/target/release/recap-core'),
    path.join(ROOT, 'rust-core/target/debug/recap-core'),
    path.join(ROOT, 'bin/recap-core'),
  ];
  for (const c of cands) {
    if (process.platform === 'win32' && fs.existsSync(c + '.exe')) return c + '.exe';
    if (fs.existsSync(c)) return c;
  }
  throw new Error('recap-core 바이너리를 찾지 못했습니다.');
}

async function waitForServerReady(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return;
    } catch {
      // ignore
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`GUI server did not become ready at ${url}`);
}

async function settleAndInjectHighlight(page, sc) {
  await page.evaluate(async ({ sel, num }) => {
    await document.fonts.ready;
    // 커서 숨김 및 불필요한 토스트 닫기
    let st = document.getElementById('recap-capture-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'recap-capture-style';
      st.textContent = `
        *, *::before, *::after { cursor: none !important; caret-color: transparent !important; animation: none !important; transition: none !important; }
        .toast-container { display: none !important; }
        .recap-cap-highlight { outline: 2px solid var(--accent) !important; outline-offset: 2px !important; }
        .recap-cap-badge {
          position: fixed;
          width: 28px;
          height: 28px;
          border-radius: 999px;
          background: var(--accent);
          color: #FFFFFF;
          font-size: 12px;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 99999;
          pointer-events: none;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45);
        }
      `;
      document.head.appendChild(st);
    }
    document.querySelectorAll('.recap-cap-highlight').forEach((el) => el.classList.remove('recap-cap-highlight'));
    document.querySelectorAll('.recap-cap-badge').forEach((el) => el.remove());

    if (sel) {
      const el = document.querySelector(sel);
      if (el) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        el.classList.add('recap-cap-highlight');
        if (num) {
          const rect = el.getBoundingClientRect();
          const b = document.createElement('div');
          b.className = 'recap-cap-badge';
          b.textContent = num;
          b.style.left = `${Math.max(4, Math.min(window.innerWidth - 32, rect.left - 20))}px`;
          b.style.top = `${Math.max(4, Math.min(window.innerHeight - 32, rect.top - 20))}px`;
          document.body.appendChild(b);
        }
      }
    }

    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, { sel: sc.highlightSelector, num: sc.stepNum });
}

function clearHighlight(page) {
  return page.evaluate(() => {
    document.querySelectorAll('.recap-cap-highlight').forEach((el) => el.classList.remove('recap-cap-highlight'));
    document.querySelectorAll('.recap-cap-badge').forEach((el) => el.remove());
  });
}

async function runPass(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    locale: 'ko-KR',
  });
  const page = await context.newPage();

  const codec = await context.newPage();
  // 전체 화면과 확대 영역을 각각 브라우저에서 직접 캡처한다.
  async function writeWebp(png, name) {
    const webp = await codec.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext('2d').drawImage(image, 0, 0);
      for (let q = 0.92; q > 0.6; q -= 0.05) {
        const bytes = canvas.toDataURL('image/webp', q).split(',')[1];
        if (bytes.length * 0.75 < 400 * 1024) return bytes;
      }
      throw Error('캡처 그림이 400KB를 넘어요');
    }, png.toString('base64'));
    fs.writeFileSync(path.join(targetDir, name + '.webp'), Buffer.from(webp, 'base64'));
  }
  page.setDefaultTimeout(12000);
  // 온보딩 카드는 캡처 일관성을 위해 숨김 처리 후 필요 시 별도 제어
  await page.goto(BASE_URL, { waitUntil: 'load' });
  await page.waitForSelector('.topbar');
  await page.waitForFunction(() => document.querySelector('#sbSceneCountBadge').textContent !== '0');
  await page.waitForFunction(() => !document.querySelector('#mainVideoPlayer[src]') || document.querySelector('#mainVideoPlayer').readyState >= 1);
  await page.evaluate(async () => {
    const video = document.getElementById('mainVideoPlayer');
    if (video?.getAttribute('src')) {
      video.preload = 'auto';
      video.pause();
      video.currentTime = Math.min(Number.isFinite(video.duration) ? video.duration / 2 : 2, 26);
    }
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const ob = document.getElementById('helpOnboardingCard');
    if (ob) ob.hidden = true;

  });

  const captured = [];
  for (const sc of HELP_SCENARIOS) {
    console.log('[CAP]',sc.id);
    await sc.setup(page);
    await page.waitForSelector(sc.highlightSelector);
    await page.evaluate(() => {
      for (const im of document.querySelectorAll('img[src]')) im.loading = 'eager';
      for (const v of document.querySelectorAll('video[src]')) v.preload = 'auto';
    });
    await page.waitForFunction(() => {
      const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
      return ![...document.querySelectorAll('.spinner,.skeleton,[aria-busy="true"]')].some(visible)
        && [...document.querySelectorAll('video[src]')].every(v => v.readyState >= 2 && !v.seeking)
        && [...document.querySelectorAll('img[src]')].every(im => im.complete && im.naturalWidth > 0);
    }).catch(async e => {
      console.log(await page.evaluate(() => ({
        videos: [...document.querySelectorAll('video[src]')].map(v=>[v.src,v.readyState,v.error?.message]),
        images: [...document.querySelectorAll('img[src]')].filter(i=>!i.naturalWidth).map(i=>i.src),
      })));
      throw e;
    });
    await settleAndInjectHighlight(page, sc);
    const box = await page.locator(sc.highlightSelector).first().boundingBox();
    const w = Math.ceil(Math.max(600,box.width+160,(box.height+160)*1.6)/8)*8;
    if (w > 1000) throw Error('강조 대상이 너무 커요: '+sc.id+' '+w);
    const h = w*5/8;
    const x = Math.max(0,Math.min(1440-w,Math.round(box.x+(box.width-w)/2)));
    const y = Math.max(0,Math.min(900-h,Math.round(box.y+(box.height-h)/2)));
    await writeWebp(await page.screenshot({clip:{x,y,width:w,height:h},scale:'device'}),sc.id);
    await writeWebp(await page.screenshot({scale:'css'}),sc.id+'-full');
    captured.push(sc.id);
    await clearHighlight(page);
    if (sc.cleanup) {
      await sc.cleanup(page);
    }
  }

  await browser.close();

  return captured;
}

async function main() {
  const bin = findRecapCoreBin();
  const env = {
    ...process.env,
    RECAP_HELP_CAPTURE: '1',
    RECAP_MOCK_AGENTS: 'demo',
  };
  const srv = spawn(bin, ['gui', '--port', String(PORT), '--no-open'], {
    cwd: WORKSPACE,
    windowsHide: true,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServerReady(BASE_URL);
    await runPass(OUT_DIR);

    if (VERIFY_DET) {
      const detDir = path.join(ROOT, 'work/help_capture_det_run2');
      fs.rmSync(detDir, { recursive: true, force: true });
      await runPass(detDir);

      // 픽셀 차이율 검사 (<= 1.0%)
      execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
        '-c',
        `
import sys
from pathlib import Path
from PIL import Image, ImageChops

d1, d2 = Path(sys.argv[1]), Path(sys.argv[2])
max_diff = 0.0
for p1 in sorted(d1.glob('*.webp')):
    p2 = d2 / p1.name
    im1 = Image.open(p1).convert('RGB')
    im2 = Image.open(p2).convert('RGB')
    diff = ImageChops.difference(im1, im2)
    # 채널 평균 > 8 인 픽셀 비율 계산
    px = diff.get_flattened_data() if hasattr(diff,'get_flattened_data') else diff.getdata()
    changed = sum(1 for r, g, b in px if (r + g + b) > 24)
    pct = changed * 100.0 / (im1.width * im1.height)
    max_diff = max(max_diff, pct)
    print(f'[DET] {p1.name}: diff={pct:.4f}%')
    if pct > 1.0:
        raise SystemExit(f'Determinism exceeded 1.0% on {p1.name}: {pct:.4f}%')
print(f'[PASS] Determinism max_diff={max_diff:.4f}% <= 1.0%')
`,
        OUT_DIR,
        detDir,
      ], { stdio: 'inherit' });
      fs.rmSync(detDir, { recursive: true, force: true });
    }
  } finally {
    srv.kill('SIGTERM');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
