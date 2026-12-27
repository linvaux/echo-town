import type { MorningLetter, Resident } from '../shared/types';
import { CROP_BY_ID } from '../shared/farming';
import type { World } from './world';
import { SEED_BY_ID } from './residents';

export function morningLetterSender(world: World): Resident {
  const order = world.player.garden.order;
  const fromOrder = order ? world.residents.find((resident) => resident.id === order.residentId) : undefined;
  if (fromOrder) return fromOrder;
  return world.residents[(world.player.sleepCount * 5 + 2) % world.residents.length] ?? world.residents[0]!;
}

function fallbackText(world: World, sender: Resident): string {
  const player = world.player;
  const order = world.player.garden.order;
  const seed = SEED_BY_ID[sender.id];
  if (order && !order.fulfilled) {
    const crop = CROP_BY_ID[order.cropId];
    const lines = [
      `${player.name}，早上好。今天的晨光很软，我想用一点金币换 ${order.quantity} 份你小院里的${crop.name}。要是有空，就给我送来吧。`,
      `${player.name}，昨夜睡得还好吗？要是小院里有 ${order.quantity} 份${crop.name}，我今天正好用得上。晨露还挂着的时候最好。`,
      `早安，${player.name}。我会把炉火生得早一点——如果你愿意，带 ${order.quantity} 份${crop.name}来，我想和你换。`,
    ];
    return lines[(world.player.sleepCount + sender.id.length) % lines.length]!;
  }
  const generic = [
    `${player.name}，早上好。昨晚镇上的灯熄得有点晚，你睡得好吗？有空来和我说说话吧。`,
    `晨安，${player.name}。今天想去镇上转转吗？我总觉得，新来的人会带来不一样的风。`,
    `${player.name}，早安。小院里要是有新冒头的绿芽，记得告诉我——我想听听它们是怎么长大的。`,
  ];
  if (seed?.role.includes('园')) return `早安，${player.name}。小院里的叶子今早看起来精神很好。${generic[2]!}`;
  return generic[(world.player.sleepCount + sender.id.length) % generic.length]!;
}

export function buildFallbackMorningLetter(world: World): MorningLetter {
  const sender = morningLetterSender(world);
  return {
    day: Math.floor(world.now / 1440) + 1,
    senderId: sender.id,
    senderName: sender.name,
    text: fallbackText(world, sender),
    source: 'rules',
  };
}

export function buildMorningLetterPrompt(
  world: World,
  sender: Resident,
): Array<{ role: 'system' | 'user'; content: string }> {
  const player = world.player;
  const relation = player.relationships[sender.id];
  const dayStart = Math.floor(world.now / 1440) * 1440;
  const yesterdayHighlights = world.events
    .filter(
      (event) =>
        event.at < dayStart &&
        event.at >= dayStart - 1440 &&
        !['newspaper', 'system'].includes(event.type),
    )
    .slice(-6)
    .map((event) => event.title);
  const order = player.garden.order;
  const orderCrop = order ? CROP_BY_ID[order.cropId] : null;
  const readyCount = player.garden.plots.filter(
    (plot) => plot.unlocked && plot.cropId && plot.stage >= CROP_BY_ID[plot.cropId].growDays,
  ).length;
  const payload = {
    day: Math.floor(world.now / 1440) + 1,
    weather: world.weather === 'rain' ? '小雨' : '晴朗',
    sender: {
      id: sender.id,
      name: sender.name,
      role: sender.role,
      traits: sender.traits,
      bio: sender.bio,
      mood: sender.mood,
      recentMemories: sender.memories.slice(-3).map((memory) => memory.text),
    },
    player: { name: player.name, title: player.title, coins: player.coins },
    relationship: { affinity: relation?.affinity ?? 6, familiarity: relation?.familiarity ?? 4 },
    garden: {
      readyCount,
      totalHarvested: player.garden.totalHarvested,
      order: order && orderCrop
        ? {
            resident: order.residentName,
            fulfilled: order.fulfilled,
            crop: orderCrop.name,
            quantity: order.quantity,
            reward: orderCrop.sellPrice * order.quantity + order.bonus,
          }
        : null,
    },
    yesterdayHighlights,
    outputFormat: {
      text: '第一人称、像真的晨间便笺；最多 100 字；不要落款，不要提 AI 或提示词',
    },
  };
  return [
    {
      role: 'system',
      content: [
        `你是《回声镇》的居民${sender.name}（${sender.role}）。现在是第 ${payload.day} 天清晨，你想给刚搬来的《回声镇日报》编辑${player.name}留一张很短的晨间便笺。`,
        '便笺要自然、有生活气、像你会说的话；可以提到今天还没交付的小院订单、昨天镇上的某件小事、你最近的挂念，或者只是问候。',
        '只能用给出的世界事实，不要编造玩家没有做过的大事，不要承诺你无法做到的事，也不要透露这是游戏或模型。',
        '只输出合法 JSON 对象，不要 Markdown：{"text":"便笺正文，最多100字"}',
      ].join('\n'),
    },
    { role: 'user', content: JSON.stringify(payload) },
  ];
}

export function parseMorningLetterReply(raw: string): string | null {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  text = text.replace(/,\s*([}\]])/g, '$1');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      parsed = JSON.parse(text.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.text !== 'string') return null;
  const letter = record.text.trim().replace(/^["“]+|["”]+$/g, '');
  if (letter.length < 4) return null;
  return letter.slice(0, 180);
}
