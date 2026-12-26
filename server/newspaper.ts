import type { Newspaper, Resident, WorldEvent } from '../shared/types';
import type { Rng } from './rng';

export interface NewspaperInput {
  /** 1-based day number. */
  day: number;
  at: number;
  events: WorldEvent[];
  residents: Resident[];
  rng: Rng;
}

function speakerName(event: WorldEvent, id: string, residents: Resident[]): string {
  return residents.find((r) => r.id === id)?.name ?? '某位居民';
}

/**
 * A small, deterministic newsroom. It turns the day's event stream into a
 * four-column-townpaper-style digest. Later an LLM can rewrite the summary,
 * but the facts here come from the simulation itself.
 */
export function generateDailyNewspaper({ day, at, events, residents, rng }: NewspaperInput): Newspaper {
  const start = (day - 1) * 1440;
  const end = start + 1440;
  const todays = events.filter((e) => e.at >= start && e.at < end && e.type !== 'newspaper');
  const convos = todays.filter((e) => e.type === 'conversation');
  const festivals = todays.filter((e) => e.type === 'festival');
  const rumors = todays.filter((e) => e.type === 'rumor');
  const rainEvents = todays.filter((e) => e.type === 'weather');

  const socialCount = new Map<string, number>();
  for (const c of convos) {
    for (const id of c.agentIds) socialCount.set(id, (socialCount.get(id) ?? 0) + 1);
  }
  const rankedTalkers = [...socialCount.entries()].sort((a, b) => b[1] - a[1]);
  const topTalker = rankedTalkers[0];
  const topName = topTalker ? speakerName(convos[0]!, topTalker[0], residents) : '';

  const lastFestival = festivals.at(-1);
  const lastRumor = rumors.at(-1);
  const lastRain = rainEvents.at(-1);
  const rumorTargetId = lastRumor?.agentIds[0];
  const rumorTarget = rumorTargetId ? residents.find((r) => r.id === rumorTargetId) : undefined;

  let headline: string;
  if (lastFestival) headline = '星光落进喷泉里，整座小镇都亮了起来';
  else if (lastRumor && rumorTarget) headline = `一条关于${rumorTarget.name}的流言，让半条街都压低了声音`;
  else if (lastRain) headline = '一场雨路过回声镇，屋檐下长出了许多闲话';
  else if (topTalker) headline = `${topName}今天成了镇上最受欢迎的人`;
  else headline = '露水、面包，还有一个安静的午后';

  const weatherSentence = lastRain
    ? '午后下过一阵急雨，屋檐下多了几把临时借来的伞。'
    : '今天的风很轻，适合在喷泉边多坐一会儿。';
  const festivalSentence = lastFestival
    ? '入夜后，星环广场亮起灯串，奥托镇长宣布星光节开始，所有人都放下了手头的事。'
    : '';
  const rumorSentence = lastRumor
    ? `不过，一条关于${rumorTarget?.name ?? '某位居民'}的小道消息在人群里传开：${lastRumor.text.replace(/^有人小声说：/, '')}`
    : '';
  const talkSentence = topTalker
    ? `全镇今天一共响起 ${convos.length} 次街坊闲聊，${topName}以 ${topTalker[1]} 次对话成为当之无愧的“话匣子”。`
    : '今天的小镇很安静，连喷泉都放轻了声音。';
  const summary = `本报讯 这是回声镇的第 ${day} 天。${weatherSentence}${festivalSentence}${talkSentence}${rumorSentence}本报编辑部提醒您：明天出门前，记得和邻居说声早安。`;

  const highlights: string[] = [];
  const seen = new Set<string>();
  const push = (text: string) => {
    if (!text || seen.has(text) || highlights.length >= 4) return;
    seen.add(text);
    highlights.push(text);
  };
  for (const e of [...todays].reverse()) {
    if (e.type === 'festival' || e.type === 'rumor' || e.type === 'weather') push(e.title);
  }
  for (const c of [...convos].reverse()) {
    push(c.title);
    if (highlights.length >= 4) break;
  }
  if (highlights.length === 0) {
    push('晨露面包房的第一炉可颂在清晨出炉，香气飘过了半条街。');
    push('星环广场的喷泉照常升起，风把落叶吹成了一个圈。');
    push('十六盏窗户的灯，在夜里一盏一盏亮了起来。');
  }

  const quotedEvent = [...convos].reverse().find((e) => e.dialogue && e.dialogue.length > 0);
  let quote: Newspaper['quote'];
  if (quotedEvent?.dialogue?.length) {
    const line = quotedEvent.dialogue[quotedEvent.dialogue.length - 1]!;
    quote = { text: line.text, author: speakerName(quotedEvent, line.speakerId, residents) };
  } else {
    quote = { text: '把寻常的一天过好，就是小镇最大的新闻。', author: '本报编辑部' };
  }

  return {
    id: `paper-${day}`,
    day,
    at,
    title: '回声镇日报',
    edition: `第 ${day} 天 · 晚间版`,
    headline,
    summary,
    highlights,
    quote,
    source: 'rules',
  };
}
