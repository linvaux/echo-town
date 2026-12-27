import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createMap } from '../server/map';
import { TownGrid } from '../server/pathfinding';

/**
 * EchoTown M4 end-to-end smoke test: real headless Chrome, real keyboard,
 * real WebSocket, real server. It walks the newcomer across town, talks via
 * the local-LLM-capable dialogue box, puts the day to bed and checks the
 * resulting newspaper, music toggle, camera modes and save file.
 */

const BASE = process.env.ECHOTOWN_URL ?? 'http://127.0.0.1:8787';
const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'data', 'screenshots');
const DATA_DIR = process.env.ECHOTOWN_DATA_DIR ? path.resolve(process.env.ECHOTOWN_DATA_DIR) : path.join(ROOT, 'data');
const SAVE_PATH = path.join(DATA_DIR, 'save.json');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const grid = new TownGrid(createMap());
fs.mkdirSync(SHOTS, { recursive: true });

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
  console.log(`  ok: ${message}`);
}

async function snapshot(): Promise<any> {
  const body = await api('/api/bootstrap');
  return body.snapshot;
}

interface WalkTarget {
  id: string;
  name: string;
  x: number;
  y: number;
  pathLength: number;
}

function pickClosestStationary(s: any): WalkTarget | null {
  let best: WalkTarget | null = null;
  const start = { x: Math.floor(s.player.x), y: Math.floor(s.player.y) };
  for (const resident of s.residents) {
    if (resident.moving || resident.status.key === 'sleep') continue;
    const path = grid.findPath(start, { x: Math.floor(resident.x), y: Math.floor(resident.y) });
    if (!path) continue;
    if (!best || path.length < best.pathLength) {
      best = { id: resident.id, name: resident.name, x: resident.x, y: resident.y, pathLength: path.length };
    }
  }
  return best;
}

/**
 * Drive the actual WASD keys towards a resident using the same A* street
 * network as the town. This exercises server-authoritative collision and
 * the WebSocket upstream, rather than teleporting the player in a test hook.
 */
async function walkNear(page: Page, target: WalkTarget): Promise<boolean> {
  const s = await snapshot();
  const path = grid.findPath(
    { x: Math.floor(s.player.x), y: Math.floor(s.player.y) },
    { x: Math.floor(target.x), y: Math.floor(target.y) },
  );
  if (!path) return false;
  const waypoints = path.map((t) => ({ x: t.x + 0.5, y: t.y + 0.5 }));
  const keyNames: Record<string, string> = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
  let held = new Set<string>();
  const setHeld = async (next: Set<string>) => {
    for (const code of held) if (!next.has(code)) await page.keyboard.up(keyNames[code]!);
    for (const code of next) if (!held.has(code)) await page.keyboard.down(keyNames[code]!);
    held = next;
  };
  let reached = false;
  let wi = 0;
  const deadline = Date.now() + 35_000;
  try {
    while (wi < waypoints.length && Date.now() < deadline) {
      const current = await snapshot();
      const dxToTarget = current.player.x - target.x;
      const dyToTarget = current.player.y - target.y;
      if (Math.hypot(dxToTarget, dyToTarget) <= 2.05) {
        reached = true;
        break;
      }
      const wp = waypoints[wi]!;
      const dx = wp.x - current.player.x;
      const dy = wp.y - current.player.y;
      if (Math.hypot(dx, dy) < 0.34) {
        wi++;
        continue;
      }
      const next = new Set<string>();
      if (dx > 0.08) next.add('KeyD');
      if (dx < -0.08) next.add('KeyA');
      if (dy > 0.08) next.add('KeyS');
      if (dy < -0.08) next.add('KeyW');
      await setHeld(next);
      await page.waitForTimeout(65);
    }
  } finally {
    await setHeld(new Set());
  }
  return reached;
}

// Start each UI smoke run from a clean morning.
await api('/api/reset', { method: 'POST', body: JSON.stringify({ confirm: true }) });

const browser: Browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-first-run', '--disable-features=Translate'],
});
const context = await browser.newContext({
  viewport: { width: 1920, height: 1080 },
  locale: 'zh-CN',
});
const page = await context.newPage();
const consoleErrors: string[] = [];
const pageErrors: string[] = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => pageErrors.push(String(error)));

try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.town-canvas', { timeout: 15_000 });
  await page.waitForSelector('.resident-row', { state: 'attached', timeout: 15_000 });
  await page.waitForFunction(
    () => Number(document.querySelector('.town-canvas')?.getAttribute('data-sprite-count')) >= 17,
    null,
    { timeout: 10_000 },
  );
  await page.waitForFunction(
    () => Number(document.querySelector('.town-canvas')?.getAttribute('data-building-sprite-count')) >= 15,
    null,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(900);

  console.log('EchoTown M4 UI smoke test');
  assert((await page.title()).includes('回声镇'), '页面标题包含回声镇');
  assert((await page.locator('.resident-row').count()) === 16, '居民列表显示 16 位居民');
  assert((await page.locator('.town-canvas').count()) === 1, '2D 地图画布已挂载');
  assert((await page.locator('.town-canvas').getAttribute('data-sprite-count')) === '17', '玩家与 16 位居民的手绘 PNG 精灵表全部加载');
  assert((await page.locator('.town-canvas').getAttribute('data-building-sprite-count')) === '15', '15 栋手绘建筑立面全部加载');
  assert((await page.locator('.task-chip').innerText()).includes('三句小镇的问候'), 'HUD 显示今天的委托');
  assert((await page.locator('.view-switch').innerText()).includes('跟随'), '默认镜头是跟随玩家的生活视角');
  assert((await page.locator('.player-coin').innerText()).includes('0'), 'HUD 显示玩家金币');
  assert((await snapshot()).player?.name === '小满', '服务端快照包含玩家化身小满');
  const bodyText = await page.locator('body').innerText();
  assert(!bodyText.includes('性能压榨仪') && !bodyText.includes('ENGINE ROOM'), '左下角的性能压榨仪已经从小镇界面移除');
  assert((await page.locator('.left-rail').getAttribute('aria-hidden')) === 'true', '默认收起街坊名册，把画面还给小镇');
  assert((await page.locator('.right-rail').getAttribute('aria-hidden')) === 'true', '默认收起档案与动态抽屉');
  assert((await page.locator('.rail-drawer.is-open').count()) === 0, '没有侧栏在占用主舞台');
  await page.screenshot({ path: path.join(SHOTS, '01-morning.png') });
  await page.locator('.toggle-btn', { hasText: '街坊' }).click();
  await page.waitForTimeout(450);
  assert((await page.locator('.right-rail').getAttribute('class'))?.includes('is-open'), '顶栏「街坊」打开居民档案与动态抽屉');
  assert((await page.locator('.inspector-title h2').innerText()).includes('林晚'), '默认选中居民档案是林晚');
  await page.screenshot({ path: path.join(SHOTS, '01b-journal-drawer.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  assert((await page.locator('.rail-drawer.is-open').count()) === 0, 'Esc 收起侧边抽屉');

  // Music is synthesized with Web Audio, starts on the first real gesture,
  // then toggles via the header music button.
  await page.keyboard.press('Shift');
  await page.waitForTimeout(800);
  assert(((await page.locator('.music-btn').getAttribute('class')) ?? '').includes('is-playing'), '首次按键后程序化背景音乐自动响起');
  await page.locator('.music-btn').click();
  await page.waitForTimeout(450);
  assert(!((await page.locator('.music-btn').getAttribute('class')) ?? '').includes('is-playing'), '音乐按钮可关闭音乐');
  assert((await page.locator('.music-btn').getAttribute('aria-pressed')) === 'false', '音乐按钮同步 aria-pressed=false');
  await page.locator('.music-btn').click();
  await page.waitForTimeout(700);
  assert(((await page.locator('.music-btn').getAttribute('class')) ?? '').includes('is-playing'), '再次点击音乐按钮恢复播放');
  assert((await page.locator('.music-btn').getAttribute('aria-pressed')) === 'true', '音乐按钮同步 aria-pressed=true');

  // Time controls through the real UI: 32x is the observer/stress speed.
  await page.locator('.speed-btn', { hasText: '32×' }).click();
  await page.waitForTimeout(700);
  assert((await page.locator('.speed-btn.is-active').innerText()).includes('32'), '点击后 32× 成为激活速度');
  const before = await snapshot();
  await page.waitForTimeout(2500);
  const after = await snapshot();
  assert(after.now > before.now + 50, '32× 压榨速度下模拟时钟快速前进');
  await page.locator('.speed-btn', { hasText: '1×' }).click();
  await page.waitForTimeout(450);
  assert((await page.locator('.speed-btn.is-active').innerText()).includes('1×'), '切回 1× 慢生活节奏');

  // Open the roster drawer, pick another resident, then inspect her tabs.
  await page.locator('.toggle-btn', { hasText: '名册' }).click();
  await page.waitForTimeout(450);
  assert((await page.locator('.left-rail').getAttribute('class'))?.includes('is-open'), '顶栏「名册」打开街坊名册');
  await page.locator('.resident-row', { hasText: '玛拉' }).click();
  await page.waitForTimeout(450);
  assert((await page.locator('.inspector-title h2').innerText()).includes('玛拉'), '点击列表可切换居民档案');
  assert((await page.locator('.left-rail').getAttribute('class'))?.includes('is-open') === false, '从名册选中居民后自动收起名册');
  assert((await page.locator('.right-rail').getAttribute('class'))?.includes('is-open'), '选中居民后自动展开街坊档案抽屉');
  assert((await page.locator('.portrait-inspector').count()) === 1, '居民档案使用手绘风 SVG 头像');
  await page.getByRole('tab', { name: /记忆碎片/ }).click();
  await page.waitForSelector('.memory-item', { timeout: 5000 });
  assert((await page.locator('.memory-item').count()) > 0, '记忆碎片标签可以打开');
  await page.getByRole('tab', { name: /关系网/ }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, '02-afternoon.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  assert((await page.locator('.rail-drawer.is-open').count()) === 0, 'Esc 收起街坊档案，把画面还给小镇');

  // Walk with real WASD keys to a stationary resident and press E.
  let s = await snapshot();
  let target = pickClosestStationary(s);
  assert(target != null, '能在工作地点找到停下来休息的居民');
  let walked = false;
  for (let attempt = 0; attempt < 2 && !walked && target; attempt++) {
    console.log(`  walking to ${target.name} (${target.pathLength} tiles)`);
    walked = await walkNear(page, target);
    if (!walked) {
      s = await snapshot();
      target = pickClosestStationary(s);
    }
  }
  assert(walked, '用 WASD 真实按键走到居民身边');
  await page.waitForTimeout(350);
  const prompt = page.locator('.interact-prompt');
  await prompt.waitFor({ state: 'visible', timeout: 5000 });
  assert((await prompt.innerText()).includes('聊聊天'), '靠近居民后出现 E 交谈提示');
  await page.screenshot({ path: path.join(SHOTS, '03-interact-prompt.png') });

  const beforeTalk = await snapshot();
  await page.keyboard.press('e');
  await page.waitForSelector('.dialogue-box[data-phase="choosing"]', { timeout: 30_000 });
  assert((await page.locator('.dialogue-choice').count()) === 3, '对话框给出三个可选的回应');
  const llmTag = await page.locator('.dialogue-llm-tag').count();
  const dialogueName = await page.locator('.dialogue-name').innerText();
  const greeting = await page.locator('.dialogue-greeting').innerText();
  assert(greeting.length > 6, '对话框揭示了居民的即兴开场白');
  assert((await snapshot()).speed === 0, '对话期间小镇时间暂停，居民不会走开');
  await page.screenshot({ path: path.join(SHOTS, '04-dialogue-choosing.png') });
  await page.keyboard.press('Digit1');
  await page.waitForSelector('.dialogue-box[data-phase="answered"]', { timeout: 10_000 });
  await page.waitForTimeout(300);
  assert((await page.locator('.dialogue-chat-log .dialogue-chat-line').count()) === 3, '对话记录包含开场白、玩家选择与居民回答');
  assert((await page.locator('.dialogue-chat-log .dialogue-npc-line').last().innerText()).length > 6, '选择回应后居民给出回答');
  assert((await page.locator('.dialogue-effects').innerText()).includes('好感'), '对话展示真实的感情变化');
  const afterTalk = await snapshot();
  assert(afterTalk.player.task.progress === 1, '对话推进今日委托进度');
  assert(afterTalk.player.talkedToday.length === 1, '玩家与一位居民交谈被记录');
  assert(afterTalk.events.some((e: any) => e.type === 'player_chat'), '对话进入小镇事件流');
  await page.screenshot({ path: path.join(SHOTS, '05-dialogue-answered.png') });
  const sayInput = page.locator('.dialogue-say-input');
  assert((await sayInput.count()) === 1, '回答之后出现自己的话输入框，可以继续自由聊天');
  const freeLine = '那明天我再来找你，带上我自己种的小萝卜。';
  await sayInput.fill(freeLine);
  await sayInput.press('Enter');
  await page.waitForFunction(
    () => document.querySelectorAll('.dialogue-chat-log .dialogue-chat-line').length >= 5,
    null,
    { timeout: 20_000 },
  );
  await page.waitForTimeout(350);
  assert((await page.locator('.dialogue-chat-log .dialogue-chat-line').count()) >= 5, '自由输入得到居民的即兴接话');
  assert((await page.locator('.dialogue-chat-log').innerText()).includes(freeLine), '玩家自己写的话进入对话记录');
  const freeReply = await page.locator('.dialogue-chat-log .dialogue-npc-line').last().innerText();
  assert(freeReply.length > 8, '自由对话的回应来自居民角色');
  const afterFree = await snapshot();
  assert(afterFree.events.filter((e: any) => e.type === 'player_chat').length >= 2, '自由对话也进入小镇记忆与事件流');
  assert((await page.locator('.dialogue-say-hint').innerText()).includes('记进心里'), '界面明确告诉玩家 AI 居民会记住对话');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, '05b-dialogue-free.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(550);
  assert((await page.locator('.dialogue-box').count()) === 0, 'Esc 结束玩家对话');
  assert((await snapshot()).speed === beforeTalk.speed, '结束对话后恢复对话前的世界速度');
  console.log(`  dialogue with ${dialogueName}; LLM tag=${llmTag}; free reply=${freeReply.slice(0, 44)}...`);

  // ── M3: plant the starter seeds, water them and go to sleep ────────────────
  await page.locator('.garden-btn').click();
  await page.waitForSelector('.garden-modal', { timeout: 5000 });
  await page.waitForTimeout(350);
  assert((await page.locator('.garden-plot').count()) === 6, '小院弹窗显示六块菜畦');
  assert((await page.locator('.garden-plot.is-locked').count()) === 2, '初始有两块荒地等待开垦');
  assert((await page.locator('.garden-plot[data-plot="plot-1"] .seed-pick-btn').count()) === 2, '初始种子袋里有萝卜和金盏花');
  for (const [plotId, cropId] of [
    ['plot-1', 'radish'],
    ['plot-4', 'radish'],
    ['plot-5', 'radish'],
    ['plot-2', 'marigold'],
  ] as const) {
    await page.locator(`.garden-plot[data-plot="${plotId}"] .seed-pick-btn[data-crop="${cropId}"]`).click();
    await page.waitForTimeout(260);
  }
  await page.locator('.garden-water-all').click();
  await page.waitForTimeout(420);
  let gardenState = await snapshot();
  assert(gardenState.player.garden.plots.filter((p: any) => p.cropId).length === 4, '在弹窗里把四块菜畦都种上了');
  assert(gardenState.player.garden.plots.filter((p: any) => p.watered).length === 4, '「全部浇水」让四块菜畦都喝饱了水');
  assert(gardenState.player.garden.seeds.radish === 0 && gardenState.player.garden.seeds.marigold === 0, '播种真实消耗了种子');
  await page.screenshot({ path: path.join(SHOTS, '13-garden-planted.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  assert((await page.locator('.garden-modal').count()) === 0, 'Esc 关闭小院弹窗');

  // Inject a rain event via the UI.
  await page.getByRole('button', { name: /来场雨/ }).click();
  await page.waitForTimeout(1500);
  const rainy = await snapshot();
  assert(rainy.weather === 'rain', '点击「来场雨」后天气变为 rain');
  await page.screenshot({ path: path.join(SHOTS, '06-rain.png') });

  // Inject a festival.
  await page.getByRole('button', { name: /星光节/ }).click();
  await page.waitForTimeout(1600);
  const festival = await snapshot();
  assert(festival.festivalUntil != null && festival.festivalUntil > festival.now, '点击「星光节」后开始节庆');
  await page.screenshot({ path: path.join(SHOTS, '07-festival.png') });

  // Rumor targets the currently selected resident (玛拉).
  await page.getByRole('button', { name: /放流言/ }).click();
  await page.waitForTimeout(800);
  const rumorState = await snapshot();
  assert(rumorState.events.some((e: any) => e.type === 'rumor' && e.agentIds.includes('mara')), '流言事件指向当前选中的居民');

  // Sleep through to the next morning from the header rest button.
  const beforeSleep = await snapshot();
  await page.locator('.rest-btn').click();
  await page.waitForSelector('.sleep-modal', { timeout: 5000 });
  await page.waitForTimeout(350);
  assert((await page.locator('.sleep-modal').innerText()).includes('把今天收进日记里'), '休息按钮打开一晚确认面板');
  await page.screenshot({ path: path.join(SHOTS, '08-sleep.png') });
  await page.locator('.sleep-confirm').click();
  await page.waitForSelector('.sleep-modal', { state: 'detached', timeout: 15_000 });
  await page.waitForTimeout(500);
  assert((await page.locator('.day-curtain').count()) === 1, '新一天有淡入淡出的晨光过场');
  await page.waitForTimeout(1400);
  await page.waitForSelector('.letter-modal', { timeout: 6000 });
  await page.waitForTimeout(350);
  const letterText = await page.locator('.letter-body').innerText();
  assert(letterText.length > 10, '清晨醒来收到一张由居民写下的短笺');
  assert((await page.locator('.letter-modal').innerText()).includes('晨间来信'), '晨间来信用信纸弹窗呈现');
  await page.screenshot({ path: path.join(SHOTS, '08b-morning-letter.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  assert((await page.locator('.letter-modal').count()) === 0, 'Esc 把来信收进日记');
  const morning = await snapshot();
  assert(morning.now > beforeSleep.now, '睡一觉后模拟时间推进到下一清晨');
  const morningMinute = ((morning.now % 1440) + 1440) % 1440;
  assert(morningMinute >= 7 * 60 && morningMinute < 7 * 60 + 30, '玩家在早上 07:00 左右被叫醒');
  assert(morning.player.x === 58.5 && morning.player.y === 27.2, '醒来后站在日报社门口');
  assert(morning.player.talkedToday.length === 0, '新的一天清空当日交谈记录');
  assert(morning.player.task?.progress === 0 && morning.player.task?.kind === 'talk_to', '新的一天发放新的委托');
  assert(morning.player.sleepCount === 1, '睡眠次数被写入玩家状态');
  assert(morning.speed === 1, '醒来后回到 1× 慢生活节奏');
  assert(morning.newspapers.length > 0, '跨过午夜后生成《回声镇日报》');
  assert(morning.events.some((e: any) => e.title.includes('早上好，小满')), '清晨事件流出现新一天问候');
  assert(morning.player.garden.plots.filter((p: any) => p.cropId && p.stage >= 1).length === 4, '浇过水的菜畦在夜里长大了');
  assert(morning.player.garden.plots.filter((p: any) => p.cropId === 'radish' && p.stage === 1).length === 3, '三块萝卜地已经成熟');
  assert(morning.events.some((e: any) => e.type === 'garden' && e.title.includes('小院晨光')), '清晨事件流出现小院生长消息');
  assert(morning.player.morningLetter?.text === letterText.trim(), '信箱里的来信与界面展示一致');
  assert((await page.locator('.letter-chip').count()) === 1, 'HUD 留下可重读来信的入口');
  console.log(`  morning letter from ${morning.player.morningLetter?.senderName}; source=${morning.player.morningLetter?.source}; text=${letterText.slice(0, 36)}...`);

  // ── M3: G opens the garden; harvest, sell and reinvest ───────────────────
  await page.keyboard.press('g');
  await page.waitForSelector('.garden-modal', { timeout: 5000 });
  await page.waitForTimeout(450);
  assert((await page.locator('.garden-plot[data-ready="true"]').count()) === 3, '小院提示三块成熟菜畦');
  assert((await page.locator('.garden-forecast').innerText()).includes('3 块菜畦成熟'), '预报栏提示今早的收成');
  await page.screenshot({ path: path.join(SHOTS, '14-garden-mature.png') });
  for (const plotId of ['plot-1', 'plot-4', 'plot-5']) {
    await page.locator(`.garden-plot[data-plot="${plotId}"] .garden-btn.is-harvest`).click();
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(300);
  let harvested = await snapshot();
  assert(harvested.player.garden.produce.radish === 3, '收获的萝卜进入收成篮');
  assert((await page.locator('.garden-basket-row').innerText()).includes('晨露萝卜'), '收成篮展示可出售的收成');
  await page.screenshot({ path: path.join(SHOTS, '15-garden-harvested.png') });
  assert((await page.locator('.garden-order').innerText()).includes('玛拉'), '小院订单显示玛拉想要两份晨露萝卜');
  assert((await page.locator('.garden-order-count').innerText()).includes('2/2'), '收成篮里的萝卜可以交付订单');
  await page.locator('.garden-order-btn').click();
  await page.waitForTimeout(500);
  let delivered = await snapshot();
  assert(delivered.player.coins === 26, '交付订单得到 18 金币货款加 8 金币加成');
  assert(delivered.player.garden.ordersCompleted === 1 && delivered.player.garden.order?.fulfilled === true, '订单完成状态被记录');
  assert(delivered.player.relationships.mara.affinity === 10, '交付订单让玛拉的好感 +4');
  assert(delivered.player.garden.produce.radish === 1, '交付订单扣除了两份收成');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, '15b-garden-order.png') });
  await page.locator('.garden-sell-all').click();
  await page.waitForTimeout(500);
  let sold = await snapshot();
  assert(sold.player.coins === 35, '订单之后剩下的一份萝卜也能卖出 9 金币');
  assert(sold.player.garden.totalEarned === 35, '累计收成收入包含订单货款与卖出所得');
  await page.locator('.garden-shop-row', { hasText: '晨露萝卜' }).locator('.garden-buy-btn').click();
  await page.waitForTimeout(450);
  sold = await snapshot();
  assert(sold.player.garden.seeds.radish === 1 && sold.player.coins === 31, '卖出收成后能再买一包萝卜种子');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '16-garden-reinvested.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  assert((await page.locator('.garden-modal').count()) === 0, 'Esc 关闭小院弹窗');
  console.log(`  garden flow: harvested=${sold.player.garden.totalHarvested}, orders=${sold.player.garden.ordersCompleted}, coins=${sold.player.coins}, seeds=${sold.player.garden.seeds.radish}`);

  // The newspaper modal should now show the day-one paper.
  await page.locator('.paper-btn').click();
  await page.waitForSelector('.paper-modal .paper', { timeout: 5000 });
  assert((await page.locator('.paper-headline').innerText()).length > 3, '日报弹窗显示头条');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, '09-newspaper.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  assert((await page.locator('.paper-modal').count()) === 0, 'Esc 关闭日报弹窗');

  // Settings modal opens and closes.
  await page.locator('.settings-btn').click();
  await page.waitForSelector('.settings-modal', { timeout: 5000 });
  assert((await page.locator('.settings-modal').innerText()).includes('本地 LLM'), '设置弹窗显示本地 LLM 配置');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, '10-settings.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  assert((await page.locator('.settings-modal').count()) === 0, 'Esc 关闭设置弹窗');

  // Pause via Space, then inspect the traditional whole-town view and hit-test it.
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  const pausedActive = await page.locator('.speed-switch .is-active').innerText();
  assert(pausedActive.includes('❚❚'), '空格键可暂停模拟');
  await page.locator('.view-switch').click();
  await page.waitForTimeout(1100);
  assert((await page.locator('.view-switch').innerText()).includes('全景'), 'V / 视角按钮可切换到全镇俯瞰');
  const paused = await snapshot();
  assert(paused.speed === 0, '暂停后居民保持不动便于玩家观察');
  const stationary = paused.residents.find((r: any) => !r.moving);
  if (stationary) {
    const box = await page.locator('.town-canvas').boundingBox();
    if (box) {
      const px = box.x + (stationary.x / 60) * box.width;
      const py = box.y + ((stationary.y - 14 / 24) / 36) * box.height;
      await page.mouse.move(px, py);
      await page.waitForTimeout(250);
      const tooltipVisible = (await page.locator('.map-tooltip').count()) > 0;
      console.log(`  overview canvas hover target ${stationary.name}; tooltip=${tooltipVisible}`);
      if (tooltipVisible) await page.screenshot({ path: path.join(SHOTS, '11-hover.png') });
      await page.mouse.click(px, py);
      await page.waitForTimeout(350);
      const picked = await page.locator('.inspector-title h2').innerText();
      assert(picked.includes(stationary.name), `全景视角点击${stationary.name}可切换档案`);
    }
  }
  await page.screenshot({ path: path.join(SHOTS, '12-town-overview.png') });

  // The autosave file should contain the real player state and morning.
  assert(fs.existsSync(SAVE_PATH), '自动存档 save.json 已写入');
  const saved = JSON.parse(fs.readFileSync(SAVE_PATH, 'utf8'));
  assert(saved.version === 1 && saved.player?.name === '小满' && saved.player.morningLetter?.text, '存档包含 M5 玩家、菜园与晨间来信');
  assert(saved.player.sleepCount >= 1 && Array.isArray(saved.residents) && saved.residents.length === 16, '存档保存了新一天的小镇与 16 位居民');

  const finalSnapshot = await snapshot();
  console.log(`  final: day ${Math.floor(finalSnapshot.now / 1440) + 1}, ${finalSnapshot.newspapers.length} newspapers, ${finalSnapshot.stats.conversations} conversations`);
  assert(consoleErrors.length === 0, `浏览器控制台没有 error（${consoleErrors.length} 个）`);
  assert(pageErrors.length === 0, `没有未捕获的页面异常（${pageErrors.length} 个）`);
  if (consoleErrors.length) console.log(consoleErrors);
  if (pageErrors.length) console.log(pageErrors);

  fs.writeFileSync(
    path.join(ROOT, 'data', 'ui-smoke-result.json'),
    JSON.stringify(
      {
        ok: true,
        checkedAt: new Date().toISOString(),
        consoleErrors,
        pageErrors,
        conversations: finalSnapshot.stats.conversations,
        dialogueName,
        llmTag: llmTag > 0,
        freeReply,
        morningLetterSource: morning.player.morningLetter?.source,
      },
      null,
      2,
    ),
  );
  console.log('UI_SMOKE_OK');
} finally {
  await browser.close();
}
