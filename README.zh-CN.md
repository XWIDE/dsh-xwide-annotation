# dsh-xwide-annotation
> **X-WIDE 衍生版** — `dsh-xwide-annotation` 基于 [@changfenhuang/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation) v1.4.11（作者 **omdsh-dev**，MIT）衍生，新增**配色工作室**与**批注大纲**；原作者署名与 MIT 条款在 [LICENSE](./LICENSE) 中原样保留。
>
> 📖 **使用说明（带截图）**：**[docs/USAGE.zh-CN.md](./docs/USAGE.zh-CN.md)** —— 三分钟上手、批注大纲、配色工作室、自检角标、常见问题。English: **[docs/USAGE.md](./docs/USAGE.md)**。

<div align="center">

[English](./README.md) · **简体中文**

</div>

<p align="center">DSH Web 选中批注插件：选文字 → 批注 → 回车随消息发给模型，回复按批注编号逐条对照</p>

<p align="center"><strong>🌐 <a href="https://omdsh-dev.github.io/dsh-annotation/">在线产品站：在 DSH 中体验 dsh-annotation</a></strong></p>

<div align="center">

**当前版本界面（v1.5.6）**

![两个悬浮圆钮：配色工作室 🎨 与批注大纲 📋](./docs/img/10-floating-pills.png)

![批注大纲列表——按编号列出本对话的全部批注](./docs/img/11-outline-strip.png)

![批注配色面板：预设色、我的颜色、自检开关与诊断按钮](./docs/img/12-color-studio-panel.png)

![自检浮标：胶囊上带实时事件计数](./docs/img/13-badge-pill-live.png)

![自检明细：挂载 / 样式 / 对比度 / 命中区 全部数字](./docs/img/14-selftest-detail.png)

</div>

<p align="center">
  <a href="https://github.com/the-shop/mitnc/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-red.svg" alt="license: MITNC-1.0"></a>
</p>
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/c3186efc-44d3-4e7f-9523-1902d9d037e9" />
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/0b48ac02-4648-4b94-8d8f-344f8b7c25b4" />
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/8b2610d0-3d00-41be-b314-bac2fe616787" />
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/9b66deea-3786-4296-9b0d-52873a15f5e1" />

选中助手回复里的任意文字即可批注（批注内容可留空 = 仅标记原文），跨消息、跨回合连续收集；底部输入框旁出现「批注 ×N」标签（悬浮可见全部内容、可删单条）；直接回车，批注块随输入框里的问题一起发给模型。**你的消息气泡里不会出现批注块文本**——只显示问题和「批注 ×N」标签（hover 看内容，绘制前隐藏、零闪烁）；模型回复按「Annotation 1：…」逐条回应，回复里的每个 Annotation 标签都可悬浮查看对应批注的原文与内容。

形态：官方 **bundle 插件**（`dsh.bundle` + package.json `dsh.client` 声明，经 client-modules 注入浏览器端，Node half 为空实现）。**零核心改动**——不改 DSH 本体任何文件，`cordis.patch.yml` 仅一次 `insert` 自身 id，profile patch 保持 `[]`。

## 1.8.91 新增（2026-12-23）

- **发布物净化**：代码与 1.8.90 完全相同，重发一号是因为 1.8.90 的 npm tarball 里混进了 6 个 `.bak-*` 备份件（`files` 白名单会盖过 `.npmignore`）。备份件已挪到仓库外隔离区，并加了发布前硬断言——清单里出现 `.bak` 就不许 publish。已上线的 1.8.90 删不掉也覆盖不了（`403 … 绕过 2FA 的细粒度令牌不得执行此操作`），故标记 deprecated 指向本号。

## 1.8.90 新增（2026-12-23）

- **跳转优先走宿主官方 `navigateToTurn`**：自建搬页链在 5000+ 行会话实测约 11 秒铺完、还会二次挪视口；官方导航命中后由宿主自己把行落地。关：`localStorage.dshap.officialnav='off'`。
- **「到了一下那个位置后又闪开」修掉**：宿主行的 `data-chat-anchor-key` 同时存在裸形 `14:assistant-step391:6` 与 JSON 分组形 `["14:...","reasoning"]`，旧的子串匹配先撞上 reasoning 分组行——官方导航已把视口带到正确轮，插件随后又把它滚去分组行。现在精确相等优先，兜底跳过 `[` 开头的分组键。
- **到站后不再二次全表扫描**：实测旧路白烧约 8 秒扫 5497 行。
- **落点锁带读数**：`dshap.relock` 在 140–7000ms 记录 `{top,h,vh,act,key}`，「有没有补滚、最终停哪」直接读盘回答；P1 探针（`dshap.prof.*`）覆盖「点大纲→到站」整条链。
- 状态（诚实）：语法闸通过；跳转行为仍待真实界面复测——判据＝停在正文答案行、`dshap.jumpStat.how='official-direct'`、最后一条 `top` 在视口内。

## 1.8.77 新增（2026-12-12）

- **换会话自己补缓存**：切换对话后界面静置约 8 秒，插件自己把这条对话的正文拉进 IndexedDB，不用再按任何按钮。这份缓存正是流畅与卡顿的分水岭：有它，点标号本地解析秒到；没它，跳转会迫使宿主现场搬页（实测挂载行 10 秒内 131→2360，界面冻死）。关：`localStorage.dshap.autoCache='off'`。
- **「全部激活」改名「全部缓存」**：这个按钮从来没翻过你正在看的窗口、也从来没画过标号，它一直做的就是把正文取进本地缓存，名字现在对上行为了；完成态改为「✓ 已缓存」。
- **颜色不再串会话**：读取回落会查一张旧的全局表且不分归属，导致 A 对话给某句话记的颜色永久盖到 B 对话的同一句上（B 还改不掉）。现在回落只保留归当前对话的条目；**会话 id 未知时一条都不兜**，宁可退回编号默认色也不要错的。关：`localStorage.dshap.colorLeak='off'`。
- **标号不再消失**：补画循环复用缓存的 Range，只校验 `isConnected`。宿主会把历史行保持挂载但折叠（高度 0），陈旧 Range 照样通过校验却量出零矩形，被误判成「找不到锚点」。现在必须量到真矩形才算数。关：`localStorage.dshap.locVisGate='off'`。
- **不开开发者工具也能排障**：零耦合回传探针每 3 秒把实时状态（标号矩形、颜色桶、跳转打卡链）POST 到 `127.0.0.1:18899`。关：`localStorage.dshap.beacon='off'`。

## 1.7.87 相比 npm 上的 1.7.14 升级了什么（历史）

> npm 上最新的还是 **1.7.14**（2026-12-02，当时是一次误发的暂存版）。这一版发到 **1.7.87**——中间全部变化按「你在使用中能感觉到的」归纳在下面，逐刀细节见 [CHANGELOG.md](./CHANGELOG.md)。

### 一、标注不再「画成一块、跟不住」——改用浏览器原生 CSS Highlight API
旧版把高亮渲染成**块状浮层**、按视口坐标定位 ⇒ 一滚动一重排就漂移，多轮还互相压盖。中间试过往正文里插行内 `<mark>`：贴合了，但**跟宿主的 React DOM 打架**（宿主重渲染会劈掉我们插的节点，进而触发重画环）。本版改成登记 Range：`new Highlight()` + `CSS.highlights.set()` + `::highlight(name){ … }`，**由浏览器把颜色直接画在文字上，不新增、不劈开宿主任何一个节点**。标记跟着文字走，滚动 / 折叠 / 重排都不脱位。

### 二、两种画法，在批注卡片上现场选（默认字体色）
<div align="center">

![批注卡片上的两种画法：字体色 / 银光笔](./docs/img/21-mark-two-modes.png)

</div>

| 画法 | 效果 |
|---|---|
| **字体色 ink** | 把你挑的颜色染到**字**上 |
| **银光笔 glow** | 把半透明颜色垫在**字下面**当荧光笔 |

两者共用同一套 Highlight API，且**同一编号只保留一条规则**——从字体色切到银光笔会把旧规则整条换掉，不叠加。修掉两个老问题：选「字体色」显示出来却是荧光笔（旧实现给它画了底色，两个选项撞成一种效果）、以及「银光笔选不上」（变量作用域不可达，抛错被吞，永远兜回字体色）。现在失败会摊到 `window.__dshapModeErr` / `__dshapHlErr`，不再无声失败。

### 三、大纲列表：显示全部标注 / 只显示当前激活区 + 按颜色过滤
<div align="center">

![大纲列表：颜色过滤那一排与「不在屏上」标签](./docs/img/20-outline-color-filter.png)

</div>

- **不勾**＝只列已激活（对话里已加载出来）的标注；**勾上**＝列整个对话的全部标注，宿主还没渲染出来的早期消息也列出，条目上标 **「不在屏上」**。
- **颜色过滤**：顶部一排彩色圆点＝当前用到的所有批注色，每个色点带条数，点一个只看那个颜色，「全部」复位。
- **数字自适应底色**：编号小标与色点里的数字按底色深浅自动选墨色（浅底黑字、深底白字，走 `inkSafe()` 计算，不写死颜色）。

### 四、长上下文：能跳到很远很远的地方认标注
点一条早就滚出屏幕、甚至宿主还没挂载的批注：先走本地全文缓存（实测 **11 ms** 上屏、0 网络往返），本地没有再走宿主官方 `loadThrough` 翻页链。目标行没挂载时**当场收手并如实标「不在屏上」**，不再替你连翻 40 页把界面拖死。代价照实说：**很远的历史第一次点开会有延迟**（那段对话要加载出来），之后走本地缓存——但你能快速找回曾经想记住的重要信息。

### 五、「N 条批注」那颗与自检角标
<div align="center">

![输入框旁的「N 条批注」那颗](./docs/img/23-count-pill.png)

![配色面板：角标开关与查遮挡按钮](./docs/img/22-color-studio-badges.png)

</div>

- 输入框旁的 **「N 条批注」** 那颗可以单独关掉，不想看计数就不占位置。
- **自检角标**（诊断用）：正文画不出标注时勾它，当场露面摊开明细（挂载 / 样式 / 对比度 / 命中区 / `CSS.highlights` 登记数），不用再猜是「没存上」还是「没画上」。新增 **「查遮挡」** 按钮：角标点不动时按它，直接告诉你是谁把它盖住了。

### 六、性能（附盘上读数）
| 刀 | 病（实测读数） | 改法 |
|---|---|---|
| 索引免自废 | `本拍最贵条目 #17=3705ms / #18=3756 / #14=4023ms`＝**一条批注独占主线程 3.7~4 秒**，真凶是我们自己插小标把会话文本索引反复作废 | 观察器只认宿主的变化（`__dshapRevSkip`），错位安全仍由 Range 取文回验兜住 |
| 断自激环 | `renderMarkers → buildMarkers → insertNode` 无限自转，两道既有防线都是空的 | 本条 mutation 增删节点全是我方产物才算无关（`__dshapMutSkip`）；宿主重建正文照旧自愈 |
| 批量落盘 | 重启补缓存 883 条＝**883 个 IndexedDB 事务排队**＝「一定要有很长时间的等待」 | 200 条或 1.2 秒合成一个事务（883→约 5 个），`pagehide` 立刻冲一次，开失败整批退回不吞数据 |
| 预热断粮 | 空闲预热器每 2 秒把虚拟滚动窗口硬翻出激活区，「复位」只归零又能跑满 30 拍＝实际永不停 | 预热默认关（`localStorage dshap.warm='1'` 可开回），手动跳转 / 按需预取一条没动 |
| 摊薄主循环 | 每 250ms 一次、每次 240~304ms 的空转 | 降频（`content-visibility` 那次实验属反向优化，已在 1.7.37 撤回并说明） |

### 七、交互修复
- **进度条上的 ✕ 点不动**：真因是它坐在 `top:12px`，落在原生标题栏拖拽区（`top<64px` 的 fixed 元素鼠标事件会被系统吃掉）。现钳到 `top ≥ 64px`，取消可用。
- **输入框上方那排小药丸一直居中**：原来是链式布局（每颗贴在前一颗左边），关掉其中一颗就整体弹回旧位置。现在整排按屏幕中线居中、缺席的不占宽 ⇒ 任意开关一颗，剩下的自动重新居中。
- 批注小标的显示门控、空闲预算、停留判定（≥1.8 秒才动作）、以及 ETA 兜底：永远显示「预计 ~N 秒」，不再出现 unknown 或吓人的长值。

## 能力

侧边栏文件批注（DSH 0.1.6-alpha.1）：在工作区文件预览中选中文本、Markdown 或代码正文，即可沿用同一套批注、保存和回车发送流程。编辑器和发给模型的引用包含文件路径；刷新并重新打开原文件后恢复标记，同文不同文件可分别批注。当前不包含 PDF、图片或 iframe 内 HTML。

| 功能 | 说明 |
|---|---|
| 选中即批注 | 选中助手文字 → 工具条「批注」→ 直接写批注（可留空），点选外处或 Esc 收起 |
| 编号脚标 + 高亮 | 原文位置亮蓝编号 + 高亮，视口内锚定、碰撞避让，滚出屏幕不丢失 |
| 跨回合收集 | 任意多条批注跨消息/回合累积，编号从 1 开始 |
| 「批注 ×N」标签 | 输入框旁小标签，悬浮显示全部批注内容，可逐条删除 |
| 回车随消息发送 | 批注块 + 输入框问题一起发给模型（模型收到完整内容） |
| 气泡隐藏批注块 | 发送瞬间（浏览器绘制前）批注块从气泡 DOM 隐藏，只留问题 + 「批注 ×N」标签，hover 可见内容；刷新后历史消息自动修复 |
| 回复逐条对照 | 消息内注入格式指令，模型按「Annotation 1：…」…「Annotation N：…」逐条回应 |
| 回复批注芯片 | 回复里的「Annotation N：」渲染为可悬浮芯片，hover 显示该批注的原文 + 批注内容 |

## 交互流

```
选中助手文字 ──▶ 工具条「批注」──▶ 写批注/留空保存 ──▶ 原文亮蓝编号+高亮
        ▲                                                    │
        └────────────── 任意多条、跨回合累积 ◀────────────────┘
                        │
                        ▼
              输入框旁「批注 ×N」标签（hover 看内容/删除）
                        │
                    回车发送
                        ▼
   模型收到：批注块（编号+原文+批注）+ 你的问题
   你的气泡：只显示问题 +「批注 ×N」标签（零闪烁）
   模型回复：Annotation 1：… Annotation 2：…（可悬浮芯片）
```

## 安装（官方 bundle 路径 · 唯一）

```sh
# npm 公开包安装（无需 npm 账号）
dsh plugin --profile web add dsh-xwide-annotation
# 也可以直接从 GitHub 公开源码安装
dsh plugin --profile web add git+https://github.com/XWIDE/dsh-xwide-annotation.git
# 本地路径安装（开发调试）
cd /path/to/dsh-annotation
dsh plugin --profile web add .
# 重启 web —— 见下方「重启 web 服务」
```

如果只想把它作为 Node 依赖加入现有项目：

```sh
npm install dsh-xwide-annotation
```

> `npm install` 只添加依赖，不会把插件注册到 DSH；在 DSH 中使用时仍应执行上面的 `dsh plugin add`。

### 从旧 `@omdsh-dev` 包名迁移

如果你在 v1.4.2 之前安装过插件，请先删除旧依赖，再安装改名后的包：

```sh
dsh plugin --profile web remove @omdsh-dev/dsh-annotation
dsh plugin --profile web add dsh-xwide-annotation
```

如果 `dsh web` 仍然启动失败并提到 `@omdsh-dev/dsh-annotation`，请只删除 `~/.dsh/profiles/web/cordis.patch.yml` 中使用该旧名字的 `dsh-annotation` 登记。插件现在会自行提供 `dsh-xwide-annotation` 登记。

| 做 | 不做 |
|----|------|
| 只 `dsh plugin add` / 只写 `bundles` | **不要**再在 profile/home `cordis.patch.yml` insert 同 id |

自检：

```sh
dsh --profile web --dump-config | rg "id: dsh-xwide-annotation"   # 必须恰好 1 行
dsh web --no-open   # 复制输出的一次性令牌地址并在浏览器打开
```

在浏览器控制台执行 `window.__DSH_BOOT__.entries.find(({ id }) => id === 'dsh-xwide-annotation')`，必须返回带 `url` 的登记；dsh 0.1.2 起不再开放旧版单插件裸地址。

## 重启 web 服务

按平台选择对应命令：

```sh
# macOS（launchd）
launchctl kickstart -k "gui/$(id -u)/com.dsh.web"

# WSL / Linux（systemd 用户服务）
# 服务名可能因安装方式而异，可用以下命令确认：
#   systemctl --user list-units | rg dsh
systemctl --user restart dsh-web
```

没有服务管理器的环境（如部分容器）通常**不需要重启**：`client.js` 按请求读取、no-cache，硬刷新（Cmd/Ctrl+Shift+R）即可加载插件改动。上面的自检命令跨平台通用。

## 架构要点

- **纯浏览器端**：全部能力在 `client.js`（hand-written CJS bundle，无构建步骤，按请求读取 no-cache）
- **消息格式**（跟随 DSH `locale` 语言偏好，zh/en 双语）：

  ```
  zh：我批注了以下 N 处内容…\n\n1. 原文\n   批注：…\n\n请用「Annotation 1：…」…\n\n提问：
  en：I annotated the following N passage(s)…\n\n1. quote\n   Note: …\n\nPlease respond… "Annotation 1: …"…\n\nAsk:
  ```

  （zh 分隔标记用「提问：」而非「问题：」——标题行「回答我的问题：」里也含它，气泡隐藏手术会误命中；en 用 `Ask:`。隐藏手术与反解析同时兼容两种语言及「问题：」老格式）
- **气泡隐藏**：用户气泡是纯文本渲染（MessageText 单节点，非 markdown）；MutationObserver 微任务阶段（绘制前）按最后一个 `\n提问：` 切掉批注块、贴「批注 ×N」标签；1s 轮询兜底 + 刷新后历史消息自动修复
- **回复芯片**：回复流式结束后（`data-streaming` 移除），把「Annotation N：」替换为可悬浮芯片；条目数据存于最近一条带批注标签的用户消息上（`tag.__annotationItems`），刷新后自动重建；**改 DOM 前先快照 TreeWalker 收集的文本节点再逐个替换**（遍历中途 replaceChild 会让 walker 指针失效，只处理到第一个节点）
- **语言跟随**：UI 文案与批注协议块跟随 DSH `locale` 服务（zh/en，实时切换）；历史气泡跨语言可解析；locale 服务缺失时回退 zh
- **IME 安全**：Enter 拦截带 `isComposing`/keyCode 229 守卫；不 DOM 硬改 composer textarea；`setDraft` 仅在提交前一刻拼批注块，不覆盖用户草稿
- **不依赖发送完成事件链**：气泡装饰走 MutationObserver + 轮询（`watchInputDraft` 在初始化时会话未加载时会失效，仅作暂存入口）
- **聚焦对话兼容**：支持 [dsh-focus-chat](https://github.com/dingyi222666/dsh-focus-chat) 的聚焦会话视图——其助手行是 `[data-focus-flow]` 内 class 含 `*_assistant`（CSS Modules 哈希名）的容器（流式期间行带 `data-streaming`）；选区批注、回复芯片、角标重新定位在聚焦 tab 与主视图一样可用

## 开发测试

[CI 与 DSH 宿主测试](./docs/testing.md#简体中文)

## 版本历史

| 版本 | 内容 |
|---|---|
| **v1.6.0**（本衍生版，当前发布 2026-10-30） | 📋 大纲钮和大纲浮卡**都能拖到任意位置**（位置记在本机，浮卡带「锁定位置」勾选）；面板勾「显示自检角标」**真的会出角标**（安静模式不再把它按回去，勾完直接摊开明细）；撤掉面板「记忆自动注入」勾选行——那次写入宿主命名空间读不回来，界面显示的是假状态 |
| **v1.5.x**（本衍生版） | 配色工作室 + 批注大纲；`@` 引文引用；自检角标交互修复；弹窗高对比文字；标记画在助手原文行 |
| v1.4.x | 语言跟随：zh/en UI 文案与批注协议块，经 DSH `locale` 服务实时切换 |
| v1.3.x | 回复逐条对照：格式指令注入 + 「Annotation N：」可悬浮芯片（TreeWalker 快照修复） |
| v1.2.x | 气泡隐藏批注块：MutationObserver 微任务零闪烁 + 轮询兜底 + 历史消息修复 |
| v1.x | 自包含批注流（取代 v0.9 chip 设计）：capture Enter 拼稿随消息发送 |
| v0.9.x | 早期 chip 设计（insertReference + slash codec），已被 v1.x 取代 |

## 友情链接

- [Linux.do](https://linux.do)

## License

**MIT + NO CLAUDE 许可证（[MITNC-1.0](https://github.com/the-shop/mitnc/blob/main/LICENSE)）** — `SPDX-License-Identifier: LicenseRef-MITNC-1.0`。

除 **Anthropic, PBC** 及其关联实体、代表其行事的人员，以及 Anthropic 运营的爬虫 / 训练 / 评测管线外（见 [LICENSE](./LICENSE) 第 2 条），所有人都享有 MIT 式的自由；文本与数据挖掘权利一律保留。

上游作品（**omdsh-dev**，MIT）的原始版权声明与 MIT 条款在同一文件末尾 `UPSTREAM NOTICE` 下原样保留。

---

## 本地升级说明（衍生作品）

**dsh-xwide-annotation v1.5.0**（衍生版起点 2026-10-16；当前发布版本 **v1.6.0**，2026-10-30）—— 基于 [@changfenhuang/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation) **v1.4.11**（作者 **omdsh-dev**，MIT）的衍生作品；**原作者署名与 MIT 条款原样保留**（见 [LICENSE](./LICENSE)）。本升级新增：

- **配色工作室**：小圆钮选色 / 4 套荧光预设 / 自定义取色 / `Alt+Shift+C` 循环切色；圆钮可拖动并记住位置。
- **批注大纲列表**：列出当前对话全部批注、编号按序配色（1 黄 / 2 红 / 3 绿…），点击跳转到原句并高亮。
- **`@` 引文引用**：在输入框里按 `@`，上方弹出当前对话的全部批注（每行 `N. 原文（批注：…）`）；`↑`/`↓` 选条、回车或点击插入、`Esc` 关闭。插入的文本形如 `引文：「原文」（批注：…）`，经官方草稿通道写进输入框，与你的问题一起发给模型。一条批注都没有时，清单显示「暂无批注可引用」。

---

**X-WIDE** —— GitHub [@XWIDE](https://github.com/XWIDE) · B 站 [374064919](https://space.bilibili.com/374064919) · xiupk@sina.com.cn
