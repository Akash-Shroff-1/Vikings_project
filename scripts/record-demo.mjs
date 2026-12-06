import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const PROJECT_ROOT = resolve(import.meta.dirname, '..');
const DEMO_DIR = join(PROJECT_ROOT, 'demo-videos');
const RAW_DIR = join(DEMO_DIR, 'raw');
const WEBM_OUT = join(DEMO_DIR, 'okghumo-2min-demo.webm');
const MP4_OUT = join(DEMO_DIR, 'okghumo-2min-demo.mp4');
const TARGET_URL = process.env.DEMO_URL || 'http://localhost:3000';

async function isServerReachable(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureServerRunning(url) {
  if (await isServerReachable(url)) {
    console.log(`Using running server at ${url}`);
    return null;
  }

  console.log(`Server not detected at ${url}. Starting temporary Next.js dev server...`);
  const devProc = spawn('npm', ['run', 'dev'], {
    cwd: PROJECT_ROOT,
    stdio: 'ignore',
    detached: true,
  });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await isServerReachable(url)) {
      console.log(`Temporary dev server ready at ${url}`);
      return devProc;
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  try {
    process.kill(-devProc.pid, 'SIGTERM');
  } catch {
    // Ignore cleanup errors
  }
  throw new Error(`Timed out waiting for ${url} to become reachable.`);
}

function hasLibx264(ffmpegBin) {
  try {
    const encoders = execFileSync(ffmpegBin, ['-encoders'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return encoders.includes('libx264');
  } catch {
    return false;
  }
}

function findFfmpegBinary() {
  const candidates = [];

  try {
    const pathBin = execFileSync('which', ['ffmpeg'], { encoding: 'utf8' }).trim();
    if (pathBin && existsSync(pathBin)) candidates.push(pathBin);
  } catch {
    // Ignore missing system ffmpeg
  }

  for (const fallbackPath of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    if (existsSync(fallbackPath) && !candidates.includes(fallbackPath)) {
      candidates.push(fallbackPath);
    }
  }

  for (const bin of candidates) {
    if (hasLibx264(bin)) return bin;
  }

  return null;
}

async function run() {
  mkdirSync(DEMO_DIR, { recursive: true });
  rmSync(RAW_DIR, { recursive: true, force: true });
  mkdirSync(RAW_DIR, { recursive: true });

  const startedServer = await ensureServerRunning(TARGET_URL);

  let browser;
  try {
    browser = await chromium.launch({
      headless: false,
      args: ['--enable-webgl', '--ignore-gpu-blocklist'],
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      recordVideo: {
        dir: RAW_DIR,
        size: { width: 1440, height: 900 },
      },
    });

    const page = await context.newPage();

    // Inject visual pointer, click ripple, and frosted dark-pine chapter caption pill
    await page.addInitScript(() => {
      let pendingCaptionText = '';

      const applyCaption = (text) => {
        pendingCaptionText = text || '';
        const pill = document.getElementById('__demo_caption_pill');
        if (!pill) return;

        if (!pendingCaptionText) {
          pill.style.opacity = '0';
          pill.style.transform = 'translateX(-50%) translateY(6px)';
          return;
        }

        pill.textContent = pendingCaptionText;
        pill.style.opacity = '1';
        pill.style.transform = 'translateX(-50%) translateY(0)';
      };

      window.__setDemoCaption = applyCaption;

      const mountOverlays = () => {
        if (document.getElementById('__demo_pointer')) return;

        const style = document.createElement('style');
        style.textContent = `
          #__demo_pointer {
            position: fixed;
            top: 0;
            left: 0;
            width: 18px;
            height: 18px;
            border-radius: 9999px;
            background: rgba(20, 20, 19, 0.22);
            border: 1.5px solid rgba(20, 20, 19, 0.72);
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
            transform: translate(-100px, -100px);
            pointer-events: none;
            z-index: 2147483647;
            transition: transform 40ms linear;
          }
          .__demo_ripple {
            position: fixed;
            width: 18px;
            height: 18px;
            border-radius: 9999px;
            border: 2px solid rgba(14, 58, 42, 0.72);
            background: rgba(14, 58, 42, 0.14);
            pointer-events: none;
            z-index: 2147483646;
            transform: translate(-50%, -50%) scale(0.9);
            opacity: 0.95;
            animation: __demo_ripple_anim 460ms ease-out forwards;
          }
          @keyframes __demo_ripple_anim {
            to {
              transform: translate(-50%, -50%) scale(2.5);
              opacity: 0;
            }
          }
          #__demo_caption_pill {
            position: fixed;
            bottom: 22px;
            left: 50%;
            transform: translateX(-50%) translateY(6px);
            background: rgba(14, 58, 42, 0.88);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            color: #F7F7F5;
            border: 1px solid rgba(255, 255, 255, 0.14);
            border-radius: 9999px;
            padding: 8px 18px;
            font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
            font-size: 13px;
            font-weight: 500;
            letter-spacing: 0.01em;
            box-shadow: 0 10px 28px -8px rgba(0, 0, 0, 0.35);
            pointer-events: none;
            z-index: 2147483645;
            opacity: 0;
            transition: opacity 260ms ease, transform 260ms ease;
            white-space: nowrap;
          }
        `;
        document.head.appendChild(style);

        const dot = document.createElement('div');
        dot.id = '__demo_pointer';
        document.body.appendChild(dot);

        const pill = document.createElement('div');
        pill.id = '__demo_caption_pill';
        document.body.appendChild(pill);

        if (pendingCaptionText) {
          applyCaption(pendingCaptionText);
        }

        window.addEventListener(
          'mousemove',
          (e) => {
            dot.style.transform = `translate(${e.clientX - 9}px, ${e.clientY - 9}px)`;
          },
          { passive: true },
        );

        window.addEventListener(
          'mousedown',
          (e) => {
            const ripple = document.createElement('div');
            ripple.className = '__demo_ripple';
            ripple.style.left = `${e.clientX}px`;
            ripple.style.top = `${e.clientY}px`;
            document.body.appendChild(ripple);
            setTimeout(() => ripple.remove(), 480);
          },
          { passive: true },
        );
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountOverlays);
      } else {
        mountOverlays();
      }
    });

    const startTime = Date.now();
    let cursorX = 720;
    let cursorY = 450;

    async function setCaption(text) {
      await page
        .evaluate((t) => {
          if (typeof window.__setDemoCaption === 'function') {
            window.__setDemoCaption(t);
          }
        }, text)
        .catch(() => {});
    }

    async function paceUntil(targetElapsedSec) {
      const remaining = targetElapsedSec * 1000 - (Date.now() - startTime);
      if (remaining > 0) {
        await page.waitForTimeout(remaining);
      }
    }

    async function smoothMove(targetX, targetY, durationMs = 450) {
      const steps = 20;
      const stepDelay = Math.max(10, Math.round(durationMs / steps));
      const startX = cursorX;
      const startY = cursorY;

      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const nextX = startX + (targetX - startX) * eased;
        const nextY = startY + (targetY - startY) * eased;
        await page.mouse.move(nextX, nextY);
        await page.waitForTimeout(stepDelay);
      }

      cursorX = targetX;
      cursorY = targetY;
    }

    async function smoothClick(locator) {
      await locator.waitFor({ state: 'visible', timeout: 15_000 });
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      if (!box) {
        throw new Error('Target element has no bounding box');
      }
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;

      await smoothMove(x, y, 450);
      await page.waitForTimeout(150);
      await page.mouse.click(x, y);
      await page.waitForTimeout(250);
    }

    async function smoothDrag(startX, startY, endX, endY, durationMs = 1400) {
      await smoothMove(startX, startY, 350);
      await page.waitForTimeout(100);
      await page.mouse.down();

      const steps = 32;
      const stepDelay = Math.max(15, Math.round(durationMs / steps));
      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const nextX = startX + (endX - startX) * eased;
        const nextY = startY + (endY - startY) * eased;
        await page.mouse.move(nextX, nextY);
        await page.waitForTimeout(stepDelay);
      }

      await page.mouse.up();
      cursorX = endX;
      cursorY = endY;
      await page.waitForTimeout(1000);
    }

    async function humanType(locator, text) {
      await smoothClick(locator);
      await locator.pressSequentially(text, { delay: 40 });
    }

    const incomingBubbles = page.locator(
      '#panel-customer .overflow-y-auto > div.flex.justify-start:not([role="status"])',
    );
    const checkingStatus = page.locator('#panel-customer [role="status"]');

    async function waitForBotReply(previousCount) {
      await page.waitForFunction(
        ({ selector, expectedMin }) => {
          const nodes = document.querySelectorAll(selector);
          return nodes.length >= expectedMin;
        },
        {
          selector:
            '#panel-customer .overflow-y-auto > div.flex.justify-start:not([role="status"])',
          expectedMin: previousCount + 1,
        },
        { timeout: 20_000 },
      );
      await checkingStatus.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
    }

    // -----------------------------------------------------------------------
    // Scene 1 — Clean Opening (0:00 – 0:07)
    // -----------------------------------------------------------------------
    console.log('Scene 1/8: Clean opening & reset...');
    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
    await setCaption('OkGhumo · Rule-Locked WhatsApp Desk for Adventure Operators');

    const resetBtn = page.getByRole('button', { name: 'Reset Saturday' });
    await smoothClick(resetBtn);
    await page.waitForTimeout(4000);
    await paceUntil(7);

    // -----------------------------------------------------------------------
    // Scene 2 — In-Phone WhatsApp Marketplace & Live Hold (0:07 – 0:26)
    // -----------------------------------------------------------------------
    console.log('Scene 2/8: In-phone WhatsApp Marketplace & live hold...');
    await setCaption('01 · Native WhatsApp Marketplace with Live Slot Inventory');

    const storeBtn = page.getByRole('button', { name: 'Browse Catalog' });
    await smoothClick(storeBtn);

    const catalogRegion = page.getByRole('region', { name: 'WhatsApp Business Catalog' });
    await catalogRegion.waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(600);

    const catalogScroll = catalogRegion.locator('.overflow-y-auto');
    const scrollBox = await catalogScroll.boundingBox();
    if (scrollBox) {
      await smoothMove(scrollBox.x + scrollBox.width / 2, scrollBox.y + scrollBox.height / 2, 350);
    }

    // Gentle scroll down and back up to showcase all Rishikesh photos & Add-ons
    for (let i = 0; i < 6; i += 1) {
      await catalogScroll.evaluate((el) => el.scrollBy({ top: 120, behavior: 'smooth' }));
      await page.waitForTimeout(260);
    }
    await page.waitForTimeout(500);
    for (let i = 0; i < 6; i += 1) {
      await catalogScroll.evaluate((el) => el.scrollBy({ top: -120, behavior: 'smooth' }));
      await page.waitForTimeout(240);
    }
    await page.waitForTimeout(300);

    // Select 16km River Rafting -> Sat 3:00 PM (4 open) -> bump guests 2 -> 4 (₹6,000 total)
    const selectRaftingBtn = catalogRegion.getByRole('button', { name: 'Select Slot' }).first();
    await smoothClick(selectRaftingBtn);

    const sheetSat3PmBtn = catalogRegion
      .locator('div.z-30 button', { hasText: 'Sat 3:00 PM' })
      .first();
    await smoothClick(sheetSat3PmBtn);

    const increaseGuestsBtn = catalogRegion.getByRole('button', { name: 'Increase guests' });
    await smoothClick(increaseGuestsBtn);
    await smoothClick(increaseGuestsBtn);
    await page.waitForTimeout(1500);

    const countBeforeHold = await incomingBubbles.count();
    const sendBookingBtn = catalogRegion.getByRole('button', {
      name: 'Send Booking Request to Chat',
    });
    await smoothClick(sendBookingBtn);
    await waitForBotReply(countBeforeHold);
    await page.waitForTimeout(3000);
    await paceUntil(26);

    // -----------------------------------------------------------------------
    // Scene 3 — Returning Group Memory & Zero Overbooking (0:26 – 0:40)
    // -----------------------------------------------------------------------
    console.log('Scene 3/8: Group memory & zero overbooking delta math...');
    await setCaption('02 · Group Memory (4 → 9 Guests) & Zero Overbooking Math');

    const chatInput = page.getByRole('textbox', { name: 'WhatsApp customer message' });
    const sendMsgBtn = page.getByRole('button', { name: 'Send message' });

    const countBeforeDelta = await incomingBubbles.count();
    await humanType(chatInput, 'Actually make it 9 people');
    await smoothClick(sendMsgBtn);
    await waitForBotReply(countBeforeDelta);
    await page.waitForTimeout(3500);
    await paceUntil(40);

    // -----------------------------------------------------------------------
    // Scene 4 — Hard Safety Lock + Clickable Trust Receipt (0:40 – 0:54)
    // -----------------------------------------------------------------------
    console.log('Scene 4/8: Hard safety enforcement & Trust Receipt...');
    await setCaption('03 · Deterministic Safety Enforcement + Clickable Trust Receipt');

    const countBeforeSafety = await incomingBubbles.count();
    await humanType(chatInput, "Can my 14yo son do bungee? He's 65kg");
    await smoothClick(sendMsgBtn);
    await waitForBotReply(countBeforeSafety);
    await page.waitForTimeout(1000);

    const safetyReceiptBtn = page
      .locator('#panel-customer')
      .getByRole('button', { name: 'Safety enforced' })
      .last();
    await smoothClick(safetyReceiptBtn);
    await page.waitForTimeout(3500);
    await paceUntil(54);

    // -----------------------------------------------------------------------
    // Scene 5 — Flirty/Funny Hinglish Bargaining + Self-Learning Desk (0:54 – 1:16)
    // -----------------------------------------------------------------------
    console.log('Scene 5/8: Hinglish bargaining & self-learning Owner Desk...');
    await setCaption('04 · Hinglish Bargaining Escalation & Self-Learning Owner Rules');

    const countBeforeBargain = await incomingBubbles.count();
    await humanType(chatInput, 'Bhaiya 6 log hain, ₹300 kam kar do');
    await smoothClick(sendMsgBtn);
    await waitForBotReply(countBeforeBargain);
    await page.waitForTimeout(2500);

    const ownerPanel = page.locator('#panel-owner');
    const fixedRateChip = ownerPanel.getByRole('button', { name: 'Fixed rate' }).first();
    await smoothClick(fixedRateChip);
    await page.waitForTimeout(1500);

    const approveTeachBtn = ownerPanel
      .getByRole('button', { name: /Approve & teach desk/ })
      .first();
    await smoothClick(approveTeachBtn);
    await page.waitForTimeout(2500);

    const rulesTab = ownerPanel.getByRole('tab', { name: /Rules/ });
    await smoothClick(rulesTab);
    await page.waitForTimeout(3000);
    await paceUntil(76);

    // -----------------------------------------------------------------------
    // Scene 6 — Full Owner Operations Tour (1:16 – 1:35)
    // -----------------------------------------------------------------------
    console.log('Scene 6/8: 8 PM Summary, Empty Seats & Weather Override...');
    await setCaption('05 · 8 PM Summary, Visual Empty Seats & 3 PM Weather Override');

    const summaryTab = ownerPanel.getByRole('tab', { name: /8 PM Summary/ });
    await smoothClick(summaryTab);
    await page.waitForTimeout(3500);

    const emptySeatsTab = ownerPanel.getByRole('tab', { name: /Empty Seats/ });
    await smoothClick(emptySeatsTab);
    await page.waitForTimeout(2500);

    const slotAlertBtn = ownerPanel.getByRole('button', { name: 'Send slot alert' }).first();
    await smoothClick(slotAlertBtn);
    await page.waitForTimeout(2000);

    const weatherTab = ownerPanel.getByRole('tab', { name: /Weather Cancel/ });
    await smoothClick(weatherTab);
    await page.waitForTimeout(600);

    const triggerRiverRiseBtn = ownerPanel.getByRole('button', {
      name: /Trigger 3 PM River Rise/,
    });
    await smoothClick(triggerRiverRiseBtn);
    await page.waitForTimeout(3500);

    const approveWeatherBtn = ownerPanel.getByRole('button', {
      name: /Approve & notify all/,
    });
    await smoothClick(approveWeatherBtn);
    await page.waitForTimeout(2500);
    await paceUntil(95);

    // -----------------------------------------------------------------------
    // Scene 7 — Immersive 3D Thrill Website Showcase (1:35 – 1:57)
    // -----------------------------------------------------------------------
    console.log('Scene 7/8: Navigating to 3D Thrill showcase...');
    await setCaption('06 · 3D Thrill — Interactive 3D Adventure Preview');

    const thrillLink = page.locator('a[href*="3d-thrill.vercel.app"]').first();
    await thrillLink.waitFor({ state: 'visible', timeout: 15_000 });
    await thrillLink.evaluate((el) => el.removeAttribute('target'));

    await Promise.all([
      page.waitForURL(/3d-thrill\.vercel\.app/, { waitUntil: 'domcontentloaded', timeout: 25_000 }),
      smoothClick(thrillLink),
    ]);

    await page.waitForTimeout(2500);
    await setCaption('06 · 3D Thrill — Interactive 3D Adventure Preview');

    const heroCanvas = page.locator('canvas').first();
    if (await heroCanvas.isVisible().catch(() => false)) {
      const cBox = await heroCanvas.boundingBox();
      if (cBox && cBox.width > 80 && cBox.height > 80) {
        const cx = cBox.x + cBox.width / 2;
        const cy = cBox.y + cBox.height / 2;
        await smoothDrag(cx - 140, cy, cx + 160, cy, 1400);
        await smoothDrag(cx + 120, cy + 35, cx - 110, cy - 45, 1400);
      }
    }

    for (let s = 0; s < 3; s += 1) {
      await page.evaluate(() => window.scrollBy({ top: 380, behavior: 'smooth' }));
      await page.waitForTimeout(1200);
    }

    const bungeeSceneBtn = page.getByRole('button', { name: /Bungee Jumping/i }).first();
    if (await bungeeSceneBtn.isVisible().catch(() => false)) {
      await smoothClick(bungeeSceneBtn);
      await page.waitForTimeout(2000);
    }

    const raftingSceneBtn = page.getByRole('button', { name: /River Rafting/i }).first();
    if (await raftingSceneBtn.isVisible().catch(() => false)) {
      await smoothClick(raftingSceneBtn);
      await page.waitForTimeout(2000);
    }

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await page.waitForTimeout(1500);
    await paceUntil(117);

    // -----------------------------------------------------------------------
    // Scene 8 — Clean Return & Closing Frame (1:57 – 2:00)
    // -----------------------------------------------------------------------
    console.log('Scene 8/8: Returning to OkGhumo Owner Desk for closing frame...');
    await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.waitForTimeout(800);
    await setCaption('Team Vikings · Bucketlistt Fills the Slots. OkGhumo Runs the Show.');
    await paceUntil(120);
    await page.waitForTimeout(600);

    const video = page.video();
    await context.close();
    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`Recording finished (${elapsedSec}s elapsed).`);

    if (video) {
      const recordedPath = await video.path();
      if (existsSync(recordedPath)) {
        rmSync(WEBM_OUT, { force: true });
        renameSync(recordedPath, WEBM_OUT);
        console.log(`Saved WebM video: ${WEBM_OUT}`);
      }
    }
    rmSync(RAW_DIR, { recursive: true, force: true });

    const ffmpegBin = findFfmpegBinary();
    if (ffmpegBin && existsSync(WEBM_OUT)) {
      console.log(`Converting WebM -> MP4 using ${ffmpegBin}...`);
      execFileSync(
        ffmpegBin,
        [
          '-y',
          '-i',
          WEBM_OUT,
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-crf',
          '18',
          '-movflags',
          '+faststart',
          MP4_OUT,
        ],
        { stdio: 'pipe' },
      );
      console.log(`Saved MP4 video: ${MP4_OUT}`);
    } else {
      console.warn('ffmpeg with libx264 not found on machine; skipping .mp4 conversion (WebM saved).');
    }

    if (existsSync(WEBM_OUT)) {
      const webmMb = (statSync(WEBM_OUT).size / (1024 * 1024)).toFixed(2);
      console.log(`WebM path: ${WEBM_OUT} (${webmMb} MB)`);
    }
    if (existsSync(MP4_OUT)) {
      const mp4Mb = (statSync(MP4_OUT).size / (1024 * 1024)).toFixed(2);
      console.log(`MP4 path: ${MP4_OUT} (${mp4Mb} MB)`);
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (startedServer?.pid) {
      try {
        process.kill(-startedServer.pid, 'SIGTERM');
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
