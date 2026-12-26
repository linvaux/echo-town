import type { ChatTopic } from '../shared/types';

export interface TalkGroup {
  topic: ChatTopic;
  lines: string[];
}

export interface ResidentSeed {
  id: string;
  name: string;
  alias: string;
  role: string;
  bio: string;
  traits: string[];
  icon: string;
  color: string;
  colorDark: string;
  hair: string;
  skin: string;
  accessory?: 'bandana' | 'cap' | 'glasses' | 'flower' | 'strawhat' | 'scarf' | 'tophat' | 'goggles';
  homeId: string;
  workVenueId: string | null;
  /** minutes since midnight, e.g. 330 = 05:30 */
  workStart: number;
  workEnd: number;
  sleepStart: number;
  sleepEnd: number;
  /** 0..6, matched against dayIndex % 7. None of the residents rest on day one. */
  dayOff: number;
  favorites: {
    eat: string;
    social: string;
    fun: string;
    rest: string;
  };
  talk: TalkGroup[];
}

/**
 * The sixteen residents of EchoTown. Schedules are in minutes after midnight.
 * Early bakers go to bed before the musicians finish their first set.
 */
export const RESIDENT_SEEDS: ResidentSeed[] = [
  {
    id: 'mara',
    name: '玛拉',
    alias: 'Mara',
    role: '面包师',
    bio: '晨露面包房的主理人。相信黄油、耐心和好天气能让一切变好。',
    traits: ['热情', '早起', '完美主义', '贪吃'],
    icon: '🥐',
    color: '#d27a5e',
    colorDark: '#924c3c',
    hair: '#6b3e2a',
    skin: '#f0bf9d',
    accessory: 'bandana',
    homeId: 'home_west2',
    workVenueId: 'bakery',
    workStart: 330,
    workEnd: 810,
    sleepStart: 1290,
    sleepEnd: 285,
    dayOff: 2,
    favorites: { eat: 'bakery', social: 'cafe', fun: 'park', rest: 'home_west2' },
    talk: [
      {
        topic: 'food',
        lines: [
          '今天的第一炉可颂起得特别漂亮，你待会儿一定要尝尝。',
          '我始终觉得，发酵中的面团比钟表更有耐心。',
        ],
      },
      {
        topic: 'work',
        lines: [
          '昨晚我试了新配方，加了一点橙皮，香得整条街都醒了。',
          '波比又把糖罐打翻了，不过她笑起来，我就不忍心说她。',
        ],
      },
      {
        topic: 'dreams',
        lines: ['等攒够钱，我想在窗边装一台会唱歌的烤箱——当然，只是想想。'],
      },
      {
        topic: 'people',
        lines: ['西奥总说我的面包配他的咖啡刚刚好，我怀疑他只是想蹭早饭。'],
      },
    ],
  },
  {
    id: 'poppy',
    name: '波比',
    alias: 'Poppy',
    role: '面包学徒',
    bio: '面包房学徒。最大的梦想是开一家只卖甜点的小店，已经偷偷画了十七版招牌。',
    traits: ['元气', '冒失', '爱笑', '有梦想'],
    icon: '🧁',
    color: '#e8a65a',
    colorDark: '#a26b32',
    hair: '#8b4a2e',
    skin: '#f3c6a5',
    accessory: 'cap',
    homeId: 'home_west2',
    workVenueId: 'bakery',
    workStart: 360,
    workEnd: 780,
    sleepStart: 1290,
    sleepEnd: 315,
    dayOff: 4,
    favorites: { eat: 'bakery', social: 'plaza', fun: 'park', rest: 'home_west2' },
    talk: [
      {
        topic: 'food',
        lines: ['我今早尝了三种奶油，终于知道哪种最适合修泡芙塔了！'],
      },
      {
        topic: 'work',
        lines: ['玛拉师傅说，面包要像抱小动物一样轻，可我每次都太用力。'],
      },
      {
        topic: 'dreams',
        lines: ['以后我要开一家只卖甜点的店，名字就叫《波比的三点钟》。'],
      },
      {
        topic: 'people',
        lines: ['你有没有觉得，玛拉师傅皱眉的时候其实也是在笑？'],
      },
    ],
  },
  {
    id: 'theo',
    name: '西奥',
    alias: 'Theo',
    role: '咖啡师',
    bio: '月桂咖啡馆的咖啡师，会记住每位熟客的咖啡口味，也会记住他们的秘密。',
    traits: ['温柔', '话痨', '浪漫', '好奇'],
    icon: '☕',
    color: '#6a9b7d',
    colorDark: '#426951',
    hair: '#3f3129',
    skin: '#dca983',
    accessory: 'glasses',
    homeId: 'home_west1',
    workVenueId: 'cafe',
    workStart: 420,
    workEnd: 930,
    sleepStart: 1360,
    sleepEnd: 375,
    dayOff: 3,
    favorites: { eat: 'cafe', social: 'cafe', fun: 'library', rest: 'park' },
    talk: [
      {
        topic: 'coffee',
        lines: ['今天的手冲有柑橘和烤杏仁的尾韵，你闻到了吗？'],
      },
      {
        topic: 'people',
        lines: ['林晚每次来都坐同一个靠窗的位置，我怀疑那本书里夹着地图。'],
      },
      {
        topic: 'dreams',
        lines: ['我想办一场“无菜单晚餐”，每道菜都配一杯猜不到味道的咖啡。'],
      },
      {
        topic: 'books',
        lines: ['上周读完一本讲航海的书，现在我拉花都想画成浪花。'],
      },
    ],
  },
  {
    id: 'iris',
    name: '林晚',
    alias: 'Iris',
    role: '图书管理员',
    bio: '拾光图书馆的管理员，安静，偶尔一针见血。知道每一本书应该住在哪一层。',
    traits: ['安静', '敏锐', '书虫', '慢热'],
    icon: '📚',
    color: '#5b8fa3',
    colorDark: '#3a6073',
    hair: '#272831',
    skin: '#e7bea0',
    accessory: 'glasses',
    homeId: 'home_north',
    workVenueId: 'library',
    workStart: 540,
    workEnd: 1050,
    sleepStart: 1410,
    sleepEnd: 390,
    dayOff: 5,
    favorites: { eat: 'home_north', social: 'library', fun: 'library', rest: 'park' },
    talk: [
      {
        topic: 'books',
        lines: ['新到了一本旧书，扉页写着“献给迷路的人”，可惜后半本被谁借走了。'],
      },
      {
        topic: 'town',
        lines: ['镇公所的钟慢了四分钟，我已经学会在这四分钟里多读一页。'],
      },
      {
        topic: 'people',
        lines: ['雨果先生每次借书都说“这是最后一本”，他的书架大概会无限生长。'],
      },
      {
        topic: 'weather',
        lines: ['下雨的时候，图书馆的暖气声听起来像有人在很远的地方翻书。'],
      },
    ],
  },
  {
    id: 'rosa',
    name: '罗莎',
    alias: 'Rosa',
    role: '花艺师',
    bio: '风铃花坊的主人。相信花会替人说出说不出口的话，所以小镇的秘密她都知道一点。',
    traits: ['温柔', '浪漫', '细腻', '内敛'],
    icon: '🌷',
    color: '#c8799a',
    colorDark: '#8f4c6b',
    hair: '#6a3e47',
    skin: '#efc6a3',
    accessory: 'flower',
    homeId: 'home_east2',
    workVenueId: 'flower',
    workStart: 480,
    workEnd: 990,
    sleepStart: 1380,
    sleepEnd: 380,
    dayOff: 4,
    favorites: { eat: 'cafe', social: 'flower', fun: 'park', rest: 'home_east2' },
    talk: [
      {
        topic: 'garden',
        lines: ['今天的洋甘菊开得特别精神，像是知道有人需要被安慰。'],
      },
      {
        topic: 'people',
        lines: ['布兰昨天来买花，在门口站了十分钟，最后只带走了几枝尤加利。'],
      },
      {
        topic: 'dreams',
        lines: ['如果可以，我想种出一个一年四季都开花的街角。'],
      },
      {
        topic: 'weather',
        lines: ['下雨天不卖花，只把花搬进店里，听雨敲玻璃顶棚。'],
      },
    ],
  },
  {
    id: 'bram',
    name: '布兰',
    alias: 'Bram',
    role: '木匠',
    bio: '年轮木工坊的木匠。寡言、手稳，做的椅子都被小镇居民坐过。',
    traits: ['沉稳', '寡言', '可靠', '冷幽默'],
    icon: '🪵',
    color: '#8f7558',
    colorDark: '#5f4c37',
    hair: '#58422e',
    skin: '#d7a582',
    accessory: 'cap',
    homeId: 'home_east1',
    workVenueId: 'workshop',
    workStart: 480,
    workEnd: 1020,
    sleepStart: 1350,
    sleepEnd: 360,
    dayOff: 2,
    favorites: { eat: 'bakery', social: 'tavern', fun: 'workshop', rest: 'park' },
    talk: [
      {
        topic: 'work',
        lines: ['这把椅子的榫头我修了三遍，坐上去应该不会再晃。'],
      },
      {
        topic: 'people',
        lines: ['罗莎送来一小束尤加利，说是“给木头提提神”。'],
      },
      {
        topic: 'town',
        lines: ['桥边的栏杆松了，明天顺手修掉。'],
      },
      {
        topic: 'dreams',
        lines: ['我想做一张能坐下一整条街的长桌。'],
      },
    ],
  },
  {
    id: 'wren',
    name: '芮恩',
    alias: 'Wren',
    role: '医生',
    bio: '白鸽诊所的医生。冷静、心软，值班时靠黑咖啡续命。',
    traits: ['理性', '细心', '温柔', '工作狂'],
    icon: '🩺',
    color: '#7aa3a8',
    colorDark: '#4d7076',
    hair: '#3a3234',
    skin: '#e8b596',
    accessory: 'scarf',
    homeId: 'home_east1',
    workVenueId: 'clinic',
    workStart: 510,
    workEnd: 1020,
    sleepStart: 1380,
    sleepEnd: 380,
    dayOff: 6,
    favorites: { eat: 'home_east1', social: 'library', fun: 'park', rest: 'home_east1' },
    talk: [
      {
        topic: 'work',
        lines: ['今天的病历只有两页：一页是扭到脚踝的邮差，一页是吃太多蜂蜜糖的镇长。'],
      },
      {
        topic: 'people',
        lines: ['奥托说他要戒掉夜宵，我给他算了算，这大概是他第七次说这句话。'],
      },
      {
        topic: 'books',
        lines: ['林晚给我留了一本散文集，说适合值夜班的时候读。'],
      },
      {
        topic: 'weather',
        lines: ['换季了，记得多喝水，别像某些人一样硬扛。'],
      },
    ],
  },
  {
    id: 'otto',
    name: '奥托',
    alias: 'Otto',
    role: '镇长',
    bio: '星环镇公所的镇长。热心、话多、爱面子，真心相信每个问题都能用一场集会解决。',
    traits: ['健谈', '热心', '爱面子', '乐观'],
    icon: '🎩',
    color: '#8a6da8',
    colorDark: '#5e4775',
    hair: '#7a716c',
    skin: '#e8b99b',
    accessory: 'tophat',
    homeId: 'home_north',
    workVenueId: 'townhall',
    workStart: 540,
    workEnd: 1020,
    sleepStart: 1350,
    sleepEnd: 390,
    dayOff: 5,
    favorites: { eat: 'cafe', social: 'plaza', fun: 'plaza', rest: 'home_north' },
    talk: [
      {
        topic: 'town',
        lines: ['下周的镇民大会我准备了三项议题，其中两项是表彰我自己。'],
      },
      {
        topic: 'people',
        lines: ['麦洛又在酒馆说我只会剪彩，我做镇长以来剪过一百多条彩带，那是手艺。'],
      },
      {
        topic: 'dreams',
        lines: ['我要把星环广场的喷泉修成全银河系最亮的喷泉！'],
      },
      {
        topic: 'food',
        lines: ['西奥咖啡馆的肉桂卷是小镇的隐形税。'],
      },
    ],
  },
  {
    id: 'milo',
    name: '麦洛',
    alias: 'Milo',
    role: '酒馆老板',
    bio: '麦穗小酒馆的老板。嗓门大、心肠热，是全城消息的集散中心。',
    traits: ['豪爽', '八卦', '幽默', '夜猫子'],
    icon: '🍺',
    color: '#b37b4f',
    colorDark: '#7f5330',
    hair: '#593923',
    skin: '#e0aa83',
    accessory: 'scarf',
    homeId: 'home_east1',
    workVenueId: 'tavern',
    workStart: 840,
    workEnd: 1350,
    sleepStart: 1500,
    sleepEnd: 570,
    dayOff: 6,
    favorites: { eat: 'tavern', social: 'tavern', fun: 'plaza', rest: 'home_east1' },
    talk: [
      {
        topic: 'people',
        lines: ['我跟你讲，昨晚奥托在公所门口来回踱了十二圈，肯定又有大计划。'],
      },
      {
        topic: 'food',
        lines: ['新到的麦酒配烤栗子，连雨天的坏心情都能治。'],
      },
      {
        topic: 'town',
        lines: ['布兰来喝酒从来只点一杯，然后坐一晚上听别人说。'],
      },
      {
        topic: 'night',
        lines: ['夜里的小镇才最真实，白天大家都在演体面。'],
      },
    ],
  },
  {
    id: 'juno',
    name: '朱诺',
    alias: 'Juno',
    role: '园艺师',
    bio: '风栖公园的园艺师。能叫出每一棵植物的名字，也能听见它们抱怨天气。',
    traits: ['阳光', '外向', '植物迷', '细心'],
    icon: '🌿',
    color: '#6fa760',
    colorDark: '#47743c',
    hair: '#383329',
    skin: '#e8bd90',
    accessory: 'strawhat',
    homeId: 'home_west1',
    workVenueId: 'park',
    workStart: 450,
    workEnd: 960,
    sleepStart: 1320,
    sleepEnd: 345,
    dayOff: 3,
    favorites: { eat: 'bakery', social: 'plaza', fun: 'park', rest: 'park' },
    talk: [
      {
        topic: 'garden',
        lines: ['池塘边的绣球这两天喝饱了水，开心得都变成蓝紫色了。'],
      },
      {
        topic: 'people',
        lines: ['芬恩今天又钓了一上午，桶里只有一只螃蟹，他和它聊了半小时。'],
      },
      {
        topic: 'weather',
        lines: ['要是今晚下雨，明早的蘑菇一定冒得比奥托的演讲还快。'],
      },
      {
        topic: 'dreams',
        lines: ['我想在银杏树下种一排风信子，让整条街都香喷喷的。'],
      },
    ],
  },
  {
    id: 'nell',
    name: '奈尔',
    alias: 'Nell',
    role: '农场主',
    bio: '南坡农场的主人。起得比太阳早，讲话像刚拔出来的萝卜一样干脆。',
    traits: ['朴实', '倔强', '早起', '爽朗'],
    icon: '🌾',
    color: '#c39a52',
    colorDark: '#8e6d33',
    hair: '#59432d',
    skin: '#d7a37c',
    accessory: 'strawhat',
    homeId: 'home_south',
    workVenueId: 'farm',
    workStart: 390,
    workEnd: 900,
    sleepStart: 1290,
    sleepEnd: 300,
    dayOff: 1,
    favorites: { eat: 'home_south', social: 'plaza', fun: 'farm', rest: 'home_south' },
    talk: [
      {
        topic: 'garden',
        lines: ['今年南瓜长得比去年还倔，跟奥托一个脾气。'],
      },
      {
        topic: 'food',
        lines: ['早饭要吃得像皇帝。虽然我的皇帝早餐只有玉米糊和煎蛋。'],
      },
      {
        topic: 'weather',
        lines: ['云往西边跑，明天是个晒谷子的好天气。'],
      },
      {
        topic: 'town',
        lines: ['集市要是办在广场，我那筐番茄准能第一个卖完。'],
      },
    ],
  },
  {
    id: 'sable',
    name: '赛布尔',
    alias: 'Sable',
    role: '钟表匠',
    bio: '年轮木工坊二楼的钟表匠。古怪、专注、夜猫子，认为时间是一种可以修理的东西。',
    traits: ['古怪', '专注', '好奇', '夜猫子'],
    icon: '⏰',
    color: '#7a7995',
    colorDark: '#51506c',
    hair: '#a8a4b4',
    skin: '#e7bba2',
    accessory: 'goggles',
    homeId: 'home_north',
    workVenueId: 'workshop',
    workStart: 960,
    workEnd: 1410,
    sleepStart: 1530,
    sleepEnd: 540,
    dayOff: 3,
    favorites: { eat: 'cafe', social: 'workshop', fun: 'workshop', rest: 'home_north' },
    talk: [
      {
        topic: 'time',
        lines: ['小镇的钟慢了四分钟。别告诉奥托，我想看看他什么时候会发现。'],
      },
      {
        topic: 'work',
        lines: ['拆开一只旧怀表，里面居然藏着一小片干掉的四叶草。'],
      },
      {
        topic: 'people',
        lines: ['布兰做木头，我修齿轮，我们都不太说话，但工坊里很热闹。'],
      },
      {
        topic: 'night',
        lines: ['凌晨一点的钟声最好听，那时候没有人催时间快一点。'],
      },
    ],
  },
  {
    id: 'tilly',
    name: '蒂莉',
    alias: 'Tilly',
    role: '邮差',
    bio: '星环镇公所的邮差。全镇跑得最快的人，知道每封信从哪来，也大概猜得到里面写了什么。',
    traits: ['元气', '外向', '急性子', '热心'],
    icon: '📮',
    color: '#d9984f',
    colorDark: '#9e6b30',
    hair: '#a45437',
    skin: '#f2c5a4',
    accessory: 'cap',
    homeId: 'home_west2',
    workVenueId: 'townhall',
    workStart: 480,
    workEnd: 960,
    sleepStart: 1320,
    sleepEnd: 360,
    dayOff: 1,
    favorites: { eat: 'bakery', social: 'plaza', fun: 'plaza', rest: 'park' },
    talk: [
      {
        topic: 'town',
        lines: ['今天有十七封信、三张明信片，还有一盒寄错镇的果酱。'],
      },
      {
        topic: 'people',
        lines: ['玛拉每天早上都会往邮筒里塞一个纸袋，里面是给我的早餐。'],
      },
      {
        topic: 'weather',
        lines: ['下雨也得送信！顶多把信揣在怀里跑快一点。'],
      },
      {
        topic: 'dreams',
        lines: ['我想存钱买一辆绿色的自行车，车铃要能响三条街。'],
      },
    ],
  },
  {
    id: 'hugo',
    name: '雨果',
    alias: 'Hugo',
    role: '退休教师',
    bio: '退休的语文老师，现在是镇报的专栏作者。博学、健忘，爱讲同一个故事的两个版本。',
    traits: ['博学', '健忘', '慈祥', '话痨'],
    icon: '📖',
    color: '#9b8b6b',
    colorDark: '#6e6148',
    hair: '#cfc6b8',
    skin: '#e3b598',
    accessory: 'glasses',
    homeId: 'home_south',
    workVenueId: 'library',
    workStart: 600,
    workEnd: 900,
    sleepStart: 1320,
    sleepEnd: 360,
    dayOff: 4,
    favorites: { eat: 'cafe', social: 'library', fun: 'library', rest: 'park' },
    talk: [
      {
        topic: 'books',
        lines: ['我年轻时读过一句话：“慢慢走，欣赏啊。”今天才想起来是谁说的。'],
      },
      {
        topic: 'town',
        lines: ['从前这里只有三间屋子，一到晚上，星星比路灯多得多。'],
      },
      {
        topic: 'people',
        lines: ['蒂莉送信的时候总像一阵风，我还没来得及问她信是谁寄来的，她就跑了。'],
      },
      {
        topic: 'memory',
        lines: ['我昨天把眼镜忘在了图书馆的……嗯，你看见我眼镜了吗？'],
      },
    ],
  },
  {
    id: 'finn',
    name: '芬恩',
    alias: 'Finn',
    role: '渔夫',
    bio: '风栖公园池塘的常驻渔夫。慢悠悠、乐天，钓不钓得到鱼都算好天气。',
    traits: ['悠闲', '乐天', '安静', '耐心'],
    icon: '🎣',
    color: '#5f9ba4',
    colorDark: '#3b6a73',
    hair: '#6b5c48',
    skin: '#dca783',
    accessory: 'strawhat',
    homeId: 'home_south',
    workVenueId: 'park',
    workStart: 360,
    workEnd: 840,
    sleepStart: 1290,
    sleepEnd: 330,
    dayOff: 2,
    favorites: { eat: 'bakery', social: 'tavern', fun: 'park', rest: 'park' },
    talk: [
      {
        topic: 'fishing',
        lines: ['今天池塘很给面子，水面上全是碎银子一样的光。'],
      },
      {
        topic: 'people',
        lines: ['我钓到过最大的鱼有那么长——大概吧，鱼跑了之后我记不太清。'],
      },
      {
        topic: 'garden',
        lines: ['朱诺说池塘里的锦鲤认得她的脚步声，我看它们只是想来要吃的。'],
      },
      {
        topic: 'weather',
        lines: ['下雨的时候更好钓，鱼都探出头来听雨。'],
      },
    ],
  },
  {
    id: 'ash',
    name: '阿什',
    alias: 'Ash',
    role: '街头音乐家',
    bio: '星环广场的街头音乐家。白天写歌，傍晚开唱，觉得每个路过的人都像一句没写完的歌词。',
    traits: ['浪漫', '即兴', '自由', '怕孤独'],
    icon: '🎸',
    color: '#be6d91',
    colorDark: '#864969',
    hair: '#2f2a37',
    skin: '#e8b99b',
    accessory: 'tophat',
    homeId: 'home_east2',
    workVenueId: 'plaza',
    workStart: 960,
    workEnd: 1350,
    sleepStart: 1500,
    sleepEnd: 600,
    dayOff: 5,
    favorites: { eat: 'tavern', social: 'plaza', fun: 'plaza', rest: 'park' },
    talk: [
      {
        topic: 'music',
        lines: ['我昨晚写了一句：“路灯把雨缝成了线”，还差一个押韵的词。'],
      },
      {
        topic: 'people',
        lines: ['麦洛说我的歌能下酒。我觉得他是在委婉地让我少唱两首。'],
      },
      {
        topic: 'dreams',
        lines: ['有一天我要在广场开一场演唱会，全城的人都带着小板凳来。'],
      },
      {
        topic: 'night',
        lines: ['白天的广场是大家的，夜晚的广场只属于琴弦和风。'],
      },
      {
        topic: 'music',
        lines: ['你听——喷泉的水声，像不像一首不会结束的前奏？'],
      },
    ],
  },
];

export const SEED_BY_ID: Record<string, ResidentSeed> = Object.fromEntries(
  RESIDENT_SEEDS.map((seed) => [seed.id, seed]),
);

export interface SeedRelationship {
  a: string;
  b: string;
  affinity: number;
  familiarity: number;
}

export const SEED_RELATIONSHIPS: SeedRelationship[] = [
  { a: 'mara', b: 'poppy', affinity: 72, familiarity: 82 },
  { a: 'mara', b: 'theo', affinity: 38, familiarity: 58 },
  { a: 'theo', b: 'iris', affinity: 34, familiarity: 22 },
  { a: 'iris', b: 'hugo', affinity: 58, familiarity: 63 },
  { a: 'hugo', b: 'otto', affinity: 39, familiarity: 51 },
  { a: 'rosa', b: 'bram', affinity: 28, familiarity: 31 },
  { a: 'wren', b: 'bram', affinity: 44, familiarity: 68 },
  { a: 'milo', b: 'wren', affinity: 36, familiarity: 62 },
  { a: 'otto', b: 'milo', affinity: -21, familiarity: 74 },
  { a: 'sable', b: 'bram', affinity: 55, familiarity: 71 },
  { a: 'juno', b: 'theo', affinity: 45, familiarity: 64 },
  { a: 'juno', b: 'finn', affinity: 51, familiarity: 43 },
  { a: 'nell', b: 'finn', affinity: 52, familiarity: 82 },
  { a: 'nell', b: 'hugo', affinity: 38, familiarity: 57 },
  { a: 'ash', b: 'milo', affinity: 48, familiarity: 53 },
  { a: 'ash', b: 'rosa', affinity: 25, familiarity: 36 },
  { a: 'tilly', b: 'poppy', affinity: 63, familiarity: 77 },
  { a: 'tilly', b: 'mara', affinity: 48, familiarity: 69 },
  { a: 'wren', b: 'otto', affinity: 34, familiarity: 46 },
  { a: 'sable', b: 'otto', affinity: 12, familiarity: 39 },
  { a: 'iris', b: 'sable', affinity: 33, familiarity: 61 },
  { a: 'iris', b: 'otto', affinity: 24, familiarity: 58 },
  { a: 'bram', b: 'milo', affinity: 27, familiarity: 49 },
  { a: 'rosa', b: 'theo', affinity: 31, familiarity: 42 },
  { a: 'juno', b: 'rosa', affinity: 52, familiarity: 57 },
  { a: 'ash', b: 'theo', affinity: 39, familiarity: 45 },
];
