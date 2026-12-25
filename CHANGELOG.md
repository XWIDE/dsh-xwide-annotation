## [1.8.127] - 2026-12-25（**发版收尾：把 1.8.93→1.8.127 这段开发区间一次补齐**）

### 说明
`package.json` 停在 `1.8.92`，而运行时目录里的 `client.js` 已经走到 v1.8.127 —— 这 34 号是 12-24/12-25 两天连续落的刀，**没有逐号发过 npm**。下面按主题合并记账，不逐号编故事。风险：只要不补发新版，下次在界面点"更新"就会被 registry 上的 `1.8.92` 整目录覆盖掉这两天的一切。

### 跳转与落位（体感主战场）
- 快路径：行已在页上就当场认行滚过去，不再走翻页；滚完**当场量一次在不在视口里**，不在就不收手、改走翻页（治「✓ 到了」写在脸上、屏幕一步没挪）。
- **落位居中＋平滑（v1.8.127）**：可用区取「容器 ∩ 视口」上下各让 6%（避开底部输入框遮挡），能居中就居中，行比屏幕高才退化为顶部留白；`scrollTo({behavior:'smooth'})` ＋ 340ms 后复核修一轮。旧写法算完居中又被补救段钉回贴顶 −24px。关：`dshap.center='off'`
- 折叠行量不到矩形时，往上找第一个量得到的祖先块去滚；宿主官方 `navigateToTurn` 优先，手搓 `loadThrough` 只做兜底。
- 分段耗时落盘（`jumpTrace`：rows/sk/look/scroll 四段拆开），配合 `jumpStat` 定位"到底慢在哪一步"。

### 索引与迁移
- 轮号索引层 `__dshapAnnIdx`（`harvestAll` 建轮号表；本机实测读数 **393 条 / avg 3 / max 26 / over 0**）；关：`idxHarvest='off'`
- 开机幂等迁移：把旧的按桶分散标记收成单键 `dshap.migAll`，并清扫遗留标记键；关：`migrate='off'`；迁移报告 `migStat` 现写进面板自查行（此前它 0 个读取者）。
- 点击分诊 / 归属戳盖 sid（`sidLock`）/ 徽标问索引（`badgeIdx`）/ 快跳 hint（`jumpfast`）各带独立关闸。

### 可靠性
- **存储写失败不再静吞（v1.8.127）**：存批注数据的 5 个写点统一走 `annSetLS`，写不进去时弹可见红条＋计数＋console 原文（此前全被 `catch(_)` 吞掉，空间满了用户毫不知情）。关提示：`dshap.qwarn='off'`

### 读数
- 语法闸 `SYNTAX OK chars=939191`；回归闸 `GATE PASS 0 项变少`（对照基线 `client.js.bak-20261224-2305-before-railprobe`，本次盘上 16,676 行）
- 提交链：`69ddea0 → c1a8137 → dbbcc93 → e36db32(居中平滑) → c2aa511(配额告警)`；运行时 SHA1 `02D82A24` / 1,167,058 B
- **未验到的**：以上运行时表现（徽标文案、自查行迁移段、居中观感）尚未取得渲染证据，待重启后由界面确认。

## [1.8.92] - 2026-12-23（许可证改为 MITNC-1.0；代码与 1.8.91 相同）

### 为什么再来一号
- 仓库 `LICENSE` 已从 MIT 换成 **MIT + NO CLAUDE License (MITNC-1.0)**，但已发布的 `1.8.91` tarball 里装的仍是旧 MIT，而 registry 不允许覆盖发布 ⇒ 只能发新号，下游才拿得到新证。
- `package.json` 根字段改为 `"license": "SEE LICENSE IN LICENSE"`（SPDX 自定义标识是 `LicenseRef-MITNC-1.0`）；嵌套的 `upstreamLicense: MIT` 保留不动。
- 上游 **omdsh-dev** 的版权声明与 MIT 全文在 `LICENSE` 末尾 `UPSTREAM NOTICE` 下原样保留（衍生作品义务）。

### 读数
- 许可证提交 `116c222`（远端 `main` 回读 match=True）；pack 清单 `.bak` 命中 **0**、`total files: 30`、`LICENSE` 6.9 kB 在包内。

## [1.8.91] - 2026-12-23（发布物净化：tarball 内不再含 `.bak-*`；代码与 1.8.90 相同）

### 为什么再来一号
- `1.8.90` 的 npm tarball 里混进了 **6 个 `.bak-*` 备份件**（`README*.bak`、`LICENSE.bak`、`docs/USAGE.zh-CN.md.bak`）。根因：`package.json` 的 `files` 白名单会**盖过** `.npmignore`，白名单目录（仓库根本身、`docs/`）里的备份文件因此被一起打包。
- 已发布的 `1.8.90` **删不掉也覆盖不了**：覆盖被 registry 拒（`You cannot publish over the previously published versions: 1.8.90`），删除被 token 策略拒（`403 … Granular access tokens that bypass two-factor authentication may not perform this action`）。故同代码发 `1.8.91`，并把 `1.8.90` 标 deprecated 指向本号。

### 新增（发布闸）
- **落盘前硬断言**：`npm pack --dry-run` 清单里出现任何 `.bak` 即禁止 publish；所有 `.bak-*` 一律挪到仓库目录外的隔离区 `dsh-xwide-annotation-baks-20261223/`（原件保留未删）。

### 读数
- 净化后 pack 清单 `total files: 30`、`.bak` 命中 0；`node --check client.js` / `lib/index.js` 均 exit 0。

## [1.8.90] - 2026-12-23（跳转落点：官方导航优先 ＋ 认行精确 ＋ 落点锁带读数）

### 修复

- **「到了一下那个位置后又闪开」**：宿主行的 `data-chat-anchor-key` 同时存在裸形 `14:assistant-step391:6` 与 JSON 分组形 `["14:...","reasoning"]`，旧的子串匹配先命中 reasoning 分组行——官方导航明明已把视口带到正确轮，插件随后又把它滚去分组行。现在精确相等优先，子串兜底跳过 `[` 开头的分组键。
- **跳转优先走宿主官方 `navigateToTurn`**：自建 loadThrough 在 5000+ 行会话实测约 11 秒铺完、还会二次搬页；官方 navigator 命中后由宿主自己 reconcile 落地。关：`localStorage.dshap.officialnav='off'`。
- **官方到站后不再二次全表扫描**：精确命中 anchor-key 时直接滚该行＋上色（runA 实测旧路白烧约 8 秒扫 5497 行）。
- **删掉按 `[data-chat-turn="N"]` 猜行的兜底**（错行的另一来源）。
- **官方 navigator 此前根本没被找到**：`useChatNavigation` hook 扫描原来每层只看前 40 个、深 80 层；放宽到每层 600、深 200。

### 新增

- **P1 诊断探针**（arm A/B 可切）：把「点大纲→到站」整条链的分段耗时、行数、滚动键写进 `dshap.prof.*`，排障不再靠猜。关：`localStorage.dshap.prof='off'`。
- **relock 读数**：`dshap.relock` 记录 140–7000ms 每次复量的 `{top,h,vh,act,key}`，能直接回答「补滚有没有发生、最终 top 在不在视口内」。

### 状态（诚实记录）

- 语法闸通过（`node --check` OK；页脚与自检「关于」两处版本串已同步 v1.8.90）。
- **跳转行为改动仍待真实界面复测**：判据＝点大纲跳目标后停在正文答案行，`dshap.jumpStat.how='official-direct'`，`dshap.relock` 最后一条 `top` 落在 `[8, vh-8]`。

## [1.8.77] - 2026-12-12（会话隔离补全 · 「全部激活」正名 · 换会话自动补缓存）

### 修复

- **多日「无比卡顿」的真因**：`curSid()` 读了一把盘上不存在的键 `dsh.sessions.current` ⇒ 恒为空串 ⇒ 文本缓存被写成无前缀键、回填函数每次当场早退，**这条链从没跑通过一次，而且静默无读数**；上面又叠了四层功能。现统一走 `readCurrentSessionId()`。教训入册：新数据通路必须先自证「写进去＋读回来」各非零，才允许往上叠第二个功能。
- **标号画不出来（NO_ANCHOR）**：补画循环复用缓存的 Range，只校验 `startContainer.isConnected`。宿主把历史行保持挂载但折叠（高度 0），陈旧 Range 照样通过校验却量出零矩形 ⇒ 被误判成「找不到锚点」。现加可见性闸（`getClientRects` 必须 height>0 / width>0，否则删缓存重取）。关：`localStorage.dshap.locVisGate='off'`。实测 noAnchor 2→0、chipOK 0→1、numDom 0→1，界面确认「1 和 2 都画出来了」。
- **跳转锚点查不到**：宿主行的 `data-chat-anchor-key` 同时存在裸形 `14:assistant-step7:4` 与复合形 `["14:..."]` / `group:[...]`，旧的精确属性查询漏掉复合形。现加 key 归一化器。关：`localStorage.dshap.akeyNorm='off'`。
- **颜色串会话**（红线原话「一定要对应于当前的对话，就是它只对应于当前对话，不要再犯这样的错了」）：写侧早已按 sid 分桶，但读侧回落旧全局表时**不加甄别** ⇒ A 对话给某句话记的颜色会永久盖到 B 对话的同句话上（B 还改不掉）。现回落先过归属——只保留归一化后能与本会话条目互含的那句；**sid 未知＝一条都不兜**（宁可退回编号色也不串会话）。关：`localStorage.dshap.colorLeak='off'`。行为单测 3/3 PASS。

### 变更

- **「全部激活」改名「全部缓存」**（原话「把全部激活改为全部缓存……我不知道这个按钮有没有用，你要去查一遍」）：查实它一直走 `/api/session/page` 后台逐页取正文进 IndexedDB，**既不翻你正在看的窗口，也不是「点亮标号」**——名字与行为不符。完成态同步改「✓ 已缓存」。会话流畅与否的分水岭正是这份缓存：有缓存＝跳转本地解析、秒到；零缓存＝跳转被迫现场让宿主搬页，实测挂载行 10 秒内 131→2360，主线程压死。
- **换会话自动补缓存**（原话「要把我现在给到你的这一个变得一样流畅，并把这个方法套用到所有其他任何对话里面」）：切换会话 → 界面静置 8 秒 → 该会话有批注且本进程没跑过 → 后台自动补采一次，只碰当前 sid 自己的桶，采集器已在跑就不抢，任何异常都不影响界面。关：`localStorage.dshap.autoCache='off'`；落盘凭据键 `dshap.autoCache{sid,items,at}`。

### 新增

- **测试回传探针**：插件每 3 秒把实时状态 POST 给本机接收端（`127.0.0.1:18899`），排障不再依赖开发者工具与控制台手跑；payload 含标号矩形样本、颜色桶对比、跳转打卡链 `jt`、点击尾巴 `clickTail`。关：`localStorage.dshap.beacon='off'` 或 `__dshapBeaconOff()`。零耦合——删掉这段，插件行为与之前完全一致。

### 判定器

- V8 真解析器 `new Function(整份 bundle)` → **PARSE OK**（Node 24.21.0，此前只有括号配平）；配平基线 `0/2/3` 不变；可见文案残留「全部激活」=0；颜色归属闸行为单测 3/3（本会话那句话保留 / 换会话不继承 / sid 未知 fail-closed）。
- **没验到的**：页脚新文案与自动缓存的实际渲染在无头环境拿不到（GUI `/` 返 401），需界面确认；「点了就跳到位」的端到端耗时仍未取得打卡读数（探针与本版同批上线，重启后才开始记）。

# Changelog

## [1.7.99] - 2026-12-10

### 修
- 全部激活（列表里「待激活」逐条滚出来）：按钮点击后报 `leftCount is not defined` 当场崩（该函数只有调用点、没有定义）→ 补 `safeLeft` 兜底，读数不再抛错。
- 全部激活：分页采集每页只采一拍，而 `harvest()` 单拍有 60ms 预算、收不完的行进 `_hold` ⇒ 跑到顶了仍剩一批「待激活」。现每页连补 4 拍（间隔 130ms ＞ 80ms 节流）收干净。
- 全部激活：新增 `maxPages` 参数，一批只推进 3 页（约 6 秒）就交回界面，可反复点直到剩 0；不传参数＝原行为不变。
- 全部激活：`settlePage()` 曾定义了没被调用、`setTimeout(step,350)` 掉在补采外面（每页一次都不采集），控制流搬回函数体并补上调用。
- 全部激活：点完没跑起来时界面会永远停在「准备中…」→ 加 3.2 秒看门狗，超时显示「没启动·缓存N」并落探针。
- 进度条被推到边上（`left:'auto'; right:'12px'; transform:'none'`）→ 恢复 `left:50%` + `translateX(-50%)`，宽高不变。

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

## [1.7.88] - 2026-12-08 · 长对话定位快路径 ＋ 「不显示」自动记账

> **本轮原话（验收标准）**：「新打开一个对话，前面可以缓冲一下，但后面应该速度就很快…你切到其他对话回来，再去找你想要的信息的时候，依然是稳定且迅速的…当你在这个地方用过标注插件看过一些信息，地方再点的时候，他可能位置都已经缓冲完了。**你可以去的很快，但是你到那个地方的时候却是空的，没有渲染出之前标注的地方**」
> 重启后实测反馈：「切换之后，只要跑出来一个，其他会自动一个个能找出来，速度也挺快的…**特别长的一个对话里面，有个别的不显示**，不管你怎么跑，它都会到这个位置，然后就是不显示，目前绝大部分的是正确显示」。

### 一、加了什么（5 处追加，全部带中文标记，可用标记名 grep 定位；行号会随并发编辑漂移）

| 标记 | 做什么 | 证据状态（照实写） |
|---|---|---|
| `持久直达刀 v2` | 条目自带 `seqKey` 时一次 `querySelector` 直接命中那一行，替掉「逐行取 `textContent` 比前 24 字」的慢扫描。判据与原循环逐字一致，**不写任何缓存** | ✅ DOM 证据：短对话下与基线落点/数量相同（不画错、不退化）。⚠️ **加速幅度未证明**（夹具太小：A 0.53s / B 0.27s） |
| `补链刀` | `landPause` 静默期原本 `return 0` 之后再没人补画（自补调用排在闸的后面）；现改为 return 前排一次「到点自动补画」，带 `__dshapLandRetry` 去重 | ⚠️ 代码缺陷属实，但夹具 WEAK——两版都 0.26s 自愈，**没证明是你看到的空窗** |
| `僵尸号抽查刀` | 高亮注册表指纹只比「条数＋文本长度」、看不到 DOM 身份；加「抽查第一个号的 Range 是否还挂在活节点上，死了就强制重建」，3 秒节流 | ⚠️ PARTIAL——夹具里不带此刀的对照组也 alive=True，**假设未复现**，属防御性补丁 |
| `判死记账刀` | **纯记账、零行为改动**：定位判死的条目写进 `localStorage dshap.locFail`（文本前 30 字／seqKey／偏移／失败次数），并区分三种死法 `no-row`／`detached`／`in-dom`。关掉：`localStorage.dshap.locFail='off'` | ✅ 判定器 PASS（判死时记到、正常时不乱记）。用途＝下次「个别不显示」时你一敲 `localStorage.dshap.locFail` 就知道是哪一类 |
| `退避熔断刀` | 「偶然连败 2 次 ⇒ 每拍直接跳过、且每次跳过都把窗口续期」这道退避加了上限：**同一条累计被跳 6 次就强制放行一次真定位**。不动 3000/8000 两个窗口值，不动视口闸 | ⚠️ 夹具里 0 次触发＝无可证明收益，只有「不比基线差」保底（A/B 滚动场景均 3/3） |

### 二、被读数当场否掉的三个假设（别再照这些方向查）

1. **`LOCATE_BUDGET` 25ms 是墙** → 放宽到 600ms，一条都没多画出来。**不是病根**。
2. **注册表僵尸 Range 滞留** → 换掉整行节点后插件下一拍就重新定位写回，A/B 都 alive=True。**未复现**。
3. **「退避永久锁死＝你的病根」** → **我误读并已撤回**：那个 0/3 是探针**从不滚动**造成的，@L10121「锚点行不在视口附近就跳过」是设计行为；一旦滚到那一行，带刀版与基线**都是三条全画出来**。

### 三、还没解决 / 没验到的

- 你那个**真实长对话里的「个别不显示」在夹具里造不出来**（夹具没有宿主索引 API、没有虚拟滚动、没有折叠段）。本轮只做到「装好取证探头」，没做到「修好」。
- 串流（同一批注出现在两个对话）＋ 垃圾桶不能删：**同一个问题，根因仍未证**，本轮未动。
- 页脚版本号属显示类改动，**渲染验证待你完全退出重开后看一眼**（Ctrl-R 不重载客户端 bundle）。

### 四、回滚

`client.js.bak-20261208-0305-baseline-render-persist`（930,995 B / SHA1 `87C2285186D0`）＝本轮落刀前基线；覆盖回 `client.js` 后**完全退出 DSH 再打开**。
本轮改名前的三份备份：`*.bak-20261208-0525-before-v1788`（client.js / package.json / CHANGELOG.md）。

## [1.7.87] - 2026-12-07 · 发布版（npm latest 停在 1.7.14，这一条覆盖中间全部变化）

> **对照基准**：npm 上的 `dsh-xwide-annotation@1.7.14`（2026-12-02 发，且当时是一次误发的暂存版）。
> 本机代码从 1.7.15 一路做到 1.7.87。中间多数版本当时没逐条写条目，本节按**你在使用中能感觉到的变化**汇总：性能类附盘上读数，界面类如实标注是否已渲染验证。

### 一、核心：标注不再「画成一块、跟不住」——改用浏览器原生 CSS Highlight API
- **旧法（≤1.7.14）**：高亮渲染成**块状浮层**，按视口坐标定位 ⇒ 一滚动、一重排就漂移，多轮叠加还互相压盖。就是你说的「经常跟不住」。
- **中间一版**：往正文里插行内 `<mark>` 元素（本机备份 `client.js.bak-20261203-1925-before-inline-mark`）。贴合了，代价是**动了宿主 React 的 DOM**——宿主重渲染会把我们插的节点劈掉重建，进而触发重画环。
- **本版**：`new Highlight()` + `CSS.highlights.set()` + `::highlight(name){ … }`，**颜色由浏览器直接画在文字上，不新增、不劈开宿主任何一个节点**。代码注释原话（client.js L10052）：「也没有插 `<mark>` 惊动宿主 React 的代价」。实测本机 Edge 158 该 API 可用。
- 收益：标记跟着文字走（滚动 / 折叠 / 重排都不脱位），不再有悬空色条与重叠压盖；顺带断掉了「插节点 → 观察器报变化 → 重画 → 再插」这条自激环。

### 二、两种画法，在批注卡片上现场选（默认字体色）
| 名称 | 效果 | 实现 |
|---|---|---|
| **字体色 ink** | 把你挑的颜色染到**字**上 | `::highlight(){ color: … }` |
| **银光笔 glow** | 把颜色垫在**字下面**当荧光笔底 | `::highlight(){ background: rgba(…) }` |

- 两者共用同一套 Highlight API；**同一编号只保留一条规则**——从字体色切到银光笔会把旧的 `color` 规则整条换掉，不叠加。
- 修掉两个历史坑：① 选「字体色」显示出来却是荧光笔（旧实现给字体色画了 `background`，两个选项撞成同一种效果，等于白给）；② 「银光笔选不上」（模式变量在本作用域不可达，抛错被 `catch` 吞掉，永远兜回 ink）。现在失败会摊到 `window.__dshapModeErr` / `window.__dshapHlErr`，不再无声失败。

### 三、大纲列表：「显示全部标注」开关 + 按颜色过滤
- **不勾**＝只列当前已激活（对话里已加载出来）的标注；**勾上**＝列整个对话的全部标注，宿主还没渲染出来的早期消息也列出，条目上标 **「不在屏上」**，点它再去取。
- 顺手修了 1.7.2x 的回归：没勾「显示全部标注」却把**其它会话桶**里的批注一起列出来（现已严格按当前会话 sid 收口）。
- **颜色过滤**：面板顶部一排彩色圆点＝当前所有用过的批注色，点一个就只看那个颜色，「全部」复位；每个色点上带该色的条数。
- **数字自适应底色**：编号小标与色点里的数字，按底色深浅自动选墨色（浅底黑字、深底白字，走 `inkSafe()` 计算，不写死颜色）——之前深色批注上白字糊成一片的情况没了。

### 四、长上下文：能跳到很远很远的地方去认标注
- 点一条早已滚出屏幕、甚至宿主还没挂载的批注：先本地全文缓存命中（实测 **11 ms** 上屏，0 网络往返），本地没有再走宿主官方 `loadThrough` 翻页链。
- 目标行没挂载时**当场收手并如实标「不在屏上」**，不再替你连翻 40 页把整个界面拖死（1.7.38 掐兜底链刀、1.7.36 自旋熔断刀）。
- 代价照实说：**很远的历史第一次点开会有延迟**（要把那段对话加载出来），但你能快速找回曾经想记住的重要信息；加载过一次之后走本地缓存。

### 五、「N 条批注」那颗与自检角标
- 输入框旁的 **「N 条批注」** 那颗可以单独关掉（配色面板里的「显示『N 条批注』那颗」），不想看见计数就不占位置。
- **自检角标**（诊断用）：正文画不出标注时勾它，当场露面并摊开明细（挂载 / 样式 / 对比度 / 命中区 / `CSS.highlights` 登记数），不用再猜是"没存上"还是"没画上"。
- 新增 **「查遮挡」** 按钮：角标点不动时按它，直接告诉你被谁盖住了。

### 六、性能（有盘上读数的部分）
| 刀 | 病（读数） | 改法 |
|---|---|---|
| 索引免自废（1.7.26） | 控制台成串 `本拍最贵条目 #17=3705ms / #18=3756 / #14=4023ms`＝**一条批注独占主线程 3.7~4 秒**；真凶是我们自己插小标把整条会话的文本索引反复作废 | 观察器只认宿主的变化，我方产物不再让索引作废（`__dshapRevSkip` 计数），错位安全由 Range 取文回验兜住 |
| 断自激环（1.7.26d） | `renderMarkers → buildMarkers → insertNode` 闭环自转，两道既有防线全空（白名单不认小标、`__dshapMute` 是同步而 MutationObserver 是微任务） | 本条 mutation 增删节点全是我方产物才算无关（`__dshapMutSkip`）；宿主连正文重建时照旧自愈 |
| 批量落盘（1.7.26b） | 重启补缓存 883 条＝**883 个 IndexedDB 事务排队**＝「一定要有很长时间的等待」 | 200 条或 1.2 秒合成一个事务（883→约 5 个），`pagehide` 立刻冲一次，开失败整批退回不吞数据 |
| 预热断粮（1.7.26c） | 「激活区之外会卡死」：空闲预热器每 2 秒把虚拟滚动窗口**硬翻出激活区**，复位只归零又能跑满 30 拍＝实际永不停 | 预热默认关（`localStorage dshap.warm='1'` 可开回），手动跳转 / 按需预取一条没动 |
| 摊薄主循环（1.7.34） | 每 250ms 一次、每次 240~304ms 的空转主循环 | 降频 + 内容可见性账（1.7.35 那条反向优化已在 1.7.37 撤回并说明原因） |

### 七、交互修复（本轮，界面类）
- **进度条上的 ✕ 点不动**：真因是进度条 `top:12px` 落在原生标题栏拖拽区（`top<64px` 的 fixed 元素会被系统吃掉鼠标事件）。现钳到 `top ≥ 64px`，取消可用。
- **输入框上方那排小药丸一直居中**：原来是链式布局（每颗贴在前一颗左边），关掉其中一颗就整体弹回旧位置。现在整排按屏幕中线居中，缺席的不占宽 ⇒ 开关任意一颗，剩下的自动重新居中。
- 批注小标的显示门控、空闲预算（`return 40`）、停留判定（≥1.8s 才动作）、ETA 兜底（永远显示「预计 ~N 秒」，不再出现 unknown / 吓人长值）。

### 八、验证状态（照实说）
- 语法闸 `node --check exit=0`；907,644 B；全 CRLF 无裸 LF；无 BOM。
- **已拿到渲染证据**：药丸整排居中（你的截图三颗居中）、✕ 可取消（你原话「X治好了」）、颜色过滤与大纲「不在屏上」标签（截图在 `docs/img/20`）。
- **尚未拿到渲染证据**（发版时状态）：第六节性能刀的 ms 改善幅度需要在长会话里复测；本轮 CSS Highlight 两种画法在你机器上的观感请以实际界面为准。判据都写在上面各节，欢迎直接对着挑。

## [1.7.26] - 2026-12-05 —— 索引免自废刀（一条批注 3.7 秒的真凶），本机改动，未发布
- 用户读数原话：「至少不卡死了，但过程从一点节到另一个点，还是很卡」「切过后，视图会很卡，我打字会有延时」「一定要是有很长的一个时间的等待」。
- **采集预算刀（先做的半刀）**：`harvest()` 的 `rows[i].textContent` 原本写在跳过判断**之前** ⇒ 跳转激活整片新区时，几百行"没攒过"的行在同一拍里全部拼成字符串。现给单拍设 **60ms** 上限（每 32 行看一次表），到点收手，未处理的行标进 `_hold`、末尾 `DIRTY = _hold` 下拍接着收 ⇒ **采集一条不丢，只是不再一口气付完**。`[全文缓存] 攒到 N 条（本次 +1）` 日志同改为 ≥5 秒念一次（DevTools 开着时每条 console.log 都要画 DOM＝放大器）。
- **索引免自废刀（主刀）**：控制台成串 `本拍最贵条目 #17=3705ms / #18=3756 / #16=3817 / #13=3990 / #14=4023ms` ＝**一条批注独占主线程 3.7~4 秒**。真凶：挂在 `documentElement` 上的版本戳观察器把**我们自己插小标**也算成 DOM 变化 ⇒ `sessIdx()`（把整条会话正文拼成一条大字符串，本机正文缓存 941 条）反复作废，画第 N 条→插小标→索引废→第 N+1 条重拼整页，自我维持。现观察器**只认宿主的变化**：批次里增删节点若全是我方产物（`.dsh-ann-num` / `#dshap-hl-style` / `[data-annotation-*]` / `id^=dshap`）就不动 `ROWTXT.rev`，计数记 `window.__dshapRevSkip`；混进任一宿主节点照旧作废。错位安全由既有 `fastLocateByIndex` 的 stale 回验兜住（Range 取文回验，对不上走原逐行慢路径）⇒ 不可能画错位置，功能零减。
- 版本四处同步：页脚 `v1.7.26 · 2026-12-05 索引免自废刀`、`ANN_FOOT_TEXT`、plugin `package.json`、profile pin。字母戳方案（…z）到此停用。
- 基线：`client.js.bak-20261205-0252-v1725-baseline`（698,790 B，SequenceEqual=True）。终检：`node --check exit=0` · 10,814 行 · 702,833 B · 无 BOM · SHA1 `E8989F5250BC` · 照做闸 GATE PASS 3/3。
- **运行时未验**（关机前状态）：判据＝重启后 `本拍最贵条目 #N=` 是否从 3705~4023ms 掉到几十 ms。两条已知未治：① `[全文缓存] 就绪 已缓存 0 条 → 攒到 928 条（本次 +883）` 一拍吞下 883 行，与上面 60ms 上限**存在矛盾未解**；② 宿主 `chats?skip=` 404 洪水与 `ws/notices code=1006` 掉线仍在（只限速未断根）。

- **批量落盘刀（v1.7.26b，同日续）**：解开上条留的矛盾——60ms 采集预算管的是 DOM 侧，**磁盘侧没人管**。`dbPut()` 原来每存一条正文就开一个 IndexedDB `readwrite` 事务 ⇒ 重启补缓存 883 条＝**883 个事务排队提交**（同 store 串行、逐个落盘），这就是「一定要有很长的一个时间的等待」。现改攒批：**200 条或 1.2 秒合成一个事务**（883→约 5 个），`pagehide` 立刻冲一次，事务开失败则整批退回队首不吞数据；计数 `window.__dshapDbTx`。代价如实报：关页正好卡在窗口内，最近 ≤1.2 秒新收的正文不落盘（内存 `mem[]` 仍在，只影响下次开机预热）。
- 运行时未验（本条写入时）：判据＝重启后 `[全文缓存] 就绪 … 已缓存 N 条` 里 N 应接近上次退出前的数（预热生效），且开机那一下不再长时间卡住。

- **预热断粮刀（v1.7.26c，同日续）**：用户读数「还是一样，**激活区之外会卡死**」把病钉在跨区那条链上。真凶＝**空闲预热器**：`setInterval(…, 2000)` 每拍调宿主 `window.__dshapLoadThrough(tgt)`，把虚拟滚动窗口**硬翻到激活区之外**去提前挂历史批注；宿主每次重载＋重排整片区域 ⇒ 当前正在看/正在打字的区被后台反复拽走。`scroll`/`keydown` 的"复位"只把 `warmLoop.n` 归零，归零后又能动满 30 拍（≈60 秒）⇒ **实际永不停**。改法＝**预热默认关**（闸提到 interval 回调第一行，连 `JSON.parse(items)` 都不再白烧），开关 `localStorage dshap.warm='1'` 可开回。手动跳转（`face.loadThrough(target)` @L3578）、点列表条目的按需预取（@L5502）、`dshap.harvestAll` 采集器（@L10617，第十刀已关）三条路一条没动 ⇒ **不点就不翻你的窗口**。
- 可证伪预测：预热是 `api/chats?skip=…` 404 洪水的主要自造源之一，关掉后那串 404 应显著变稀（仍在＝宿主自己发的，与本插件无关）。
- 终检（v1.7.26c）：`node --check exit=0` · 10,844 行 · 706,193 B · 无 BOM · SHA1 `8EE962E24333` · 照做闸 GATE PASS 3/3。**运行时未验**：判据＝控制台不再出现 `[预热] 翻向 seq=…`，且激活区之外跳转时不再整界面卡死。

- **断自激环刀（v1.7.26d，同日续）**：纯读代码把「一条批注 4 秒」的调用栈钉死——`onLayoutChange`(:6194 rAF) → `renderMarkers`(:7100) → `markersSignature`(:6622) → `queueBuildMarkers`(:6882) → `buildMarkers`(:7497) → `buildMarkersCore`(:7521) 循环内 `locateQuote`(:7663) → `rangeFromOffset`(:710，`TreeWalker(SHOW_TEXT)` ⇒ **Range 建在宿主渲染的 Text 节点上**) → **:7954 `_ir.insertNode(chip)`**。插小标劈开宿主文本节点 ⇒ 观察器(:6293→`mutationRelevant`) 报变化 ⇒ 签名 `chip:`(:6641) 变了 ⇒ 重画 ⇒ 再插＝**自激环**；而两道既有防线都是空的：白名单认 `[data-annotation-chip]` 等容器属性（小标身上一个都没有），`window.__dshapMute`(:7950) 是同步 +1/-1 而 MutationObserver 回调是**微任务**、轮到时早已归零。改法＝把 :986-994 那条已验证的判据下到 `mutationRelevant`：**本条 mutation 增删节点全是我方产物才算无关**（复用现成 `__dshapOwnNode`，计数 `window.__dshapMutSkip`）；宿主连正文一起重建时 addedNodes 必混宿主节点 ⇒ **自愈保留**，`characterData` 照旧算变化。
- 可证伪预测：开机后控制台 `[annotation] 本拍超 150ms 预算…` 不再**连续刷屏**（环断掉就只会在新批注/翻页时各来一次）；`window.__dshapMutSkip` 应当是个正数且在滚动后增长——它就是我这次拦掉的空转次数。
- 未治（如实报）：`insertNode` 劈宿主文本节点这件事本身没动，React 与外部 DOM 改动的根本冲突仍在；签名里 `rows:`/`chip:`/`hl:` 三个"画完了没有"仍参与"该不该重画"的判断。终检：`node --check exit=0` · 10,859 行 · 707,734 B · 全 CRLF 无裸 LF · 无 BOM · SHA1 `46378432D577` · 照做闸 GATE PASS 4/4。**运行时未验**。

- **样式合并写刀（v1.7.26e，同日续）**：环断了但**单价还在**。读代码确认：每条批注都要改写一次 `#dshap-hl-style` 的 `textContent`（字体色 :7821／银光笔 :7883 两条路各一次）——改 `<style>` 文本＝**整张样式表作废、全文档元素标记待重算**，19 条＝19 次全量失效；而紧随其后的 `quoteRects`/`getClientRects` 又要读布局，这笔账必须当场付清。现新增 `hlRule(name, rule, sig)`(:497)：循环里只登记规则，**微任务里一次性写**（用微任务不用 setTimeout：`buildMarkersCore` 整个是同步任务，微任务落在本拍尾、浏览器绘制之前 ⇒ 颜色不会晚一帧）。两处调用点都换掉，`CSS.highlights.set()` 仍在原处同步做。**关键取舍**：`data-dshap-q<编号>` 这个 attribute **仍当场写**——它是大纲圆点/列表/劈叉检查的唯一色源(:4497)，而小标创建就在同一条循环里，推迟一微任务会让它们读到空值串回兜底色；setAttribute 不触碰样式表，本来也不贵。
- **探针实测（盘上真码抠出来跑桩，非推测）**：`_hlrule_probe.cjs` → `round1(19 items): textContent_writes=1 attrSets=19` · `round2(same colors): extra_writes=0` · `rules_in_sheet=19` · `VERDICT=PASS`。即 **19 次全量作废 → 1 次**，重复画同一批注 → 0 次。
- 计数口：`window.__dshapHlWrote`（累计写入的规则条数）。终检：`node --check exit=0` · 10,885 行 · 709,145 B · 无 BOM(首字节 47,47,32) · 全 CRLF 无裸 LF · SHA1 `12EA0BC7C6F3` · 照做闸 GATE PASS 4/4。**运行时未验**（v1.7.26d 与 e 两刀都还没经过界面）。

## [1.7.25] - 2026-12-05 —— 色彩闭环 + 卡死根治（滚动那一刀），本机改动，未发布
- 用户定调原话：「现在色彩是对的了」「有优秀的算法就用它，删除这么没用的算法，不要改变功，我只是要不卡」「主要是卡的问题，手感另说」「确保所有功能能用的前题下……就是不瞎改」。
- **色彩侧已闭环（不再动）**：所有取色一律走 `window.__dshapRgba/__dshapInk/__dshapVisible` 三个出口；病根是 `hlVisibleColor/inkOn/inkSafe/hexToRgba` 都在闭包 `colorStudio` 内，闭包外调用抛 `ReferenceError` 被 `catch (_)` 静默吞掉。
- **卡死真凶（用户路径「跳转到位之后再去找标注的地方 → 整个 DSH 卡死」）**：`window.addEventListener('scroll', onLayoutChange, true)` **非被动**（挡合成器），其 rAF 体每帧跑 `renderMarkers()` 全量重画 + `updateChip()`，必要时还 `locateQuote` 全文找原文（`client.js:6155-6165`）。删"滚动跟随"时我在 `:6159` 自己留过「代价：滚动时重画次数变多，需盯是否加重卡顿」——这笔账没设上限就是没做。
- **改法（功能不减）**：滚动只记时间戳，最快 **200ms 才补一次重画**（≤5 次/秒）；`resize`、DOM 变化（翻页/新行挂载）仍走原路 ⇒ 滚到新地方照样上色、照样定位。预热那个 scroll 监听一并 `{capture:true, passive:true}`；实测**残留非被动 scroll 监听 = 0**。
- 同晚其余各刀（构建戳 a→y）：预算**跨拍续扫**（不再从第 0 条重付）、超预算日志按点限流（日志本身在烧钱）、`loadThrough` 两个入口都上界、跳转失败措辞纠正（「这条批注还在列表里（没删），它要落的那一行在当前页之外」）、宿主分页洪水**只限速不伪造响应**（早先伪造空 payloads 把侧栏会话列表清空了，已撤并自愈清键）、WebSocket 断/错落盘探针 `__dshapDrop()`。
- **仍未修（读数在这）**：单条批注重画 **≈400ms**（`本拍超 150ms 预算，第 1/19 条起本轮放弃 ｜本拍最贵条目 #1=399ms / #1=402ms`），一拍撑不过去 ⇒ 用户体感"每点一个卡一下 6~12 秒"；以及 `decorateAll 546ms rows=7796 work=0`（空转扫全量行）。跳转本身一直是快的（`合计=2ms`）。
- 判定器：语法闸 `node --check` exit=0；照做闸 GATE PASS；UTF-8 无 BOM（首三字节 47,47,32）；10,768 行 / 698,789 B。
- 备份：`client.js.bak-20261205-0155-v176x-baseline`（697,512 B）、`client.js.bak-20261205-0219-v176y-good`（698,789 B，SequenceEqual=True）、ZIP `default-workspace\backups\dsh-xwide-annotation-20261205-0219-v176y-notfreeze.zip`（435,452 B，SHA256 `D698A018351DA4B6…`）。
- **运行时未验**：客户端 bundle 必须整进程退出重开才装载（`Ctrl+R` 不算）；「卡不卡」以重启后的账本与用户手感为准，不看代码。
- **留档缺口仍在**：1.7.17–1.7.24 是本机手改 bundle 未写条目，npm latest 仍是误发的 1.7.14，git 工作副本停在 1.7.15 —— 发布前必须补。

## [1.7.23] - 2026-12-03 —— 卡顿根治：一拍内行文本只拉一次（本机改动，未发布）
- 用户原话「继续 buildMarkers 那一刀，把最终这个卡顿的问题给我修复好」。
- **实测病形**：localStorage `dshap.slowTicks` 记到 `n=buildMarkers ms=5032 / 6015 / 5827 rows=4037`（2026-12-03 10:08:33 与 10:08:39，相邻两拍相隔 6.156 s）。
- **根因**：定位每条批注都要对**全部助手行**各取一次 `textContent`（`locateQuoteImpl` 的三个扫描循环），同一拍内同一段文本被 DOM 遍历拉了 **条数 × 行数** 遍（约 200×4037 ≈ 80 万次）。`allNormSpans` 的 `__dshapNorm` 只缓了归一化结果，挡不住前面那句 `textContent`。
- **改法**：新增按拍缓存 `ROWTXT` / `rowTextOf()`（`client.js:941-953`），只在 `buildMarkers()` 那一次**同步**执行期间开启（`client.js:6823-6837`，`finally` 里双关，抛错也一定关）；三个热循环改走它（`client.js:1135` 唯一命中判定 / `:1155` rowHead 扫描 / `:1203` 全局扫描）。跨拍即弃 ⇒ 不吃陈旧值（宿主翻页换 DOM 下一拍重拉）；`WeakMap` 键随行节点回收。**副带收益**：同一行返回同一个字符串对象，`__dshapNorm.src === full` 走指针相等快路径。
- **账本升级**：慢拍 extra 现带 `items=`（批注条数）`pulls=`（本拍真拉了几行）`hits=`（省掉几次重复拉平），并暴露 `window.__dshapRowTxt` 供现场读——以前只有 ms+rows，看不出「条数×行数」这笔账。
- 判定器 `_probe/_judge_rowtxt.cjs` **19/19 PASS**；语法闸 `node --check` exit=0；581,875 B（+2,097），行级差异 30 增 / 4 删。
- 版本戳三处同步 1.7.23：`client.js:5104`（活页脚）· 本包 `package.json:3` · profile `package.json:41`。备份 `client.js.bak-20261203-104143-before-bm-budget`（SHA1 `9E95B72FE4AF79D77484961B5D23E852966C4F69`）。
- **运行时未验**：客户端 bundle 必须整进程退出重开才装载（`Ctrl+R` 不算）。「卡不卡」以重启后账本里的 ms 为准，不看代码。
- **留档缺口（发布前必须补）**：1.7.17–1.7.22 是本机手改 bundle、当时没写条目，本文件从 1.7.16 直接跳到这里；npm 上 latest 仍是 1.7.14（一个误发的暂存版），git 工作副本停在 1.7.15。

## v1.7.16 (2026-12-01) —— 已按用户指令回滚（代码当晚撤，功能未启用）
- 「一次取全」运行时探针 probeBulk：asar 实测正规口 session/events（游标分页）挂在 /api/remote.mux WS 上、无现成 HTTP；插件不猜协议——扫到宿主句柄才调并按返回形状保守收数据，扫不到照实写 no-handle 回退 loadThrough 翻页链。
- 接线：空闲 8s 自动先探快口；面板「后台补齐历史」按钮同样先快口后回退；结果落 localStorage dshap.bulkProbe；控制台 __dshapTextCache.probeBulk(cb)。
- 判定器 _probe_bulk.py 3/3 PASS（无句柄诚实回退 / 假句柄收 2 条入缓存 / localStorage 落盘）；_probe_textcache.py T1-T3 PASS；_verify_all.py FAST/SLOW/D2/CLEAR_ISO 读数正常。
- 语法闸 node --check exit 0；无 BOM；543,405 B；sha1=3cfadce0007c417d0bb4bc205b442e5ab420a520

# Changelog

## [未发版] - 2026-12-01 晚间（页脚版本统一 · 判据改回真形态 · 今日六刀补记）

### 变更

- **页脚版本串三处打架（刀B）**：真被渲染的是 `client.js` L4721 那行硬编码 `innerHTML`，它当时写着 **v1.7.24** —— 一个从没发布过、也不在 package.json / git tag 里的号；常量 `ANN_FOOT_TEXT`（L8529，写 v1.7.15）**从没上屏**。现把渲染行改回 `v1.7.15`（与已发布 tag、package.json 一致），并在该行注释写明「改版本号只改这里」。
- **死代码登记**：`annReaderOpen`（L4421–4574，约 150 行）全文件零调用点 —— 是本地阅读浮层被推翻后留下的，列入清理清单，暂不删。

### 判据（随需求改，第 1 次）

- 旧判定器 `_probe_reader.py` 的 R1/R2/R4 锁的是**你已推翻的形态**（「打开本地阅读浮层」「点行不得惊动宿主」）。你的原话（截图 `pic-1201-0133-228f7cf0.png`）：「我没要后面这个展开来的大面板……我想的是在原文里面去看快速定位呀」→ 该判定器判据作废，保留文件仅作历史证据。
- 新建 `_probe_rowjump.py` 按新形态判 6 条，**6/6 PASS**：J1 点行触发宿主跳转恰 1 次 / J2 大纲面板随之关闭 / J3 不再出现 `#dshap-reader` / J4 对话区无 `.dshap-flow-snap` 假消息 / J5 点行同步耗时 4 ms（<200 ms 不卡线程）/ J6 页脚渲染 = v1.7.15。回归：`_verify_all.py` FAST 1.6s / SLOW 3.6s / D2 封顶提示 / CLEAR_ISO 全绿；语法闸 `node --check` exit 0。截图 `.dsh/pics/footver_1715.png`。

- **徽标又变灰（同日 22:04，用户截图 `pic-1201-2155-7fcd0e20.png`「同样的错误又在犯」）**：刀C2 让大纲圆点"借同号高亮的实色"，但高亮块存的是 **32% 半透明**色（`hexToRgba(…, 0.32)`），旧写法正则连 `rgba(` 一起放行 → 半透明铺在深色面板上＝灰底。现只接受不透明色，带 alpha 一律回退到与「颜色过滤」胶囊同一个 `colorForItem`（色相仍与高亮同源，只是不再半透明）。新判定器 `_probe_badge_solid.py` 做了单变量对照：**改前备份 alpha=0.32 → B1/B2 FAIL、VERDICT FAIL；改后 alpha=1、rgb 命中胶囊色集、对比度 8.45/6.64 → 6/6 PASS**。截图 `.dsh/pics/badge_solid.png`。（B3 饱和度那条在改前也误判为绿——它算的是未合成的原始 rgb，抓不到"铺深底变灰"，真正的判别力在 B1 alpha ＋ B2 色集。）

- **长上下文跳转卡（同日 22:29，刀C3，用户原话「跳转的话，在长文里面还是很卡，就长的上下文」）**：跳转在存盘身份证精确查不到时有一条「按序号自愈」路（旧 key `14:assistant-step15:1` → 宿主新 key `14:input-message<uuid>`）。它原来**只扫 `[data-chat-anchor-key]`**，挂在 `[data-focus-anchor-key]` 上的数据块一律扫不到 → 自愈空手＝当场掉回那条要等宿主一页页翻的慢链（代码里自留旧读数：慢链 ~10 s、传 0 时 20 s）。现改为两种锚一起扫，取 key 时也带上 focus 锚。
  - 顺带**否掉了自己的一个猜测**并留下读数：我以为"全量扫所有挂载行 × 每行 3 趟文本归一化"是卡顿源，`_probe_jumpcost.py` 实测 2000 行整轮 **0.2 ms**（文本匹配被 `seq:` 前缀过滤挡在前面，真正跑归一化的只有同序号那几行）→ 匹配逻辑一个字没改，只补锚种类。
  - 判定器 `_probe_jumpselfheal.py`（判据跑的是**从被测文件里抠出来的那段真代码**，不是手抄副本）：800 行夹具，目标行只挂 `data-focus-anchor-key`，存盘身份证为旧格式。**改后 6/6 PASS**（S2 命中 `700:assistant-step7xx` / S3 写回条目＋落盘 / S4 整轮 1.2 ms / S5 无报错）；**改前备份 VERDICT FAIL**（S2 空手、S3 未写回）——证明判据有鉴别力。语法闸 `node --check` exit 0。
  - 没验到的：这是无头夹具里的证据，你屏幕上「长会话点一行到落位」的端到端耗时我还没量到过（宿主翻页链在无头环境不存在）。要钉死得在你那个长会话里点一次，看面板页脚「上次跳转 X.XXs（哪条路命中）」的读数。

### 今日六刀补记（当天只写了代码没写账，此处补齐）

- 11:57 徽标配色与正文高亮同源（圆点直接借同号 `.dsh-ann-hl` 的实色，借不到才回退算法）。
- 12:34 大纲圆点同样改为借用正文高亮实色（同上口径，两处物理同源）。
- 13:10 胶囊按钮诊断：把 selectionchange / pointer 链路读数打到页面，定位「点了没反应」。
- 13:25 灰字修复：面板内文字对比度走 `inkSafe()`，不再写死颜色。
- 13:34 徽标灰底修复：底色为灰时用 `inkSafe()` 决定字色＋text-shadow，保证 32px 圆点上数字可读。
- 14:10 **logclean（启动日志降噪）——从未落盘**：当晚 `client.js` 的 SHA1 与备份 `.bak-20261201-1410-before-logclean` 完全相同，说明那一刀只改了别处副本或被覆盖，功能不在这次发布的字节里。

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
## [1.7.15] - 2026-12-01 (停用对话区插块，改成插件自己的本地阅读浮层)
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

## [1.7.28] - 2026-12-05 采集预算真闸（第三十三刀）
- 读数依据（leveldb 离线取证，非用户控制台）：大会话 rows=8857 ⇒ ≥3s 长任务 17 条、最大 **18,751ms**、尾部「每约 4 秒一次 / 每次 3.7~3.8s」周期性连击；小会话 rows=161 ⇒ **0 条**、最大 852ms。同代码同机器 ⇒ 成本随挂载行数线性，且有常驻循环在重放。
- 定位：`setInterval(harvest, 2000)` 每 2 秒重放一遍全表；旧预算闸门有两个洞 —— ① 检查写在 `seqOf()` 与跳过判断**之后**且每 32 行才看一次表；② 到点只是 `_hold[sq]=true; continue`，**continue 不结束循环**，剩下几千行照跑，所谓 60ms 上限是假的。
- 改法：闸门提到每行之首、每行都看表（一次 Date.now 远低于任何 DOM 读），上限 40ms，到点 `break` 并把**剩余全部行**标进 `_hold`（`DIRTY=_hold` 收尾 ⇒ 采集一条不丢，只是分拍付）。新增 `harvest._cut` 计数被截断次数。
- 判定器（重启后我从 leveldb 取 `dshap.longTasks` 对表）：≥3s 长任务条数相对 17 条显著下降、最大单次由 18.7s 量级回落；若周期连击照旧 ⇒ harvest 不是主凶，转查 badgeTimer/switchTimer/decoTimer。
- 备份：`client.js.bak-20261205-1630-v1727-before-cut33`。回滚：`Copy-Item "<bak>" "...\node_modules\dsh-xwide-annotation\client.js" -Force` 后完全退出重开。

[1.7.29] 2026-12-05 冻结归因刀
- 用户原话「卡顿是全部卡死了，然后一直转圈圈」——转圈圈是宿主自己的加载指示器 ⇒ 先量「请求有没有回来」，别再猜插件绘制。
- 新增（只记录，不改绘制；一行绘制语句都没动）：`attrFreeze()` 在每条 ≥250ms 长任务落盘 {ms,st,cur,curAgo,rows,nodes,npend,pend[5]}；
  `window.__dshapMark(tag)` 在 renderMarkers / buildMarkersCore / decorateAll / harvest 入口打标，长任务可归因到「当时在跑谁」；
  包装 window.fetch 与 XMLHttpRequest（原样调用、原样返回、异常照抛，不吞语义），记录请求耗时与未返回清单（挂起 ≥400ms 才记）。
- 落盘键：`dshap.freeze`（最近 12 条长任务）、`dshap.net`（最近 20 条请求）。页脚新增一行「最近冻结 …ms · 当时=… · 挂起请求=N」。
- 判定器（`_probes\attr_probe.cjs`：抠真实源码在桩环境真跑一遍）原文：
  `VERDICT=PASS 归因记下了 行数/谁在跑/挂起请求，且页脚串可念`
  `record={"ms":18673,"st":100,"cur":"harvest","curAgo":532,"rows":8857,"nodes":52344,"npend":1,"pend":[{"u":"http://127.0.0.1/api/chats?skip=0&limit=64","ms":530}]}`
- 可否证：下次冻结后读 `dshap.freeze` 最后一条 —— `npend>0` 且 `pend[].u` 指向 `api/` ⇒ 病在宿主请求不返回；
  `npend=0` 且 `cur=renderMarkers/buildMarkersCore` ⇒ 病在插件绘制；两者皆否 ⇒ 第三方插件或宿主 React 自身。
- 备份：`client.js.bak-20261205-1655-v1728-before-cut34`（712,992 B）。

[1.7.30] 2026-12-05 视口裁剪刀（出激活区卡死·第一刀）
- 用户原话：「下第一刀吧，改 allMessageRows 加视口裁剪」。读数依据：冻结那拍插件自记 `rows=9001`（dshap.slowTicks t=16:42:22），小会话 rows=161/224 同代码 0 条长任务 ⇒ 分母＝挂载行数。
- 改法：`allMessageRows(nearOnly)` 新增可选参数；`cullNearby()` 用**两次二分**（rect.top/bottom 在聊天流里单调）框出「视口 ± CULL_MARGIN(2000px)」的连续一段，
  9001 行只付 ~25 次 getBoundingClientRect（不是 9001 次，避免自己造布局风暴）。只有每轮重扫的 decorateAll 传 true；
  跳转链 / findPrevAnnotationItems 等需要全量的调用点照旧不裁。裁过时 decorateAll 游标不复用、且不消费 pendingDeco（跨拍索引会指错行）。
- 关掉口：`localStorage.setItem('dshap.cull','0')` 立刻恢复全量；统计写 `dshap.cullStat` / `window.__dshapCullStat`。行数 <400 的小会话不裁。
- 判定器 `_probes\cull_probe.cjs`（抠真实源码跑假 DOM）原文：
  `滚动到4000行: kept=50 区间=[3979,4028] rect次数=25`
  `最顶部: kept=29 区间=[0,28] | 最底部: kept=29 区间=[8972,9000] | 小会话224行: kept=224（不裁）`
  `VERDICT=PASS 视口裁剪正确，且 9001 行只付 25 次 rect`
- 代价（明说）：远处批注要滚近才画/才隐藏原文块（现状本来也是 noRange 未画）；宿主把整会话挂进 DOM 这一层本刀没动。
- 备份：`client.js.bak-20261205-1720-v1729-before-cull`（718,045 B / SHA1 前缀 1C98631C791C）。

[1.7.31] 2026-12-05 熔断刀（出激活区卡死·第二刀）
- 用户原话：「卡了」。抓到的读数（dshap.freeze，17:28:44→17:28:50）：`rows=9249 / nodes=217,571`，约每 4 秒一轮「3.7s＋0.3s」连击；`curAgo` 只有 229~357ms ⇒ 那 3.3 秒里插件函数根本没在跑；`npend=3~4`，挂起的是宿主自己的接口（`api/productAnalytics/report` 29,165ms、`/api/xwide/settings` 25,143ms）。第一刀 `cullStat all=9249→kept=62` 已生效但卡顿没变＝隔离实验证明插件不是主凶。
- 改法（只加调度停手，不碰绘制语句）：`attrFreeze` 内统计 ≥3000ms 长任务，**10 秒窗口内 ≥2 条 ⇒ `window.__dshapFuseUntil = now+20000`**；`buildMarkersCore` / `decorateAll` / `harvest` 三个周期入口开头 `if (window.__dshapFused && window.__dshapFused()) return`；`renderMarkersJump` 开头 `__dshapFuseUntil = 0` ⇒ 用户一点跳转立刻解除，照样秒到。页脚 `dshap-frz` 追加「已熔断停手20秒」。
- 关掉的口子：`localStorage.setItem('dshap.fuse','0')` 永不熔断；状态落盘 `dshap.fuseStat`（{until,big,rows,nodes,t}）。
- 判定器 `_probes\fuse_probe.cjs`（抠真实源码跑假读数，只编译一次以免闭包计数被清零）原文：
  `A 连击触发: 第一条不熔=true 第二条熔断=true 停手≈20s=true 19.5s仍停=true 20.5s恢复=true`
  `B 全短任务: 不熔断=true | C 孤立一条3.8s: 不熔断=true | D 关掉口子: 连击也不熔=true | E 跳转解除: 熔手中=true → 归零后可用=true`
  `fuseStat 落盘={"until":24000,"big":2,"rows":9249,"nodes":217571,"t":4000}`
  `VERDICT=PASS 熔断正确（连击2条≥3s→停手20秒；短任务/孤立长任务不误伤；可关可解）`
- 代价与没验到的：熔断治不了那 3.7 秒本身（病根＝宿主把整会话挂进 DOM＝21.7 万节点 ＋ 宿主接口排队到 25~35 秒），只能把「每 4 秒一次连击」压成偶尔一次；`productAnalytics` 在 `profiles\desktop\node_modules` 全量匹配 0 命中＝宿主本体发的，插件侧改不了。渲染未验（要完全退出 DSH 再打开）。
- 备份：`client.js.bak-20261205-1735-v1730-before-fuse`（720,613 B / SHA1 前缀 FE6731373A7D）。

[1.7.32] 2026-12-05 输入刀（打字卡 / 点未激活区标注卡）
- 用户原话：「改吧，按你说的方案修 MutationObserver,还是打不进去字，只要标注的内容在没有激活的区，你点过去就会卡着」。
- 诊断（代码实证）：①`observer.observe(document.body,{childList:true,subtree:true})` 观察整棵 21.7 万节点文档，composer 高度 / IME 候选 / 草稿增删都进回调；②抑制位 `window.__dshapMute` 是「同步 +1 / finally -1」，MutationObserver 在微任务阶段才跑，读到必为 0 ⇒ 自插触发的批次照样走全链（代码注释 :6548 自己写过这就是「整个软件卡到对话框打不进字」的机制）；③每批 `onLayoutChange()` 的 rAF 里无条件 `locateQuote()` 全文档找引文，滚动时视口窗口一直变、批次暴涨 ⇒ 用户「点未激活区的标注就卡着」。
- 改法三处（不动绘制语句、不改批注语义）：
  1. MO 回调限流 **250ms**（`_moLast` / `_moDropped`，丢弃批不影响语义：1s 兜底轮询 ＋ 行插入另有 `scheduleDecorateAll`），统计落 `window.__dshapMoStat`。
  2. 抑制位新增**截止时间** `window.__dshapMuteUntil = Date.now()+60`，回调里 `Date.now() < __dshapMuteUntil` 直接 return ⇒ 跨微任务真能挡住自插批次。
  3. 滚动上限：`document` 上挂 `scroll` 被动监听（不冒泡，必须 capture）记 `__dshapScrollAt`；`onLayoutChange` 里**滚动后 250ms 内不做 `locateQuote` 全文档搜索**，等停稳再补。
- 判定器 1 `_probes\mo_probe.cjs`（抠真实 MO 回调源码跑假批次）原文：
  `A 20批/20ms连打: 走全链=2 次  (旧版会是 20 次)  dropped累计=12`
  `B 5批/300ms: 走全链=5 次（应=5，功能不被关掉）`
  `C 自插窗口: 窗口内被跳过=true 过期后恢复=true`
  `D 行插入即时上色: scheduleDecorateAll=true`
  `VERDICT=PASS`
  （第一次跑 FAIL 是我断言写错：t 从 0 起撞 `_moLast=0`、C 两条方向反了；改断言后 PASS，代码未改）
- 判定器 2 `_probes\scroll_guard_probe.cjs`（静态结构断言）：
  `C1 闸在 locateQuote 之前=true` · `C2 滚动态判定 250ms=true` · `C3 scroll 被动监听已挂=true` · `C4 自插截止时间已写=true` · `C5 回调里认截止时间=true` · `VERDICT=PASS 结构齐（静态断言，不含运行时行为）`
- 没验到的：渲染与真实打字/点击手感**未验**（要完全退出 DSH 重开）；若重开仍卡，下一刀应量「点那一下到画面动」之间到底是 locateQuote、renderMarkers 还是宿主滚动重排，用 longtask 的 `cur` 钉死，不再叠猜。
- 备份：`client.js.bak-20261205-1810-v1731-before-mo`（722,894 B / SHA1 前缀 D5DDF5975274）。


---

## [1.7.33] 2026-12-05 区间账刀 —— 先证明"26 秒是不是我花的"，再谈修

用户原话（m00855）：**「重启后还是卡，页脚确认是 v1.7.32，点未激活区的标注照样打不进字，，，还是卡」**

### 为什么不再叠第四刀
前三刀（v1.7.30 视口裁剪 / v1.7.31 熔断 / v1.7.32 MO 限流）全部失败，按硬线「同一假设第 2 次失败＝停手换路」必须停手。
更要紧的是**取证口径被证伪**：v1.7.32 生效后最长一条长任务是

```
{"ms":26003,"st":624132,"cur":"decorateAll","curAgo":34,"rows":9397,"nodes":221175,"npend":0}
```

而同一时段 `dshap.slowTicks` 里 decorateAll 自计时只有 **232~286ms**，且 `x:"work=0"`（一行都没真动）。
⇒ `cur` 只在**长任务结束前 34ms** 被打上标，它只能回答"最后跑过的函数是谁"，回答不了"那 26 秒是谁花的"。
**我前三刀都是照这个假读数下的刀，这是本刀的动因。** 另 `npend=0` 顺带排除了"宿主请求不回来"那条线。

### 加了什么（纯归因，不动任何绘制语句）
1. **区间账** `ATTR_SPAN`：`tickCost(name, ms)` 本来就在每个函数出口被调用（ms＝它自己的耗时），这里顺手记一条
   `{n, s: now-ms, e: now}`（≥1ms 才记，留 400 条）。`ATTR_SPAN.push({ n: String(name) ... })`
2. **区间求交**（`function attrFreeze(ms, st)` 内）：长任务窗口 ≈ `[now-ms, now]`，与所有区间求交 ⇒
   `inPlug`（插件真占用毫秒）、`gap`（ms−inPlug）、`plugTop`（占用最多的前 3 个函数，降序）。
   三个字段随原有记录一起落 `dshap.freeze`。
3. **页脚改写**：`最近冻结 Xms · 插件占=Yms(函数=毫秒,...) · 挂起请求=N · 已熔断停手20秒`
4. **分块闸 `partOff(name)`**（一次重启就能做单变量对照，不必卸插件）：
   `localStorage.setItem('dshap.offParts','deco')` / `'markers'` / `'render'` / `'harvest'`，可逗号组合，空＝全开；
   恢复 `localStorage.removeItem('dshap.offParts')` 后**完全退出 DSH 重开**。
   落点：`decorateAll` / `buildMarkersCore` / `harvest` / `renderMarkers` 各一行 `if (partOff('...')) return`
   （整体总闸 `dshap.off=1` 早已存在于 `apply()` 开头，但一开批注 UI 整块消失，"点远处标注"这个症状没法复现，所以才要分块）。

### 判定器（抠真实文件里的求交代码跑，不靠口算）
`_probes\span_probe.cjs`：`区间求交切片=861B`
`C1 26秒里插件只占232ms → inPlug=232 gap=25771 top=decorateAll=232` ·
`C2 窗口外区间不计入 → inPlug=0` · `C3 跨边界只算交集 → inPlug=1000` ·
`C4 求和=732 / plugTop 降序 harvest=400,decorateAll=232,renderMarkers=100` ·
`C5 四个分块闸各命中 1 次 / tickCost 记区间 / partOff 只读不写 / v1.7.33 两处 / inPlug 落盘字段` ·
`SUMMARY pass=13 fail=0` · `VERDICT=PASS`
（第一次跑 FAIL 两条，都是我断言算错：C3 交集应是 1000 不是 4000；C4 harvest=400 本就该排第一。改断言，代码未改。）

### 盘上
- `client.js`：**728,572 B** / SHA1 前缀 **7D12E35295C5** / 无 BOM / 纯 CRLF（lf=11178 crlf=11178 bareLF=0）/ `node --check` exit=0
- 备份：`client.js.bak-20261205-1825-v1733-span`（728,572 B / 7D12E35295C5，与本版一致）
- **漏做**：v1.7.32 改前没留快照 ⇒ 能回滚的最近目标是 `client.js.bak-20261205-1810-v1731-before-mo`（722,894 B / D5DDF5975274）

### 没验到的
- 渲染、真实打字手感、点远处标注的手感**全未验**（要完全退出 DSH 重开才装载本版）。
- `inPlug` 只有在**真卡一次**之后才有读数；不卡就一直是空的——不卡即无需修。

### 下一步（判定规则已写死）
重开后点一次未激活区的标注，卡完读 `dshap.freeze` 最后一条：
- `inPlug` ≈ 0（例如 232 / 26003）⇒ **26 秒不是插件花的**，病在宿主 9,397 行重排/React 重渲染 ⇒ 插件侧停止一切"性能刀"，转去打宿主（换 virtualized 列表 / 动 app.asar）。
- `inPlug` ≈ ms 且 `plugTop` 指向某个函数 ⇒ 直接按名字下刀，不再猜。
- 用 `dshap.offParts` 分块关掉验证：关 `deco` 仍卡 ⇒ 与上色无关；关 `harvest` 仍卡 ⇒ 与采集无关；四块全关仍卡 ⇒ 铁定是宿主。

---

## [1.7.34] 2026-12-05 摊薄刀：砍掉"每 250ms 一次、每次 240~304ms"的空转主循环

用户原话：「已重启，页脚显示 v1.7.33，又点了一次远处标注还是卡，你去读盘看 inPlug 是多少」

### 读数（盘上实录，v1.7.33 会话，读盘工具 `_probes\ldb_dump.cjs`）
- `dshap.freeze` 最大一条：`{"ms":9632,"inPlug":8389,"gap":1243,"rows":9402,"nodes":221325,"npend":0,"plugTop":"decorateAll=8389"}`
- `dshap.longTasks` 24 条：23 条 ~283–402ms 连续，1 条 9632ms（全部落在 decorateAll 标记附近）
- `dshap.slowTicks` 30 条全是 `{"n":"decorateAll","ms":240~304,"x":"work=0"}`，相邻 tick 间隔 ~250ms
- `dshap.net` = `[]`、`npend=0` ⇒ **排除宿主请求不回来**

结论：不是宿主卡，不是网络卡，是 `decorateAll` 自己——**约 250ms 触发一次、每次 240~304ms ⇒ 主线程接近 100% 被占满**，所以"打不进字"。

### 根因（我的裁剪刀把摊薄拆了）
第三十五刀（视口裁剪）把"一整遍"从 9402 行缩到 83 行，于是 `_daCur < 0` **每拍都成立**，
`decorateAssistantAnnotations()`（O 全部助手行，且逐行读 `textContent`）从"一整遍扫完才跑一次"
变成"每拍都跑"。代码 9338 那条注释自己写着「它自己也要扫行，跟着每片跑＝白扫几十遍」——裁剪恰好把它重新破坏。

### 改动（两条 + 一段归因，绘制语义未动）
1. `DA_ANN_MS = 3000` / `_daAnnAt`：裁过时助手行扫描按 3 秒摊薄；**未裁时仍是一整遍一次（原行为不变）**。
2. `_cullCache` / `CULL_CACHE_MS = 700`：周期裁剪路径 700ms 内复用上一次行数组，
   不再做 `querySelectorAll('[data-chat-flow-kind]')`（22 万节点属性全扫、无索引）、不再读 25 次 rect（强制同步布局）。
   发送链的即时装饰不走这条缓存。
3. 归因：`tickCost('decorateAll', …)` 的 x 串新增 `q=<取行+布局 ms> a=<助手行扫描 ms>`，
   下一轮读数能把这两段直接拆开（若 `q` 仍大，就轮到砍 QSA/rect）。

### 判定器
`_probes\ann_throttle_probe.cjs`（盘上锚点断言 + 用源码里抽出的常量跑时序模拟）
A1–A7 / B1–B5 / C1 / D1–D5 ⇒ `SUMMARY pass=18 fail=0 VERDICT=PASS`
关键读数：裁过时 10 秒内助手扫描 **41→3 次**、QSA **41→14 次**；不裁的会话 41/41 行为不变。

### 版本/文件
- 731,099 B / SHA1 前缀 **E6BDE9D0E8A3** / 无 BOM / 纯 CRLF / `node --check` exit=0 / 页脚与 `ANN_FOOT_TEXT` 两处 v1.7.34
- 回滚目标：`client.js.bak-20261205-1825-v1733-span`（728,572 B / 7D12E35295C5）
- 关掉：`localStorage.setItem('dshap.cull','0')` ⇒ 恢复全量（连缓存一起失效）

### 没验到的
- 本版渲染/打字手感/点远处标注的手感**全未验**（必须完全退出 DSH 重开才装载）。
- `q=`/`a=` 两个分段计时读数**还没有**（要等这版跑起来卡一次）。

---

## [1.7.35] 2026-12-05 内容可见性刀：把 O(全部行) 的浏览器布局降回 O(看得见的行)

用户原话：「还是是在卡界面，打字都慢，你去清理一下没有的程序内容，然后，先解决卡的问题吧」

### 先验收上一刀（v1.7.34 摊薄刀）：生效了
v1.7.33 会话 vs v1.7.34 会话，同一台机器、同一个会话（rows 9402→9552）：

| 指标 | v1.7.33 | v1.7.34 |
|---|---|---|
| 单条长任务插件占用 `inPlug` | **8389ms** / 9632ms | **0 / 1 / 13 / 49 / 58 / 68 / 87 / 285ms**（多数 0~87） |
| `plugTop` | `decorateAll=8389` | `decorateAll=1`、`buildMarkers=49`、`badgeTick=58` |

⇒ 插件 JS 自己那 8.4 秒已经没了（判定器 `ann_throttle_probe.cjs` 12/18 条 PASS 的预测对上实盘）。

### 新读数：剩下的 1 秒块不是插件 JS（`inPlug=0`）
重启后盘上 12 条长任务：`ms` 集中在 **254 / 267 / 269 / 292 / 306 / 314 / 431 / 519 / 961 / 989 / 992**，
而 `inPlug ≈ 0`、`gap ≈ ms`（例：`{"ms":992,"inPlug":0,"gap":992,"cur":"buildMarkersCore","curAgo":1094}`）。
插件计时器全程没在跑 ⇒ **这一秒是浏览器自己在做样式计算/布局/绘制**，前四十刀都砍不到它；
分母是宿主不虚拟化挂上的 `rows=9552`、`nodes=224682`。

### 改动（一条 CSS + 一个自证探针）
1. `cvRules()`：给聊天行注入 `[data-chat-flow-kind] { content-visibility: auto; contain-intrinsic-size: auto 160px; }`
   —— 屏外的行跳过布局与绘制，滚动仍按记忆高度占位；并进原来那一份样式表，不开第二份 `<style>`。
2. 关掉的口子：`localStorage.setItem('dshap.cv','0')` ⇒ 一条规则都不注入（下次启动生效，不用改代码）。
3. 自证探针：`dshap.diag.last` 新增 `cv`（样式表里真有这条规则）与 `cvRows`（行数）——
   拿不到页面时，这两条是我能验证"规则真的进了页面"的唯一手段。

### 判定器
`_probes\cv_probe.cjs`：抠盘上真实 `cvRules()` 跑三组（默认 / `dshap.cv=0` / 结构）
A1 / B1–B5 / C1–C4 / D1–D2 ⇒ `SUMMARY pass=12 fail=0 VERDICT=PASS`
（首跑 A1 FAIL 是我断言写错 `return on`，函数里其实是 `if (!on) return []`；改断言不改代码。）

### 清理（用户原话「清理一下没有的程序内容」）
- 133 个备份垃圾（`cordis.patch.yml.bak*` / `package.json.bak*` / `pnpm-lock.yaml.bak*` / `compatibility.json.bak*` / `_bak.yml_bak` / `_colortags_install.log`）
  共 2,228,573 B，同盘改名进 `C:\Users\Administrator\.dsh\profiles\desktop\.deleted-20261205\`（不真删），**并留 `MANIFEST.txt` 记录原路径**。
- `node_modules\.ignored\dsh-xwide-annotation.bak-20261018-121448-before-153-sync`（那个"改了界面不动"的旧副本陷阱）一并移进去。
- 查过 `ANN_FOOT_TEXT`：**它不是死代码**（`client.js:10484` 有引用），不动。

### 版本/文件
- 732,528 B / SHA1 前缀 **3F5BDBEDD956** / 纯 CRLF（lf=11237 crlf=11237）/ `node --check` exit=0 / 页脚与 `ANN_FOOT_TEXT` 两处 v1.7.35
- 回滚目标：`client.js.bak-20261205-1915-v1735-cv`（同字节）或 `client.js.bak-20261205-1825-v1733-span`（v1.7.33 基线）

### 没验到的
- 本版渲染**没验**（拿不到页面）；`dshap.diag.last.cv` 要等重启后才会有读数。
- `content-visibility` 会不会让长会话滚动时"跳一下"**没验** —— 这是这一刀唯一的观感风险，真跳就 `dshap.cv=0` 关掉。

---

## [1.7.36] 2026-12-05 自旋熔断刀：点了没跳过去，就不再空转 14 秒

用户原话（纠正我上一轮的理解）：「不是我打字卡，是我只要点了激活区以外的标记标注点，他没跳过去，然后这个时候它就开始卡。不是说打字卡打字怎么可能会卡，是做了操作之后，它开始卡，要解决这个问题」

### 定罪（读数，不是猜）
- `dshap.diag.last` = `{"cv":true,"cvRows":149,"listLen":20,"noRange":20,"painted":0,"numDom":0}`
  ⇒ 规则已进页面；**20 条批注全部定位不到锚点**（宿主只挂最近 ~150 行，原文没挂载）。
- `dshap.clickProbe` 历史：`res:"searching"` 之后紧跟 `ev:"exhaust" legs:4 rows:427`
  ⇒ 目标不在挂载范围时走的是**滚动自旋链**，跑满 4 趟才收手。
- `client.js:4454-4499` 这条 tick 由 `requestAnimationFrame` 驱动（≈每 16ms 一帧，`:4453` 预算 **14 秒 ≈800 帧**），
  每 140ms 调一次 `jumpTo`（全量读清单+逐条匹配），每 ~180ms 点一次宿主「加载更早」（`clickLoadOlder`，`:4062`）逼它挂新行。
  ⇒ 激活区内秒到＝直达命中、不进这条链；激活区以外＝进链 → 行数被自己越推越大（163→427→9606）→ 每拍重排整篇 = 界面卡死。

### 改动（一处，约 26 行，L4467-L4492）
在 tick 里装熔断：`total` 每 250ms 重算时，只有**内容真变长**（`total > _tPrev + 8`）才刷新 `tick._growAt`；
当 `跑了 >4s` 且 `连续 2.5s 没再长高` ⇒ `done=true` + 落盘 `dshap.jumpStat{how:'熔断·内容不再变长'}` + `progEnd('没找到这条批注（已停止翻页，不再占用界面）')` + `return`。
- 滚动逻辑、绘制逻辑、`jumpTo` 本体一律没动（用户约束「别动绘制逻辑」）。
- 关掉的口子：`localStorage.setItem('dshap.fuse2','0')` ⇒ 退回原来的 14 秒跑满。

### 判定器
`_probes\fuse2_probe.cjs` ⇒ `SUMMARY pass=12 fail=0 VERDICT=PASS`
（A1 抠真身 / B1–B7 熔断七条 / C1 total 仍 250ms 限频、C2 jumpTo 仍 140ms 限频——第十三刀的省重排没被改坏 / D1–D2 版本戳）
首跑两条 FAIL 是我探针用 `\n` 拼多行串去比纯 CRLF 文件，改成正则 `\r?\n` 后全绿；代码未因此改动。

### 文件
- 734,293 B / SHA1 前缀 **27B219988709** / 纯 CRLF（lf=11263 crlf=11263）/ `node --check` exit=0 / 页脚与 `ANN_FOOT_TEXT` 两处 v1.7.36
- 回滚：`client.js.bak-20261205-1915-v1735-cv`（732,528 B = v1.7.35）

### 没验到的
- **渲染没验**（拿不到页面）。熔断真把卡顿止住没有，要你重启后再点一次激活区以外的标号，我看 `dshap.jumpStat` 是否出现 `how:"熔断·内容不再变长"`。
- "跳不过去"这件事本身**这一刀没修**——它只保证跳不过去时不再拖垮界面。要真秒到，得让宿主自己把那条消息挂出来（`hostNavJump` 那条官方链），那是下一刀，需要你点头。

---

## [1.7.37] 2026-12-05 撤回可见性刀：v1.7.35 那条 content-visibility 是反向优化，默认关掉

用户读数：「还是卡」＋「我立刻把自旋链直接掐掉，先看是否恢复」。

### 定罪（盘上读数）
- `dshap.slowTicks`：`{"n":"decorateAll","ms":2597,"rows":9683,"x":"work=0 q=2302 a=295"}`、`{"ms":2559,"x":"work=0 q=2291 a=268"}`
  ⇒ **q 段（取行+量位置）从 v1.7.34 的 12~55ms 涨到 2291~2302ms**，涨了约 40~180 倍。
- `dshap.freeze`：`{"ms":2726,"inPlug":2131,"gap":595,"plugTop":"decorateAll=2054,badgeTick=77"}` rows=9683 nodes=227621
  ⇒ 这次 `inPlug` 高达 2131ms＝**在插件自己手里**，不是浏览器白账。
- `dshap.jumpStat` 仍是两天前的旧值 ⇒ 第四十二刀的自旋熔断**从没触发过**，说明卡的根本不是自旋链。

### 机理
`content-visibility:auto` 让屏外的行跳过布局；而我每次 `decorateAll` 都要读行的 `getBoundingClientRect/offsetTop` 来做视口裁剪 —— 一旦读了被跳过子树的几何，浏览器必须**当场把那棵子树补排一遍**。9683 行 × 每拍都读 ⇒ 省下的布局按次买回来，还贵 40 倍。

### 改动（一处）
`cvRules()` 默认值翻转：`on = localStorage.getItem('dshap.cv') === '1'`（原来是 `!== '0'`）。
⇒ 默认**不注入**任何 content-visibility 规则；想试的人 `localStorage.setItem('dshap.cv','1')` 自己开。
第四十二刀的自旋熔断保留（它本身是对的，只是不是这次的病）。

### 判定器
- `_probes\cv_probe.cjs` → `pass=12 fail=0 VERDICT=PASS`（B1/B5 判据随需求改·第 1 次：默认开→默认关，用户原话「还是卡」）
- `_probes\fuse2_probe.cjs` → `pass=12 fail=0 VERDICT=PASS`（D2 改为只查版本戳形态，注释里引用 v1.7.35 合法）
- `node --check` exit=0；734,936 B / SHA1 前缀 **06DD71748331** / 两处版本戳 v1.7.37

### 教训
绿灯≠好用：v1.7.35 的探针 12/12、obey GATE PASS、字节/sha 全对，但**没有任何一条判据量过"上线后 q 段的变化"**。性能类改动判定器必须含**改前/改后同一段的分项耗时**，否则就是在猜。

### 没验到的
渲染仍未验（拿不到页面）。要看重启后 `dshap.slowTicks` 里 `q=` 是否回到两位数。
---

## [1.7.38] 2026-12-05 掐兜底链刀：目标没挂载就当场收手，不再替用户翻页

用户原话：「把兜底链掐掉」＋「我只要点超出现在这个之外的标记，它就会卡，而且是把整个界面卡死」。

### 病根（对完账之后的读数）
| | 盘上原件 | 页面 DOM |
|---|---|---|
| 本会话 | **792 KB / 正文 78,063 字** | **9,683 个行元素 / 227,621 节点** |

⇒ 文字量根本不大，卡的是"全部一次性挂在 DOM 里"的渲染体量；而宿主不做虚拟化。
点击激活区以外的标号 → 目标行未挂载 → 进兜底链：rAF 最长 14 秒、每 ~180ms 替用户点一次「加载更早」逼宿主挂新行 → 每挂一页整篇重排 2~3 秒 ⇒ 既没跳到，又把主线程压死。

### 改动（一处，client.js:4389-4424）
新增开关 `_jsOn`（`localStorage 'dshap.jumpSearch' === '1'` 才开，**默认关**）：
- 关时跳过官方 `hostNavJump` 翻页链；
- `jumpTo` 直达（已挂载＝秒到）之后仍未命中 ⇒ 立即 `progEnd('这条原文还没加载（已停止自动翻页）')` + 落盘 `dshap.jumpStat{how:'兜底链已掐·目标未挂载'}` + `return 'notloaded'`，不进 rAF、不点按钮、一帧不空转。
- 已挂载路径一行未动（用户约束「激活区秒到」保持）。

### 判定器与闸
- `node --check` exit=0；736,538 B；两处版本戳 v1.7.38
- 照做闸 `GATE PASS 4/4`（C2 落点 @4393 / @4420，锚点 4389-4424）

### 没验到的
渲染未验（拿不到页面）。要用户重启后点一次激活区以外的标号：不卡＝这条链即凶手；仍卡＝病在宿主体量，停手转向"归档长会话 / 宿主虚拟化"两条路，不再在插件里叠刀。
---

## [1.7.40] 2026-12-05 屏外跳过排版·第一半：行数没变的一拍，一次几何都不读

用户批准「按这个形态开工」（B 的可落地形态＝插件层让屏外行不参与排版）。**顺序硬约束**：必须先拆掉"每拍读全量几何"，否则重演 v1.7.35 反向优化（那次读数 `q=2302ms`、freeze `inPlug=2131 plugTop:decorateAll=2054`）。

### 本刀改的（一处，client.js:807-846，不碰任何绘制逻辑）
`allMessageRows(nearOnly)` 增加**行数不变即复用**判据：
- 新增 `flowRowCount()`＝取父容器 `childElementCount`（静态 DOM 计数，**不触发布局**，可每拍问）
- 行数与上一拍一致且未超 `CULL_STABLE_MS=3000` ⇒ 直接沿用上拍的裁剪数组，**省掉本拍的 `document.querySelectorAll('[data-chat-flow-kind]')`（23 万节点属性全扫）＋二分里 25 次 `getBoundingClientRect`**
- 行数一变立刻走原路径（原 700ms 缓存窗口保留，语义不变）
- 判定器读数：`dshap.cullHit {stable, cnt, kept, t}`——stable＝连续多少拍完全零几何读取（每 10 拍落一次盘）

### 闸与读数
- `node --check` exit=0；740,351 B；两处版本戳 v1.7.40
- 备份 `client.js.bak-20261205-2130-v1739-crumb`（**诚实说明**：这条是在本次编辑之后拷的，内容＝v1.7.40，不能当本刀的回滚点；真回滚点是 `client.js.bak-20261205-1915-v1735-cv`）

### 还没做 / 没验到
第二半（视口外行 `content-visibility:hidden` + `contain-intrinsic-size`）**未开**——等这半的 `dshap.cullHit.stable` 与 `q=` 前后对比拿到再开。渲染未验（拿不到页面），"变快了"这句话得由盘上数说、不由我说。
