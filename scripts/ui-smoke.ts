import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.ECHOTOWN_URL ?? 'http://127.0.0.1:8787';
const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'data', 'screenshots');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.join(ROOT, 'data', 'chrome-smoke');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(PROFILE, { recursive: true });

async function api(pathname: string, init?: RequestInit): Promise<any> {
  const response = await fetch(`${BASE}${pathname}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!response.ok) throw new Error(`${pathname} -> ${response.status}: ${await response.text()}`);
  return response.json();
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`ASSERT FAILED: ${message}`);
  console.log(`  ✓ ${message}`);
}

async function snapshot(): Promise<any> {
  const body = await api('/api/bootstrap');
  return body.snapshot;
}

// Start each UI smoke run from a clean morning.
await api('/api/reset', { method: 'POST', body: JSON.stringify({ confirm: true }) });

const context = await chromium.launchPersistentContext(PROFILE, {
  executablePath: CHROME,
  // Headless keeps the test deterministic even if someone is using the desktop.
  headless: true,
  viewport: { width: 1920, height: 1080 },
  args: ['--no-first-run', '--disable-features=Translate'],
});
const page = context.pages()[0] ?? (await context.newPage());
const consoleErrors: string[] = [];
const pageErrors: string[] = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));

try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.town-canvas', { timeout: 15000 });
  await page.waitForSelector('.resident-row', { timeout: 15000 });
  await page.waitForTimeout(900);

  console.log('EchoTown UI smoke test');
  assert((await page.title()).includes('回声镇'), '页面标题包含回声镇');
  assert((await page.locator('.resident-row').count()) === 16, '居民列表显示 16 位居民');
  assert((await page.locator('.town-canvas').count()) === 1, '2D 地图画布已挂载');
  const initialName = await page.locator('.inspector-title h2').innerText();
  assert(initialName.includes('林晚'), '默认选中居民档案是林晚');
  await page.screenshot({ path: path.join(SHOTS, '01-morning.png') });

  // Speed controls through the real UI.
  await page.locator('.speed-btn', { hasText: '8×' }).click();
  await page.waitForTimeout(700);
  assert((await page.locator('.speed-btn.is-active').innerText()).includes('8'), '点击后 8× 成为激活速度');
  const before = await snapshot();
  await page.waitForTimeout(2500);
  const after = await snapshot();
  assert(after.now > before.now + 50, '8× 速度下模拟时钟快速前进');

  // Select another resident from the list.
  await page.locator('.resident-row', { hasText: '玛拉' }).click();
  await page.waitForTimeout(300);
  const maraName = await page.locator('.inspector-title h2').innerText();
  assert(maraName.includes('玛拉'), '点击列表可切换居民档案');
  await page.waitForTimeout(200);
  assert((await page.locator('.inspector-title h2').innerText()).includes('玛拉'), '选中状态在实时刷新中保持稳定');

  // Tab switch inside the inspector.
  await page.getByRole('tab', { name: /记忆碎片/ }).click();
  await page.waitForSelector('.memory-item', { timeout: 5000 });
  assert((await page.locator('.memory-item').count()) > 0, '记忆碎片标签可以打开');
  await page.getByRole('tab', { name: /关系网/ }).click();

  // Let the day unfold at 8×. Warm into afternoon/evening.
  await page.waitForTimeout(13000);
  const evening = await snapshot();
  console.log(`  day ${Math.floor(evening.now / 1440) + 1}, time ${Math.floor(evening.now % 1440)}, conversations ${evening.stats.conversations}, events ${evening.events.length}`);
  assert(evening.events.some((e: any) => e.type === 'conversation'), '一天中出现了居民之间的对话');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, '02-afternoon.png') });

  // Inject a rain event via the UI.
  await page.getByRole('button', { name: /来场雨/ }).click();
  await page.waitForTimeout(1600);
  const rainy = await snapshot();
  assert(rainy.weather === 'rain', '点击「来场雨」后天气变为 rain');
  await page.screenshot({ path: path.join(SHOTS, '03-rain.png') });

  // Inject a festival.
  await page.getByRole('button', { name: /星光节/ }).click();
  await page.waitForTimeout(1700);
  const festival = await snapshot();
  assert(festival.festivalUntil != null && festival.festivalUntil > festival.now, '点击「星光节」后开始节庆');
  await page.screenshot({ path: path.join(SHOTS, '04-festival.png') });

  // Rumor targets the currently selected resident (玛拉).
  await page.getByRole('button', { name: /放流言/ }).click();
  await page.waitForTimeout(800);
  const rumorState = await snapshot();
  assert(rumorState.events.some((e: any) => e.type === 'rumor' && e.agentIds.includes('mara')), '流言事件指向当前选中的居民');

  // Wait for midnight, then check the newspaper modal.
  let paperReady = false;
  for (let i = 0; i < 60; i++) {
    const s = await snapshot();
    if (s.newspapers.length > 0) {
      paperReady = true;
      break;
    }
    await page.waitForTimeout(500);
  }
  assert(paperReady, '跨过午夜后生成《回声镇日报》');
  await page.waitForTimeout(600);
  await page.locator('.paper-btn').click();
  await page.waitForSelector('.paper-modal .paper', { timeout: 5000 });
  assert((await page.locator('.paper-headline').innerText()).length > 3, '日报弹窗显示头条');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '05-newspaper.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  assert((await page.locator('.paper-modal').count()) === 0, 'Esc 关闭日报弹窗');

  // Settings modal opens and closes.
  await page.locator('.settings-btn').click();
  await page.waitForSelector('.settings-modal', { timeout: 5000 });
  assert((await page.locator('.settings-modal').innerText()).includes('本地 LLM'), '设置弹窗显示本地 LLM 配置');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(SHOTS, '06-settings.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  assert((await page.locator('.settings-modal').count()) === 0, 'Esc 关闭设置弹窗');

  // Pause via Space keyboard shortcut.
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  const paused = await page.locator('.speed-switch .is-active').innerText();
  assert(paused.includes('❚❚'), '空格键可暂停模拟');

  // Canvas hit-testing: click a stationary resident on the map.
  const s = await snapshot();
  const stationary = s.residents.find((r: any) => !r.moving && r.id !== 'mara') ?? s.residents.find((r: any) => !r.moving);
  if (stationary) {
    const box = await page.locator('.town-canvas').boundingBox();
    if (box) {
      const px = box.x + (stationary.x / 60) * box.width;
      const py = box.y + ((stationary.y - 14 / 24) / 36) * box.height;
      await page.mouse.move(px, py);
      await page.waitForTimeout(250);
      const tooltipVisible = (await page.locator('.map-tooltip').count()) > 0;
      console.log(`  canvas hover target ${stationary.name}; tooltip=${tooltipVisible}`);
      if (tooltipVisible) await page.screenshot({ path: path.join(SHOTS, '07-hover.png') });
      await page.mouse.click(px, py);
      await page.waitForTimeout(350);
      const picked = await page.locator('.inspector-title h2').innerText();
      assert(picked.includes(stationary.name), `点击地图上的${stationary.name}可切换档案`);
    }
  }

  const finalSnapshot = await snapshot();
  console.log(`  final: day ${Math.floor(finalSnapshot.now / 1440) + 1}, ${finalSnapshot.newspapers.length} newspapers, ${finalSnapshot.stats.conversations} conversations`);
  assert(consoleErrors.length === 0, `浏览器控制台没有 error（${consoleErrors.length} 个）`);
  assert(pageErrors.length === 0, `没有未捕获的页面异常（${pageErrors.length} 个）`);
  if (consoleErrors.length) console.log(consoleErrors);
  if (pageErrors.length) console.log(pageErrors);

  fs.writeFileSync(
    path.join(ROOT, 'data', 'ui-smoke-result.json'),
    JSON.stringify({ ok: true, checkedAt: new Date().toISOString(), consoleErrors, pageErrors, conversations: finalSnapshot.stats.conversations }, null, 2),
  );
  console.log('UI_SMOKE_OK');
} finally {
  await context.close();
}
