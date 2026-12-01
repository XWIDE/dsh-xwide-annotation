## [未发版] - 2026-12-01 晚间（页脚版本统一 · 判据改回真形态 · 今日六刀补记）

### 变更

- **页脚版本串三处打架（刀B）**：真被渲染的是 `client.js` L4721 那行硬编码 `innerHTML`，它当时写着 **v1.7.24** —— 一个从没发布过、也不在 package.json / git tag 里的号；常量 `ANN_FOOT_TEXT`（L8529，写 v1.7.15）**从没上屏**。现把渲染行改回 `v1.7.15`（与已发布 tag、package.json 一致），并在该行注释写明「改版本号只改这里」。
- **死代码登记**：`annReaderOpen`（L4421–4574，约 150 行）全文件零调用点 —— 是本地阅读浮层被推翻后留下的，列入清理清单，暂不删。

### 判据（随需求改，第 1 次）

- 旧判定器 `_probe_reader.py` 的 R1/R2/R4 锁的是**你已推翻的形态**（「打开本地阅读浮层」「点行不得惊动宿主」）。你的原话（截图 `pic-1201-0133-228f7cf0.png`）：「我没要后面这个展开来的大面板……我想的是在原文里面去看快速定位呀」→ 该判定器判据作废，保留文件仅作历史证据。
- 新建 `_probe_rowjump.py` 按新形态判 6 条，**6/6 PASS**：J1 点行触发宿主跳转恰 1 次 / J2 大纲面板随之关闭 / J3 不再出现 `#dshap-reader` / J4 对话区无 `.dshap-flow-snap` 假消息 / J5 点行同步耗时 4 ms（<200 ms 不卡线程）/ J6 页脚渲染 = v1.7.15。回归：`_verify_all.py` FAST 1.6s / SLOW 3.6s / D2 封顶提示 / CLEAR_ISO 全绿；语法闸 `node --check` exit 0。截图 `.dsh/pics/footver_1715.png`。

### 今日六刀补记（当天只写了代码没写账，此处补齐）

- 11:57 徽标配色与正文高亮同源（圆点直接借同号 `.dsh-ann-hl` 的实色，借不到才回退算法）。
- 12:34 大纲圆点同样改为借用正文高亮实色（同上口径，两处物理同源）。
- 13:10 胶囊按钮诊断：把 selectionchange / pointer 链路读数打到页面，定位「点了没反应」。
- 13:25 灰字修复：面板内文字对比度走 `inkSafe()`，不再写死颜色。
- 13:34 徽标灰底修复：底色为灰时用 `inkSafe()` 决定字色＋text-shadow，保证 32px 圆点上数字可读。
- 14:10 **logclean（启动日志降噪）——从未落盘**：当晚 `client.js` 的 SHA1 与备份 `.bak-20261201-1410-before-logclean` 完全相同，说明那一刀只改了别处副本或被覆盖，功能不在这次发布的字节里。

## v1.7.16 (2026-12-01) —— 已按用户指令回滚（代码当晚撤，功能未启用）
- 「一次取全」运行时探针 probeBulk：asar 实测正规口 session/events（游标分页）挂在 /api/remote.mux WS 上、无现成 HTTP；插件不猜协议——扫到宿主句柄才调并按返回形状保守收数据，扫不到照实写 no-handle 回退 loadThrough 翻页链。
- 接线：空闲 8s 自动先探快口；面板「后台补齐历史」按钮同样先快口后回退；结果落 localStorage dshap.bulkProbe；控制台 __dshapTextCache.probeBulk(cb)。
- 判定器 _probe_bulk.py 3/3 PASS（无句柄诚实回退 / 假句柄收 2 条入缓存 / localStorage 落盘）；_probe_textcache.py T1-T3 PASS；_verify_all.py FAST/SLOW/D2/CLEAR_ISO 读数正常。
- 语法闸 node --check exit 0；无 BOM；543,405 B；sha1=3cfadce0007c417d0bb4bc205b442e5ab420a520

# Changelog

## [1.7.15] - 2026-12-01 (停用对话区插块；同日的「本地阅读浮层」当晚被你推翻，最终形态＝点行直接落原文)

### 变更

- 用户 m01813 截图判定「这个功能没有用」：那块副本被追加到会话最末（turn 取不到就 appendChild），他本来就在最底部，看着像凭空多一条假消息；而且只复制一句话，没让他看到整段。
- 停用 `.dshap-flow-snap` 往宿主正文插块；点标注改成打开 `#dshap-reader` 浮层：本地文字块 + 前后各 8 条上下文 + 高亮被批注那句 + 【批注】，全程 0 往返。
- 浮层底部常驻进度：「后台同步中/空闲 · 本地已攒 N 条」＋「后台补齐历史」按钮；「↦ 跳正文」保留，按需才惊动宿主。
- ⚠ **订正（同日更晚）**：上面两条里的「打开 `#dshap-reader` 浮层」当天就被你推翻（原话见顶部「未发版」节），最终落地的只有「停用 `.dshap-flow-snap` 插块 ＋ 点行直接跳原文并关面板」；浮层代码留在包里无人调用。当时写的判定器 `_probe_reader.py` 判的是废形态，已作废。

### 判定器

- `_probe_reader.py`（新建）五项全绿：reader 存在/有宽高/挂 body 不在 #chat、mark=机器学习、seq 标签 3 条、`.dshap-flow-snap`=0、零宿主调用、Esc 关得掉。
- `_probe_textcache.py` T2 判据随需求改（第2次）：由「对话区出现快照块」改判「打开本地阅读浮层且页面真看得见」。
- `_probe_snapshot.py` C3 判据同步改为浮层；`_probe_harvest.py`、`_verify_all.py` 保持全绿。
## [1.7.14] - 2026-11-30 (用户设计：定位只读本地文字块，后台静默补齐)

### 用户原话（m01757）
「只是去找那一块的时候，快速定位到一块的时候，先断开。弄完之后，走个进度条，让它连上，不就完了吗？那个连可以是后台看不到的，这样不就同步了吗？」

### 改
- 新增后台采集器 `harvestAll()`：按「当前最小 seq - 1」向宿主借上一页，每借一页就把 DOM 正文收进 IndexedDB；连续两页没有新内容即停。不滚页面、不改宿主数据、`stopHarvest()` 可随时停。
- 宿主取页口收窄暴露为 `window.__dshapLoadThrough(seq)`（只读；拿不到返回 null，采集器据此停手）。
- 页面稳定 8 秒后自动跑一次；`localStorage dshap.noHarvest=1` 可关；控制台 `__dshapTextCache.harvestAll()` 手动触发。
- 修 `harvestAll` 运行中再次调用不给回调的挂死问题（判定器实测卡死）；补 `state()` / `blocks` / `low()` 读数。

### 判定器（`_probe_harvest.py` 新建）
- H1 连续借页 calls=5、count 3→18、low 3000→2985、stop=aborted；H2 到开头 stop=top；H3 无口子 stop=no-api pages=0；H4 假装加载 stop=no-progress pages=2；VERDICT=PASS、errs=[]。
- 回归：`_probe_textcache.py` PASS（12ms）、`_probe_snapshot.py` PASS、`_verify_all.py` FAST 1.5s / SLOW 4.1s / D2 5.0s＋BAR_GONE＋会话隔离保持。

### 否定证据
- 采集靠宿主翻页，每页 1.2 秒节奏，长会话首次要几分钟才攒全；攒全之前远跳仍只靠建标快照，会如实提示「还没攒到」。

### 这次没验到什么
- 真机里 `session.loadThrough` 是否会被宿主「无进展页」判停、IndexedDB 跨重启是否保留 —— 无头夹具只能造假口子，没有真机读数。
## [1.7.13] - 2026-11-30 (本地全文缓存：点标注＝本地查字符串，0 往返，11ms 上屏)

### 改（用户 m01569「现在只做看＋定位这一件事，先把缓存和跳转跑通，工具调用和 @ 一律先不接」）
- 新增「本地全文缓存 v1」：把 `[data-chat-anchor-key]` 行的正文按 seq 抠下来，内存 + IndexedDB 双写；MutationObserver ＋ 2 秒定时扫，宿主每翻一页顺带收进来；暴露 `window.__dshapTextCache.find(原文)`。
- 点标注改为先查本地缓存：命中就直接用缓存里的整段原文渲染并高亮（`annSnapOverrideText`），状态行写明「本地全文命中（缓存第 N 条）· Xms · 0 往返」。
- 判定器 `_probe_textcache.py`：T1 缓存命中 `{count:3, hit:{seq:4, at:21, len:60}}`；T2 `cost_ms=13`、`snap_rects=1`、`snap_mark=机器学习`、状态行「本地全文命中（缓存第 4 条）· 11ms · 0 往返」；T3 `nav_called=null`（零宿主跳转）。VERDICT=PASS。
- 回归：`_probe_snapshot.py` 六项 PASS（判据随需求同步改，第 1 次）；`_verify_all.py` FAST 1.5s / SLOW 4.1s / D2 5.0s＋BAR_GONE＋会话隔离保持。
- 否定证据：缓存只覆盖「已看过/已翻过」的行；没到过的历史仍靠建标时存的 snap 兜底，首次远跳会提示「本地缓存里还没攒到」。

## [1.7.12] - 2026-11-30 (C 方案真身：点标注＝把本地快照块插进对话区并瞬间滚过去)

### 改 (用户 m01439「还是非常的卡，这个不是我期望的结果，C不能实现吗」)
- 上一版把 C 做成了「在面板里看副本」——那不是用户说的 C。这一版改成：**点条目就把快照块插进对话正文区并 `scrollIntoView({block:'center'})` 滚到屏幕中间**，零网络往返。
- 新增 `annSnapInFlow(it)`（`renderList` 内，`annFillDetail` 之后）：取 `snap`（没有就按原文回查盘上清单）→ 清掉旧的 `.dshap-flow-snap` → 找第一条 `data-chat-turn >= 本条 turn` 的行插在它前面（找不到就追加在最末）→ 那块自带横幅「本地快照 · 建标时存下的原样（0 秒，不走宿主加载）· 真实位置点面板里的「↦ 跳正文」」→ `mark` 高亮被批注那句 → `【批注】`。
- React 重绘会清掉插入节点：补挂 2 秒（每 250ms 一次，`document.body.contains` 判定）。
- 行点击状态行改为「已在对话区插入本地快照并滚过去了（0 往返，不等宿主）· 真实位置点上方「↦ 跳正文」」；折叠时顺手移除该块。
- 真实位置仍只由 `↦ 跳正文` 负责（那一下才可能触发宿主加载）。

### 判定器 (`_probe_snapshot.py`，六项全绿)
```
{"checks":{"A_turn_saved":true,"C1_snapshot_viewer":true,"B_local_expand_status":true,
           "C2_local_only_no_host_call":true,"C3_flow_snapshot_in_chat":true,
           "D_jumpbtn_uses_snapshot_turn":true},
 "flowSnap":{"inPanel":false,"rects":1,"mark":"机器学习","len":113,"dist":53},
 "viewer":{"src":"snapshot","len":68,"mark":"机器学习","hasNote":true,"rects":1},
 "errs":[],"VERDICT":"PASS"}
```
`dist=53` ＝ 插入块中心距视口中心 53px（真的滚过去了）；`inPanel=false` ＝ 块在对话区不在面板里。

### 没验到的
- 真宿主里 React 是否会在我补挂窗口之后再清一次（2 秒后仍被清掉就只剩面板那份）。
- `turn` 对不上时落点会偏（按「第一条 turn>=want」近似），真长会话里可能落在相邻一两轮处。

## [1.7.11] - 2026-11-30 (C 方案：点条目本地渲染整段原文快照，零宿主往返 / 本会话内)

### 改 (用户 m01283「不行，是不是只能走C方？但是C方案我也我的意思也是只针对快照，也只针对当前对话」)
- **C·建标即存整段原文**：`captureAnchor` 记 `rowText`（该行 `textContent` 去空白，上限 4000 字）→ `saveAnnotation` 存进条目 `snap`；落盘/回灌两条路径都序列化 `snap`；老条目在目标行恰好挂出时按 `rowEl.textContent` 回填（没挂出就仍然只有被批注那一句）。
- **C·本地渲染器** `annFillDetail(detail, it)`：点条目 → 清空详情 → 整段原文 + `<mark>` 高亮被批注那句 + `【批注】` + 上标编号，**不碰宿主、零往返**；面板条目常来自精简映射（无 snap），按原文回查盘上清单补一次。
- **C·点击不再自动跳正文**：上一版点条目会顺手发起宿主跳转，那一下就是用户截图里那 50 次 `dsh-resource://api/api/chat?...&seq=N`（20 秒）。现在点条目只出快照，状态行写「本地快照（建标时存下的那一段）· 0 往返 · 要回到会话里的真实位置，点上方「↦ 跳正文」」；`↦ 跳正文` 仍是唯一会惊动宿主的入口，且优先用建标时记的 `turn`（日志「快照命中：这条标注建标时记的是第 N 轮」）。
- 范围按用户定义：**只针对快照、只针对当前对话**，不跨会话。

### 判定器 (`_probe_snapshot.py`，五项全绿)
```
{"checks":{"A_turn_saved":true,"C1_snapshot_viewer":true,"B_local_expand_status":true,
           "C2_local_only_no_host_call":true,"D_jumpbtn_uses_snapshot_turn":true},
 "viewer":{"src":"snapshot","len":68,"mark":"机器学习","hasNote":true,"rects":1},
 "after_jump":{"nav":{"turn":1,"anchor":{"kind":"unloaded","seq":4}}},
 "snapshot_log":["[annotation跳转] 快照命中：这条标注建标时记的是第 1 轮"],
 "errs":[],"VERDICT":"PASS"}
```
回归：`_probe_navretry.py` R1 0.64s / R2 2.19s / R3 4.99s（gaveup_logs=1）；`_probe_turncontract.py` PASS 0.64s（turn=1 seq=4）；`_probe_loadthrough.py` ALL_PASS=True；`_verify_all.py` FAST 1.5s / SLOW 3.6s / D2 5.0s＋BAR_GONE=True＋CLEAR_ISO 隔离保持；`_smoke_cut30b.py` ERRS=[]。

### 没验到的
- 真机上「老标注（无 snap）" 只能看到被批注那一句」——夹具里老条目在行挂出时会回填，真宿主换 key 时可能永远回填不上。
- 快照是副本：正文若被宿主重新生成/编辑，快照仍是建标时那一版（这正是 C 的定义，但对用户要讲清楚）。

## [1.7.10] - 2026-11-30 (方案 A+B：建标时存快照 turn / 点条目先本地展开)

### 改 (用户 m01089「先做 A+B，建标注时把 seq/turn 存下来，跳转先本地展开原文」)
- **A·建标即存快照**：批注那一刻行一定在 DOM 里，顺手把轮次号 `turn` 从 `[data-chat-turn]` 读出来存进条目
  （`dshap.items.<sid>` 每项新增 `turn`），并写一张 `dshap.turns` 映射表（锚键 → 轮次，上限 400 条）。
  跳转时先查这张表（日志「快照命中：这条标注建标时记的是第 N 轮」），不再每次从 React 纤维里推断轮次。
- **旧条目补齐**：恢复、装饰（`registerRestoredItems`）两条路径都会按行上的 `data-chat-turn` 回填 `turn`，
  盘上没有 `turn` 的老条目照旧走纤维推断，不会更差。
- **B·先本地展开**：点条目先当场渲染原文（来自盘上清单，0 延迟、不碰宿主），下方状态行写
  「原文已在这里展开（本地，0 延迟）· 正在定位到正文…」；跳转没找到时改写
  「宿主这次没把正文位置加载出来（已按 2 秒收手）· 上面这段就是原文，可直接看」，
  不再让用户对着不动界面猜。

### 判定器
- 新增 `_probe_snapshot.py`：建标后盘上 `turn=1`、`dshap.turns={"4:assistant-step4:0":1}`；reload 后点条目
  详情展开、状态行有字、宿主拿到的参数 `{turn:1, anchor:{kind:'unloaded',seq:4}}`、日志出现「快照命中」。
  读数：`VERDICT=PASS`、`errs=[]`。
- 回归：`_probe_loadthrough.py` ALL_PASS=True；`_probe_navretry.py` R1 0.63s / R2 2.19s / R3 5.0s；
  `_verify_all.py` FAST 1.5s / SLOW 4.1s / D2 5.0s + BAR_GONE / CLEAR_ISO 隔离保持；`_smoke_cut30b.py` ERRS=[]。
- 测试夹具补 `data-chat-turn`（与真宿主一致），否则建标时读不到轮次。

## [1.7.9] - 2026-11-30 (按原文命中 + 跳转耗时上屏)

### 改 (用户 m00902「还是慢呀，想法解决这个问题」)
- **按原文落地**：锚键对不上时（旧标注键格式不同 / 宿主换了 key），不再只认 `data-chat-anchor-key`——
  加载完成后按条目里存着的原文（前 24 字）在已挂行里再找一遍，找到就落地。旧版这种情况会空等 15 秒再翻几十页。
- **耗时上屏**：面板页脚新增一行「上次跳转 X.XXs · 官方加载命中 / 原文命中 / 退回翻页链（慢）」，
  读数写在 `localStorage['dshap.jumpStat']`，用户点一次就知道慢在哪一段，不必开控制台。
- `hostNavJump._ltT0` 记录本次跳转起点，`ltLand` 落盘耗时。

### 修 (用户 m01016「还是要很久……20 秒，然后才过去」＋后台截图)
- 后台截图读数：一次跳转打出约 **50 条** `dsh-resource://api/api/chat?...&seq=N` **全部 404**，seq 从 8594 一路降到 1337
  ＝宿主跳跃加载器**一页一页往回走到会话开头**。这就是那 20 秒。
- 因此**整条全量兜底（`loadThrough(0)`）删除**：只按锚键 seq 发一次请求，永不传 0。
- 新增**停滞判定**：已挂行数 1.6 秒没变化就立即收手（硬上限 4.2 秒），不再陪宿主走完整个历史。
  读数：模拟「宿主加载永不返回」时收手时刻 **1.85s**（旧版＝走完 50 页，实测 20 秒）。

## [1.7.8] - 2026-11-30 (秒到：不再空转一次加载，行一出现 60ms 内落地)

### 改 (用户 m00856「我的意思是秒到，而不是卡在这里数半天，然后才过去」)
- 目标行已在页面上时（同会话内跳 / 上次已加载到）**一次 `loadThrough` 都不烧**，直接交给直达路径：
  日志「目标行已在页面上 → 不调 loadThrough，直接落地」。旧版不分青红皂白先加载一次，长会话就是白等几秒。
- `seq` 取值改准：优先用轮次表里的真实 seq（`annResolveAnchor`），摸不到才退回锚键首个数字段；
  旧版取「最长数字段」，猜大了会多翻一大段历史＝多等几秒。
- 落地轮询 200ms → **60ms**（首个轮询也是 60ms），行一挂出基本当帧落地。
- 干等上限 25s → **7s**：加载不动就立刻转快速翻页链，不再「卡在这里数半天」。进度条 400ms 就出，显示到 0.1s。
- 判定器 `_probe_loadthrough.py` L1 t_s 0.53s、ALL_PASS=True；`_verify_all.py` FAST 1.5s / SLOW 4.1s / D2 5.0s / CLEAR_ISO 隔离保持。

## [1.7.7] - 2026-11-30 (全量兜底加闸：长会话不再把整段历史拉进页面)

### 修 (用户 m00776「还是很卡」→ 收窄 1.7.6 的全量兜底)
- `hostNavJump` 二级兜底（`loadThrough(0)`＝加载到会话开头）原先无条件触发：长会话会把整段历史灌进页面，
  加载期间与之后都变重。现在加闸：仅当当前已挂载 `[data-chat-anchor-key]` 行数 ≤120 才允许全量兜底，
  否则只按锚键 seq 加载一次，未命中直接交回快速翻页链（一页一验，不把历史全塞进页面）。
- 判定器 `_probe_loadthrough.py` 新增 L5（挂 200 行假行 → `calls=[4]`、日志「当前挂载 202 行 → 不做全量兜底（防卡）」，无 `loadThrough(seq=0)`）：
  ALL_PASS=True（L1/L2/L3/L4/L5 全绿）。

## [1.7.6] - 2026-11-30 (跳转改走宿主官方 loadThrough：两级加载 + 全量兜底)

### 修复
- **重启后在长上下文里跳不回原位（用户原话「按你说的用 loadThrough 改」）**：不再由插件猜坐标，改为直接调宿主官方历史加载器 —— `ctx.sessions.scope(sid)` → `sessions.sessionOf(actx)` → `face.loadThrough(seq)`（宿主实现注释「Jump loader: page backwards until the window covers seq」，覆盖判据 `baseSeq <= seq` 即返回）。两级加载：先按锚键里的 seq 试（快，命中就不翻全量）；该级加载完目标行还没挂出就传 `0` 全量兜底（传 0 恒不满足覆盖判据 ⇒ 一路加载到会话开头，**不需要知道轮次号**）。行挂出后照旧 `jumpTo` 落地＋重绘标记；25 秒没加载完、或全量加载完仍无行 → 退回原翻页链；同一标注 6 秒内只试一次（`hostNavJump._ltDeadSk/_ltDeadAt`，修前实测 8 秒内重试 20 轮）。cut34 的 fiber 摸把手（turn + anchor{kind:'unloaded',seq}）与逐页翻页全部保留当兜底。
- **CHANGELOG 顶部结构**：上一版条目误插在 `# Changelog` 标题之前，这里归位。

### 判定器
- `_probe_loadthrough.py` 四例全绿（页面注入假宿主 `ctx.sessions`）：L1 首级命中 `loadThrough(4)` → calls=[4]、HIT@0.52s（<2.6s 线）；L2 首级空转 → 二级 `loadThrough(0)` → calls=[4,0]、HIT@0.79s；L3 宿主没暴露 loadThrough → 日志「宿主没暴露 session.loadThrough → 走旧链」；L4 两级都空转 → 单条「加载完但目标行没挂出 → 退回快速翻页链」、calls=[4,0]（无重试循环）。
- 回归：`_probe_navretry.py` R1@0.63s / R2@2.18s / R3 退 B 链@4.98s；`_probe_turncontract.py` PASS@0.64s（把手收到 turn:1 + anchor{kind:'unloaded',seq:4}）；`_verify_all.py` FAST@1.5s / SLOW@4.1s / D2 到底消息＋条子消失 / 清除隔离保持；`_smoke_cut30b.py` 全绿零报错。

## [1.7.5-cut34] - 2026-11-30 (跳转改用宿主真契约 turn + anchor{kind:'unloaded',seq})

### 修复
- **重启后点「↦ 跳正文」仍然落不了地（用户原话「问题依旧，帮我找一下到底有没有更好的方法」）**：根治。宿主 pp.asar 真身：TurnRailItem = {turn, prompt, response, anchor: {kind:'unloaded',seq} | {kind:'loaded',key}}；
avigateToTurn 落地靠 landJump → iewport.scrollToTurn(jump.turn)，**turn 传 null 永远落不了地**（旧版 {kind:'stale', seq}, turn:null 两个字段都错：kind 只认 loaded/unloaded）→ 于是整段历史静默翻完、再报「找不到」。现在新增 nnLadder()（从 React fiber 的 props/hook 链里摸出宿主 	urnOutline 投影：全日志每轮的 {turn,seq} 表，取最长那组，缓存 1.2s）＋ nnResolveAnchor(sk)（行锚键 → 轮次号；已挂窗口那几轮只有 key 没有 seq 时用「下一轮 seq」顶上）。ireNav 改为 
avigateToTurn({turn, prompt:'', response:'', anchor:{kind:'unloaded', seq}})；摸不到轮次表就不再拿 turn=null 空翻，直接交回翻页链。判定器 _probe_turncontract.py：假 fiber 梯子 turn1/seq4 → 把手收到 {turn:1, anchor:{kind:'unloaded',seq:4}}、HIT@0.63s。回归 _probe_navretry.py R1@0.63s / R2@2.18s / R3 超时 1 条退 B 链@4.99s，_verify_all.py FAST@1.5s / SLOW@3.6s / D2 到底消息＋条子消失 / 清除隔离保持。
## [1.7.5-cut33] - 2026-11-30 (刚重启时官方翻页把手没就绪 → 每 250ms 重试最多 2.5s)

### 修复
- **重启后立刻点「↦ 跳正文」走不进官方翻页链**：根因＝`hostNavJump` 摸宿主官方把手 `findHostNavigator()` 一次拿不到就当场 `return false`，直接掉进慢速 B 链（逐页翻页）甚至报「翻了 40 页还没找到」。刚重启时 React fiber 树常未就绪，把手普遍要 1~2s 才摸得到。现在改成：把手没就绪 → 进度条显示「官方翻页：正在唤起宿主加载…」＋每 250ms 重试，硬顶 2.5s；到点仍无才退回 B 链，且 `hostNavJump._gaveUp` 防重入循环（`client.js:3014+` fireNav/retryNav）。判定器 `_probe_navretry.py`（假把手三用例）：R1 就绪→官方链 HIT@0.64s；R2 延迟 1.4s 注入→重试链接管 HIT@2.19s（修前此处当场放弃）；R3 全程无把手→超时恰好 1 条、退 B 链 HIT@5.0s。回归 `_verify_all.py` FAST@1.5s / SLOW@4.1s / D2 到底消息＋条子消失 / 清除隔离保持；`_smoke_cut30b.py` 全绿零报错。

## [1.7.5-cut32] - 2026-11-30 (重启后「跳正文」不再假报找不到 + 翻满40页进度条会收)

### 修复
- **重启过后点「↦ 跳正文」转半天最后说"找不到"（用户原话「你明明在打开，但是开了半天，最后你告诉我找不到……这是重启过后的问题」）**：根因＝翻页链 2400ms 无动静即判「已翻到最早」，而重启后宿主第一次拉历史普遍 >2.4s（fixture `?paged=1` 复现：2.6s 假报 ✗，内容 3.0s 才到）。现在认按钮状态：「加载更早」按钮 `disabled`＝宿主正在取页 → 继续等（硬顶 12s），按钮空闲且 2400ms 无动静才认到底（`client.js:2898+`）。判定器 `_probe_dual.py`：修前 SLOW=FAIL@2.6s，修后 HIT@4.1s；FAST 保持 HIT@1.5s。
- **翻满 40 页后进度条永远卡在「⏳ …第 40 页」**：封顶分支只清计数不收条＝"开了半天没结果"的观感。现在当场显示「✗ 翻了 40 页还没找到这段原文（可能在别的对话里）」3 秒后自动收（`client.js` tries>=40 分支）。判定 `_verify_all.py [D2]`：5.0s 出 ✗、3.5s 后条子消失。

## [1.6.0] - 2026-10-30 (大纲钮与浮卡可拖动 + 自检角标勾选真生效 + 撤掉「记忆自动注入」勾选行)

### 新增
- **📋 大纲钮可以拖到任意位置**（用户截图点名这个钮「不能随意拖动」）：`makeBtnDraggable(el, key)`，位置存 localStorage；位移 **>4px 才算拖动**，松手后 400ms 内把紧随其后的 click 吞掉，避免「拖完顺手打开了面板」。光标 `pointer → grab`、加 `touch-action:none`（`client.js:1135-1141`、`:1143+`）。
- **批注大纲浮卡整卡可拖 + 「锁定位置」勾选**：此前写死 `right:18px / top:206px` 不能挪。现在键为 `dshap.list.pos.v1` / `dshap.list.lock.v1`，`makeListDraggable()` 在打开时还原上次位置、`syncListPanelToBtn()` 让浮卡跟着钮走；标题栏有拖动状态回显「按住中…／拖动中」（`data-dshap-dragstate`），锁定后拖不动（`client.js:1206+`、`:2161+`、`:2218+`）。

### 修复
- **面板勾「显示自检角标」没效果**（用户原话「这里没效果」）：根因＝`applyVisible()` 的安静模式在自检 OK 时把 `display` 改回 `none`，实测胶囊建出来了 231×46 却被当场按回去。现在加一条闸：`explicit = localStorage.getItem(VIS_KEY)==='1'` → `quiet = !explicit && ...`（`client.js:5079-5086`）；勾上＝点名要看，安静模式不再插手。同时监听器在勾选状态下清掉「双击收成小圆点／本次隐藏」残留并直接摊开明细（`client.js:5498-5507`）。判定 `_annot_extract/badge_probe.py`（无头 Edge 三组对照）：修前 A 组 FAIL（`disp='none' rect='0,0 0x0'`），修后 A/B/C 全 PASS（A 组 `rect='682,492 582x392' disp='flex'`）。
- **可见性判定口径改正**：`offsetParent !== null` 判可见是**假 FAIL**——`position:fixed` 元素规范规定 offsetParent 恒为 null。改成 `getClientRects().length>0 && w/h>0 && display!=='none' && visibility!=='hidden' && 祖先链可见`。

### 移除
- **面板里那行「记忆自动注入（勾上＝每轮自动进对话；取消＝只有本轮 @标注 的才进）」整块下线**（用户 m00548「直接取消掉这个」+ m00552「就不这个功能了」）。原因：勾选写入宿主命名空间后**读不回值**（`scope.set('enabled', …)` 之后 `getSnapshot()` 拿不到新值），界面显示的是本地勾选态＝假状态，实测取消勾选后记忆照样每轮进。功能撤掉＝记忆恢复成插件自带的每轮自动注入，界面不再提供开关。配套的 `dsh-xwide-memory-gate` 服务端已改成「钩子常驻＋每轮现读配置」，在 `enabled=false` 时逐轮放行，行为与撤掉前一致。

### 版本串
- 页脚 `client.js:1595` / `:2344` → `dsh-xwide-annotation v1.6.0 · 2026-10-30`；`package.json:3` → `1.6.0`；`annotPro.publishedAs` → `npm dsh-xwide-annotation@1.6.0 (2026-10-30)`。

### 验证
- `_annot_extract/check_js.cjs` → `OK …client.js bytes=308431 lines=5513`；`dsh_plugin_check(dir=dsh-xwide-annotation)` → `OK files=1 · 装载自检通过：导出了 name apply；apply() 不抛错`。
- **仓库 `client.js` 与本机生效副本逐字节相同**：SHA1 `6474151812A93FE6AF9B1AE6ADAC93D28189615B`（发出去的就是本机验收过的那份）。
- 闸门侧行为断言 `_annot_extract/gate_probe.mjs` → `SUMMARY gate_probe results=11 fails=0`。


## [1.5.7] - 2026-10-21 (文档与截图对齐本机验收版；代码与 1.5.6 逐行相同)

### 变更（只有文档与版本串，**没有一行行为代码改动**）
- `docs/USAGE.zh-CN.md`：§1 换成当前界面截图（两个圆钮 `img/10-floating-pills.png`）、§3 大纲换 `img/11-outline-strip.png`、§4 配色面板换 `img/12-color-studio-panel.png`；§6 自检角标一节重写为**当前真实行为**（默认不显示 → 面板勾选才出现、顶部 64px 禁区、同 id 旧浮层自动清理、胶囊上 `#N v2.0` ＝事件计数＋本机版本、桌面版无开发者工具所以量测长在面板里），并加两张新图 `img/13-badge-pill-live.png`、`img/14-selftest-detail.png`。
- 两张 v1.4.11 时代的历史截图在图注里明确标注「旧版界面」，不再冒充当前版本。
- §8 常见问题新增一行：**角标看得见却点不动／拖不动 → 十有八九停在窗口顶边 64px 内（原生标题栏吃掉点击）**，面板「查遮挡」可看矩形 y。
- 页脚版本串 `client.js:1417` / `:2138` → `dsh-xwide-annotation v1.5.7 · 2026-10-21`；`package.json:3` → `1.5.7`；`annotPro.publishedAs` → `npm dsh-xwide-annotation@1.5.7 (2026-10-21)`。

### 为什么单独发这一版
1.5.6 的代码已经包含自检浮标 v2.0 的全部修复（实测 npm 包内 `__dshapSelftestBadge = '2.0'`、`__dshapBadgePurged`、`saved.top >= 64` 都在），**代码无需再改**；但仓库文档还停留在旧截图＋「双击隐藏」这类过期描述，且用户已在本机验收通过 → 把文档与版本串对齐，让「线上＝本机」。

### 验证
- `node --check client.js` exit 0；五个判定器全绿：自检浮标 **ALL PASS (51)**、面板诊断 **(14)**、跳转重画 **(5)**、原文定位 **(7/7)**、开关接线 **(15)**。
- 发布后以 `npm view dsh-xwide-annotation dist-tags` 判 latest；装机侧三方比对（dev＝registry tarball＝装机，规范化 LF 后同 SHA）。

## [1.5.6] - 2026-10-18 (自检浮标：默认关 + 彻底修好「看得见却点不动」+ 界面截图更新)

### 新增
- **自检浮标默认不显示**：只有用户在批注面板里勾「显示自检角标（诊断用）」才出现（判据 `localStorage['dshap-badge-visible'] === '1'`）；勾选后**立刻出现、不用刷新**（监听窗口事件）。面板入口在 `client.js:1423` 起；配套的开关插件 `dsh-badge-switch` 的行键按官方 `rowConfigKey(包名#行 id)` 修正为 `dsh-xwide-annotation#dsh-xwide-annotation`。
- **浮标上印出实时诊断**：胶囊末尾 `#N v2.0` ＝ 「浮层收到的指针事件次数 + 本机跑的版本」；面板末行另有「指针事件计数 N（最后一次 pointerdown @…）」。数字不动＝事件没进来，数字在涨＝处理逻辑问题——一眼二分。
- **面板两颗诊断按钮**：「重跑自检」（调 `window.__dshapSelfTest()`，把明细写在面板里）与「查遮挡」（`document.elementsFromPoint` 打印最上面四层 + 同名节点数 + 与面板同根 + 矩形坐标）。本机 DSH 桌面版**没有开发者工具**，所以量测必须长在界面里。

### 修复（用户报「角标什么都点不了 / 拖不动」，连修十轮才收敛）
- **根因一：同 id 重影**。热重载后页面上留着**上一代 bundle 的浮层 DOM**（旧闭包已失效＝死壳），而 `getElementById` 只返回第一个匹配 → 用户看见并点击的是死壳（事件恒 0），插件自己的诊断量到的却是另一份（矩形 `0,0 0×0`）。改法：启动时 `querySelectorAll('#id, #id-dot')` **全部摘掉再重建**，并暴露 `window.__dshapBadgeEl()` 给诊断用（`:4874`、`:4900`）。
- **根因二：顶边禁区**。实测用户的浮标存档位置是 `top = 0` —— 那是**窗口原生标题栏区**，鼠标被窗口装饰吃掉，网页永远收不到事件；`elementsFromPoint` 这类 DOM 命中测试看不见这个现象。改法：存档位置 `top < 64` 一律作废回默认右下角（`:4904`、`:4908`、圆点 `:4966`），三条拖动路径的顶边钳在 `≥64px`（`:4991`、`:5068`、`:5168`），「查遮挡」在 `r.top < 64` 时直接报出这条。
- **交互补齐**：箭头 `▾` 原来只是装饰 span（无监听）→ 加 id 并自绑 click；`×` 命中区从 `padding 0 4px` → **28×26px**；圆点 **32→40px** 且**一建出来就是 `position:fixed`**（旧代码只在收起那一刻补坐标，会落在文档流末端＝看不见也点不着）、并新增圆点自己的拖动；胶囊 `padding 7px 14px / min-height 30px`、字号 12→13px、面板 460→560px & 52vh→60vh；层级抬到 `2147483646`。
- **拖动/点击判定**：位移阈值 8px 判拖、拖完抑制窗 150→250ms（避免"抖一下就被当成拖、把点击吞掉"）；window 捕获相统一处理作为兜底入口（元素级监听被上层吃掉时仍能响应）。
- 页脚版本串 → `v1.5.6 · 2026-10-18`（`:1417`、`:2138`）。

### 文档与截图
- 新增 3 张当前界面截图：`docs/img/12-color-studio-panel.png`（配色面板 + 自检开关）、`13-badge-pill-live.png`（带 `#N v2.0` 计数的浮标）、`14-selftest-detail.png`（自检明细全数字）；`screenshots.json` 现列 5 张，README 中英首页画廊同步。

### 判定器（三层全绿 + 负例精确挂）
- `_annot_extract/badge_click_sim.mjs` **ALL PASS (51)**（含 S8 旧 DOM 换新、S16 重影清光、S17 顶边禁区家族）
- `panel_selftest_check.cjs` **(14)** ／ `badge_switch_wiring_check.cjs` **(15)** ／ `jump_repaint_sim.mjs` **(5)** ／ `locatequote_sim.mjs` **(7/7)**
- 负例：改前那份在 S6/S6b、S13/S16/S17 家族与 P12–P14 上**精确 FAIL**（症状与用户描述一致）；`node --check` exit 0；装载自检 OK。

## [1.5.5] - 2026-10-18 (界面页脚与文档版本串对齐到当前版本)

### 修复（用户报「网上都是 1.5.4 了，本机也应该是这个版本」）
- **根因**：插件**页脚里写死了版本号** —— `client.js:1417` 与 `:2056` 两处 `innerHTML` 都还写着 `v1.5.0 · 2026-10-17`，而 `package.json` / npm 早已是 1.5.4 → 界面上看到的版本和实际装的版本对不上。文档里同样有一批 `v1.5.0` 旧串（README 中英、`docs/USAGE.zh-CN.md`）。
- **改法**：页脚两处改为 **`v1.5.5 · 2026-10-18`**；`README.md` / `README.zh-CN.md` 的「衍生作品」段与「版本历史」表补上 v1.5.x 行；`docs/USAGE.zh-CN.md` 适用版本 → **v1.5.5**，并说明「页脚版本随发布版本更新」。
- 代码功能零改动（只动两个字符串）；判定器复跑：定位 **ALL PASS (7/7)**、角标 **ALL PASS (13)**、跳转重画 **ALL PASS (5)**；`node --check` exit 0。

## [1.5.4] - 2026-10-18 (原文标注点不显示：锚点作废 + 空上下文两处闸门)

### 修复（用户报「跳到原文里，标注还是会有时不显示」/「发现原文标注点还是会不显示」）
- **根因两条**（都在 `locateQuote` 的定位闸门上，用判定器复现，不是猜）：
  1. **锚点落在用户行**：重启/重开会话后，恢复出来的批注条目是从**用户气泡标签**登记的（`registerRestoredItems`），锚＝用户行。而用户发出去的批注块里含原文的副本（`1. 原文`）→ `locateQuote` 在锚点分支命中那份副本、`return null` 前就结束，标记只落在自己发的消息上，**助手原文处永远没有编号/高亮**。
  2. **空上下文当有上下文**：全局扫描的接受条件是 `bestScore > 0`，而 `ctxBefore`/`ctxAfter` 都是空串时 ctx 对象是 truthy、`ctxScore` 对空上下文**恒为 0** → 无锚点的恢复条目**一个标记都画不出来**（代码注释里的遥测实测：items=4、hl=0）。
- **改法（只动 `client.js` 的 `locateQuote` 一个函数，4 处小改）**：
  - `:733` 新增 `var anchorDead = false`（锚作废标记）
  - `:744–750` 锚点行若带 `data-chat-flow-kind` 且不含 `assistant` → **该锚作废**（`item = null; anchorDead = true`），交给后面的分支；旧版视图无该属性 → 行为同改前
  - `:802` 锚作废时连它带的 `rowHead` 一起弃用（那个行头是从用户行抄的，对助手原文无意义）
  - `:843–846` `ctxBefore`/`ctxAfter` 全空＝**没有上下文** → ctx 判成 `null`，走「文字命中即接受」分支
- **纪律不变**：定位仍只在 `assistantRows()` 里找，**不跨消息模糊匹配**（v1.3.6 那条「跳到旧轮次」的教训没破）；判定器 S3（锚定行内无原文必须返回 null）仍 PASS。
- **判定器**（新）`_annot_extract\locatequote_sim.mjs`：从真 client.js 原样抽出 `locateQuote / allNormSpans / findNormSpan / quoteVariants / ctxScore / rangeFromOffset / assistantRows`，配最小 DOM 桩（文本节点 + Range 桩 + 属性选择器）跑 **7 条断言**：S1 锚定+上下文未变 / S2 行首插字上下文错位 / S3 行内无原文必须放弃 / S4 芯片冒号差异变体 / S5 行头失配维持纪律 / S6 恢复条目须标在助手原文行 / S7 无锚点条目须能全局扫到。
  - 改后（dev 与装机两份）：**RESULT: ALL PASS (7/7)**
  - 负例（改前备份 `client.js.bak-2026-10-18T06-27-44-125Z`）：**FAIL (5/7)**，挂的正是 S6 `[owner=bubble]`、S7 `[null(零标记)]` ＝用户症状
- 回归：角标 **ALL PASS (13)**、跳转重画 **ALL PASS (5)**（都跑在装机那份上）；`node --check` exit 0；装载自检 OK 1/FAIL 0。

## [1.5.3] - 2026-10-18 (弹窗文字对比度修复，用户肉眼验过)

### 修复（用户报「这里的黑色字看不清」—— 编辑批注 / 取色盘弹窗）
- **根因**：弹窗里一批文字**没有指定颜色**，靠 `color:inherit` 从宿主继承（在深色卡片上继承到近黑），另有一批用 `opacity:.6~.85` 把文字整体调淡 → 深色主题下都掉到低对比。
- **改法（12 处 CSS，只动 client.js）**：全部换成**显式高对比色**、取消文字 opacity ——
  - 主文字 `#eaeaea` = **11.45:1**（输入框 :1216–1218、「取消」按钮 :1279–1280、分组标题 :2166、颜色行小输入框 :1944）
  - 次要文字 `#cfcfcf` = **8.84:1**（取色盘提示 :1194、`R255 G195 B0` :1221、自定义色标签 :1362、大纲原文行 :1992、时间戳 :1999）
  - 空状态 `#bdbdbd` = **7.33:1**（:1966、:2266）
  - 「确定」按钮原为白字压 `#3b82f6` = **3.68:1 不达标** → 改深蓝 `#2563eb` = **5.17:1**（:1283–1284）
- **全文件扫同类**：改后全文 `color:inherit` 残留 **0**、文字 `opacity<.9` 残留 **0**。对比度用 WCAG 公式实测（非目测）。
- 回归判定器：角标 **ALL PASS (13)**、跳转重画 **ALL PASS (5)**，均跑在装机那份上；`node --check` exit 0。

## [1.5.2] - 2026-10-18 (发 npm 用：内容同 1.5.1)

- **代码与 1.5.1 完全相同**，只 bump 版本号，原因：npm 新的 **staged publishing** —— 首次 `npm publish` 撞 2FA/EOTP 失败时，registry 已给本包登记了占位版本 `0.0.0-stage`，随后正式发 1.5.1 被拒：`npm error 409 Conflict - PUT https://registry.npmjs.org/dsh-xwide-annotation - Cannot publish over previously staged version`。
- 因此以 **1.5.2** 作为 npm 上的首个正式版（`latest`）。1.5.1 号位在 registry 里被 staged 记录占用，不再复用。

## [1.5.1] - 2026-10-17 (自检角标交互修复)

### 修复（用户报「点开给我看明细，他点不了」）
- **根因**：胶囊的拖动判定阈值只有 3px —— 鼠标/触控板从按下到抬起，手抖就超过 3px，于是每次普通点击都被判成“拖动”，紧接的 `click` 被 `suppressClickUntil`（300ms 窗）吞掉 → 表现就是**怎么点都没反应**。阈值改 8px、抑制窗 300→150ms（client.js:4887、4901）。
- **双击**：文件头注释承诺「双击 = 本次隐藏」，代码却写成切换展开（等于白点）。现按注释实现：置会话内隐藏标志 `hideThisSession`（**不写 localStorage，刷新就回来**），`hiddenBySwitch()` 优先认它（client.js:4739、4748、4865）。
- **× 收成小圆点后点圆点**：旧写法只 `setCollapsed(false)`，在自检 OK（安静模式）时一点就把角标整个点没、找不回来。现展开时同时置 `expanded=true` 并立刻重跑自检（client.js:4828）。
- **胶囊与圆点显式 `pointer-events:auto`**，不吃继承来的 `none`（client.js:4796、4820）。

### 修复（用户报「点去到原文里，标注还是会有时不显示」）
- **根因**：`jumpTo()` 只做 `scrollIntoView`，**完全不管画标记**；跳到的位置常常是新挂载的一批消息行，插件重画时 `markersSig` 认为“签名没变”就跳过 → 目标行有批注数据却画不出色块/编号（屏幕上没有黄底/编号）。
- **修法**：`jumpToScrolling()` 里加会话内小函数 `repaintMarkers()`，命中后（含“边滚边找”那条路）排两次快慢重画 `scheduleMarkerRedraw(60)` / `(400)` —— 与 :4364「切会话回来标记不见了」的既有修法同源，不新增轮询、不动 `flashRow`（那个彩框是用户点名删掉的）。

### 判定器
- `_annot_extract\badge_click_sim.mjs`：**从真 client.js 原样抽出角标 IIFE**，用最小 DOM/事件桩在 Node 里跑起来，模拟「手抖点击 / 再点 / 真拖 40px / 双击 / × 收起后点圆点 / pointer-events」共 13 条断言 → 改后 `RESULT: ALL PASS (13)`；对**改前备份**跑同一脚本 → `RESULT: FAIL`，6 条挂掉（含「手抖 5px 的普通点击 → 面板展开」＝用户报的症状），证明判据有效、不是自欺。
- `_annot_extract\jump_repaint_sim.mjs`：从真 client.js 抽出 `candidateRows / jumpTo / jumpToScrolling` 原样跑，DOM 桩模拟「目标已挂载 / 目标未挂载需边滚边找 / 根本找不到」，断言**命中后必须请求插件重画**且不乱重画、定时器不泄漏 → 改后 `RESULT: ALL PASS (5)`；对**改前备份**跑 → `FAIL (3 条不过)`，挂的正是「命中后请求重画」＝用户报的症状。
- 语法：每次写入均过 `node --check`（走 `dsh_safe_write`，逐次自动 `.bak`）；装载：`dsh_plugin_check` → `OK dsh-annotation … 装载自检通过`。
- 部署（**第一次做坏了，已纠正**）：第一次把 dev 副本**整份覆盖**进 npm 装的 `@changfenhuang\dsh-annotation`；dev 副本在 1.5.0 已把 bundle 自注册 id 改名成 `dsh-xwide-annotation` → 与那份包期望的 id `@changfenhuang/dsh-annotation` 不匹配 → **DSH 启动期插件树加载失败、软件起不来**（用户把该插件停用才启动）。已把生效位置恢复成 **1.4.11 原件 + 同样的 7 处角标补丁**（`id:` / `exports.name` / 页脚全部保持 `@changfenhuang/dsh-annotation`），写后 SHA1 `F78A79C8A4AA5979482D18308F240E24EE892CAD`；改前基线 `5AC91B8AA28C05AFBF4296942F89BF8B95BFF8A4` 存在 `client.js.bak-2026-10-17T14-33-22-754Z`。
- **教训（写进本机工具箱 §6.8）**：dev 副本（改名插件）**绝不能整份覆盖** npm 装的那份 —— 覆盖前先比对两份的注册行 `id: '…'` / `exports.name = '…'`；装载自检那句「yml 的 id 与 package.json 的 name 不一致」在 node_modules 装法下**必须当真**，我这次把它当噪音了。

## [1.5.0] - 2026-10-17 (dsh-xwide-annotation)

### 发布
- 独立发布为 **`dsh-xwide-annotation`**（原本地升级副本 `dsh-annot-pro` / 上游包名 `@changfenhuang/dsh-annotation` v1.4.11，作者 omdsh-dev，MIT）。插件 id、装载登记、运行时模块标识与安装文档全部同步改名；原作者署名与 MIT 条款在 LICENSE 中原样保留。

### 修复
- **批注大纲与气泡来源按「原文」去重**：同一句原文在两处来源各登记一次时，大纲列表出现重复条目、编号也重复上色（client.js:1536）。
- **恢复的批注带行级锚点**（seqKey + rowHead）：此前登记时只存文本，`locateQuote` 的四个锚点分支全被跳过，只能走全局扫描，长会话里标记过一会儿自己就不显示（遥测实测 items=4、hl=0；带行锚点后 hl=20，client.js:3202-3206）。
- **「一键清空全部」按会话隔离**：清空键的作用域原先跨对话共享，在 A 对话点一下，B 对话里同文的批注会一起没了（client.js:1514）。

### 新增
- **配色工作室**：右下角小圆钮选色 / 4 套荧光预设 / 自定义取色 / `Alt+Shift+C` 循环 / 位置记忆 / localStorage 持久化。
- **批注大纲**：列出当前对话全部批注，编号按序配色，点击跳转到原句并高亮。

## [1.4.11] - 2026-10-01

### 修复
- 批注合成结束后的 50ms 保护窗内，宿主可能已允许 Enter 提交而插件仍拒绝拼稿（#61）。现在只拦住本来会携带批注的输入区提交，保留正文和待发送批注供下一次 Enter 发送；不取消输入法原生默认行为，不改 Queue / Steer、带正文的 Ctrl / Meta+Enter 或斜杠命令路径。
- 待发送批注胶囊改为定位在整块输入区（含队列 dock）上方，并监听容器尺寸变化：队列插入、展开或移除时实时让位，不再挡住缓存消息的「立即发送」按钮（#60）。旧宿主保留 CSS Modules 容器及输入卡片回退；空间不足时隐藏胶囊但保留待发送批注，空间恢复后自动显示。
- **修复「插件一运行客户端就卡死」**：装饰动作会改写宿主 DOM 并再次触发 `MutationObserver`，而越界编号在「不生成芯片、保留原文」的分支里仍然无条件 `replaceChild`——等于用一个内容相同的新节点替换原节点，mutation 永不收敛，装饰与观察者互相触发成自激，把主线程打满（表现为整个客户端失去响应）。现在一个可替换项都没有时**完全不碰 DOM**；另外给全量装饰加了 120ms 合并调度（首拍仍立即执行，保住「绘制前隐藏、零闪烁」），避免长会话里装饰自身滚成高频全量扫描。
- 适配 DSH 0.1.7：`sessions.list` 快照不再暴露 `current`，当前会话 id 改经 `uiSession.adapter.current`（`binding.key`）读取，旧内核保留原字段兜底，会话切换订阅同步跟随。修复 0.1.7+ 上「批注标签在、但回车/发送按钮都没反应」——拼稿前取不到会话 id 会直接返回，空草稿时宿主又禁用发送，只有手动输入正文才发得出去。
- 会话识别合成完整四级回退链（#68 与上条方案的合并，覆盖 DSH 0.1.1 ~ 0.2.0-rc.2，已对照 0.2.0-rc.2 内核源码逐项核实）：`uiSession.adapter.current`（0.1.7+）→ `localStorage['dsh.sessions.current']`（0.1.6-alpha.2 ~ 0.1.6 上唯一可用路径）→ 旧 list 快照 `current`（≤0.1.6-alpha.1）→ `retainedBy.mainView > 0` 公开成员兜底。取不到会话 id 时 toast 提示且批注保留待下一条重试（不再静默丢弃）；会话切换检测三层并行（uiSession source 订阅 / list.subscribe / 1s 轮询兜底），切换后重挂新会话草稿订阅，待发送批注跨会话、跨刷新正确恢复。方案与考证来自 @pinzza（#68），与 @fengbinmov 的 uiSession 读取（#65）合并。

### 交互
- 浮层始终使用不透明主题底色（#69）：工具条、编辑卡片、标签、清单浮窗与 toast 不再使用可能带透明度的菜单 token，也不再依赖鼠标移入变实；键盘操作与默认状态同样可读。
- 回复芯片匹配放宽：不再强制编号后面跟冒号——模型写成「**Annotation 1** —— 说明」「Annotation 2. 说明」这类变体同样会被装饰成芯片（此前只认协议里的「Annotation N：」，模型换写法时整段回复停在纯文本）。编号仍必须能对应到批注条目，越界编号与只有 "Annotation" 词的句子原样保留。
- 回复芯片只服务真正的逐条回应：编号找不到对应批注条目（整行拿不到条目数据，或模型自己写的越界编号如「Annotation 5：」而只有 3 条）时一律**不生成芯片**、保留原文；正文里出现 "Annotation" 但不构成「Annotation N：」时同样静默，不再输出「未匹配到 Annotation N 模式」与「未找到对应批注条目」这类诊断/占位文案（相关诊断函数与标记一并移除）。能对应上的芯片 hover 照常显示原文与批注。
- 编号只出现在会话正文可见区内（图层独立，`z-index 1100`，不跟随宿主文档结构）：遮挡区取整块输入区（composer 容器，含输入卡片下方的统计行）与会话头部，编号必须落在正文滚动容器里、且不与遮挡区相交才渲染；不满足就整条不显示——跟正文一样，滚出可视区即消失，不贴边钉住，也不会被裁成半截残影。修复编号"压在输入框上"、"显示在对话区下面"或盖在会话头部上的问题。
- 批注清单浮窗（悬停「批注 ×N」标签）：宽度改为 `border-box`（此前 300px 内容宽再加内外边距会顶出屏幕右边缘），并把浮窗限制在正文可见区内（避开会话头部与整块输入区），批注条数多时在浮窗内部滚动——修掉「批注多时浮窗溢出屏幕、压住输入框」。
- 标记层挖去会话头部与输入区：高亮滚到这些区域时会被遮住，不再盖在上面。
- 顶栏挖洞限制在会话列以内（洞察来自 @PerryLink，#63）：顶栏横带在侧边栏上方同样延伸，整幅裁掉会把 0.1.5+ 侧边栏文件预览的批注一并裁掉——现在逐个头部矩形先与「会话列」求交，完全在列外的直接丢弃。会话列优先认 `data-conversation-scroll`（data 属性跨版本稳定，已核实 0.2.0-rc.2 仍在），缺失时退回 scrollBody 类名启发式；编号下限同步抬到会话列上沿 + 4px（仅当原文起于其下——原文已滚入顶栏之下时仍走「滚出可视区即消失」）。vm 沙箱测试直接驱动真实 renderMarkers 验证裁剪路径。
- 编辑批注窗口：标题右侧紧邻一个删除按钮，可直接删掉这条批注；窗口中的取消按钮移除（标题栏右侧的关闭图标保留）。
- 修复共享悬浮容器的监听器随面板重建无界累积（方案来自 @Ryuu-64，#67）：tipLayer 是长期存活的 body 级单例，而气泡标签与回复芯片会被反复重建——原先每个面板在 mouseenter 里都往它追加一对监听器却从不移除，每重建一代净增两个闭包（持有废弃的 grace 定时器与已移出 DOM 的触发元素），长会话下持续泄漏。现改为两处固定监听器 + 「当前面板关闭钩子」指针（tipActiveHide），面板 mouseenter 时登记、真正关闭后解除；与 #65 的 tipOwner 归属清空机制正交并存。
- 悬停面板跨间隙不再依赖固定 250ms 宽限（方案来自 @Ryuu-64，#66）：面板与触发元素间有 6px 间隙，指针停在间隙里把宽限走满面板照样消失，触摸板细调或系统卡顿更易命中。改为确定性判定：宽限到点时复查**实时**指针位置（mouseleave 事件的坐标是离开那一刻的，过期坐标等于没判），只要还在「触发元素 + 面板 + 10px 间隙容差」的并集内就保持展开；与 #67 的 tipActiveHide 钩子、#65 的 tipOwner 归属清空正交组合，关闭路径同步解除登记。

### 新增
- 将 `1.4.11-preview.1` 的侧边栏文件批注升入正式版：在工作区文件预览中选取纯文本、Markdown 或代码，沿用批注、保存与 Enter 发送流程；引用携带文件路径，同文不同文件独立保存，刷新并重开原文件后恢复标记（#57）。
- **俄语文案（ru）**：在 zh / en 之外补齐第三套 —— 工具条、编辑窗口、提示、胶囊、回复引用与批注协议块全部俄语。`setLang` 接受 `ru`（`ru-RU` 由 DSH 的 locale 统一成 `ru`），zh / en 输出逐字未变。协议块里的回复格式保留拉丁写法 «Annotation N: …»：回复芯片的替换按它工作，与界面语言无关。数量词按俄语变格（1 аннотация / 2 аннотации / 5 аннотаций），由新增的 `plural()` 从词典的三种形式里选；zh / en 的单词条不受影响。

### 兼容性
- **三种语言的批注块互相可解析**：`BLOCK_HEADS`（首行哨兵）、`BLOCK_MARKERS`（隐藏手术的「提问：/Ask:/Вопрос:」）与 `PARSE_MARKERS`（反解析的段级分隔）都补上 ru，反解析的注记前缀也认识 `Примечание:`。纯批注块的快路径以前写死 `['zh','en']`，现在取词典自身的语言列表 —— 否则俄语纯批注块会走标记路径，被原文里的「提问：」切断。
- **第三种界面语言不再把批注界面退回中文**：本插件只有 zh / en 两套文案，而 DSH 的 locale 服务不止这两种。节点选定 `ru`（或任何 zh/en 之外的语言）时，`setLang` 以前把一切非 zh/en 都当成 zh，于是整套批注 UI —— 工具条、编辑窗口、提示、批注协议块 —— 全变成中文。现在 `zh`/`en`/`ru` 原样采用，其余一律英文；`test/locale-fallback.test.mjs` 固定这条规则（fr / de / zh-Hans 走英文）。
- **恢复 DSH 0.1.1（textarea 输入区）上的 Enter 批注拼稿**：1.4.6 适配 0.1.2 的 `div[data-composer-input]` 输入区时，移除了 Enter keydown 门控里的 textarea 分支，旧核心上 Enter 不再拼入批注块（发送按钮路径不受影响，但 Enter 发送会静默丢弃待发送批注）。门控现并行接受 `div[data-composer-input]` 与 textarea 两条分支；0.1.1-rc.2 实测恢复，div 分支行为不变。

### 工程
- 真实 Web 验收覆盖最新 DSH `0.2.0-rc.2`（`639ed015397290b3745d163aafe02ffee4aa3f84`）：批注交互、侧边栏文件批注、Queue / Steer 回车发送及 IME 保护窗回归均通过。运行中发送的实际 HTTP / RPC 内容与模式继续经模型输入及物理 JSONL 校验；历史 DSH `0.1.5-rc.2` 保留基线与修复对照。IME 回归使用 Chromium 构造的合成事件，未测试原生系统输入法的候选确认或上屏行为。
- CI 与发布验收不再把宿主钉在过期标签上。单元检查（Node 22 / 24）只跑 `pnpm run check`，不克隆宿主；冒烟和发布前的真实 Web 验收改为 `scripts/resolve-dsh-tag.mjs` 在运行时选取最高的 `dsh-v*` 标签。冒烟探针按文档相对路径解析插件地址（0.2.0 起是 `plugins/??…`），不再把相对路径粘到端口后面。

## [1.4.11-preview.1] - 2026-09-15

- 更新 preview 预发布验收宿主至 DSH 0.1.6-alpha.1；发布任务验证同一安装包后发布至 npm preview。

- 支持 DSH 0.1.5-rc.2 侧边栏文本、Markdown 和代码文件批注，发送时携带来源路径；同文不同文件独立保存，刷新后按文件恢复（#57）。

## [1.4.10] - 2026-09-11

- CI 与发布包验收固定到 DSH 0.1.5-rc.2，继续验证 0.1.2-rc.1 支持下限。
- 复核选区、保存与刷新恢复，以及空正文发送、编辑窗口拖动和高亮避开输入框的已有修复（#49、#50、#52）。

## [1.4.9] - 2026-09-09

### 兼容性
- 正式宿主验证保持 DSH 0.1.2-rc.1，预览宿主验证更新到 0.1.5-alpha.1。

### 交互
- 批注工具条优先出现在选区下方；编辑窗口支持拖动，高亮避开输入区域（#48、#49、#50）。

### 修复
- 输入区为空或只有空白时，发送纯批注，不再追加空的「提问：」或要求模型回答不存在的问题；纯批注仍可隐藏为标签，并支持刷新后解析及中英文切换（#52）。

## [1.4.8] - 2026-09-05
### 兼容性
- 适配 DSH 0.1.2-rc.1 和 0.1.3-alpha.1：保存或编辑批注后聚焦可编辑输入区，并将光标放到草稿末尾，支持继续输入和直接回车发送。
- CI 与发布验收分别固定到上述官方 rc 和 alpha 标签。

## [1.4.7] - 2026-09-04
### 修复
- **设置页不再被批注高亮遮挡（issue #44）**：设置弹窗打开时隐藏会话选区高亮层，避免插件的页面级浮层跨越宿主侧栏层叠环境。
- **重启恢复后批注胶囊继续跟随输入框（issue #44）**：胶囊定位接入已有的滚动、窗口尺寸和页面布局刷新入口，并监听输入框自身尺寸变化；输入框未就绪或移出视口时先隐藏，不再停留在旧坐标。

## [1.4.6] - 2026-09-04
### 修复
- **新版输入区可随 Enter 发送批注（issue #41）**：适配 DSH 0.1.2-alpha.1 的 `div[data-composer-input]` 可编辑输入区，不再因旧 `textarea` 类型守卫跳过批注拼稿；继续保留输入卡片范围、输入法合成、斜杠命令及发送按钮策略。

### 发布
- **正式版与测试版分流**：版本带预发布后缀时必须勾选 GitHub Pre-release，并只进入 npm `next`；无后缀版本只能作为正式 Release 进入 `latest`。新增 `dsh-v0.1.1-rc.2` / `dsh-v0.1.2-alpha.1` 双宿主真实 Web 验收，发布前确认插件资源可访问、页面完成挂载且没有页面异常。

## [1.4.5] - 2026-08-29
### 修复
- **切回会话后待发送批注不再被误清空（issue #28 复测）**：1.4.3 的持久化本身工作正常（切换时正确落盘并恢复），但 `decorateAll` 把「装饰到带批注块的用户气泡」一律当作「批注刚随消息发出」并清空待发送集——会话里只要有一条历史已发送的带批注消息，切回该会话（或刷新）时历史消息以未装饰状态重新渲染、被重装饰，刚恢复的待发送批注就在 1 秒内被误判为已发送而清空落盘数据。现在装饰扫描只负责隐藏批注块/贴标签，绝不清空；发送清空的唯一权威是 `watchInputDraft` 的「草稿有→空」迁移。原先靠装饰清空兜底的「插件先于会话加载完成导致订阅失效」时序洞改为源头修复：订阅失败每秒重试直到挂上。另修复发送暂存数据在隐藏手术成功前被提前弹出（内容未渲染完时丢失，回退为反解析）、会话切换后旧会话未消费的发送暂存数据被新会话历史消息误消费（错贴标签内容）两处次生问题。回归验证：新增 `scripts/smoke-pending-switch.mjs`（真实 client.js 全生命周期：恢复 → 切走 → 切回存活 → 真实发送仍清空，7/7）与 `test/pending-clear.test.mjs`（清空策略结构守卫，4/4）。

## [1.4.4] - 2026-08-28
### 兼容性
- **dsh 0.1.2-alpha.1**：安装自检改为使用新版 Web 一次性令牌入口并检查启动图登记，不再请求已移除的单插件裸地址。插件运行代码和宿主配置契约无需兼容层，也未修改 dsh 本体；官方标签源码构建在 Node 24.13 下完成 macOS 真机页面激活，批注插件启动图登记、页面挂载和零页面异常均已确认。Node 24.11 会令该宿主启动图为空，本机入口已固定使用 24.13。

## [1.4.3] - 2026-08-26
### 修复
- **未发送批注不再跨会话/页面切换丢失（issue #28）**：待发送批注原先只存于内存，切换会话或刷新页面后静默丢失。现按会话 ID 持久化到 localStorage（`dsh.annotation.pending.v1.<sessionId>`，Range 不可序列化故剥离、锚点元数据保留）；切换会话先写旧会话再读新会话，刷新后进入会话即恢复，恢复时按 seqKey/行首/上下文模糊搜索重新锚定并重绘脚注与高亮；发送成功或手动删除后才清空；损坏数据自动忽略并回退为空列表。回归测试见 `test/pending-storage.test.mjs`。

### 性能
- **流式期间不再逐 mutation 批次全文档扫描（issue #31）**：decorateAll 原先在 body 全树 MutationObserver（childList: subtree: characterData: attributes:）的每个相关批次上同步执行——流式输出期的主体批次是 attributes/characterData（实测 20s 内 245 批次、0 个 childList），每次都是 querySelectorAll('[data-chat-flow-kind]') + 每行子树查询 + textContent，成本随会话长度线性增长。现在只有含 childList（消息行插入）的批次才同步执行完整装饰（保证「隐藏批注块」先于绘制，无闪烁回归）；流式批次改为 500ms 限流的助手芯片增量扫描（行内 data-streaming 守卫不变，芯片替换时序不变）；1s 兜底轮询保留。实测 20s 流式窗口 CPU 采样中 querySelectorAll 命中从 ~100 降至 17，decorateAll 不再出现在热路径；长会话（500+ 行）预期每帧节省 1-4ms 主线程。

## [1.4.2] - 2026-08-24
### 文档
- 在中英文 README 中补充原生 `npm install @changfenhuang/dsh-annotation` 命令，并明确它只添加 Node 依赖；安装并激活 DSH 插件仍使用 `dsh plugin add`。
- 产品站安装命令同步改为 npm 公开包。

## [1.4.1] - 2026-08-18
### 发布
- npm 发布作用域改为个人账号 `@changfenhuang/dsh-annotation`；GitHub 仓库继续保留在 `omdsh-dev` 组织。同步更新运行时模块标识、资源路由和安装文档，不保留旧 npm 名称兼容层。

### 修复
- **斜杠命令不再被批注拼稿降级（issue #20）**：有待发送批注时输入 `/goal` 等命令并回车，v1.4.1 会把批注块前置进草稿，破坏 DSH 输入机的命令 token 前缀（watchClaim 释放声明），命令被降级为普通消息发出、goal 无法启用。现在命令草稿原样放行、不拼批注，批注保留并随下一条普通消息附带，同时弹 toast 提示（zh/en）。
- **恢复 Cmd/Ctrl+Enter 纯批注直接发送（issue #17）**：v1.3.18 为修 issue #10 把修饰键 Enter 全部排除，导致空草稿时 Cmd/Ctrl+Enter 无法直接发送纯批注。现仅在草稿为空时接管 Cmd/Ctrl+Enter，并在 capture 阶段主动 `submit('queue')`，避免 composer 的 accelerated 路径在「运行中 + 有排队消息」时误走 steerQueue 而把批注块留在输入框；草稿已有文字时仍交由 composer 处理，保留宿主的 Queue / Steer 策略。
### 兼容性
- **dsh 0.1.0-rc.8**：确认浏览器模块加载、会话作用域、输入提交、语言切换及批注依赖的页面锚点均保持兼容；无需增加兼容层，`npm run check` 全通过。
- **dsh 0.1.1-rc.2**：确认浏览器模块加载、会话作用域、输入提交、语言订阅及页面锚点契约仍保持兼容；无需增加兼容层，`npm run check` 3/3 通过，并在 rc.2 真实 Web 页面确认脚本加载与样式注入。

## [1.4.0] - 2026-08-18
### 新功能
- **语言跟随 DSH（issue #11）**：接入 `@deepseek-ai/dsh-client-locale` 的 `locale` 服务（`ctx.locale.getSnapshot().active` + `subscribe()`），UI 文案与批注协议块按 `zh`/`en` 双语生成与实时切换；气泡隐藏手术与反解析同时兼容 `提问：`/`Ask:`、`批注：`/`Note: ` 及「问题：」老格式，历史消息跨语言切换可解析；回复芯片保持语言中立的 `Annotation N`；locale 服务缺失时回退 zh，行为与旧版一致。

## [1.3.18] - 2026-08-18
### 修复
- **修饰键 + Enter 不再误触发拼稿（issue #10）**：`onKeyDown` 的 composer Enter 拦截只处理裸 Enter——Ctrl/Meta+Enter（官方 accelerated 提交）、Shift+Enter（换行）与浏览器默认换行路径都不会再调用 `attachAndSend`，批注块不再以明文出现进输入框；IME 守卫（isComposing / keyCode 229 / compositionend latch）保持不变。

## [1.3.17] - 2026-08-18
### 兼容性
- **dsh 0.1.0-rc.7 适配核查（无需代码改动）**：Node half 为零依赖空实现、`client.js` 自包含，不依赖任何 `@deepseek-ai/*` 运行时包；`dsh.client.inject` 依赖的 `@deepseek-ai/dsh-client-runtime` / `@deepseek-ai/dsh-client-ui-conversation` 在 rc.7 契约不变；rc.7 conversation 新增 Safari textarea 修复不影响本插件依赖的 `data-composer-card` / `data-streaming` / `data-chat-flow` / `data-chat-anchor-key` / `data-time-hover-root` / `data-turn-tail` / `data-input-scroll` 等选择器；`npm run check` 通过，rc.7 全量 web 演练及线上健康检查通过。

<!-- 以下 [1.7.0] 整段原本只存在于 GitHub main(412c944)，本机这条线没有；线性化时按「迁移不丢数据」原样补回 -->
## [1.7.0] - 2026-11-27 (大纲面板改版 + 清空可整批找回 + 自定义色可删可取消 + 跳转提速 + 到位当帧出标记)

### 修复
- **「批注拼稿失败，消息将不带批注发送：isAutoAttach is not defined」**（用户截图点名这条红字）：根因＝「自动携带批注」开关函数 `isAutoAttach()` 定义在内层 IIFE（作用域到 `client.js:2815` 结束），而拼稿调用点在它外面（`client.js:3998`）→ 够不着就抛 ReferenceError，整条批注被静默丢掉。修法＝按本文件既有写法把开关挂到 `window.__dshapIsAutoAttach`（`client.js:1221`），调用点改走它并留兜底（取不到＝按默认「勾着」处理）。
- **标记「都不显示了」+ 控制台刷屏**：到位后原本在同一帧内 `textContent=''` 拆掉重建，宿主重挂行 → 签名又变 → 再拆，自激。改成**下一帧只画一次 + `repaintArmed` 闸门防叠帧**（`client.js:2003-2025`），另留 250ms 兜底给刚挂载的行。诊断日志同步节流：只在「条目>0 而色块=0」（＝真画不出来）时打，每 3 秒最多一条（`client.js:3610`、`:3634`）。
- **「恢复清空」只回一条**：根因＝「一键清空」把 `ui.quotes` 一起抹了，恢复时无据可回放。现在清空前把整批写入快照键 `clearBackupKey()`，「恢复清空(N)」按快照**整批回放**。
- **大纲个别条目点了没反应**：跳转入口的 ✏/🗑 与大纲行统一 `pointerdown` + `click` 双绑（宿主侧偶发不吃 click）。

### 新增
- **「一键清空」/「恢复清空(N)」两颗胶囊分名并排**（原名含糊，用户原话「恢复全部」）：清空后按钮当场显示可找回的条数，点一下全回来。
- **「添加批注」卡片色块就地右键删除**自定义色（双击兜底），提示语「hex（右键删除这颗自定义色）」（`client.js:2646-2667`）——原来删除入口只在 🎨 配色工作室面板里，卡片里删不掉。
- **彩虹取色块本身右键＝取消当前生效色**（回到默认编号色），双击兜底（`client.js:2699`）；标题提示改成「点开取色盘，选完点『确定』；右键＝取消当前颜色」。
- **大纲跳转提速**：滑动时长上限压到 300ms（`dur=Math.min(300, 70+span*0.08)`），落位探测间隔收紧到 60ms；到位即出标记，肉眼不等。
- **页脚与浮卡页脚升 v1.7.0 · 2026-11-27，并注明适配 DeepSeek Harness 0.2.x**（实测 0.2.21 / Electron）（`client.js:1621`、`:2483`）。

### 版本与
- `package.json:3` → `1.7.0`；`annotPro.publishedAs` → `npm dsh-xwide-annotation@1.7.0 (2026-11-27)`；`annotPro.addedFeatures` 追加 1.7.0 一条。

### 验证
- `node --check client.js` → exit 0（运行副本与仓库副本同为 322705 B / SHA 前缀 `E72B4C7073`，逐字节相同）。
- 存在性断言：卡片色块右键删 ✅／快照恢复 `clearBackupKey` ✅／跳转 `Math.min(300, 70…` ✅／下一帧画标记 `requestAnimationFrame(paintOnce)` ✅／诊断节流 ✅／`window.__dshapIsAutoAttach` 定义 1 次 ✅。
- **未验证项（诚实记录）**：以上只验了盘上字节、语法闸与代码存在性；界面行为（跳转体感、标记是否当帧可见、右键是否被宿主吃掉、拼稿红字是否绝迹）需要重启后人工过一遍，本轮没有 DOM 级证据。刷屏的真根因也没有定位到，只是拆掉了最可疑的同帧拆建。
