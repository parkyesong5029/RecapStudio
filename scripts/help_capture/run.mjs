#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { HELP_SCENARIOS } from './scenario.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT_DIR = path.join(ROOT, 'gui/help/img');
const CHROME_PATH = process.env.CHROME_PATH || '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome';
const PORT = Number(process.env.RECAP_HELP_PORT || 8791);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const VERIFY_DET = process.argv.includes('--verify-determinism');

function findRecapCoreBin() {
  const cands = [
    path.join(ROOT, 'rust-core/target/release/recap-core'),
    path.join(ROOT, 'rust-core/target/debug/recap-core'),
    path.join(ROOT, 'bin/recap-core'),
  ];
  for (const c of cands) {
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
          width: 22px;
          height: 22px;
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
          b.style.left = `${Math.max(4, Math.min(window.innerWidth - 26, rect.left - 8))}px`;
          b.style.top = `${Math.max(4, Math.min(window.innerHeight - 26, rect.top - 8))}px`;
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
  const tmpPngDir = path.join(ROOT, 'work/help_capture_png_tmp');
  fs.rmSync(tmpPngDir, { recursive: true, force: true });
  fs.mkdirSync(tmpPngDir, { recursive: true });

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

  // 온보딩 카드는 캡처 일관성을 위해 숨김 처리 후 필요 시 별도 제어
  await page.goto(BASE_URL, { waitUntil: 'load' });
  await page.waitForSelector('.topbar');
  await page.evaluate(async () => {
    await document.fonts.ready;
    const ob = document.getElementById('helpOnboardingCard');
    if (ob) ob.hidden = true;
    const hw = document.getElementById('hwBadge');
    if (hw) hw.textContent = 'NVENC RTX 3060';
  });

  const captured = [];
  for (const sc of HELP_SCENARIOS) {
    await sc.setup(page);
    await settleAndInjectHighlight(page, sc);
    const pngPath = path.join(tmpPngDir, `${sc.id}.png`);
    await page.screenshot({ path: pngPath });
    captured.push(sc.id);
    await clearHighlight(page);
    if (sc.cleanup) {
      await sc.cleanup(page);
    }
  }

  await browser.close();

  // Pillow로 2x PNG -> 1440px 폭 WebP 품질 85 일괄 변환 (300KB 이하 검증)
  execFileSync('python3', [
    '-c',
    `
import sys
from pathlib import Path
from PIL import Image
src = Path(sys.argv[1])
dst = Path(sys.argv[2])
for p in sorted(src.glob('*.png')):
    im = Image.open(p).convert('RGB')
    if im.width != 1440:
        nh = round(im.height * (1440 / im.width))
        im = im.resize((1440, nh), Image.Resampling.LANCZOS)
    out = dst / (p.stem + '.webp')
    im.save(out, 'WEBP', quality=85, method=6)
    kb = out.stat().st_size / 1024
    print(f'[CAP] {out.name}: {im.width}x{im.height}, {kb:.1f}KB')
    if kb > 300:
        # 300KB 초과 시 품질 78로 재압축
        im.save(out, 'WEBP', quality=78, method=6)
`,
    tmpPngDir,
    targetDir,
  ], { stdio: 'inherit' });

  fs.rmSync(tmpPngDir, { recursive: true, force: true });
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
    cwd: ROOT,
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
      execFileSync('python3', [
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
    px = diff.getdata()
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
