# 回声镇 · 架构备忘（v0.3）

一份围绕 M3「小院与订单」的技术地图。项目刻意保持「纯 TypeScript 全栈、零外部数据库、零 Python 运行时」，一条 `npm start` 就能跑；美术与音乐都是程序生成的。

## 一次循环里发生了什么

```text
浏览器 React + Canvas 2D  ── player_input (WS 上行)
        ▲  snapshot (10 Hz)
        │
Express + ws  ── MetricsSampler ── nvidia-smi (每 1s)
        │
        ▼
50ms 驱动器
  ├─ world.tick(realMs)        真实时间 × 速度档 → 0.5 游戏分钟固定步
  │   ├─ planNextIntent()      规则 + 效用评分（居民大脑）
  │   ├─ TownGrid.findPath()   加权 A*，道路优先，不穿墙/水
  │   ├─ 移动/需求/关系/记忆    纯确定性状态机
  │   ├─ tickConversations()   每 12 游戏分钟批量收件
  │   └─ 午夜 generateDailyNewspaper()
  ├─ world.updatePlayer(realMs) 玩家化身实时行走，独立于模拟速度
  ├─ 玩家操作 API（对话、小院、订单、睡觉）同步改 World 后广播并落盘
  ├─ 每 ≥3s 写 data/save.json
  └─ 每 100ms 广播 Snapshot
```

**玩家输入**：浏览器把 WASD/方向键状态通过同一个 WebSocket 上行 `{type:'player_input',dx,dy}`；服务端 `World.setPlayerInput()` 记录，`updatePlayer()` 以 3.15 格/现实秒移动。碰撞用四个半径 0.27 格的探针 + X/Y 分轴滑动，所以玩家不会穿进建筑或水域。断开连接 / 打开弹窗 / 开始对话都会发零输入并清除按键。`speed` 只影响小镇时间，不影响玩家速度。

## 玩家的生活切片

### 每日委托与睡眠

- 初始：`小满`，日报新编辑，站在 `newsroom` 日报社门口 `(58.5, 27.2)`，金币 0，与每位居民初始好感 6 / 熟识 4。
- 每天一个 `PlayerTask`，按 `sleepCount` 轮换：
  - `talk_any`：和 3 或 4 位不同居民聊天，奖励 15 / 20 金币。
  - `talk_to`：和指定居民聊天，奖励 12 金币。
- 选择回应后 `World.recordPlayerInteraction()` 一次完成：
  - 玩家→居民关系（`player.relationships`）好感/熟识变化；
  - 写入居民长期记忆（含玩家名字、玩家的话、自己的回答）和 `thought`；
  - 推入 `player_chat` 事件（进入事件流与事件日志）；
  - 更新当日 `talkedToday` 与委托，完成即加金币并推 `milestone` 事件。
- `World.sleepToNextMorning()`：先调用 `advanceMinutes()` 让小镇自己走完夜路、跨过 00:00 发布日报，再醒在**下一个 07:00**。世界速度回到 1×，玩家传送回日报社门口，`talkedToday` 清空，发新委托；然后结算菜畦生长、必要时发新订单，事件流写「第 N 天 · 早上好，小满」。如果玩家在凌晨之后才睡，会醒在同一日历日的 07:00；早上 7 点后睡则是下一天。
- 每场对话开始前客户端会 `setSpeed(0)` 暂停小镇时间，结束后恢复原速度；所以居民不会说着话走开。

### 小院与订单（M3）

- `shared/farming.ts`：`CROPS` 定义四种作物（天/种子价/售价）：`radish` 1 天 4→9、`marigold` 2 天 8→22、`tomato` 3 天 12→34、`pumpkin` 4 天 18→58；`GARDEN_LAYOUT` 在公园旁 `(53..55, 29..30)` 放 3×2 菜畦，初始解锁 4 块；`GARDEN_UNLOCK_COSTS = [25, 60]`。这些坐标加入 `map.extraBlocked`，玩家与居民寻路都不会穿过菜畦；菜畦附近的随机树/灌木生成也避开了保留地。
- `PlayerState.garden` 保存：六块 `plots`（坐标、是否解锁、作物 id、0..growDays 的阶段、是否浇水）、`seeds`、`produce`、`harvestCount`、累计收获/累计售出收入/累计播种、`unlockedCount`、当前 `order` 与 `ordersCompleted`。
- **种植**：`plantCrop(plotId, cropId)` 校验解锁/空地/种子库存后扣种子，阶段置 0。**浇水**：`waterGarden()` 一键给所有未浇水且未成熟的菜畦浇水；`waterGarden(plotId)` 单块浇水；浇水不花钱，每天可浇一次。
- **过夜**：`sleepToNextMorning()` 在推进时间前先记录 `rainAtBedtime = weather === 'rain'`。醒来时只有 `plot.watered || rainAtBedtime` 的已种菜畦才 `stage+1`（上限 growDays），然后所有菜畦 `watered=false`；产成熟/生长事件。下过雨的夜晚省去浇水。如果当前订单已交付（或为空），按 `ordersCompleted` 生成次日新订单；未交付的订单不会过期。
- **收获与出售**：成熟（`stage >= growDays`）后 `harvestPlot` 清空菜畦并增加 `produce` 与图鉴计数；`sellProduce(cropId, all?)` / `sellAllProduce()` 把收成按 `sellPrice` 换成金币，记入 `totalEarned`。
- **买种与开垦**：`buySeed(cropId, qty)` 按 `seedCost` 扣金币；`unlockPlot(plotId)` 只允许按 index 开下一块荒地，扣 25 后 60 金币并把 `unlockedCount` 加一。
- **订单**：订单模板按 `ordersCompleted` 循环——玛拉(萝卜×2,+8)、罗莎(金盏花×1,+10)、西奥(番茄×1,+12)、奥托(南瓜×1,+16)、朱诺(金盏花×2,+18)、雨果(萝卜×3,+12)；每完成一轮数量 +1、bonus +4。`fulfillGardenOrder()` 校验 `produce` 足够，扣货，按 `sellPrice×quantity+bonus` 发金币，订单标为 `fulfilled`，`ordersCompleted++`；该居民好感 +4、熟识 +2，写入一条「小满送来自己种的作物」记忆并推 `garden` 事件，然后由下一次睡眠刷新订单。
- **界面**：`GardenModal` 全部从 snapshot 读数据、由 API 返回 `{snapshot,message}` 回写；显示天气/明早成熟预报、六块菜畦（播种/浇水/收获/开垦）、种子铺、收成篮、订单条、小院手记五项长期目标与图鉴。顶栏「🏡 小院」带成熟数量徽标；按 `G` 打开，`ModalShell` 处理 `Esc`。

### 玩家对话（规则 + LLM）

`server/player-dialogue.ts` 负责提示词、模板与解析；`server/index.ts` 负责 HTTP 会话。

1. `POST /api/player/interact {residentId}`：校验距离 ≤ 2.6 格、未在睡眠窗口；先构造模板包（永远可用），然后如果 LLM ready 就直接 `llm.chat()`（不经过后台队列，优先级更高，超时 15s）。要求模型只输出：
   `{greeting, choices:[{text,reply,topic,affinity,familiarity} × 3]}`。
   服务端严格校验 JSON / 数量 / 字段，并把结算范围钳制到好感 -2..4、熟识 1..4。不合法或失败回退模板；返回值带 `source: 'llm' | 'rules'`，界面显示「✦ LLM 即兴」。
2. `POST /api/player/choose {sessionId, choiceId}`：会话一次性。将选项里的文本/回应/数值交给 `recordPlayerInteraction()` 结算，然后广播快照并立即存档。重复选择返回 409。
3. 会话存在内存 Map（最多 64 个），不写入存档；重启/对话中关闭页面只会丢这一轮会话，已结算数据安全。

模板回退会从居民自己的 `seed.talk` 里找与主题匹配的句子，结合当前是否节庆/下雨/有流言来写「镇上新鲜事」，并保证三个选项互不相同；LLM 不回传模板给它抄，避免 4B 模型复读。

### 存档

- `World.toSave(): WorldSave` / `new World({ save })`；`WorldSave.version = 1`。
- 内容：seed、now、speed、天气/节庆、完整居民数组、事件、日报、流言、玩家（**含 garden 菜畦/种子/收成/订单**）、计数器、`nextChatCheckAt`、`rng.getState()`。
- 服务端启动先读 `data/save.json`；坏文件或不兼容版本回退新镇。读档后 RNG 继续从上次位置推进，所以恢复后的模拟是确定的。
- 写入时机：50ms 循环每 3 秒；`player/choose`、`player/sleep`、`reset` 后立即；进程退出前。单槽位，覆盖写入。
- **向后兼容**：读入 v0.2 的 v1 存档时若缺少 garden，会自动补 `createInitialGarden()` 和首张订单；不需要手工迁移。v1 schema 仍是 `version:1`。
- `POST /api/reset` 创建全新世界并立即覆盖 save；事件日志 `events.jsonl` 仍追加保留。

## 「两个脑子」怎么协作

- **规则层**裁决所有世界事实：数值、位置、路径、需求、关系、记忆、委托、金币、日报、存档。无 token 成本、确定、可重放（同 seed）。
- **LLM 层**分两类：
  - 后台润色：居民间对话先规则生成，再由 `enqueueDialogueEnhancement` 异步改写 2–4 句；队列最多 12 待处理、同时 1 个，满了保留模板。世界主循环从不 `await`。
  - 玩家对话：玩家主动按 E，可接受等待；模型超时/坏 JSON 立即退回模板。核心数值仍由规则层按预定义范围结算，模型不能直接改世界。
- 所有 LLM 输出进入世界前都必须通过说话人/长度/字段校验；`applyLlmDialogue()` 仍拒绝改写不合法的说话人。

## 图形、镜头与音频

- `TownRenderer`：静态图层一次性缓存（草地、路、建筑、道具），动态层 60fps 绘制喷泉、雨、萤火虫、居民、玩家、气泡、灯光。居民与玩家位置在 10Hz snapshot 之间用 130ms 插值平滑。
- **M3 美术与动画**：`drawGarden` 在菜畦坐标画木框、湿润土壤、水珠与成熟闪点；`drawCropArt` 为四种作物按阶段画专属 Canvas 精灵（萝卜叶/金盏花/番茄/南瓜），每帧微微摇摆。`drawAmbientLife` 在晴暖时段放 5 只扑翼蝴蝶、四个烟囱升起烟团、18 片花瓣/叶子缓慢飘过全图。`Portrait` 增加 `neutral / happy / thinking / sad / annoyed` 五种表情，对话加载与回答时随情绪切换；`ResidentDetail` 按 mood 选择表情。睡觉后 `App` 显示 1.8 秒「第 N 天」晨光过场。`CropArt.tsx` 是与 Canvas 精灵对应的 SVG 手绘插图，用于小院、种子铺和收成篮。
- **镜头**：`player` 模式内部缩放 2×（1440×864 画布显示 30×18 格逻辑视野），中心跟随玩家并在世界边缘硬夹取；`town` 模式缩放 1× 显示完整 60×36 地图。`camZoom/camCenter` 每帧插值过渡。指针命中测试先把 canvas 像素反变换为世界坐标，再与角色包围盒比较。
- 玩家用 `beret` 配饰 + 金色脚环区分；`drawResident` 被复用来画玩家和居民的同一个 2D 人形骨架。居民与玩家各有一个程序化 SVG 头像（`Portrait.tsx`），用居民色板/发色/肤色与配饰生成，不依赖外部图片。
- `src/audio/music.ts`：Web Audio 程序化合成，Fmaj7–Cmaj7–Dm7–Bbmaj7 循环；三角波铺底 pad、正弦/三角贝斯、稀疏「毛毡钢琴」拨奏、五声音阶铃音旋律，加延迟与低通滤镜；`setMood` 按夜色/雨/星光节改变截止频率，雨声来自带通滤波噪声，节庆叠高音乐句。不使用音频文件；浏览器自动播放策略要求第一次用户手势才 `AudioContext.resume()`，开关状态存 localStorage。

## 关键数值

| 项 | 值 |
|---|---|
| 时钟 | 1×：1 现实秒 = 1.5 游戏分钟（一天约 16 分钟）；8× = 12 游戏分钟/秒；32× = 48 游戏分钟/秒（约 30 秒一天） |
| 速度档 | 0 / 1 / 2 / 4 / 8 / 32（键盘 1/2/4/8，32 仅按钮） |
| 模拟步 | 0.5 游戏分钟 / step，50ms 循环用时间累加器；`tick` 把 realDelta 限幅 250ms |
| 快照 | ~10 Hz，WebSocket 全量推送 |
| 玩家 | 3.15 格/现实秒；碰撞半径 0.27 格；交互范围 UI 2.5 / 服务端 2.6 格；玩家行走不随世界 speed 缩放 |
| 居民 | 1.1 格/游戏分钟；A* 8 邻域、不切角；优先道路 |
| 记忆 | 每人最多 80 条；快照只带最近 10 条 |
| 关系 | affinity -100..100，familiarity 0..100；玩家好感初始 6、熟识初始 4 |
| 玩家对话 | LLM 超时 15s；选项 3 个；一次只接受一个选择；会话内存 64 个 |
| 小院 | 6 块菜畦（初始 4 块）；初始种子萝卜×3、金盏花×1；开垦 25 / 60 金币；浇水/天一次；下雨自动浇水 |
| 作物 | 萝卜 1 天 4→9；金盏花 2 天 8→22；番茄 3 天 12→34；南瓜 4 天 18→58；收获 1 份/块 |
| 订单 | 初始 6 种模板（居民/作物/数量/加成）；完成后次日刷新；数量按轮 +1、加成按轮 +4；好感 +4、熟识 +2 |
| 后台 LLM 队列 | 最多 12 待处理、同时 1 生成；满了保留模板 |
| 存档 | v1 JSON，每 3s + 关键写入后落盘；单槽位 |

## HTTP / WS 接口（M2 / M3 新增）

- `WS →` `{type:'snapshot',snapshot}`（10Hz，含 `snapshot.player`）。
- `WS ←` `{type:'player_input',dx,dy}`（dx/dy ∈ [-1,1]）。
- `POST /api/player/interact {residentId}` → `{ok, session}`；距离/熟睡/无居民返回 4xx。
- `POST /api/player/choose {sessionId, choiceId}` → `{ok, outcome}`；outcome 包含关系、金币、任务、完成标记。
- `POST /api/player/sleep {confirm:true}` → `{ok, snapshot, day, task}`；同步推进到下一清晨并返回快照。
- `POST /api/player/garden/plant {plotId, cropId}` → `{ok,snapshot,message}`（校验解锁/空地/种子库存）。
- `POST /api/player/garden/water {plotId?}` → 单块或全部浇水。
- `POST /api/player/garden/harvest {plotId}` → 收获一份进收成篮。
- `POST /api/player/garden/buy {cropId,quantity?}` → 买种子；`/sell {cropId,all?}` 或 `/sell-all` → 卖收成。
- `POST /api/player/garden/unlock {plotId}` → 按顺序开垦下一块；`/fulfill` → 交付当前订单，发金币、好感和记忆。
- 旧接口仍可用：`/api/bootstrap`、`/api/speed`、`/api/inject`、`/api/reset`、`/api/llm/config`、`/api/export/events`。

## 数据文件

- `data/events.jsonl`：追加写入，一行 `{kind, sessionId, realAt, event}`；含 `player_chat` 与 `garden`（播种/收获/卖出/订单/清晨生长）；重置不删旧行。
- `data/save.json`：见上；不进 git。
- `data/llm.json`：本地 LLM 地址/模型（可选 API key，不进 git）。
- `data/screenshots/`：UI 测试截图；`docs/screenshots/` 是入库的展示截图。
- `GET /api/export/events` 可直接下载 JSONL。

## 接下来的路线（按优先级）

1. **把收成送给具体的人**：任何居民都可收下收获作为礼物（各自偏好），更多多日关系委托、生日和共同活动；LLM 只在候选台词/选项中发挥，数值与后果仍由状态机裁决。
2. **让小镇更可走**：日报社/面包房/咖啡馆室内、家具与菜圃装饰、体力与工具升级、可放置的摆件；把金币的用途从种子/菜畦扩展到个性化空间。
3. **美术批量精修**：按 [ART_STYLE.md](ART_STYLE.md) 用已实现的作物/菜畦/五种头像表情/环境动画作为风格帧；再替换玩家+3 位核心居民手绘行走帧、更多作物和室内。
4. **音频与季节**：每时段/天气/节庆 3–4 段音乐变体、脚步/浇水/收获的合成反馈声；给作物加入季节和稀有变种。
5. **更大压力层**：可配置居民数；LLM 队列并发 2；TTS 声线（Kokoro/ONNX）；本地模型对日程候选行动做选择。
