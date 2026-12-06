import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const PROJECT_ROOT = resolve(import.meta.dirname, '..');
const DEMO_DIR = join(PROJECT_ROOT, 'demo-videos');
const RAW_DIR = join(DEMO_DIR, 'raw');
const WEBM_OUT = join(DEMO_DIR, 'okghumo-demo.webm');
const MP4_OUT = join(DEMO_DIR, 'okghumo-demo.mp4');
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
    const recordingStartMs = Date.now();

    // Minimalist visual pointer + click ripple overlay so viewers follow every action
    await page.addInitScript(() => {
      const mountPointer = () => {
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
        `;
        document.head.appendChild(style);

        const dot = document.createElement('div');
        dot.id = '__demo_pointer';
        document.body.appendChild(dot);

        let lastX = -100;
        let lastY = -100;

        window.addEventListener(
          'mousemove',
          (e) => {
            lastX = e.clientX;
            lastY = e.clientY;
            dot.style.transform = `translate(${lastX - 9}px, ${lastY - 9}px)`;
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
        document.addEventListener('DOMContentLoaded', mountPointer);
      } else {
        mountPointer();
      }
    });

    let cursorX = 720;
    let cursorY = 450;

    async function smoothMove(targetX, targetY, durationMs = 450) {
      const steps = 20;
      const stepDelay = Math.max(10, Math.round(durationMs / steps));
      const startX = cursorX;
      const startY = cursorY;

      for (let i = 1; i <= steps; i += 1) {
        const t = i / steps;
        // Ease in-out cubic for natural pointer glide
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

    async function smoothDrag(startX, startY, endX, endY, durationMs = 1200) {
      await smoothMove(startX, startY, 350);
      await page.waitForTimeout(100);
      await page.mouse.down();

      const steps = 30;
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
      await page.waitForTimeout(800);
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

      // Ensure "Checking rules..." spinner has fully cleared
      await checkingStatus.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
      await page.waitForTimeout(2200);
    }

    // -----------------------------------------------------------------------
    // 1. Clean Start (~2s)
    // -----------------------------------------------------------------------
    console.log('1/6 Opening app & resetting demo state...');
    await page.goto(TARGET_URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    const resetBtn = page.getByRole('button', { name: 'Reset Saturday' });
    await smoothClick(resetBtn);
    await page.waitForTimeout(1500);

    // -----------------------------------------------------------------------
    // 2. In-Phone WhatsApp Marketplace (~12s)
    // -----------------------------------------------------------------------
    console.log('2/6 Exploring In-Phone WhatsApp Marketplace...');
    const storeBtn = page.getByRole('button', { name: 'Browse Catalog' });
    await smoothClick(storeBtn);

    const catalogRegion = page.getByRole('region', { name: 'WhatsApp Business Catalog' });
    await catalogRegion.waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(650);

    const catalogScroll = catalogRegion.locator('.overflow-y-auto');
    const scrollBox = await catalogScroll.boundingBox();
    if (scrollBox) {
      await smoothMove(scrollBox.x + scrollBox.width / 2, scrollBox.y + scrollBox.height / 2, 350);
    }

    // Smooth scroll down to showcase all 3 Rishikesh activities + Add-ons, then back up
    for (let i = 0; i < 6; i += 1) {
      await catalogScroll.evaluate((el) => {
        el.scrollBy({ top: 115, behavior: 'smooth' });
      });
      await page.waitForTimeout(260);
    }
    await page.waitForTimeout(500);
    for (let i = 0; i < 6; i += 1) {
      await catalogScroll.evaluate((el) => {
        el.scrollBy({ top: -115, behavior: 'smooth' });
      });
      await page.waitForTimeout(240);
    }
    await page.waitForTimeout(350);

    // Click "Select Slot" on 16km River Rafting (first card)
    const selectRaftingBtn = catalogRegion.getByRole('button', { name: 'Select Slot' }).first();
    await smoothClick(selectRaftingBtn);

    // Quick-Hold slide-up sheet: pick "Sat 2:00 PM" and bump guests from 2 -> 4
    const sheetSat2PmBtn = catalogRegion
      .locator('div.z-30 button', { hasText: 'Sat 2:00 PM' })
      .first();
    await smoothClick(sheetSat2PmBtn);

    const increaseGuestsBtn = catalogRegion.getByRole('button', { name: 'Increase guests' });
    await smoothClick(increaseGuestsBtn);
    await smoothClick(increaseGuestsBtn);
    await page.waitForTimeout(1000);

    const countBeforeBooking = await incomingBubbles.count();
    const sendBookingBtn = catalogRegion.getByRole('button', {
      name: 'Send Booking Request to Chat',
    });
    await smoothClick(sendBookingBtn);
    await waitForBotReply(countBeforeBooking);
    await page.waitForTimeout(1200);

    // -----------------------------------------------------------------------
    // 3. Hard Safety Lock + Clickable Trust Receipt (~10s)
    // -----------------------------------------------------------------------
    console.log('3/6 Testing hard safety lock & Trust Receipt...');
    const chatInput = page.getByRole('textbox', { name: 'WhatsApp customer message' });
    const sendMsgBtn = page.getByRole('button', { name: 'Send message' });

    const countBeforeSafety = await incomingBubbles.count();
    await humanType(chatInput, "Can my 14yo son do bungee? He's 65kg");
    await smoothClick(sendMsgBtn);
    await waitForBotReply(countBeforeSafety);

    const safetyReceiptBtn = page
      .locator('#panel-customer')
      .getByRole('button', { name: 'Safety enforced' })
      .last();
    await smoothClick(safetyReceiptBtn);
    await page.waitForTimeout(2500);

    // -----------------------------------------------------------------------
    // 4. Hinglish Bargaining + Owner Approval + Self-Learning Rules (~15s)
    // -----------------------------------------------------------------------
    console.log('4/6 Testing Hinglish discount escalation & Owner Desk approval...');
    const countBeforeBargain = await incomingBubbles.count();
    await humanType(chatInput, 'Bhaiya 6 log hain, ₹300 kam kar do');
    await smoothClick(sendMsgBtn);
    await waitForBotReply(countBeforeBargain);

    const ownerPanel = page.locator('#panel-owner');
    const fixedRateChip = ownerPanel.getByRole('button', { name: 'Fixed rate' }).first();
    await smoothClick(fixedRateChip);
    await page.waitForTimeout(1000);

    const approveTeachBtn = ownerPanel
      .getByRole('button', { name: /Approve & teach desk/ })
      .first();
    await smoothClick(approveTeachBtn);
    await page.waitForTimeout(2000);

    const rulesTab = ownerPanel.getByRole('tab', { name: /Rules/ });
    await smoothClick(rulesTab);
    await page.waitForTimeout(2000);

    // -----------------------------------------------------------------------
    // 5. Owner Desk Full Tour (~15s)
    // -----------------------------------------------------------------------
    console.log('5/6 Touring 8 PM Summary, Empty Seats, and Weather Cancel...');
    const summaryTab = ownerPanel.getByRole('tab', { name: /8 PM Summary/ });
    await smoothClick(summaryTab);
    await page.waitForTimeout(2500);

    const emptySeatsTab = ownerPanel.getByRole('tab', { name: /Empty Seats/ });
    await smoothClick(emptySeatsTab);
    await page.waitForTimeout(2000);

    const slotAlertBtn = ownerPanel.getByRole('button', { name: 'Send slot alert' }).first();
    await smoothClick(slotAlertBtn);
    await page.waitForTimeout(1500);

    const weatherTab = ownerPanel.getByRole('tab', { name: /Weather Cancel/ });
    await smoothClick(weatherTab);
    await page.waitForTimeout(700);

    const triggerRiverRiseBtn = ownerPanel.getByRole('button', {
      name: /Trigger 3 PM River Rise/,
    });
    await smoothClick(triggerRiverRiseBtn);
    await page.waitForTimeout(2500);

    const approveWeatherBtn = ownerPanel.getByRole('button', {
      name: /Approve & notify all/,
    });
    await smoothClick(approveWeatherBtn);
    await page.waitForTimeout(2000);

    // -----------------------------------------------------------------------
    // 6. Seamless Transition into 3D Thrill (Same Recorded Tab) (~15s)
    // -----------------------------------------------------------------------
    console.log('6/7 Navigating into 3D Thrill showcase in same tab...');
    const thrillLink = page.locator('a[href*="3d-thrill.vercel.app"]').first();
    await thrillLink.waitFor({ state: 'visible', timeout: 15_000 });
    await thrillLink.evaluate((el) => el.removeAttribute('target'));

    await Promise.all([
      page.waitForURL(/3d-thrill\.vercel\.app/, { waitUntil: 'domcontentloaded', timeout: 25_000 }),
      smoothClick(thrillLink),
    ]);

    // Allow 3D WebGL canvas & assets to finish initializing, then hold 2s on hero
    await page.waitForTimeout(2500);
    await page.waitForTimeout(2000);

    const heroCanvas = page.locator('canvas').first();
    if (await heroCanvas.isVisible().catch(() => false)) {
      const cBox = await heroCanvas.boundingBox();
      if (cBox && cBox.width > 80 && cBox.height > 80) {
        const cx = cBox.x + cBox.width / 2;
        const cy = cBox.y + cBox.height / 2;
        await smoothDrag(cx - 140, cy, cx + 160, cy, 1200);
        await smoothDrag(cx + 120, cy + 35, cx - 110, cy - 45, 1200);
      }
    }

    // Smoothly scroll down in calm steps to explore the 3D Thrill Studio
    for (let s = 0; s < 3; s += 1) {
      await page.evaluate(() => {
        window.scrollBy({ top: 380, behavior: 'smooth' });
      });
      await page.waitForTimeout(600);
    }

    // Interact with 1-2 live 3D scene selector buttons if visible
    const bungeeSceneBtn = page.getByRole('button', { name: /Bungee Jumping/i }).first();
    if (await bungeeSceneBtn.isVisible().catch(() => false)) {
      await smoothClick(bungeeSceneBtn);
      await page.waitForTimeout(1800);
    }

    const raftingSceneBtn = page.getByRole('button', { name: /River Rafting/i }).first();
    if (await raftingSceneBtn.isVisible().catch(() => false)) {
      await smoothClick(raftingSceneBtn);
      await page.waitForTimeout(1800);
    }

    // Scroll gently back to top and hold 1.5s
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    await page.waitForTimeout(1500);

    // -----------------------------------------------------------------------
    // 7. Clean Return to OkGhumo Owner Desk (~3s)
    // -----------------------------------------------------------------------
    console.log('7/7 Returning to OkGhumo Owner Desk...');
    await page.goBack({ waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.waitForTimeout(1000);

    const decisionsTab = ownerPanel.getByRole('tab', { name: /Needs Decision/ });
    await smoothClick(decisionsTab);
    await page.waitForTimeout(2000);

    const video = page.video();
    await context.close();
    const durationSec = ((Date.now() - recordingStartMs) / 1000).toFixed(1);
    console.log(`Recording complete (${durationSec}s elapsed).`);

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
      try {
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
      } catch (err) {
        console.warn(
          `ffmpeg libx264 conversion failed (${err instanceof Error ? err.message : String(err)}); keeping WebM at ${WEBM_OUT}`,
        );
      }
    } else {
      console.warn('ffmpeg not found on machine; skipping .mp4 conversion (WebM saved).');
    }

    if (existsSync(WEBM_OUT)) {
      const webmMb = (statSync(WEBM_OUT).size / (1024 * 1024)).toFixed(2);
      console.log(`WebM size: ${webmMb} MB`);
    }
    if (existsSync(MP4_OUT)) {
      const mp4Mb = (statSync(MP4_OUT).size / (1024 * 1024)).toFixed(2);
      console.log(`MP4 size: ${mp4Mb} MB`);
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
