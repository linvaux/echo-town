import type { ChatTopic, DialogueMessage, PlayerDialogueChoice, Resident } from '../shared/types';
import { CROPS, CROP_BY_ID } from '../shared/farming';
import type { World } from './world';
import { SEED_BY_ID } from './residents';
import { Rng } from './rng';

export interface PlayerDialoguePack {
  greeting: string;
  choices: Array<Omit<PlayerDialogueChoice, 'id'>>;
}

const CHOICE_PROMPTS: Record<ChatTopic, string[]> = {
  food: ['最近有什么好吃的推荐吗？', '今天最得意的那道点心是什么？'],
  coffee: ['今天咖啡的香气闻起来怎么样？', '最近有研究新的冲煮方法吗？'],
  work: ['今天的工作顺利吗？', '最近在忙些什么呀？'],
  books: ['最近在读什么有意思的书？', '图书馆里有新到的书吗？'],
  garden: ['最近花花草草长得怎么样？', '今年的收成看起来如何？'],
  music: ['最近有写新歌吗？', '今天会唱哪一首？'],
  town: ['镇上最近有什么新鲜事吗？', '你觉得最近的小镇有什么变化？'],
  dreams: ['你最近有什么想实现的计划吗？', '如果明天就能实现一个愿望，会是什么？'],
  people: ['最近和谁聊得比较开心？', '镇上谁最让你觉得有意思？'],
  weather: ['你觉得今天的天气怎么样？', '这样的天气最适合做什么？'],
  night: ['你晚上一般喜欢做些什么？', '入夜以后的小镇有什么不一样？'],
  fishing: ['今天在水边有什么收获吗？', '最近钓到过什么了不起的鱼吗？'],
  time: ['最近在修什么有趣的东西吗？', '时间在你手里是不是特别好说话？'],
  memory: ['你的记性最近还好吗？', '有没有想起什么很久以前的事？'],
};

const TRANSIENT_TOPICS: ChatTopic[] = ['dreams', 'people', 'weather', 'night', 'work', 'food'];

export function playerDialogueRng(world: World, resident: Resident): Rng {
  return new Rng((world.seed ^ Math.floor(world.now * 31) ^ resident.id.length * 7919) >>> 0);
}

function greetingFor(world: World, resident: Resident, rng: Rng): string {
  const player = world.player;
  const rel = player.relationships[resident.id];
  const familiarity = rel?.familiarity ?? 0;
  const hour = ((world.now % 1440) + 1440) % 1440 / 60;
  const hello = hour < 11 ? '早上好' : hour < 17 ? '下午好' : '晚上好';
  if (familiarity < 8) return `${resident.name}抬起头，有点好奇地看了看你：“你就是报社新来的${player.name}吧？${hello}。”`;
  if (familiarity < 28) return `${resident.name}朝你点点头：“${hello}，${player.name}。今天镇上挺热闹的。”`;
  return rng.pick([
    `${resident.name}放下手里的活，笑着看向你：“${hello}，${player.name}。我正想着你会不会来呢。”`,
    `${resident.name}抬起头，眼睛弯了弯：“${player.name}，今天也出来转转？”`,
    `“${hello}，${player.name}。”${resident.name}拍了拍身边的空处，“正好，想聊点什么？”`,
  ]);
}

function fallbackReplyFor(resident: Resident, topic: ChatTopic, rng: Rng): string {
  const seed = SEED_BY_ID[resident.id];
  const group = seed?.talk.find((g) => g.topic === topic);
  if (group) return rng.pick(group.lines);
  const anyGroup = seed?.talk[Math.floor(rng.next() * (seed?.talk.length ?? 1))];
  return anyGroup ? rng.pick(anyGroup.lines) : '今天挺好的，谢谢你问起。';
}

function kindReply(resident: Resident, playerName: string, rng: Rng): string {
  const seed = SEED_BY_ID[resident.id];
  const quiet = seed?.traits.some((t) => ['寡言', '安静', '慢热', '内敛'].includes(t));
  if (quiet) {
    return rng.pick([
      `${resident.name}愣了一下，耳根有点红：“……谢谢。很少有人这么跟我说。”`,
      `${resident.name}低头笑了笑：“谢谢你，${playerName}。我会记住这句话的。”`,
    ]);
  }
  return rng.pick([
    `${resident.name}笑出了声：“谢谢你，${playerName}。被你这么一说，今天都亮了一点。”`,
    `${resident.name}眼睛一亮：“真的吗？那你也别忘了对自己好一点。”`,
    `“你可真会说话。”${resident.name}弯起眼睛，“不过我很受用。”`,
  ]);
}

/**
 * Always-available greeting + three grounded choices. It uses the resident's
 * own talk lines, current status, relationship and the town's live rumors.
 */
export function buildFallbackPlayerDialogue(world: World, resident: Resident): PlayerDialoguePack {
  const seed = SEED_BY_ID[resident.id]!;
  const rng = playerDialogueRng(world, resident);
  const askedTopics = new Set<ChatTopic>();
  const firstGroup = rng.pick(seed.talk);
  askedTopics.add(firstGroup.topic);
  let secondGroup = rng.pick(seed.talk);
  let attempts = 0;
  while (askedTopics.has(secondGroup.topic) && attempts < 4 && seed.talk.length > 1) {
    secondGroup = rng.pick(seed.talk);
    attempts++;
  }
  if (askedTopics.has(secondGroup.topic)) {
    secondGroup = seed.talk.find((g) => g.topic !== firstGroup.topic) ?? secondGroup;
  }

  const topicChoice = (group: { topic: ChatTopic; lines: string[] }) => ({
    text: rng.pick(CHOICE_PROMPTS[group.topic]),
    reply: rng.pick(group.lines),
    topic: TOPIC_LABELS_FOR_CHOICE[group.topic],
    affinity: rng.int(1, 2),
    familiarity: rng.int(1, 3),
  });

  const choices: PlayerDialoguePack['choices'] = [topicChoice(firstGroup)];

  // Town small talk is grounded in whatever is actually happening right now.
  const festival = world.festivalUntil != null && world.now < world.festivalUntil;
  const rumor = world.getActiveRumor();
  let townReply: string;
  if (festival) {
    townReply = rng.pick([
      '当然有！星光节的灯串都亮到喷泉那边了，你今晚可别错过。',
      '广场上的音乐就没停过，连面包房的人都跑去跳舞了。',
    ]);
  } else if (rumor) {
    townReply = `${resident.name}压低声音：“${rumor.text}”`;
  } else if (world.weather === 'rain') {
    townReply = rng.pick([
      '雨把大家都赶进屋檐底下了，咖啡馆今天倒是热闹。',
      '你听，雨点敲在瓦片上的声音，像在给小镇打拍子。',
    ]);
  } else {
    const dynamicTopic = rng.pick(TRANSIENT_TOPICS);
    townReply = fallbackReplyFor(resident, dynamicTopic, rng);
  }
  choices.push({
    text: '镇上最近有什么新鲜事吗？',
    reply: townReply,
    topic: '小镇见闻',
    affinity: 1,
    familiarity: rng.int(1, 3),
  });

  choices.push({
    text: rng.pick(['你今天看起来状态很好。', '谢谢你一直让小镇这么温暖。', '今天也要记得多照顾自己。']),
    reply: kindReply(resident, world.player.name, rng),
    topic: '善意',
    affinity: rng.int(2, 3),
    familiarity: rng.int(1, 2),
  });
  // Keep the previous deterministic helper used; secondGroup is used only when
  // the first group has no distinct alternative (keeps dialogue varied).
  void secondGroup;

  return {
    greeting: greetingFor(world, resident, rng),
    choices,
  };
}

const TOPIC_LABELS_FOR_CHOICE: Record<ChatTopic, string> = {
  food: '吃的',
  coffee: '咖啡',
  work: '工作',
  books: '书',
  garden: '花花草草',
  music: '音乐',
  town: '小镇见闻',
  dreams: '梦想',
  people: '街坊',
  weather: '天气',
  night: '夜晚',
  fishing: '钓鱼',
  time: '时间',
  memory: '记性',
};

export function buildPlayerDialoguePrompt(world: World, resident: Resident): Array<{ role: 'system' | 'user'; content: string }> {
  const player = world.player;
  const rel = player.relationships[resident.id];
  const recentMemories = resident.memories.slice(-4).map((m) => m.text);
  const recentEvents = world.events.slice(-6).map((e) => e.title);
  const hour = Math.floor((((world.now % 1440) + 1440) % 1440) / 60);
  const weather = world.weather === 'rain' ? '小雨' : '晴朗';
  const festival = world.festivalUntil != null && world.now < world.festivalUntil;
  const rumor = world.getActiveRumor();
  const scene = {
    time: `${String(hour).padStart(2, '0')}:00`,
    weather,
    festival,
    rumor: rumor?.text ?? null,
    recentEventTitles: recentEvents,
  };
  const readyCount = player.garden.plots.filter(
    (plot) => plot.unlocked && plot.cropId && plot.stage >= CROP_BY_ID[plot.cropId].growDays,
  ).length;
  const harvestedCrops = CROPS.filter((crop) => (player.garden.harvestCount[crop.id] ?? 0) > 0).map((crop) => crop.name);
  const payload = {
    scene,
    player: {
      name: player.name,
      title: player.title,
      coins: player.coins,
      garden: { readyCount, harvestedCrops, totalHarvested: player.garden.totalHarvested },
    },
    resident: {
      id: resident.id,
      name: resident.name,
      role: resident.role,
      traits: resident.traits,
      bio: resident.bio,
      status: resident.intent?.reason ?? '',
      mood: resident.mood,
      recentMemories,
    },
    relationship: { affinity: rel?.affinity ?? 8, familiarity: rel?.familiarity ?? 0 },
    outputFormat: {
      greeting: 'NPC 的开场白，一句，最多 60 字',
      choices: [
        { text: '玩家说的话，第一人称，最多 28 字', reply: 'NPC 的回应，最多 80 字', topic: '2-6 字主题', affinity: '整数 -2 到 4', familiarity: '整数 1 到 4' },
      ],
    },
  };
  return [
    {
      role: 'system',
      content: [
        '你是《回声镇》的对话编剧。玩家是刚搬来的《回声镇日报》新编辑，正在和镇上的居民说话。',
        '请严格扮演角色，写一段自然、口语化、有生活气的即兴对话。',
        '要求：',
        '1. 开场白和三个回应要符合角色性格、当前状态、与玩家的关系，并可参考最近的记忆和镇上新鲜事。',
        '2. 三个选项要明显不同：一个关心对方的近况/工作，一个聊镇上见闻或天气，一个表达善意或带点轻松幽默。',
        '3. 玩家选项用第一人称、像真人说话，不要引号；NPC 回应要直接回答玩家，不要旁白、动作或解释。',
        '请创作全新的台词：不要照抄或复述任何已知的例句，也不要让 NPC 用旁白口吻说出自己的名字。',
        '4. 不要提到 AI、模型、提示词；不要有违法、色情、仇恨或伤害内容。',
        '5. 只输出一个合法 JSON 对象，不要 Markdown 代码块。格式：',
        '{"greeting":"开场白","choices":[{"text":"玩家台词","reply":"NPC回应","topic":"主题","affinity":1,"familiarity":2}]}',
        'choices 必须恰好 3 个；affinity 为 -2 到 4 的整数，familiarity 为 1 到 4 的整数。',
      ].join('\n'),
    },
    { role: 'user', content: JSON.stringify(payload) },
  ];
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function parsePlayerDialogueResponse(raw: string): PlayerDialoguePack | null {
  let text = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  // Qwen occasionally leaves a trailing comma before a closing bracket.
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
  const rec = parsed as Record<string, unknown>;
  const greeting = typeof rec.greeting === 'string' ? rec.greeting.trim().replace(/^["“]+|["”]+$/g, '') : '';
  if (greeting.length < 1) return null;
  if (!Array.isArray(rec.choices)) return null;
  const choices: Array<Omit<PlayerDialogueChoice, 'id'>> = [];
  for (const item of rec.choices) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const choiceText = typeof c.text === 'string' ? c.text.trim().replace(/^["“]+|["”]+$/g, '') : '';
    const reply = typeof c.reply === 'string' ? c.reply.trim().replace(/^["“]+|["”]+$/g, '') : '';
    if (choiceText.length < 1 || reply.length < 1) continue;
    const topic = typeof c.topic === 'string' && c.topic.trim().length > 0 ? c.topic.trim().slice(0, 12) : '闲聊';
    choices.push({
      text: choiceText.slice(0, 70),
      reply: reply.replace(/\s+/g, ' ').slice(0, 220),
      topic,
      affinity: clampInt(c.affinity, -2, 4, 1),
      familiarity: clampInt(c.familiarity, 1, 4, 2),
    });
    if (choices.length >= 3) break;
  }
  if (choices.length !== 3) return null;
  return { greeting: greeting.slice(0, 180), choices };
}

export interface PlayerReplyPack {
  reply: string;
  affinity: number;
  familiarity: number;
}

export function buildFallbackPlayerReply(world: World, resident: Resident): PlayerReplyPack {
  const rng = playerDialogueRng(world, resident);
  const replies = [
    `${resident.name}认真听完，轻轻点了点头：“我记住了。谢谢你愿意跟我说这些。”`,
    `${resident.name}想了想，认真地看向你：“嗯，我大概明白你的意思了。慢慢说，我听着呢。”`,
    `“你说话的样子，倒像今天的风。”${resident.name}笑了一下，“好，我记住啦。”`,
  ];
  return { reply: rng.pick(replies), affinity: 1, familiarity: 1 };
}

/**
 * Multi-turn "say what you like" prompt. The structured session owns all
 * world facts; the model only writes the next line in character.
 */
export function buildPlayerReplyPrompt(
  world: World,
  resident: Resident,
  history: DialogueMessage[],
): Array<{ role: 'system' | 'user'; content: string }> {
  const player = world.player;
  const rel = player.relationships[resident.id];
  const hour = Math.floor((((world.now % 1440) + 1440) % 1440) / 60);
  const weather = world.weather === 'rain' ? '小雨' : '晴朗';
  const festival = world.festivalUntil != null && world.now < world.festivalUntil;
  const rumor = world.getActiveRumor();
  const recentEventTitles = world.events
    .filter((event) => event.type !== 'newspaper')
    .slice(-5)
    .map((event) => event.title);
  const garden = player.garden;
  const readyCount = garden.plots.filter(
    (plot) => plot.unlocked && plot.cropId && plot.stage >= CROP_BY_ID[plot.cropId].growDays,
  ).length;
  const payload = {
    resident: {
      id: resident.id,
      name: resident.name,
      role: resident.role,
      traits: resident.traits,
      bio: resident.bio,
      mood: resident.mood,
      status: resident.intent?.reason ?? '',
      recentMemories: resident.memories.slice(-5).map((memory) => memory.text),
    },
    player: {
      name: player.name,
      title: player.title,
      coins: player.coins,
      garden: { readyCount, totalHarvested: garden.totalHarvested },
    },
    relationship: { affinity: rel?.affinity ?? 6, familiarity: rel?.familiarity ?? 4 },
    scene: {
      time: `${String(hour).padStart(2, '0')}:00`,
      weather,
      festival,
      rumor: rumor?.text ?? null,
      recentEventTitles,
    },
    history: history.slice(-10).map((message) => ({
      speaker: message.speaker === 'player' ? player.name : resident.name,
      text: message.text,
    })),
    outputFormat: {
      reply: '直接回应玩家最新话的台词，第一人称，最多 80 字，不要旁白',
      affinity: '-1..3 的整数，按玩家的话是否友善、有趣或冒犯判断',
      familiarity: '0..2 的整数',
    },
  };
  return [
    {
      role: 'system',
      content: [
        `你是《回声镇》的居民${resident.name}（${resident.role}），正在和刚搬来的《回声镇日报》编辑${player.name}面对面自由聊天。`,
        '这不是台词卡，而是一段正在继续的对话。请接住玩家最新的一句话，用第一人称自然回应；可以反问、开玩笑、拒绝，或想起之前说过的话。',
        '保持你的性格、身份、当前状态、与玩家的关系和记忆一致。不要逐字重复你之前说过的话，不要用旁白或动作描写，不要提 AI、模型或提示词。',
        '只能依据给出的世界事实和对话历史，不要编造小镇里没有发生的大事。',
        '只输出一个合法 JSON 对象，不要 Markdown 代码块：',
        '{"reply":"你的回应，最多80字","affinity":1,"familiarity":1}',
        'affinity 为 -1 到 3 的整数，familiarity 为 0 到 2 的整数；玩家说得好可以给 2 或 3，冒犯时才给负数。',
      ].join('\n'),
    },
    { role: 'user', content: JSON.stringify(payload) },
  ];
}

export function parsePlayerReplyResponse(raw: string): PlayerReplyPack | null {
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
  if (typeof record.reply !== 'string') return null;
  const reply = record.reply.trim().replace(/^["“]+|["”]+$/g, '').replace(/\s+/g, ' ');
  if (reply.length < 1) return null;
  return {
    reply: reply.slice(0, 240),
    affinity: clampInt(record.affinity, -1, 3, 1),
    familiarity: clampInt(record.familiarity, 0, 2, 1),
  };
}
