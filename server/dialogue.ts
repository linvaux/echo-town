import type { ChatTopic, DialogueLine, Resident, Weather } from '../shared/types';
import { SEED_BY_ID, type TalkGroup } from './residents';
import type { Rng } from './rng';

export type DialogueTopic = ChatTopic | 'festival' | 'rain' | 'rumor' | 'squabble' | 'smalltalk';

export interface DialogueContext {
  now: number;
  weather: Weather;
  festival: boolean;
  rumor?: { targetId: string; targetName: string; text: string; at: number };
}

export interface DialogueResult {
  topic: DialogueTopic;
  topicLabel: string;
  lines: DialogueLine[];
  affinityDelta: number;
  familiarityDelta: number;
  title: string;
  summary: string;
}

export const TOPIC_LABELS: Record<DialogueTopic, string> = {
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
  festival: '节庆',
  rain: '这场雨',
  rumor: '小道消息',
  squabble: '拌嘴',
  smalltalk: '闲话',
};

const GENERIC_REPLIES: Partial<Record<DialogueTopic, string[]>> = {
  food: [
    '听你这么一说，我肚子都开始唱歌了。',
    '真的？那我下次一定要去尝尝。',
    '你可别馋我，我刚决定要少吃一点的。',
  ],
  coffee: [
    '被你说得我都想现在去喝一杯了。',
    '下次帮我留一杯，要加一点点肉桂。',
    '我对咖啡没什么研究，但闻起来一定很香。',
  ],
  work: [
    '辛苦啦，不过你做起事来总是很认真。',
    '原来如此，难怪大家都说这件事找你准没错。',
    '听起来不容易，可要记得歇一歇。',
  ],
  books: [
    '那本书听上去不错，可以借我看看吗？',
    '你总能把书里的事讲得像昨天刚发生一样。',
    '我书架上也有一本，改天我们换着读。',
  ],
  garden: [
    '难怪公园最近看起来特别有精神。',
    '你这么一说，我明天也想去看看那些花。',
    '植物遇到你，算是找对人了。',
  ],
  music: [
    '这句写得真好，像一幅会响的画。',
    '你哼两句给我听吧，就两句。',
    '下次演出记得叫我，我坐第一排。',
  ],
  town: [
    '真的假的？这消息我可还是头一回听说。',
    '小镇看着安静，原来每天都有新鲜事。',
    '这要是让麦洛知道了，今晚酒馆准满座。',
  ],
  dreams: [
    '我可当真了，等你的梦想实现，别忘了给我留个位子。',
    '有梦想的人眼睛都是亮的，你也是。',
    '听你这么说，我也该把抽屉里那个计划拿出来了。',
  ],
  people: [
    '哈哈，这倒是很像他/她会做的事。',
    '你观察得真仔细，我都没注意到。',
    '下回见面我得好好打趣他/她一下。',
  ],
  weather: [
    '是啊，今天的天气让人特别想出去走走。',
    '希望明天也这样，我还想着去广场坐坐。',
    '你这么一说，我出门前得看看窗外了。',
  ],
  night: [
    '夜里安静下来，才听得见自己心里在想什么。',
    '可惜我这时候多半已经困得睁不开眼了。',
    '听你这么说，今晚我也想多走几步再回家。',
  ],
  fishing: [
    '钓不钓得到不重要，坐在水边心就静下来了。',
    '下次要是钓到大鱼，记得拎来给我们瞧瞧。',
    '听起来真悠闲，我都想搬个小板凳去了。',
  ],
  time: [
    '四分钟？我一点都没发现，你眼睛真尖。',
    '时间这种东西，大概只有你会认真修理它。',
    '慢四分钟也挺好，小镇本来就该慢一点。',
  ],
  memory: [
    '别急，我帮你一起找。最后一次用是什么时候？',
    '哈哈，你的记性总是只丢三落四，不丢重要的。',
    '放心，回头我要是看见了，一定第一个告诉你。',
  ],
  smalltalk: [
    '哈哈，说得对。',
    '我也这么觉得。',
    '真有意思，下回再接着聊。',
  ],
};

const FESTIVAL_POOL: { lines: [string, string]; }[] = [
  {
    lines: [
      '你听见广场上的音乐了吗？今晚的灯比星星还亮。',
      '当然听见了！我连晚饭都顾不上吃，就等着去跳舞呢。',
    ],
  },
  {
    lines: [
      '难得过节，你打算先去喷泉边，还是先去麦洛的酒馆？',
      '先去广场看阿什弹琴，再去酒馆蹭一杯热苹果酒。',
    ],
  },
  {
    lines: [
      '今晚的星星节真热闹，连风里都是烤栗子的味道。',
      '是啊，这种日子就该把烦恼先寄存在明天。',
    ],
  },
];

const RAIN_POOL: { lines: [string, string]; }[] = [
  {
    lines: [
      '这雨下得真突然，你带伞了吗？',
      '没带，不过跑几步就到屋檐下了，顺便听听雨。',
    ],
  },
  {
    lines: [
      '你听，雨点打在屋顶上的声音，像一万个小鼓手。',
      '我倒觉得像有人在很远的地方翻书。',
    ],
  },
  {
    lines: [
      '下雨了，公园的泥路可不好走。',
      '那正好，去咖啡馆坐坐，等雨停再回家。',
    ],
  },
];

const RUMOR_TEMPLATES: ((name: string) => string)[] = [
  (name) => `听说${name}最近半夜偷偷在喷泉边数硬币，怕不是在攒什么大计划。`,
  (name) => `有人看见${name}在镇公所门口对着钟表叹气，看样子跟那口慢钟有关。`,
  (name) => `${name}好像把什么重要东西落在图书馆了，又在全镇到处找。`,
  (name) => `据说${name}打算给自家窗台新添一排花，可具体是什么花谁也没问出来。`,
  (name) => `${name}昨天在咖啡馆一个人坐了很久，据说是在写什么了不得的东西。`,
];

const RUMOR_REPLIES = [
  '嘘——小声点，这种事要是传开了，全镇今晚都得睡不好。',
  '不会吧？我看他/她不像是会做这种事的人。',
  '真的假的？你从哪儿听来的？快细细说。',
  '我就知道！难怪最近看起来怪怪的。',
  '这话可别让麦洛听见，不然明天酒馆里能传出三个版本。',
];

const SQUABBLE_LINES: [string, string][] = [
  ['你刚才那个眼神是什么意思？', '没什么意思，只是想到了某些人的“大计划”。'],
  ['我听说你又在背后编排我。', '那不叫编排，那叫实事求是。'],
  ['今天我可没心情跟你拌嘴。', '巧了，我也一样，那就各走各的。'],
];

function pickLineGroup(a: Resident, b: Resident, rng: Rng): TalkGroup | undefined {
  const seedA = SEED_BY_ID[a.id];
  const seedB = SEED_BY_ID[b.id];
  if (!seedA) return undefined;
  const aGroups = seedA.talk;
  const bTopics = new Set(seedB?.talk.map((group) => group.topic) ?? []);
  const shared = aGroups.filter((group) => bTopics.has(group.topic));
  const pool = shared.length > 0 && rng.chance(0.68) ? shared : aGroups;
  return rng.pick(pool);
}

/**
 * Deterministic, always-available conversation generator.
 * A configured local LLM can later replace the wording of the same event;
 * this fallback is what keeps the town alive when the model is busy or offline.
 */
export function generateFallbackConversation(
  a: Resident,
  b: Resident,
  ctx: DialogueContext,
  rng: Rng,
): DialogueResult {
  const rel = a.relationships[b.id];

  if (ctx.festival && rng.chance(0.3)) {
    const chosen = rng.pick(FESTIVAL_POOL);
    return {
      topic: 'festival',
      topicLabel: TOPIC_LABELS.festival,
      lines: [
        { speakerId: a.id, text: chosen.lines[0], source: 'rules' },
        { speakerId: b.id, text: chosen.lines[1], source: 'rules' },
      ],
      affinityDelta: rng.int(1, 3),
      familiarityDelta: rng.int(2, 4),
      title: `${a.name}和${b.name}在节庆上聊得正欢`,
      summary: chosen.lines[0],
    };
  }

  if (ctx.rumor && rng.chance(0.34)) {
    const rumor = ctx.rumor;
    const lines = [
      { speakerId: a.id, text: `听说了吗？${rumor.text}`, source: 'rules' as const },
      { speakerId: b.id, text: rng.pick(RUMOR_REPLIES), source: 'rules' as const },
    ];
    return {
      topic: 'rumor',
      topicLabel: TOPIC_LABELS.rumor,
      lines,
      affinityDelta: rng.int(0, 2),
      familiarityDelta: rng.int(2, 4),
      title: `${a.name}压低声音，和${b.name}说起${rumor.targetName}的流言`,
      summary: lines[0].text,
    };
  }

  if (ctx.weather === 'rain' && rng.chance(0.24)) {
    const chosen = rng.pick(RAIN_POOL);
    return {
      topic: 'rain',
      topicLabel: TOPIC_LABELS.rain,
      lines: [
        { speakerId: a.id, text: chosen.lines[0], source: 'rules' },
        { speakerId: b.id, text: chosen.lines[1], source: 'rules' },
      ],
      affinityDelta: rng.int(0, 2),
      familiarityDelta: rng.int(1, 3),
      title: `${a.name}和${b.name}站在屋檐下听雨`,
      summary: chosen.lines[0],
    };
  }

  if ((rel?.affinity ?? 0) < -10 && rng.chance(0.38)) {
    const chosen = rng.pick(SQUABBLE_LINES);
    return {
      topic: 'squabble',
      topicLabel: TOPIC_LABELS.squabble,
      lines: [
        { speakerId: a.id, text: chosen[0], source: 'rules' },
        { speakerId: b.id, text: chosen[1], source: 'rules' },
      ],
      affinityDelta: rng.int(-2, 0),
      familiarityDelta: rng.int(1, 2),
      title: `${a.name}和${b.name}又拌了两句嘴`,
      summary: chosen[0],
    };
  }

  const group = pickLineGroup(a, b, rng);
  const seedB = SEED_BY_ID[b.id];
  const opener = group ? rng.pick(group.lines) : '今天过得怎么样？';
  const topic: DialogueTopic = group?.topic ?? 'smalltalk';
  const sameTopicB = seedB?.talk.find((g) => g.topic === topic);
  let reply: string;
  if (sameTopicB && rng.chance(0.55)) {
    reply = rng.pick(sameTopicB.lines);
  } else {
    const replies = GENERIC_REPLIES[topic] ?? GENERIC_REPLIES.smalltalk!;
    reply = rng.pick(replies);
  }
  const lines: DialogueLine[] = [
    { speakerId: a.id, text: opener, source: 'rules' },
    { speakerId: b.id, text: reply, source: 'rules' },
  ];
  return {
    topic,
    topicLabel: TOPIC_LABELS[topic],
    lines,
    affinityDelta: rng.int(1, 3) + (sameTopicB ? 1 : 0),
    familiarityDelta: rng.int(2, 5),
    title: `${a.name}和${b.name}聊起了${TOPIC_LABELS[topic]}`,
    summary: opener,
  };
}

export function pickRumorLine(targetName: string, rng: Rng): string {
  return rng.pick(RUMOR_TEMPLATES)(targetName);
}

export const RUMOR_TEMPLATE_COUNT = RUMOR_TEMPLATES.length;
