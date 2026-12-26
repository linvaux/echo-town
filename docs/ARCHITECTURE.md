# 回声镇 · 架构备忘（v0.2）

一份围绕 M2 垂直切片的技术地图。项目刻意保持「纯 TypeScript 全栈、零外部数据库、零 Python 运行时」，一条 `npm start` 就能跑；美术与音乐都是程序生成的。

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
- `World.sleepToNextMorning()`：先调用 `advanceMinutes()` 让小镇自己走完夜路、跨过 00:00 发布日报，再醒在**下一个 07:00**。世界速度回到 1×，玩家传送回日报社门口，`talkedToday` 清空，发新委托，事件流写「第 N 天 · 早上好，小满」。如果玩家在凌晨之后才睡，会醒在同一日历日的 07:00；早上 7 点后睡则是下一天。
- 每场对话开始前客户端会 `setSpeed(0)` 暂停小镇时间，结束后恢复原速度；所以居民不会说着话走开。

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
- 内容：seed、now、speed、天气/节庆、完整居民数组、事件、日报、流言、玩家、计数器、`nextChatCheckAt`、`rng.getState()`。
- 服务端启动先读 `data/save.json`；坏文件或不兼容版本回退新镇。读档后 RNG 继续从上次位置推进，所以恢复后的模拟是确定的。
- 写入时机：50ms 循环每 3 秒；`player/choose`、`player/sleep`、`reset` 后立即；进程退出前。单槽位，覆盖写入。
- `POST /api/reset` 创建全新世界并立即覆盖 save；事件日志 `events.jsonl` 仍追加保留。

## 「两个脑子」怎么协作

- **规则层**裁决所有世界事实：数值、位置、路径、需求、关系、记忆、委托、金币、日报、存档。无 token 成本、确定、可重放（同 seed）。
- **LLM 层**分两类：
  - 后台润色：居民间对话先规则生成，再由 `enqueueDialogueEnhancement` 异步改写 2–4 句；队列最多 12 待处理、同时 1 个，满了保留模板。世界主循环从不 `await`。
  - 玩家对话：玩家主动按 E，可接受等待；模型超时/坏 JSON 立即退回模板。核心数值仍由规则层按预定义范围结算，模型不能直接改世界。
- 所有 LLM 输出进入世界前都必须通过说话人/长度/字段校验；`applyLlmDialogue()` 仍拒绝改写不合法的说话人。

## 图形、镜头与音频

- `TownRenderer`：静态图层一次性缓存（草地、路、建筑、道具），动态层 60fps 绘制喷泉、雨、萤火虫、居民、玩家、气泡、灯光。居民与玩家位置在 10Hz snapshot 之间用 130ms 插值平滑。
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
| 后台 LLM 队列 | 最多 12 待处理、同时 1 生成；满了保留模板 |
| 存档 | v1 JSON，每 3s + 关键写入后落盘；单槽位 |

## HTTP / WS 接口（M2 新增）

- `WS →` `{type:'snapshot',snapshot}`（10Hz，含 `snapshot.player`）。
- `WS ←` `{type:'player_input',dx,dy}`（dx/dy ∈ [-1,1]）。
- `POST /api/player/interact {residentId}` → `{ok, session}`；距离/熟睡/无居民返回 4xx。
- `POST /api/player/choose {sessionId, choiceId}` → `{ok, outcome}`；outcome 包含关系、金币、任务、完成标记。
- `POST /api/player/sleep {confirm:true}` → `{ok, snapshot, day, task}`；同步推进到下一清晨并返回快照。
- 旧接口仍可用：`/api/bootstrap`、`/api/speed`、`/api/inject`、`/api/reset`、`/api/llm/config`、`/api/export/events`。

## 数据文件

- `data/events.jsonl`：追加写入，一行 `{kind, sessionId, realAt, event}`；含 `player_chat`；重置不删旧行。
- `data/save.json`：见上；不进 git。
- `data/llm.json`：本地 LLM 地址/模型（可选 API key，不进 git）。
- `data/screenshots/`：UI 测试截图；`docs/screenshots/` 是入库的展示截图。
- `GET /api/export/events` 可直接下载 JSONL。

## 接下来的路线（按优先级）

1. **一条完整的「可玩的一天」**：小院子/小菜园、体力、物品栏、小商店（金币花费出口）、可进入的日报社/面包房/咖啡馆室内；把一天的体验从 2 分钟拉到 10–15 分钟。
2. **关系事件**：把礼物、生日、共同活动、约定写进结构化状态；LLM 只在候选事件/选项里填台词，具体后果仍由状态机裁决。
3. **美术批量资产**：先按 [ART_STYLE.md](ART_STYLE.md) 做 1 张风格帧和 1 个小资产包（玩家 + 3 位核心居民的四向行走帧 + 3 个表情头像 + 2 个室内），验证镜头/UI 后再铺 16 人。
4. **音频扩展**：每时段/天气/节庆 3–4 段音乐变体、脚步/环境声、合成音量控制。
5. **更大压力层**：可配置居民数 + 更多人物/位置；LLM 队列并发 2；TTS 声线（Kokoro/ONNX）；用本地模型做日程候选选择。
