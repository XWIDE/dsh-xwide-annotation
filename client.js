// annotation-for-dsh 的浏览器端 half（client bundle）。
//
// 手写 CJS + ModuleLoader 包装（同 omdsh-dev navbar/greeter 模式，零构建
// 步骤）：纯 DOM 自渲染，无任何 @deepseek-ai 值导入（bundle purity gate 合规）；
// cordis 服务经 exports.inject 的字符串名接入（sessions / conversation /
// locale / uiSession——uiSession 用于读取「当前会话 id」：DSH 0.1.7 起
// sessions.list 快照不再带 current，见 apply 内的 readCurrentSessionId）。
//
// v1.4.x · 自包含批注流（取代 v0.9 chip 设计与 v1.0 发送面板）：
//   1. 选中助手文字 → 工具条「批注」→ 写批注（可留空 = 仅标记原文）
//   2. 保存后原文亮蓝编号 + 高亮（纯视觉，不弹窗）；跨消息/跨回合连续累积
//   3. 输入框旁「批注 ×N」标签：悬浮可见全部内容、可逐条删除
//   4. 回车发送：capture 阶段拦截 Enter（IME 守卫对齐官方 InputBar：isComposing /
//      keyCode 229 + compositionend 后短延迟 latch）→ 批注块 prepend 进草稿
//      （setDraft，不覆盖用户文字）→ composer 正常提交
//   5. 用户气泡不显示批注块：MutationObserver 微任务阶段（绘制前）按最后一个
//      「提问：」切掉批注块、贴「批注 ×N」标签（hover 可见）；1s 轮询兜底 +
//      历史消息自动修复（用户气泡是 MessageText 单文本节点，非 markdown）
//   6. 回复逐条对照：批注块末尾注入格式指令，模型按「Annotation N：…」逐条
//      回应；回复渲染完成（data-streaming 移除）后把「Annotation N：」替换为
//      可悬浮芯片（数据取最近一条带标签用户消息的 tag.__annotationItems，刷新
//      自动重建；改 DOM 前先快照 TreeWalker 收集的文本节点再逐个替换，遍历
//      中途 replaceChild 会让 walker 指针失效）
//   7. 语言跟随 DSH locale 服务（v1.4）：UI 文案与协议块 zh/en/ru 三语、实时切换，
//      隐藏手术与反解析同时兼容「提问：」/「Ask:」/「Вопрос:」与「问题：」老格式；
//      zh/en 之外的未知语言（fr、de…）走英文，绝不退回中文
//
// 消息格式（zh）：我批注了以下 N 处内容…\n\n1. 原文\n   批注：…\n\n
//           请用「Annotation 1：…」…\n\n提问：
// （en 用 I annotated the following N passage(s)… + Note: … + Ask:；
//   ru 用 Я аннотировал следующие фрагменты (N шт.)… + Примечание: … + Вопрос:，
//   但格式指令里的 «Annotation N: …» 三种语言都保留拉丁写法 —— 回复里按它做
//   芯片替换（decorateAnnotationLabels），与界面语言无关；
//   zh 分隔标记用「提问：」而非「问题：」——标题行「回答我的问题：」里也含
//   它，气泡隐藏手术会误命中）
//
// 发送清空只认 watchInputDraft 的「草稿有→空」迁移（未就绪时订阅重试补齐）；
// 气泡装饰走 MutationObserver + 轮询，只负责隐藏/贴标签，绝不清空待发送批注
// （历史消息重装饰与刚发送在 DOM 上不可区分，见 decorateAll）。
//
// 判别式与 omdsh-dev/navbar 一致：助手行 = [data-time-hover-root] 且不含
// user bubble（[class*="bubble"]）。
// focus-chat（@dingyi222666/dsh-focus-chat）兼容：其会话视图挂载在
// [data-focus-flow] 内，助手行 = class 含 "assistant" 的容器（CSS Modules
// 哈希名形如 `<hash>_assistant`，流式期间行自带 data-streaming），用户行
// 沿用 data-time-hover-root；切换视图 tab 时主视图会卸载，故行判别必须
// 同时覆盖两种视图结构（见 assistantRows / allMessageRows / assistantRowOf）。
window.__ModuleLoader__.load({
  // 必须与 package.json "name" 完全一致，否则 client-modules 报：
  // bundle loaded without registering "dsh-xwide-annotation"
  id: 'dsh-xwide-annotation',
  factory: (require) => {
    'use strict'
    var module = { exports: {} }
    var exports = module.exports

    // ===================== P1 PROFILER (2026-12-23, diagnostic only) =====================
    // 只读探针 + A/B 判定：不改任何业务分支；数据全部落 localStorage dshap.prof.*
    try { if (window.__pf && window.__pf.dispose) window.__pf.dispose() } catch (_pfd0) { }
    window.__pf = (function () {
      var LOAF_OK = false
      try { LOAF_OK = (typeof PerformanceObserver === 'function') && !!PerformanceObserver.supportedEntryTypes && PerformanceObserver.supportedEntryTypes.indexOf('long-animation-frame') >= 0 } catch (_) { LOAF_OK = false }
      function lget(k) { try { return localStorage.getItem(k) || '' } catch (_) { return '' } }
      function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim() }
      function attrsOf(el) { try { return el && el.getAttribute ? String(el.getAttribute('data-chat-anchor-key') || '') : '' } catch (_) { return '' } }
      function pushCap(arr, item, cap) { arr.push(item); while (arr.length > cap) arr.shift() }
      function findRowByKey(key) { try { if (!key) return null; var all = document.querySelectorAll('[data-chat-anchor-key]'); for (var i = 0; i < all.length; i++) { if (attrsOf(all[i]) === key) return all[i] } } catch (_) { } return null }
      function measureRow(el, qN) {
        var out = { t: Date.now(), connected: false, inView: false, top: -1, h: -1, key: '', textOk: false, chips: 0, chipsVis: 0 }
        try {
          if (!el) return out
          out.connected = el.isConnected === true
          out.key = attrsOf(el)
          var r = el.getBoundingClientRect()
          out.top = Math.round(r.top); out.h = Math.round(r.height)
          out.inView = out.connected && r.height > 0 && r.bottom > 0 && r.top < (window.innerHeight || 0)
          out.textOk = qN ? (norm(el.textContent).indexOf(qN) >= 0) : false
          var cs = el.querySelectorAll('.dsh-ann-num'); out.chips = cs.length
          for (var i = 0; i < cs.length; i++) { var c = cs[i]; var cr = c.getBoundingClientRect(); if (c.offsetParent !== null && cr.width > 0 && cr.height > 0) out.chipsVis++ }
        } catch (_) { }
        return out
      }
      var S = { armed: false, mode: '', arm: '', run: null, done: false, timers: [], obs: [], domMo: null, hbLast: 0, kdOn: false, qN: '', disarmTimer: null, t0: 0, hbStop: true, rafStop: true, rowEl: null, kd: null }
      var MODE0 = lget('dshap.prof') || 'jump'
      try {
        localStorage.setItem('dshap.prof.meta', JSON.stringify({ v: 'p1', ts: Date.now(), mode: MODE0, offParts: lget('dshap.offParts'), fuse: lget('dshap.fuse'), loafSupported: LOAF_OK, longtaskSupported: (typeof PerformanceObserver === 'function') }))
      } catch (_) { }

      function mkRun(arm) {
        return {
          v: 'p1', arm: arm,
          meta: { ts: Date.now(), offParts: lget('dshap.offParts'), fuse: lget('dshap.fuse'), loafSupported: LOAF_OK },
          g1: { t0: 0, target: 0, baseSeq0: 0, ltLeft: -1, seqGuess: 0, sk: '', text: '', settleAt: 0, rowAt: 0, splitMs: -1, tailMs: -1, rowKey: '', rowText: '', landAt: 0, landRowKey: '', landCalls: [], fastAt: 0, fastIdx: 0, fastRows: 0, fastHit: 0, rescans: [], ltExit: null, rearms: [], scrollAt: 0, landMeasure: {}, firstTickAfterSettleGap: -1 },
          g2: { paintAt: 0, q: '', samples: [], firstChipAt: 0, rowToChipMs: -1, settledToChipMs: -1, landedKeyAtChip: '' },
          g3: { longTasks: [], loaf: [], spans: {}, marks: [], ticks: [], hb: { s: 0, r: 0, gaps: [] }, buckets: [], keyLat: [], fuse: { atArm: 0, atEnd: 0 } }
        }
      }
      function clearTimers() {
        try { for (var i = 0; i < S.timers.length; i++) { clearTimeout(S.timers[i]); clearInterval(S.timers[i]) } } catch (_) { }
        S.timers = []
        S.hbStop = true; S.rafStop = true
        try { for (var j = 0; j < S.obs.length; j++) { S.obs[j].disconnect() } } catch (_) { }
        S.obs = []
        try { if (S.domMo) S.domMo.disconnect() } catch (_) { }
        S.domMo = null
        try { if (S.kd) document.removeEventListener('keydown', S.kd, true) } catch (_) { }
        S.kd = null; S.kdOn = false
        try { if (S.disarmTimer) clearTimeout(S.disarmTimer) } catch (_) { }
        S.disarmTimer = null
      }
      function bucket(b) {
        var arr = S.run.g3.buckets
        if (arr.length && arr[arr.length - 1].b === b) return arr[arr.length - 1]
        if (arr.length && arr[arr.length - 1].b > b) return arr[arr.length - 1]
        var o = { b: b, t0: b * 250, adds: 0, removes: 0, cb: 0, cbMs: 0, nodes: -1, rows: -1, anchors: -1 }
        arr.push(o); while (arr.length > 420) arr.shift()
        return o
      }
      function hbStart() {
        S.hbStop = false; S.hbLast = Date.now()
        function st() {
          if (S.hbStop || !S.armed) return
          var now = Date.now(); var gap = now - S.hbLast; S.hbLast = now
          if (S.run) { S.run.g3.hb.s++; if (gap > 40) pushCap(S.run.g3.hb.gaps, { t: now, ms: Math.round(gap), k: 's' }, 300) }
          setTimeout(st, 0)
        }
        setTimeout(st, 0)
        S.rafStop = false; var rl = 0
        function rf() {
          if (S.rafStop || !S.armed) return
          var now = Date.now(); var gap = now - (rl || now); rl = now
          if (S.run) { S.run.g3.hb.r++; if (gap > 40) pushCap(S.run.g3.hb.gaps, { t: now, ms: Math.round(gap), k: 'r' }, 300) }
          try { requestAnimationFrame(rf) } catch (_) { }
        }
        try { requestAnimationFrame(rf) } catch (_) { }
      }
      function startObs() {
        if (typeof PerformanceObserver === 'function') {
          try {
            var po = new PerformanceObserver(function (list) {
              try { if (!S.run) return; var es = list.getEntries(); var to = performance.timeOrigin || 0
                for (var i = 0; i < es.length; i++) { var e = es[i]; var d = Math.round(e.duration); if (!(d >= 20)) continue; pushCap(S.run.g3.longTasks, { st: Math.round(to + e.startTime), ms: d }, 1500) }
              } catch (_) { }
            })
            po.observe({ type: 'longtask', buffered: false }); S.obs.push(po)
          } catch (_) { }
          if (LOAF_OK) {
            try {
              var po2 = new PerformanceObserver(function (list) {
                try { if (!S.run) return; var es = list.getEntries(); var to = performance.timeOrigin || 0
                  for (var i = 0; i < es.length; i++) {
                    var e = es[i]
                    var rec = { st: Math.round(to + e.startTime), ms: Math.round(e.duration), block: Math.round(e.blockingDuration || 0), render: (e.renderStart ? Math.round(to + e.renderStart) : 0), style: (e.styleAndLayoutStart ? Math.round(to + e.styleAndLayoutStart) : 0), scripts: [] }
                    try { var sc = e.scripts || []; for (var j = 0; j < sc.length && j < 12; j++) { var s = sc[j]; rec.scripts.push({ fn: String(s.sourceFunctionName || ''), src: String(s.sourceURL || '').slice(0, 160), st: Math.round(to + (s.startTime || 0)), ms: Math.round(s.duration || 0), inv: String(s.invoker || '').slice(0, 60) }) } } catch (_) { }
                    pushCap(S.run.g3.loaf, rec, 200)
                  }
                } catch (_) { }
              })
              po2.observe({ type: 'long-animation-frame', buffered: false }); S.obs.push(po2)
            } catch (_) { }
          }
        }
        try {
          if (typeof MutationObserver !== 'undefined') {
            var root = document.querySelector('[data-chat-flow]') || document.body
            if (root) {
              S.domMo = new MutationObserver(function (ms) {
                try { if (!S.run) return; var b = bucket(Math.floor(Date.now() / 250)); var c0 = (performance.now ? performance.now() : Date.now())
                  for (var i = 0; i < ms.length; i++) { var m = ms[i]; b.adds += m.addedNodes ? m.addedNodes.length : 0; b.removes += m.removedNodes ? m.removedNodes.length : 0 }
                  b.cb++; b.cbMs += Math.round((performance.now ? performance.now() : Date.now()) - c0)
                } catch (_) { }
              })
              S.domMo.observe(root, { childList: true, subtree: true })
            }
          }
        } catch (_) { }
        S.timers.push(setInterval(function () {
          try { if (!S.run) return; var b = bucket(Math.floor(Date.now() / 250)); b.nodes = document.getElementsByTagName('*').length; b.rows = document.querySelectorAll('[data-chat-flow-kind]').length; b.anchors = document.querySelectorAll('[data-chat-anchor-key]').length } catch (_) { }
        }, 250))
      }
      function sampleVis(tag) {
        try {
          if (!S.run) return
          var g1 = S.run.g1; var el = findRowByKey(g1.rowKey) || S.rowEl
          var m = measureRow(el, S.qN); m.tg = tag
          pushCap(S.run.g2.samples, m, 30)
          if (!S.run.g2.firstChipAt && m.connected && m.chipsVis > 0 && m.inView) {
            S.run.g2.firstChipAt = m.t
            S.run.g2.landedKeyAtChip = m.key
            if (g1.rowAt) S.run.g2.rowToChipMs = m.t - g1.rowAt
            if (g1.settleAt) S.run.g2.settledToChipMs = m.t - g1.settleAt
          }
        } catch (_) { }
      }
      function unionMs(ivs, w0, w1) {
        var segs = []
        for (var i = 0; i < (ivs || []).length; i++) { var a = Math.max(ivs[i][0], w0), b = Math.min(ivs[i][1], w1); if (b > a) segs.push([a, b]) }
        segs.sort(function (p, q) { return p[0] - q[0] })
        var tot = 0, cs = -1, ce = -1
        for (var k = 0; k < segs.length; k++) { if (segs[k][0] > ce) { if (ce > cs) tot += ce - cs; cs = segs[k][0]; ce = segs[k][1] } else if (segs[k][1] > ce) ce = segs[k][1] }
        if (ce > cs) tot += ce - cs
        return tot
      }
      var PLUG_NAMES = { decorateAll: 1, decoTick: 1, harvest: 1, harvestTimed: 1, markDirty: 1, buildMarkers: 1, buildMarkersCore: 1, renderMarkers: 1, renderMarkersJump: 1, repaintMarkers: 1, applyMarkerState: 1, locateQuote: 1, locateQuoteImpl: 1, dshapPaintAfterJump: 1, dshapScrollToRow: 1, jumpFast: 1, ltLand: 1, hostLoadThroughJump: 1, attrMark: 1, tickCost: 1, attrFreeze: 1, markerListFor: 1, scheduleDecorateAll: 1, dshapFindRowByText: 1 }
      function verdict(A, B) {
        var out = { v: 'p1', ts: Date.now(), verdict: 'invalid', notes: [] }
        try {
          if (!A || !B) { out.notes.push('missing-run'); return out }
          var a = A.g1 || {}, b = B.g1 || {}
          var w0A = a.settleAt, w1A = a.rowAt, w0B = b.settleAt, w1B = b.rowAt
          var W_A = (w0A && w1A && w1A > w0A) ? (w1A - w0A) : -1
          var W_B = (w0B && w1B && w1B > w0B) ? (w1B - w0B) : -1
          out.W_A = W_A; out.W_B = W_B
          if (!(W_A > 0) || !(W_B > 0)) { out.notes.push('no-row-or-no-settle'); return out }
          if (A.arm !== 'A' || B.arm !== 'B') out.notes.push('arm-labels:' + A.arm + '/' + B.arm)
          var ob = String((B.meta && B.meta.offParts) || '')
          var oa = String((A.meta && A.meta.offParts) || '')
          var need = ['deco', 'markers', 'render', 'harvest']
          for (var i = 0; i < need.length; i++) { if (ob.indexOf(need[i]) < 0) { out.notes.push('B-missing-off:' + need[i]); break } }
          if (oa.replace(/\s+/g, '') !== '') out.notes.push('A-not-clean-offParts:' + oa)
          if (String(a.sk) !== String(b.sk)) out.notes.push('sk-differs')
          if (!(Number(a.ltLeft) >= 1000 || (Number(a.baseSeq0) - Number(a.target)) >= 1000)) out.notes.push('A-not-far-jump')
          if (!(Number(b.ltLeft) >= 1000 || (Number(b.baseSeq0) - Number(b.target)) >= 1000)) out.notes.push('B-not-far-jump')
          if (a.splitMs >= 0 && a.splitMs < 10000) out.notes.push('A-not-reproduced:' + a.splitMs)
          if (b.splitMs >= 0 && b.splitMs < 10000) out.notes.push('B-not-reproduced:' + b.splitMs)
          var fa = (A.g3 && A.g3.fuse) || {}, fb = (B.g3 && B.g3.fuse) || {}
          if ((fa.atEnd || 0) > a.t0 || (fa.atArm || 0) > a.t0) out.notes.push('fuse-fired-A')
          if ((fb.atEnd || 0) > b.t0 || (fb.atArm || 0) > b.t0) out.notes.push('fuse-fired-B')
          if (A.rearms && A.rearms.length) out.notes.push('A-rearms:' + A.rearms.length)
          if (B.rearms && B.rearms.length) out.notes.push('B-rearms:' + B.rearms.length)
          var deltaW = (W_B - W_A) / W_A
          out.deltaW = Math.round(deltaW * 1000) / 1000
          out.deltaWpct = Math.round(deltaW * 1000) / 10
          var spans = (A.g3 && A.g3.spans) || {}
          var ivAll = [], top = []
          for (var k in spans) { if (!spans.hasOwnProperty(k)) continue; var sp = spans[k]; top.push({ n: k, n2: sp.n, tot: sp.totalMs, max: sp.maxMs }); for (var q = 0; q < sp.iv.length; q++) ivAll.push(sp.iv[q]) }
          top.sort(function (x, y) { return y.tot - x.tot }); out.topSpans = top.slice(0, 8)
          var plugOcc = unionMs(ivAll, w0A, w1A)
          out.plugRatioSpan = Math.round(plugOcc / W_A * 1000) / 10
          var lts = (A.g3 && A.g3.longTasks) || [], ltSum = 0, ltCnt = 0
          for (var i2 = 0; i2 < lts.length; i2++) { var e0 = Math.max(lts[i2].st, w0A), e1 = Math.min(lts[i2].st + lts[i2].ms, w1A); if (e1 > e0) { ltSum += e1 - e0; ltCnt++ } }
          out.ltSum = ltSum; out.ltCnt = ltCnt; out.ltRatio = Math.round(ltSum / W_A * 1000) / 10
          var ticks = (A.g3 && A.g3.ticks) || [], ticksInW = 0
          for (var t1 = 0; t1 < ticks.length; t1++) { if (ticks[t1].t >= w0A && ticks[t1].t <= w1A) ticksInW++ }
          out.ticksInW = ticksInW
          var gaps = (A.g3 && A.g3.hb && A.g3.hb.gaps) || [], maxGap = 0, maxGapAt = 0
          for (var g1 = 0; g1 < gaps.length; g1++) { if (gaps[g1].t >= w0A && gaps[g1].t <= w1A && gaps[g1].ms > maxGap) { maxGap = gaps[g1].ms; maxGapAt = gaps[g1].t } }
          out.maxGap = maxGap; out.maxGapAt = maxGapAt
          out.firstTickAfterSettleGap = (a.firstTickAfterSettleGap === undefined ? -1 : a.firstTickAfterSettleGap)
          var bk = (A.g3 && A.g3.buckets) || [], nb = 0, nadd = 0, firstAdd = 0, lastAdd = 0
          for (var b1 = 0; b1 < bk.length; b1++) { var t0b = bk[b1].t0; if (t0b + 250 < w0A || t0b > w1A) continue; nb++; if (bk[b1].adds > 0) { nadd++; if (!firstAdd) firstAdd = t0b; lastAdd = t0b } }
          out.domBucketsInW = nb; out.domAddBuckets = nadd; out.domCover = nb ? Math.round(nadd / nb * 1000) / 10 : -1
          out.domAddSpan = (firstAdd && lastAdd) ? (lastAdd - firstAdd) : 0
          var loaf = (A.g3 && A.g3.loaf) || [], loafTot = 0, plugMs = 0, hostMs = 0, styleMs = 0, loafN = 0
          for (var l1 = 0; l1 < loaf.length; l1++) {
            var e = loaf[l1]; var es = e.st, ee = e.st + e.ms; var o0 = Math.max(es, w0A), o1 = Math.min(ee, w1A); if (o1 <= o0) continue
            loafN++; loafTot += (o1 - o0)
            var scs = e.scripts || []
            for (var s1 = 0; s1 < scs.length; s1++) { var s = scs[s1]; if (!(s.ms > 0)) continue; var a0 = Math.max(s.st, w0A), a1 = Math.min(s.st + s.ms, w1A); if (a1 <= a0) continue; var isP = (String(s.src || '').toLowerCase().indexOf('dsh-xwide-annotation') >= 0) || (PLUG_NAMES[s.fn] === 1); if (isP) plugMs += (a1 - a0); else hostMs += (a1 - a0) }
            var styleStart = e.style || e.render || 0
            if (styleStart) { var b0 = Math.max(styleStart, w0A), b1 = Math.min(ee, w1A); if (b1 > b0) styleMs += (b1 - b0) }
          }
          out.loafN = loafN; out.loafTot = loafTot; out.plugMs = plugMs; out.hostMs = hostMs; out.styleMs = styleMs
          var loafOk = LOAF_OK && loafTot > 0.15 * W_A
          out.loafSupported = LOAF_OK; out.loafOk = loafOk
          if (loafOk) {
            out.plugShare = Math.round(plugMs / loafTot * 1000) / 10
            out.hostShare = Math.round(hostMs / loafTot * 1000) / 10
            out.styleShare = Math.round(styleMs / loafTot * 1000) / 10
          }
          var invalid = false
          for (var n1 = 0; n1 < out.notes.length; n1++) { var nt = out.notes[n1]; if (nt.indexOf('missing') >= 0 || nt.indexOf('no-row') >= 0 || nt.indexOf('B-missing-off') >= 0 || nt.indexOf('sk-differs') >= 0 || nt.indexOf('not-far') >= 0 || nt.indexOf('not-reproduced') >= 0 || nt.indexOf('fuse-fired') >= 0 || nt.indexOf('A-not-clean') >= 0 || nt.indexOf('arm-labels') >= 0) invalid = true }
          if (invalid) { out.verdict = 'invalid'; return out }
          var hs = (out.hostShare || 0) + (out.styleShare || 0)
          if (loafOk) {
            if ((out.plugShare || 0) >= 70 && out.deltaWpct <= -80) out.verdict = 'plugin'
            else if (hs >= 70 && out.plugRatioSpan < 30 && out.deltaWpct >= -20) out.verdict = 'host'
            else if ((out.plugShare || 0) >= 30 || hs >= 30 || (out.deltaWpct < -20 && out.deltaWpct > -80)) out.verdict = 'mixed'
            else if (out.ltRatio < 15 && out.ticksInW === 0 && out.maxGap >= 0.7 * W_A) out.verdict = 'schedule'
            else { out.verdict = 'mixed'; out.notes.push('falls-through') }
          } else {
            if (out.deltaWpct <= -80 || out.plugRatioSpan >= 70) out.verdict = 'plugin'
            else if (out.deltaWpct >= -20 && out.plugRatioSpan < 30 && out.domCover >= 70) out.verdict = 'host'
            else if (out.ltRatio < 15 && out.ticksInW === 0 && out.maxGap >= 0.7 * W_A) out.verdict = 'schedule'
            else { out.verdict = 'mixed'; out.notes.push('no-loaf') }
          }
        } catch (err) { out.notes.push('verdict-threw:' + String((err && err.message) || err)); out.verdict = 'invalid' }
        return out
      }
      function fit(payload) {
        var s = ''
        for (var tries = 0; tries < 12; tries++) {
          s = JSON.stringify(payload)
          if (s.length <= 340000) break
          var g = payload.g3 || {}
          if ((g.loaf || []).length > 15) g.loaf = g.loaf.slice(-15)
          else if ((g.longTasks || []).length > 40) g.longTasks = g.longTasks.slice(-40)
          else if ((g.marks || []).length > 120) g.marks = g.marks.slice(-120)
          else if ((g.ticks || []).length > 80) g.ticks = g.ticks.slice(-80)
          else if ((g.buckets || []).length > 60) g.buckets = g.buckets.slice(-60)
          else break
        }
        return s
      }
      function summarySteady(p) {
        try {
          var lts = p.g3.longTasks || [], sum = 0, mx = 0, over = 0
          for (var i = 0; i < lts.length; i++) { sum += lts[i].ms; if (lts[i].ms > mx) mx = lts[i].ms; if (lts[i].ms >= 300) over++ }
          var sp = p.g3.spans || {}, top = []
          for (var k in sp) { if (sp.hasOwnProperty(k)) top.push({ n: k, n2: sp[k].n, tot: sp[k].totalMs, max: sp[k].maxMs, over200: sp[k].over200 }) }
          top.sort(function (x, y) { return y.tot - x.tot })
          var kl = (p.g3.keyLat || []).map(function (x) { return x.ms }).sort(function (x, y) { return x - y })
          var pick = function (q) { if (!kl.length) return -1; return kl[Math.min(kl.length - 1, Math.floor((kl.length - 1) * q))] }
          return { ts: Date.now(), winStart: p.g1.t0, winMs: p.endTs - p.g1.t0, ltN: lts.length, ltSum: sum, ltMax: mx, ltOver300: over, topSpans: top.slice(0, 10), keyN: kl.length, keyP50: pick(0.5), keyP95: pick(0.95), keyMax: kl.length ? kl[kl.length - 1] : -1, hbGaps: (p.g3.hb.gaps || []).length, hbMax: (p.g3.hb.gaps || []).reduce(function (m, x) { return x.ms > m ? x.ms : m }, 0), fuseAtEnd: (p.g3.fuse || {}).atEnd || 0, buckets: (p.g3.buckets || []).length, loafN: (p.g3.loaf || []).length }
        } catch (_) { return { err: 'summary-failed' } }
      }
      function disarm(reason) {
        try {
          if (!S.armed || !S.run) return
          if (S.mode === 'jump') sampleVis('disarm')
          S.armed = false; S.done = true
          clearTimers()
          var p = S.run
          p.endTs = Date.now(); p.reason = reason
          try { p.g3.fuse.atEnd = Number(window.__dshapFuseUntil || 0) || 0 } catch (_) { }
          if (S.mode === 'steady') {
            var sum = summarySteady(p)
            try { localStorage.setItem('dshap.prof.steady', fit({ v: 'p1', summary: sum, g3: { longTasks: p.g3.longTasks, spans: p.g3.spans, hb: p.g3.hb, keyLat: p.g3.keyLat, buckets: p.g3.buckets, fuse: p.g3.fuse }, meta: p.meta })) } catch (_) { }
            window.__pf.steadyOut = sum
            return
          }
          var key = 'dshap.prof.runA'
          if (S.arm === 'B') key = 'dshap.prof.runB'
          try { localStorage.setItem(key, fit(p)) } catch (_) { }
          window.__pf.last = p
          try { localStorage.setItem('dshap.prof.status', JSON.stringify({ ts: Date.now(), lastKey: key, arm: S.arm, reason: reason })) } catch (_) { }
          if (S.arm === 'B') {
            try {
              var A = JSON.parse(localStorage.getItem('dshap.prof.runA') || 'null')
              var v = verdict(A, p)
              localStorage.setItem('dshap.prof.verdict', JSON.stringify(v))
              window.__pf.verdictOut = v
            } catch (_) { }
          }
        } catch (_) { }
      }
      var api = {
        status: function () { return { armed: S.armed, mode: S.mode, arm: S.arm, done: S.done, hasRun: !!S.run, loafSupported: LOAF_OK } },
        span: function (name, ms) { try { if (!S.armed || !S.run) return; var o = S.run.g3.spans[name] || (S.run.g3.spans[name] = { n: 0, totalMs: 0, maxMs: 0, over200: 0, iv: [] }); var d = Math.round(Number(ms) || 0); if (!(d >= 0)) d = 0; o.n++; o.totalMs += d; if (d > o.maxMs) o.maxMs = d; if (d >= 200) o.over200++; var e = Date.now(); o.iv.push([e - d, e]); if (o.iv.length > 400) o.iv.shift() } catch (_) { } },
        mark: function (tag) { try { if (!S.armed || !S.run) return; pushCap(S.run.g3.marks, { n: String(tag || ''), t: Date.now() }, 1200) } catch (_) { } },
        tick: function (waited, settled, face) {
          try {
            if (!S.armed || S.mode !== 'jump' || !S.run) return
            var now = Date.now(); var g1 = S.run.g1; var bs = ''; var jb = 0
            try { if (face && face.baseSeq !== undefined) bs = String(face.baseSeq); jb = (face && face.jumpPromise) ? 1 : 0 } catch (_) { }
            pushCap(S.run.g3.ticks, { t: now, w: Math.round(Number(waited) || 0), s: settled ? 1 : 0, b: bs, jb: jb }, 900)
            if (settled && g1.settleAt && !g1.rowAt && g1.firstTickAfterSettleGap < 0) g1.firstTickAfterSettleGap = now - g1.settleAt
          } catch (_) { }
        },
        settle: function () { try { if (!S.armed || S.mode !== 'jump' || !S.run) return; S.run.g1.settleAt = Date.now() } catch (_) { } },
        rowFound: function (row) {
          try {
            if (!S.armed || S.mode !== 'jump' || !S.run) return
            var g1 = S.run.g1; var now = Date.now(); S.rowEl = row
            g1.rowAt = now; g1.rowKey = attrsOf(row)
            try { g1.rowText = norm(row.textContent).slice(0, 120) } catch (_) { }
            g1.splitMs = g1.t0 ? now - g1.t0 : -1
            if (g1.settleAt) { g1.tailMs = now - g1.settleAt; if (!(g1.firstTickAfterSettleGap >= 0)) g1.firstTickAfterSettleGap = now - g1.settleAt }
            S.timers.push(setTimeout(function () { if (S.armed) { sampleVis('row+10000'); disarm('row+10000') } }, 10000))
          } catch (_) { }
        },
        ltLand: function (row, byText) { try { if (!S.armed || S.mode !== 'jump' || !S.run) return; var g1 = S.run.g1; g1.landAt = Date.now(); g1.landRowKey = attrsOf(row); S.rowEl = row; g1.landCalls.push({ t: g1.landAt, by: byText ? 1 : 0, key: g1.landRowKey }) } catch (_) { } },
        fastIn: function (text) { try { if (!S.armed || S.mode !== 'jump' || !S.run) return; var g1 = S.run.g1; if (g1.rowAt > 0) pushCap(g1.rescans, { t: Date.now(), text: String(text || '').slice(0, 40) }, 20) } catch (_) { } },
        fastDone: function (hit, n, i) {
          try {
            if (!S.armed || S.mode !== 'jump' || !S.run) return
            var g1 = S.run.g1
            if (g1.rowAt > 0) { var r = g1.rescans[g1.rescans.length - 1]; if (r && !r.done) { r.done = 1; r.rows = n; r.idx = i; r.hit = hit ? 1 : 0; r.ms = Date.now() - r.t } else pushCap(g1.rescans, { t: Date.now(), rows: n, idx: i, hit: hit ? 1 : 0, done: 1, ms: 0 }, 20) }
            else { g1.fastRows = n; g1.fastIdx = i; g1.fastHit = hit ? 1 : 0 }
          } catch (_) { }
        },
        scrollRow: function (row) {
          try {
            if (!S.armed || S.mode !== 'jump' || !S.run) return
            S.rowEl = row; var g1 = S.run.g1; g1.scrollAt = Date.now(); g1.scrollKey = attrsOf(row)
            g1.landMeasure = { t0: measureRow(row, S.qN) }
            try { requestAnimationFrame(function () { requestAnimationFrame(function () { try { if (S.run) S.run.g1.landMeasure.raf2 = measureRow(row, S.qN) } catch (_) { } }) }) } catch (_) { }
            S.timers.push(setTimeout(function () { try { if (S.run) S.run.g1.landMeasure.t500 = measureRow(row, S.qN) } catch (_) { } }, 500))
          } catch (_) { }
        },
        paintStart: function (q) {
          try {
            if (!S.armed || S.mode !== 'jump' || !S.run) return
            S.run.g2.paintAt = Date.now(); S.run.g2.q = String(q || '').slice(0, 100); S.qN = norm(q)
            var offs = [0, 80, 160, 300, 600, 1000, 1500, 2200]
            for (var i = 0; i < offs.length; i++) { (function (o) { S.timers.push(setTimeout(function () { if (S.armed) sampleVis('+' + o) }, o)) })(offs[i]) }
            if (S.disarmTimer) clearTimeout(S.disarmTimer)
            S.disarmTimer = setTimeout(function () { if (S.armed) disarm('paint+2400') }, 2400)
          } catch (_) { }
        },
        ltExit: function (o) { try { if (!S.armed || S.mode !== 'jump' || !S.run) return; S.run.g1.ltExit = { settled: !!(o && o.settled), waited: Math.round(Number(o && o.waited) || 0), t: Date.now() } } catch (_) { } },
        armJump: function (info) {
          try {
            info = info || {}
            var md = lget('dshap.prof') || 'jump'
            if (md === 'off' || md !== 'jump') return
            var sid = String(info.sid || '')
            if (sid === '' || sid.indexOf('2a18c327') < 0) return
            if (S.done) return
            if (S.armed && S.mode === 'jump') { pushCap(S.run.g1.rearms, { t: Date.now(), target: info.target, baseSeq: info.baseSeq }, 10); S.run.g1.settleAt = 0; S.run.g1.rowAt = 0; S.run.g1.settleAt2 = 0; return }
            if (S.armed) return
            var offRaw = lget('dshap.offParts').replace(/\s+/g, '')
            var isB = (',' + offRaw + ',').indexOf(',deco,') >= 0 && (',' + offRaw + ',').indexOf(',markers,') >= 0 && (',' + offRaw + ',render,').indexOf(',render,') >= 0 && (',' + offRaw + ',').indexOf(',harvest,') >= 0
            S.armed = true; S.mode = 'jump'; S.arm = isB ? 'B' : 'A'
            S.run = mkRun(S.arm); S.qN = norm(info.text)
            var g1 = S.run.g1
            g1.t0 = Date.now(); g1.target = Number(info.target) || 0; g1.baseSeq0 = Number(info.baseSeq) || 0; g1.ltLeft = (info.ltLeft === undefined || info.ltLeft === null) ? -1 : Number(info.ltLeft); g1.seqGuess = Number(info.seqGuess) || 0; g1.sk = String(info.sk || ''); g1.text = String(info.text || '').slice(0, 60)
            S.run.g3.fuse.atArm = Number(window.__dshapFuseUntil || 0) || 0
            try { localStorage.setItem('dshap.prof.status', JSON.stringify({ ts: Date.now(), armed: true, arm: S.arm, target: g1.target, baseSeq0: g1.baseSeq0 })) } catch (_) { }
            startObs(); hbStart()
            S.timers.push(setTimeout(function () { if (S.armed) disarm('timeout-300s') }, 300000))
          } catch (_) { }
        },
        startSteady: function () {
          try {
            if (S.armed || S.done) return
            if ((lget('dshap.prof') || '') !== 'steady') return
            S.armed = true; S.mode = 'steady'; S.arm = 'S'; S.run = mkRun('S'); S.run.g1.t0 = Date.now()
            S.run.g3.fuse.atArm = Number(window.__dshapFuseUntil || 0) || 0
            startObs(); hbStart()
            S.kd = function (e) {
              try {
                var tk = performance.now(); var kk = (e && e.key && e.key.length === 1) ? 'ch' : String((e && e.key) || '?').slice(0, 8)
                requestAnimationFrame(function () { try { if (S.run) pushCap(S.run.g3.keyLat, { t: Date.now(), ms: Math.round((performance.now() - tk) * 10) / 10, k: kk }, 400) } catch (_) { } })
              } catch (_) { }
            }
            document.addEventListener('keydown', S.kd, true); S.kdOn = true
            S.timers.push(setTimeout(function () { if (S.armed && S.mode === 'steady') disarm('steady-90s') }, 90000))
          } catch (_) { }
        },
        dispose: function () { try { if (S.armed) { S.armed = false; clearTimers() } } catch (_) { } },
        dump: function () { try { return S.run ? JSON.stringify(S.run) : '' } catch (_) { return '' } }
      }
      api.verdict = verdict
      setTimeout(function () { try { if ((lget('dshap.prof') || '') === 'steady') api.startSteady() } catch (_) { } }, 2500)
      return api
    })()

    // ============================== 样式 ==============================
    var STYLE_ID = 'annotation-for-dsh-style'
    // 【第四十一刀·2026-12-05 内容可见性】读数：宿主不虚拟化，实测 rows=9552 / nodes=224682，
    //   长任务 ~1s 且 `inPlug=0`（插件 JS 全程没在跑）⇒ 那一秒是**浏览器自己在写样式/排布局/绘制**，
    //   插件计时器看不见，所以前四十刀都砍不到它。content-visibility:auto 让屏外的行跳过
    //   布局与绘制，把 O(全部行) 降回 O(看得见的行)；滚动仍按记忆高度占位。
    //   关掉的口子：localStorage `dshap.cv` = '0' ⇒ 一条规则都不注入（不用改代码）。
    // 【第四十三刀·2026-12-05 撤回内容可见性】上一刀（v1.7.35）默认开的那条 content-visibility:auto
    //   实测是**反向优化**，读数：decorateAll ms=2597 x="work=0 q=2302 a=295"（改前 q≈12~55ms），
    //   freeze {"ms":2726,"inPlug":2131,"plugTop":"decorateAll=2054"} rows=9683。
    //   机理：屏外的行跳过布局后，我每次量位置(getBoundingClientRect/offsetTop)都要浏览器把跳过的子树
    //   补排一遍 ⇒ 省下的布局按次买回来、还贵 40 倍。**现在默认关**，要试的人自己开：
    //   localStorage.setItem('dshap.cv','1')。
    // 【第四十七刀·2026-12-05 区域激活本体】用户原话「我只激活我当前要的那一个标注的地方的上下文的前后，
    //   其他东西不就扔掉嘛」「你每次只激活这一小段，是不是数据就更小」。
    //   v1.7.35 撤这条的理由（我的每拍几何读取会把跳过的子树补排回来＝反向优化）已被 v1.7.40 拆掉：
    //   重启后实测 dshap.cullHit {"stable":30,"kept":232} ⇒ 行数没变的一拍我一次几何都不读，
    //   浏览器跳过的屏外行不会被我叫醒。所以现在默认开：屏外行不参与布局/绘制（保留占位高，滚动条不塌）。
    //   要关回：localStorage.setItem('dshap.cv','0')。
    // 【第五十一刀·2026-12-05 自愈闸的关闭改为会过期】盘上实测：dshap.cv='0' 是上一场（decorateAll=3335ms
    //   @rows:10100）自愈闸写的，之后一直没清 ⇒ 区域激活整场被关着，跳远时宿主把 rows 从 160 建到 10302
    //   （24 万节点）没人挡布局，界面卡 5.7 秒（freeze ms=5670 / inPlug=0 / gap=5670）。
    //   现在：自愈写入的关闭只在 CV_OFF_TTL 内有效，过期自动恢复默认开；手写的 '0'（无时间戳）仍然永久生效。
    var CV_OFF_TTL = 30 * 60 * 1000
    function cvRules() {
      var off = false
      try {
        var v = localStorage.getItem('dshap.cv')
        if (v === '0') {
          // 裸 '0' 有两种来源：用户手关 / 旧版自愈闸遗留。用 cvAutoOff 的痕迹区分——
          // 自愈闸写 '0' 的同时一定写过 cvAutoOff，且时间戳对得上，那就按自愈遗留走 TTL。
          off = true
          try {
            var au = JSON.parse(localStorage.getItem('dshap.cvAutoOff') || 'null')
            if (au && typeof au.t === 'number') {
              off = (Date.now() - au.t) < CV_OFF_TTL
              if (!off) { try { localStorage.removeItem('dshap.cv') } catch (_) { /* ignore */ } }
            }
          } catch (_) { /* 读不懂就当用户手关，保持关闭 */ }
        } else if (v && v.indexOf('0@') === 0) {
          var at = Number(v.slice(2)) || 0
          off = (Date.now() - at) < CV_OFF_TTL
          if (!off) { try { localStorage.removeItem('dshap.cv') } catch (_) { /* ignore */ } }
        }
      } catch (_) { off = false }
      if (off) return []
      return [
        '[data-chat-flow-kind] { content-visibility: auto; contain-intrinsic-size: auto 160px; }',
      ]
    }
    if (document.getElementById(STYLE_ID) === null) {
      var style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = [
        '[data-annotation-for-dsh] { all: initial; }',
        '[data-annotation-for-dsh] * { box-sizing: border-box; }',
        '.dsh-ann-bar { position: fixed; z-index: 1200; display: flex; align-items: center;',
        '  gap: 2px; padding: 4px; border-radius: 12px;',
        '  border: 1px solid var(--dsw-alias-border-inverted);',
        '  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));',
        '  box-shadow: var(--dsw-shadow-lv3);',
        '  font-family: var(--dsw-font-family, system-ui);',
        '  animation: dsh-ann-pop .12s var(--ds-ease-in-out, ease); }',
        '@keyframes dsh-ann-pop { from { opacity: 0; transform: translateY(3px); }',
        '  to { opacity: 1; transform: none; } }',
        '.dsh-ann-ghost { display: inline-flex; align-items: center; gap: 6px; height: 32px;',
        '  padding: 0 12px; border: none; border-radius: 16px; background: transparent;',
        '  color: var(--dsw-alias-label-primary); font-family: inherit;',
        '  font-size: 13px; line-height: 20px; cursor: pointer; }',
        '.dsh-ann-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }',
        '.dsh-ann-ghost:disabled { opacity: .45; cursor: default; }',
        '.dsh-ann-ghost svg { width: 14px; height: 14px; }',
        '.dsh-ann-action { display: inline-flex; align-items: center; gap: 6px; height: 32px;',
        '  padding: 0 16px; border: none; border-radius: 16px;',
        '  background: var(--dsw-alias-button-primary-fill);',
        '  color: var(--dsw-alias-label-primary-foreground);',
        '  font-family: inherit; font-size: 13px; line-height: 20px; cursor: pointer; }',
        '.dsh-ann-action:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }',
        '.dsh-ann-action:disabled { opacity: .4; cursor: default; }',
        '.dsh-ann-action svg { width: 14px; height: 14px; }',
        '.dsh-ann-icon { display: inline-flex; align-items: center; justify-content: center;',
        '  width: 28px; height: 28px; padding: 0; border: none; border-radius: 28px;',
        '  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; }',
        '.dsh-ann-icon:hover { background: var(--dsw-alias-interactive-bg-hover);',
        '  color: var(--dsw-alias-label-secondary); }',
        '.dsh-ann-icon svg { width: 14px; height: 14px; }',
        '.dsh-ann-card { position: fixed; z-index: 1201; width: 440px;',
        '  max-width: calc(100vw - 16px); padding: 14px; border-radius: 14px;',
        '  border: 1px solid var(--dsw-alias-border-inverted);',
        '  background: var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));',
        '  box-shadow: var(--dsw-shadow-lv3);',
        '  font-family: var(--dsw-font-family, system-ui);',
        '  animation: dsh-ann-pop .12s var(--ds-ease-in-out, ease); }',
        '.dsh-ann-card-head { display: flex; align-items: center; justify-content: space-between;',
        '  margin-bottom: 8px; cursor: move; touch-action: none; user-select: none; }',
        '.dsh-ann-card-title { font-size: 15px; font-weight: 600;',
        '  color: var(--dsw-alias-label-primary); }',
        '.dsh-ann-card-headmain { display: flex; align-items: center; gap: 2px; min-width: 0; }',
        '.dsh-ann-quote { font-size: 13px; line-height: 1.6;',
        '  color: var(--dsw-alias-label-tertiary);',
        '  border-left: 2px solid var(--dsw-alias-border-inverted);',
        '  background: var(--dsw-alias-bg-layer-1);',
        '  border-radius: 0 8px 8px 0; padding: 6px 10px; margin-bottom: 8px;',
        '  max-height: 72px; overflow: hidden; word-break: break-word;',
        '  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }',
        '.dsh-ann-quotes { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px;',
        '  max-height: 150px; overflow-y: auto; }',
        '.dsh-ann-qitem { display: flex; align-items: flex-start; gap: 8px; padding: 6px 8px;',
        '  border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }',
        '.dsh-ann-qnum { flex: none; display: inline-flex; align-items: center; justify-content: center;',
        '  width: 16px; height: 16px; margin-top: 1px; border-radius: 8px;',
        '  background: var(--dsw-alias-text-accent, #4c9aff); color: #fff;',
        '  font-size: 12px; font-weight: 700; }',
        '.dsh-ann-qbody { flex: 1; min-width: 0; }',
        '.dsh-ann-qtext { font-size: 12px; line-height: 1.5;',
        '  color: var(--dsw-alias-label-tertiary); max-height: 36px; overflow: hidden;',
        '  word-break: break-word; display: -webkit-box; -webkit-line-clamp: 2;',
        '  -webkit-box-orient: vertical; }',
        '.dsh-ann-qnote { font-size: 12px; line-height: 1.5; margin-top: 2px;',
        '  color: var(--dsw-alias-label-secondary); max-height: 34px; overflow: hidden;',
        '  word-break: break-word; white-space: pre-wrap; display: -webkit-box;',
        '  -webkit-line-clamp: 2; -webkit-box-orient: vertical; }',
        '.dsh-ann-qdel { flex: none; display: inline-flex; align-items: center; justify-content: center;',
        '  width: 28px; height: 28px; padding: 0; border: none; border-radius: 14px;',
        '  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer; }',
        '.dsh-ann-qdel:hover { background: var(--dsw-alias-interactive-bg-hover);',
        '  color: var(--dsw-alias-label-secondary); }',
        '.dsh-ann-qdel svg { width: 12px; height: 12px; }',
        '.dsh-ann-input { width: 100%; min-height: 84px; padding: 10px 12px;',
        '  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;',
        '  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);',
        '  font-family: inherit; font-size: 14px; line-height: 22px;',
        '  outline: none; resize: vertical; transition: border-color .15s ease; }',
        '.dsh-ann-input:focus { border-color: var(--dsw-alias-text-accent, #4c9aff); }',
        '.dsh-ann-input::placeholder { color: var(--dsw-alias-label-dimmed); }',
        '.dsh-ann-row { display: flex; gap: 8px; margin-top: 10px; justify-content: flex-end; }',
        '.dsh-ann-error { color: var(--dsw-alias-state-error-primary, #ff7a7a);',
        '  font-size: 12px; margin-top: 8px; word-break: break-word; }',
        '.dsh-ann-hl { position: fixed; z-index: 900; background: rgba(255, 195, 0, .15);',
        '  border-radius: 2px; pointer-events: none; animation: dsh-ann-fadein .15s ease; }',
        '.dsh-ann-num { position: fixed; z-index: 940; display: inline-flex; align-items: center;',
        '  justify-content: center; min-width: 16px; height: 16px; padding: 0 4px;',
        '  border-radius: 5px; border: none;',
        '  background: var(--dsw-alias-text-accent, #4c9aff); color: #fff;',
        '  font-family: var(--dsw-font-family, system-ui); font-size: 11px; font-weight: 700; line-height: 1;',
        '  vertical-align: super; pointer-events: auto; cursor: pointer;',
        '  transition: filter .12s ease; }',
        '.dsh-ann-num:hover { filter: brightness(1.15); }',
        'body:has([role="dialog"][aria-modal="true"]) [data-annotation-overlay],',
        'body:has([role="dialog"][aria-modal="true"]) [data-annotation-num-layer] { display: none; }',
        '.dsh-ann-tip { animation: dsh-ann-pop .12s var(--ds-ease-in-out, ease); }',
        // 可交互浮层始终使用不透明主题底色；菜单 token 在新版宿主可能带 alpha，
        // 默认状态、键盘聚焦和鼠标悬停都不能让正文穿透影响可读性。
        '@keyframes dsh-ann-fadein { from { opacity: 0; } to { opacity: 1; } }',
      ].concat(cvRules()).join('\n')
      document.head.appendChild(style)
    }

    // ============================== i18n（zh / en） ==============================
    // UI 文案与批注协议块双语化：当前语言由 DSH 的 locale 服务驱动
    // （ctx.locale.getSnapshot().active + subscribe()），服务缺失时回退 zh。
    // 历史消息的隐藏手术与反解析同时兼容 zh/en 标记，跨语言切换不丢批注。
    var STR = {
      zh: {
        actions: {
          annotate: '批注',
          already: '已批注',
          annotateTitle: '为选中的内容写一条批注',
          alreadyTitle: '这段内容已在批注清单中',
        },
        edit: {
          addTitle: '添加批注',
          editTitle: '编辑批注',
          placeholder: '写下批注…（可留空，保存后仅标记原文）',
          save: '保存批注',
          delete: '删除这条批注',
        },
        common: { cancel: '取消' },
        error: { noSelection: '没有选中的内容' },
        chip: { count: '条批注' },
        tip: { title: '批注（{n} 条）', notePrefix: '批注：', del: '删' },
        bubble: { tag: '批注 ×{n}', title: '本消息携带批注（{n} 条）' },
        reply: {
          headWithQuote: '批注 {n} 的原文',
          notePrefix: '你的批注：',
        },
        toast: {
          attachFail: '批注拼稿失败，消息将不带批注发送：',
          skipCommand: '本条是斜杠命令，未拼入批注；批注已保留，将随下一条消息发送',
          noSession: '无法确定当前会话，批注未拼入（已保留，将随下一条消息重试）',
        },
        block: {
          head: '我批注了以下 {n} 处内容（编号与原文对应），请针对它们回答我的问题：',
          notePrefix: '批注：',
          format: '请用「Annotation 1：…」到「Annotation {n}：…」的格式，逐条回应上面每一条批注，最后再回答我的问题。',
          headOnly: '我批注了以下内容，请逐条回应：',
          formatOnly: '请按「Annotation N：…」的格式，逐条回应以上批注。',
          marker: '提问：',
        },
      },
      en: {
        actions: {
          annotate: 'Annotate',
          already: 'Annotated',
          annotateTitle: 'Write a note about the selected text',
          alreadyTitle: 'This passage is already in your annotation list',
        },
        edit: {
          addTitle: 'Add annotation',
          editTitle: 'Edit annotation',
          placeholder: 'Write a note… (optional; saving only marks the passage)',
          save: 'Save annotation',
          delete: 'Delete this annotation',
        },
        common: { cancel: 'Cancel' },
        error: { noSelection: 'No text selected' },
        chip: { count: ' annotation(s)' },
        tip: { title: 'Annotations ({n})', notePrefix: 'Note: ', del: 'Del' },
        bubble: { tag: 'Annotations ×{n}', title: 'This message carries {n} annotation(s)' },
        reply: {
          headWithQuote: 'Source of annotation {n}',
          notePrefix: 'Your note: ',
        },
        toast: {
          attachFail: 'Failed to attach annotations; the message will be sent without them: ',
          skipCommand: 'Slash command detected — annotations stay pending and will attach to your next message',
          noSession: 'Cannot determine the current session; annotations kept pending and will retry with your next message',
        },
        block: {
          head: 'I annotated the following {n} passage(s) (the numbers match the quotes below); please respond to them when answering my question:',
          notePrefix: 'Note: ',
          format: 'Please respond to each annotation in the format "Annotation 1: …" through "Annotation {n}: …", then answer my question.',
          headOnly: 'I annotated the following passages; please respond to each annotation:',
          formatOnly: 'Please respond to each annotation above in the format "Annotation N: …".',
          marker: 'Ask:',
        },
      },
      ru: {
        actions: {
          annotate: 'Аннотировать',
          already: 'Уже аннотировано',
          annotateTitle: 'Написать примечание к выделенному тексту',
          alreadyTitle: 'Этот фрагмент уже в списке аннотаций',
        },
        edit: {
          addTitle: 'Добавить аннотацию',
          editTitle: 'Изменить аннотацию',
          placeholder: 'Примечание… (можно пустым: тогда фрагмент просто помечается)',
          save: 'Сохранить аннотацию',
        },
        common: { cancel: 'Отмена' },
        error: { noSelection: 'Текст не выделен' },
        // Три формы через «|» — их выбирает plural() по числу; у zh/en форма одна
        // (строка без «|»), поэтому их вывод не меняется.
        chip: { count: ' аннотация| аннотации| аннотаций' },
        tip: { title: 'Аннотации ({n})', notePrefix: 'Примечание: ', del: 'Удал.' },
        bubble: { tag: 'Аннотации ×{n}', title: 'В этом сообщении аннотаций: {n}' },
        reply: {
          headWithQuote: 'Источник аннотации {n}',
          headNoQuote: 'Аннотация {n}',
          notePrefix: 'Ваше примечание: ',
          missing: '(подходящая аннотация не найдена)',
        },
        toast: {
          attachFail: 'Не удалось собрать аннотации; сообщение уйдёт без них: ',
          skipCommand: 'Это слэш-команда — аннотации остаются в очереди и уйдут со следующим сообщением',
        },
        // Разбор блока опирается на три вещи: заголовок начинается с BLOCK_HEADS.ru,
        // разделитель вопроса — block.marker, префикс примечания — notePrefix.
        // Формат ответа модели намеренно латинский («Annotation N: …»): по нему
        // работает замена в ответе ассистента (decorateAnnotationLabels), и он не
        // зависит от языка интерфейса.
        block: {
          head: 'Я аннотировал следующие фрагменты ({n} шт.) — номера соответствуют цитатам ниже; пожалуйста, ответьте на них, отвечая на мой вопрос:',
          notePrefix: 'Примечание: ',
          format: 'Ответьте на каждую аннотацию в формате «Annotation 1: …» — «Annotation {n}: …», затем ответьте на мой вопрос.',
          headOnly: 'Я аннотировал следующие фрагменты — ответьте, пожалуйста, на каждую аннотацию:',
          formatOnly: 'Ответьте на каждую аннотацию выше в формате «Annotation N: …».',
          marker: 'Вопрос:',
        },
      },
    }
    var currentLang = 'zh'
    function setLang(id) {
      // 文案有 zh / en / ru 三套，DSH 的 locale 服务可能有更多（fr、de…）。
      // 已知语言原样采用；未知语言走英文 —— 曾经这里把一切非 zh/en 都当成 zh，
      // 选了俄语的节点整套批注界面退回中文。
      currentLang = (id === 'zh' || id === 'en' || id === 'ru') ? id : 'en'
    }
    function dictVal(lang, key) {
      var cur = STR[lang]
      var parts = key.split('.')
      for (var i = 0; i < parts.length; i++) {
        if (cur === undefined || cur === null) return undefined
        cur = cur[parts[i]]
      }
      return cur
    }
    /** @param {string} key @param {Object<string, string|number>} [params] */
    function t(key, params) {
      var s = dictVal(currentLang, key)
      if (s === undefined) s = dictVal('zh', key)
      if (s === undefined) s = key
      if (params !== undefined && params !== null) {
        for (var k in params) {
          if (Object.prototype.hasOwnProperty.call(params, k)) {
            s = s.split('{' + k + '}').join(String(params[k]))
          }
        }
      }
      return s
    }
    /** Числовая форма из словаря: «одна|две|много» через «|»; без «|» — как есть.
     *  Нужна для русского: «1 аннотация», «3 аннотации», «5 аннотаций». */
    function plural(key, n) {
      var forms = String(t(key)).split('|')
      if (forms.length < 3) return forms[0]
      var mod10 = n % 10
      var mod100 = n % 100
      var index = (mod10 === 1 && mod100 !== 11) ? 0
        : (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) ? 1 : 2
      return forms[index] !== undefined ? forms[index] : forms[0]
    }
    // 批注块头部哨兵（zh/en/ru 都识别；兼容历史消息与跨语言切换）。
    var BLOCK_HEADS = { zh: '我批注了以下', en: 'I annotated the following', ru: 'Я аннотировал следующие' }
    function hasAnnotationBlock(text) {
      for (var lang in BLOCK_HEADS) {
        if (Object.prototype.hasOwnProperty.call(BLOCK_HEADS, lang) && text.indexOf(BLOCK_HEADS[lang]) !== -1) return true
      }
      return false
    }
    // 气泡隐藏手术的分隔标记：当前语言优先，另保留其他语言与「问题：」老格式。
    var BLOCK_MARKERS = {
      zh: ['\n提问：', '提问：', '\n问题：', '问题：'],
      en: ['\nAsk:', 'Ask:'],
      ru: ['\nВопрос:', 'Вопрос:'],
    }
    function blockMarkers() {
      var langs = [currentLang]
      var known = Object.keys(BLOCK_MARKERS)
      for (var k = 0; k < known.length; k++) if (langs.indexOf(known[k]) === -1) langs.push(known[k])
      var out = []
      for (var i = 0; i < langs.length; i++) out = out.concat(BLOCK_MARKERS[langs[i]])
      return out
    }
    // 反解析用的段落级分隔标记（批注块按协议生成，均以 \n\n 开头）。
    var PARSE_MARKERS = ['\n\n提问：', '\n\n问题：', '\n\nAsk:', '\n\nВопрос:']

    // ============================== 工具 ==============================
    // 助手行判别：0810 snapshot 起助手消息行 = ChatNodeSeat 上的
    // data-chat-flow-kind="assistant-step"（旧版 data-time-hover-root 已不再
    // 出现在助手消息主体上，只留在用户行与 turn 尾节点）；保留旧判别式兜底
    // 兼容回滚旧 snapshot，并排除新版 data-turn-tail 误判。
    function isAssistantRow(el) {
      if (el.matches('[data-chat-flow-kind="assistant-step"]')) return true
      return el.hasAttribute('data-time-hover-root')
        && el.querySelector('[class*="bubble"]') === null
        && !el.hasAttribute('data-turn-tail')
    }

    // ---------- focus-chat（@dingyi222666/dsh-focus-chat）视图兼容 ----------
    // 该插件在 conversation.view 槽注册「聚焦会话」视图：挂载于
    // [data-focus-flow]（列容器）→ [data-focus-anchor-key]（行包装）→ 行。
    // 助手行 = class 含 "assistant" 的容器（CSS Modules 哈希名保留 local 名，
    // 形如 `<hash>_assistant`；流式期间行自带 data-streaming，停流后移除）。
    // 用户行保留 data-time-hover-root + [class*="bubble"]，与旧判别式一致。
    function isFocusFlow(el) {
      return el !== null && typeof el.closest === 'function'
        && el.closest('[data-focus-flow]') !== null
    }

    function isFocusAssistantRow(el) {
      if (el === null || !el.classList || !isFocusFlow(el)) return false
      for (var i = 0; i < el.classList.length; i++) {
        if (el.classList[i].indexOf('assistant') !== -1) return true
      }
      return false
    }

    /** focus 视图的全部消息行（用户 + 助手，DOM 顺序）。只保留最外层助手
     *  容器（markdown 内部子元素也可能带含 assistant 的类名）。 */
    function focusMessageRows() {
      var flow = document.querySelector('[data-focus-flow]')
      if (flow === null) return []
      var out = []
      var all = flow.querySelectorAll('[data-time-hover-root], [class*="assistant"]')
      for (var i = 0; i < all.length; i++) {
        var el = all[i]
        if (el.hasAttribute('data-time-hover-root')) {
          if (!isAssistantRow(el)) out.push(el)
          continue
        }
        if (!isFocusAssistantRow(el)) continue
        var p = el.parentElement
        if (p !== null && p !== flow && isFocusAssistantRow(p)) continue
        out.push(el)
      }
      return out
    }

    function assistantRowOf(node) {
      var el = (node instanceof Element) ? node : (node !== null ? node.parentElement : null)
      while (el !== null && el !== document.body) {
        if (el.hasAttribute('data-chat-flow-kind')) {
          return el.getAttribute('data-chat-flow-kind') === 'assistant-step' ? el : null
        }
        if (el.hasAttribute('data-time-hover-root')) {
          return isAssistantRow(el) ? el : null
        }
        if (isFocusAssistantRow(el)) {
          // 冒到最外层 focus 助手容器（内部子元素可能也含 assistant 类名）。
          while (el.parentElement !== null && el.parentElement !== document.body
            && isFocusAssistantRow(el.parentElement)) {
            el = el.parentElement
          }
          return el
        }
        el = el.parentElement
      }
      return null
    }

    // 只接管宿主的可选文本正文；标题、按钮、PDF 和 iframe 不属于此接口。
    var DOCUMENT_TEXT = '[data-textpreview-plain], [data-document-markdown], [data-code-preview] pre'

    function documentSourceOf(node) {
      var el = node instanceof Element ? node : node && node.parentElement
      if (el && el.closest('button, input, textarea, [contenteditable="true"]')) return null
      var root = el && el.closest(DOCUMENT_TEXT)
      var preview = root && root.closest('[data-textpreview-url]')
      if (!preview) return null
      var url = preview.getAttribute('data-textpreview-url') || ''
      var match = /^dsh-resource:\/\/file\/session\/([^/]+)\/(.+)$/.exec(url)
      if (!match) return null
      try {
        var sessionId = decodeURIComponent(match[1])
        var path = match[2].split('/').map(decodeURIComponent).join('/')
        if (/[\u0000-\u001f\u007f]/.test(path) || /[?#]/.test(url)) return null
        return { root: root, sourceUrl: url, sourcePath: path, sessionId: sessionId }
      } catch (_) { return null }
    }

    function annotationRootOf(node) {
      var source = documentSourceOf(node)
      return source !== null ? source.root : assistantRowOf(node)
    }

    // 2026-11-28 性能（用户原话「继续砍 quoteRects 的强制同步布局，把矩形也缓存起来」）：
    //   getClientRects() 每次强制同步布局；同一条原文在一次重画里被 markersSignature 与 buildMarkers
    //   各要一遍，跳转重试再翻倍。这里按 **range 对象身份** 缓存（WeakMap，随 range 回收）：
    //   存「视口坐标 ＋ 抓取时的滚动量」，命中时只做 O(1) 加减还原 → 滚动不再触发布局。
    //   作废条件（任一即重算）：>400ms ／ 滚动容器子元素数变了（挂卸载消息会挪动文档坐标）。
    //   带 sourceUrl 的分支要走祖先 overflow 裁剪，代价另算，本刀不缓存（保持原行为）。
    // 2026-11-28 补（用户原话「挂 ResizeObserver 观察滚动容器，闭合内容变高检测不到」）：
    //   上面的指纹看不到「内容自己长高」（字体换脸、图片撑开、代码块展开）——那是上一刀留下的第 1 条否定证据。
    //   两个口子一起堵：① ResizeObserver 同时观察滚动容器 **和它的内容子节点**——容器的盒子是固定高的
    //     （overflow 滚动），光看容器永远看不见内容长高，所以必须连 firstElementChild 一起看；回调只自增纪元。
    //   ② scrollHeight 直接进指纹：它是 O(1) 读，且正是「内容总高」本身，RO 回调异步晚一帧时它当场就能看见。
    // 2026-11-28 补第二刀（用户点头「回调直接调 renderMarkers」）：RO 只作废缓存不够——标记要等下一次
    //   重画才归位。这里加一个**外层钩子**：watchLayout 在模块外层，onLayoutChange 在 apply() 内层
    //   （外层够不着内层，直接写会 ReferenceError），所以由 apply() 里把 onLayoutChange 赋进来。
    //   走 onLayoutChange 而不是 renderMarkers(true)：它有 rAF 合并＋owner 守卫＋非同步重建，
    //   与本文件既有先例一致（L5092 输入区那个 ResizeObserver 也是接 onLayoutChange）。
    var LAYOUT_NOTIFY = null
    var LAYOUT_EPOCH = 0
    var LAYOUT_RO = null, LAYOUT_EL = null, LAYOUT_KID = null
    function watchLayout(scroller) {
      if (typeof ResizeObserver !== 'function' || !scroller) return
      var kid = scroller.firstElementChild
      if (LAYOUT_RO && LAYOUT_EL === scroller && LAYOUT_KID === kid) return
      try {
        if (LAYOUT_RO) LAYOUT_RO.disconnect()
        LAYOUT_RO = new ResizeObserver(function () {
          LAYOUT_EPOCH++
          if (LAYOUT_NOTIFY !== null) { try { LAYOUT_NOTIFY() } catch (_) { /* ignore */ } }
        })
        LAYOUT_RO.observe(scroller)
        if (kid) LAYOUT_RO.observe(kid)
        LAYOUT_EL = scroller; LAYOUT_KID = kid
      } catch (_) { LAYOUT_RO = null; LAYOUT_EL = null; LAYOUT_KID = null }
    }
    // 【第三十一刀·Highlight 样式合并写 2026-12-05】原来每条批注都往 `#dshap-hl-style` 的
    //   textContent 上追加/替换一条规则(:7821/:7837)——改 `<style>` 文本＝**整张样式表作废、
    //   全文档元素样式标记待重算**，19 条批注就是 19 次全量失效，而紧接着的 quoteRects /
    //   getClientRects 又要读布局，那次布局必须把这笔账当场付清。现改成**一拍合并一次**：
    //   循环里只登记，微任务里一次性写。用微任务(不是 setTimeout)是因为 buildMarkersCore
    //   整个是同步任务，微任务正好在本拍尾、浏览器绘制之前跑 ⇒ 颜色不会晚一帧，用户看不出差别。
    //   `CSS.highlights.set()` 仍在原处同步做（Range 立刻生效），这里只挪了「规则文本」的写入时机。
    var HL_PENDING = {}
    var HL_QUEUED = false
    function hlRule(name, rule, sig) {
      var st = document.getElementById('dshap-hl-style')
      if (!st) { st = document.createElement('style'); st.id = 'dshap-hl-style'; (document.head || document.documentElement).appendChild(st) }
      // attribute **当场写**：大纲圆点/列表/劈叉检查都拿它当唯一色源(:4497)，而小标创建就在
      //   同一条循环里 —— 推迟一微任务会让它们读到上一轮的空值、串回兜底色。
      //   setAttribute 只是元素属性，不触碰样式表，不会引起全文档重算；真正贵的只有 textContent。
      if (st.getAttribute('data-' + name) === sig) return
      st.setAttribute('data-' + name, sig)
      HL_PENDING[name] = rule
      if (HL_QUEUED) return
      HL_QUEUED = true
      var flush = function () {
        HL_QUEUED = false
        var names = Object.keys(HL_PENDING)
        if (names.length === 0) return
        var el = document.getElementById('dshap-hl-style')
        if (!el) { HL_PENDING = {}; return }
        var txt = String(el.textContent), wrote = 0
        for (var i = 0; i < names.length; i++) {
          var nm = names[i], r = HL_PENDING[nm]
          // 已有同字面规则就跳过（重复画同一批注时 19 条全中，一次都不必写）
          if (txt.indexOf(r) >= 0) continue
          if (txt.indexOf('::highlight(' + nm + ')') >= 0) txt = txt.replace(new RegExp('::highlight\\(' + nm + '\\)\\{[^}]*\\}'), r)
          else txt += r + '\n'
          wrote++
        }
        HL_PENDING = {}
        if (wrote > 0) { el.textContent = txt; try { window.__dshapHlWrote = (window.__dshapHlWrote | 0) + wrote } catch (_) { /* ignore */ } }
      }
      if (typeof queueMicrotask === 'function') queueMicrotask(flush)
      else Promise.resolve().then(flush)
    }
    var RECT_MEMO = (typeof WeakMap === 'function') ? new WeakMap() : null
    function quoteRects(range, saved) {
      if (!RECT_MEMO || !saved || saved.sourceUrl) return quoteRectsRaw(range, saved)
      var scroller = document.querySelector('[data-conversation-scroll]')
      watchLayout(scroller)
      var stop = scroller ? scroller.scrollTop : 0
      var sleft = scroller ? scroller.scrollLeft : 0
      // 指纹必须含视口/容器宽度（上一刀留下的第 3 条否定证据：窗口缩放检测不到）。
      //   拖窗口、浏览器缩放(Ctrl+±)、侧栏折叠都会挪动**文档坐标本身**，光看条数看不出来。
      //   这些都是 O(1) 属性读；本函数已经在读 scrollTop（同样要求布局最新），多读不额外触发布局。
      //   scrollHeight＝内容总高（图片撑开/字体换脸当场可见）；LAYOUT_EPOCH＝RO 报过的重排次数。
      var fp = (scroller ? scroller.childElementCount : -1) + '/' + window.innerWidth + 'x' + window.innerHeight
        + '/' + (scroller ? scroller.clientWidth : 0) + '@' + (window.devicePixelRatio || 1)
        + '#' + LAYOUT_EPOCH + '~' + (scroller ? scroller.scrollHeight : 0)
      var hit = RECT_MEMO.get(range)
      if (hit && hit.fp === fp && (Date.now() - hit.at) < 400) {
        var dy = hit.stop - stop, dx = hit.sleft - sleft
        var out2 = []
        for (var k = 0; k < hit.rects.length; k++) {
          var h = hit.rects[k]
          out2.push(new DOMRect(h.left + dx, h.top + dy, h.width, h.height))
        }
        return out2
      }
      var fresh = quoteRectsRaw(range, saved)
      try {
        var store = []
        for (var s = 0; s < fresh.length; s++) store.push({ left: fresh[s].left, top: fresh[s].top, width: fresh[s].width, height: fresh[s].height })
        RECT_MEMO.set(range, { rects: store, stop: stop, sleft: sleft, fp: fp, at: Date.now() })
      } catch (_) { /* ignore */ }
      return fresh
    }
    function quoteRectsRaw(range, saved) {
      var rects = Array.from(range.getClientRects())
      if (!saved.sourceUrl) return rects
      var clip = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
      var node = range.commonAncestorContainer
      var el = node instanceof Element ? node : node.parentElement
      for (; el && el !== document.body; el = el.parentElement) {
        var style = getComputedStyle(el)
        var box = el.getBoundingClientRect()
        if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
          clip.left = Math.max(clip.left, box.left); clip.right = Math.min(clip.right, box.right)
        }
        if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
          clip.top = Math.max(clip.top, box.top); clip.bottom = Math.min(clip.bottom, box.bottom)
        }
      }
      return rects.map(function (r) {
        var left = Math.max(r.left, clip.left), top = Math.max(r.top, clip.top)
        return new DOMRect(left, top, Math.max(0, Math.min(r.right, clip.right) - left), Math.max(0, Math.min(r.bottom, clip.bottom) - top))
      }).filter(function (r) { return r.width > 0 && r.height > 0 })
    }

    // 【第一百零六刀·2026-12-06】用户原话：「点两次，都弹 dsh-resource://file/absolute/…png，这是不对的」
    //   盘上核查：25 条批注的 text 里一条都不含 dsh-resource；这串东西是图片附件在宿主里的地址
    //   （宿主把上传图片存成 dsh-resource://file/absolute/<路径>）。标注落在图片块上时它会作为
    //   sourcePath 被带出来，quoteWithSource 原样拼进面板/草稿 ⇒ 用户看到一长串鬼地址。
    //   这里只改「显示成什么」，不动锚点、不动定位用的原文。
    //   退让口：localStorage dshap.rawpath='1' → 恢复原样（显示完整地址）。
    function cleanQuoteLabel(s) {
      var raw = String(s === undefined || s === null ? '' : s)
      if (raw === '') return ''
      try {
        if (localStorage.getItem('dshap.rawpath') === '1') return raw
      } catch (_r106) { /* ignore */ }
      var m = /dsh-resource:\/\/file\/[^?#]*?([^\/\\?#]+)$/.exec(raw)
      if (m !== null) return '图片 ' + m[1]
      return raw
    }
    function quoteWithSource(q) {
      if (q.sourcePath) return '[' + cleanQuoteLabel(q.sourcePath) + ']\n' + cleanQuoteLabel(q.text)
      return cleanQuoteLabel(q.text)
    }

    // 2026-11-28 全局文本扫描兜底（用户实测读数：行源=chat-flow-assistant 行数=76→91，
    // 四条批注全部「整页=Y 行内=N」——原文在 document.body 里，却不在任何带
    // data-chat-flow-kind 的节点里 ⇒ 宿主把正文放在了不带该属性的节点里，
    // 「认消息行」这条路从根上失效）。这里不再认行：按文本节点累计（空白不敏感）
    // 找唯一命中，命中后向上回推最近的可定位块。出现 ≥2 次仍然放弃，
    // 保持 v1.3.6「绝不跨消息模糊匹配」纪律不变。
    function globalTextHit(needle) {
      var comp = String(needle || '').replace(/\s+/g, '')
      if (comp.length < 4) return null
      var root = document.querySelector('[data-conversation-scroll]') || document.body
      if (root === null) return null
      // 2026-11-28 用户读数「要等 2-3 秒才能到」「是不是每次都在重新扫描整个 DOM」——是。
      //   下面这段 TreeWalker 每次都把整页文本节点重读一遍并拼成巨型串（最贵的一刀）。
      //   浏览器 Ctrl+F 之所以瞬时＝复用索引。这里加一份**短时效索引缓存**：
      //   400ms 内、且根节点的直接子元素数没变（宿主挂/卸消息必然改它）→ 直接复用，
      //   一次跳转从"整页重扫"降为"几次 indexOf"。DOM 一变即作废，不会拿旧索引定位错行。
      var cache = globalTextHit._cache || (globalTextHit._cache = {})
      var now = Date.now()
      //   指纹只用 childElementCount（O(1)）：宿主挂/卸一条消息必然改它；
      //   行内流式改字不改条数，但 400ms 时效兜住，不会拿旧索引定位错行。
      //   （别用 root.textContent.length 当指纹——那本身就是一次整页读串，等于没省。）
      var fingerprint = String(root.childElementCount)
      var nodes, acc, starts
      if (cache.root === root && cache.fp === fingerprint && (now - cache.at) < 400) {
        nodes = cache.nodes; acc = cache.acc; starts = cache.starts
      } else {
        // 2026-11-30 判定器定罪（_ann_probe3 降级场景：目标行已卸载，点「跳正文」却 return true）：
        //   TreeWalker 从 body 起扫，把**我们插件自己的大纲面板/展开区显示的原文副本**也编进了索引
        //   （hint.row 读数＝#dshap-list 内 DIV「再后面的回复：第三条候选句子在这里出现。」）
        //   → 命中自己 → scrollIntoView 滚到面板 = 用户读数「点了完全没反应」。
        //   与 :2871 跳转取证分支同一病（那边克隆 body 剔 dsh* 节点已修），这条兜底漏了。
        //   姿势注意（同款最小复现实测 Edge）：createTreeWalker 的函数 filter 对元素 REJECT
        //   **没有剪掉子树文本**（with-filter 仍命中 #dshap-test 内 DIV）→ 改为收集后逐节点
        //   closest 排除插件根（有 400ms 索引缓存，成本只付一次）。
        var _isPluginNode = function (el) {
          try {
            if (el === null) return true
            return el.closest('[data-annotation-for-dsh],[id^="dshap"],[id^="dsh-ann"],[class*="dsh-ann"],[class*="dshap"]') !== null
          } catch (_) { return false }
        }
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
        nodes = []
        acc = ''
        starts = []
        var n
        while ((n = walker.nextNode()) !== null) {
          var v = String(n.nodeValue || '')
          if (v.length === 0) continue
          if (_isPluginNode(n.parentElement)) continue
          starts.push(acc.length)
          nodes.push(n)
          acc += v.replace(/\s+/g, '')
          if (acc.length > 4000000) break
        }
        cache.root = root; cache.fp = fingerprint; cache.nodes = nodes; cache.acc = acc; cache.starts = starts; cache.at = now
      }
      // 2026-11-28 v1.7.4（用户读数「v1.7.4 刷新了，色块还是没画出来，位置去不到」）：
      // 上一版这里「≥2 次命中直接放弃」。你自己发出去的批注块里带着原文的副本
      // （「1. 原文…」），所以这条原文在页面上天然 ≥2 份 → 被这道闸自己毙掉，
      // 兜底等于没生效。现在改成：数出命中次数并打出来，**取第一处不是用户气泡的命中**；
      // 分不清就取最后一处（助手回复通常排在批注之后）。
      var hits = []
      var scan = acc.indexOf(comp)
      while (scan !== -1 && hits.length < 8) { hits.push(scan); scan = acc.indexOf(comp, scan + 1) }
      if (hits.length === 0) return null
      try {
        if (Date.now() - lastDiagLogAt > 3000) {
          lastDiagLogAt = Date.now()
          console.log('[annotation全局兜底] 原文片段=', comp.slice(0, 18), ' 命中次数=', hits.length)
        }
      } catch (_) { /* ignore */ }
      var at = hits[hits.length - 1]
      var end = 0
      var pick = function (pos) {
        var lo = 0
        var hi = nodes.length - 1
        while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1 }
        var off = 0
        var raw = String(nodes[lo].nodeValue || '')
        var seen = starts[lo]
        for (var i = 0; i < raw.length && seen < pos; i++) { if (!/\s/.test(raw[i])) { seen++; off = i + 1 } }
        return [nodes[lo], Math.min(off, raw.length)]
      }
      // 多处命中时优先取**不在用户气泡里**的那处（用户发的批注块含原文副本）。
      // 2026-11-28 修正：上一版这里调了 pickOwner / insideUserBubble 两个盘上不存在的函数
      // → ReferenceError 被外层 try 吞掉 → 整个兜底是死代码，用户刷新后毫无变化。
      // 现在只用本函数内已定义的 pick。
      // 多处命中选哪处：2026-11-30 用户读数（pic-0825 标到了我回复里**引用**这句话的片段，
      // pic-0756 的独立短消息才是他标的原文）——旧规则"第一个非用户侧"在"助手长回复引用了原文"
      // 时必挑错。新规则：非用户侧候选里，取**所在行去空白长度与原文长度差最小**的一处
      // （独立消息行≈原文长；引用它的长消息差得远）。找不到行祖先的候选退回旧行为。
      var isUserSide = function (el) {
        var p = el
        while (p !== null && p !== root) {
          var k = ''
          try { k = String(p.getAttribute && (p.getAttribute('data-chat-flow-kind') || p.getAttribute('data-focus-anchor-kind') || '')).toLowerCase() } catch (_) { k = '' }
          if (k.indexOf('user') >= 0 || k.indexOf('human') >= 0) return true
          p = p.parentElement
        }
        return false
      }
      var rowOf = function (el) {
        var p = el
        while (p !== null && p !== root) {
          try { if (p.hasAttribute && (p.hasAttribute('data-chat-flow-kind') || p.hasAttribute('data-chat-anchor-key') || p.hasAttribute('data-time-hover-root'))) return p } catch (_) { return null }
          p = p.parentElement
        }
        return null
      }
      var at = hits[hits.length - 1], bestScore = -1, gotRowPick = false
      for (var hi2 = 0; hi2 < hits.length; hi2++) {
        var ownerNode = pick(hits[hi2])[0]
        if (ownerNode === null || ownerNode === undefined) continue
        if (isUserSide(ownerNode)) continue
        var rw = rowOf(ownerNode)
        if (rw === null) { if (!gotRowPick) { at = hits[hi2]; } continue }
        var rl = String(rw.textContent || '').replace(/\s+/g, '').length
        var score = Math.abs(rl - comp.length)
        if (bestScore === -1 || score < bestScore) { bestScore = score; at = hits[hi2]; gotRowPick = true }
      }
      end = at + comp.length
      var a = pick(at)
      var b = pick(end - 1)
      var range = document.createRange()
      try { range.setStart(a[0], a[1]); range.setEnd(b[0], b[1] + 1) } catch (_) { return null }
      var anchor = a[0].parentElement
      while (anchor !== null && anchor !== root) {
        if (anchor.hasAttribute && (anchor.hasAttribute('data-chat-flow-kind') || anchor.hasAttribute('data-chat-anchor-key') || anchor.hasAttribute('data-time-hover-root'))) break
        anchor = anchor.parentElement
      }
      return { range: range, row: (anchor === null || anchor === root) ? a[0].parentElement : anchor }
    }

    function assistantRows() {
      // 2026-11-28 放宽（用户实测读数「行源=chat-flow-assistant 行数=8 整页=Y 行内=N」：
      // 原文在页面里，却不在 `[data-chat-flow-kind="assistant-step"]` 这 8 个壳里 →
      // 宿主把正文放在 kind 名含 assistant 的**别的节点**（如 assistant-message）或它的父层里。
      // 旧版只认精确等于 assistant-step，找不到就是全错。现在先按「kind 含 assistant」取，
      // 取不到再退回原来的精确匹配与旧版视图，行为对老宿主不变。
      var wide = document.querySelectorAll('[data-chat-flow-kind*="assistant"]')
      if (wide.length > 0) return Array.prototype.slice.call(wide)
      var modern = document.querySelectorAll('[data-chat-flow-kind="assistant-step"]')
      if (modern.length > 0) return Array.prototype.slice.call(modern)
      var focus = focusMessageRows().filter(isFocusAssistantRow)
      if (focus.length > 0) return focus
      return Array.prototype.slice.call(document.querySelectorAll('[data-time-hover-root]'))
        .filter(isAssistantRow)
    }

    /** 全部消息行（用户 + 助手 + 其它节点）：新版走 data-chat-flow-kind，
     *  旧版回退 data-time-hover-root；focus-chat 视图单独按 DOM 顺序收集
     *  （会话视图 tab 切换时主视图会卸载，两种结构不同时存在）。
     *  用于气泡装饰、批注条目回溯。 */
    // 【第三十五刀·视口裁剪 2026-12-05】用户原话「下第一刀吧，改 allMessageRows 加视口裁剪」。
    //   读数依据：冻结那一拍插件自记 rows=9001（dshap.slowTicks t=16:42:22），小会话 rows=161/224 时 0 条长任务
    //   ⇒ 成本的分母＝挂载行数。近处的行才是用户看得见的行。
    //   做法：不逐行 getBoundingClientRect（9001 次 rect 本身就是一次布局风暴），改用**二分**——
    //   聊天流按文档顺序自上而下，rect.top/bottom 单调，两次二分 ≈ 26 次 rect 就能框出视口±M 的行。
    //   nearOnly 只在"每轮重扫"的调用点传 true；跳转链 / findPrevAnnotationItems 等要全量的照旧不裁。
    //   关掉的口子：localStorage `dshap.cull` = '0' ⇒ 立刻恢复全量（不用改代码）。
    var CULL_MARGIN = 2000
    function cullEnabled() {
      try { return localStorage.getItem('dshap.cull') !== '0' } catch (_) { return true }
    }
    function cullNearby(rows) {
      // 返回与视口相交（上下各留 CULL_MARGIN）的连续一段；拿不到可靠区间就原样返回，绝不返回空。
      if (!cullEnabled() || rows.length < 400) return rows
      try {
        var vh = window.innerHeight || 800
        var n = rows.length
          try { dshapJT('search n=' + n) } catch (_) { /* ignore */ }
        var lo = 0, hi = n - 1, first = 0, mid, r
        while (lo <= hi) {
          mid = (lo + hi) >> 1
          r = rows[mid].getBoundingClientRect()
          if (r.bottom < -CULL_MARGIN) lo = mid + 1
          else { first = mid; hi = mid - 1 }
        }
        lo = first; hi = n - 1
        var beyond = n
        while (lo <= hi) {
          mid = (lo + hi) >> 1
          r = rows[mid].getBoundingClientRect()
          if (r.top > vh + CULL_MARGIN) { beyond = mid; hi = mid - 1 }
          else lo = mid + 1
        }
        var out = rows.slice(first, beyond)
        var st = { all: n, kept: out.length, from: first, to: beyond - 1, applied: out.length > 0 ? 1 : 0 }
        window.__dshapCullStat = st
        try { localStorage.setItem('dshap.cullStat', JSON.stringify({ all: st.all, kept: st.kept, t: Date.now() })) } catch (_) { /* ignore */ }
        return out.length > 0 ? out : rows
      } catch (_) { return rows }
    }
    // 【第四十刀·2026-12-05 布局缓存】第 39 刀摊薄了"助手行扫描"，但每拍仍要做一次
    //   `querySelectorAll('[data-chat-flow-kind]')`（22 万节点属性全扫，无索引）＋ 25 次
    //   getBoundingClientRect（强制同步布局）。读数依据：decorateAll 240~304ms/拍、~250ms 一拍、
    //   work=0 ⇒ 这一拍里除了 83 行循环，只剩这两件 O(文档) 的事。
    //   做法：只给"周期裁剪路径"加 700ms 缓存——期限内直接复用上一次的行数组，不 QSA 不读 rect。
    //   代价：周期装饰最多晚 700ms 看到新行（发送链有各自的即时装饰，不走这条缓存）。
    //   关掉的口子：localStorage `dshap.cull` = '0'（连裁剪一起恢复全量）。
    var _cullCache = null
    var CULL_CACHE_MS = 700
    // 【第四十六刀·第一半 2026-12-05】为"屏外行跳过排版"铺路：行数没变的一拍，连 QSA(23万节点属性全扫)
    //   和二分里的 25 次 getBoundingClientRect 都不该做——读了屏外行的几何，就等于命令浏览器把
    //   省下来的布局全部补回来（v1.7.35 反向优化的病根，读数 q=2302ms）。
    //   判据用 childElementCount：它是**静态 DOM 计数，不触发布局**，可以每拍问。
    //   行数一致 ⇒ 复用上一拍的行数组与可见区间，最长放宽到 3000ms；行数一变立刻重算（不迟于 700ms 路径）。
    var CULL_STABLE_MS = 3000
    function flowRowCount() {
      try {
        var f = document.querySelector('[data-chat-flow-kind]')
        var p = (f && f.parentNode) || null
        return p && typeof p.childElementCount === 'number' ? p.childElementCount : -1
      } catch (_) { return -1 }
    }
    function allMessageRows(nearOnly) {
      var _now = Date.now()
      if (nearOnly === true && cullEnabled() && _cullCache !== null && _now - _cullCache.at < CULL_CACHE_MS) {
        allMessageRows._hit = true
        return _cullCache.rows
      }
      allMessageRows._hit = false
      var modern = document.querySelectorAll('[data-chat-flow-kind]')
      if (modern.length > 0) {
        var arr = Array.prototype.slice.call(modern)
        if (nearOnly === true) {
          var _cnt = flowRowCount()
          if (_cullCache !== null && _cnt > 0 && _cnt === _cullCache.cnt && _now - _cullCache.at < CULL_STABLE_MS) {
            // 行数没变：沿用上一拍的裁剪结果与时间戳，省掉本拍的 QSA + rect
            _cullCache.at = _now
            _cullCache.stable = (_cullCache.stable || 0) + 1
            allMessageRows._hit = true
            // 判定器读数：stable＝连续多少拍完全没做 QSA / 没读几何（每 10 拍落一次盘，不每拍碰 localStorage）
            if (_cullCache.stable % 10 === 0) {
              try { localStorage.setItem('dshap.cullHit', JSON.stringify({ stable: _cullCache.stable, cnt: _cnt, kept: _cullCache.rows.length, t: Date.now() })) } catch (_) { /* ignore */ }
            }
            return _cullCache.rows
          }
          var out = cullNearby(arr)
          _cullCache = { at: _now, rows: out, cnt: _cnt, stable: 0 }
          return out
        }
        return arr
      }
      var focus = focusMessageRows()
      if (focus.length > 0) return focus
      return Array.prototype.slice.call(document.querySelectorAll('[data-time-hover-root]'))
    }

    /** 【净文本刀 2026-12-09】坐标缓存专用：行文本跳过本插件自己的标号徽标 .dsh-ann-num。
        真凶结案＝标号是 inline 插进正文文字流的（@L10669 起），el.textContent 会把标号数字读进去
        （实测样本「克隆回3复段落 3997…」＝第 3 号徽标插在行首第 3 字之后）⇒ 写缓存那拍与读缓存那拍
        标号数/位置一变，行文本就对不上，坐标整批判脏（badHead=21）。
        全文件 188 处 textContent、22 个 rangeFromOffset 调用点共用同一个「含标号偏移空间」，动不得；
        故只给缓存路径另配一套自洽的净文本 + 净 range。 */
    function rowTextClean(el) {
      if (!el) return ''
      var out = ''
      var kids = el.childNodes
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i]
        if (k.nodeType === 1 && k.classList && k.classList.contains('dsh-ann-num')) continue
        // 【补刀】标号可能嵌在行内更深一层（取证读数证明：只跳直接子层时现值仍带标号数字）
        if (k.nodeType === 1) { out += rowTextClean(k); continue }
        out += (k.textContent || '')
      }
      return out
    }
    /** 与 rowTextClean 同一偏移空间的 Range 构造：走文本节点时拒绝 .dsh-ann-num 子树。 */
    function rangeFromOffsetClean(el, offset, length) {
      var nodes = []
      try {
        var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
          acceptNode: function (tn) {
            var p = tn.parentElement
            while (p && p !== el) {
              if (p.classList && p.classList.contains('dsh-ann-num')) return NodeFilter.FILTER_REJECT
              p = p.parentElement
            }
            return NodeFilter.FILTER_ACCEPT
          }
        })
        var n
        while ((n = walker.nextNode()) !== null) nodes.push(n)
      } catch (_) { return null }
      var pos = 0
      for (var j = 0; j < nodes.length; j++) {
        var len = (nodes[j].nodeValue || '').length
        if (offset < pos + len) {
          try {
            var rg = document.createRange()
            rg.setStart(nodes[j], offset - pos)
            var remain = length, jj = j, inner = offset - pos
            while (remain > 0 && jj < nodes.length) {
              var l2 = (nodes[jj].nodeValue || '').length
              if (remain <= l2 - inner) { rg.setEnd(nodes[jj], inner + remain); remain = 0; break }
              remain -= (l2 - inner); jj++; inner = 0
            }
            if (remain === 0) return rg
          } catch (_) { /* ignore */ }
          return null
        }
        pos += len
      }
      return null
    }
    /** 由字符偏移在元素内构造 Range（跨文本节点）。 */
    function rangeFromOffset(el, offset, length) {
      var nodes = []
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      var n
      while ((n = walker.nextNode()) !== null) nodes.push(n)
      var pos = 0
      for (var i = 0; i < nodes.length; i++) {
        var len = (nodes[i].nodeValue || '').length
        if (offset < pos + len) {
          var range = document.createRange()
          range.setStart(nodes[i], offset - pos)
          var remain = length
          var j = i
          var inner = offset - pos
          while (remain > 0) {
            var l = (nodes[j].nodeValue || '').length
            var take = Math.min(remain, l - inner)
            remain -= take
            if (remain === 0) { range.setEnd(nodes[j], inner + take); break }
            j++
            inner = 0
          }
          return range
        }
        pos += len
      }
      return null
    }

    function findRangeIn(el, quote) {
      var full = ''
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      var n
      while ((n = walker.nextNode()) !== null) full += n.nodeValue || ''
      var start = full.indexOf(quote)
      if (start === -1) return null
      return rangeFromOffset(el, start, quote.length)
    }

    /** 空白完全剥离匹配：返回 quote 在 full 中的所有原始偏移区间 [{start,end}]。
     *  解决选区文本跨块级元素（GenUI 表格单元格等）带出 \n、而 DOM textContent
     *  无此空白导致的匹配失败（此前会掉进宽松匹配命中旧轮次）。 */
    // 2026-11-30 性能刀（切换「显示全部标注」实测 11s；CDP profile 读数：本函数
    // self 532ms/1363ms＝40%，调用树 markersSignature→locateQuote 逐条 × 逐行重建
    // 归一化表）。两处提速，语义不变：
    //  ① 建表用 charCodeAt 判空白＋数组 join，替掉逐字符正则 test 和字符串 +=；
    //  ② 按行元素缓存 {src,nf,map}：同一行被几百条批注反复扫时，文本没变直接复用。
    //    React 重渲染换元素 → 缓存随元素消失；元素没变文本变了 → src 比对不符重建。
    function wsCode(ch) {
      return ch <= 32 || ch === 0xa0 || ch === 0x1680 || (ch >= 0x2000 && ch <= 0x200a) ||
        ch === 0x2028 || ch === 0x2029 || ch === 0x202f || ch === 0x205f || ch === 0x3000 || ch === 0xfeff
    }
    function allNormSpans(full, quote, elCache) {
      var nq = quote.replace(/\s+/g, '')
      if (nq === '') return []
      var nf = ''
      var map = []
      var cc = null
      if (elCache !== undefined && elCache !== null && elCache.__dshapNorm && elCache.__dshapNorm.src === full) cc = elCache.__dshapNorm
      if (cc !== null) { nf = cc.nf; map = cc.map } else {
        var arr = []
        for (var i = 0; i < full.length; i++) {
          if (!wsCode(full.charCodeAt(i))) { arr.push(full[i]); map.push(i) }
        }
        nf = arr.join('')
        if (elCache !== undefined && elCache !== null) { try { elCache.__dshapNorm = { src: full, nf: nf, map: map } } catch (_) { /* ignore */ } }
      }
      var out = []
      var idx = nf.indexOf(nq)
      while (idx !== -1) {
        out.push({ start: map[idx], end: map[idx + nq.length - 1] + 1 })
        idx = nf.indexOf(nq, idx + 1)
      }
      return out
    }

    function findNormSpan(full, quote) {
      var spans = allNormSpans(full, quote)
      return spans.length > 0 ? spans[0] : null
    }

    /** 批注芯片差异变体：选区文本里芯片是「Annotation N」（无冒号），而消息行
     *  渲染文本可能是「Annotation N：」（React 重渲染后冒号恢复）——匹配失败时
     *  用变体重试，抹平该差异。 */
    function quoteVariants(quote) {
      var out = [quote]
      var re = /Annotation[\s\u200b\u200c\u200d\u00ad]*(\d+)/gi
      var m
      while ((m = re.exec(quote)) !== null) {
        out.push(quote.slice(0, m.index) + 'Annotation ' + m[1] + '：' + quote.slice(m.index + m[0].length))
      }
      return out
    }

    function allPositionsOf(el, quote) {
      var full = el.textContent || ''
      var out = []
      var idx = full.indexOf(quote)
      while (idx !== -1) {
        out.push(idx)
        idx = full.indexOf(quote, idx + 1)
      }
      return out
    }

    function ctxScore(full, pos, len, ctx) {
      if (ctx === null) return 0
      var before = full.slice(Math.max(0, pos - 24), pos)
      var after = full.slice(pos + len, pos + len + 24)
      var s = 0
      for (var i = 0; i < Math.min(before.length, ctx.before.length); i++) {
        if (before[i] === ctx.before[i]) s++
      }
      for (var j = 0; j < Math.min(after.length, ctx.after.length); j++) {
        if (after[j] === ctx.after[j]) s++
      }
      return s
    }

    /** 由 Range 起点算出它在元素文本内的绝对字符偏移（真实位置）。 */
    function offsetOfRangeInRow(row, range) {
      try {
        var walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        var n
        var pos = 0
        while ((n = walker.nextNode()) !== null) {
          var len = (n.nodeValue || '').length
          if (n === range.startContainer) return pos + range.startOffset
          pos += len
        }
      } catch (_) { /* fallthrough */ }
      return -1
    }

    /** 宽松定位：token 式匹配，双向容忍空白差异。 */
    function findRangeFlexible(el, quote) {
      var qNorm = quote.replace(/\s+/g, ' ').trim()
      if (qNorm === '') return null
      var tokens = qNorm.split(' ').filter(function (t) { return t !== '' })
      if (tokens.length === 0) return null
      var nodes = []
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      var n
      while ((n = walker.nextNode()) !== null) nodes.push(n)
      var stream = []
      for (var i = 0; i < nodes.length; i++) {
        var text = nodes[i].nodeValue || ''
        for (var k = 0; k < text.length; k++) stream.push({ node: nodes[i], offset: k, ch: text[k] })
      }
      var t = 0
      var ti = 0
      var startNode = null
      var startOff = 0
      var endNode = null
      var endOff = -1
      var seenGap = false
      for (var s = 0; s < stream.length && t < tokens.length; s++) {
        var ch = stream[s].ch
        var isWs = /\s/.test(ch)
        if (isWs) {
          if (ti === 0) seenGap = true
          continue
        }
        if (ti === 0) {
          if (t > 0 && !seenGap) seenGap = true
          if (ch === tokens[t][0]) {
            if (t === 0) { startNode = stream[s].node; startOff = stream[s].offset }
            ti = 1
          } else {
            seenGap = true
            continue
          }
          if (tokens[t].length === 1) {
            endNode = stream[s].node
            endOff = stream[s].offset
            t++
            ti = 0
            seenGap = false
          }
          continue
        }
        if (ch === tokens[t][ti]) {
          ti++
          if (ti === tokens[t].length) {
            endNode = stream[s].node
            endOff = stream[s].offset
            t++
            ti = 0
            seenGap = false
          }
        } else {
          ti = 0
          if (ch === tokens[t][0]) {
            if (t === 0) { startNode = stream[s].node; startOff = stream[s].offset }
            ti = 1
            if (tokens[t].length === 1) {
              endNode = stream[s].node
              endOff = stream[s].offset
              t++
              ti = 0
              seenGap = false
            }
          }
        }
      }
      if (t === tokens.length && startNode !== null) {
        var range = document.createRange()
        range.setStart(startNode, startOff)
        range.setEnd(endNode, endOff + 1)
        return range
      }
      return null
    }

    /** 定位批注的 Range：消息 seq 锚定优先，空白不敏感重搜兜底。 */
    // 2026-11-28 性能（用户原话「是不是每次都在重新扫描整个 DOM」「要等 2-3 秒才能到」）：
    //   同一次重画里 markersSignature 与 buildMarkers 会对**同一条原文各定位一遍**，跳转重试再翻倍。
    //   range 只含节点引用＋偏移，滚动不改它 → 复用安全。命中判据全是 O(1) 断言：
    //   两端节点仍挂在页上 ＋ 取出的文本仍等于原文；任一不成立当场作废、立刻真定位。
    //   键里带锚点（seqKey/sourceUrl/textOffset）：同文本但锚不同的两条批注绝不串用彼此的落点。
    //   只做正缓存（"找不到"不进缓存），免得刚挂载出来的行被 400ms 的旧否定结果挡住。
    var LOCATE_MEMO = {}
    // 2026-11-30 用户读数「长上下文卡十几秒、越点越卡」：锚点没命中时的全行扫描＝条数×行数×行长。
    // 单次 locateQuote 里所有贵扫描共用这个截止时间戳；0＝不限（默认，其他调用方不受影响）。
    var LOCATE_BUDGET = { until: 0 }
    // 2026-12-03 「一拍内行文本只拉一次」（用户原话「继续 buildMarkers 那一刀，把最终这个卡顿的问题给我修复好」）。
    //   实测读数：slowTicks n=buildMarkers ms=5032/6015/5827 rows=4037 —— 定位每条批注都要对**全部行**各取一次
    //   textContent，同一段文本在这**同一拍**里被 DOM 遍历拉了 条数×行数 遍（200×4037≈80 万次）。归一化结果
    //   allNormSpans 已缓在行元素上（__dshapNorm），但那句 textContent 没人挡。这里按拍缓存：
    //   ROWTXT.on 只在 buildMarkers() 那一次同步执行期间为真 → 拍内 DOM 不可能变，缓存无需失效逻辑；
    //   拍结束 finally 立刻关掉并丢弃 WeakMap，滚动/翻页后的新 DOM 绝不吃到旧值（不缓存跨拍＝不带陈旧风险）。
    // 2026-12-03 第2刀（用户原话「别量了，直接改」；思路来自 Obsidian Sidebar Highlights：
    //   它的定位结果不每次重扫正文，且明确「code blocks are ignored on purpose」）。
    //   上一版只在一拍内缓存、拍末丢弃 WeakMap ⇒ 每次重建都从零 flatten 全部行。实测读数
    //   n=buildMarkers ms=6520 rows=4476 items=5 pulls=2256 hits=2256 —— 去重省了一半，时间没降，
    //   证明瓶颈是「跨拍重复 flatten」而不是「拍内重复」。现在 WeakMap 跨拍保留，用全局 DOM
    //   版本号作废：DOM 一变＝整表作废（宁可多作废，绝不拿陈旧文本去匹配），DOM 未变的重复操作
    //   （连点第 3、4 次那种）全部命中缓存。
    var ROWTXT = { on: false, m: null, hits: 0, pulls: 0, rev: 0, seen: -1 }
    function rowTextOf(el) {
      if (!ROWTXT.on) return el.textContent || ''
      if (ROWTXT.seen !== ROWTXT.rev) { ROWTXT.m = new WeakMap(); ROWTXT.seen = ROWTXT.rev }
      var m = ROWTXT.m || (ROWTXT.m = new WeakMap())
      var v
      try { v = m.get(el) } catch (_) { /* ignore */ }
      if (v === undefined) { v = el.textContent || ''; ROWTXT.pulls++; try { m.set(el, v) } catch (_) { /* ignore */ } }
      else ROWTXT.hits++
      return v
    }
    // DOM 变更版本戳：任何节点增删/文字改动 ⇒ rev++ ⇒ 上面的跨拍缓存当场整体作废
    // 【第二十七刀·2026-12-05 索引免自废刀】用户读数（pic-1205-0303）：「切过后视图会很卡，我打字会有延时」
    //   ＋ 控制台成串「本拍最贵条目 #17=3705ms / #18=3756 / #16=3817 / #13=3990 / #14=4023ms」＝**一条批注 3.7~4 秒**。
    //   真形状（:988 sessIdx）：重建索引＝把整条会话所有行的文字拼成一条大字符串（本机正文缓存 941 条）。
    //   而这个观察器挂在 documentElement 上，**我们自己往正文插小标也算一次 DOM 变化** ⇒
    //   画第 N 条 → 插小标 → rev++ → 索引作废 → 第 N+1 条把整页文字重拼一遍 → 再插小标……
    //   ＝每条都付一次全量重建，且自我维持（正是 :977-986 那段注释点过、当时只压了 TTL 没断根的病）。
    //   改法＝**只认宿主的变化**：一条记录里增删的节点若全是我方产物（小标 .dsh-ann-num、
    //   高亮样式 #dshap-hl-style、面板/浮层 [data-annotation-*] 等），就不动 rev。
    //   错位安全：索引可能因少算一个小标的字符而偏几位，命中方 fastLocateByIndex 本就有 stale 回验
    //   （把 Range 的文字取回来比对，对不上就当没命中、走原逐行慢路径）⇒ 最多退回旧慢路径，不可能画错位置。
    function __dshapOwnNode(n) {
      try {
        if (!n || n.nodeType !== 1) return false
        var e = n
        if (e.id === 'dshap-hl-style' || e.classList.contains('dsh-ann-num') ||
            e.hasAttribute('data-annotation-overlay') || e.hasAttribute('data-annotation-num-layer') ||
            (e.id || '').indexOf('dshap') === 0) return true
        var p = e.closest ? e.closest('[id^="dshap"],[class^="dsh-ann"],.dsh-ann-num,#dshap-panel') : null
        return !!p
      } catch (_) { return false }
    }
    try {
      if (document.documentElement) {
        new MutationObserver(function (recs) {
          // 我方插入不算 DOM 变化（本刀核心）；混合批次里只要有一个宿主节点就照常作废
          if (recs && recs.length) {
            var ownOnly = true
            for (var ri = 0; ri < recs.length && ownOnly; ri++) {
              var rc = recs[ri]
              if (rc.type === 'characterData') { ownOnly = false; break }
              var an = rc.addedNodes, rn = rc.removedNodes, ki = 0
              for (ki = 0; ki < an.length; ki++) { if (!__dshapOwnNode(an[ki])) { ownOnly = false; break } }
              for (ki = 0; ownOnly && ki < rn.length; ki++) { if (!__dshapOwnNode(rn[ki])) { ownOnly = false; break } }
            }
            if (ownOnly) { try { window.__dshapRevSkip = (window.__dshapRevSkip | 0) + 1 } catch (_) {}; return }
          }
          ROWTXT.rev = (ROWTXT.rev + 1) | 0
        }).observe(
          document.documentElement, { childList: true, subtree: true, characterData: true })
      }
    } catch (_) { /* ignore：拿不到 observer 就退化成「每拍都重拉」，不会算错 */ }
    // ── 2026-12-03 第3刀 v1.7.25（用户原话「做吧」）────────────────────────────
    // 思路搬自 Obsidian 插件 Sidebar Highlights（读了它的源码 _ref\sidebar-highlights）：
    //   它一秒到位靠两条——①扫的是**一整条字符串**（editor.getValue() + 原生正则），不是逐行 DOM；
    //   ②重复文本不要求唯一，用 src/utils/highlight-matching.ts 的 closest()：全部命中里挑
    //   「离存下来的 startOffset 最近的那个」。
    // 本机实测瓶颈（v1.7.24 读数）n=buildMarkers ms=6520 rows=4476 items=5 pulls=2256 hits=2256
    //   ——ROWTXT 已把 DOM 拉取去重（hits=pulls），时间却没降 ⇒ 真瓶颈是 allNormSpans 被跑了
    //   「条数×行数」遍（5×4476≈2.2 万次归一化扫描）。这里改成：一次拼成一条大字符串（按 DOM
    //   版本戳 rev 复用），quote 在字符串上 indexOf 收**全部**命中，按 textOffset 认领最近的，
    //   只在真正命中的那一两行上做 Range 精修。语义只增不减：没命中照旧走原来的慢路径。
    var SESSIDX = { rev: -1, text: '', rows: [], builtAt: 0, stale: 0, builds: 0 }
    // 【2026-12-04 卡顿第三刀·真身（用户原话「去找是哪一段导致的卡」「我就要这个秒到的感觉」）】
    //   L962 那个 MutationObserver 挂在 documentElement 上：页面上**任何**节点增删/文字改动都让
    //   ROWTXT.rev++，而**我们自己往正文里插小标也算**。索引一废，下一条批注就把整条会话的文字
    //   重拼成一条大字符串（本机实测 rows=5500；历史读数 n=buildMarkers ms=6520/rows=4476）——
    //   这一步不在 LOCATE_BUDGET(25ms) 里，一条就能吃掉 >150ms ⇒ 画循环当场放弃（用户截图
    //   「本拍超 150ms 预算，第 1/10 条起本轮放弃」）又立刻重排队 ⇒ 插一次废一次索引的自我维持
    //   死循环。跳转本身实测 19ms＝好的，卡的正是这段重建。
    //   改法＝索引最多 IDX_TTL 毫秒重建一次；这期间照用旧索引但打上 stale 标记，命中方
    //   (fastLocateByIndex)必须把 Range 的文字取回来回验，对不上就当没命中、走原来的逐行慢路径。
    //   ⇒ 错位的 Range 会被回验否掉＝不可能画错位置；功能一条不减，只是不再每拍重读整页。
    var IDX_TTL = 12000  // 【第一百零二刀】放回 12000：可靠性交给 rehostPoll 的重挂判定，不再靠短 TTL 去赌。
    //   定位结果 isConnected=false ⇒ buildMarkers 过滤掉 ⇒ 用户看到「标注没有了 / 不会马上显示」。
    //   代价：索引重建频次上升（每次最多 60ms 就 abort），卡顿可能回来一点，功能优先。
    // 【第一百零二刀·2026-12-06】重挂即作废索引（用户原话：「按你说的改用重挂作废索引吧」）。
    //   宿主换行节点（翻页 / 跳转 / 切会话）之后，上一拍索引里的 el 全是脱离文档的幽灵节点，
    //   fastLocateByIndex 会因 isConnected=false 返回 null ⇒ 标号不画、半天不出现（diag painted:0）。
    //   昨天我靠把 IDX_TTL 压到 2500ms 去赌「反正会重建」，代价是每 2.5 秒重拼上万行 = 打字卡。
    //   改成"认脸"：重建时把当时用的行元素记进 WeakSet；每 500ms 抽样 16 个当前行，
    //   过半没见过＝整批已经换过 ⇒ 当场清空索引 + 清定位负缓存，下一次查询立刻重建。
    //   于是 IDX_TTL 可以放回 12000（性能回来），标号仍然随挂随显。
    //   读数口：window.__dshapRehost 累计次数（0＝从没判定过重挂，可能是抽样太松）。
    var _rehostAt = 0
    function rehostPoll() {
      try {
        var _rn = Date.now()
        if (_rn - _rehostAt < 500) return
        _rehostAt = _rn
        var seenRP = (SESSIDX && SESSIDX.seen) || null
        if (!seenRP) return
        var rowsRP = document.querySelectorAll('[data-chat-flow-kind]')
        if (!rowsRP || !rowsRP.length) return
        var stepRP = Math.max(1, Math.floor(rowsRP.length / 16)), missRP = 0, totRP = 0
        for (var _ri = 0; _ri < rowsRP.length; _ri += stepRP) { totRP++; if (!seenRP.has(rowsRP[_ri])) missRP++ }
        if (totRP < 4) return
        if ((missRP / totRP) <= 0.5) return
        SESSIDX = { rev: -1, text: '', rows: [], builtAt: 0, stale: 1, builds: SESSIDX.builds | 0, seen: seenRP }
        try { window.__dshapRehost = (window.__dshapRehost | 0) + 1 } catch (_re1) { /* ignore */ }
        // 落盘口：我重启后读盘才能知道它到底判过几次（window 变量我读不到）
        try { localStorage.setItem('dshap.rehostStat', JSON.stringify({ n: (window.__dshapRehost | 0), rows: rowsRP.length, step: stepRP, miss: missRP, tot: totRP, t: Date.now() })) } catch (_re0) { /* ignore */ }
        try { LOCATE_MEMO = {} } catch (_re2) { /* ignore */ }
      } catch (_re3) { /* ignore */ }
    }
    function sessIdx() {
      rehostPoll()
      if (SESSIDX.rev === ROWTXT.rev && SESSIDX.text) { SESSIDX.stale = 0; return SESSIDX }
      var nowI = Date.now()
      if (SESSIDX.text && (nowI - SESSIDX.builtAt) < IDX_TTL) { SESSIDX.stale = 1; return SESSIDX }
      // 【第八十八刀·2026-12-06】盘上读数：一次长任务 14141ms，cur=locateQuoteImpl，
      //   n = locateQuoteImpl:16 / locateQuote:15 / harvest:41 ⇒ 平均 890ms/次。
      //   真身就是下面这段：索引一废就把整条会话重拼成一条大字符串。
      //   外面 rowTextOf 的缓存（ROWTXT）平时是关着的（只有 buildMarkers 期间 on=true），
      //   所以这里每拼一次＝一万多次真读 textContent。
      //   三处改：①IDX_TTL 1500→12000；②重建期间打开 ROWTXT 缓存；
      //   ③重建自带 60ms 预算，超了就退回旧索引（stale 带回验保险丝，不可能画错位置）。
      var _siWasOn = ROWTXT.on
      var _siSeen = null; try { _siSeen = new WeakSet() } catch (_siSw) { /* ignore */ }
      var _siT0 = Date.now()
      var rs = assistantRows(), starts = [], buf = ''
      var _siAbort = false
      try { ROWTXT.on = true } catch (_siOn) { /* ignore */ }
      for (var si = 0; si < rs.length; si++) {
        if (_siSeen) { try { _siSeen.add(rs[si]) } catch (_siAdd) { /* ignore */ } }
        starts.push({ el: rs[si], start: buf.length })
        buf += rowTextOf(rs[si]) + '\n'
        if (si > 0 && (si & 127) === 0 && (Date.now() - _siT0) > 60) { _siAbort = true; break }
      }
      try { ROWTXT.on = _siWasOn } catch (_siOff) { /* ignore */ }
      if (_siAbort && SESSIDX.text) {
        SESSIDX.stale = 1
        SESSIDX.builtAt = nowI
        try { window.__dshapIdxAbort = (window.__dshapIdxAbort | 0) + 1 } catch (_siA) { /* ignore */ }
        return SESSIDX
      }
      try { if (_siAbort) window.__dshapIdxAbort = (window.__dshapIdxAbort | 0) + 1 } catch (_siA2) { /* ignore */ }
      SESSIDX = { rev: ROWTXT.rev, text: buf, rows: starts, builtAt: nowI, stale: 0, builds: (SESSIDX.builds | 0) + 1, seen: (_siSeen || SESSIDX.seen) }
      try { window.__dshapIdxBuilds = SESSIDX.builds } catch (_) { /* ignore */ }
      return SESSIDX
    }
    function idxRowAt(rows, at) {   // 大字符串偏移 → 所属行（二分）
      var lo = 0, hi = rows.length - 1, r = null
      while (lo <= hi) {
        var mid = (lo + hi) >> 1
        if (rows[mid].start <= at) { r = rows[mid]; lo = mid + 1 } else hi = mid - 1
      }
      return r
    }
    // 快路径：整表一次 indexOf，重复文本按「离存下的偏移量最近」认领（Obsidian closest() 判据）。
    // 返回 null＝没命中或行内精修失败，调用方继续走原有慢路径（不比改前差）。
    function fastLocateByIndex(quote, saved) {
      try {
        if (!quote || quote.length < 6) return null
        var ix = sessIdx()
        if (!ix.text || !ix.rows.length) return null
        var hint = (saved && saved.textOffset >= 0) ? saved.textOffset : -1
        var at = -1, best = -1, bd = -1, n = 0
        while ((at = ix.text.indexOf(quote, at + 1)) !== -1) {
          n++
          var d = hint >= 0 ? Math.abs(at - hint) : at
          if (bd < 0 || d < bd) { bd = d; best = at }
          if (n > 500) break
        }
        if (best < 0) return null
        var rw = idxRowAt(ix.rows, best)
        if (rw === null) return null
        if (ix.stale) {
          // 旧索引里的行元素可能已被宿主重渲染换掉（节点还在内存里但不在页面上）⇒ 直接弃用，
          //   走逐行慢路径重新认领，绝不把标记画进脱离文档的节点（那样＝看不见的一块）。
          try { if (rw.el && rw.el.isConnected === false) return null } catch (_) { return null }
        }
        var rg = rangeFromOffset(rw.el, best - rw.start, quote.length)
        if (rg === null) return null
        // 【2026-12-04 与 IDX_TTL 配套的回验】拿来的可能是 TTL 内的旧索引：正文被编辑过、或我们
        //   自己往这行插过小标（数字进了文字 ⇒ 偏移整体挪位），Range 就会偏。把 Range 的文字取回
        //   来跟原文对一遍（空白不敏感，和主链判据一致），对不上＝当没命中，照旧走逐行慢路径。
        //   这条是"索引可以旧、位置不能错"的保险丝；新鲜索引(stale=0)一律不付费。
        if (ix.stale) {
          try {
            if (String(rg.toString() || '').replace(/\s+/g, '') !== String(quote).replace(/\s+/g, '')) return null
          } catch (_) { return null }
        }
        try { window.__dshapIdxHit = (window.__dshapIdxHit || 0) + 1 } catch (_) { /* ignore */ }
        return rg
      } catch (_) { return null }
    }
    // 2026-12-03「长对话第三四次越来越慢甚至卡死」对症刀：LOCATE_MEMO 原来只写不清
    // （删除只发生在同一条被再查到且过期时），每条缓存都攥着一个 Range，Range 引用 DOM 节点
    // ⇒ 宿主已卸载的旧行被钉住回收不掉 ⇒ 越用越重。这里封顶淘汰：先扔断开的死 Range，
    // 再按最旧删；缓存语义不变（命中照样复用），只是不再无限攒。
    var MEMO_MAX = 60
    function memoTrim() {
      try {
        var ks = Object.keys(LOCATE_MEMO)
        if (ks.length <= MEMO_MAX) return
        var dead = []
        for (var i = 0; i < ks.length; i++) {
          var e = LOCATE_MEMO[ks[i]]
          var r = e && e.range
          if (!r) continue
          var c = r.startContainer
          if (!c || (c.isConnected === false)) dead.push(ks[i])
        }
        for (var j = 0; j < dead.length; j++) delete LOCATE_MEMO[dead[j]]
        ks = Object.keys(LOCATE_MEMO)
        if (ks.length <= MEMO_MAX) return
        ks.sort(function (a, b) { return (LOCATE_MEMO[a] && LOCATE_MEMO[a].at || 0) - (LOCATE_MEMO[b] && LOCATE_MEMO[b].at || 0) })
        for (var k = 0; k < ks.length - MEMO_MAX; k++) delete LOCATE_MEMO[ks[k]]
      } catch (_) { /* 淘汰失败最多是缓存大一点，不影响定位 */ }
    }
    // 只读自查口（给 Agent 量规模用，不参与任何业务路径）
    try { window.__dshapMemoSize = function () { try { return Object.keys(LOCATE_MEMO).length } catch (_s) { return -1 } } } catch (_) {}
    // 2026-11-30 用户读数「重启也不行，还是越来越卡」＝数据量驱动，不是内存泄漏。
    //   自动成本计：任何一拍超过 80ms 就记进 localStorage dshap.slowTicks（滚动留 30 条），
    //   离线可读——不用再让用户跑控制台，哪一拍吃主线程直接看数。纯记录，不改任何行为。
    var SLOW_TICKS = []
    // 【第三十八刀·区间账 2026-12-05】第三十四刀那个 `cur` 已被证伪：v1.7.32 之后最长一条长任务
    //   `{"ms":26003,"cur":"decorateAll","curAgo":34}`，可 dshap.slowTicks 里 decorateAll 自计时只有
    //   232~286ms（x="work=0"）⇒ `cur` 只是在**长任务结束前 34ms** 被打上的标，它只能说明"最后跑过的函数是谁"，
    //   说不清"那 26 秒是谁花的"。我前三刀全是照着它下刀，这是我的错。
    //   改法：tickCost 本来就在每个函数出口被调用（ms 就是它自己的耗时），这里顺手记一条 [开始, 结束] 区间；
    //   长任务回调里把这些区间与 [st, st+ms] 求交 ⇒ inPlug＝插件真占用毫秒，plugTop＝谁占的。
    //   纯记录：不改任何函数行为；超 400 条丢最旧。
    var ATTR_SPAN = []
    function tickCost(name, ms, extra) {
      try {
        var _d = Math.round(ms)
        try { if (window.__pf) window.__pf.span(String(name), Number(ms) || 0) } catch (_pf0) { }
        if (_d >= 1) {
          var _e = Date.now()
          ATTR_SPAN.push({ n: String(name), s: _e - _d, e: _e, x: String(extra || '') })
          if (ATTR_SPAN.length > 400) ATTR_SPAN.shift()
        }
        if (!(ms >= 80)) return
        var rowsN = 0
        try { rowsN = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) { /* ignore */ }
        SLOW_TICKS.push({ n: String(name), ms: Math.round(ms), rows: rowsN, x: String(extra || ''), t: Date.now() })
        if (SLOW_TICKS.length > 30) SLOW_TICKS.shift()
        localStorage.setItem('dshap.slowTicks', JSON.stringify(SLOW_TICKS))
      } catch (_) { /* ignore */ }
    }
    try { window.__dshTickCost = tickCost } catch (_) { /* ignore */ }
    // 【第三十二刀·长任务仪表 2026-12-05】用户第四次报「卡」，而我历次读数全部来自**我自己函数**的计时
    //   ⇒ 那只能证明"我的代码花了多久"，结构上永远证不了"卡是不是我的代码造成的"。
    //   `PerformanceObserver('longtask')` 是浏览器自己上报的主线程被占事件，**同样包含宿主 React 重渲染、
    //   宿主翻页、其它插件**——这是第一个能把本插件排除在外的独立读数。≥250ms 记一条，
    //   落 localStorage `dshap.longTasks`(留 24 条)，并挂 `window.__dshapLongTasks` 供一眼读。纯记录。
    var LONG_TASKS = []
    var _ltW = 0
    try {
      if (typeof PerformanceObserver === 'function') {
        var _ltPo = new PerformanceObserver(function (list) {
          try {
            var es = list.getEntries()
            for (var i = 0; i < es.length; i++) {
              var d = Math.round(es[i].duration)
              // [第六十四刀] 阈值 250→60ms：跳转锁死是「连续小卡」还是「单次巨卡」分不清，先把尺子调细。
              if (d < 60) continue
              // 【第六十一刀·续】带上"这一拍在跑谁"＋最近标签序列，用来给长任务定名。
              var _seq = '', _cnt = {}
              try {
                var _cl = window.__dshapCurLog || []
                for (var _ci = 0; _ci < _cl.length; _ci++) {
                  var _g = _cl[_ci].g
                  if (!_cnt[_g]) { _cnt[_g] = 0; if (_seq.length < 260) _seq += (_seq === '' ? '' : ' > ') + _g }
                  _cnt[_g]++
                }
              } catch (_) { /* ignore */ }
              LONG_TASKS.push({ ms: d, st: Math.round(es[i].startTime), t: Date.now(), cur: String(window.__dshapCur || ''), seq: _seq, n: _cnt })
              try { attrFreeze(d, es[i].startTime) } catch (_) { /* ignore */ }
            }
            if (LONG_TASKS.length > 24) LONG_TASKS = LONG_TASKS.slice(-24)
            window.__dshapLongTasks = LONG_TASKS
            window.__dshapLtMax = LONG_TASKS.length ? LONG_TASKS[LONG_TASKS.length - 1].ms : 0
            if (Date.now() - _ltW > 1000) { _ltW = Date.now(); localStorage.setItem('dshap.longTasks', JSON.stringify(LONG_TASKS)) }
          } catch (_) { /* ignore */ }
        })
        _ltPo.observe({ entryTypes: ['longtask'] })
      } else { window.__dshapLongTasks = 'no-PerformanceObserver' }
    } catch (_ltpo) { try { window.__dshapLongTasks = 'observer-fail:' + String((_ltpo && _ltpo.message) || _ltpo) } catch (_) { /* ignore */ } }
    // 【第三十四刀·冻结归因 2026-12-05】用户原话「卡顿是全部卡死了，然后一直转圈圈」——
    //   转圈圈是**宿主自己的加载指示器**，说明可能有一个请求一直没回来，主线程只是被顺带占住。
    //   所以这一刀只加"归因"，一个字都不改绘制：①长任务那一拍在跑谁（window.__dshapCur 由各函数入口打标）
    //   ②宿主 fetch/XHR 的耗时与**未返回**清单 ③当拍的 DOM 行数与节点数。全部落盘，页脚可念。
    //   包装一律原样调用并原样返回，异常照抛（不吞、不改语义）。
    var ATTR_LT = []
    var ATTR_NET = []
    var ATTR_PEND = {}
    var _attrSeq = 0
    // 【第六十一刀·2026-12-06 归因接线】复查发现：attrMark 定义以来**一次都没被调用过**（全文只有定义），
    //   所以长任务读数里的"当前在跑谁"永远是空的——这是几小时定不了名的真正原因。
    //   现在：① 记当前标签；② 维护最近 120 条标签历史（带时间戳）；长任务发生时把这段历史一起落盘，
    //   哪怕 16.7 秒的任务跨越很多函数，也能看到它依次进了哪些。纯记录，不改任何行为。
    function attrMark(tag) {
      try {
        var t = String(tag)
        window.__dshapCur = t
        window.__dshapCurAt = Date.now()
        var lg = window.__dshapCurLog
        if (!lg) { lg = []; window.__dshapCurLog = lg }
        lg.push({ g: t, at: Date.now() })
        if (lg.length > 120) lg.splice(0, lg.length - 120)
        try { if (window.__pf) window.__pf.mark(t) } catch (_pfm) { }
      } catch (_) { /* ignore */ }
    }
    try { window.__dshapMark = attrMark } catch (_) { /* ignore */ }
    // 【第三十八刀·分块闸 2026-12-05】整体总闸（dshap.off=1）一开，批注 UI 整块不存在 ⇒ "点远处标注"这个
    //   症状根本没法复现，做不了 A/B。所以这里加**分块**闸口，一次重启就能做单变量对照：
    //     localStorage.setItem('dshap.offParts','deco')      只停周期上色
    //     'harvest' / 'markers' / 'render'                   只停采集 / 建标记 / 清建标记层
    //     可逗号组合；空值或删除＝全开。恢复：localStorage.removeItem('dshap.offParts') 后完全退出重开。
    function partOff(n) {
      try {
        var raw = localStorage.getItem('dshap.offParts')
        if (!raw) return false
        return (',' + String(raw).replace(/\s+/g, '') + ',').indexOf(',' + n + ',') >= 0
      } catch (_) { return false }
    }
    try { window.__dshapPartOff = partOff } catch (_) { /* ignore */ }
    function attrNetBegin(url) {
      var id = 'n' + (++_attrSeq)
      ATTR_PEND[id] = { u: String(url || '').slice(0, 140), t: Date.now() }
      return id
    }
    function attrNetEnd(id, ok, note) {
      try {
        var p = ATTR_PEND[id]
        if (!p) return
        delete ATTR_PEND[id]
        ATTR_NET.push({ u: p.u, ms: Date.now() - p.t, ok: ok ? 1 : 0, x: String(note || '') })
        if (ATTR_NET.length > 40) ATTR_NET.shift()
      } catch (_) { /* ignore */ }
    }
    function attrPend() {
      var out = []
      try {
        for (var k in ATTR_PEND) {
          var g = Date.now() - ATTR_PEND[k].t
          if (g >= 400) out.push({ u: ATTR_PEND[k].u, ms: g })
        }
        out.sort(function (a, b) { return b.ms - a.ms })
      } catch (_) { /* ignore */ }
      return out
    }
    // 【第三十六刀·熔断 2026-12-05】用户读数（17:28:44→17:28:50，dshap.freeze）：
    //   rows=9249 / **nodes=217,571**，约每 4 秒一轮「3.7s＋0.3s」连击；`curAgo` 只有 229~357ms
    //   ⇒ 那 3.3 秒里插件函数根本没在跑（第一刀已把 decorateAll 从 9249 行裁到 62 行，卡顿没变）。
    //   插件继续按拍抢主线程只会把连击拖得更长 ⇒ 改法：10 秒窗口内抓到 ≥2 条 ≥3000ms 长任务
    //   ＝ 界面正在被别的东西占死 ⇒ 周期活（buildMarkersCore / decorateAll / harvest）整体停手 20 秒，
    //   **只留跳转**（renderMarkersJump 一调用立刻解除熔断，用户点了照样秒到）。
    //   关掉的口子：localStorage `dshap.fuse` = '0' ⇒ 永不熔断。状态落盘 `dshap.fuseStat`。
    var FUSE_BIG_MS = 3000
    var FUSE_WIN_MS = 10000
    var FUSE_OFF_MS = 20000
    var _fuseBig = []
    window.__dshapFuseUntil = 0
    window.__dshapFused = function () {
      try { if (localStorage.getItem('dshap.fuse') === '0') return false } catch (_) { /* ignore */ }
      return Date.now() < (window.__dshapFuseUntil || 0)
    }
    function attrFreeze(ms, st) {
      try {
        var p = attrPend()
        var rowsN = 0, nodesN = 0
        try { rowsN = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) { /* ignore */ }
        try { nodesN = document.getElementsByTagName('*').length } catch (_) { /* ignore */ }
        // ── 区间求交（第三十八刀）：长任务窗口 ≈ [now-ms, now]，把插件自己的区间塞进窗口求交集 ──
        var _t1 = Date.now(), _t0 = _t1 - ms, _inP = 0, _byName = {}
        try {
          for (var _k = 0; _k < ATTR_SPAN.length; _k++) {
            var _sp = ATTR_SPAN[_k]
            var _a = _sp.s > _t0 ? _sp.s : _t0
            var _b = _sp.e < _t1 ? _sp.e : _t1
            if (_b > _a) { _inP += (_b - _a); _byName[_sp.n] = (_byName[_sp.n] || 0) + (_b - _a) }
          }
        } catch (_ov) { /* ignore */ }
        var _top = ''
        try {
          var _arr = []
          for (var _nm in _byName) _arr.push([_nm, _byName[_nm]])
          _arr.sort(function (x, y) { return y[1] - x[1] })
          for (var _q = 0; _q < _arr.length && _q < 3; _q++) _top += (_q ? ',' : '') + _arr[_q][0] + '=' + Math.round(_arr[_q][1])
        } catch (_tp) { /* ignore */ }
        ATTR_LT.push({
          ms: Math.round(ms), st: Math.round(st), t: Date.now(),
          cur: String(window.__dshapCur || ''), curAgo: window.__dshapCurAt ? Date.now() - window.__dshapCurAt : -1,
          rows: rowsN, nodes: nodesN, npend: p.length, pend: p.slice(0, 5),
          inPlug: Math.round(_inP), gap: Math.round(ms - _inP), plugTop: _top
        })
        if (ATTR_LT.length > 12) ATTR_LT.shift()
        // ── 熔断判定（第三十六刀）──
        if (ms >= FUSE_BIG_MS) {
          var _ft = Date.now()
          _fuseBig.push(_ft)
          while (_fuseBig.length && _ft - _fuseBig[0] > FUSE_WIN_MS) _fuseBig.shift()
          if (_fuseBig.length >= 2) {
            window.__dshapFuseUntil = _ft + FUSE_OFF_MS
            try { localStorage.setItem('dshap.fuseStat', JSON.stringify({ until: window.__dshapFuseUntil, big: _fuseBig.length, rows: rowsN, nodes: nodesN, t: _ft })) } catch (_) { /* ignore */ }
          }
        }
        // 【第四十八刀·2026-12-05 cv 自愈闸】v1.7.47 把 content-visibility 默认开了（区域激活本体）。
        //   上次 v1.7.35 同一条被撤的教训：它一旦被我自己的几何读数叫醒就是反向优化（实测 decorateAll 2597ms）。
        //   所以不拿推测让你重启试错——**这次冻结若 plugTop 首位是 decorateAll，当场自己把 cv 关掉**，
        //   最坏结果＝回到改前，不会"更卡"。关过的痕迹落 dshap.cvAutoOff，下次我读盘就知道该修哪。
        try {
          // 第五十一刀：判据加一条「插件自己也真占了大头」（_inP ≥ 阈值一半）。
          //   实测误伤现场：freeze ms=5670 / inPlug=0 / gap=5670 —— 那是宿主建 24 万节点堵的，
          //   不该由我关区域激活；关掉反而让后续跳远更卡。写入改为 '0@时间戳'，30 分钟后自动恢复默认开。
          if (ms >= FUSE_BIG_MS && _inP >= FUSE_BIG_MS * 0.5 && _top.indexOf('decorateAll') === 0) {
            localStorage.setItem('dshap.cv', '0@' + Date.now())
            localStorage.setItem('dshap.cvAutoOff', JSON.stringify({ ms: Math.round(ms), plugTop: _top, inPlug: Math.round(_inP), rows: rowsN, t: Date.now() }))
          }
        } catch (_cvo) { /* ignore */ }
        window.__dshapFreeze = ATTR_LT
        window.__dshapNet = ATTR_NET
        localStorage.setItem('dshap.freeze', JSON.stringify(ATTR_LT))
        localStorage.setItem('dshap.net', JSON.stringify(ATTR_NET.slice(-20)))
        var fe = document.getElementById('dshap-frz')
        if (fe) fe.textContent = '最近冻结 ' + Math.round(ms) + 'ms · 插件占=' + Math.round(_inP) + 'ms' + (_top ? '(' + _top + ')' : '') + ' · 挂起请求=' + p.length + (window.__dshapFused() ? ' · 已熔断停手20秒' : '')
      } catch (_) { /* ignore */ }
    }
    try {
      if (!window.__dshapNetWrapped) {
        window.__dshapNetWrapped = 1
        if (typeof window.fetch === 'function') {
          var _attrFetch = window.fetch
          window.fetch = function () {
            var a = arguments
            var u = (a[0] && a[0].url) ? a[0].url : String(a[0] || '')
            var nid = attrNetBegin(u)
            var pr
            try { pr = _attrFetch.apply(this, a) } catch (e) { attrNetEnd(nid, false, 'throw'); throw e }
            if (pr && typeof pr.then === 'function') {
              pr.then(function (r) { attrNetEnd(nid, r && r.ok, r && r.status) }, function () { attrNetEnd(nid, false, 'rej') })
            } else { attrNetEnd(nid, true, 'sync') }
            return pr
          }
        }
        if (window.XMLHttpRequest && window.XMLHttpRequest.prototype && window.XMLHttpRequest.prototype.open) {
          var _attrXo = window.XMLHttpRequest.prototype.open
          var _attrXs = window.XMLHttpRequest.prototype.send
          window.XMLHttpRequest.prototype.open = function (m, u) {
            try { this.__dshapId = attrNetBegin(u) } catch (_) { /* ignore */ }
            return _attrXo.apply(this, arguments)
          }
          window.XMLHttpRequest.prototype.send = function () {
            var _x = this
            try {
              _x.addEventListener('loadend', function () { attrNetEnd(_x.__dshapId, _x.status >= 200 && _x.status < 400, _x.status) })
            } catch (_) { /* ignore */ }
            return _attrXs.apply(this, arguments)
          }
        }
      }
    } catch (_) { /* ignore */ }
    // 【第六十七刀·跳转兜底：在"所有消息行"里找，不只助手行】2026-12-06
    //   用户原话：「他现在不是本来就在那个地方吗，你不是只打开吗」——他说得对。
    //   读数：dshap.diag.last = {listLen:23, storeLen:23, noRange:23, painted:0} ⇒ 23 条标注**一条都没定位到**。
    //   原因：所有定位只在 assistantRows()（kind 含 assistant）里找，而**他最早问的那句话在用户行里** ⇒
    //   永远命中不了 ⇒ 掉进 40 页翻页链 ⇒ 界面几十秒动不了。
    //   这个函数只给"跳转"用（绘制路径一行不动）：按原文在所有消息行里找，命中就返回 range。
    function locateAnyRow(quote) {
      try {
        var q = String(quote || '')
        if (q.length < 2) return null
        var compactQ = q.replace(/\s+/g, '')
        // 【自查·别把这刀变成新的卡顿源】1 万行逐行 replace(/\s+/g) 会再烧几秒。
        //   先拿一次全文做预检：整页都不含这段字，立刻放弃（几十毫秒），不做任何逐行匹配。
        var _bodyTxt = ''
        try { if (document.body !== null) _bodyTxt = String(document.body.textContent || '') } catch (_b0) { _bodyTxt = '' }
        if (_bodyTxt !== '') {
          if (_bodyTxt.indexOf(q) === -1 && _bodyTxt.replace(/\s+/g, '').indexOf(compactQ) === -1) return null
        }
        var all = document.querySelectorAll('[data-chat-flow-kind]')
        for (var i = 0; i < all.length; i++) {
          var el = all[i]
          var txt = el.textContent || ''
          if (txt === '') continue
          var at = txt.indexOf(q)
          if (at !== -1) {
            var r0 = rangeFromOffset(el, at, q.length)
            if (r0 !== null) return r0
          }
          if (compactQ.length >= 8 && compactQ.length <= 400 && txt.replace(/\s+/g, '').indexOf(compactQ) !== -1) {
            var sp0 = findNormSpan(txt, q)
            if (sp0 !== null) { var r1 = rangeFromOffset(el, sp0.start, sp0.end - sp0.start); if (r1 !== null) return r1 }
          }
        }
      } catch (_) { /* ignore */ }
      // 【第六十八刀·最后一道】预检已确认"整页文字里确实有这段"，但可能没有任何节点带
      //   [data-chat-flow-kind]（用户行/系统提示/工具块都可能没这个属性）⇒ 直接在正文文本节点上建 Range。
      //   只有前面的行遍历失败才走到这里，且前面已有全文预检兜底，不会对"根本不在页面里"的条目白扫。
      try {
        if (_bodyTxt !== '') {
          var tw0 = document.createTreeWalker(document.body, 4, null)
          var acc0 = '', map0 = [], nn0 = null
          while ((nn0 = tw0.nextNode()) !== null) {
            var sv0 = String(nn0.nodeValue || '')
            if (sv0 === '') continue
            map0.push({ n: nn0, s: acc0.length, l: sv0.length })
            acc0 += sv0
            if (acc0.length > 4000000) break
          }
          var hitAt = acc0.indexOf(q)
          if (hitAt !== -1) {
            var endAt = hitAt + q.length
            var sN = null, sO = 0, eN = null, eO = 0
            for (var mi = 0; mi < map0.length; mi++) {
              var st0 = map0[mi].s
              var le0 = map0[mi].l
              if (sN === null && hitAt >= st0 && hitAt < st0 + le0) { sN = map0[mi].n; sO = hitAt - st0 }
              if (endAt > st0 && endAt <= st0 + le0) { eN = map0[mi].n; eO = endAt - st0; break }
            }
            if (sN !== null && eN !== null) {
              var rg0 = document.createRange()
              rg0.setStart(sN, sO)
              rg0.setEnd(eN, eO)
              return rg0
            }
          }
        }
      } catch (_t0) { /* ignore */ }
      return null
    }
    function locateQuote(quote, saved) {
      try { window.__dshapMark && window.__dshapMark('locateQuote') } catch (_m) { /* ignore */ }
      var q = String(quote || '')
      if (q === '') return locateQuoteImpl(quote, saved)
      var key = q.length + ':' + q.slice(0, 48) + ':' + q.slice(-24)
        + '|' + ((saved && saved.seqKey) || '') + '|' + ((saved && saved.sourceUrl) || '')
        + '|' + ((saved && saved.textOffset >= 0) ? saved.textOffset : '-')
      var hit = LOCATE_MEMO[key]
      var now = Date.now()
      // 2026-11-29 「点批注条目时卡」第二刀（修正版）：否定记录 range=null，走下面的 try 会抛错
      // 并当场 delete，所以短缓存必须放在 try 之前自己认。120ms 内直接复用"刚才也没找到"；
      // 过期就删掉重找 —— 刚挂载的行最多延后 120ms 可见，不会被长期挡住。
      if (hit && hit.range === null) {
        // 【第八十九刀·2026-12-06】负缓存 120ms → 1500ms。
        //   盘上读数：harvest 每 2 秒跑一次，一次 23 条批注全部走 locateQuote，
        //   14 秒里 locateQuoteImpl 被调 16 次、890ms/次（真身＝会话文本索引重建）。
        //   120ms 的负缓存等于"每 2 秒把 23 条全部重找一遍"，那些 890ms 就是这样叠出来的。
        //   1500ms 负缓存 ⇒ 一轮 harvest 之后同一批 1.5 秒内不再重找，补漏照旧（下一轮会再试）。
        if ((now - hit.at) < 1500) return null   // 【第一百零二刀】放回 1500ms：重挂已被 rehostPoll 当场识别，不必再靠负缓存短来抢时间
        delete LOCATE_MEMO[key]
        hit = undefined
      }
      if (hit && (now - hit.at) < 400) {
        try {
          var r = hit.range
          if (r.startContainer.isConnected && r.endContainer.isConnected
            && r.toString().replace(/\s+/g, '') === q.replace(/\s+/g, '')) return r
        } catch (_) { /* range 已失效 → 走下面真定位 */ }
        delete LOCATE_MEMO[key]
      }
      // 【坐标账本刀 v3 · 2026-12-08】实测根因（window.__dshapRowTxt={items:30,skipped:24}）：
      //   远处批注被可见区闸 @L10259 拦掉，所以把缓存接在 locateQuoteImpl 前面根本轮不到它——
      //   上一版缓存刀就是这么白记账的。这一版仍接在这里，但配合下面「放行」那一处改动：
      //   账本命中的条目允许越过视口闸（反正只要 O(1)），未命中一律走原路＝行为零变化。
      //   只存可序列化的三件套（seqKey/行首24字/raw偏移），**绝不存 Range**。关掉：dshap.locCache='off'
      function locSidNow() {
        try { var j = JSON.parse(localStorage.getItem('dsh.sessions.current') || '{}'); if (j && j.sessionId) return String(j.sessionId) } catch (_) {}
        return 'default'
      }
      function locCoordHit(quote) {
        if (localStorage.getItem('dshap.locCache') === 'off') return null
        try {
          var bucket = window.__dshapLocB
          if (!bucket || (Date.now() - (window.__dshapLocBat || 0)) > 2000) {
            bucket = JSON.parse(localStorage.getItem('dshap.loc.' + locSidNow()) || '{}')
            window.__dshapLocB = bucket; window.__dshapLocBat = Date.now()
          }
          // 【命中计数刀 2026-12-08·纯只读探针】把 6 个出口分别记账，供判据台直接读数，
          //   不再靠"变快了"反推缓存生效。不改任何控制流：每个分支只做 ++ 后照原样 return。
          var _st = window.__dshapLocStat || (window.__dshapLocStat = { try: 0, hit: 0, noEntry: 0, noEl: 0, badHead: 0, badOff: 0 })
          _st.try++
          var e = bucket[String(quote || '').slice(0, 60)]; if (!e || !e.k) { _st.noEntry++; return null }
          var el = document.querySelector('[data-chat-anchor-key="' + (CSS.escape ? CSS.escape(e.k) : e.k) + '"]')
            || document.querySelector('[data-focus-anchor-key="' + (CSS.escape ? CSS.escape(e.k) : e.k) + '"]')
          if (!el) { _st.noEl++; return null }
          // 【净文本刀·读侧】改用跳过 .dsh-ann-num 的行文本：标号徽标本身会被 textContent 读进去，
          //   两拍之间标号数一变，含标号的行文本就对不上 ⇒ 缓存整批判脏（实测 badHead=21）。
          var full = rowTextClean(el)
          // 行首比对用**原始**前 24 字（上一版在这里压了空白 ⇒ 永远不相等，白扫一遍再退回，实测慢 35%）
          if (full.slice(0, 24) !== e.h || !findNormSpan(full, quote)) {
            // 【badHead 取证刀 2026-12-08·纯只读】把「盘上存的」与「此刻 DOM 上的」并排记下前 5 条，
            //   用来分清是「宿主行文本还没落定就被比对」还是「缓存键被别的会话写脏」。不改控制流。
            try {
              var _bh = window.__dshapBadHead || (window.__dshapBadHead = [])
              if (_bh.length < 5) _bh.push({ why: full.slice(0, 24) !== e.h ? 'head' : 'span', sid: locSidNow(), key: String(e.k).slice(0, 18), stored: String(e.h), live: full.slice(0, 24), liveLen: full.length, q: String(quote || '').slice(0, 14) })
            } catch (_) { /* ignore */ }
          }
          if (full.slice(0, 24) !== e.h) { _st.badHead++; return null }
          var sp = findNormSpan(full, quote); if (!sp) { _st.badHead++; return null }
          if (Math.abs(sp.start - e.o) > 2) { _st.badOff++; return null }
          _st.hit++
          return rangeFromOffsetClean(el, sp.start, (quote || '').length)
        } catch (_) { return null }
      }
      function locCoordSave(sk, head, off, quote) {
        if (localStorage.getItem('dshap.locCache') === 'off') return
        try {
          window.__dshapLocW = window.__dshapLocW || {}
          window.__dshapLocW[String(quote || '').slice(0, 60)] = { k: sk, h: head, o: off, t: Date.now() }
          if (!window.__dshapLocWT) window.__dshapLocWT = setTimeout(function () {
            window.__dshapLocWT = null
            var pend = window.__dshapLocW; window.__dshapLocW = {}
            if (!pend) return
            try {
              var kk = 'dshap.loc.' + locSidNow()
              var cur = JSON.parse(localStorage.getItem(kk) || '{}')
              for (var q in pend) cur[q] = pend[q]
              var ks = Object.keys(cur)
              if (ks.length > 200) { ks.sort(function (a, b) { return (cur[a].t || 0) - (cur[b].t || 0) }); for (var d = 0; d < ks.length - 200; d++) delete cur[ks[d]] }
              localStorage.setItem(kk, JSON.stringify(cur))   // 失败时间戳不前进 ⇒ 下一拍重试
            } catch (_) {}
          }, 800)
        } catch (_) {}
      }
      // 【坐标账本刀 v3·放行判定】可见区闸原本把远处条目整条 continue 掉，缓存永远轮不到。
      //   这里只回答"这条有没有坐标"（纯查表，不碰 DOM），有 ⇒ 允许进循环走 O(1) 直达。
      function locCoordKnown(quote) {
        if (localStorage.getItem('dshap.locCache') === 'off') return false
        try {
          if (window.__dshapLocW && window.__dshapLocW[String(quote || '').slice(0, 60)]) return true
          var b = window.__dshapLocB
          var now = Date.now()
          if (!b || (now - (window.__dshapLocBat || 0)) > 2000) {
            b = JSON.parse(localStorage.getItem('dshap.loc.' + locSidNow()) || '{}')
            window.__dshapLocB = b; window.__dshapLocBat = now
          }
          return !!b[String(quote || '').slice(0, 60)]
        } catch (_) { return false }
      }
      // 【作用域修正 2026-12-08】上面四个函数在本函数体内，``buildMarkersCore`` 够不着——
      //   实测 pageerror「locCoordKnown is not defined」，而且旧调用点包在 try{}catch(_){} 里
      //   ＝错误被吞、视口闸被整个跳过 ⇒ 上一轮"标号 30/30"是假证据（不是缓存生效，是闸门意外失效）。
      //   挂到 window 上让画循环也能用；拿不到就当未命中（保守走原路），绝不再让异常影响闸门。
      try { window.__dshapLocApi = { hit: locCoordHit, known: locCoordKnown } } catch (_) { /* ignore */ }
      // 2026-11-30 预算闸：本次真定位里所有贵扫描共用 25ms；到点就停扫（返回"没找到"，
      // 下一轮重建还会再试）。普通会话跑不超预算＝行为零变化。
      // 【坐标账本刀 v3·读侧接线】命中＝O(1) 直达，省掉整轮全表扫；未命中照原路走，不改一个字节。
      var fresh = locCoordHit(quote)
      if (fresh === null) {
        LOCATE_BUDGET.until = Date.now() + 25
        fresh = locateQuoteImpl(quote, saved)
        LOCATE_BUDGET.until = 0
        // 【坐标账本刀 v3·写侧接线】这一拍真扫到了 ⇒ 记下可序列化的三件套（**seqKey 从定位到的那一行自取**，
        //   老批注盘上没有 seqKey，靠 saved 会一条都写不进去）。尾部合并 800ms 落一次盘，不逐条写。
        try {
          if (fresh !== null) {
            var _rowW = fresh.startContainer
            _rowW = _rowW && (_rowW.nodeType === 1 ? _rowW : _rowW.parentElement)
            _rowW = _rowW && _rowW.closest ? _rowW.closest('[data-chat-anchor-key],[data-focus-anchor-key]') : null
            if (_rowW) {
              var _keyW = _rowW.getAttribute('data-chat-anchor-key') || _rowW.getAttribute('data-focus-anchor-key') || ''
              var _fullW = rowTextClean(_rowW)
              var _spW = findNormSpan(_fullW, quote)
              if (_keyW && _spW) locCoordSave(String(_keyW), String(_fullW).slice(0, 24), _spW.start, quote)
            }
          }
        } catch (_) { /* 记账失败不影响本次定位 */ }
      }
      if (fresh !== null) {
        LOCATE_MEMO[key] = { range: fresh, at: now }
      } else {
        LOCATE_MEMO[key] = { range: null, at: now }
      }
      memoTrim()
      // 【判死记账刀 2026-12-08】用户读数「特别长的一个对话里面，有个别的不显示，不管你怎么跑，
      //   它都会到这个位置，然后就是不显示；绝大部分是正确显示」。今天两个假设（LOCATE_BUDGET 25ms
      //   是墙／注册表僵尸 Range）都被探针当场否掉，我不再猜第三条——这一刀**纯记账、零行为改动**：
      //   定位判死就地记进 localStorage `dshap.locFail`。最有用的字段是 row：
      //     'no-row'   ＝ seqKey 指的那一行此刻根本不在页上（锚点失效／没挂载）
      //     'detached' ＝ 行对象还在但已从文档摘掉
      //     'in-dom'   ＝ 行活得好好的，那是文本对不上（重复句／被折叠／渲染改写）
      //   他重启后照常用了，我读盘就能点名是哪几条、卡在哪一类、从几点起每拍都失败(n 一直涨)。
      //   口子＝localStorage `dshap.locFail`='off'；上限 40 条；同一条 2 秒内只加计数不重复写盘。
      if (fresh === null && localStorage.getItem('dshap.locFail') !== 'off') {
        try {
          var _fl = JSON.parse(localStorage.getItem('dshap.locFail') || '[]')
          var _fq = String(quote || '').slice(0, 30)
          var _fkey = _fq + '@' + ((saved && saved.seqKey) || '-')
          var _fnow = Date.now(), _fslot = -1
          for (var _f2 = 0; _f2 < _fl.length; _f2++) { if (_fl[_f2].k === _fkey) { _fslot = _f2; break } }
          if (_fslot < 0) {
            var _frow = null
            try {
              if (saved && saved.seqKey) _frow = document.querySelector('[data-chat-anchor-key="' + String(saved.seqKey).replace(/(["\\])/g, '\\$1') + '"]')
            } catch (_fr) { /* ignore */ }
            _fl.push({ k: _fkey, q: _fq, sk: (saved && saved.seqKey) || '-', off: (saved && saved.textOffset >= 0) ? saved.textOffset : '-', row: (_frow === null ? 'no-row' : (_frow.isConnected === false ? 'detached' : 'in-dom')), n: 1, at: _fnow })
            try { console.log('[判死] 定位失败已记账 row=' + _fl[_fl.length - 1].row + ' 「' + _fq + '」') } catch (_fc) { /* ignore */ }
          } else if (_fnow - _fl[_fslot].at > 2000) { _fl[_fslot].n += 1; _fl[_fslot].at = _fnow }
          if (_fl.length > 40) _fl = _fl.slice(_fl.length - 40)
          localStorage.setItem('dshap.locFail', JSON.stringify(_fl))
        } catch (_) { /* ignore */ }
      }
      return fresh
    }
    function locateQuoteImpl(quote, saved) {
      try { window.__dshapMark && window.__dshapMark('locateQuoteImpl') } catch (_m) { /* ignore */ }
      if (saved && saved.sourceUrl) {
        var bodies = document.querySelectorAll(DOCUMENT_TEXT)
        for (var d = 0; d < bodies.length; d++) {
          var source = documentSourceOf(bodies[d])
          if (source === null || source.sourceUrl !== saved.sourceUrl || bodies[d].getClientRects().length === 0) continue
          if (saved.range && bodies[d].contains(saved.range.commonAncestorContainer)
            && saved.range.toString().trim() === quote) return saved.range
          if (saved.textOffset >= 0) {
            var exact = rangeFromOffset(bodies[d], saved.textOffset, quote.length)
            if (exact !== null && exact.toString() === quote) return exact
          }
          var text = bodies[d].textContent || ''
          // v1.7.25 第3刀（判据随需求改，第 2 次；思路搬自 Obsidian 的 closest()）：
          //   原来「文本不唯一就整块放弃」⇒ 重复代码里的第二处**永远标不上**，只能掉到后面
          //   的全量扫描（就是 6520ms 那条路）。现在：**存了偏移量就在全部命中里挑离它最近的**
          //   （它自己也是这么干的，highlight-matching.ts:62-65），只在离 hint 太远（>400 字符，
          //   同文件内改动才会漂这么点）时才不接受；**没存偏移量**才继续要求唯一（v1.3.6 纪律：
          //   零上下文时不许跨位置猜）。
          if (saved.textOffset >= 0) {
            var aq = -1, bq = -1, bdq = -1
            while ((aq = text.indexOf(quote, aq + 1)) !== -1) {
              var dq = Math.abs(aq - saved.textOffset)
              if (bdq < 0 || dq < bdq) { bdq = dq; bq = aq }
            }
            if (bq >= 0 && bdq <= 400) {
              var rq = rangeFromOffset(bodies[d], bq, quote.length)
              if (rq !== null) return rq
            }
          }
          var at = text.indexOf(quote)
          if (at >= 0 && text.indexOf(quote, at + 1) === -1) return rangeFromOffset(bodies[d], at, quote.length)
        }
        return null
      }
      if (saved !== undefined && saved !== null && saved.range && saved.range.startContainer) {
        try {
          if (saved.range.startContainer.isConnected && saved.range.endContainer.isConnected) {
            var t = saved.range.toString()
            if (t.replace(/\s+/g, '') === quote.replace(/\s+/g, '')) {
              return saved.range
            }
          }
        } catch (_) { /* range 已失效 */ }
      }
      var rows = assistantRows()
      // 锚点作废标记：作废原因＝锚在用户行（见下方注释）。作废后连它带的上下文一起弃用。
      var anchorDead = false
      if (saved !== undefined && saved !== null && saved.seqKey !== '') {
        try {
          var item = document.querySelector('[data-chat-anchor-key="' + saved.seqKey + '"]')
          // focus-chat 视图的锚 key 属性名不同，值语义一致。
          if (item === null) {
            item = document.querySelector('[data-focus-anchor-key="' + saved.seqKey + '"]')
          // 【锚点键归一化 · 2026-12-12】实时读数实证：宿主行的 data-chat-anchor-key 有**两套写法**——
          //   纯串 "14:assistant-step7:4"，和复合形式 '["14:assistant-step15:1",…]' / 'group:["process",…,null]'。
          //   上面两行是精确属性查询 ⇒ 复合形式的行永远查不到，直接落 row:'no-row' ＝你看到的「一直倒数、跳不过去」。
          //   本段只在精确查询落空时兜一次：把每行键拆成候选集再比一次。找不到照旧走老逻辑（fail-open）。
          //   关：localStorage.dshap.akeyNorm='off'
          if (item === null) {
            try {
              if (String(localStorage.getItem('dshap.akeyNorm') || '') !== 'off') {
                var _skN = String(saved.seqKey), _nd = document.querySelectorAll('[data-chat-anchor-key],[data-focus-anchor-key]')
                for (var _q = 0; _q < _nd.length; _q++) {
                  var _v = ''
                  try { _v = String(_nd[_q].getAttribute('data-chat-anchor-key') || _nd[_q].getAttribute('data-focus-anchor-key') || '') } catch (_) { continue }
                  if (_v.charCodeAt(0) !== 91 && _v.indexOf('group:') !== 0) continue   // 91＝左方括号；写码位是为不污染括号配平闸
                  var _arr = null
                  try { _arr = JSON.parse(_v.indexOf('group:') === 0 ? _v.slice(6) : _v) } catch (_) { _arr = null }
                  if (!_arr || typeof _arr.join !== 'function') continue
                  if (_arr.indexOf(_skN) >= 0) { item = _nd[_q]; break }
                }
              }
            } catch (_) { /* 兜底自身出错不影响老逻辑 */ }
          }
          }
          // 2026-10-18 修「标注点不显示」：锚点行**必须是助手行**，否则这个锚作废。
          // 用户发出去的批注块里含原文的副本（「1. 原文」）→ 锚在用户行时，本分支会命中
          // 那份副本并在 :785 return，标记只落在自己发的消息上，助手原文处永远空着。
          // 作废后交给后面的 rowHead 分支 / 全局扫描（都只在 assistantRows() 里找，
          // 不跨消息模糊匹配，v1.3.6 纪律不变）。旧版视图没有该属性 → 行为同改前。
          if (item !== null) {
            var itemKind = ''
            try { itemKind = String(item.getAttribute('data-chat-flow-kind') || '') } catch (_) { itemKind = '' }
            if (itemKind !== '' && itemKind.indexOf('assistant') < 0) { item = null; anchorDead = true }
          }
          if (item !== null) {
            var itText = item.textContent || ''
            if (saved.textOffset >= 0) {
              var sp0 = findNormSpan(itText, quote)
              if (sp0 !== null && Math.abs(sp0.start - saved.textOffset) <= 2) {
                var itRange = rangeFromOffset(item, sp0.start, sp0.end - sp0.start)
                if (itRange !== null) return itRange
              }
            }
            if (saved.ctxBefore !== '') {
              var itIdx = itText.indexOf(saved.ctxBefore)
              if (itIdx !== -1) {
                var itNear = itIdx + saved.ctxBefore.length
                var sp1 = findNormSpan(itText.slice(itNear), quote)
                if (sp1 !== null) {
                  var itRange2 = rangeFromOffset(item, itNear + sp1.start, sp1.end - sp1.start)
                  if (itRange2 !== null) return itRange2
                }
              }
            }
            // 【落点案底刀·2026-12-10 用户三症状之一「到的位置又不对」】盘上取证实况：
            //   dshap.locFail / jumpTrace 在 leveldb 里 windows=0 ＝ **认错行的时候根本没走判死分支**，
            //   当成功返回了，所以连一条案底都不留，下次还是猜。这里补一条**纯记录**（下面每个字都在
            //   try 里，不改任何 return、不改任何判定）：锚点行是找到了，但它里面**保存的偏移和上下文
            //   都对不上** ⇒ 只能退到模糊全量扫描去猜——这正是最容易落到别处的这一刻。
            //   关掉：localStorage dshap.locDrift='off'。
            try {
              if (localStorage.getItem('dshap.locDrift') !== 'off') {
                var _dr = JSON.parse(localStorage.getItem('dshap.locDrift') || '[]')
                var _dk2 = String(quote).slice(0, 40) + '@' + String(saved.seqKey || '-')
                var _dn2 = false
                for (var _di2 = 0; _di2 < _dr.length; _di2++) {
                  if (_dr[_di2].k === _dk2) { _dr[_di2].n++; _dr[_di2].at = Date.now(); _dn2 = true; break }
                }
                if (!_dn2) _dr.push({ k: _dk2, off: (saved.textOffset >= 0 ? saved.textOffset : -1), why: (saved.textOffset >= 0 ? 'offset-miss' : 'no-offset'), ctx: (saved.ctxBefore ? 1 : 0), n: 1, at: Date.now() })
                if (_dr.length > 40) _dr.splice(0, _dr.length - 40)
                localStorage.setItem('dshap.locDrift', JSON.stringify(_dr))
              }
            } catch (_) { /* 案底写不进去不影响定位 */ }
            // 锚点消息内的全量扫描（空白不敏感 + 上下文评分）。
            var spansIt = allNormSpans(itText, quote, item)
            var bestIt = null
            var bestItScore = -1
            for (var pp2 = 0; pp2 < spansIt.length; pp2++) {
              var rngIt = rangeFromOffset(item, spansIt[pp2].start, spansIt[pp2].end - spansIt[pp2].start)
              if (rngIt === null) continue
              var scIt = ctxScore(itText, spansIt[pp2].start, spansIt[pp2].end - spansIt[pp2].start,
                { before: saved.ctxBefore || '', after: saved.ctxAfter || '' })
              if (scIt > bestItScore) { bestItScore = scIt; bestIt = rngIt }
            }
            if (bestIt !== null && (saved.ctxBefore === '' || bestItScore > 0)) return bestIt
            // 锚点消息还在但原文匹配不上：先试批注芯片差异变体（「Annotation N」
            // vs「Annotation N：」）在**同一条消息内**宽松重定位——绝不跨消息
            // 模糊搜索（那是「跳到旧轮次」的根源，v1.3.6 纪律）。
            var variants = quoteVariants(quote)
            for (var vi = 0; vi < variants.length; vi++) {
              var vsp = allNormSpans(itText, variants[vi], item)
              for (var vj = 0; vj < vsp.length; vj++) {
                var vrng = rangeFromOffset(item, vsp[vj].start, vsp[vj].end - vsp[vj].start)
                if (vrng !== null) return vrng
              }
              var vflex = findRangeFlexible(item, variants[vi])
              if (vflex !== null) return vflex
            }
            // 2026-11-27 用户读数「3、4 不显示，跳转能跳过去」：锚点行命中了（宿主一条回复
            //   拆成多条 assistant-step，seqKey 指的那条 step 里没有这句话，文字其实在
            //   同轮的隔壁 step 里）。旧版这里直接 return null → 后面的全局扫描根本走不到
            //   → 跳得到位、色块永远画不出。现在改成**只在所有助手行里唯一命中才接受**：
            //   全对话里这句话只出现一次 → 没有歧义，画它；出现 ≥2 次 → 仍然放弃（隐藏脚标），
            //   保持 v1.3.6「绝不跨消息模糊匹配」的纪律不变。
            // v1.7.25 快路径先行：整表一次 indexOf + 偏移量认领，替掉下面「逐行 allNormSpans
            // 判唯一」那 4476 次归一化扫描。命中即返回；不中照旧走原判据（不比改前差）。
            var fastIt = fastLocateByIndex(quote, saved)
            if (fastIt !== null) return fastIt
            var uniq = null
            var uniqN = 0
            var uniqAborted = false
            for (var ur = 0; ur < rows.length; ur++) {
              // 预算闸：超时就放弃「唯一命中」判定（判不准就不接受，保持 v1.3.6 纪律）
              if (LOCATE_BUDGET.until !== 0 && Date.now() > LOCATE_BUDGET.until) { uniqAborted = true; break }
              var uSpans = allNormSpans(rowTextOf(rows[ur]), quote, rows[ur])
              for (var us = 0; us < uSpans.length; us++) {
                uniqN++
                if (uniqN === 1) {
                  var uRange = rangeFromOffset(rows[ur], uSpans[us].start, uSpans[us].end - uSpans[us].start)
                  if (uRange !== null) uniq = uRange
                }
              }
            }
            if (!uniqAborted && uniqN === 1 && uniq !== null) return uniq
            // 多条命中或一条都没有 → 放弃（脚标隐藏）。
            return null
          }
        } catch (_) { return null }
      }
      // 【持久直达刀 v2 · 2026-12-08】用户原话「在几个对话之间切换的时候，这个标注总是要重新跑，都不显示了……
      //   这些数据应该被永久保存，重启后不需要重复计算」。实测条目落盘时就带着 (seqKey,rowHead,textOffset)
      //   （:9479），下面这个循环也已经会用 rowHead+textOffset 直达——**但它找行的方式是"把全量行逐行取文本、
      //   比前 24 个字"**，历史读数 decorateAll 一趟 3972ms 就贵在这一步。而 seqKey 一次 querySelector 就能
      //   点到那一行。做法＝先用 seqKey 精确取行，判据与循环体**逐字一致**（findNormSpan ＋ 偏移容差 ≤2）；
      //   行不在页面上／对不上 ⇒ 照旧进原循环，零退化。
      //   与上一版（已回滚）的区别：**这一版不写 LOCATE_MEMO、不改任何返回语义**，只省掉那轮逐行取文本。
      if (!anchorDead && saved !== undefined && saved !== null && saved.seqKey) {
        try {
          var _prow = document.querySelector('[data-chat-anchor-key="' + String(saved.seqKey).replace(/(["\\])/g, '\\$1') + '"]')
          if (_prow !== null && _prow.isConnected !== false) {
            var _ptx = rowTextOf(_prow)
            if (_ptx.slice(0, 24) === saved.rowHead && saved.textOffset >= 0) {
              var _psp = findNormSpan(_ptx, quote)
              if (_psp !== null && Math.abs(_psp.start - saved.textOffset) <= 2) {
                var _prg = rangeFromOffset(_prow, _psp.start, _psp.end - _psp.start)
                if (_prg !== null) return _prg
              }
            }
          }
        } catch (_) { /* 直达没成就当没命中，照旧逐行扫 */ }
      }
      // 锚作废时，它带的 rowHead / ctx 也一起弃用（那些都是从用户行抄来的，对助手原文无意义）。
      if (!anchorDead && saved !== undefined && saved !== null && saved.rowHead !== '') {
        for (var r = 0; r < rows.length; r++) {
          // 2026-11-30 预算闸：行多了扫不完就中途收手（少画一块 ≠ 冻结整页）
          if (LOCATE_BUDGET.until !== 0 && Date.now() > LOCATE_BUDGET.until) break
          var rowText = rowTextOf(rows[r])
          if (rowText.slice(0, 24) !== saved.rowHead) continue
          if (saved.textOffset >= 0) {
            var spR = findNormSpan(rowText, quote)
            if (spR !== null && Math.abs(spR.start - saved.textOffset) <= 2) {
              var range = rangeFromOffset(rows[r], spR.start, spR.end - spR.start)
              if (range !== null) return range
            }
          }
          if (saved.ctxBefore !== '') {
            var bIdx = rowText.indexOf(saved.ctxBefore)
            if (bIdx !== -1) {
              var near = bIdx + saved.ctxBefore.length
              var spR2 = findNormSpan(rowText.slice(near), quote)
              if (spR2 !== null) {
                var range2 = rangeFromOffset(rows[r], near + spR2.start, spR2.end - spR2.start)
                if (range2 !== null) return range2
              }
            }
          }
          var spans = allNormSpans(rowText, quote, rows[r])
          var bestRow = null
          var bestRowScore = -1
          for (var pp = 0; pp < spans.length; pp++) {
            var rng = rangeFromOffset(rows[r], spans[pp].start, spans[pp].end - spans[pp].start)
            if (rng === null) continue
            var sc = ctxScore(rowText, spans[pp].start, spans[pp].end - spans[pp].start,
              saved !== undefined && saved !== null
                ? { before: saved.ctxBefore || '', after: saved.ctxAfter || '' }
                : null)
            if (sc > bestRowScore) { bestRowScore = sc; bestRow = rng }
          }
          if (bestRow !== null) return bestRow
        }
      }
      // 2026-10-18 修「标注点不显示」：ctxBefore/ctxAfter 都是空串时＝**没有任何上下文**，
      // 原来这份对象是 truthy → 全局扫描要求 bestScore > 0，而 ctxScore 对空上下文恒为 0
      // → 恢复条目（重启后从气泡登记的那批）一个标记都画不出来（遥测实测 items=4、hl=0）。
      // 判成 null 即走「无上下文」分支：文字命中就接受（仍只在 assistantRows() 里找，不跨消息模糊匹配）。
      // v1.7.25 快路径（同上）：主循环之前先在拼好的大字符串里按偏移量认领一次。
      var fastG = fastLocateByIndex(quote, saved)
      if (fastG !== null) return fastG
      var ctx = saved !== undefined && saved !== null && !anchorDead
        && ((saved.ctxBefore || '') !== '' || (saved.ctxAfter || '') !== '')
        ? { before: saved.ctxBefore || '', after: saved.ctxAfter || '' }
        : null
      var best = null
      var bestScore = -1
      for (var i = 0; i < rows.length; i++) {
        // 2026-11-30 预算闸：长会话主凶（条数×行数×行长），到点收手
        if (LOCATE_BUDGET.until !== 0 && Date.now() > LOCATE_BUDGET.until) break
        var full = rowTextOf(rows[i])
        var spans = allNormSpans(full, quote, rows[i])
        for (var p = 0; p < spans.length; p++) {
          var range = rangeFromOffset(rows[i], spans[p].start, spans[p].end - spans[p].start)
          if (range === null) continue
          var score = ctxScore(full, spans[p].start, spans[p].end - spans[p].start, ctx)
          if (score > bestScore) { bestScore = score; best = range }
        }
      }
      if (best !== null && (ctx === null || bestScore > 0)) return best
      var flow = document.querySelector('[data-chat-flow]')
      if (flow === null) flow = document.querySelector('[data-focus-flow]')
      if (flow !== null) {
        var full2 = flow.textContent || ''
        var positions2 = allPositionsOf(flow, quote)
        var best2 = null
        var bestScore2 = -1
        for (var q2 = 0; q2 < positions2.length; q2++) {
          var range2 = rangeFromOffset(flow, positions2[q2], quote.length)
          if (range2 === null) continue
          var score2 = ctxScore(full2, positions2[q2], quote.length, ctx)
          if (score2 > bestScore2) { bestScore2 = score2; best2 = range2 }
        }
        if (best2 !== null && (ctx === null || bestScore2 > 0)) return best2
      }
      // 2026-11-28 最后一道兜底（用户实测：行数=91 而四条全部「整页=Y 行内=N」，
      // 上面所有「按行找」的路子全部落空）：全页文本节点扫唯一命中。
      try {
        if (LOCATE_BUDGET.until === 0 || Date.now() < LOCATE_BUDGET.until) {
          var gh = globalTextHit(quote)
          if (gh !== null) return gh.range
        }
      } catch (_) { /* ignore */ }
      return null
    }

    function truncate(s, n) {
      return s.length > n ? s.slice(0, n) + '…' : s
    }

    function placeAbove(rect, height) {
      var w = 400
      var left = rect.left + rect.width / 2 - w / 2
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
      // 下方优先：原生选中菜单（移动端长按菜单、桌面 Copy/Search 浮层）锚定在选区
      // 上沿附近，且原生 UI 恒绘制在页面内容之上（z-index 无效），工具条放上方必被
      // 遮挡；因此下方放得下就放下方，放不下才回上方。
      var belowTop = rect.bottom + 8
      var belowFits = belowTop + height <= window.innerHeight - 8
      var top
      if (belowFits) {
        top = belowTop
      } else {
        top = rect.top - height - 8
        if (top < 8) top = Math.min(rect.bottom + 8, window.innerHeight - height - 8)
      }
      return { left: Math.round(left), top: Math.round(Math.max(8, top)) }
    }

    function svg(paths, viewBox) {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      s.setAttribute('viewBox', viewBox)
      s.setAttribute('fill', 'none')
      s.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      for (var i = 0; i < paths.length; i++) {
        var p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        p.setAttribute('d', paths[i])
        p.setAttribute('fill', 'currentColor')
        s.appendChild(p)
      }
      return s
    }
    var ICONS = {
      plus: function () {
        return svg(['M8.64453 1.5V7.34961H14.5V8.65039H8.64453V14.5H7.34473V8.65039H1.5V7.34961H7.34473V1.5H8.64453Z'], '0 0 16 16')
      },
      check: function () {
        return svg([
          'M15.0498 3.92579L8.49512 12.3818C8.25774 12.6881 8.04517 12.9645 7.84668 13.1689C7.63957 13.3823 7.38732 13.5841 7.04492 13.6719C6.86373 13.7183 6.6757 13.7346 6.48926 13.7197C6.13666 13.6915 5.8528 13.5355 5.6123 13.3604C5.38201 13.1926 5.12573 12.9567 4.83984 12.6953L1.03125 9.21289L1.96875 8.1875L5.77734 11.6699C6.08684 11.9529 6.27773 12.1249 6.43066 12.2363C6.50183 12.2882 6.54699 12.3135 6.57324 12.3252C6.58525 12.3305 6.59269 12.3322 6.5957 12.333C6.59802 12.3336 6.59961 12.334 6.59961 12.334C6.63317 12.3367 6.66758 12.3335 6.7002 12.3252C6.7002 12.3252 6.70211 12.3251 6.7041 12.3242C6.70698 12.3229 6.71348 12.319 6.72461 12.3115C6.74849 12.2956 6.78843 12.2642 6.84961 12.2012C6.98138 12.0654 7.13957 11.8628 7.39648 11.5313L13.9502 3.07422L15.0498 3.92579Z',
        ], '0 0 16 16')
      },
      close: function () {
        return svg([
          'M14.1168 13.197L13.197 14.1167L1.8833 2.80303L2.80309 1.88324L14.1168 13.197Z',
          'M13.197 1.88326L14.1168 2.80305L2.80309 14.1168L1.8833 13.197L13.197 1.88326Z',
        ], '0 0 16 16')
      },
      send: function () {
        return svg([
          'M8.3125 0.981587C8.66767 1.0545 8.97902 1.20558 9.2627 1.43374C9.48724 1.61438 9.73029 1.85933 9.97949 2.10854L14.707 6.83608L13.293 8.25014L9 3.95717V15.0431H7V3.95717L2.70703 8.25014L1.29297 6.83608L6.02051 2.10854C6.26971 1.85933 6.51277 1.61438 6.7373 1.43374C6.97662 1.24126 7.28445 1.04542 7.6875 0.981587C7.8973 0.94841 8.1031 0.956564 8.3125 0.981587Z',
        ], '0 0 16 16')
      },
      trash: function () {
        return svg([
          'M14.4782 4.84067L14.2138 10.1152C14.1102 12.1872 14.067 13.0115 13.3866 13.9607C13.1044 14.3546 12.7498 14.6912 12.3424 14.9535C11.8239 15.2872 11.2415 15.4316 10.5585 15.4998C9.88727 15.5668 9.04946 15.5656 7.99998 15.5656C6.95051 15.5656 6.1127 15.5668 5.44142 15.4998C4.75851 15.4316 4.17602 15.2872 3.65753 14.9535C3.25012 14.6912 2.89559 14.3546 2.61332 13.9607C1.93296 13.0115 1.88979 12.1872 1.78619 10.1152L1.52179 4.84067L2.89006 4.77277L3.15343 10.0463C3.26221 12.2218 3.32452 12.6015 3.72646 13.1624C3.90825 13.4161 4.13686 13.6334 4.39927 13.8023C4.66204 13.9714 5.00263 14.0792 5.57825 14.1367C6.16562 14.1953 6.92298 14.1963 7.99998 14.1963C9.07699 14.1963 9.83434 14.1953 10.4217 14.1367C10.9973 14.0792 11.3379 13.9714 11.6007 13.8023C11.8631 13.6334 12.0917 13.4161 12.2735 13.1624C12.6755 12.6015 12.7378 12.2218 12.8465 10.0463L13.1099 4.77277L14.4782 4.84067ZM5.43011 6.22849H6.7994V11.3909H5.43011V6.22849ZM9.20056 6.22849H10.5699V11.3909H9.20056V6.22849ZM8.53597 0.434431C9.17976 0.434431 9.6522 0.426926 10.0966 0.571258C10.2357 0.616451 10.3717 0.672554 10.502 0.738948C10.9182 0.951107 11.2464 1.29099 11.7015 1.74612L12.4978 2.54136H15.3742V3.91169H0.625732V2.54136H3.50218L4.29845 1.74612C4.75358 1.29099 5.08174 0.951107 5.49801 0.738948C5.62831 0.672554 5.76425 0.616451 5.90334 0.571258C6.34776 0.426926 6.82021 0.434431 7.46399 0.434431H8.53597ZM7.46399 1.80476C6.73208 1.80476 6.51641 1.81187 6.32617 1.87369C6.25545 1.89667 6.18668 1.92533 6.12041 1.95907C5.96398 2.03878 5.82348 2.16253 5.44142 2.54136H10.5585C10.1765 2.16253 10.036 2.03878 9.87955 1.95907C9.81329 1.92533 9.74452 1.89667 9.6738 1.87369C9.48356 1.81187 9.26789 1.80476 8.53597 1.80476H7.46399Z',
        ], '0 0 16 16')
      },
    }

    var PENDING_STORAGE_PREFIX = 'dsh.annotation.pending.v1.'
    // 2026-11-28：宿主会话 id 晚到时的暂存键（不再静默丢弃批注）
    var PENDING_FALLBACK_KEY = PENDING_STORAGE_PREFIX + '__no-session__'

    function pendingStorageKey(sessionId) {
      return PENDING_STORAGE_PREFIX + encodeURIComponent(String(sessionId))
    }

    function parsePendingQuotes(raw) {
      if (typeof raw !== 'string' || raw === '') return []
      try {
        var value = JSON.parse(raw)
        if (!Array.isArray(value)) return []
        return value.filter(function (q) {
          return q !== null && typeof q === 'object'
            && typeof q.id === 'string' && typeof q.text === 'string' && q.text !== ''
        }).map(function (q) {
          return {
            id: q.id,
            text: q.text,
            note: typeof q.note === 'string' ? q.note : '',
            ...(typeof q.sourceUrl === 'string' && typeof q.sourcePath === 'string'
              ? { sourceUrl: q.sourceUrl, sourcePath: q.sourcePath } : {}),
            range: null,
            seqKey: typeof q.seqKey === 'string' ? q.seqKey : '',
            rowHead: typeof q.rowHead === 'string' ? q.rowHead : '',
            textOffset: Number.isFinite(q.textOffset) ? q.textOffset : -1,
            ctxBefore: typeof q.ctxBefore === 'string' ? q.ctxBefore : '',
            ctxAfter: typeof q.ctxAfter === 'string' ? q.ctxAfter : '',
          }
        })
      } catch (_) {
        return []
      }
    }

    function stringifyPendingQuotes(quotes) {
      return JSON.stringify(quotes.map(function (q) {
        return {
          id: q.id,
          text: q.text,
          note: q.note || '',
          ...(q.sourceUrl ? { sourceUrl: q.sourceUrl, sourcePath: q.sourcePath } : {}),
          seqKey: q.seqKey || '',
          rowHead: q.rowHead || '',
          textOffset: Number.isFinite(q.textOffset) ? q.textOffset : -1,
          ctxBefore: q.ctxBefore || '',
          ctxAfter: q.ctxAfter || '',
        }
      }))
    }

    // ============================== 插件主体 ==============================
    function apply(ctx) {
      // 【第一百八十八刀·自证戳B＝「apply() 进来了吗＋进来时手里有什么」】
      //   写在函数体第一行（连第三十二刀的 dshap.off 总闸都在它后面），无条件落盘。
      //   顺带把窄口装不装得成的**前提条件**一次全打出来：sessions 上有没有 scope / sessionOf，
      //   以及进门那一刻 __dshapLoadThrough 是什么类型（若已是 function＝第一百八十七刀的 if 被跳过）。
      try {
        var _ss188 = ctx && ctx.sessions
        localStorage.setItem('dshap.build', JSON.stringify({
          at: Date.now(), v: 'k188',
          ltIn: typeof window.__dshapLoadThrough,
          hasCtx: !!ctx, hasSessions: !!_ss188,
          hasScope: !!(_ss188 && typeof _ss188.scope === 'function'),
          hasSessionOf: !!(_ss188 && typeof _ss188.sessionOf === 'function'),
          sessKeys: _ss188 ? Object.keys(_ss188).slice(0, 14).join(',') : ''
        }))
      } catch (_b188) { /* ignore */ }
      // 【会话接口探针·2026-12-25 00:13】清洗表实测：标注条目**全在别的会话桶里**(b5/4f/cb)，而当前页面 DOM
      //   只有尾部 4 轮(step139-142) ⇒「点了卡／到不了」＝跳转不认识跨会话。要修必须先知道官方给了什么口：
      //   上一版按 _ss91.search 写了一刀，但 sessKeys 里**没有 search**＝那刀白写(已认错)。这里一次性量真脸。
      try {
        if (window.__dshapFaceRun !== 1) {
          window.__dshapFaceRun = 1
          var _sf = ctx && ctx.sessions
          var _pg = function (o) { try { return o ? Object.getOwnPropertyNames(Object.getPrototypeOf(o) || {}).slice(0, 44) : null } catch (_e0) { return 'ERR' } }
          // 【2026-12-25 00:17】face 值实测被回传截到 300 字节 ⇒ 单独放宽；同时把参数个数(签名线索)一起量回来
          var _mg = _sf && _sf.manager
          var _face = { at: Date.now(), own: _sf ? Object.keys(_sf).slice(0, 30) : null, proto: _pg(_sf), mgrOwn: _mg ? Object.keys(_mg).slice(0, 30) : null, mgrProto: _pg(_mg), fns: {}, listShape: null }
          var _cand = ['list', 'search', 'open', 'openSession', 'select', 'switchTo', 'switchSession', 'get', 'current', 'focus', 'reveal', 'navigate', 'activate', 'scope', 'sessionOf', 'loadThrough']
          for (var _fi = 0; _fi < _cand.length; _fi++) { try { _face.fns[_cand[_fi]] = typeof (_sf && _sf[_cand[_fi]]) } catch (_e2) { _face.fns[_cand[_fi]] = 'THROW' } }
          _face.arity = {}
          try {
            for (var _ai = 0; _ai < _cand.length; _ai++) { var _fn2 = _sf && _sf[_cand[_ai]]; if (typeof _fn2 === 'function') _face.arity[_cand[_ai]] = _fn2.length }
          } catch (_e5) { }
          try {
            var _lr = (_sf && typeof _sf.list === 'function') ? _sf.list() : null
            if (_lr && typeof _lr.then === 'function') {
              _face.listShape = 'Promise'
              _lr.then(function (v) {
                try {
                  var _a = Array.isArray(v) ? v : ((v && v.sessions) || [])
                  _face.listN = _a.length; _face.itemKeys = _a[0] ? Object.keys(_a[0]).slice(0, 20) : null
                  _face.first = _a[0] ? JSON.stringify(_a[0]).slice(0, 240) : null
                  localStorage.setItem('dshap.face', JSON.stringify(_face))
                } catch (_e3) { }
              })
            } else if (Array.isArray(_lr)) {
              _face.listShape = 'Array'; _face.listN = _lr.length
              _face.itemKeys = _lr[0] ? Object.keys(_lr[0]).slice(0, 20) : null
              _face.first = _lr[0] ? JSON.stringify(_lr[0]).slice(0, 240) : null
            } else { _face.listShape = String(typeof _lr) }
          } catch (_e4) { _face.listShape = 'THROW:' + String(_e4).slice(0, 90) }
          localStorage.setItem('dshap.face', JSON.stringify(_face))
        }
      } catch (_fz) { /* ignore */ }
      // 【第三十二刀·总闸 2026-12-05】用户第四次报「卡」，而我历次读数全来自本插件自己的计时器
      //   ⇒ 结构上证不了"卡是不是本插件造成的"。这里加一个**最外层**开关：控制台执行
      //     localStorage.setItem('dshap.off','1') 后完全退出重开 ⇒ 本插件**一行都不跑**
      //     (不建观察器/不渲染/不翻页/不开定时器)。若仍然卡＝病在宿主或引擎，本插件 31 刀全部白砍。
      //     恢复：localStorage.removeItem('dshap.off') 再完全退出重开。这是归因用的隔离实验口。
      try {
        if (typeof localStorage !== 'undefined' && localStorage.getItem('dshap.off') === '1') {
          try { console.warn('[annotation] 已停用（dshap.off=1）。恢复：localStorage.removeItem("dshap.off") 后完全退出重开') } catch (_) { /* ignore */ }
          return
        }
      } catch (_) { /* ignore */ }
      var sessions = ctx.sessions
      // 【B刀·认本子·2026-12-24】把会话服务与界面切换服务挂出来，给下面「跨会话跳转」和回传探针用。
      try { window.__dshapSessions = sessions; window.__dshapUiWs = (ctx && typeof ctx.get === 'function') ? (ctx.get('uiWorkspace') || null) : null } catch (_w91) { }
      /* 2026-11-27 修「重启软件后，标注的色彩/标记不显示」的第二刀：单实例顶替。
       * 读数依据：控制台 `[annotation] 批注拼稿失败: cannot get required service
       * "conversation" in inactive context`（栈 onKeyDown→attachAndSend）= 页面上还跑着
       * 一份绑在**已失效文档**上的旧实例；而全文 grep 无任何装载守卫，重启/热替换后
       * 新旧两份各自建 [data-annotation-overlay]、各自 renderMarkers() 清空重建，
       * 互相把对方刚画的色块/编号抹掉 → 正文看不见标记与颜色，交互时又能临时画出来。
       * 这里只做一件事：新实例登记为唯一主人，旧实例的渲染/键盘/滚动路径当场返回，
       * 不再互相踩。拿不到 window 时一律当作主人（行为同改前）。 */
      var __dshapToken = {}
      try { window.__dshapInstance = __dshapToken } catch (_) { /* ignore */ }
      var __dshapOwner = function () {
        try { return window.__dshapInstance === __dshapToken } catch (_) { return true }
      }
      try { console.log('[next-ui-diagnostic] ANNOT-PROBE apply() ran ' + Date.now()) } catch (_) { /* ignore */ }

      // 【第一百八十七刀·用户原话「窄口未装，修它」】
      //   病根（读代码读出来的，不是猜）：原来那句 window.__dshapLoadThrough = function(seq){...} 写在
      //   hostNavJump()（@L5295 起）的**函数体内部**，是一条"跳转跑过一次才执行"的副作用语句。
      //   于是面板一打开、还没跳过任何一条批注时它就是 undefined ⇒ 自查行打印「窄口=未装」，
      //   而缓冲按钮(@L3048)、自动连拍(@L3079)、空闲预热(@L6421)、全文采集器(@L14572)四处都拿
      //   typeof window.__dshapLoadThrough !== 'function' 当闸门 → 全部直接 return，一个都跑不起来。
      //   改法＝在初始化处（这里，sessions 刚拿到、UI 还没建）**先装一次**；hostNavJump 里原来那句保留
      //   （同样的函数体，重复赋值无害），两处谁先跑都不改变行为。安装本身零副作用：不调 loadThrough
      //   （那会真的搬页），只是把口子挂上 window，并留一枚 dshap.narrowGate 读数供盘上验收。
      try {
        if (typeof window.__dshapLoadThrough !== 'function') {
          window.__dshapLoadThrough = function (seqNG) {
            try {
              var sidNG = readCurrentSessionId()
              if (sidNG === undefined) return null
              var actNG = sessions.scope(sidNG)
              if (actNG === undefined || typeof sessions.sessionOf !== 'function') return null
              var facNG = sessions.sessionOf(actNG)
              if (!facNG || typeof facNG.loadThrough !== 'function') return null
              return facNG.loadThrough(seqNG)
            } catch (_eNG) { return null }
          }
          try { window.__dshapLoadThrough._boot = 1 } catch (_bNG) { }
          localStorage.setItem('dshap.narrowGate', JSON.stringify({ at: Date.now(), boot: 1, hasSessions: !!sessions, hasScope: !!(sessions && typeof sessions.scope === 'function'), hasSessionOf: !!(sessions && typeof sessions.sessionOf === 'function') }))
        }
      } catch (_ng187) { /* ignore */ }

      // ================= 配色工作室 + 批注大纲（本地升级 · X-WIDE · 2026-10-16）=================
      // 纯叠加层，不改原作者逻辑：① 注入带 !important 的样式覆盖 .dsh-ann-hl 写死黄色（底色取 --dshap-hl）；
      // ② 把全局 CSS 变量 --dsw-alias-text-accent 设为所选色 → 编号徽标/回复芯片强调色整体换色。
      // 右下角小圆点弹层：4 套荧光预设 + 自定义取色 + 恢复默认；Alt+Shift+C 循环；存 localStorage['dshap.color']。
      // 给"添加批注"卡片用的配色行构造器（由下面的 colorStudio 赋值；未就绪时为 null）
      var colorRowBuilder = null
      var colorStudio = (function () {
        var KEY = 'dshap.color'
        var STYLE_ID = 'dshap-color-style'
        // 幂等：apply() 可能被调用多次，先清掉上一轮遗留的圆点/面板，避免「每点一次多开一个」
        try {
          var _oldDot = document.getElementById('dshap-dot'); if (_oldDot !== null) _oldDot.remove()
          var _oldPanel = document.getElementById('dshap-panel'); if (_oldPanel !== null) _oldPanel.remove()
          var _oldLb = document.getElementById('dshap-list-btn'); if (_oldLb !== null) _oldLb.remove()
          var _oldLp = document.getElementById('dshap-list'); if (_oldLp !== null) _oldLp.remove()
        } catch (_) { /* ignore */ }
        var PRESETS = [
          { name: '荧光黄', hex: '#ffc300' },
          { name: '荧光绿', hex: '#2ecc71' },
          { name: '荧光青', hex: '#00c8ff' },
          { name: '荧光粉', hex: '#ff63c5' }
        ]
        function hexToRgba(hex, a) {
          var h = String(hex).replace('#', '')
          if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
          var n = parseInt(h, 16)
          if (isNaN(n)) return 'rgba(255,195,0,' + a + ')'
          var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
          return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'
        }
        function readColor() {
          try {
            var v = localStorage.getItem(KEY)
            if (typeof v === 'string' && /^#?[0-9a-fA-F]{6}$/.test(v)) {
              return v.charAt(0) === '#' ? v : '#' + v
            }
          } catch (_) { /* ignore */ }
          return null
        }
        function saveColor(hex) { try { localStorage.setItem(KEY, hex) } catch (_) { /* ignore */ } }
        // 自定义调色板：每次"选完颜色点确定"就往里加一块，持久化
        var CUSTOM_KEY = 'dshap.customs'
        function readCustoms() {
          try {
            var arr = JSON.parse(localStorage.getItem(CUSTOM_KEY))
            if (Array.isArray(arr)) {
              var out = []
              for (var i = 0; i < arr.length; i++) {
                if (typeof arr[i] === 'string' && /^#[0-9a-fA-F]{6}$/.test(arr[i]) && out.indexOf(arr[i]) === -1) out.push(arr[i])
              }
              return out
            }
          } catch (_) { /* ignore */ }
          return []
        }
        function saveCustoms(list) { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)) } catch (_) { /* ignore */ } }
        function addCustom(hex) {
          if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return
          var list = readCustoms()
          if (list.indexOf(hex) === -1) { list.push(hex); saveCustoms(list) }
          renderPanel()
        }
        function applyColor(hex) {
          try {
            // 只动我自己的变量，**不再劫持 DSH 的主题变量 `--dsw-alias-text-accent`**
            // （那会连整个界面的强调色一起改，太霸道、也容易被别处覆盖 → 表现就是"颜色丢了"）。
            document.documentElement.style.setProperty('--dshap-hl', hexToRgba(hex, 0.18))
            document.documentElement.style.setProperty('--dshap-accent', hex)
          } catch (_) { /* ignore */ }
        }
        function clearColor() {
          try {
            document.documentElement.style.removeProperty('--dshap-hl')
            document.documentElement.style.removeProperty('--dshap-accent')
            localStorage.removeItem(KEY)
            // 2026-10-16 修「取消自定义颜色之后，它没有变换到有用的颜色上」：
            // 只清全局笔色不够 —— 每条批注的颜色一经记录就**固化**在 dshap.itemColors 里
            // （见 colorForItem 的设计注释），所以必须一并忘掉，标记才会真的回落。
            try { localStorage.removeItem(ITEM_COLOR_KEY) } catch (_) { /* ignore */ }
          } catch (_) { /* ignore */ }
        }
        if (document.getElementById(STYLE_ID) === null) {
          var st = document.createElement('style')
          st.id = STYLE_ID
          st.textContent = '.dsh-ann-hl { background: var(--ann-hl, var(--dshap-hl, rgba(255,195,0,.15))) !important; }\n'
            // 关掉高亮块自带的那点淡入动画：插件每滚动一次就重建标记，
            // 新建的块会把动画重播一遍 → 看起来就是"框子慢半拍吸到位置上"。
            + '.dsh-ann-hl { animation: none !important; }\n'
            + '.dsh-ann-num { background: var(--dshap-accent, #4c9aff); color: #fff; }\n'
            // 稍微加宽"添加/编辑批注"卡片，好放下新加的配色行
            + '.dsh-ann-card { width: 470px !important; }\n'
            + '#dshap-panel a, #dshap-list a { color: #7cc4ff; text-decoration: underline; cursor: pointer; }'
            // 2026-10-16 用户：「界面里面那些字字号是改了，但是还是不明显，直接变成白的吧」——
            // 插件自己的界面（配色面板 / 大纲面板 / @ 引用清单 / 加批注卡片 / 提示框）文字一律纯白。
            // 这里**只加 CSS**，不碰任何逻辑；样式挂不上最多是颜色没变，绝不会影响插件启动。
            // 注意：**卡片里的按钮不能一起刷白** —— 「保存批注」是浅底按钮（宿主自己的
            // button-primary 配色），被 !important 刷成白字就成了白底白字、彻底看不见
            // （用户 2026-10-16 17:52 截图点名）。所以卡片改成白名单：
            //   只刷 标题 / 引文 / 输入框 / 颜色行标签 —— 按钮一律还给宿主配色。
            + '#dshap-panel, #dshap-panel *, #dshap-list, #dshap-list *, #dshap-mention, #dshap-mention *,'
            + ' .dsh-ann-tip, .dsh-ann-tip *, .dsh-ann-bar, .dsh-ann-bar *'
            + ' { color: #fff !important; }'
            + '.dsh-ann-card-title, .dsh-ann-quote, .dsh-ann-card textarea, .dsh-ann-card input,'
            + ' .dsh-ann-card .dshap-lbl { color: #fff !important; }'
            + '.dsh-ann-num { font-weight: 700; }'
            + '.dsh-ann-num { transform: translateY(-13px); }'
          document.head.appendChild(st)
        }
        var saved = readColor()
        if (saved !== null) applyColor(saved)

        var dot = document.createElement('div')
        dot.id = 'dshap-dot'
        dot.title = '批注配色：点开选色 · 可拖动到任意位置 · Alt+Shift+C 切换预设'
        dot.textContent = '🎨'
        dot.style.cssText = 'display:flex;align-items:center;justify-content:center;'
          + 'position:fixed;right:18px;top:92px;width:48px;height:48px;'
          + 'border-radius:50%;z-index:2147483646;cursor:grab;border:3px solid #fff;'
          + 'box-shadow:0 4px 16px rgba(0,0,0,.55);background:' + (saved || '#ffc300') + ';'
          + 'color:#111;font-size:22px;line-height:1;user-select:none;touch-action:none;'
        try {
          var _pos = localStorage.getItem('dshap.pos.v2')
          if (typeof _pos === 'string') {
            var _p = JSON.parse(_pos)
            if (_p !== null && typeof _p.left === 'number' && typeof _p.top === 'number') {
              dot.style.left = _p.left + 'px'
              dot.style.top = _p.top + 'px'
              dot.style.right = 'auto'
              dot.style.bottom = 'auto'
            }
          }
        } catch (_) { /* ignore */ }
        document.body.appendChild(dot)

        // ---------- 批注大纲列表（Obsidian 式：列全部标记，点一条跳过去）----------
        var INDEX_COLORS = ['#ffc300', '#ff4444', '#2ecc71', '#00c8ff', '#ff63c5', '#b06bff', '#ff9800', '#00d4a0']
        function colorForIndex(i) { return INDEX_COLORS[i % INDEX_COLORS.length] }
        // 2026-11-29 目标#10 用户原话「当我颜色变浅的时候，这个字看不清」
        // 编号数字的字色原先是写死的（面板 #111 / 正文 #fff）：底色一半深一半浅，固定字色必有一半糊掉。
        // inkOn(bg)：解析 #hex / rgb() / rgba()，算 WCAG 相对亮度，在黑字与白字里挑对比度更大的那个。
        function rgbOf(c) {
          var s = String(c || '').trim()
          var m = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(s)
          if (m !== null) {
            var h = m[1]
            if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2)
            return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
          }
          var r = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(s)
          if (r !== null) return [Math.round(+r[1]), Math.round(+r[2]), Math.round(+r[3])]
          return [255, 195, 0]
        }
        function relLum(rgb) {
          var a = []
          for (var i = 0; i < 3; i++) {
            var v = Math.max(0, Math.min(255, rgb[i])) / 255
            a.push(v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
          }
          return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
        }
        function inkOn(bg) {
          try {
            var L = relLum(rgbOf(bg))
            // 对比度 = (亮+0.05)/(暗+0.05)；黑字按 #111、白字按 #fff 实算，谁大用谁
            var vsBlack = (L + 0.05) / (relLum([17, 17, 17]) + 0.05)
            var vsWhite = (1.05) / (L + 0.05)
            return vsBlack >= vsWhite ? '#111' : '#fff'
          } catch (_) { return '#111' }
        }
        // 2026-11-29 用户原话「我有手动调调颜色的，那怎么办？应该做个判定吧」
        // 黑/白两档在中间调会双双失守（中灰 #808080：黑字 4.25、白字 3.99，都 <4.5）。
        // inkSafe(bg) → { c:字色, s:text-shadow 值(可空) }。底色**不动**，保留他手选的色；
        // 两档都不够时给字形加一圈反向光晕兜住边缘，并留 s 供界面提示「已自动加固」。
        function inkSafe(bg) {
          var c = inkOn(bg)
          try {
            var L = relLum(rgbOf(bg))
            var LB = relLum([23, 24, 26]), LW = 1.0   // #17181A：UI 评审定的深墨档（P0-1），比 #111 稍暖、更贴这套深灰底
            var rBlack = (L + 0.05) / (LB + 0.05)
            var rWhite = (LW + 0.05) / (L + 0.05)
            // 2026-11-29 用户原话「改黑色行了」：浅色底上白字看不清，一律**优先深墨**。
            // 2026-11-29 P0-1（UI 评审＋用户「按 P0 改，色块数字墨色深」）：切换门槛从 3:1 提到 **4.5:1**，
            // 即只有底色深到深墨都过不了线时才退白字；盘上色板 8 色配 #17181A 实测 5.21~11.05，全部达标。
            c = rBlack >= 4.5 ? '#17181A' : '#fff'
            var r = c === '#17181A' ? rBlack : rWhite
            if (r >= 4.5) return { c: c, s: '' }
            return (c === '#fff')
              ? { c: '#fff', s: '0 0 2px rgba(0,0,0,.95),0 0 4px rgba(0,0,0,.85)' }
              : { c: '#17181A', s: '0 0 2px rgba(255,255,255,.95),0 0 4px rgba(255,255,255,.85)' }
          } catch (_) { return { c: c, s: '' } }
        }
        

      // 2026-11-27 用户「这里有时会出现两个，这是不对的」：僵尸实例建的浮层不摘掉就会各留一份
      // （两颗「N 条批注」、两颗📋、多套 overlay）。装载时先把同名旧节点全清，DOM 里只留本实例这一份。
      try {
        var staleSel = '[data-annotation-chip],[data-annotation-tip-layer],#dshap-list-btn,.dsh-ann-overlay,.dsh-ann-num-layer'
        var stale = document.querySelectorAll(staleSel)
        for (var si = stale.length - 1; si >= 0; si--) stale[si].remove()
      } catch (eSweep) { /* ignore */ }
        var listBtn = document.createElement('div')
        listBtn.id = 'dshap-list-btn'
        listBtn.title = '批注大纲：点一下打开 · 按住可拖到任意位置（位置会记住）'
        listBtn.textContent = '📋'
        listBtn.style.cssText = 'display:flex;align-items:center;justify-content:center;'
          + 'position:fixed;right:18px;top:148px;width:48px;height:48px;'
          + 'border-radius:50%;z-index:2147483646;cursor:grab;border:3px solid #fff;'
          + 'box-shadow:0 4px 16px rgba(0,0,0,.55);background:#333;'
          + 'color:#eee;font-size:20px;line-height:1;user-select:none;touch-action:none;'
        document.body.appendChild(listBtn)
        // ===== 2026-10-30（用户截图点名这个 📋 钮「不能随意拖动」）=====
        // 它此前只有点击、没有任何拖动逻辑。现在：按住拖走 + 位置存 localStorage；
        // 移动超过 4px 才算拖动，松手后 400ms 内把紧随其后的 click 吞掉，避免「拖完顺手打开了面板」。
        ;(function makeBtnDraggable(el, key) {
          function load() {
            try {
              var o = JSON.parse(localStorage.getItem(key) || 'null')
              if (o && typeof o.left === 'number' && typeof o.top === 'number') return o
            } catch (_) { /* ignore */ }
            return null
          }
          var p0 = load()
          if (p0) {
            el.style.left = p0.left + 'px'; el.style.top = p0.top + 'px'
            el.style.right = 'auto'; el.style.bottom = 'auto'
          }
          el.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return
            var r = el.getBoundingClientRect()
            var sx = e.clientX, sy = e.clientY
            var ox = sx - r.left, oy = sy - r.top, moved = false
            function mv(ev) {
              if (!moved) {
                if (Math.abs(ev.clientX - sx) < 4 && Math.abs(ev.clientY - sy) < 4) return
                moved = true
                el.style.cursor = 'grabbing'
              }
              var w = el.offsetWidth || 48, h = el.offsetHeight || 48
              moveAnnotationGroup(r, ev.clientX - sx, ev.clientY - sy)
            }
            function up() {
              document.removeEventListener('pointermove', mv, true)
              document.removeEventListener('pointerup', up, true)
              document.removeEventListener('pointercancel', up, true)
              el.style.cursor = 'grab'
              if (!moved) return
              try {
                var rr = el.getBoundingClientRect()
                localStorage.setItem(key, JSON.stringify({ left: Math.round(rr.left), top: Math.round(rr.top) }))
              } catch (_) { /* ignore */ }
              var swallow = function (ce) {
                ce.stopPropagation(); ce.preventDefault()
                el.removeEventListener('click', swallow, true)
              }
              el.addEventListener('click', swallow, true)
              setTimeout(function () { el.removeEventListener('click', swallow, true) }, 400)
            }
            document.addEventListener('pointermove', mv, true)
            document.addEventListener('pointerup', up, true)
            document.addEventListener('pointercancel', up, true)
          }, true)
        })(listBtn, 'dshap.listbtn.pos.v1')

        var listPanel = document.createElement('div')
        listPanel.id = 'dshap-list'
        listPanel.style.cssText = 'display:none;position:fixed;right:18px;top:206px;z-index:2147483646;'
          + 'box-sizing:border-box;width:460px;max-width:calc(100vw - 36px);max-height:55vh;overflow:auto;padding:10px;border-radius:12px;'   // 2026-12-02 用户「现在这个对话它显得有些窄…看不全这个文字」：340→460px（窄屏自动收进视口）；max-height 55vh 保留（2026-11-29 P0-6）
          + 'border:1px solid var(--dsw-alias-border-inverted,#444);'
          + 'background:var(--dsw-alias-bg-layer-2,#2c2c2e);color:var(--dsw-alias-label-primary,#eee);'
          + 'font-family:var(--dsw-font-family,system-ui);font-size:12px;'
          + 'box-shadow:var(--dsw-shadow-lv3,0 8px 24px rgba(0,0,0,.4));'
        document.body.appendChild(listPanel)

        // ===== 2026-10-30（用户原话）：「这个改成 可以随着意移动，也加下 勾选 叫锁定位置」=====
        // 批注大纲浮卡此前写死 right:18px / top:206px，不能挪。现在：可拖拽 + 位置存档 + 「锁定位置」勾选。
        var LIST_POS_KEY = 'dshap.list.pos.v1'
        var LIST_LOCK_KEY = 'dshap.list.lock.v1'
        // 「自动携带批注」开关（2026-11-26 用户要求）：勾上＝现状（每次发送自动拼批注块）；
        // 不勾＝不自动注入每轮对话，只有草稿里显式出现「@」引用时才拼入。默认勾上。
        var AUTO_ATTACH_KEY = 'dshap.autoattach.v1'
        function isAutoAttach() {
          try { return localStorage.getItem(AUTO_ATTACH_KEY) !== '0' } catch (_) { return true }
        }
        function setAutoAttach(v) {
          try { localStorage.setItem(AUTO_ATTACH_KEY, v ? '1' : '0') } catch (_) { /* ignore */ }
        }
        // 2026-11-27 修「批注拼稿失败：isAutoAttach is not defined」：这个开关定义在内层 IIFE 里，
        // 而拼稿的调用点在外层作用域（client.js:3993）→ 够不着。按本文件既有写法挂到 window 上共享。
        try { window.__dshapIsAutoAttach = isAutoAttach } catch (_) { /* ignore */ }
        function loadListPos() {
          try {
            var o = JSON.parse(localStorage.getItem(LIST_POS_KEY) || 'null')
            if (o && typeof o.left === 'number' && typeof o.top === 'number') return o
          } catch (_) { /* ignore */ }
          return null
        }
        function saveListPos(l, t) {
          try { localStorage.setItem(LIST_POS_KEY, JSON.stringify({ left: Math.round(l), top: Math.round(t) })) } catch (_) { /* ignore */ }
        }
        function isListLocked() {
          try { return localStorage.getItem(LIST_LOCK_KEY) === '1' } catch (_) { return false }
        }
        function setListLocked(v) {
          try { localStorage.setItem(LIST_LOCK_KEY, v ? '1' : '0') } catch (_) { /* ignore */ }
        }
        function applyListPos() {
          var p = loadListPos()
          if (!p) return
          var w = listPanel.offsetWidth || 340
          var h = listPanel.offsetHeight || 220
          var left = Math.max(0, Math.min(p.left, Math.max(0, window.innerWidth - w)))
          var top = Math.max(0, Math.min(p.top, Math.max(0, window.innerHeight - h)))
          listPanel.style.left = left + 'px'
          listPanel.style.top = top + 'px'
          listPanel.style.right = 'auto'
        }
        // 2026-10-30（用户原话「下面这个不跟着动呀」）：大纲浮卡跟随 📋 钮——钮拖到哪，卡片贴到它正下方。
        // 「锁定位置」勾上时不跟随（卡片钉在当前位置）。
        function syncListPanelToBtn() {
          try {
            if (!listPanel || listPanel.style.display === 'none') return
            if (isListLocked()) return
            var r = listBtn.getBoundingClientRect()
            var w = listPanel.offsetWidth || 340
            var h = listPanel.offsetHeight || 220
            var left = Math.min(Math.max(4, r.right - w), Math.max(4, window.innerWidth - w - 4))
            var top = Math.min(Math.max(4, r.bottom + 8), Math.max(4, window.innerHeight - h - 4))
            listPanel.style.left = Math.round(left) + 'px'
            listPanel.style.top = Math.round(top) + 'px'
            listPanel.style.right = 'auto'
            listPanel.style.bottom = 'auto'
          } catch (_) { /* ignore */ }
        }
        // 只有按在「非交互元素」上才开始拖，避免拖动抢掉「一键清空全部 / ✕ / 勾选」的点击
        function isInteractiveTarget(t) {
          try {
            return !!(t && t.closest && t.closest('input,button,a,select,textarea,[data-dshap-nodrag]'))
          } catch (_) { return false }
        }
        // 2026-10-30 第 2 版：第 1 版把 pointermove 挂在手柄自己身上，宿主在 document 捕获相
        // 先处理指针事件 → 拖不动。改成：按下记起点，document 捕获相收 move/up；移动 >4px 才算拖，
        // 这样点大纲条目不会被误判成拖动。
        function dragState(msg) {
          try {
            var el = listPanel.querySelector('[data-dshap-dragstate]')
            if (el) el.textContent = msg
          } catch (_) { /* ignore */ }
        }
        // 2026-10-30 第 3 版（前两版用户报「还是动不了」）：
        // ① 从上到下都绑不住 → 改成在 **document 捕获相**装一个全局监听，按在任何位置都能起拖：
        //    命中条件只有「按在浮卡里面 + 不是勾选/按钮这类交互件」。
        // ② 不再只认标题栏 —— 用户多半是按在卡片主体上，之前那样当然拖不动。
        // ③ 按下/移动时在标题栏回显「按住中…／拖动中」，一眼能看出监听到底有没有收到事件。
        // 2026-10-30（用户原话「他两个是一起的」）：📋 钮和大纲浮卡当**一个整体**移动 ——
        // 拖钮或拖卡，两边一起走，相对位置不变（卡片始终贴在钮正下方）。
        function moveAnnotationGroup(baseRect, dx, dy) {
          try {
            var w = listBtn.offsetWidth || 48
            var h = listBtn.offsetHeight || 48
            var left = Math.max(4, Math.min(baseRect.left + dx, window.innerWidth - w - 4))
            var top = Math.max(4, Math.min(baseRect.top + dy, window.innerHeight - h - 4))
            listBtn.style.left = Math.round(left) + 'px'
            listBtn.style.top = Math.round(top) + 'px'
            listBtn.style.right = 'auto'
            listBtn.style.bottom = 'auto'
            try {
              localStorage.setItem('dshap.listbtn.pos.v1', JSON.stringify({ left: Math.round(left), top: Math.round(top) }))
            } catch (_) { /* ignore */ }
            syncListPanelToBtn()
          } catch (_) { /* ignore */ }
        }
        function makeListDraggable() {
          if (makeListDraggable.__bound) return
          makeListDraggable.__bound = true
          document.addEventListener('pointerdown', function (e) {
            if (!e.target || !listPanel.contains(e.target)) return
            if (e.pointerType === 'mouse' && e.button !== 0) return
            if (isListLocked()) return
            if (isInteractiveTarget(e.target)) return
            dragState('按住中…')
            var r0 = listPanel.getBoundingClientRect()
            var g0 = listBtn.getBoundingClientRect()
            var startX = e.clientX
            var startY = e.clientY
            var ox = e.clientX - r0.left
            var oy = e.clientY - r0.top
            var moved = false
            function mv(ev) {
              if (!moved) {
                if (Math.abs(ev.clientX - startX) < 4 && Math.abs(ev.clientY - startY) < 4) return
                moved = true
                dragState('拖动中')
                listPanel.style.left = r0.left + 'px'
                listPanel.style.top = r0.top + 'px'
                listPanel.style.right = 'auto'
              }
              moveAnnotationGroup(g0, ev.clientX - startX, ev.clientY - startY)
            }
            function up() {
              dragState('')
              document.removeEventListener('pointermove', mv, true)
              document.removeEventListener('pointerup', up, true)
              document.removeEventListener('pointercancel', up, true)
              if (moved) { try { syncListPanelToBtn() } catch (_) { /* ignore */ } }
            }
            document.addEventListener('pointermove', mv, true)
            document.addEventListener('pointerup', up, true)
            document.addEventListener('pointercancel', up, true)
          }, true)
        }

        var panel = document.createElement('div')
        panel.id = 'dshap-panel'
        panel.style.cssText = 'display:none;position:fixed;z-index:2147483646;'
          + 'box-sizing:border-box;width:280px;padding:14px;border-radius:14px;'
          + 'border:1px solid var(--dsw-alias-border-inverted,#444);'
          + 'background:var(--dsw-alias-bg-layer-2,#2c2c2e);color:var(--dsw-alias-label-primary,#eee);'
          + 'font-family:var(--dsw-font-family,system-ui);font-size:13px;'
          + 'box-shadow:var(--dsw-shadow-lv3,0 8px 24px rgba(0,0,0,.4));'
        document.body.appendChild(panel)

        // ---------- 自定义取色盘（自带「确定 / 取消」）----------
        // 起因（用户 2026-10-16 原话）：「调色时现在是点非调色界面的地方来确认调色，
        // 不如直接给个明确的确认按钮」。原实现用原生 <input type="color"> —— 那个盘
        // 没有确定键，只能点别处关闭，所以换成本地自绘的 HSV 盘 + 明确的按钮。
        var pickerOpen = false
        var pkH = 300, pkS = 0.55, pkV = 1, pkSeed = '#ffc300'
        function pkClamp(n, a, b) { return n < a ? a : (n > b ? b : n) }
        function pkRgb(hex) {
          var h = String(hex).replace('#', '')
          if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
          var n = parseInt(h, 16)
          if (isNaN(n)) return [255, 195, 0]
          return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
        }
        function pkHexFromHsv(h, s, v) {
          var c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c
          var r = 0, g = 0, b = 0
          if (h < 60) { r = c; g = x } else if (h < 120) { r = x; g = c }
          else if (h < 180) { g = c; b = x } else if (h < 240) { g = x; b = c }
          else if (h < 300) { r = x; b = c } else { r = c; b = x }
          function q(n) { var t = Math.round((n + m) * 255); if (t < 0) t = 0; if (t > 255) t = 255; return (t < 16 ? '0' : '') + t.toString(16) }
          return '#' + q(r) + q(g) + q(b)
        }
        function pkHsvFromHex(hex) {
          var c = pkRgb(hex)
          var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255
          var mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, h = 0
          if (d !== 0) {
            if (mx === r) h = 60 * (((g - b) / d) % 6)
            else if (mx === g) h = 60 * ((b - r) / d + 2)
            else h = 60 * ((r - g) / d + 4)
          }
          if (h < 0) h += 360
          return [h, mx === 0 ? 0 : d / mx, mx]
        }
        function resetPickerSeed(cur) {
          var seed = (typeof cur === 'string' && /^#[0-9a-fA-F]{6}$/.test(cur)) ? cur : (pkSeed || '#ffc300')
          pkSeed = seed
          var s = pkHsvFromHex(seed)
          pkH = s[0]; pkS = s[1]; pkV = s[2]
        }
        function renderPicker(host, onOk, onCancel) {
          var wrap = document.createElement('div')
          wrap.style.cssText = 'margin:4px 0 12px;padding:10px;border-radius:10px;'
            + 'border:1px solid var(--dsw-alias-border-inverted,#444);background:rgba(127,127,127,.10);'
          // 用户 2026-10-16：「到底是什么，让人能看得清」——先把这盘怎么用写出来。
          var hint = document.createElement('div')
          hint.textContent = '拖动选色 · 也可直接敲 16 进制 · 选完点「确定」'
          hint.style.cssText = 'font-size:12px;line-height:1.5;color:#cfcfcf;margin-bottom:9px;'
          wrap.appendChild(hint)
          var sv = document.createElement('div')
          var hue = document.createElement('div')
          var svDot = document.createElement('div')
          var hueDot = document.createElement('div')
          var chip = document.createElement('div')
          var hexIn = document.createElement('input')
          var rgb = document.createElement('div')
          sv.style.cssText = 'position:relative;height:118px;border-radius:9px;cursor:crosshair;touch-action:none;'
            + 'border:1px solid var(--dsw-alias-border-inverted,#444);'
          hue.style.cssText = 'position:relative;height:18px;margin-top:10px;border-radius:9px;cursor:pointer;touch-action:none;'
            + 'border:1px solid var(--dsw-alias-border-inverted,#444);'
            + 'background:linear-gradient(to right,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00);'
          svDot.style.cssText = 'position:absolute;width:14px;height:14px;border-radius:50%;border:2px solid #fff;'
            + 'box-shadow:0 0 2px rgba(0,0,0,.85);pointer-events:none;transform:translate(-50%,-50%);'
          hueDot.style.cssText = svDot.style.cssText
          chip.style.cssText = 'width:32px;height:32px;border-radius:8px;flex:0 0 auto;'
            + 'border:1px solid rgba(127,127,127,.45);'
          hexIn.type = 'text'
          hexIn.spellcheck = false
          hexIn.title = '也可以直接敲 16 进制色值，例如 #ff63c5'
          hexIn.style.cssText = 'width:auto;flex:1 1 auto;min-width:0;padding:7px 9px;border-radius:8px;font-size:13px;font-weight:600;'
            + 'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;'
            + 'border:1px solid var(--dsw-alias-border-inverted,#444);background:rgba(127,127,127,.14);color:#eaeaea;'
          // 原来 flex:1 1 auto + 10px，在 224px 面板里被挤成「21 G194 B180」（截图里被切掉）。
          // 改成不收缩 + 12px，面板同时加宽到 280px。
          rgb.style.cssText = 'font-size:12px;color:#cfcfcf;flex:0 0 auto;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;'
          function curHex() { return pkHexFromHsv(pkH, pkS, pkV) }
          function paint(keepInput) {
            var hx = curHex()
            sv.style.background = 'linear-gradient(to top,#000,rgba(0,0,0,0)),'
              + 'linear-gradient(to right,#fff,hsl(' + Math.round(pkH) + ',100%,50%))'
            svDot.style.left = (pkS * 100) + '%'
            svDot.style.top = ((1 - pkV) * 100) + '%'
            hueDot.style.left = ((pkH / 360) * 100) + '%'
            chip.style.background = hx
            if (keepInput !== true) hexIn.value = hx
            var c = pkRgb(hx)
            rgb.textContent = 'R' + c[0] + ' G' + c[1] + ' B' + c[2]
          }
          function dragOn(el, apply) {
            el.addEventListener('pointerdown', function (e) {
              e.stopPropagation(); e.preventDefault()
              try { el.setPointerCapture(e.pointerId) } catch (_) { /* ignore */ }
              apply(e)
              el.addEventListener('pointermove', apply)
              el.addEventListener('pointerup', function up(ev) {
                try { el.releasePointerCapture(ev.pointerId) } catch (_) { /* ignore */ }
                el.removeEventListener('pointermove', apply)
                el.removeEventListener('pointerup', up)
              })
            })
          }
          dragOn(sv, function (e) {
            var r = sv.getBoundingClientRect()
            pkS = pkClamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1)
            pkV = 1 - pkClamp((e.clientY - r.top) / Math.max(1, r.height), 0, 1)
            paint()
          })
          dragOn(hue, function (e) {
            var r = hue.getBoundingClientRect()
            pkH = pkClamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * 360
            paint()
          })
          hexIn.addEventListener('input', function () {
            var v = String(hexIn.value || '').trim()
            if (!/^#?[0-9a-fA-F]{6}$/.test(v)) return
            var s = pkHsvFromHex(v.charAt(0) === '#' ? v : '#' + v)
            pkH = s[0]; pkS = s[1]; pkV = s[2]
            paint(true)
          })
          hexIn.addEventListener('blur', function () { hexIn.value = curHex() })
          sv.appendChild(svDot)
          hue.appendChild(hueDot)
          wrap.appendChild(sv)
          wrap.appendChild(hue)
          var line = document.createElement('div')
          line.style.cssText = 'display:flex;align-items:center;gap:9px;margin-top:10px;'
          line.appendChild(chip); line.appendChild(hexIn); line.appendChild(rgb)
          wrap.appendChild(line)
          var btns = document.createElement('div')
          btns.style.cssText = 'display:flex;gap:9px;margin-top:10px;'
          var noBtn = document.createElement('button')
          noBtn.textContent = '取消'
          noBtn.style.cssText = 'flex:1 1 0;padding:9px 10px;border-radius:9px;cursor:pointer;font-size:13px;font-weight:600;color:#eaeaea;'
            + 'border:1px solid var(--dsw-alias-border-inverted,#444);background:rgba(127,127,127,.14);'
          var okBtn = document.createElement('button')
          okBtn.textContent = '确定'
          okBtn.style.cssText = 'flex:1 1 0;padding:9px 10px;border-radius:9px;cursor:pointer;font-size:13px;'
            + 'font-weight:600;border:1px solid #2563eb;background:#2563eb;color:#fff;'
          // 「确定 / 取消」由调用方决定：🎨 面板走 set()+addCustom()；
          // 批注卡片里的配色行走 bindToCard()（把颜色记到那一条批注身上）。
          okBtn.addEventListener('click', function (e) {
            e.stopPropagation()
            if (typeof onOk === 'function') onOk(curHex())
          })
          noBtn.addEventListener('click', function (e) {
            e.stopPropagation()
            if (typeof onCancel === 'function') onCancel()
          })
          btns.appendChild(noBtn); btns.appendChild(okBtn)
          wrap.appendChild(btns)
          host.appendChild(wrap)
          paint()
        }
        function renderPanel() {
          panel.innerHTML = ''
          var head = document.createElement('div')
          head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;'
          var title = document.createElement('div')
          title.textContent = '批注配色'
          title.style.cssText = 'font-weight:600;font-size:15px;'
          head.appendChild(title)
          var closeBtn = document.createElement('div')
          closeBtn.textContent = '✕'
          closeBtn.title = '关闭 (Esc)'
          closeBtn.style.cssText = 'cursor:pointer;padding:0 4px;font-size:14px;line-height:1;'
            + 'color:var(--dsw-alias-label-secondary,#aaa);'
          closeBtn.addEventListener('click', function (e) { e.stopPropagation(); setOpen(false) })
          head.appendChild(closeBtn)
          panel.appendChild(head)
          var row = document.createElement('div')
          row.style.cssText = 'display:flex;gap:8px;margin-bottom:10px;'
          PRESETS.forEach(function (p) {
            var sw = document.createElement('div')
            sw.title = p.name
            sw.style.cssText = 'width:32px;height:32px;border-radius:9px;cursor:pointer;'
              + 'border:2px solid ' + (readColor() === p.hex ? '#fff' : 'transparent') + ';'
              + 'background:' + p.hex + ';'
            sw.addEventListener('click', function () { set(p.hex) })
            row.appendChild(sw)
          })
          panel.appendChild(row)
          var cur0 = readColor()
          var isPreset = false
          for (var pi = 0; pi < PRESETS.length; pi++) { if (PRESETS[pi].hex === cur0) { isPreset = true; break } }
          var customWrap = document.createElement('div')
          customWrap.title = '自定义颜色：点开取色盘，选完点「确定」'
          customWrap.style.cssText = 'position:relative;width:32px;height:32px;border-radius:9px;cursor:pointer;'
            + 'border:2px solid ' + (cur0 !== null && !isPreset ? '#fff' : 'transparent') + ';'
            + 'background:conic-gradient(#ff4444,#ffc300,#2ecc71,#00c8ff,#b06bff,#ff4444);'
          customWrap.addEventListener('click', function (e) {
            e.stopPropagation()
            pickerOpen = !pickerOpen
            if (pickerOpen) resetPickerSeed(cur0)
            renderPanel()
          })
          row.appendChild(customWrap)
          panel.appendChild(row)
          // 取色盘（自带「确定 / 取消」）。只有点过彩虹色块才展开，
          // 展开时把当前色作为起点，取消 = 什么都不改。
          if (pickerOpen) {
            renderPicker(panel, function (hx) {
              pickerOpen = false
              set(hx)         // 上色 + 存 localStorage + 立刻刷标记 + 重建面板
              addCustom(hx)   // 加进「我的颜色」
            }, function () {
              pickerOpen = false
              renderPanel()
            })
          }
          // 简化：去掉「统一色 / 按编号分色」开关。
          // 现在就是一句话：每条批注记自己的颜色；没记过的回落编号色表（1、2、3…）。
          var customs = readCustoms()
          if (customs.length > 0) {
            var clbl = document.createElement('div')
            clbl.textContent = '我的颜色（点✕删除）'
            clbl.style.cssText = 'font-size:12px;color:#cfcfcf;margin:0 0 8px;'
            panel.appendChild(clbl)
            var crow = document.createElement('div')
            crow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;'
            customs.forEach(function (hex) {
              var cb = document.createElement('div')
              cb.title = hex + '（右上 ✕ 删除；右键也可删）'
              cb.style.cssText = 'position:relative;width:32px;height:32px;border-radius:9px;cursor:pointer;'
                + 'border:2px solid ' + (readColor() === hex ? '#fff' : 'transparent') + ';background:' + hex + ';'
              cb.addEventListener('click', function () { set(hex) })
              // 2026-11-27 用户读数「自定义出来的色块没法清除」：原来只有 contextmenu，
              // 宿主里右键这条路不可靠 → 加一颗可见的 ✕，并用 pointerdown 双绑（同 click 被吞的病因）。
              var del = document.createElement('span')
              del.textContent = '✕'
              del.title = '删除这个自定义颜色'
              del.setAttribute('data-dshap-nodrag', '1')
              del.style.cssText = 'position:absolute;top:-6px;right:-6px;min-width:16px;height:16px;line-height:15px;'
                + 'text-align:center;font-size:10px;border-radius:8px;background:#c0392b;color:#fff;cursor:pointer;'
              var dropIt = function (e) {
                e.preventDefault(); e.stopPropagation()
                var list = readCustoms()
                var idx = list.indexOf(hex)
                if (idx !== -1) { list.splice(idx, 1); saveCustoms(list) }
                // 删的正是当前生效的那颗 → 一并清掉全局色，正文色块才会真的回落
                if (readColor() === hex) { try { clearColor() } catch (_) { /* ignore */ } }
                renderPanel()
              }
              del.addEventListener('pointerdown', dropIt)
              del.addEventListener('click', dropIt)
              cb.addEventListener('contextmenu', function (e) { e.preventDefault(); dropIt(e) })
              cb.appendChild(del)
              crow.appendChild(cb)
            })
            panel.appendChild(crow)
          }
          var reset = document.createElement('button')
          reset.textContent = '恢复默认'
          reset.style.cssText = 'margin-top:10px;width:100%;padding:5px 8px;border-radius:7px;cursor:pointer;'
            + 'border:1px solid var(--dsw-alias-border-inverted,#444);background:transparent;'
            + 'color:var(--dsw-alias-label-secondary,#aaa);font-size:12px;'
          // 「恢复默认」= 清掉长期驻留的自定义色 → 立刻回落到编号色表（1 黄 2 红 3 绿…）
          // 2026-11-27 补：以前只清笔色与每条固化色，**自定义色板 dshap.customs 没清**，
          // 面板上「我的颜色」那几格原样留着 → 用户看到的就是「这个开关失效了」。
          reset.addEventListener('click', function () {
            clearColor()
            try { saveCustoms([]) } catch (_) { /* ignore */ }
            dot.style.background = '#ffc300'
            _lastColor = '\u0000force'   // 逼下一次比对必定重刷
            applyMarkerState()
            renderPanel()
          })
          panel.appendChild(reset)
          // 自检角标开关（默认关）：与插件页那行「配置」共用同一个 localStorage 键。
          // 勾上立刻显示/隐藏 —— 角标那段监听同名事件，所以不用刷新页面。
          var badgeRow = document.createElement('label')
          badgeRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;color:#cfcfcf;cursor:pointer;'
          var badgeBox = document.createElement('input')
          badgeBox.type = 'checkbox'
          try { badgeBox.checked = window.localStorage.getItem('dshap-badge-visible') === '1' } catch (e1) { /* ignore */ }
          badgeBox.addEventListener('change', function () {
            try { window.localStorage.setItem('dshap-badge-visible', badgeBox.checked ? '1' : '0') } catch (e2) { /* ignore */ }
            try { window.dispatchEvent(new Event('dshap-badge-visible-change')) } catch (e3) { /* ignore */ }
          })
          badgeRow.appendChild(badgeBox)
          badgeRow.appendChild(document.createTextNode('显示自检角标（诊断用：正文画不出标注时看明细）'))
          panel.appendChild(badgeRow)
          // 2026-11-27：「N 条批注」那颗也做一个开关（用户原话「这个也做一个开关，放到这里面」）。
          var chipRow = document.createElement('label')
          chipRow.style.cssText = 'display:flex;align-items:center;gap:8px;margin-top:6px;font-size:13px;color:#cfcfcf;cursor:pointer;'
          var chipBox = document.createElement('input')
          chipBox.type = 'checkbox'
          try { chipBox.checked = window.localStorage.getItem('dshap.chip.visible') !== '0' } catch (eC1) { chipBox.checked = true }
          chipBox.addEventListener('change', function () {
            try { window.localStorage.setItem('dshap.chip.visible', chipBox.checked ? '1' : '0') } catch (eC2) { /* ignore */ }
            // 关的那一下立刻收掉已经挂在页面上的那颗；开的那一下等下一次有选中文本时自然出现。
            if (!chipBox.checked) {
              try {
                var layers = document.querySelectorAll('[data-annotation-chip]')
                for (var li = 0; li < layers.length; li++) layers[li].style.display = 'none'
              } catch (eC3) { /* ignore */ }
            }
          })
          chipRow.appendChild(chipBox)
          chipRow.appendChild(document.createTextNode('显示「N 条批注」那颗（选中文字时输入框旁的计数）'))
          panel.appendChild(chipRow)
          // ===== 2026-10-30：「记忆自动注入」勾选行已按用户要求撤掉（原话 m00548「直接取消掉这个」+ m00552「就不这个功能了」）=====
          // 撤掉的原因：面板那行写入宿主命名空间读不回来（scope.set 之后 getSnapshot 拿不到新值），勾选状态是假的；
          // 功能整块下线＝记忆恢复成插件自带的每轮自动注入，界面不再提供开关。gate 服务端在 enabled=false 时逐轮放行，行为不变。
          // 自检状态行（第 6 次修 · 不依赖浮层）：直接在面板里读 __dshapSelfTest()。
           // 为什么搬进面板：浮层角标在真实页面里收不到指针事件（实测计数 #0 不涨），
           // 而面板是宿主正常渲染的节点，点击与读数都可靠 → 诊断价值保留、交互风险清零。
           var selfRow = document.createElement('div')
           selfRow.style.cssText = 'margin-top:10px;font-size:13px;line-height:1.7;color:#eaeaea;'
           function paintSelf() {
             try {
               if (typeof window.__dshapSelfTest !== 'function') { selfRow.textContent = '自检：函数不在（插件没加载／页面没刷新）'; return }
               var r = window.__dshapSelfTest()
               var pr = r.problems || []
               var n = (window.__dshapBadgeClicks || 0)
               selfRow.textContent = (r.ok ? '✅ 自检 OK' : '⚠️ 自检 ' + pr.length + ' 个问题：' + pr.slice(0, 2).join('；'))
                 + '（浮层收到事件 ' + n + ' 次' + (n === 0 ? '＝浮层被挡住了，看本行就够' : '') + '）'
                 // 2026-11-27 面板只留一行摘要：明细（自检时间/数字/遥测/v2.0/关于）归自检浮窗，
                 // 不再灌进气泡 —— 之前这段把 detail 全文塞进 selfRow，配色窗口才被撑满。
             } catch (eSelf) { selfRow.textContent = '自检：跑挂了 ' + (eSelf && eSelf.message) }
           }
           // 【第一百五十五刀·2026-12-08 用户原话「给它个按钮，可以提前缓冲数据」】
           //   实测速率＝一批 183 行／1.8 秒 ⇒ 差 1000 行≈10s、3000 行≈30s。按一次搬一拍（不自动连撞），
           //   避开第二十九刀那个病：后台反复把虚拟滚动窗口从你眼前拽走＝打字延时/看着卡死。
           //   搬完之后目标行已在页面上 ⇒ 跳转走本地直滚 <0.1 秒（跟距离无关）。
           var warmBtn = document.createElement('button')
           warmBtn.type = 'button'
           warmBtn.textContent = '提前缓冲（按一次搬一拍）'
           warmBtn.style.cssText = 'margin-top:6px;margin-left:6px;padding:6px 12px;font-size:13px;border-radius:6px;border:1px solid rgba(127,127,127,.45);background:rgba(127,127,127,.14);color:#eaeaea;cursor:pointer;'
           warmBtn.addEventListener('click', function () {
             try {
               if (typeof window.__dshapLoadThrough !== 'function') { ocRow.textContent = '缓冲：宿主没暴露 loadThrough，搬不了'; return }
               var sidW2 = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
               if (sidW2 === '') { ocRow.textContent = '缓冲：认不出当前对话'; return }
               var tgt2 = warmSeqScan(function () {
                 var a2 = JSON.parse(localStorage.getItem('dshap.items.' + sidW2) || '[]')
                 return a2.map(function (x) { return x && x.seqKey })
               })
               if (tgt2 === 0) { ocRow.textContent = '缓冲：这个对话里没有带轮号的批注，不用搬'; return }
               var old2 = warmSeqScan(function () {
                 var rs2 = document.querySelectorAll('[data-chat-anchor-key]')
                 var o2 = []
                 for (var i2 = 0; i2 < rs2.length; i2++) o2.push(rs2[i2].getAttribute('data-chat-anchor-key'))
                 return o2
               })
               if (old2 !== 0 && old2 <= tgt2) { ocRow.textContent = '缓冲：已覆盖到第 ' + tgt2 + ' 轮，现在点条目都是秒到'; return }
               ocRow.textContent = '缓冲中…目标第 ' + tgt2 + ' 轮（当前最小=' + old2 + '，差约 ' + Math.max(0, old2 - tgt2) + ' 行；再按一次继续）'
               window.__dshapLoadThrough(tgt2)
               try { localStorage.setItem('dshap.warmBtn', JSON.stringify({ tgt: tgt2, from: old2, ts: Date.now() })) } catch (_wbe) { }
             } catch (_wb0) { ocRow.textContent = '缓冲：跑挂了 ' + (_wb0 && _wb0.message) }
           })
           try { (document.getElementById('dshap-panel') || document.body).appendChild(warmBtn) } catch (_wp0) { }
            // 【第一百八十二刀·用户原话「这个勾勾上之后，它应该是直接给我翻到最上面」「不管你上下文有多远，它都全部显示」】
            //   上面那颗按钮一次只搬一拍，要按十几下＝他说的"没意义"。这里把同一套动作做成可自动连拍，
            //   由「显示全部标注」勾选触发：**目标与停止条件一律沿用上面那三行**（tgt/old/覆盖即停），
            //   不自造 seq、不换算法。安全闸：①最多 12 拍（≈26 秒）到点就停并把话说清；②勾掉立刻停；
            //   ③已在搬就不叠第二台（防两台泵互相拽虚拟窗口＝第二十九刀的打字卡死病）。
            window.__dshapWarmAuto = function (on) {
              try {
                var st = window.__dshapWarmSt || (window.__dshapWarmSt = { timer: null, beats: 0 })
                if (!on) { if (st.timer !== null) { clearTimeout(st.timer); st.timer = null } return }
                if (st.timer !== null) return
                if (typeof window.__dshapLoadThrough !== 'function') return
                var sidW3 = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
                if (sidW3 === '') return
                var tgt3 = warmSeqScan(function () {
                  var a3 = JSON.parse(localStorage.getItem('dshap.items.' + sidW3) || '[]')
                  return a3.map(function (x) { return x && x.seqKey })
                })
                if (tgt3 === 0) {
                  // 【第一百九十一刀·用户原话「我已经勾上全部显示，全部标注都没有显示全部标注啊，这又是一小段」】
                  //   旧版这一句 `if (tgt3 === 0) return` ＝ 盘上桶算不出目标就直接不干活；而桶本身只有 1 条
                  //   （盘上铁证），于是"勾了没反应"永远修不好。现在按他说的语义走：
                  //   「勾上之后直接给我翻到最上面」「不管上下文有多远都全部显示」⇒ 目标兜底成第 1 轮（顶）。
                  tgt3 = 1
                  try { ocRow.textContent = '全显示：本对话盘上清单太少，直接翻到最上面逐屏收集…' } catch (_z0) { }
                }
                st.beats = 0
                var tick3 = function () {
                  st.timer = null
                  try {
                    var old3 = warmSeqScan(function () {
                      var rs3 = document.querySelectorAll('[data-chat-anchor-key]')
                      var o3 = []
                      for (var i3 = 0; i3 < rs3.length; i3++) o3.push(rs3[i3].getAttribute('data-chat-anchor-key'))
                      return o3
                    })
                    // 【第一百九十一刀·配套·真正让它"变长"的两行】上一拍搬进来的那一屏此刻已渲染，
                    //   先收割（persistRestored 现已吃气泡那一路＝第一百九十刀）再重画列表，
                    //   所以勾上之后条数是**一拍一拍往上涨**的，不是等半天没动静。
                    try { if (typeof persistRestored === 'function') persistRestored() } catch (_p1) { }
                    try { if (typeof renderList === 'function') renderList() } catch (_r1) { }
                    if (old3 !== 0 && old3 <= tgt3) {
                      try { ocRow.textContent = '缓冲完成：已覆盖到第 ' + tgt3 + ' 轮，现在点条目都是秒到' } catch (_t1) { }
                      try { if (typeof persistRestored === 'function') persistRestored() } catch (_p2) { }
                      try { renderList() } catch (_t2) { }
                      return
                    }
                    if (st.beats >= 40) {
                      // 【第一百九十一刀·配套】上限 12→40：桶空时目标是"翻到顶"，12 拍（≈26 秒）根本走不到头，
                      //   表现为"勾了半天还是一小段"。仍留硬闸，防虚拟窗口被无限拽（第二十九刀打字卡死病）。
                      try { ocRow.textContent = '全显示暂停：已搬 40 拍还没到顶（这条对话太长），再勾一次继续' } catch (_t3) { }
                      return
                    }
                    st.beats++
                    try { ocRow.textContent = '自动缓冲 第 ' + st.beats + ' 拍…目标第 ' + tgt3 + ' 轮（当前最小=' + old3 + '）' } catch (_t4) { }
                    try { localStorage.setItem('dshap.warmBtn', JSON.stringify({ tgt: tgt3, from: old3, beat: st.beats, auto: 1, ts: Date.now() })) } catch (_t5) { }
                    window.__dshapLoadThrough(tgt3)
                    st.timer = setTimeout(tick3, 2200)
                  } catch (_te) { st.timer = null }
                }
                tick3()
              } catch (_wa0) { }
            }
           var selfBtn = document.createElement('button')
           selfBtn.type = 'button'
           selfBtn.textContent = '重跑自检'
           selfBtn.style.cssText = 'margin-top:6px;padding:6px 12px;font-size:13px;border-radius:6px;border:1px solid rgba(127,127,127,.45);background:rgba(127,127,127,.14);color:#eaeaea;cursor:pointer;'
            selfBtn.addEventListener('click', function () { try { if (typeof window.__dshapBadgeOpen === 'function') { window.__dshapBadgeOpen() } } catch (eOp2) { /* ignore */ } })
           // 遮挡检测（本机没有 DevTools，量测必须做进界面里）：用 elementsFromPoint 打印「谁压在浮层上面」
           var ocRow = document.createElement('div')
           ocRow.style.cssText = 'margin-top:8px;font-size:13px;line-height:1.7;color:#eaeaea;word-break:break-all;'
           var ocBtn = document.createElement('button')
           ocBtn.type = 'button'
           ocBtn.textContent = '查遮挡（角标点不动时点这个）'
           ocBtn.style.cssText = 'margin-top:6px;padding:6px 12px;font-size:13px;border-radius:6px;border:1px solid rgba(127,127,127,.45);background:rgba(127,127,127,.14);color:#eaeaea;cursor:pointer;'
           function tagOf(e) {
             if (!e) return '(空)'
             var cs = window.getComputedStyle ? window.getComputedStyle(e) : {}
             return e.tagName + (e.id ? '#' + e.id : '') + (e.className ? '.' + String(e.className).split(/\s+/).slice(0, 3).join('.') : '') + ' z=' + (cs.zIndex || 'auto') + ' pe=' + (cs.pointerEvents || '?')
           }
           ocBtn.addEventListener('click', function () {
             try {
               var b = null
               try { if (window.__dshapBadgeEl) b = window.__dshapBadgeEl() } catch (eG) { b = null }
               var dups = []
               try { dups = Array.prototype.slice.call(document.querySelectorAll('#dshap-selftest-badge')) } catch (eD) { dups = [] }
               if (!b) b = document.getElementById('dshap-selftest-badge')
               if (!b) { ocRow.textContent = '遮挡检测：找不到角标元素（开关没打开？或本机跑的是旧版）'; return }
               var r = b.getBoundingClientRect()
               var cs = window.getComputedStyle ? window.getComputedStyle(b) : {}
               var sameRoot = '?'
               try { sameRoot = (b.getRootNode && ocBtn.getRootNode) ? String(b.getRootNode() === ocBtn.getRootNode()) : '?' } catch (eR) { sameRoot = '?' }
               var info = '同名节点=' + dups.length + '｜清掉的重影=' + (window.__dshapBadgePurged || 0) + '｜display=' + (cs.display || '?') + '｜与面板同根=' + sameRoot + '｜矩形=' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + '×' + Math.round(r.height)
               if (!r.width || !r.height) { ocRow.textContent = '⚠️ 量到的角标是零尺寸（这一份没参与布局）→ ' + info; return }
               if (r.top < 64) { ocRow.textContent = '⚠️ 顶边 y=' + Math.round(r.top) + ' 落在窗口标题栏区（原生标题栏吃掉点击，网页收不到事件）→ 我已把它挪到下方（v2.0）' ; return }
               var cx = r.left + r.width / 2, cy = r.top + r.height / 2
               var list = (document.elementsFromPoint ? document.elementsFromPoint(cx, cy) : [document.elementFromPoint(cx, cy)]).slice(0, 4)
               var top = list[0]
               ocRow.textContent = (b === top || b.contains(top))
                 ? '✅ 浮层在最上面，理论上能点到｜' + info + '｜命中=' + tagOf(top)
                 : '⚠️ 被挡住：最上面是 ' + tagOf(top) + '｜往下 ' + list.map(tagOf).join(' → ')
                 + '｜' + info
             } catch (eOc) { ocRow.textContent = '遮挡检测跑挂了：' + (eOc && eOc.message) }
           })
           panel.appendChild(selfBtn)
           panel.appendChild(ocBtn)
           panel.appendChild(ocRow)
           panel.appendChild(selfBtn)
           // 2026-11-27「框里的信息全移到这汽泡里去」：v2.0 说明与版本落款已搬进自检浮窗明细（见 detail）。
        }
        // 选色后**立即上色**（含正文编号牌）。必须显式调 applyMarkerState()：
        // 编号牌的颜色是 inline 写在元素上的，不显式刷就要等下一次自动刷新（最多 2.5s），
        // 表现就是"在标注卡片里点了颜色却没反应"。
        function set(hex) {
          applyColor(hex)
          saveColor(hex)
          dot.style.background = hex
          _lastColor = '\u0000force'
          try { applyMarkerState() } catch (_) { /* ignore */ }
          renderPanel()
        }
        function cycle() {
          var cur = readColor()
          var idx = -1
          for (var i = 0; i < PRESETS.length; i++) { if (PRESETS[i].hex === cur) { idx = i; break } }
          set(PRESETS[(idx + 1) % PRESETS.length].hex)
        }
        var open = false
        /** 把浮层钳进视口——防止它跑到屏幕外（表现就是"只剩一条边、内容被切掉"）。 */
        function clampIntoView(el) {
          try {
            var r = el.getBoundingClientRect()
            var w = r.width, h = r.height
            var left = r.left, top = r.top
            if (w > 0 && left + w > window.innerWidth - 8) left = window.innerWidth - w - 8
            if (left < 8) left = 8
            if (h > 0 && top + h > window.innerHeight - 8) top = window.innerHeight - h - 8
            if (top < 8) top = 8
            el.style.left = Math.round(left) + 'px'
            el.style.top = Math.round(top) + 'px'
            el.style.right = 'auto'
            el.style.bottom = 'auto'
          } catch (_) { /* ignore */ }
        }
        function setOpen(v) {
          open = v
          pickerOpen = false   // 面板开/关都收起取色盘，避免"上次没点确定"的状态残留
          if (open) {
            renderPanel()
            // 固定停靠：面板永远出现在「圆钮下方、贴右边缘」——不跟着圆钮/鼠标飘，位置可预期。
            panel.style.right = '18px'
            panel.style.left = 'auto'
            panel.style.top = '148px'
            panel.style.bottom = 'auto'
            panel.style.display = 'block'
            clampIntoView(panel)
          } else { panel.style.display = 'none' }
        }
        function placePanel() {
          var r = dot.getBoundingClientRect()
          var pw = 224
          var left = Math.round(Math.min(Math.max(8, r.left + 48 + 10), window.innerWidth - pw - 8))
          if (left < 8) left = Math.round(Math.min(Math.max(8, r.left - pw - 10), window.innerWidth - pw - 8))
          var top = Math.round(Math.min(Math.max(8, r.top - 40), Math.max(8, window.innerHeight - 300)))
          panel.style.left = left + 'px'
          panel.style.top = top + 'px'
        }
        var dragging = false, moved = false, sx = 0, sy = 0, ox = 0, oy = 0
        dot.addEventListener('pointerdown', function (e) {
          dragging = true; moved = false
          var r = dot.getBoundingClientRect()
          sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top
          dot.style.cursor = 'grabbing'
          try { dot.setPointerCapture(e.pointerId) } catch (_) { /* ignore */ }
          e.preventDefault()
        })
        dot.addEventListener('pointermove', function (e) {
          if (!dragging) return
          var dx = e.clientX - sx, dy = e.clientY - sy
          if (!moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) moved = true
          if (!moved) return
          var nl = Math.max(0, Math.min(ox + dx, window.innerWidth - 48))
          var nt = Math.max(0, Math.min(oy + dy, window.innerHeight - 48))
          dot.style.left = nl + 'px'; dot.style.top = nt + 'px'
          dot.style.right = 'auto'; dot.style.bottom = 'auto'
          // 注意：拖动圆钮时**不再带着面板跑** —— 面板是固定停靠的，跟着动就会"飘"。
        })
        dot.addEventListener('pointerup', function (e) {
          if (!dragging) return
          dragging = false
          dot.style.cursor = 'grab'
          try { dot.releasePointerCapture(e.pointerId) } catch (_) { /* ignore */ }
          if (moved) {
            var r = dot.getBoundingClientRect()
            try { localStorage.setItem('dshap.pos.v2', JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top) })) } catch (_) { /* ignore */ }
          } else {
            setOpen(!open)
          }
        })
        // 点面板/圆点之外的地方 → 自动关闭
        function onDocDown(e) {
          if (!open) return
          var t = e.target
          if (t === dot || dot.contains(t) || t === panel || panel.contains(t)) return
          setOpen(false)
        }
        function onKey(e) {
          if (e.key === 'Escape' && open) { setOpen(false); return }
          if (e.altKey && e.shiftKey && (e.key === 'C' || e.key === 'c')) { cycle(); e.preventDefault() }
        }
        document.addEventListener('pointerdown', onDocDown, true)
        document.addEventListener('keydown', onKey, true)

        // ---------- 批注大纲：收集 / 跳转 / 编号上色 ----------
        // ---------- 大纲里的增删改（本地层）----------
        var HIDE_KEY = 'dshap.hidden'
        // 2026-10-17 ⑪：隐藏表**按会话分桶**（原先是全局一张表、键只是原文），
        // 于是「一键清空全部」在 A 对话里点一下，B 对话里同文的批注也一起没了。
        // 现在写成 dshap.hidden.<sessionId>；读写全部走 hideKey()，老键只读不写（留作兼容）。
        var HIDE_KEY_LEGACY = HIDE_KEY
        // 2026-11-29 用户原话「它是对应每一个对话，就比如说清空的功能只对于当前这个对话，而不是全部」。
        // 实测病灶：宿主选中态取不到时（上面三级全落空），隐藏表 / 清单表一起退到**全局共享的
        // .unknown 桶**——在 A 对话点「一键清空」写进去的键，B 对话读同一把桶就一起被判隐藏，
        // 看起来就是"清空把全部对话都清了"。现在：拿不到 sid 就用**本标签页匿名桶**（sessionStorage，
        // 每个标签页一把，切到新对话当场清掉上一份），任何情况下都不再有共享桶。
        function anonSessionId() {
          try {
            var v = window.sessionStorage.getItem('dshap.anonSid')
            if (v === null || v === '') {
              v = 'anon-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36)
              window.sessionStorage.setItem('dshap.anonSid', v)
            }
            return v
          } catch (_) { return 'unknown' }
        }
        function currentSidOrAnon() {
          try {
            var sid = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
            if (sid !== '') return sid
          } catch (_) { /* ignore */ }
          return anonSessionId()
        }
        function hideKey() {
          // 【隔离刀5 2026-12-07 用户「所有的数据只针对于当前对话」】
          // 旧版走 currentSidOrAnon()：无 sid 时退到 anonSessionId()，而它存在 sessionStorage ——
          // 同一标签页内切对话不变 ⇒ A 隐藏的条目在 B 里也被隐藏。现在只认真 sid，拿不到返回空串，
          // 由 readMap/writeMap 入口统一拒读拒写（下面两处收口）。
          try {
            var s = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
            if (s !== '' && s !== 'undefined' && s !== 'null') return HIDE_KEY_LEGACY + '.' + s
          } catch (_) { /* ignore */ }
          // 【B 方案 2026-12-07 用户原话「没写这个防止串流之前，这个按钮就是失效的」】
          //   上面返回空串 ⇒ writeMap 拒写 ⇒ 隐藏表一个字都落不下去 ⇒ 垃圾桶彻底不动。
          //   现在退回 currentSidOrAnon()（本标签页内稳定的匿名身份）：删除当场生效。
          //   代价照实说：极端情况下（宿主还没报出 sid 就删）这条隐藏记录可能在本标签页换到
          //   另一个对话时也生效一次；真 sid 一到手，读写立刻回到只认当前对话的桶里。
          try { return HIDE_KEY_LEGACY + '.' + anonSessionId() } catch (_) { return '' }
        }
        // 2026-11-27「一键清空」前的待发送批注快照（每个会话一份），供「恢复清空」整份放回
        function clearBackupKey() { return hideKey() + '.cleared' }
        // 2026-11-27 用户原话「在这里应该加一个"全部标注显示"的选择……我要去到很之前很早的标注地方也能快速找到」：
        // 长会话里更早的消息宿主还没渲染出来，那些批注只在盘上清单里，大纲因此**少报条数**。
        // 勾上＝把盘上那份（markerListFor：restoredItems ∪ ui.quotes）并进列表，缺的标成「不在屏上」。
        var LIST_ALL_KEY = 'dshap.listAll'
        // 2026-11-28 用户原话「恢复清空 旁加一个 清空可恢复……点了清空可恢复后，恢复清空变为灰色失效」
        var CLEAR_REC_KEY = 'dshap.clearRecoverable'
        function isClearRec() { try { return localStorage.getItem(CLEAR_REC_KEY) !== '0' } catch (_) { return true } }
        function setClearRec(on) {
          try {
            localStorage.setItem(CLEAR_REC_KEY, on ? '1' : '0')
            // 关掉＝不再保留可恢复快照，顺手把已存的那份删掉（也是他要的"某种清空的机制"）
            if (!on) localStorage.removeItem(clearBackupKey())
          } catch (_) { /* ignore */ }
        }
        function isListAll() { try { return localStorage.getItem(LIST_ALL_KEY) === '1' } catch (_) { return false } }
        function setListAll(on) { try { localStorage.setItem(LIST_ALL_KEY, on ? '1' : '0') } catch (_) { /* ignore */ } }
        function textOnScreen(txt) {
          try {
            var tags = document.querySelectorAll('[data-annotation-bubble-tag]')
            for (var i = 0; i < tags.length; i++) {
              var its = tags[i].__annotationItems
              if (!Array.isArray(its)) continue
              for (var k = 0; k < its.length; k++) {
                if (String((its[k] && its[k].text) || '') === txt) return true
              }
            }
          } catch (_) { /* ignore */ }
          return false
        }
        // 【根治刀3 · 2026-12-08 用户「串流其实也没防住」】通读审计定罪：这两张表原本是
        //   **全局不分对话**的常量键 ⇒ A 对话改写的批注文字会套到 B 对话的同文本条目上，
        //   turns（条目落在第几轮）也跨对话共享。现在一律按会话分桶。
        //   代价照实说：旧全局桶里的历史数据不再被读取（表现为"之前改过的批注文字回到原文"），
        //   旧键保留在盘上不删，要找回随时可以手动搬。
        function bucketSuffix() {
          try {
            var s = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
            if (s !== '' && s !== 'undefined' && s !== 'null') return s
          } catch (_) { /* ignore */ }
          return anonSessionId()
        }
        function noteKey() { return 'dshap.notes.' + bucketSuffix() }
        function turnsKey() { return 'dshap.turns.' + bucketSuffix() }
        var NOTE_KEY = 'dshap.notes'
        function readMap(key) {
          // 【隔离刀5 2026-12-07】空键＝拿不到真 sid：不读任何桶（返回空表＝本会话无隐藏项）
          if (key === '' || key === null || key === undefined) return {}
          try {
            var o = JSON.parse(localStorage.getItem(key))
            return (o !== null && typeof o === 'object') ? o : {}
          } catch (_) { return {} }
        }
        function writeMap(key, o) {
          // 【隔离刀5 2026-12-07】空键＝拿不到真 sid：拒写，绝不落到无名/共享桶
          if (key === '' || key === null || key === undefined) {
            try { console.log('[隔离] 无sid拒绝写隐藏表') } catch (_) { /* ignore */ }
            return
          }
          try { localStorage.setItem(key, JSON.stringify(o)) } catch (_) { /* ignore */ }
        }
        function keyOf(item) { return item.pending ? ('P|' + String(item.id)) : ('S|' + String(item.text)) }
        // 【同步刀11 · 2026-12-08 用户原话「这个功能现在是单向的…我在大纲里面那个笔去改，它是改不了的。我说的是双向的」】
        //   病根＝批注文字有**两处存**：正文气泡写条目自身 note，大纲面板的笔只写便签表(notes)，
        //   而显示端一次只认一处 ⇒ 必有一个方向失灵（刀10 让面板方向死了，之前是气泡方向死）。
        //   改法＝定**便签表为唯一真相**：这里跨闭包挂一个写入口，气泡那条路（saveAnnotation，够不到 readMap/writeMap）也调它。
        try {
          window.__dshapSetNote = function (itemLike, txt) {
            try {
              if (!itemLike || typeof txt !== 'string') return
              var m = readMap(noteKey())
              m[keyOf(itemLike)] = txt
              writeMap(noteKey(), m)
            } catch (_) { /* ignore */ }
          }
          // 【同步刀12 · 2026-12-08 用户读数「大纲的笔改过后，正文气泡这边没被同步过来，还是以前的内容」】
          //   刀11 只让气泡**写**表，但气泡打开时 openEditorFor 仍只读内存 q.note ⇒ 面板写的它看不见。
          //   补对偶的读入口：预填输入框前先问便签表（唯一真相）。
          window.__dshapGetNote = function (itemLike) {
            try {
              if (!itemLike) return null
              var m = readMap(noteKey())
              var v = m[keyOf(itemLike)]
              return typeof v === 'string' ? v : null
            } catch (_) { return null }
          }
        } catch (_) { /* ignore */ }
        function collectAnnotations() {
          var out = []
          // ① 插件自己的全量批注清单：会话重开后，气泡上不一定还挂着 __annotationItems，
          //    这时只有这份是可靠的。它与下面的气泡来源按"原文"去重，不会重复。
          try {
            for (var u0 = 0; u0 < ui.quotes.length; u0++) {
              var q0 = ui.quotes[u0]
              var t0 = String((q0 && q0.text) || '')
              if (t0 === '') continue
              out.push({ text: t0, note: String((q0 && q0.note) || ''), pending: false })
            }
          } catch (_) { /* ignore */ }
          // ② 再从用户气泡标签上补一遍
          try {
            var tags = document.querySelectorAll('[data-annotation-bubble-tag]')
            for (var i = 0; i < tags.length; i++) {
              var items = tags[i].__annotationItems
              if (!Array.isArray(items)) continue
              for (var k = 0; k < items.length; k++) {
                var it = items[k]
                out.push({ text: String((it && it.text) || ''), note: String((it && it.note) || ''), pending: false })
              }
            }
          } catch (_) { /* ignore */ }
          // ③「全部标注显示」勾上：把盘上那份持久清单并进来（宿主没渲染的早期消息，
          //    气泡标签不存在、ui.quotes 也未必有，只有这份全）。按原文去重，多出来的标 offscreen。
          if (isListAll()) {
            try {
              var dl = markerListFor()
              for (var d0 = 0; d0 < dl.length; d0++) {
                var dt0 = String((dl[d0] && dl[d0].text) || '')
                if (dt0 === '') continue
                var have = false
                for (var c0 = 0; c0 < out.length; c0++) { if (out[c0].text === dt0) { have = true; break } }
                if (have) continue
                out.push({ text: dt0, note: String((dl[d0] && dl[d0].note) || ''), pending: false, offscreen: !textOnScreen(dt0) })
              }
            } catch (_) { /* ignore */ }
          }
          // 【第一百九十四刀·用户原话「这个对话里面不是8条，应该是30多条」】
          //   实测读数（他截图自查行）：本会话盘上=8条，而同一屏列出的其他清单桶非零合计=39 条
          //   （b5fc9f8a=5,101503ac=2,1aaae4f2=4,d6cb4396=8,4cb83c76=2,ad4b2a07=3,1fb69d34=4,3446830a=3）。
          //   病根有书面确证：@L10658 注释记载「隔离刀1-b 2026-12-07」把跨桶回灌整段删除——当时只为了堵
          //   「A 对话批注坐实进 B 对话」，结果连「同一条对话经 /handoff 换了 sid」这种合法情况一起砍了
          //   ⇒ 这条对话交接过好几场，批注散在 9 个桶里，而列表只认当前桶 = 只剩 8 条。
          //   本刀只在**大纲显示层**并进来：不写回任何桶、不进 restoredItems、不参与落盘 ⇒ 不会串数据。
          //   墓碑（本对话删过的原文）照旧跳过；上限 400 条防卡。
          // 【归属先于数量 · 2026-12-10 用户原话「当前这个对话，我连一个标注都没做。按理来说，它不应该就算显示」】
          //   下面这段曾把 localStorage 里**所有** dshap.items.* 桶全倒进列表，唯一过滤是「别把当前桶重复算一遍」
          //   ⇒ 全新会话一勾「显示全部标注」就冒出这台机器上别的对话的批注。根因＝把「去重」当成了「归属」。
          //   现默认不并任何外来桶（勾与不勾都只列本对话自己的）。要临时看历史全量：
          //   localStorage.setItem('dshap.crossBucket','1') 后完全退出重开；恢复默认 removeItem 即可。
          if (isListAll() && (function () { try { return localStorage.getItem('dshap.crossBucket') === '1' } catch (_) { return false } })()) {
            try {
              var _pk4 = ''
              try { _pk4 = restoredStoreKey() } catch (_) { _pk4 = '' }
              for (var _ki = 0; _ki < localStorage.length && out.length < 400; _ki++) {
                var _kk = localStorage.key(_ki)
                if (!_kk || _kk.indexOf('dshap.items.') !== 0) continue
                if (_kk === _pk4) continue                       // 当前桶上面③已经并过
                var _kv
                try { _kv = JSON.parse(localStorage.getItem(_kk) || '[]') } catch (_) { continue }
                if (!Array.isArray(_kv)) continue
                for (var _kj = 0; _kj < _kv.length && out.length < 400; _kj++) {
                  var _kt = String((_kv[_kj] && _kv[_kj].text) || '')
                  if (_kt === '') continue
                  try { if (typeof isTomb === 'function' && isTomb(_kt)) continue } catch (_) { /* ignore */ }
                  var _kh = false
                  for (var _kc = 0; _kc < out.length; _kc++) { if (out[_kc].text === _kt) { _kh = true; break } }
                  if (_kh) continue
                  out.push({ text: _kt, note: String((_kv[_kj] && _kv[_kj].note) || ''), pending: false, offscreen: !textOnScreen(_kt) })
                }
              }
            } catch (_) { /* ignore */ }
          }
          // 原始编号：跟插件在正文里画的编号对齐（用插件自己的 ui.quotes 顺序做映射，
          // 找不到就退回"未过滤列表里的位置"）。删除后**保留空号**（1、3、4），不重排。
          var idxMap = {}
          try {
            var idList = markerListFor()
            for (var u = 0; u < idList.length; u++) {
              var qt = String((idList[u] && idList[u].text) || '')
              if (qt !== '' && idxMap[qt] === undefined) idxMap[qt] = u + 1
            }
          } catch (_) { /* ignore */ }
          // 过滤"本地删掉"的 + 套用"本地改过"的批注文字
          var hidden = readMap(hideKey())
          var notes = readMap(noteKey())
          var res = []
          var seen = {}
          // 2026-12-01 刀4-v2（用户「不勾＝只显示当前已加载区域里有标注的」）：
          //   v1 用 textOnScreen 只认插件气泡，面板打开时气泡常没装饰 → 全滤光成 0（已回滚）。
          //   v2 改判「原文是否在宿主已挂载的消息行里」；拿不到宿主行/异常/空文本一律放行（宁全显示不误杀）。
          var regionHas = null
          if (!isListAll()) {
            try {
              var rowsR = document.querySelectorAll('[data-chat-anchor-key],[data-focus-anchor-key]')
              if (rowsR.length > 0) {
                var bufR = []
                for (var ri = 0; ri < rowsR.length; ri++) bufR.push(rowsR[ri].textContent || '')
                var normAll = String(bufR.join('')).replace(/\s+/g, '')
                regionHas = function (txt) {
                  var nd = String(txt || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '').slice(0, 40)
                  if (nd === '') return true
                  return normAll.indexOf(nd) !== -1
                }
              }
            } catch (_rg) { regionHas = null }
          }
          for (var j = 0; j < out.length; j++) {
            var key = keyOf(out[j])
            if (hidden[key] === 1) continue
            if (seen[key] === 1) continue
            // 2026-12-02 回归修复（用户「没勾『显示全部标注』却把其它会话桶的全列出来」）：
            //   regionHas 上面定义了却从没在这里调用 ⇒ 不勾也全显示。这里接上：原文不在已加载区域就跳过。
            if (regionHas && !regionHas(out[j].text)) continue
            seen[key] = 1
            out[j].idx = (out[j].visIdx > 0) ? out[j].visIdx : ((idxMap[out[j].text] !== undefined) ? idxMap[out[j].text] : (j + 1))
            // 【同步刀10 · 2026-12-08 用户原话「我在上面改了…两个内容是同步的…只成功了一次，
            //   后面就再也没成功了」】病根＝这一行**无条件**用便签表(notes)盖掉条目自身的 note，
            //   而两条编辑路径（正文气泡 @L10826、面板铅笔 @L3233）写的都是条目自身那份 note，
            //   便签表里坐着旧值 ⇒ 保存后当场对，一重画就被旧值压回去。
            //   改法＝条目自己有批注就以它为准，便签表只在条目为空时兜底（不再覆盖）。
            // 【同步刀11 第2处 · 2026-12-08】刀10 曾改成「便签表只在条目为空时兜底」，那让大纲面板的笔
            //   （只写便签表）当场失效 ⇒ 用户读数「现在是单向的」。现在两处写者都写便签表（见 __dshapSetNote），
            //   便签表恢复**唯一真相、优先显示**，两个方向都跟着它走。
            if (typeof notes[key] === 'string') out[j].note = notes[key]
            res.push(out[j])
          }
          // 2026-11-28 治编号乱序（用户原话「7、8、1…6」）：编号取自盘上清单顺序，
          // 而上面的 out 是按屏上 DOM 收集的吗，两者不一致就跳号 —— 这里按编号排一次。
          res.sort(function (a, b) { return (a.idx || 0) - (b.idx || 0) })
          return res
        }
        var editingItem = null
        function editItem(it) { editingItem = it; listSig = ''; renderList() }
        function saveNote(it, next) {
          if (typeof next !== 'string') return
          if (it.pending) {
            try {
              for (var i = 0; i < ui.quotes.length; i++) {
                if (ui.quotes[i].id === it.id) { ui.quotes[i].note = next; break }
              }
              writePendingQuotes(readCurrentSessionId())
              updateChip()
              renderMarkers()
            } catch (_) { /* ignore */ }
          } else {
            var notes = readMap(noteKey())
            notes[keyOf(it)] = next
            writeMap(noteKey(), notes)
            // 【同步刀13 · 2026-12-08 用户读数「大纲改过内容后，正文气泡还是不变…保持前面没动的」】
            //   刀11/12 靠便签表的 key 对接，但面板算的 key 与气泡查的 key 实测对不上 ⇒ 表写了、气泡读不到。
            //   这次不赌 key：直接把 ui.quotes 里同一条的内存值改掉（先按 id，再按正文精确匹配），
            //   气泡 openEditorFor 读的就是这份内存 ⇒ 当场同步；表里那两把 key 也顺手补齐。
            try {
              var _t13 = String(it.text || '')
              for (var _qi13 = 0; _qi13 < ui.quotes.length; _qi13++) {
                var _q13 = ui.quotes[_qi13]
                if (!_q13) continue
                if ((it.id !== undefined && String(_q13.id) === String(it.id)) || String(_q13.text) === _t13) {
                  _q13.note = next
                  try { window.__dshapSetNote({ pending: true, id: _q13.id }, next) } catch (_) { /* ignore */ }
                  try { if (_q13.text) window.__dshapSetNote({ pending: false, text: String(_q13.text) }, next) } catch (_) { /* ignore */ }
                }
              }
            } catch (_) { /* ignore */ }
          }
          editingItem = null
          listSig = ''
          renderList()
        }
        function removeItem(it) {
          if (it.pending) {
            try {
              removeQuote(it.id)
              writePendingQuotes(readCurrentSessionId())
              updateChip()
              renderMarkers()
            } catch (_) { /* ignore */ }
          } else {
            var hidden = readMap(hideKey())
            hidden[keyOf(it)] = 1
            writeMap(hideKey(), hidden)
            // 【2026-12-07 用户原话「垃圾桶还是没有效果」】已发送这条路以前只写隐藏表：
            //   隐藏表的 key 与「正文扫回来重新 mint 的条目」算出的 key 不是同一套 ⇒ 挡不住复活，
            //   列表当帧也不见少。现在补三件：记墓碑（两条回灌路都认）＋ 从两个内存源按 id 剔掉。
            // 【根治刀2 · 2026-12-08 通读审计定罪】下面两处原本按 `String(x.id)===String(it.id)` 剔，
            //   但大纲列表的数据来自 collectAnnotations()，它 push 出的对象只有 {text,note,pending}、
            //   **根本没有 id 字段**（@L3081/@L3092）⇒ it.id===undefined ⇒ 对任何真条目都不命中
            //   ⇒ 我 12-07 那两刀"真删数据"是**纯空转**，实际起作用的只有隐藏表。
            //   改法＝按「原文文本」判同一条（与隐藏表 keyOf='S|'+text、正文回灌 mint 的 'R|'+text
            //   同一口径），id 仍作为辅助命中；顺带把 trim 形态也认上，避开"差一个空白就匹配不中"。
            var _tRm = String((it && it.text) || '')
            var _tRmTrim = _tRm.replace(/^\s+|\s+$/g, '')
            function sameItem(x) {
              if (!x) return false
              try { if (it && it.id !== undefined && String(x.id) === String(it.id)) return true } catch (_) { /* ignore */ }
              if (_tRm === '') return false
              var xt = String(x.text || '')
              if (xt === _tRm) return true
              if (xt.replace(/^\s+|\s+$/g, '') === _tRmTrim && _tRmTrim !== '') return true
              return false
            }
            try { if (it.text) addTomb(String(it.text)) } catch (_) { /* ignore */ }
            try {
              restoredItems = (restoredItems || []).filter(function (x) { return !sameItem(x) })
              ui.quotes = (ui.quotes || []).filter(function (x) { return !sameItem(x) })
            } catch (_) { /* ignore */ }
            try {
              var _rkRm = restoredStoreKey()
              if (_rkRm !== '') {
                var _aRm = []
                try { _aRm = JSON.parse(localStorage.getItem(_rkRm) || '[]') } catch (_) { _aRm = [] }
                var _kRm = (_aRm || []).filter(function (x) { return !sameItem(x) })
                if (_kRm.length !== (_aRm || []).length) {
                  localStorage.setItem(_rkRm, JSON.stringify(_kRm))
                  persistRestored._sig = JSON.stringify(_kRm)
                  loadRestored._loadedKey = _rkRm
                  try { console.log('[删除] 大纲桶内剔除1条，剩 ' + _kRm.length) } catch (_) {}
                }
              }
            } catch (_) { /* ignore */ }
          }
          listSig = ''
          renderList()
          // 【2026-12-07 用户读数「删除了，但是它残留了东西」】剔了数据、重画了列表，却没重画正文
          //   ⇒ 已画的高亮与编号角标留在原处（截图：两个「7」并存）。「未发送」分支本来就有
          //   renderMarkers()，这条分支漏了 —— 补齐，并强制绕开签名缓存重画。
          try { markersSig = null; renderMarkers(true) } catch (_) { /* ignore */ }
        }
        var confirmClear = false
        function clearAllItems(items) {
          // 2026-11-30 用户读数「清空之后新建序号从6开始」定罪：批注发送后会拼进正文
          //   （「批注：xxx」块），历史消息里永存 → 只要没有墓碑，插件扫正文就会把它
          //   重新解析回来、继续占 1..N 号。上一版把"没勾＝一条记录都不留"理解成
          //   连墓碑也不写 ⇒ 复活占号。**正确语义**：墓碑（隐藏表）永远写——它不是
          //   "可恢复的记录"，是"这条已删、别再从正文长回来"的注销登记；
          //   「清空可恢复」只决定要不要另存**恢复快照**（勾了才能一键还原）。
          var hidden = readMap(hideKey())
          // ① 大纲里现有的每一条都记进"隐藏表"（刷新后也不复活）
          for (var i = 0; i < items.length; i++) hidden[keyOf(items[i])] = 1
          // ② 再把插件自己的全量清单（ui.quotes）也一并记上 —— 保证"一条不剩"
          try {
            for (var u = 0; u < ui.quotes.length; u++) {
              var t = String((ui.quotes[u] && ui.quotes[u].text) || '')
              if (t !== '') hidden['S|' + t] = 1
            }
          } catch (_) { /* ignore */ }
          writeMap(hideKey(), hidden)
          // ③ 顺带清空插件的"待发送"队列（输入框边上的「批注 ×N」标签）
          // 2026-11-27 用户读数「恢复全部，现在只恢复一条」：这一步把 ui.quotes 直接抹掉，
          //   「恢复清空」只能还原隐藏表里的那些 → 清掉前先存一份快照，恢复时整份放回。
          try {
            if (isClearRec()) localStorage.setItem(clearBackupKey(), JSON.stringify(ui.quotes || []))
            else localStorage.removeItem(clearBackupKey())
          } catch (_) { /* ignore */ }
          // 2026-11-29 目标#3 用户读数「我清空就清空了个寂寞，就等于没有清空」，自查行同时显示「本会话盘上=12条」：
          //   旧版只写隐藏表，盘上清单 dshap.items.<sid> 一条都没删；而 markerListFor() 每帧都会
          //   loadRestored() 问盘上要（为「重启不能消失」故意放开的）→ 下一帧 12 条原样回来。
          //   所以清空必须连盘上那份一起清掉，且只清当前会话这一把桶（别的对话不受影响）。
          //   「恢复清空」不受影响：它读的是上面刚存的 clearBackupKey() 快照，放回后 persistRestored 会重新落盘。
          try { restoredItems.length = 0 } catch (_) { /* 拿不到就不阻断清空 */ }
          // 【隔离刀4 2026-12-07 用户「所有操作只对应每个对话，不应串到其他对话」】
          // 断言：拿不到真 sid 时 restoredStoreKey() 返回空串。旧版会 setItem('', '[]') ——
          // 既没清掉本会话真清单，又凭空键污染别的读取路径。现在直接拒绝并说明原因。
          var _ck119 = ''
          try { _ck119 = restoredStoreKey() } catch (_) { _ck119 = '' }
          if (_ck119 === '') {
            try { console.log('[隔离] 无sid拒绝清空：本次不改动任何桶') } catch (_) { /* ignore */ }
            // 不静默吞：界面上说一句，否则看起来就是「点了没反应」（你以前报过的症状）
            try { if (typeof showToast === 'function') showToast('暂时认不出当前对话，未执行清空（避免误清别的对话）') } catch (_) { /* ignore */ }
            return
          }
          // 【墓碑表 2026-12-07】清空前先给本会话每一条记一笔墓碑：只清桶不记账的话，
          // 正文气泡会被 registerRestoredItems 扫回、盘上会被 loadRestored 回灌 ⇒ 清空同样"没作用"。
          try {
            var _tsrc = (restoredItems || []).concat(ui.quotes || [])
            for (var _ti2 = 0; _ti2 < _tsrc.length; _ti2++) {
              if (_tsrc[_ti2] && _tsrc[_ti2].text) addTomb(String(_tsrc[_ti2].text))
            }
          } catch (_) { /* ignore */ }
          try {
            annSetLS(restoredStoreKey(), '[]')
            try { dshapStoreInvalidate() } catch (_inv2) { /* ignore */ }
            persistRestored._sig = '[]'
            loadRestored._loadedKey = restoredStoreKey()
          } catch (_) { /* ignore */ }
          try {
            ui.quotes = []
            writePendingQuotes(readCurrentSessionId())
            updateChip()
            renderMarkers()
          } catch (_) { /* ignore */ }
        }
        // 2026-10-16 整段删除（用户要求）：「点大纲视图里切换位置时，会出一个色彩的框，
        // 然后逐渐消失，这个效果不要」。原 flashRow() 会在目标消息外面画一个 3px 彩色描边
        // + 同色光晕，2.2 秒后开始淡出、2.9 秒删掉 —— 正是那个"闪一下就没"的框。
        // 跳转本身（scrollIntoView 滚到该条）保留；"到哪儿了"改由正文已有的黄底 / 编号承担。
        function candidateRows() {
          // 只搜「助手行」：批注的原文来自助手回复，标记也长在那儿；
          // 搜全部行会先命中用户气泡里的同一串文字 → 跳过去自然没有标记。
          try {
            var a = assistantRows()
            if (a !== null && a !== undefined && a.length > 0) return a
          } catch (_) { /* ignore */ }
          try {
            var m = allMessageRows()
            if (m !== null && m !== undefined && m.length > 0) return m
          } catch (_) { /* ignore */ }
          return document.querySelectorAll('[data-chat-flow-kind="assistant-step"], [data-time-hover-root], [class*="assistant"]')
        }
        var _scCache = null
        // ===== 2026-11-30 09:53 快照索引＋进度条（用户原话「跑完全部上下文之后应该有个快照……
        //   不用每次全全盘扫，再补充进去就行了」＋「等待的过程最好有个进度条提示一下」）=====
        // 数据来源＝翻页翻到哪、顺手记哪（宿主挂载区是唯一活数据源，HTTP 路已实测死）：
        //   {锚ID → 原文头60字} 存 localStorage；MutationObserver 增量追加新挂载的行。
        // 快照满一遍后的判定：目标在快照里＝翻页必能找到；不在＝当场说「不在这个会话」，不白翻。
        var IDX_PREFIX = 'dshap.idx.'
        function idxKey() {
          try { return IDX_PREFIX + String(typeof readCurrentSessionId === 'function' ? (readCurrentSessionId() || '') : '') } catch (_) { return IDX_PREFIX }
        }
        function idxLoad() {
          try {
            var o = JSON.parse(localStorage.getItem(idxKey()) || 'null')
            if (o !== null && typeof o === 'object' && o.m && typeof o.m === 'object') return o
          } catch (_) { /* ignore */ }
          return { t: Date.now(), m: {} }
        }
        function idxSave(o) { try { localStorage.setItem(idxKey(), JSON.stringify(o)) } catch (_) { /* ignore */ } }
        // 把当前页面已挂载的锚键顺手抄进索引（只写没见过的，limit 防爆预算）
        function idxHarvest(limit) {
          try {
            var els = document.querySelectorAll('[data-chat-anchor-key]')
            var o = idxLoad(), n = 0
            for (var i = 0; i < els.length; i++) {
              var k = String(els[i].getAttribute('data-chat-anchor-key') || '')
              if (k === '' || o.m[k] !== undefined) continue
              o.m[k] = String(els[i].textContent || '').replace(/\s+/g, ' ').slice(0, 60)
              n++
              if (n >= limit) break
            }
            if (n > 0) { o.t = Date.now(); idxSave(o); console.log('[索引] 写入' + n + '条 · 总' + Object.keys(o.m).length) }
            return n
          } catch (_) { return 0 }
        }
        // 目标在不在快照里：返回命中的锚ID / false（快照空＝null 不下结论）
        // 2026-11-30 10:15 修全员误报「不在这个会话」（用户读数「所有的点他都说没有，页面里面有」）：
        //   旧版拿**整条批注**去 stored 的**头60字**里 indexOf —— 批注超60字或选区不从行首开始
        //   必然落空 → 误判不存在。改成两头取短前缀（24字）互含：截断版/中段选区都能命中。
        function idxHas(compact) {
          try {
            if (compact.length < 4) return null
            var o = idxLoad(), ks = Object.keys(o.m)
            if (ks.length === 0) return null
            var cp = compact.slice(0, 24)
            for (var i = 0; i < ks.length; i++) {
              var sp = String(o.m[ks[i]]).replace(/\s+/g, '').slice(0, 24)
              if (sp === '') continue
              if (cp.length >= 8 && (sp.indexOf(cp) !== -1 || compact.indexOf(sp) !== -1)) return ks[i]
              if (cp.length < 8 && String(o.m[ks[i]]).replace(/\s+/g, '').indexOf(compact) !== -1) return ks[i]
            }
            return false
          } catch (_) { return null }
        }
        // 增量追加：宿主新挂载/流式更新的行，800ms 节流抄一次
        try {
          if (!window.__dshapIdxObsOn && typeof MutationObserver === 'function') {
            window.__dshapIdxObsOn = 1
            var _idxPend = 0
            new MutationObserver(function (recs) {
              // S3（2026-11-30 长上下文卡顿）：先轻量过滤——本次变更里真有新挂载的
              //   消息锚行才去全表扫＋写盘；流式打字、样式微调一律跳过，不再周期性卡。
              var sawAnchor = false
              try {
                for (var ri = 0; ri < recs.length && !sawAnchor; ri++) {
                  var an = recs[ri].addedNodes
                  for (var ai2 = 0; ai2 < an.length; ai2++) {
                    var nd = an[ai2]
                    if (nd.nodeType !== 1) continue
                    if (nd.hasAttribute && nd.hasAttribute('data-chat-anchor-key')) { sawAnchor = true; break }
                    if (nd.querySelector && nd.querySelector('[data-chat-anchor-key]')) { sawAnchor = true; break }
                  }
                }
              } catch (_) { sawAnchor = true }
              if (!sawAnchor) return
              if (_idxPend !== 0) return
              _idxPend = 1
              setTimeout(function () { _idxPend = 0; idxHarvest(50) }, 800)
            }).observe(document.documentElement, { childList: true, subtree: true })
          }
        } catch (_) { /* ignore */ }
        // 跳转进度条：msg=null 收掉
        // 【第一百二十七刀·2026-12-07】用户原话「那个蓝块块里面能不能加一个倒数秒数…我等于我也有一个判断」。
        //   诚实边界：ETA／百分比做不准（31 秒渲染尾归因未做，任何预估都是编的），所以只给三样真读数：
        //   ①已等秒数（真表）②还差约 N 轮（D 刀的挂载区间差）③阶段（取上下文中 / 数据已到、界面正在挂出）。
        //   第③样正对着实测病根：jumpSplit io=15914 vs tail=31347 —— 让用户看见卡在哪一段。
        //   退让口：localStorage dshap.beat='0' 关掉心跳（蓝条回到调用方原文案）。
        function dshapProgBeat(on) {
          try {
            if (on === false) { if (window.__dshapBeatTimer !== undefined) { clearInterval(window.__dshapBeatTimer); window.__dshapBeatTimer = undefined } window.__dshapBeat = null; return }
            if (localStorage.getItem('dshap.beat') === '0') return
            window.__dshapBeat = { t0: Date.now(), gap: -1, phase: 'find' }
            if (window.__dshapBeatTimer !== undefined) clearInterval(window.__dshapBeatTimer)
            window.__dshapBeatTimer = setInterval(function () {
              try {
                var b127 = window.__dshapBeat
                if (b127 === null || b127 === undefined) return
                if (localStorage.getItem('dshap.beat') === '0') return
                var s127 = ((Date.now() - b127.t0) / 1000).toFixed(1)
                var ph127 = (b127.phase === 'render') ? '数据已到 · 界面正在挂出' : (b127.phase === 'fetch' ? '正在取上下文' : '正在找位置')
                var txt127 = '缓冲中 · 已等 ' + s127 + 's' + (b127.gap > 0 ? ' · 还差约 ' + b127.gap + ' 轮' : '') + ' · ' + ph127
                // 【第一百三十一刀·自纠】用户原话「它闪一下一个什么东西，然后再跑闪一下」。
                //   真因：心跳与 progEta 两个写手交替写同一个 #dshap-prog,文案在两种格式间来回跳＝看着像闪。
                //   现在心跳只维护状态量(__dshapBeat,留给遥测),**不再写界面**;显示权单一归属 progEta/progBar。
                try { window.__dshapBeat.txt = txt127 } catch (_bt131) { }
              } catch (_bt1) { /* ignore */ }
            }, 250)
          } catch (_bp1) { /* ignore */ }
        }
        function progBar(msg) {
          // 【第一百三十八刀·收编】旧版最后一行 el.textContent=msg 把两行 DOM 全抹掉（用户截图那张"长条"），
          //   下一次刷新再建回来 ⇒ 「一会儿方的、一会儿长的」。现在只走 progShow 的文字位。
          try {
            if (msg === null) { var eln = document.getElementById('dshap-prog'); if (eln !== null) eln.remove(); return }
            var _m144 = String(msg)
            // 【第一百四十四刀】✓/✗ 是「结论」不是「进度」。旧写法把「✓ 到了（36ms）」当进度文字塞进
            //   progShow —— 那是进行中通道：不停表、不设 data-final、不安排消失 ⇒ 用户读数
            //   「我已经找到了，但它却还在这里计算」。这里改走结束通道：停表、定色、定时消失。
            if (_m144.charAt(0) === '\u2713' || _m144.charAt(0) === '\u2717') { try { progEnd(_m144, 2600) } catch (_e144) { }; return }
            progShow(_m144, undefined)
          } catch (_) { /* ignore */ }
        }
        // 【第六十九刀·2026-12-06 推翻重写】用户原话（m01957）：
        //   「把关于跳转这一块的所有的只要相关有可能引起卡的程序全部删掉，推翻，重新来理思路」
        //   「把跳转和输入彻底拆开，它跳它的，我打我的」
        // 旧链病因（盘上读数）：定位失败 → 掉进翻页链(40 页) → 每页宿主重挂上万行 → 主线程几十秒不还。
        // 新链只做一件事：在当前页面里**分片**找一个含这句原文的行，找到就 scrollIntoView 一次。
        // 绝不翻页、绝不拼接全文、绝不在这条链上碰输入框。每片 ≤6ms 就 setTimeout(0) 让出主线程。
        // 退让口：localStorage dshap.jumpfast='0' → 回旧链（默认走新链）。
        // 【第八十一刀·2026-12-06】从「恢复清单」里按原文取 seqKey —— 宿主 nav 跳转只认这个锚。
        //   取不到就返回空串（调用方据此退回提示，绝不伪造跳转）。
        // 【第一百二十三刀·G 2026-12-07】用户原话「时间上稍微还是有一点点久……让他快一点到」。
        //   读数钉死病根：dshap.jumpTrace={total:2960, sk:2955, look:2, scroll:3} ⇒ seqKeyForText 独吞 2.955 秒,
        //   而这函数干的事只是『读 localStorage 里的标注清单 + JSON.parse』。本宿主的 localStorage 是落 LevelDB 的
        //   （我能从盘上把它 dump 出来就是证据），于是每次读清单＝一次同步打盘；跳转链上还要读两遍。
        //   做法：进程内 memo 一份解析好的数组，按 restoredStoreKey() 的返回值存——切会话 key 变了自动重取。
        //   失效口：persistRestored 写完（L8922 区）与清空（'[]'）都调 dshapStoreInvalidate()，保证新标注立刻可见。
        //   退让口：localStorage dshap.storecache='0' ＝ 每次都老实打盘（回到旧行为）。
        var _g123 = { k: null, arr: null }
        // 【归一化索引刀 2026-12-09·用户批准「乙，按病根下刀」】病根不是打盘（G/G2 已治），是**每次跳转
        //   把整份清单逐条重算两遍正则**（去「批注：」尾巴 + 压空白），且 seqKeyForText 与 turnForText
        //   各算一遍＝四倍功。历史读数 sk=2955→1523 ms 剩下的就是这份正则钱。
        //   做法＝清单第一次被读时把归一化文本算好存索引，之后查表只做 indexOf。失效口沿用 dshapStoreInvalidate。
        //   退让口：localStorage dshap.normcache='0' ⇒ 回到逐条现算（旧行为）。
        var _gnIdx = { k: null, rows: null }
        function dshapStoreInvalidate() { _g123.k = null; _g123.arr = null; _gnIdx.k = null; _gnIdx.rows = null }
        function dshapStoreArr() {
          try {
            if (typeof restoredStoreKey !== 'function') return []
            var kG = String(restoredStoreKey())
            var offG = false
            try { offG = localStorage.getItem('dshap.storecache') === '0' } catch (_o1) { /* ignore */ }
            if (!offG && _g123.k === kG && _g123.arr !== null) return _g123.arr
            var rawG = localStorage.getItem(kG) || '[]'
            var pG = JSON.parse(rawG)
            if (Object.prototype.toString.call(pG) !== '[object Array]') pG = []
            _g123.k = kG; _g123.arr = pG
            return pG
          } catch (_g1) { return [] }
        }
        // 归一化索引：每条只算一次正则（n=去尾巴压空白的文本，k=seqKey，t=turn）
        function dshapNormIdx() {
          try {
            if (typeof restoredStoreKey !== 'function') return []
            var kN = String(restoredStoreKey())
            // 退让口 dshap.normcache='0' ⇒ 不 memo，每次现算（旧行为）
            var offN = false
            try { offN = localStorage.getItem('dshap.normcache') === '0' } catch (_n0) { /* ignore */ }
            if (offN) {
              var aN = dshapStoreArr(); var oN = []
              for (var zi = 0; zi < aN.length; zi++) {
                var zt = aN[zi] || {}
                oN.push({ n: String(zt.text || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, ''), k: String(zt.seqKey || ''), t: parseInt(zt.turn, 10) })
              }
              return oN
            }
            if (_gnIdx.k === kN && _gnIdx.rows !== null) return _gnIdx.rows
            var arr = dshapStoreArr(), rows = []
            for (var i = 0; i < arr.length; i++) {
              var it = arr[i] || {}
              rows.push({
                n: String(it.text || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, ''),
                k: String(it.seqKey || ''),
                t: parseInt(it.turn, 10)
              })
            }
            _gnIdx.k = kN; _gnIdx.rows = rows
            try { window.__dshapNormIdx = rows.length } catch (_) { /* ignore */ }
            return rows
          } catch (_gn1) { return [] }
        }
        // 【第一百二十四刀·G2 2026-12-07】用户原话「先做 G2 预热」。
        //   G 只把 sk 从 2955ms 降到 1523ms——因为 memo 只对第二次调用生效，第一次仍付打盘钱。
        //   所以装载后趁空闲先读一遍把缓存焐热，跳转当场不再打盘。延迟 1200ms 避开启动高峰；
        //   读数 dshap.warm={ms,n} 证明预热真跑过（n=清单条数）。退让口 dshap.warm='off'。
        try {
          setTimeout(function () {
            try {
              if (localStorage.getItem('dshap.warm') === 'off') return
              var _wT = Date.now()
              var _wA = dshapStoreArr()
              localStorage.setItem('dshap.warm', JSON.stringify({ ms: (Date.now() - _wT), n: (_wA && _wA.length) || 0, ts: Date.now() }))
            } catch (_w1) { /* ignore */ }
          }, 1200)
        } catch (_w2) { /* ignore */ }
        function seqKeyForText(text) {
          try {
            var rawS = String(text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
            var compS = rawS.replace(/\s+/g, '')
            if (compS.length < 2) return ''
            if (typeof restoredStoreKey !== 'function') return ''
            var arrS = dshapNormIdx()   // 归一化索引刀：原来这里对全清单逐条跑两遍正则
            for (var si = 0; si < arrS.length; si++) {
              var rtS = arrS[si].n, rskS = arrS[si].k
              if (rskS === '' || rtS === '') continue
              if (rtS.indexOf(compS) !== -1 || compS.indexOf(rtS) !== -1) return rskS
            }
          } catch (_s81) { return '' }
          return ''
        }
        // 【第八十四刀·2026-12-06 按 turn 定位】宿主每一行 DOM 都带 data-chat-turn
        //   （dsh-client-ui-chat/lib/client.js 里 `"data-chat-turn":turn`），而批注清单里
        //   存着 turn 号 ⇒ 找目标行不必再解析 `14:assistant-step262:13` 那串的含义
        //   （首段 14 到底是不是 seq，没验准，不拿它发跳转）。页面上已有这一轮＝零加载直达。
        function turnForText(text) {
          try {
            var c84 = String(text || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '')
            if (c84.length < 2) return -1
            if (typeof restoredStoreKey !== 'function') return -1
            var a84 = dshapNormIdx()   // 归一化索引刀：同上，不再逐条现算
            for (var i84 = 0; i84 < a84.length; i84++) {
              var rt84 = a84[i84].n
              if (rt84 === '') continue
              if (rt84.indexOf(c84) !== -1 || c84.indexOf(rt84) !== -1) {
                var tv84 = a84[i84].t
                if (tv84 >= 0) return tv84
              }
            }
          } catch (_e84) { return -1 }
          return -1
        }
        // 【第一百零三刀·2026-12-06】用户原话：「我不是要手动去点，就是跨标区之后，你要自己去找到那个区域，
        //   然后再来点。但这个时间最迟 1~2 秒，再远三四秒也就到了，然后再来显示这个标记标注的内容。」
        //   ⇒ 两件事：①到站自动（jumpFast / 宿主加载已经自动，不用他滚）；②到站后把这批注内容显示出来。
        //   取对象＝从恢复清单按原文认领（与 seqKeyForText 同一套认领规则，不改判据）。
        //   退让口：localStorage dshap.jumpshow='0' → 只画标号、不弹内容。
        function itemForText(text) {
          try {
            var c103 = String(text || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '')
            if (c103.length < 2) return null
            if (typeof restoredStoreKey !== 'function') return null
            var a103 = JSON.parse(localStorage.getItem(restoredStoreKey()) || '[]')
            for (var i103 = 0; i103 < a103.length; i103++) {
              var it103 = a103[i103] || {}
              var rt103 = String(it103.text || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '')
              if (rt103 === '') continue
              if (rt103.indexOf(c103) !== -1 || c103.indexOf(rt103) !== -1) return it103
            }
          } catch (_i103) { return null }
          return null
        }
        function showAnnForText(text) {
          try {
            // 【第一百零七刀】默认**不**打开编辑框；只有显式 dshap.jumpshow='1' 才走旧行为。
            //   原判据是 '0' 才 return＝默认会弹框，用户明确说不要（「跳转到这个位置，不需要打开这个对话框」）。
            if (localStorage.getItem('dshap.jumpshow') !== '1') return
            var o103 = itemForText(text)
            if (o103 === null) return
            var fn103 = window.__dshapOpenEditor
            if (typeof fn103 === 'function') { fn103(o103); return }
          } catch (_s103) { /* ignore */ }
        }
        // 【第九十七刀·2026-12-06「范围内秒到」】
        // 用户原话：「现在还是不往外跳，就是在外层……但是在范围内，卡这一下应该是秒到」。
        // 盘上读数对得上：他那次点击 dshap.jumpStat = {how:'fast-miss', rows:268, turn:255}
        //   ＝那一行**明明就在页面上**（268 行里），却判没找到、然后跑去搬历史。
        // 两个真原因，一并修：
        //  ① 认行只认 `data-chat-turn`。宿主节点 id 是 `${turn}:${step}`（asar 实证：
        //     assistantDefinition.match 返回 id=`${event.data.turn}:${event.data.step}`），
        //     而批注 seqKey 里存的是 `14:assistant-step255:3` —— 后半段正好是"kind + id"。
        //     所以用 `data-chat-node-key` / `data-chat-anchor-key` 的**包含匹配**去认，比 turn 更准。
        //  ② 滚不动。宿主滚动容器是 `[data-conversation-scroll]`，它自己用 scroller.scrollTop 定位
        //     （asar 实证：scrollToTurn → align(row,24,turn)），原生 scrollIntoView 在内层容器里
        //     经常只滚外层页面或直接被吃掉 ⇒ 表现为"点了没动/停在外层"。这里改成自己算 scrollTop。
        function dshapRowKeyProbe(sk) {
          // 从 `14:assistant-step255:3` 抽出宿主的节点 key 片段 `assistant-step255:3`
          var m = String(sk || '').match(/(assistant-step\d+:\d+)/)
          if (m === null) {
            m = String(sk || '').match(/(assistant-step\d+)/)
          }
          if (m === null) {
            // 【第一百五十刀·2026-12-09 用户读数「个别跳不过去…找不到的，这就不对了」】
            //   盘上真批注取证：seqKey=`13:input-message8899130b-7769-46e2-9963-7599e858febe`
            //   （打在用户自己那条消息上）。旧正则只认 assistant-step ⇒ 这里返回空串，
            //   dshapRowByKey 直接 null＝兜底失效；而 jumpFast 搜行只用 [data-chat-flow-kind]，
            //   这类行只挂 [data-chat-anchor-key]（同 L4458 那次定罪的同一个坑）⇒ 两条都落空。
            //   做法＝认出 input-message 段；再兜一层「取冒号后那段原样」，以后宿主新增 step 种类不再瞎。
            m = String(sk || '').match(/(input-message[0-9a-zA-Z-]{6,})/)
          }
          if (m === null) {
            var g = String(sk || '')
            var c = g.lastIndexOf(':')
            if (c > 0 && g.length - c - 1 >= 8) return g.slice(c + 1)
            return ''
          }
          return m[1]
        }
        function dshapRowByKey(sk) {
          var key = String(sk || '')
          if (key === '') return null
          // 2026-12-23【认行精确一刀】runB 读数（05:48:56）：点 #13 后 jumpFast 滚到的
          //   scrollKey 是 `["14:assistant-step391:6","reasoning"]`——旧代码用 *= 子串匹配，
          //   先撞上 reasoning 分组行（anchor-key 是 JSON 数组、含节点键），真正的正文行
          //   anchor-key 是纯 `14:assistant-step391:6`，反而没被选中。结果官方导航先到对位置，
          //   插件又把它滚去分组行（用户看到「到了一下又闪开」），还多烧 8 秒全表扫描。
          //   现在：① 精确相等优先；② 子串兜底跳过 `[` 开头的分组键。
          var exactSel = ['data-chat-anchor-key', 'data-focus-anchor-key', 'data-chat-node-key', 'data-chat-flow-key']
          for (var xi = 0; xi < exactSel.length; xi++) {
            var exList = []
            try { exList = document.querySelectorAll('[' + exactSel[xi] + ']') } catch (_qe) { exList = [] }
            for (var xj = 0; xj < exList.length; xj++) {
              var xe = exList[xj]
              if (xe && xe.isConnected && String(xe.getAttribute(exactSel[xi]) || '') === key) return xe
            }
          }
          var part = dshapRowKeyProbe(key)
          if (part === '') return null
          var sel = ['data-chat-node-key', 'data-chat-anchor-key', 'data-chat-flow-key']
          for (var i = 0; i < sel.length; i++) {
            var cand = []
            try { cand = document.querySelectorAll('[' + sel[i] + '*="' + part + '"]') } catch (_q) { cand = [] }
            for (var ci = 0; ci < cand.length; ci++) {
              var el = cand[ci]
              if (el === null || !el.isConnected) continue
              var av = String(el.getAttribute(sel[i]) || '')
              if (av.charAt(0) === '[') continue
              return el
            }
          }
          return null
        }
        // 【第二百一十一刀·2026-12-10 用户原话「点不过去……每个地方都激活不了」】盘上读数：miss98{rowHit:false,nodeKeyRows:0}
        //   ＋会话JSON里查不到seqKey里的uuid ⇒ 宿主重启后行键(uuid制)重生，存的老坐标全成死键。
        //   补一个不信键、只信原文的最后兜底：只在当前页面已挂的行里比归一化前40字，命中返回该行。
        // 【第212刀·2026-12-10 用户原话「我要的是速度迅速……很长的上下文的时候怎么去解决」】
        // 本文件是唯一真源：_jumptest\run.py 测的就是这份原文，注入 client.js 注入的也是这份原文。
        // 旧版(211)每行 replace(/\s+/g,'')＝整页MB级分配＝卡的来源。新版三层：
        //   ① 元素memo：针→行节点引用；isConnected 自检。行只属于当前会话的DOM，
        //      切会话后旧行必脱离 ⇒ 引用自动作废，不可能串到别的对话（用户红线）。
        //   ② 原生 indexOf 预筛：取针里最长连续非空白段(≥8字)，零分配扫全文。
        //   ③ 只有含token的行才做锚定回溯＋双指针跳空白比对（head≤40字），不建副本。
        function dshapFindRowByText(needle) {
          var out = null
          try {
            var raw = String(needle || '').replace(/\s*批注[:：][\s\S]*$/, '')
            var M = window.__dshapRowMemo || (window.__dshapRowMemo = {})
            var mk = raw.slice(0, 120)
            var mm = M[mk]
            if (mm && Date.now() - mm.at < 30000) {
              try { if (mm.el && mm.el.isConnected) return mm.el } catch (_m1) { }
            }
            var nd = raw.replace(/\s+/g, '')
            if (nd.length < 8) return null
            var head = nd.slice(0, 40)
            var runs = raw.match(/\S{8,}/g) || []
            var token = ''
            for (var tr = 0; tr < runs.length; tr++) { if (runs[tr].length > token.length) token = runs[tr].slice(0, 16); if (token.length >= 16) break }
            var preOff = 0
            if (token !== '') {
              var ti0 = raw.indexOf(token)
              if (ti0 > 0) preOff = (raw.slice(0, ti0).match(/\S/g) || []).length
            }
            var rowsF = document.querySelectorAll('[data-chat-flow-kind],[data-chat-anchor-key]')
            var LS = { rows: rowsF.length, tokenHits: 0, flexChecks: 0, at: Date.now() }
            window.__dshapLastScan = LS
            for (var zf = 0; zf < rowsF.length; zf++) {
              var elF = rowsF[zf]
              var tc = String(elF.textContent || '')
              if (token === '') {
                LS.flexChecks++
                if (tc.replace(/\s+/g, '').indexOf(head) !== -1) { out = elF; break }
                continue
              }
              var from = 0, occ = 0
              for (;;) {
                var ti2 = tc.indexOf(token, from)
                if (ti2 === -1 || occ >= 8) break
                occ++; LS.tokenHits++
                LS.flexChecks++
                var s = ti2, need = preOff
                while (s > 0 && need > 0) { s--; var cc = tc.charCodeAt(s); if (cc > 32 && cc !== 160) need-- }
                var j = s, k = 0, okA = true
                while (k < head.length) {
                  while (j < tc.length) { var cj = tc.charCodeAt(j); if (cj > 32 && cj !== 160) break; j++ }
                  if (j >= tc.length || tc.charAt(j) !== head.charAt(k)) { okA = false; break }
                  j++; k++
                }
                if (okA) { out = elF; break }
                from = ti2 + token.length
              }
              if (out !== null) break
            }
            if (out !== null) { try { M[mk] = { el: out, at: Date.now() } } catch (_m2) { } }
          } catch (_f212) { }
          return out
        }
        // 【第九十九刀·2026-12-06「局部激活」】用户原话：「这就是我一直在跟你说的，局部激活。」
        //   跳转落位后**只重画标记层**（23 条批注的标号/色块），不再跑全量 decorateAll 扫描。
        //   decorateAll 即使被 cull 裁过，也要先 allMessageRows(true) 拿全表、再按 260 行分片扫；
        //   而跳转这一拍真正需要的只是「目标行上的标号出现」。要它便宜，就只做这一件事。
        //   退让口：localStorage dshap.jumppaint='0' 恢复旧的「跳完跑全量 decorateAll」。
        function dshapPaintAfterJump(q) {
          try { window.__pf && window.__pf.paintStart(String(q || '')) } catch (_pf19) { }
          try { _cullCache = null } catch (_cjp) { }
          var old = '0'
          try { old = localStorage.getItem('dshap.jumppaint') || '1' } catch (_jp2) { }
          if (old === '0') {
            try { decorateAll() } catch (_jp3) { }
            return
          }
          // 【第一百零八刀·改】renderMarkersJump 目前只定位不画（8446 处无条件 return 0），
          //   所以"目标优先"改由主链第一批从目标条开始扫（见 buildMarkersCore 的 _jumpIdx108）。
          //   不管从哪条跳转路径到站，都把目标原文交给主链，保证它排本轮第一位。
          try { window.__dshapJumpText = String(q || '') } catch (_js108) { /* ignore */ }
          try { buildMarkers() } catch (_jp4) { /* ignore */ }
          // 【第一百二十一刀·C 2026-12-07】盘上读数 dshap.jumpLatency={ms:2542, chips:0}＝滚到位了、一个标号都没画。
          //   buildMarkers 是按预算分批扫的（buildMarkersCore._resumeAt），第一拍常常还没轮到目标条就把 chips 读走了。
          //   现在补一拍：150ms 后再 repaintMarkers 一次，并把这一拍的真实标号数单独落盘 dshap.jumpRepaint 供判定。
          try {
            if (localStorage.getItem('dshap.jumprepaint') !== '0') {
              setTimeout(function () {
                try { repaintMarkers() } catch (_rp1) { /* ignore */ }
                var _cRP = 0
                try { _cRP = document.querySelectorAll('.dsh-ann-num').length } catch (_rp2) { /* ignore */ }
                try { localStorage.setItem('dshap.jumpRepaint', JSON.stringify({ chips: _cRP, q: String(q || '').slice(0, 30), ts: Date.now() })) } catch (_rp3) { /* ignore */ }
              }, 150)
            }
          } catch (_rp0) { /* ignore */ }
          // 【第一百零八刀·计时】画完这一拍就把「点击→目标条画出」的实测毫秒落盘。
          try {
            var _t0L = Number(window.__dshapJumpT0 || 0)
            if (_t0L > 0) {
              window.__dshapJumpT0 = 0
              var _chipsL = 0
              try { _chipsL = document.querySelectorAll('.dsh-ann-num').length } catch (_cL) { /* ignore */ }
              try { localStorage.setItem('dshap.jumpLatency', JSON.stringify({ ms: Date.now() - _t0L, chips: _chipsL, ts: Date.now() })) } catch (_sL) { /* ignore */ }
            }
          } catch (_L) { /* ignore */ }
          // 【第一百零七刀·2026-12-06 撤销第一百零三刀】用户原话：「跳转到这个位置，不需要打开这个对话框」。
          //   到站只做两件事：滚到位、把标记画出来。**绝不自动弹编辑批注面板**——要编辑自己点标号。
          //   退回旧行为（到站自动打开）：localStorage dshap.jumpshow='1'
        }
        function dshapScrollToRow(el) {
          try { window.__pf && window.__pf.scrollRow(el) } catch (_pf18) { }
          if (el === null || !el.isConnected) return
          var sc = null
          try { sc = document.querySelector('[data-conversation-scroll]') } catch (_q) { sc = null }
          if (sc === null) { try { el.scrollIntoView({ block: 'center', behavior: 'auto' }) } catch (_s) { } return }
          try {
            var r = el.getBoundingClientRect()
            // 【第一百七十三刀·盘上读数钉住的病灶】我自己从 leveldb 读到的 diag.last：
            //   locN=4 noRange=4 reachRect=0 painted=0 cv=true（196 行在页上，4 个候选一个量不到矩形）。
            //   宿主开着 content-visibility，折叠行的 getBoundingClientRect() 全是 0 ⇒
            //   下面 want 算出的是垃圾值，滚动自然一动不动 ＝ 用户说的「点了没反应」。
            //   对策：目标自己量不到，就往上找第一个**量得到矩形**的祖先块去滚（位置照样对，内容就在里面）。
            var meas = el
            if (!(r.height > 0)) {
              var upA = el.parentElement, hopA = 0
              while (upA && upA !== sc && hopA < 8) {
                var ruA = null
                try { ruA = upA.getBoundingClientRect() } catch (_ru0) { ruA = null }
                if (ruA !== null && ruA.height > 0) { meas = upA; r = ruA; break }
                upA = upA.parentElement; hopA++
              }
              try { localStorage.setItem('dshap.locHidden', JSON.stringify({ how: 'scrollFallback', hop: hopA, hit: (meas !== el) ? 1 : 0, ts: Date.now() })) } catch (_lh0) { }
            }
            var sr = sc.getBoundingClientRect()
            // 【第二百三十四刀·落位居中＋平滑】用户原话：「点过去的时候…标注的东西应该是在画面的正中心，
            //   而不是突然在上面或者在下面，比如在下面有的时候会被一些东西挡掉看不到，在上面你还得滚一下」。
            //   旧行为两处病：① scrollTop 直接赋值＝瞬间跳（看着就是"突然"）；
            //   ② 上面刚把居中算对，紧接着那段补救又把它钉到 (top − 24)＝贴顶，居中等于白算。
            //   现在可用区取「容器 ∩ 视口」再上下各让 6%（避开底部输入框/顶栏遮挡），能居中就居中；
            //   只有当这一行本身比可用区还高（几何上不可能居中）才退化为顶部留 24px，保证开头看得见。
            //   平滑是异步的，所以延后一次再核验修一轮。关：localStorage dshap.center='off' → 回到旧的贴顶写法
            var _ctrOff = false
            try { _ctrOff = String(localStorage.getItem('dshap.center') || '') === 'off' } catch (_cc0) { }
            var vhC = window.innerHeight || document.documentElement.clientHeight || sr.bottom
            var topC = Math.max(sr.top, 0)
            var botC = Math.min(sr.bottom, vhC)
            if (!(botC > topC + 40)) { topC = sr.top; botC = sr.bottom }
            var availC = botC - topC
            var overC = Math.round(availC * 0.06)
            var hC = r.height
            var want = 0
            if (_ctrOff) { want = sc.scrollTop + (r.top - sr.top) - (sr.height / 2 - hC / 2) }
            else if (hC > 0 && hC + overC * 2 > availC) { want = sc.scrollTop + (r.top - topC) - 24 }
            else { want = sc.scrollTop + (r.top - topC) - ((availC - hC) / 2) }
            try { sc.scrollTo({ top: want, behavior: _ctrOff ? 'auto' : 'smooth' }) } catch (_sc2) { try { sc.scrollTop = want } catch (_sc3) { } }
            if (!_ctrOff) {
              var _fixC = function () {
                try {
                  if (window.__dshapJumpAbort) return
                  if (!meas.isConnected) return
                  var sr2 = sc.getBoundingClientRect()
                  var after = meas.getBoundingClientRect()
                  if (!(after.height > 0)) return
                  var aTop = Math.max(sr2.top, 0)
                  var aBot = Math.min(sr2.bottom, window.innerHeight || sr2.bottom)
                  if (!(aBot > aTop + 40)) { aTop = sr2.top; aBot = sr2.bottom }
                  var avail2 = aBot - aTop
                  if (after.height + overC * 2 > avail2) {
                    if (after.top < aTop - 8 || after.bottom > aBot + 8) { sc.scrollTop = sc.scrollTop + (after.top - aTop) - 24 }
                    return
                  }
                  var midErr = (after.top + after.height / 2) - (aTop + avail2 / 2)
                  if (Math.abs(midErr) > Math.max(12, avail2 * 0.08)) {
                    try { sc.scrollTo({ top: sc.scrollTop + midErr, behavior: 'smooth' }) } catch (_f2) { sc.scrollTop = sc.scrollTop + midErr }
                  }
                } catch (_fc0) { }
              }
              try { setTimeout(_fixC, 340) } catch (_tm0) { }
            }
          } catch (_s2) {
            try { el.scrollIntoView({ block: 'center', behavior: 'auto' }) } catch (_s3) { }
          }
        }
        // 【跳转打卡·2026-12-12 纯记录刀】读数定罪：点第 1 条那次 clickLog 显示 rows 131→2360，而 jumpStat/seen/jumpLatency
        //   一条都没有 ⇒ 跳转链进入后再没走到任何终点，光知道『没到』不知道卡在第几步。这里只在既有节点上打点，
        //   不改任何 return、不加任何渲染。读法：扫 leveldb 键 dshap.jt。关：localStorage.dshap.jt='off'
        function dshapJT(s) {
          try {
            if (String(localStorage.getItem('dshap.jt') || '') === 'off') return
            var a = []
            try { a = JSON.parse(localStorage.getItem('dshap.jtd') || '[]') } catch (_) { a = [] }
            if (!a || !a.push) a = []
            var nr = -1; try { nr = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) { /* ignore */ }
            a.push({ s: String(s).slice(0, 56), t: Date.now(), rows: nr })
            if (a.length > 24) a = a.slice(a.length - 24)
            localStorage.setItem('dshap.jtd', JSON.stringify(a))
          } catch (_) { /* 打卡失败绝不影响跳转 */ }
        }
        function jumpFast(text, color) {
          try { window.__pf && window.__pf.fastIn(String(text || '')) } catch (_pf16) { }
          // 【#4 第二半·带上现成的键】调用方（列表行）本来就存着这条的 seqKey，
          //   传进来就别再拿原文去全页反查了（jumpTrace 实测 sk=11101ms 独吞整趟）。
          var _skHintJF = String(arguments.length > 2 ? (arguments[2] || '') : '')
          try { dshapJT('in') } catch (_) { /* ignore */ }
          var t0 = Date.now()
          // 【第一百五十八刀·2026-12-08 用户原话「我只要看那一个区块内的内容」＋「不要按什么一一口气打开」】
          //   他管这叫"跳过"（此前没起这名）：不等宿主把中间全搬来，**按 seq 单独取那一轮正文**。
          //   钥匙＝后台采集器同一把 /api/session/page，throughSeq 是 inclusive log cut ⇒ 只回目标附近几条。
          //   内容几百毫秒出现在眼前；页面位置仍由老路径后台补（≤30 秒），两件事并行互不挡路。
          try {
            var sidT = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
            if (sidT !== '') {
              // 【刀·2026-12-24 性能②治「点一下卡很久」】原来每点一次都把整份清单（实测≈473条、含全部原文）
              //   JSON.parse 一遍再线性比文本 ⇒ 每次点击白烧一次大解析。现加一层解析缓存：
              //   同一会话 + 同一原始串长度 = 同一份内容，直接复用上次解析结果（长度变了才重解析）。
              //   fail-open：缓存不命中或异常一律照旧解析。
              var rawT = localStorage.getItem('dshap.items.' + sidT) || '[]'
              var lstT
              try {
                var cwT = window.__dshapItemsCache
                if (cwT && cwT.sid === sidT && cwT.len === rawT.length && Array.isArray(cwT.arr)) lstT = cwT.arr
                else { lstT = JSON.parse(rawT); window.__dshapItemsCache = { sid: sidT, len: rawT.length, arr: lstT } }
              } catch (_cwT) { lstT = JSON.parse(rawT) }
              var seqT = 0
              // 【探针·2026-12-24 分岔判据】skipSeq=0 有两种病，修法不同，先分清：
              //   A＝清单里**一条都没匹配中**（前60字对不上）→ 要改匹配口径；
              //   B＝匹配中了但**锚表查不出轮次** → 要给旧条目补兜底解析。
              var _hitN = 0, _hitK = ''
              for (var iT = 0; iT < lstT.length; iT++) {
                var itT = lstT[iT]
                if (itT && String(itT.text || '').slice(0, 60) === String(text || '').slice(0, 60)) {
                  _hitN++
                  if (_hitK === '') { try { _hitK = String(itT.seqKey || '(none)').slice(0, 46) } catch (_hk0) { _hitK = '(err)' } }
                  // 【第二百一十一刀】老闸 typeof seqKey===number 从没放行过（seqKey 存的是字符串）；冒号前是块号不是seq
                  //   （第九十刀），真seq一律从轮次表/锚表按这条的键现查（桶＝当前会话自己的桶），查不到就不发快捷取文。
                  seqT = 0
                  try { var rq211 = annResolveAnchor(String(itT.seqKey || '')); if (rq211 !== null && rq211.seq > 0) seqT = rq211.seq } catch (_rq211) { }
                  if (!(seqT > 0) && typeof itT.seq === 'number' && itT.seq > 0) seqT = itT.seq
                  // 【刀·2026-12-24 真路径补缓存兜底（用户原话「点了跳不过去」）】
                  //   打卡实证：k=13:input-message889f → anchorMiss → skipSeq=0，因为 DOM 轮次表查不出这条旧标注
                  //   （n=121 行里键对不上）。而正文缓存 __dshapTextCache.find() 返回的就是真 seq（点「全文」能读出内容＝它命中过）。
                  //   所以这里查不到时再问一次缓存；问到就用，问不到照旧不发快捷取文＝fail-open，不改既有行为。
                  if (!(seqT > 0)) {
                    try {
                      var _tcs = window.__dshapTextCache
                      if (_tcs && typeof _tcs.find === 'function') {
                        var _fs2 = _tcs.find(itT.text || text)
                        if (_fs2 !== null && _fs2 !== undefined && _fs2.seq > 0) {
                          seqT = _fs2.seq
                          try { dshapJT('skipCacheSeq=' + seqT) } catch (_js2) { /* ignore */ }
                        }
                      }
                    } catch (_cs2) { /* 原样走老路 */ }
                  }
                  if (seqT > 0) break
                }
              }
          try { dshapJT('skipSeq=' + seqT + '|hitN=' + _hitN + '|lst=' + lstT.length + '|k=' + _hitK) } catch (_) { /* ignore */ }
              // 【探针刀·2026-12-24（用户批准「落①的探针刀」）】B 要把锚点 key `13:input-message<uuid>` 换成真轮次号，
              //   必须先知道宿主 /api/session/page 返回的记录里哪个字段装这个 uuid。宿主包是打包件、盘上检索零匹配，
              //   无头直连又没登录态 ⇒ 只能在浏览器里顺手打一条读数回来。**本段只读打卡，不改任何跳转行为。**
              if (!(seqT > 0) && _hitK.indexOf('message') !== -1) {
                try {
                  var _pk = ''; var _kmw = window.__dshapKeyMem || {}; try { for (var _pkk in _kmw) { if (_kmw[_pkk] && String(_kmw[_pkk]).slice(0, 24) === String(text || '').slice(0, 24)) { _pk = _pkk; break } } } catch (_pkE) { }
                  var _puuid = (_pk || _hitK).replace(/^[^:]*:/, '').slice(0, 28)
                  fetch('/api/session/page', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId: 'dshap-probe-' + Date.now(), method: 'session/page', payload: { args: { request: { address: { kind: 'session', sessionId: sidT }, maxMessages: 3 } } } }) }).then(function (rp) { return rp.ok ? rp.json() : null }).then(function (jp) {
                    var bp = (jp && jp.result !== undefined && jp.result !== null) ? jp.result : jp
                    var ap = (bp && bp.records) || (bp && bp.messages) || (bp && bp.rows) || (bp && bp.items) || (Array.isArray(bp) ? bp : [])
                    var e0 = ap.length ? ((ap[0] && ap[0].event && typeof ap[0].event === 'object') ? ap[0].event : ap[0]) : null
                    var ks = e0 ? Object.keys(e0).slice(0, 22).join(',') : '(empty)'
                    var hay = ''
                    try { hay = JSON.stringify(ap).slice(0, 400000) } catch (_hE) { }
                    dshapJT('pgProbe|n=' + ap.length + '|uuid=' + _puuid + '|inBody=' + (hay.indexOf(_puuid) !== -1) + '|keys=' + ks)
                  }).catch(function (ep) { try { dshapJT('pgProbeErr|' + String(ep && ep.message || ep).slice(0, 40)) } catch (_) { /* ignore */ } })
                } catch (_ppE) { /* 探针失败不影响跳转 */ }
              }
              if (seqT > 0) {
                fetch('/api/session/page', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId: 'dshap-skip-' + Date.now(), method: 'session/page', payload: { args: { request: { address: { kind: 'session', sessionId: sidT }, maxMessages: 6, throughSeq: seqT } } } }) }).then(function (rT) { return rT.ok ? rT.json() : null }).then(function (jT) {
                  var bT = (jT && jT.result !== undefined && jT.result !== null) ? jT.result : jT
                  if (bT && !Array.isArray(bT) && typeof bT.ok === 'boolean') bT = bT.value || bT.data || bT.page || bT
                  var arrT = (bT && bT.records) || (bT && bT.messages) || (bT && bT.rows) || (bT && bT.items) || (Array.isArray(bT) ? bT : [])
                  var pickT = null, bestT = -1
                  for (var kT = 0; kT < arrT.length; kT++) {
                    var evT = (arrT[kT] && arrT[kT].event && typeof arrT[kT].event === 'object') ? arrT[kT].event : arrT[kT]
                    var sqT = (evT && typeof evT.seq === 'number') ? evT.seq : -1
                    if (sqT === seqT) { pickT = evT; break }
                    if (sqT >= 0 && sqT <= seqT && sqT > bestT) { bestT = sqT; pickT = evT }
                  }
                  var txT = pickT ? String(msgText(pickT) || '') : ''
                  if (txT.length > 1200) txT = txT.slice(0, 1200) + '…'
                  try { dshapShowJumpCard(String(text || '').replace(/\s+/g, ' ').slice(0, 160), txT, txT !== '' ? ('✓ 原文取到 ' + (Date.now() - t0) + 'ms（跳过翻页）') : '⚠ 那一轮没取到正文') } catch (_c9) { }
                  try { localStorage.setItem('dshap.skip', JSON.stringify({ seq: seqT, len: txT.length, ms: Date.now() - t0, ts: Date.now() })) } catch (_c8) { }
                }).catch(function (_eT) { })
              }
            }
          } catch (_sk0) { }
          // 【第一百五十一刀·2026-12-08 用户判据「我只能接受3秒钟就跳到一个地方……第一次缓冲长一点，
          //   但你每点一个动作不能等半天，很多已经可以做到秒到」】
          //   盘上读数定罪：条目4 那次 {seq:5471, waited:9214, settled:false, m0:3230}
          //   ＝目标行没挂在页面上，现场让宿主回头搬 9.2 秒历史还没搬到，而上一环已写 ok:true。
          //   做法＝跳转开局先查**坐标账本**（画标记时已经铺好的 前60字→seqKey），
          //   命中就直接按键认行滚过去：不搜全表、不现场决定要不要翻历史 ⇒ 铺过的区域本地直达。
          //   退让口：localStorage dshap.locjump='0' 恢复旧行为（开局就搜行）。
          try {
            if (localStorage.getItem('dshap.locjump') !== '0') {
              var q60 = String(text || '').slice(0, 60)
              if (q60.length >= 4) {
                var skLJ = ''
                // 【第一百五十六刀·2026-12-08 用户敲重点】原话「所有的缓存都是对应当前对话」
                //   ＋「是对应各自每一个对话，这样才有效果」。旧写法扫了**全部** dshap.loc.* 桶 ⇒
                //   B 对话里若有同样前 60 字的句子，在 A 对话点它会跳到 B 的位置去（串味）。
                //   现在只认当前对话那一桶；sid 拿不到就不查，宁可走原路也绝不借别的对话的坐标。
                var sidLJ = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
                if (sidLJ !== '') {
                  var bktLJ = JSON.parse(localStorage.getItem('dshap.loc.' + sidLJ) || '{}')
                  var entLJ = bktLJ[q60]
                  if (entLJ && String(entLJ.k || '') !== '') skLJ = String(entLJ.k)
                }
                if (skLJ !== '') {
                  var rowLJ = dshapRowByKey(skLJ)
                  try { dshapJT('rowByKey hit=' + (rowLJ !== null)) } catch (_) { /* ignore */ }
                  if (rowLJ !== null) {
                    dshapScrollToRow(rowLJ)
                    window.__dshapJumping = false
                    try { window.__dshapJumpMode = 0 } catch (_) { /* ignore */ }
                    try { window.__dshapFastHit = Date.now() } catch (_) { /* ignore */ }
                    try { window.__dshAnnJumpHint = { row: rowLJ, text: text, ts: Date.now() } } catch (_) { /* ignore */ }
                    try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'locCache', sk: skLJ, ms: Date.now() - t0, ts: Date.now() })) } catch (_) { /* ignore */ }
                    try { dshapShowJumpCard(String(text || '').replace(/\s+/g, ' ').slice(0, 160), '', '⏳ 定位中…') } catch (_) { /* ignore */ }
                    // 【第一百五十七刀】滚完必须复查那行真在视口里，才算「到了」；不在就补滚，两次仍不进出实话
                    try {
                      dshapSeenThen(rowLJ, function (seen) {
                        var qS = String(text || '').replace(/\s+/g, ' ').slice(0, 160)
                        try { dshapShowJumpCard(qS, '', seen ? ('✓ 到了（' + (Date.now() - t0) + 'ms）') : '⚠ 没滚过去，再点一次试试') } catch (_c1) { }
                        try { progBar(seen ? ('✓ 到了（账本直达 ' + (Date.now() - t0) + 'ms）') : '⚠ 那一行没进视野，再点一次') } catch (_c2) { }
                        try { localStorage.setItem('dshap.seen', JSON.stringify({ ok: seen, tries: 1, sk: skLJ, ms: Date.now() - t0, ts: Date.now() })) } catch (_c3) { }
                      })
                    } catch (_st1) { }
                    return
                  }
                }
              }
            }
          } catch (_lj1) { /* 查不到就照原路走，绝不因为这段把跳转弄失败 */ }
          // 【第一百五十四刀·2026-12-08 把提示升级成浮层信息卡】用户原话「3 秒以内一定能出来，并且显示出
          //   我要在原文里面看到的信息」⇒ 卡片内容＝这条的原文句子＋你写的批注＋在第几轮＋现在到哪一步。
          //   这些数据插件自己存着，**不等宿主翻页**，所以 3 秒这条物理上成立。位置随后后台补（≤30 秒）。
          //   退让口：localStorage dshap.jumpcard='0'
          // 【第一百五十七刀·2026-12-08 用户原话「点了之后能够快速到我所标注的信息展现在我的眼前，跳到这一段去」】
          //   病形：截图上卡片写着「✓ 到了（1ms）」，但你觉得没到 ⇒ 滚动可能被虚拟列表拉回，
          //   而旧代码滚完就报 ✓、从不复查。现在滚完 300 毫秒量一次那行位置：真在视口里才算到，
          //   不在就补滚一次（最多两次）并如实写「⚠ 没滚过去」。判据＝getBoundingClientRect，不读内部状态。
          function dshapSeenThen(el, onDone) {
            var tries = 0
            function probe() {
              var seen = false
              try {
                var r = el.getBoundingClientRect()
                seen = (r.height > 0) && (r.top >= -4) && (r.top <= (window.innerHeight - 40))
              } catch (_sr) { seen = false }
              if (seen || tries >= 2) { try { onDone(seen) } catch (_od) { }; return }
              tries++
              try { dshapScrollToRow(el) } catch (_rr) { }
              setTimeout(probe, 300)
            }
            setTimeout(probe, 300)
          }
          function dshapShowJumpCard(quote, note, status) {
            try {
              var el = document.getElementById('dshap-jumpcard')
              if (el === null) {
                el = document.createElement('div')
                el.id = 'dshap-jumpcard'
                // 【第一百八十九刀·用户原话「重启完了，什么都没改呀…这里也没改」】
                //   截图读数：黑条在正文中间偏下（📌 18.9 万 ⚠ 那一行还没挂出来…），且没有 ✕。
                //   病根两条都在下面这行旧样式里：① left:50%+translateX(-50%) ＝ 永远压在正文中央；
                //   ② pointer-events:none ＝ 鼠标直接穿过去，任何关闭按钮都点不到（所以"关不掉"）。
                //   改法照他说的来：不压正文＝贴到窗口右上角（left:auto/transform:none 必须一起清掉，
                //   否则 transform 还留着会把条拽回中间）；能关掉＝建一个**自带 click 监听**的 ✕。
                // 【第一百九十五刀·同上】黑色跳转卡也回到**上方水平居中**；top 让到 168px，
          //   跟上面那条蓝色进度提示（top:64px）上下错开，两个都在中间但不互相盖住。
          el.setAttribute('style', 'position:fixed;top:168px;left:50%;transform:translateX(-50%);right:auto;bottom:auto;z-index:2147483000;' +
                  'max-width:min(420px,36vw);padding:10px 34px 10px 14px;border-radius:10px;background:#17181A;color:#fff;' +
                  'border:1px solid #3a3d42;font:13px/1.5 system-ui,"Segoe UI",sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.45);' +
                  'pointer-events:auto;white-space:normal;word-break:break-word')
                var _jcb = document.createElement('div')
                _jcb.id = 'dshap-jumpcard-body'
                el.appendChild(_jcb)
                var _jcx = document.createElement('span')
                _jcx.id = 'dshap-jumpcard-x'
                _jcx.textContent = '✕'
                _jcx.setAttribute('style', 'position:absolute;right:6px;top:6px;width:22px;height:22px;line-height:22px;' +
                  'text-align:center;cursor:pointer;color:#c8cad0;font-size:13px;border-radius:5px;background:#2a2d32')
                _jcx.setAttribute('data-jcx-bound', '1')
                _jcx.addEventListener('click', function (ev) {
                  try { ev.stopPropagation(); ev.preventDefault() } catch (_ev1) { /* ignore */ }
                  try { el.remove() } catch (_rm1) { /* ignore */ }
                  try { if (window.__dshapJumpCardTimer) clearTimeout(window.__dshapJumpCardTimer) } catch (_tm1) { /* ignore */ }
                  try { localStorage.setItem('dshap.jumpcardClosed', JSON.stringify({ at: Date.now() })) } catch (_lc1) { /* ignore */ }
                })
                el.appendChild(_jcx)
                document.body.appendChild(el)
              }
              // 【第一百八十九刀·配套】原来直接 el.textContent= 会连 ✕ 子节点一起抹掉，
              //   所以文字改落进内层 #dshap-jumpcard-body；拿不到内层就退回旧写法（fail-open）。
              var _jcb2 = document.getElementById('dshap-jumpcard-body')
              var _jctxt = '📌 ' + quote + (note !== '' ? '\n✏️ ' + note : '') + '\n' + status
              if (_jcb2) { _jcb2.textContent = _jctxt } else { el.textContent = _jctxt }
              window.__dshapJumpCard = { quote: quote, note: note, status: status, t: Date.now() }
              if (window.__dshapJumpCardTimer) clearTimeout(window.__dshapJumpCardTimer)
              window.__dshapJumpCardTimer = setTimeout(function () { try { el.remove() } catch (_rm) { } }, 30000)
            } catch (_sc0) { /* 卡片出不来也不影响跳转 */ }
          }
          try {
            if (localStorage.getItem('dshap.jumpcard') !== '0') {
              var rawJC = String(text || '')
              var noteJC = ''
              var mJC = rawJC.match(/\s*批注[:：]([\s\S]*)$/)
              if (mJC !== null) noteJC = String(mJC[1] || '').replace(/\s+/g, ' ').trim()
              var quoteJC = rawJC.replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, ' ').trim()
              if (quoteJC.length >= 2) dshapShowJumpCard(quoteJC.slice(0, 160), noteJC.slice(0, 240), '⏳ 正在定位…')
            }
          } catch (_lj2) { /* 出不了卡片也不影响跳转本身 */ }
          dshapProgBeat(true)   // 【第一百二十七刀】蓝条开始跳秒＋报阶段
          try { progEta._start = undefined; progEta._last = undefined } catch (_r129) { }   // 【第一百二十九刀】每次新跳转重设百分比的分母
          var q = String(text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
          // 【第一百一十二刀·2026-12-06 治「越点越慢」】
          //   读数：clickLog 里 1.3s/0.2s/0.15s 连点 4 次，jumpStat.ms=7573 —— 每一点都从头跑一遍，
          //   四条链叠在一起抢主线程。同一条原文 3 秒内再点＝上一次还没落地，直接忽略这一次。
          //   退让口：localStorage dshap.jumpqueue='1' 恢复连点每点都跑。
          try {
            if (localStorage.getItem('dshap.jumpqueue') !== '1') {
              var _bq = window.__dshapJumpBusy
              if (_bq && _bq.text === q && (Date.now() - _bq.t) < 3000) return false
              window.__dshapJumpBusy = { t: t0, text: q }
            }
          } catch (_bq0) { /* ignore */ }
          // 【第一百零八刀·计时】把点击时刻记到窗口上，到站画完后写 dshap.jumpLatency，
          //   这样「0.5 秒」这条判据有实测读数，不靠推算。
          try { window.__dshapJumpT0 = t0 } catch (_j0) { /* ignore */ }
          if (q.length < 2) return false
          var rows = []
          try { rows = document.querySelectorAll('[data-chat-flow-kind]') } catch (_qr) { rows = [] }
          var n = rows.length
          if (n === 0) return false
          var i = 0
          // 【第一百四十五刀·修残留毒】实测：__dshapJumpAbort 全文件只有 @L4687 一处清零，
          //   而这条快速链根本不经过那里 ⇒ 用户点过一次取消后，标志永久挂着，
          //   此后每趟跳转的 jT/jR 回调（@L5257/@L5269）与 stepSearch（@L5873）开局就 return，
          //   滚动是裸 setTimeout 所以照动，画图标的几拍全被吃掉 ⇒ 「显示已到位，标注内容却不出现」。
          try { window.__dshapJumpAbort = 0 } catch (_ja145) { }
          window.__dshapJumping = true
          try { progBar('⏳ 正在找这条…（' + n + ' 行）') } catch (_pb) { }
          function done(el) {
            try { window.__pf && window.__pf.fastDone(el !== null, n, i) } catch (_pf17) { }
            try { dshapJT('done') } catch (_) { /* ignore */ }
            dshapProgBeat(false)   // 【第一百二十七刀】落地即停表
            window.__dshapJumping = false
            try { window.__dshapJumpMode = 0 } catch (_jmc87) { /* ignore */ }
            var ms = Date.now() - t0
            if (el !== null) {
              try { dshapScrollToRow(el) } catch (_s1) { }
              try { progBar('✓ 到了（' + ms + 'ms）') } catch (_pb2) { }
              // 给 repaintMarkers 的 paintOnce 留信号：这一趟是快速链命中 ⇒ 那一拍不要再全量重扫。
              try { window.__dshapFastHit = Date.now() } catch (_fh0) { }
              try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'fast', ms: ms, rows: n, idx: i, ts: Date.now() })) } catch (_st) { }
              // 【第八十一刀·2026-12-06】用户原话：「只激活我要去的那一小块区域，别的行一概不碰」。
              //   做法＝先把行缓存作废（滚动位置变了），再用文件里既有的 cull 机制重扫：
              //   cullNearby 只保留视口上下各 2000px 的那一段（历史读数 kept≈53 行 / 全量 10,584 行），
              //   所以 decorateAll 这一拍只碰目标邻域，不再碰全量、也不再调全量重画。
              // 【第一百零八刀·改】把目标原文交给主链：下一拍从这条开始扫（目标优先，不等 25 条排完）。
              try { window.__dshAnnJumpHint = { row: el, text: q, ts: Date.now() } } catch (_jh108) { }
              try { window.__dshapJumpText = q } catch (_jh108b) { /* ignore */ }
              try {
                setTimeout(function () {
                  try { dshapPaintAfterJump(q) } catch (_d0) { }
                }, 80)
              } catch (_t0) { }
              return
            }
            // 【第九十七刀】先用节点 key 认行（比 turn 准）：sk 里 `assistant-step255:3`
            //   正是宿主 `${turn}:${step}` 的 kind+id 组合，页面上有这一行就能直接命中。
            var _tSk0 = Date.now()
            var _sk97 = ''
            if (_skHintJF !== '') { _sk97 = _skHintJF }
            else { try { _sk97 = seqKeyForText(q) } catch (_sq97) { _sk97 = '' } }
            var _tSk1 = Date.now()
            if (_sk97 !== '') {
              var _row97 = null
              try { _row97 = dshapRowByKey(_sk97) } catch (_rk97) { _row97 = null }
              var _tRow1 = Date.now()
              if (_row97 !== null) {
                try { dshapScrollToRow(_row97) } catch (_s97) { }
                // 【第一百一十二刀·读数】jumpStat.ms=7573 却不知道花在哪一步。这里把四段拆开落盘：
                //   rows=取行列表 / sk=查 seqKey / row=认行 / scroll=滚动赋值（含宿主同步重排）。
                try {
                  localStorage.setItem('dshap.jumpTrace', JSON.stringify({
                    total: Date.now() - t0, rows: n, sk: _tSk1 - t0, seq: _tSk1 - _tSk0,
                    look: _tRow1 - _tSk1, scroll: Date.now() - _tRow1, ts: Date.now()
                  }))
                } catch (_tr0) { /* ignore */ }
                // 【第一百七十二刀·止血核心，用户原话「它可以久一点，但是你不能去不到你要去的位置」】
                //   这里以前滚完无条件 return：宿主把行折叠着时 scrollIntoView 一动不动，
                //   于是「✓ 到了」写在脸上、屏幕一步没挪，而且**再也不会走下面的翻页老路**。
                //   现在当场量一次该行在不在视口里（scrollIntoView 的布局是同步生效的），
                //   不在就**不 return**，让它继续往下走翻页——慢一点，但一定到。
                var vis97 = false
                try {
                  var rr97 = _row97.getBoundingClientRect()
                  var vh97 = window.innerHeight || document.documentElement.clientHeight || 0
                  vis97 = (rr97.height > 0 && rr97.top >= -8 && (vh97 === 0 || rr97.bottom <= vh97 + 8))
                } catch (_gv97) { vis97 = false }
                if (!vis97) {
                  try { localStorage.setItem('dshap.locHidden', JSON.stringify({ how: 'rowkey', sk: _sk97, h: Math.round(_row97.getBoundingClientRect().height), ts: Date.now() })) } catch (_lh97) { }
                  try { progBar('这一行还折叠着，改走翻页…') } catch (_pg97) { }
                } else {
                try { window.__dshapJumpMode = 0 } catch (_jmc97) { }
                try { window.__dshapFastHit = Date.now() } catch (_fh97) { }
                try { progBar('✓ 到了（' + (Date.now() - t0) + 'ms）') } catch (_pb97) { }
                try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'rowkey', sk: _sk97, ms: (Date.now() - t0), rows: n, ts: Date.now() })) } catch (_st97) { }
                try { setTimeout(function () { try { dshapPaintAfterJump(q) } catch (_d97) { } }, 80) } catch (_t97) { }
                return
                }
              }
            }
            // 【第九十八刀】认行失败时把「为什么没认到」落盘，不再靠猜：
            //   sk 有没有取到、页面上到底有多少行带 data-chat-node-key / data-chat-turn。
            try {
              localStorage.setItem('dshap.miss98', JSON.stringify({
                q: String(q).slice(0, 40),
                sk: _sk97,
                rowHit: (_row97 !== null && _row97 !== undefined),
                rows: n,
                flowRows: document.querySelectorAll('[data-chat-flow-kind]').length,
                nodeKeyRows: document.querySelectorAll('[data-chat-node-key]').length,
                turnRows: document.querySelectorAll('[data-chat-turn]').length,
                ts: Date.now()
              }))
            } catch (_ms98) { }
            // 【第二百一十一刀·最后兜底】认行/轮次都落空后：按原文在当前页认行＋自愈回写（下次直达）。
            var _hit211 = dshapFindRowByText(q)
            if (_hit211 !== null) {
              try { dshapScrollToRow(_hit211) } catch (_s211) { }
              var _vis211 = false
              try { var rv211 = _hit211.getBoundingClientRect(); _vis211 = rv211.height > 0 && rv211.top >= -8 && rv211.bottom <= (window.innerHeight || 1e9) + 8 } catch (_gv211) { }
              if (_vis211) {
                try {
                  var ak211 = String(_hit211.getAttribute('data-chat-anchor-key') || _hit211.getAttribute('data-chat-node-key') || '')
                  var tn211 = parseInt(String(_hit211.getAttribute('data-chat-turn') || ''), 10)
                  if (typeof restoredItems !== undefined && Array.isArray(restoredItems)) {
                    for (var zi211 = 0; zi211 < restoredItems.length; zi211++) {
                      var itZ = restoredItems[zi211]
                      if (itZ && String(itZ.text || '').slice(0, 60) === String(q || '').slice(0, 60)) {
                        if (ak211 !== '') itZ.seqKey = (tn211 >= 0 ? tn211 : 0) + ':' + ak211
                        if (tn211 >= 0) itZ.turn = tn211
                        break
                      }
                    }
                  }
                  try { persistRestored() } catch (_p211) { }
                } catch (_w211) { }
                try { window.__dshapFastHit = Date.now() } catch (_fh211) { }
                try { progBar('✓ 到了（原文认行）') } catch (_pb211) { }
                try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'textscan211', ms: Date.now() - t0, ts: Date.now() })) } catch (_js211) { }
                try { setTimeout(function () { try { dshapPaintAfterJump(q) } catch (_paj211) { } }, 80) } catch (_t211) { }
                return
              }
              try { localStorage.setItem('dshap.locHidden', JSON.stringify({ how: 'textscan211', note: '行找到但还折叠着，交给后面宿主窗口', ts: Date.now() })) } catch (_lh211) { }
            }
            else { try { var ls212 = window.__dshapLastScan || {}; localStorage.setItem('dshap.miss211', JSON.stringify({ head: String(q || '').slice(0, 24), rows: ls212.rows || 0, tokenHits: ls212.tokenHits || 0, at: Date.now() })) } catch (_ms212) { } }
            // 【第八十四刀·2026-12-06】先按 turn 号在页面上找行：宿主行自带 data-chat-turn，
            //   命中就直接滚过去（零加载、零翻页）。这是「只激活我要去的那一小块」的最短路径。
            var _tn84 = -1
            try { _tn84 = turnForText(q) } catch (_tg84) { _tn84 = -1 }
            if (_tn84 >= 0) {
              var _row84 = null
              try { _row84 = document.querySelector('[data-chat-turn="' + _tn84 + '"]') } catch (_rq84) { _row84 = null }
              if (_row84 !== null && _row84.isConnected) {
                try { dshapScrollToRow(_row84) } catch (_s84) { }
                try { window.__dshapJumpMode = 0 } catch (_jmc84) { /* ignore */ }
        try { window.__dshapFastHit = Date.now() } catch (_fh84) { }
                // 【第一百七十二刀·同上】按 turn 命中那条也没验证过；同样加"真在视口才算到"的闸。
                var vis84 = false
                try { var rr84 = _row84.getBoundingClientRect(); var vh84 = window.innerHeight || document.documentElement.clientHeight || 0; vis84 = (rr84.height > 0 && rr84.top >= -8 && (vh84 === 0 || rr84.bottom <= vh84 + 8)) } catch (_gv84) { vis84 = false }
                if (!vis84) {
                  try { localStorage.setItem('dshap.locHidden', JSON.stringify({ how: 'turn', turn: _tn84, ts: Date.now() })) } catch (_lh84) { }
                  try { progBar('这一行还折叠着，改走翻页…') } catch (_pg84) { }
                } else {
                try { progBar('✓ 到了（第 ' + _tn84 + ' 轮，' + (Date.now() - t0) + 'ms）') } catch (_pb84) { }
                try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'turn', turn: _tn84, ms: (Date.now() - t0), rows: n, ts: Date.now() })) } catch (_st84) { }
                try { setTimeout(function () { try { dshapPaintAfterJump(q) } catch (_d84) { } }, 80) } catch (_t84) { }
                }   // ← 第一百七十二刀：vis84 的 else 收尾（不可见就走下面的翻页老路）
                return
              }
            }
            // 【第一百零五刀·2026-12-06】用户原话：「先秒滚到最近的位置再补内容」。
            //   目标行还没挂到页面上时，先在当前已挂载的行里按 turn 号找离目标最近的那一行，
            //   立刻滚过去 —— 视口几百毫秒内就有反应（方向、位置都是对的），
            //   内容随后由宿主分段加载继续补，不再让用户盯着不动的画面等好几秒。
            var _near105 = null
            var _bd105 = Infinity
            try {
              if (_tn84 >= 0) {
                var _rows105 = document.querySelectorAll('[data-chat-turn]')
                for (var _r105 = 0; _r105 < _rows105.length; _r105++) {
                  var _t105 = parseInt(_rows105[_r105].getAttribute('data-chat-turn'), 10)
                  if (!isFinite(_t105)) continue
                  var _d105 = _t105 > _tn84 ? (_t105 - _tn84) : (_tn84 - _t105)
                  if (_d105 < _bd105) { _bd105 = _d105; _near105 = _rows105[_r105] }
                }
              }
            } catch (_nr105) { _near105 = null }
            if (_near105 !== null) {
              try { dshapScrollToRow(_near105) } catch (_s105) { }
              try { progBar('↗ 先到最近的位置，内容正在补…（差 ' + _bd105 + ' 轮）') } catch (_pb105) { }
              try { localStorage.setItem('dshap.nearRoll', JSON.stringify({ turn: _tn84, got: parseInt(_near105.getAttribute('data-chat-turn'), 10), diff: _bd105, rows: n, ms: (Date.now() - t0), ts: Date.now() })) } catch (_sj105) { }
            }
            // 【第一百二十二刀·D+E 2026-12-07】用户原话「我能不能先到位置先看到它，并且知道标号的位置，
            //   至于要缓冲的那些块，给它后置」。原来只滚到『最近的那一行』，远跳时那一行离目标还差几十上百轮,
            //   看着像没动。现在按已挂载行的 turn↔offsetTop 做比例外推，直接把估算落点甩到视口中线,
            //   并在该处插一个占位标号（不依赖宿主行），让你当场就知道编号在哪、还差几轮。
            //   退让口：localStorage dshap.farland='0' 关掉整段（回到只滚最近行）。
            try {
              if (localStorage.getItem('dshap.farland') !== '0' && _tn84 >= 0) {
                var _sc122 = null
                try { _sc122 = document.querySelector('[data-conversation-scroll]') } catch (_q122) { _sc122 = null }
                if (_sc122 !== null) {
                  var _rs122 = document.querySelectorAll('[data-chat-turn]')
                  var _loT = Infinity, _hiT = -Infinity, _loO = 0, _hiO = 0, _elLo = null, _elHi = null, _sr122 = _sc122.getBoundingClientRect()
                  for (var _k122 = 0; _k122 < _rs122.length; _k122++) {
                    var _tt122 = parseInt(_rs122[_k122].getAttribute('data-chat-turn'), 10)
                    if (!isFinite(_tt122)) continue
                    var _oo122 = _sc122.scrollTop + (_rs122[_k122].getBoundingClientRect().top - _sr122.top)
                    if (_tt122 < _loT) { _loT = _tt122; _loO = _oo122; _elLo = _rs122[_k122] }
                    if (_tt122 > _hiT) { _hiT = _tt122; _hiO = _oo122; _elHi = _rs122[_k122] }
                  }
                  var _estTop = -1, _oob123 = ''
                  if (_hiT > _loT && _hiO > _loO) {
                    // 【第一百二十三刀·H 2026-12-07】上一版无脑线性外推，实测 estRoll={turn:261, loT:436, hiT:442,
                    //   estTop:-147110}＝目标远在已挂载区间之外，外推出负 14.7 万像素（被 max(0,…) 兜到页首）,
                    //   等于乱甩。现在：区间内才外推；区间外只滚到『靠近目标那一侧的边界行』，位置可信、不虚报。
                    if (_tn84 < _loT || _tn84 > _hiT) {
                      _oob123 = (_tn84 < _loT) ? 'below' : 'above'
                      try { if (_oob123 === 'below' && _elLo !== null) { dshapScrollToRow(_elLo) } else if (_elHi !== null) { dshapScrollToRow(_elHi) } } catch (_oob1) { /* ignore */ }
                    } else {
                      var _per122 = (_hiO - _loO) / (_hiT - _loT)
                      _estTop = _loO + (_tn84 - _loT) * _per122
                      _sc122.scrollTop = Math.max(0, _estTop - _sc122.clientHeight / 2)
                    }
                  }
                  try { if (window.__dshapBeat && _tn84 >= 0 && isFinite(_loT) && _loT > _tn84) window.__dshapBeat.gap = (_loT - _tn84) } catch (_g127) { }
                  try { localStorage.setItem('dshap.estRoll', JSON.stringify({ turn: _tn84, loT: _loT, hiT: _hiT, estTop: Math.round(_estTop), oob: _oob123, rows: _rs122.length, ms: (Date.now() - t0), ts: Date.now() })) } catch (_e122a) { /* ignore */ }
                  // E：占位标号。真行挂上后由 F 摘掉；React 清掉也不追挂（只作一次性提示）。
                  try {
                    var _old122 = document.querySelector('[data-dshap-ph]')
                    if (_old122 !== null) { try { _old122.parentNode.removeChild(_old122) } catch (_e122b) { } }
                    var _ph122 = document.createElement('div')
                    _ph122.setAttribute('data-dshap-ph', String(_tn84))
                    _ph122.className = 'dsh-ann-ph'
                    var _dv122 = (isFinite(_bd105) && _bd105 > 0) ? (' · 还差约 ' + _bd105 + ' 轮') : ''
                    _ph122.textContent = '📍 标注就在这附近（缓冲中' + _dv122 + '）'
                    _ph122.style.cssText = 'position:absolute;left:8px;top:' + Math.max(4, (_sc122.scrollTop - _sc122.clientHeight / 2 + 40)) + 'px;z-index:2147483000;padding:2px 8px;border:1px dashed #4c8dff;border-radius:10px;background:rgba(20,26,38,.82);color:#cfe0ff !important;font-size:12px;line-height:1.5;pointer-events:none'
                    if (getComputedStyle(_sc122).position === 'static') _sc122.style.position = 'relative'
                    _sc122.appendChild(_ph122)
                  } catch (_e122c) { /* ignore */ }
                }
              }
            } catch (_fl122) { /* ignore */ }

            // 【第九十一刀·2026-12-06 恢复有限翻页】用户读数把问题钉死了：
            //   dshap.diag = {listLen:23, storeLen:23, noRange:23, painted:0} ⇒ 23 条批注数据一条没丢，
            //   但**一条都定位不到、一个标号都没画**，因为它们要落的那几行压根不在当前挂载的 102 行里。
            //   病根是我第六十九刀把翻页整条砍了：从「卡几十秒但能到」变成「不卡但哪儿都到不了」＝用户说的
            //   「连标注功能都搞坏了」。现在恢复翻页，但一次只翻 8 页、每页之间让出 260ms（主线程有空档能打字），
            //   到站即停；8 页还没到就停手提示，不烧 250 页。退让口：localStorage dshap.pagejump='0'。
            // 【第九十八刀·2026-12-06】翻页链默认关闭（改成必须显式开 dshap.pagejump='1'）。
            //   盘上读数：jumpStat={how:'paged-8-stop',turn:278,rows:1582}，而同一时刻
            //   ltExit={seq:23939,waited:1320,settled:true,grown:true,m0:1949,m1:2123}
            //   ⇒ **宿主搬窗口只花 1.32 秒就到位了**，卡几十秒的是我自己这条每页 260ms 的翻页链。
            //   所以翻页不再是默认路，接不住就直接交给宿主。
            if (localStorage.getItem('dshap.pagejump') === '1' && typeof clickLoadOlder === 'function' && !window.__dshapPageJumping) {
              window.__dshapPageJumping = true
              var _pg91 = 0
              var _step91 = function () {
                if (_pg91 >= 8) {
                  window.__dshapPageJumping = false
                  try { progEnd('这条太远了：连翻 8 页还没到，先停在这里（再点一次可以接着翻）') } catch (_e91a) { }
                  try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: 'paged-8-stop', turn: _tn84, rows: document.querySelectorAll('[data-chat-flow-kind]').length, ts: Date.now() })) } catch (_e91b) { }
                  return
                }
                _pg91++
                var _ok91 = false
                try { _ok91 = clickLoadOlder() } catch (_c91) { _ok91 = false }
                if (!_ok91) {
                  window.__dshapPageJumping = false
                  try { progEnd('没有「加载更早」可点了：这条要落的行不在这个会话里') } catch (_e91c) { }
                  try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: 'no-more-pages', turn: _tn84, ts: Date.now() })) } catch (_e91d) { }
                  return
                }
                setTimeout(function () {
                  var _el91 = null
                  try { _el91 = (_tn84 >= 0) ? document.querySelector('[data-chat-turn="' + _tn84 + '"]') : null } catch (_q91) { _el91 = null }
                  if (_el91 !== null && _el91.isConnected) { window.__dshapPageJumping = false; done(_el91); return }
                  _step91()
                }, 260)
              }
              _step91()
              return false
            }
            // 【第八十一刀·2026-12-06】用户要求「接宿主 nav 跳转，别再翻页」：
            //   页面里没有这条 → 把该标注的 seqKey 交给宿主，让它自己把窗口搬到目标那一段。
            //   插件这一路**一页都不翻**（不再替用户点「加载更早」）。
            try {
              var _sk81 = seqKeyForText(q)
              if (_sk81 !== '' && typeof hostNavJump === 'function' && hostNavJump(_sk81, text, color)) {
                try { progBar('⏳ 让宿主把窗口搬到这条…') } catch (_pb81) { }
                // 【第一百二十一刀·A 2026-12-07】用户原话「推到标号12345这种非常靠上面的，要找它很久，而且我要反复点，可能才能找到」。
                //   盘上读数钉死病根：dshap.miss98={rowHit:false, flowRows:4002} ⇒ 目标行压根没挂在 DOM 里；
                //   而翻页链 L3637 默认关闭（要 dshap.pagejump='1'）⇒ 交完宿主就没人管这一条了，只能靠用户手点碰运气。
                //   现在（第一百二十二刀·F 改版）：交完宿主 700ms 后起轮询，每 300ms 看一次目标行与行数，
                //   连续两次行数不变＝宿主这批搬完（settled）就收手；总预算 2500ms（dshap.settlems 可调）。
                //   不重犯第六十六刀『每页 260ms 卡几十秒』——那条链是默认路，这里只是宿主接不住时的补位）。
                try {
                  if (localStorage.getItem('dshap.navcheck') !== '0' && _tn84 >= 0) {
                    var _ncT = 0
                    var _ncLastN = -1, _ncStill = 0
                    var _ncT0 = Date.now()
                    // 【第一百二十二刀·F 2026-12-07】缓冲后置：不猜固定秒数，盯『行数是否停止变化』。
                    //   连续 ~400ms 行数不变＝宿主这一批搬完了（settled）；总预算 2500ms 封顶（dshap.settlems 可调）。
                    //   目标行一挂上就摘掉占位、走 done() 精确对齐＋画真标号；到点没到就保留占位并明说。
                    var _ncStep = function () {
                      var _elNC = null
                      try { _elNC = document.querySelector('[data-chat-turn="' + _tn84 + '"]') } catch (_e1) { _elNC = null }
                      if (_elNC !== null && _elNC.isConnected) {
                        try { var _phX = document.querySelector('[data-dshap-ph]'); if (_phX !== null) { try { localStorage.setItem('dshap.phHits', JSON.stringify({ removed: true, waited: (Date.now() - _ncT0), ts: Date.now() })) } catch (_pe) { }; _phX.parentNode.removeChild(_phX) } } catch (_e6) { }
                        try { done(_elNC) } catch (_e2) { }; return
                      }
                      var _curN = 0
                      try { _curN = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_e7) { _curN = 0 }
                      if (_curN === _ncLastN) _ncStill++; else _ncStill = 0
                      _ncLastN = _curN
                      // 【第一百五十三刀·2026-12-08 用户原话「其他的可以做缓冲……你后台去缓冲，应该半分钟之内」】
                      //   旧预算 2500ms／8 拍就收手＝宿主还没搬完我们就先放弃了（盘上读数 waited:9214 settled:false）。
                      //   这里只是**后台轮询**（每 300ms 一拍，不阻塞输入），所以预算按你的话放到 30 秒；
                      //   「行数停住」这个早退也往后挪：至少缓冲满 6 秒才允许靠"停住"收手。
                      //   退让口：localStorage dshap.settlems=2500 恢复旧的 2.5 秒。
                      var _cap122 = 30000
                      try { var _sv = parseInt(localStorage.getItem('dshap.settlems') || '', 10); if (_sv > 0) _cap122 = _sv } catch (_e8) { /* ignore */ }
                      var _over122 = (Date.now() - _ncT0) > _cap122
                      if (_over122 || (_ncStill >= 2 && (Date.now() - _ncT0) > 6000) || _ncT > 100) {
                        try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: (_ncStill >= 2 && !_over122) ? 'settled-miss' : 'settle-timeout', turn: _tn84, rows: _curN, ms: (Date.now() - _ncT0), tries: _ncT, ts: Date.now() })) } catch (_e9) { }
                        // 【第一百五十四刀】卡片同步说实话：搬不到位就写明差几轮，不许留「正在定位」骗人
                        try { dshapShowJumpCard(String((window.__dshapJumpCard && window.__dshapJumpCard.quote) || '').slice(0, 160), String((window.__dshapJumpCard && window.__dshapJumpCard.note) || ''), '⚠ 那一行还没挂出来（差约 ' + _bd105 + ' 轮），后台最多再搬 30 秒') } catch (_jc3) { }
                        try { progEnd('位置已经先带你到了；这段内容宿主还在缓冲（还差约 ' + _bd105 + ' 轮），标号先挂在上面') } catch (_e3) { }; return
                      }
                      _ncT++
                      var _okNC = false
                      try { _okNC = clickLoadOlder() } catch (_e4) { _okNC = false }
                      if (!_okNC && _ncStill >= 1) { try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: 'no-more-pages', turn: _tn84, ts: Date.now() })) } catch (_e10) { }; try { progEnd('没有「加载更早」可点了：这条不在这个会话里') } catch (_e5) { }; return }
                      setTimeout(_ncStep, 300)
                    }
                    setTimeout(_ncStep, 700)
                  }
                } catch (_nc0) { /* ignore */ }
                try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'hostNav', sk: _sk81, ms: (Date.now() - t0), rows: n, ts: Date.now() })) } catch (_st81) { }
                return
              }
            } catch (_hn81) { }
            // 【第八十六刀·2026-12-06，用户原话：「你认不到就给提示，别去扫那一万行」】
//   上面两条快路（按轮认行 / 交宿主 nav）都没成，说明这条不在当前这些行里。
//   原来这里会退化成「逐行 textContent 全扫 + 每 16 行 setTimeout(0)」，
//   11040 行≈690~11040 个定时片，实测同构于盘上 2.7~16.7 秒那串长任务。
//   现在改成只看视野附近 ±250 行，找不到就提示，不再碰全量。
// 【第一百八十八刀·自证戳A＝「这份文件真被浏览器加载了吗」】
//   起因：第一百八十七刀装在 apply() 里，重启后盘上查不到 dshap.narrowGate，而插件其他键
//   （typingStat/decoIdleStat 00:44–00:45）写得进去 ⇒ 写入通道正常，问题只剩两种可能：
//     ① 页面加载的是旧包（缓存/装载链没吃到新文件）；② 包是新的但 apply() 没跑到那一行。
//   这一枚写在**模块顶层**（不在任何函数里），只要文件被 import 就必然执行 ⇒ 与下面 B 枚组合，
//   一次重启即可三分定案：两枚都没有＝旧包；只有 A＝包新但 apply 没被调；A+B 都有＝进 apply 了。
try {
  localStorage.setItem('dshap.buildTop', JSON.stringify({ at: Date.now(), v: 'k188' }))
} catch (_t188) { /* ignore */ }

var _nearFAST = []
try {
  var _midFAST = document.elementFromPoint(Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2))
  var _rowFAST = (_midFAST !== null && _midFAST.closest) ? _midFAST.closest('[data-chat-flow-kind]') : null
  if (_rowFAST !== null) {
    var _idxFAST = Array.prototype.indexOf.call(rows, _rowFAST)
    if (_idxFAST >= 0) {
      var _aFAST = Math.max(0, _idxFAST - 250), _bFAST = Math.min(n, _idxFAST + 251)
      for (var _jFAST = _aFAST; _jFAST < _bFAST; _jFAST++) _nearFAST.push(rows[_jFAST])
    }
  }
} catch (_nfFAST) { _nearFAST = [] }
if (_nearFAST.length === 0) {
  try { progBar('✗ 这条不在当前视野附近；共 ' + n + ' 行，插件不再全量扫（要跨区请先给这条一个定位）') } catch (_pf86) { }
  try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: 'near-miss', rows: n, ts: Date.now() })) } catch (_ps86) { }
  return false
}
rows = _nearFAST
n = rows.length
i = 0
// 【刀·2026-12-24 百分比回归】用户原话「进度条也没有了……之前是有百分比的」。
//   读数：progBar(msg) 收尾是 progShow(msg, undefined)(@L4321)，pct=undefined ⇒ 百分比位空白。
//   窄口扫描本身有真读数 i/n，就喂它——不编 ETA（第一百三十七刀的诚实边界仍然有效）。
try { progShow('只在视野附近 ' + n + ' 行里找这条…', 0) } catch (_pb3) { }
            // 【第八十三刀·2026-12-06 先量再改】fast-miss 必须自证"为什么没拿到 seqKey"，
            //   不许再靠猜。盘上已知：当前会话清单 23 条、23 条全带 seqKey（100% 覆盖），
            //   所以取不到只可能是「键读错 / 文本对不上 / 条目不在本键里」三者之一。
            var _diag83 = { rk: 'ERR', cnt: -1, turn: _tn84, q: String(q).slice(0, 18) }
            try {
              _diag83.rk = String(restoredStoreKey())
              var _raw83 = localStorage.getItem(_diag83.rk)
              _diag83.rawLen = _raw83 === null ? -1 : String(_raw83).length
              var _arr83 = JSON.parse(_raw83 || '[]')
              _diag83.cnt = _arr83 && typeof _arr83.length === 'number' ? _arr83.length : -2
              _diag83.skCnt = 0
              _diag83.textHit = 0
              for (var _k83 = 0; _k83 < (_arr83.length || 0); _k83++) {
                var _o83 = _arr83[_k83] || {}
                if (String(_o83.seqKey || '') !== '') _diag83.skCnt++
                var _t83 = String(_o83.text || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '')
                if (_t83 !== '' && (_t83.indexOf(String(q).replace(/\s+/g, '')) !== -1 || String(q).replace(/\s+/g, '').indexOf(_t83) !== -1)) _diag83.textHit++
              }
            } catch (_d83) { _diag83.err = String(_d83 && _d83.message || _d83).slice(0, 60) }
            try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: 'fast-miss', ms: ms, rows: n, diag: _diag83, ts: Date.now() })) } catch (_st2) { }
          }
          function step() {
            var t = Date.now()
            while (i < n) {
              var el = rows[i]
              var hit = false
              try { hit = (el.textContent || '').indexOf(q) !== -1 } catch (_tx) { hit = false }
              i++
              if (hit) { try { done(el) } catch (_dn) { } return }
              if ((i & 15) === 0 && (Date.now() - t) > 6) break
            }
            if (i >= n) {
              // 【刀·2026-12-24 挪到真正的收工口】探针读数：点击链＝ in → skipSeq=5 → done，
              //   而前三刀插的锚点反查段(@L5444+)在这条路径上**走不到**（warm 打卡零出现＝实证）。
              //   真正跑的是这条文本扫描循环：只在已挂载的 n 行里找，扫空就 done(null) 收工 ⇒ 你点的「没反应」。
              //   现在这里催一次宿主搬页：seqT 是本函数上面 @L4717 已算好的**真 seq**（读数=5，不是块号13），
              //   同目标 6s 内不重撞；本次照旧收工，宿主把那一轮搬进来后下一拍/再点一次即可命中（fail-open）。
              try {
                if (seqT > 0 && typeof window.__dshapLoadThrough === 'function' &&
                  !(window.__dshapClickWarm && window.__dshapClickWarm.tgt === seqT && Date.now() - window.__dshapClickWarm.at < 6000)) {
                  window.__dshapClickWarm = { tgt: seqT, at: Date.now() }
                  try { dshapJT('warm2=' + seqT) } catch (_jw2) { /* ignore */ }
                  try { window.__dshapLastWarm = { tgt: seqT, at: Date.now(), sk: String(q).slice(0, 40) } } catch (_lw2) { /* ignore */ }
                  var _pp2 = window.__dshapLoadThrough(seqT)
                  if (_pp2 !== null && _pp2 !== undefined && typeof _pp2.catch === 'function') _pp2.catch(function () { /* ignore */ })
                }
              } catch (_pl2) { /* 催搬页失败不影响收工 */ }
              try { done(null) } catch (_dn2) { } return
            }
            // 【刀·同上】每让出一次主线程刷一格真实扫描进度（封顶 95%，到位那一下交给 progEnd 写 100%）。
            try { progShow('只在视野附近 ' + n + ' 行里找这条…', Math.min(95, Math.round(i / n * 95))) } catch (_pc1) { }
            try { setTimeout(step, 0) } catch (_nq) { window.__dshapJumping = false }
          }
          try { setTimeout(step, 0) } catch (_nk) { window.__dshapJumping = false; return false }
          return true
        }
        function jumpTo(text, color) {
          // 第六十九刀：默认走新链（分片搜索，不翻页、不卡输入）。回滚＝删掉下面这一行。
          var _skHintJT = String(arguments.length > 2 ? (arguments[2] || '') : '')
          try { if (localStorage.getItem('dshap.jumpfast') !== '0') return jumpFast(text, color, _skHintJT) } catch (_jf) { }
          // 2026-11-29 第4项：用户要「压到100ms以内」→ 先让延时变成可读的数（控制台念出来）。
          var _jt0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
          window.__dshAnnJumpMs = { t0: _jt0, find: 0, scroll: 0, paint: 0 }
          var raw = String(text || '').trim()
          if (raw.length < 2) return false
          // 2026-11-27 用户读数「个别条目点了没反应」：条目尾巴带着「批注： xxx」，
          // 原文里并没有这段 → 永远匹配不到。比之前先把这段尾巴去掉。
          var bare = raw.replace(/\s*批注[:：][\s\S]*$/, '').trim()
          if (bare.length >= 2) raw = bare
          var needle = raw.replace(/\s+/g, ' ').slice(0, 40)
          var compact = raw.replace(/\s+/g, '')
          // ===== 2026-12-03 出处预检（用户原话「按你的判断做，先查 sourceUrl 字段在不在」）=====
          //   读数定罪：页脚「上次跳转 1.95s · 不在本会话」——这 1.95s 全花在"先让宿主一页页翻、
          //   翻到 settled 才发现原文不在这个会话"（:3468 那条判定本身是对的，只是**晚到了 1.95 秒**）。
          //   条目出生时就存了出处 sourceUrl（写入 :7217 / 保存 :7450），所以进门先比一次：
          //   出处对不上 + 已挂载的行里也扫不到这段原文 ⇒ 当场给结论，**不发加载**。
          //   拿不准的一律放行老路（预检只会在"两样都不成立"时才截胡），不会比改前差。
          try {
            var _pL = markerListFor(); var _pSrc = ''
            for (var _pi = 0; _pi < _pL.length; _pi++) {
              var _pv = String((_pL[_pi] && _pL[_pi].text) || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
              if (_pv === '' || (_pv !== raw && _pv.indexOf(raw) === -1 && raw.indexOf(_pv) === -1)) continue
              _pSrc = String((_pL[_pi] && _pL[_pi].sourceUrl) || ''); break
            }
            if (_pSrc.length > 8) {
              var _mounted = document.querySelectorAll('[data-textpreview-url]'); var _onThis = false
              for (var _mi = 0; _mi < _mounted.length; _mi++) {
                if ((_mounted[_mi].getAttribute('data-textpreview-url') || '') === _pSrc) { _onThis = true; break }
              }
              if (_onThis === false) {
                var _rowsP = assistantRows(); var _textHere = false
                for (var _ri = 0; _ri < _rowsP.length; _ri++) {
                  var _rtc = String(_rowsP[_ri].textContent || '')
                  if (_rtc.indexOf(raw) !== -1 || _rtc.replace(/\s+/g, ' ').indexOf(needle) !== -1 ||
                    (compact.length >= 6 && _rtc.replace(/\s+/g, '').indexOf(compact) !== -1)) { _textHere = true; break }
                }
                if (_textHere === false) {
                  console.log('[annotation跳转] 出处预检：条目出处=' + _pSrc.slice(0, 70) + ' 没挂在当前页，且已挂载行扫不到原文 → 不加载，当场收手')
                  try { jumpStatSet({ ok: false, how: '出处不符·未加载', ms: Math.round(((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - _jt0) }) } catch (_) { /* ignore */ }
                  try { progEnd('没在这个会话里找到这条原文——它可能来自另一个对话', 6000) } catch (_) { /* ignore */ }
                  return false
                }
              }
            }
          } catch (_pre) { console.log('[annotation跳转] 出处预检抛错→走老路：' + (_pre && _pre.message)) }
          // 2026-11-28「没有达到瞬间到达」实测：逐行全文匹配最坏只要 8ms（60 行/48 万字），
          //   它不是那 2~3 秒；慢的是目标没挂载时只能进爬升循环干等宿主挂行。
          //   批注存盘时带了消息身份证 seqKey，宿主 DOM 上就有 [data-chat-anchor-key]/
          //   [data-focus-anchor-key]（与 locateQuote :936/:939 同一套锚点），但跳转一直没用过。
          //   现在先按身份证直达：一次 querySelector 命中就当场滚过去，命不中再走原来的文本兜底。
          var directRow = null
          // 2026-11-30 A方案：把身份证 seqKey 带出循环，目标没挂载时喂给官方翻页把手
          var annSk = ''
          try {
            var dl0 = markerListFor()
            for (var di = 0; di < dl0.length; di++) {
              var dv = String((dl0[di] && dl0[di].text) || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
              if (dv === '' || (dv !== raw && dv.indexOf(raw) === -1 && raw.indexOf(dv) === -1)) continue
              var sk0 = String((dl0[di] && dl0[di].seqKey) || '')
              if (sk0 === '') continue
              if (annSk === '') annSk = sk0
              var hit0 = null
              try { hit0 = document.querySelector('[data-chat-anchor-key="' + sk0 + '"]') } catch (_) { hit0 = null }
              if (hit0 === null) { try { hit0 = document.querySelector('[data-focus-anchor-key="' + sk0 + '"]') } catch (_2) { hit0 = null } }
              // 2026-11-30 定罪诊断（用户读数「画的位置对(0756)、跳过去错(0825)」＝画走文本匹配、
              // 跳走存盘身份证，两者只在"身份证本身存错了行"时才会一个对一个错）：把每条候选的
              // 身份证、是否命中、行类型、行长度 vs 原文长度原样念出来。
              try {
                var _dkind = '', _dlen = -1
                if (hit0 !== null && hit0.isConnected) {
                  _dkind = String(hit0.getAttribute('data-chat-flow-kind') || hit0.getAttribute('data-focus-anchor-kind') || '?')
                  _dlen = String(hit0.textContent || '').replace(/\s+/g, '').length
                }
                console.log('[跳转锚] 条目#' + (di + 1) + ' sk=' + sk0 + ' 命中=' + (hit0 !== null && hit0.isConnected) + (hit0 !== null && hit0.isConnected ? (' kind=' + _dkind + ' 行长度=' + _dlen) : '') + ' 原文长度=' + compact.length)
              } catch (_) { /* ignore */ }
              // 2026-11-30 09:26 根治刀（用户原话「你得想办法解决，不能一直卡着」）：
              //   定罪读数＝存盘身份证是旧格式 `14:assistant-step15:1`，宿主换代后真实数据块是
              //   `14:input-message<uuid>` / `14:assistant-step<uuid>` —— **冒号前的序号两边一致**。
              //   精确查不到就按序号找数据块：同 seq 的锚里，优先 input-message（用户原话块），
              //   再取含原文的最短行；命中当场把存盘身份证自愈成新 key（下次直接精确命中·秒到）。
              if (hit0 === null || !hit0.isConnected) {
                try {
                  var _sqm = /^(\d+):/.exec(sk0)
                  if (_sqm !== null) {
                    // 2026-12-01 22:29 刀C3（用户「跳转的话，在长文里面还是很卡」）：自愈扫描原来**只查
                    //   [data-chat-anchor-key]**，宿主挂在 [data-focus-anchor-key] 上的数据块一律扫不到 →
                    //   自愈空手＝当场掉回那条要等宿主一页页翻的慢链。探针实测（_probe_jumpcost.py，
                    //   800/2000 行夹具）：两种锚都查的写法命中目标，旧写法两轮都空手。
                    //   顺带把"全量扫会不会卡"这条排除掉：实测 2000 行整轮 0.2 ms（文本匹配被 seq: 前缀
                    //   过滤挡在前面，真正跑归一化的只有同序号那几行），所以这里不改匹配逻辑，只补锚种类。
                    var _alls = document.querySelectorAll('[data-chat-anchor-key],[data-focus-anchor-key]')
                    var _candKey = '', _candLen = 0, _candInp = -1
                    for (var _si = 0; _si < _alls.length; _si++) {
                      var _ak = String(_alls[_si].getAttribute('data-chat-anchor-key') || _alls[_si].getAttribute('data-focus-anchor-key') || '')
                      // 【刀·2026-12-24 复合键也进自愈】实时读数（本机调试探针，本会话 3 条 missN=3）实证：
                      //   宿主这个属性有两套写法（实证注释 @L2346）——纯串 "14:assistant-step7:4"，
                      //   和复合串 '["14:…",…]' / 'group:["process","13:input-…",null]'。
                      //   上一行按「必须以序号开头」过滤 ⇒ 复合串开头是 [ 或 group: ＝**永远被 continue 掉**，
                      //   自愈空手、当场落回慢链＝你看到的「待激活点了没反应」。这里把复合串拆成候选键一起过前缀；
                      //   拆不动照旧用原串（fail-open）。关：localStorage.dshap.akeyNorm='off'
                      var _aks = [_ak], _amk = _ak
                      if ((_ak.charCodeAt(0) === 91 || _ak.indexOf('group:') === 0) && String(localStorage.getItem('dshap.akeyNorm') || '') !== 'off') {
                        try {
                          var _ao = JSON.parse(_ak.indexOf('group:') === 0 ? _ak.slice(6) : _ak)
                          if (_ao && typeof _ao.length === 'number' && _ao.length > 0) {
                            _aks = []
                            for (var _aq = 0; _aq < _ao.length; _aq++) { if (typeof _ao[_aq] === 'string') _aks.push(_ao[_aq]) }
                          }
                        } catch (_ae) { /* 拆不动就用原串 */ }
                      }
                      var _apfx = false
                      for (var _ap = 0; _ap < _aks.length; _ap++) {
                        if (_aks[_ap].indexOf(_sqm[1] + ':') === 0) { _apfx = true; _amk = _aks[_ap]; break }
                      }
                      if (_apfx === false) continue
                      var _atc = String(_alls[_si].textContent || '')
                      var _ahit = _atc.indexOf(raw) !== -1 || _atc.replace(/\s+/g, ' ').indexOf(needle) !== -1 ||
                        (compact.length >= 4 && _atc.replace(/\s+/g, '').indexOf(compact) !== -1)
                      if (!_ahit) continue
                      var _ainp = _ak.indexOf(':input-message') !== -1 ? 0 : 1
                      var _al = _atc.replace(/\s+/g, '').length
                      if (_candKey === '' || _ainp < _candInp || (_ainp === _candInp && _al < _candLen)) {
                        _candKey = _amk; _candLen = _al; _candInp = _ainp; hit0 = _alls[_si]
                      }
                    }
                    if (_candKey !== '') {
                      console.log('[跳转锚自愈] 条目#' + (di + 1) + ' 旧sk=' + sk0 + ' → 真实数据块=' + _candKey + ' 行长度=' + _candLen)
                      try { dl0[di].seqKey = _candKey } catch (_w) { /* ignore */ }
                      // 2026-11-30 根治「每次跳都要重新自愈」：修好的身份证当场落盘，
                      //   下次 jumpTo 直接精确命中＝秒到；落盘失败也不影响本次跳转。
                      try { persistRestored() } catch (_pw) { /* ignore */ }
                    }
                  }
                } catch (_3) { /* ignore */ }
              }
              if (hit0 !== null && hit0.isConnected) {
                try { window.__dshAnnJumpHint = { row: hit0, text: raw, ts: Date.now() } } catch (_) { /* ignore */ }
                directRow = hit0
                break
              }
            }
          } catch (_) { /* 反查失败不影响原来的文本兜底 */ }
          // 【刀·2026-12-24 点了才催搬页】探针实证（本会话 missN=3：视野停在第84轮、标注在第7/20轮）：
          //   目标行**压根没挂载**，而悬停预取(@L9405)只在鼠标划过那一瞬间发一次——点得快就没等到，
          //   窄口扫空 ⇒ 当场 return false＝你看到的「点了没反应」。现在补这一环：拿锚身份证的轮次号
          //   调宿主窄口 __dshapLoadThrough 催一次（同目标 6s 内不重撞），本次照旧返回失败；
          //   宿主把那一页搬进来后，下一拍(120ms 重调)自愈即可精确命中。
          //   非阻塞＝只发起绝不等；桥不在／解析不出／宿主报错一律原样走老路（fail-open）。
          try {
            if (directRow === null && annSk !== '' && typeof window.__dshapLoadThrough === 'function') {
              // 【刀·2026-12-24 修上一刀的错口径】探针读数 jt=skipSeq=5：插件用 annResolveAnchor(@L4724)
              //   把第1条标注的真 seq 解析成 **5**；而我上一刀传的是 seqKey 冒号前的数＝**块号13**
              //   （@L4721 注释早已写明「冒号前是块号不是seq」）⇒ 催错了页，宿主搬来的不是那一轮。
              //   现改用同一把钥匙 annResolveAnchor().seq，查不到才退回旧写法（fail-open）。
              var _pt = 0
              // 【刀·2026-12-24 第一优先改成问正文缓存（用户原话「这个的位置找不到」+「好，按这个改」）】
              //   读数实证(21:23)：anchorMiss|n=115|seqRange=-1--1 ⇒ DOM 轮次表 115 行里**一个有效 seq 都没有**，
              //   annResolveAnchor 天生查不到 ⇒ skipSeq=0＝跳到开头。而正文缓存 __dshapTextCache.find()
              //   返回的就是 {seq, at}＝真轮次号（徽标能消就是它命中证的）。所以先问它，问到直接用；
              //   问不到才退回轮次表、再退回旧的「冒号前块号」写法＝三层 fail-open，行为只会多不会少。
              try {
                var _tcj = window.__dshapTextCache
                if (_tcj && typeof _tcj.find === 'function') {
                  var _fj = _tcj.find(raw)
                  if (_fj !== null && _fj !== undefined && _fj.seq > 0) {
                    _pt = _fj.seq
                    try { dshapJT('cacheSeq=' + _pt + '|at=' + _fj.at) } catch (_jc) { /* ignore */ }
                  }
                }
              } catch (_cjE) { /* 缓存不在/报错＝原样走老路 */ }
              if (!(_pt > 0)) { try { var _rq = annResolveAnchor(annSk); if (_rq !== null && _rq.seq > 0) _pt = _rq.seq } catch (_rqE) { _pt = 0 } }
              if (!(_pt > 0)) { var _pm = /^(\d+):/.exec(annSk); if (_pm !== null) _pt = parseInt(_pm[1], 10) }
              if (_pt > 0) {
                if (_pt > 0 && !(window.__dshapClickWarm && window.__dshapClickWarm.tgt === _pt && Date.now() - window.__dshapClickWarm.at < 6000)) {
                  window.__dshapClickWarm = { tgt: _pt, at: Date.now() }
                  // 【刀·2026-12-24 打卡】上一刀这段没有任何 jt 打卡 ⇒ 探针里看不见它跑没跑、目标第几轮，
                  //   只能从传参错误反推（被否一次）。现打两拍：催=发起了，sk=用的真seq；再落一份
                  //   window.__dshapLastWarm 供探针回读。
                  try { dshapJT('warm=' + _pt) } catch (_jw) { /* ignore */ }
                  try { window.__dshapLastWarm = { tgt: _pt, at: Date.now(), sk: annSk } } catch (_lw) { /* ignore */ }
                  console.log('[跳转催搬页] 目标第 ' + _pt + ' 轮未挂载 → 调宿主 loadThrough（6s内不重撞）')
                  var _pp = window.__dshapLoadThrough(_pt)
                  if (_pp !== null && _pp !== undefined && typeof _pp.catch === 'function') _pp.catch(function () { /* ignore */ })
                }
              }
            }
          } catch (_plE) { /* 催搬页失败不影响原来的文本兜底 */ }
          // 2026-11-28 场景矩阵实测（_annot_matrix_probe.txt）：身份证直达命中后我自己
          //   scrollIntoView + return true，可那时 pinRow 还没赋值（它在下面文本命中分支里才定义），
          //   等于只滚了一下没钉住 —— 宿主粘性置底下一帧就把视图拽回底部，
          //   「未挂载·差1页」9 秒都到不了位；关掉粘性置底同一场景只要 1018ms。
          //   现在把命中的行交给下面那条「滚动＋钉位」分支统一处理，不再自己收口。
          var rows = directRow !== null ? [directRow] : candidateRows()
          // 2026-11-30 用户读数「#1 整页=Y 行内=N」＋原话「红色框里 1 点不过去」：原文就挂在页面上，
          //   只是不在 assistant 行里（批注圈的是用户气泡/工具行）→ assistant 集合扫空时回退全部
          //   [data-chat-flow-kind] 行；沿用 v1.3.6 纪律：**全页唯一命中才跳**，多处命中宁可不跳。
          // 2026-11-30 用户读数「还是跳错」×2 ＋原话「或者叫数据块这种东西」「别量了直接改」：
          //   真因＝原文在页面上出现多次（他的独立短消息 + 我引用它的那条长回复），主路径
          //   按行序先撞上哪条钉哪条。停手不再赌文字匹配顺序，改立**最短命中行**规则：
          //   批注的原文是一条独立消息时，它所在的行必然是所有含这段文字的行里最短的。
          //   锚身份证仍最优先（上面 directRow）；这里只在锚落空时接管，且扫全部流式行
          //   （assistant 集合命中也不许提前收兵——短消息行是 user 行，不在 assistant 集合里）。
          if (directRow === null) {
            try {
              var _hitIn = function (el) {
                var tcx = String(el.textContent || '')
                if (tcx.indexOf(raw) !== -1) return true
                if (tcx.replace(/\s+/g, ' ').indexOf(needle) !== -1) return true
                return compact.length >= 4 && tcx.replace(/\s+/g, '').indexOf(compact) !== -1
              }
              // 2026-11-30 09:17 用户截图定罪：最短命中行规则从未打印 —— 用户消息行挂的是
              //   [data-chat-anchor-key]（取证读数 13:input-message…×1198），不在 flow-kind 集合里，
              //   候选集从一开始就没有目标行。改扫锚键属性＝用户说的"数据块"全集。
              var _wide = document.querySelectorAll('[data-chat-anchor-key],[data-chat-flow-kind]')
              var _best = null, _bestLen = 0
              // 2026-11-30 用户读数「彻底点不动了」：上一刀全页 1474 行无时限扫描，
              //   翻页链每 120ms 重调 → 主线程被扫死。装 40ms 硬预算：超时就用已扫到的
              //   最短命中行（行序从前，短消息一般先遇到），一行都不许超。
              var _scanT0 = Date.now()
              for (var _xi = 0; _xi < _wide.length; _xi++) {
                if (!_hitIn(_wide[_xi])) {
                  if (LOCATE_BUDGET.until !== 0 && Date.now() > LOCATE_BUDGET.until) break
                  if (Date.now() - _scanT0 > 40) break
                  continue
                }
                var _wl = String(_wide[_xi].textContent || '').replace(/\s+/g, '').length
                if (_best === null || _wl < _bestLen) { _best = _wide[_xi]; _bestLen = _wl }
                if (Date.now() - _scanT0 > 40) break
              }
              if (_best !== null) {
                console.log('[annotation跳转] 最短命中行规则：行长度=' + _bestLen + '（候选全页扫，跳过文字顺序）')
                try { window.__dshAnnJumpHint = { row: _best, text: raw, ts: Date.now() } } catch (_) { /* ignore */ }
                rows = [_best]
              }
            } catch (_) { /* ignore */ }
          }
          for (var i = 0; i < rows.length; i++) {
            var row = rows[i]
            var tc = String(row.textContent || '')
            var hit = directRow !== null || tc.indexOf(raw) !== -1 || tc.replace(/\s+/g, ' ').indexOf(needle) !== -1
            if (!hit && compact.length >= 4) hit = tc.replace(/\s+/g, '').indexOf(compact) !== -1
            if (hit) {
              // 2026-11-28 用户读数「你点哪 他会跳到标记的地方然后回到最后最下面」：
              //   宿主有"跟随最新消息"的粘性滚动，我们滚完之后它一刷新就把视图拽回底部。
              //   锁位窗：① 先给容器发一次滚轮事件（宿主的贴底逻辑普遍按"用户在往上翻"
              //   放弃跟随）；② 记下到位那一刻的 scrollTop，1.2 秒内分几拍检查，
              //   被拉走就按回去；③ 期间若用户自己滚/触屏/按键，立刻收手不抢方向盘。
              var scrollAncestor = function (el) {
                // 2026-11-29 第4项：这里每层都调 getComputedStyle（强制样式重算），
                // 而 pinRow 与下面的 onScroll 每次触发都从头再走一遍 → 同一条链反复算。
                // 同一行的滚动容器不会变，按元素缓存；元素断开连接就自动作废（WeakMap）。
                if (_scCache === null) { try { _scCache = new WeakMap() } catch (_) { _scCache = null } }
                if (_scCache !== null) { try { var _cached = _scCache.get(el); if (_cached && _cached.isConnected) return _cached } catch (_) { /* ignore */ } }
                var p = el ? el.parentElement : null
                while (p !== null && p !== document.body) {
                  if (p.scrollHeight - p.clientHeight > 40) {
                    var oy = ''
                    try { oy = window.getComputedStyle(p).overflowY } catch (_) { oy = '' }
                    if (oy === 'auto' || oy === 'scroll') {
                      // 2026-11-29 第4项第三刀判定器读数 C2：原来只有走兜底 _fb 时才 set 缓存，
                      // **命中路径直接 return p** ⇒ WeakMap 里永远没这条，同一行每次从头重算样式。
                      // 命中也写缓存：同一元素第二次直接返回，getComputedStyle 不再重复触发。
                      if (_scCache !== null) { try { _scCache.set(el, p) } catch (_) { /* ignore */ } }
                      return p
                    }
                  }
                  p = p.parentElement
                }
                var _fb = null
                try { _fb = document.querySelector('[data-conversation-scroll]') } catch (_) { _fb = null }
                if (_scCache !== null && _fb) { try { _scCache.set(el, _fb) } catch (_) { /* ignore */ } }
                return _fb
              }
              var pinRow = function (el) {
                var sc = scrollAncestor(el)
                if (sc === null) return
                var want = sc.scrollTop
                var t0 = Date.now()
                var until = t0 + 2600
                var beats = [50, 120, 260, 520, 900, 1300, 1800, 2300, 2600]
                var bi = 0
                var released = false
                var release = function () { released = true }
                // 2026-11-28 加强（用户原话「点哪他会跳到标记的地方然后回到最后最下面」，
                // 上一版只按 6 个时间点纠偏、1.2 秒就收手，宿主稍晚一点置底就没拦住）：
                //   ① 窗口拉到 2.6 秒；② 挂 scroll 监听，宿主一拽**当场**按回去，不等下一个节拍。
                var onScroll = function () {
                  if (released || !el.isConnected) return
                  if (Date.now() >= until) return
                  if (Math.abs(sc.scrollTop - want) <= 8) return
                  var r = el.getBoundingClientRect()
                  if (r.bottom < 0 || r.top > window.innerHeight) sc.scrollTop = want
                }
                try {
                  document.addEventListener('wheel', release, { passive: true })
                  document.addEventListener('touchstart', release, { passive: true })
                  document.addEventListener('keydown', release)
                  sc.addEventListener('scroll', onScroll, { passive: true })
                } catch (_) { /* ignore */ }
                try {
                  if (typeof WheelEvent === 'function') {
                    sc.dispatchEvent(new WheelEvent('wheel', { deltaY: -1, bubbles: true, cancelable: true }))
                  }
                } catch (_) { /* ignore */ }
                var beat = function () {
                  if (released) return
                  if (!el.isConnected) return
                  var now = Date.now()
                  // 只在我们**没有**主动滚动的时刻纠偏；目标行仍应在视口内才按回去，
                  // 否则（比如宿主又挂了新行把内容顶长）就随它去，不做无意义的对抗。
                  if (Math.abs(sc.scrollTop - want) > 8 && now < until) {
                    var r = el.getBoundingClientRect()
                    if (r.bottom < 0 || r.top > window.innerHeight) sc.scrollTop = want
                  }
                  if (now >= until || bi >= beats.length) {
                    try {
                      document.removeEventListener('wheel', release)
                      document.removeEventListener('touchstart', release)
                      document.removeEventListener('keydown', release)
                      sc.removeEventListener('scroll', onScroll)
                    } catch (_) { /* ignore */ }
                    return
                  }
                  var target = beats[bi] - (now - t0)
                  bi++
                  setTimeout(beat, target > 0 ? target : 16)
                }
                setTimeout(beat, 50)
              }
              // 2026-11-27 用户原话「你应该先给他找到那个位置，然后再去做标注动作」：
              //   跳转在这里已经**知道是哪一行**了，旧版只滚过去就把行丢掉，画色块时又从头
              //   按锚点找一遍 → 锚点对不上就画不出（3、4 的症状）。现在把命中的行 + 比对用的
              //   原文挂在 window 上，绘制层定位失败时直接拿这一行来定位 = 真正的"先到位再标注"。
              try { window.__dshAnnJumpHint = { row: row, text: raw, ts: Date.now() } } catch (_) { /* ignore */ }
              // 2026-11-27 用户读数「最好不要有延时」：smooth 动画本身要等 ~300ms 才算到位
              //   → 大纲点击这条路改成瞬时到位，配合下面的同步重画 = 点下去同一帧就有标记。
              try { row.scrollIntoView({ block: 'center', behavior: 'auto' }) } catch (_) { try { row.scrollIntoView() } catch (e2) { /* ignore */ } }
              // 锁位窗必须在**滚完之后**才记位置（放在滚动前会记到滚之前的旧位置）。
              try { pinRow(row) } catch (_) { /* ignore */ }
              // 2026-11-28 用户读数「到地方后，要过一会才会显对应得色彩」：这条路只滚不画，
              //   上色全交给 repaintMarkers（下一帧 rAF + 250ms 兜底）→ 肉眼看得见延时。
              //   与全页兜底路 :2288 同一套姿势：滚完当场同步画一次，repaintMarkers 仍留作补帧。
              var _jtNow = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
              try {
                window.__dshAnnJumpMs.find = Math.round(_jtNow - _jt0)
                // 2026-12-02 绘制提速（用户读数 绘制=6000~7000ms，病=renderMarkers(true)→buildMarkers 同步扫全页
                //   上万 DOM 节点）。落点只需看到**你点的那一条**：先用 renderMarkersJump() 只画目标行（O(1)，
                //   与全量重建同一编号/摆位口径），整页其余标记推到下一帧空闲补齐 → 跳转合计不再含全页扫描。
                try { renderMarkersJump() } catch (_) { /* 单条补画失败不影响跳转本身 */ }
                var _jtNow2 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
                window.__dshAnnJumpMs.scroll = Math.round(_jtNow2 - _jtNow)
                window.__dshAnnJumpMs.total = Math.round(_jtNow2 - _jt0)
                console.log('[跳转计时] 定位=' + window.__dshAnnJumpMs.find + 'ms 滚动+钉位=即时 绘制=' + window.__dshAnnJumpMs.scroll + 'ms 合计=' + window.__dshAnnJumpMs.total + 'ms')
                try {
                  // [第六十四刀·跳转后不再立刻重画] 这里原来是 markersSig = null; renderMarkers()，
                  // 置空签名会把脏检查废掉 ⇒ 跳转到 1 万行外必然后紧跟一轮全量重建。
                  // 按「一点点打开」：跳转当口只记一个时刻给尺子用，重画交给滚动路径自己的 90ms 节流 + 脏检查。
                  try { window.__dshapLastJump = Date.now() } catch (_e2) { /* ignore */ }
                } catch (_) { /* ignore */ }
              } catch (_tm) {
                try { window.__dshapLastJump = Date.now(); if (typeof queueBuildMarkers === 'function') queueBuildMarkers() } catch (_) { /* ignore */ }
              }
              return true
            }
          }
          // 2026-11-28 兜底（用户实测「行数=91，四条全部 整页=Y 行内=N」：正文不在任何
          // data-chat-flow-kind 节点里，上面按行循环必然全空 → 点了没反应）。
          // 全页文本节点扫到唯一命中，就拿它回推的消息块当目标滚过去 + 挂 jumpHint，
          // 让绘制层直接用这一行定位（与上面命中分支同一套后续动作）。
          try {
            var gh = globalTextHit(raw)
            if (gh !== null) {
              var gRow = gh.row
              try { window.__dshAnnJumpHint = { row: gRow, text: raw, ts: Date.now() } } catch (_) { /* ignore */ }
              try {
                var gr = gh.range.getBoundingClientRect ? gh.range.getBoundingClientRect() : null
                if (gr !== null && (gr.height > 0 || gr.width > 0)) {
                  var gs = scrollAncestor(gRow)
                  if (gs !== null) gs.scrollTop += (gr.top - window.innerHeight / 2)
                  else gRow.scrollIntoView({ block: 'center', behavior: 'auto' })
                } else {
                  gRow.scrollIntoView({ block: 'center', behavior: 'auto' })
                }
              } catch (_) { try { gRow.scrollIntoView() } catch (e3) { /* ignore */ } }
              try { pinRow(gRow) } catch (_) { /* ignore */ }
              var _jtNow = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
              try {
                window.__dshAnnJumpMs.find = Math.round(_jtNow - _jt0)
                // 2026-12-02 绘制提速（用户读数 绘制=6000~7000ms，病=renderMarkers(true)→buildMarkers 同步扫全页
                //   上万 DOM 节点）。落点只需看到**你点的那一条**：先用 renderMarkersJump() 只画目标行（O(1)，
                //   与全量重建同一编号/摆位口径），整页其余标记推到下一帧空闲补齐 → 跳转合计不再含全页扫描。
                try { renderMarkersJump() } catch (_) { /* 单条补画失败不影响跳转本身 */ }
                var _jtNow2 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
                window.__dshAnnJumpMs.scroll = Math.round(_jtNow2 - _jtNow)
                window.__dshAnnJumpMs.total = Math.round(_jtNow2 - _jt0)
                console.log('[跳转计时] 定位=' + window.__dshAnnJumpMs.find + 'ms 滚动+钉位=即时 绘制=' + window.__dshAnnJumpMs.scroll + 'ms 合计=' + window.__dshAnnJumpMs.total + 'ms')
                try {
                  // [第六十四刀·跳转后不再立刻重画] 这里原来是 markersSig = null; renderMarkers()，
                  // 置空签名会把脏检查废掉 ⇒ 跳转到 1 万行外必然后紧跟一轮全量重建。
                  // 按「一点点打开」：跳转当口只记一个时刻给尺子用，重画交给滚动路径自己的 90ms 节流 + 脏检查。
                  try { window.__dshapLastJump = Date.now() } catch (_e2) { /* ignore */ }
                } catch (_) { /* ignore */ }
              } catch (_tm) {
                try { window.__dshapLastJump = Date.now(); if (typeof queueBuildMarkers === 'function') queueBuildMarkers() } catch (_) { /* ignore */ }
              }
              return true
            }
          } catch (_) { /* ignore */ }
          // 2026-11-28 用户原话「最顶上 显示更早 然后点就会加载更多」「你要去点这个呀」：
          //   上面按行找 + 全页扫都落空，最常见的原因就是那条更早的消息**还没挂进 DOM**
          //   （宿主是虚拟滚动，视口外的不渲染）。旧版这里直接 return false = 点了没反应。
          //   现在改成：先点顶部那个「加载更多/更早」按钮，等它把消息挂出来，再自己重试一次。
          //   2026-11-28 用户原话「别让我一直点，不过感觉一次激活会不会很卡？」→ 不做全量激活
          //   （宿主虚拟滚动，全拉进内存也只渲染视口附近几十行，白卡）。改成**按需翻页到命中即停**：
          //   盘上取证宿主每页最少 200 条（loadThrough 注释），所以最多 40 页 ≈ 8000 条封顶，
          //   命中立刻停手并清零；页面不再变多（到底了）也停，不空转。
          // 2026-11-30 A方案（用户拍板）：宿主自带官方跳转原语 navigateToTurn→loadThrough(seq)
          //   ——循环翻页直到窗口覆盖目标 seq，每页最少 200 条，一次调用顶原来几十次点按钮。
          //   把手藏在 React 闭包里，用 fiber 探测拿；拿不到/失败＝零影响，退回下面的快速翻页链。
          try {
            // 2026-11-30 诊断：A方案分支没进＝annSk 空？把每条的身份证念出来一次
            try {
              var dbgNav0 = markerListFor().map(function (v) { return String((v && v.seqKey) || '无') }).join(',')
              console.log('[annotation跳转] annSk=', annSk === '' ? '(空)' : annSk, ' 各条目seqKey=', dbgNav0)
            } catch (_dn) { /* ignore */ }
            if (annSk !== '' && hostNavJump(annSk, text, color)) return true
          } catch (_) { /* ignore */ }
          // ===== 【第六刀·2026-12-04 用你的控制台读数定罪】=====
          //   读数：`[跳转锚] 条目#8 …命中=true kind=assistant-step 行长度=319 原文长度=125`
          //   —— **这一条所在的行已经在页面上**，但原文在折叠的工具块里，DOM 文字里没有这段，
          //   所以 jumpTo 永远匹配不到。旧版接着走下面的自动翻页链：每 120ms 重试一次 jumpTo
          //   （每次打 N 行 `[跳转锚]`）、最多点 40 次「加载更早」，静默 2400ms 才收手，最后报
          //   「翻完整个会话没找到这段原文」（你截图那条红字）。白烧 2.4 秒 + 刷屏 + 宿主被推到
          //   seq 越界刷 404。现在：身份证命中的行就在页上 ⇒ 当场落在这一行（滚进视口 + 留跳转
          //   提示给绘制链 + 重画色块），一行都不翻。真不在页上的条目照旧走下面的翻页链。
          if (annSk !== '') {
            var _orow = null
            try { _orow = document.querySelector('[data-chat-anchor-key="' + annSk + '"]') } catch (_o1) { _orow = null }
            if (_orow === null) { try { _orow = document.querySelector('[data-focus-anchor-key="' + annSk + '"]') } catch (_o2) { _orow = null } }
            if (_orow !== null && _orow.isConnected) {
              try { window.__dshAnnJumpHint = { row: _orow, text: String(raw || ''), ts: Date.now() } } catch (_o3) { /* ignore */ }
              try { _orow.scrollIntoView({ block: 'center' }) } catch (_o4) { try { _orow.scrollIntoView() } catch (_o5) { /* ignore */ } }
              try { repaintMarkers() } catch (_o6) { /* ignore */ }
              try { window.__dshapAnchorLand = (window.__dshapAnchorLand | 0) + 1 } catch (_o7) { /* ignore */ }
              console.log('[annotation跳转] 原文在折叠块里（行已在页上）→ 直接落在该条所在消息，不翻页')
              return true
            }
          }
          // 【第六十七刀·翻页之前的最后一道】用户原话「他不是本来就在那个地方吗，你不是只打开吗」。
          //   走到这里＝助手行里没找到。先在所有消息行（含用户行）里找一次，命中就当场滚过去，
          //   **不翻页**（翻页会让宿主把上万行重新挂一遍，实测 clickLog rows 从 106 涨到 11040）。
          try {
            var _anyR = locateAnyRow(text)
            if (_anyR !== null) {
              var _anyRow = null
              try {
                var _anyN = _anyR.startContainer
                var _anyEl = (_anyN && _anyN.nodeType === 3) ? _anyN.parentElement : _anyN
                _anyRow = (_anyEl && _anyEl.closest) ? _anyEl.closest('[data-chat-flow-kind]') : null
              } catch (_a0) { _anyRow = null }
              try { window.__dshAnnJumpHint = { row: _anyRow, text: String(raw || ''), ts: Date.now() } } catch (_a1) { /* ignore */ }
              try { if (_anyRow !== null) _anyRow.scrollIntoView({ block: 'center', behavior: 'auto' }) } catch (_a2) { /* ignore */ }
              try { repaintMarkers() } catch (_a3) { /* ignore */ }
              try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: '任意行(含用户行)', ts: Date.now() })) } catch (_a4) { /* ignore */ }
              console.log('[annotation跳转] 原文在用户行/任意行里 → 直接到，不翻页')
              return true
            }
          } catch (_a5) { /* ignore */ }
          try {
            var tries = 0
            try { tries = Number(window.__dshAnnLoadMoreTries || 0) } catch (e0) { tries = 0 }
            var beforeN = 0
            // 2026-11-28 用户读数「重启过后现在点都不带动了」：原来用 body.innerText.length
            //   当尺子——在几千条消息的页面上读一次要把整页文本重拼＋强制排版，循环里每层读
            //   两次最多 40 层＝直接把主线程压死。换成数行的个数（宿主自己的行标记）。
            try { beforeN = document.querySelectorAll('[data-chat-flow-kind]').length } catch (e1) { beforeN = 0 }
            // 2026-11-30 09:32 定罪「翻到最早」是**早退误判**：虚拟化挂更早行的同时会卸载较新行，
            //   总行数可能纹丝不动 → 旧尺子把"翻页成功"当成"到底了"。加第二把尺子：
            //   DOM 里第一个（最老的）锚键——真翻了它必然变成更老的编号。
            var _firstK0 = ''
            try { var _fe0 = document.querySelector('[data-chat-anchor-key]'); if (_fe0 !== null) _firstK0 = String(_fe0.getAttribute('data-chat-anchor-key')) } catch (e1b) { _firstK0 = '' }
            // ===== 【第六十六刀·跳转翻页限时】2026-12-06 =====
            //   用户原话：「从A跳到B，两三秒我能理解，现在跳过去他妈几十秒」。
            //   这条链的上限是 **40 次「加载更早」× 每页最长等 12 秒**，且每翻一页宿主都要重排整篇
            //   （历史实测 10,584 行 / 24 万节点）—— 这就是几十秒动不了的来源。
            //   现在：同一次跳转最多花 3000ms（`dshap.jumplimit` 可调），到点或你一开始打字就停止翻页，
            //   后面原有收手逻辑照走（功能不删，只是不再无限翻）。
            try {
              var _jt0 = window.__dshAnnJumpT0 || 0
              if (!_jt0 || tries === 0) { _jt0 = Date.now(); window.__dshAnnJumpT0 = _jt0 }
              var _jl2 = 3000
              try { var _lv2 = parseInt(localStorage.getItem('dshap.jumplimit') || '', 10); if (_lv2 > 0) _jl2 = _lv2 } catch (_jz0) { /* ignore */ }
              var _jOver = (Date.now() - _jt0) > _jl2
              var _jKey = window.__dshapKeyAt && (Date.now() - window.__dshapKeyAt) < 1200
              if (_jOver || _jKey) {
                try { progBar(_jKey ? '⏳ 你在打字，跳转先停下' : '⏳ 太远了，先停在这里——界面已还给你，可以打字') } catch (_jz1) { /* ignore */ }
                try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: _jKey ? '你在打字' : '限时到点(翻页链)', ms: Date.now() - _jt0, pages: tries, ts: Date.now() })) } catch (_jz2) { /* ignore */ }
              }
            } catch (_jz3) { _jOver = false; _jKey = false }
            if (!(_jOver || _jKey) && tries < 40 && clickLoadOlder()) {
              window.__dshAnnLoadMoreTries = tries + 1
              // 判定器抓到的 bug（_probe_paging.py 两个用例都 FAIL）：jumpTo 返回 true 有
              //   两种意思——「真跳到位」和「我又发起了一次翻页」。旧版把后者当成功，
              //   闸门被错清零 → 40 次上限失效 + 「到底收手」那段永远走不到（实测点满 6 次）。
              //   现在翻页前盖一个章，回来只认「章没变的 true」才算真到位。
              var stamp = Date.now()
              try { window.__dshAnnPagingAt = stamp } catch (e4) { /* ignore */ }
              console.log('[annotation跳转] 目标不在页面里 → 自动翻页第', tries + 1, '次')
              // 2026-11-30 用户原话「等待的过程最好有个进度条提示一下」＋快照索引：
              //   翻之前把当前页锚键顺手抄进快照（下次判定/秒到就靠它），屏幕顶部亮进度条。
              try { idxHarvest(400) } catch (_) { /* ignore */ }
              progBar('⏳ 加载更早消息…第 ' + (tries + 1) + ' 页')
              // 2026-11-30 用户原话「搜索这句话实际上是很快的，只不过过去的时候打开过多的上下文……一定要做到秒到」：
              //   原来每页固定干等 1000ms（宿主 fetch 实测只要 ~100–300ms），目标在 N 页外就白等 N 秒，
              //   几千条的长会话点一次像卡死 → 被当成失效。改成**行数轮询**：每 120ms 看一次
              //   [data-chat-flow-kind] 行数，宿主一挂完本页（行数变多）当场重试 jumpTo；
              //   连续 2400ms 行数不动＝到底/fetch 失败，按原逻辑收手清零。stamp 闸门原样保留。
              var _pgT0 = Date.now()
              function pagingPoll() {
                try {
                  // 【第五十八刀·2026-12-06 翻页轮询尺子】用户原话「点超过激活的就卡」＝点屏幕外标注时卡，
                  //   与打字无关（实测 dshap.keyLag n=70 slow=0 max=84ms 已排除按键链）。这条链每 120ms 要在
                  //   **10,584 行**的 DOM 上全扫两次属性（下面两把尺子），最多 40 页、单页最长等 12s。
                  //   先量再改：记下这两次查询实际吃掉多少毫秒，落 dshap.pgStat。
                  //   判读：qMax/qAvg 上百 ms ⇒ 定罪"轮询本身压死主线程"；若都 <10ms ⇒ 卡另有出处（宿主挂页/排版）。
                  //   退让口：localStorage dshap.pg='0'。只加读数，不改任何判定逻辑。
                  var _q0 = Date.now()
                  var afterN = 0
                  try { afterN = document.querySelectorAll('[data-chat-flow-kind]').length } catch (e2) { afterN = 0 }
                  // 第二把尺子：最老锚键变了＝真翻了页（行数尺子会被虚拟化卸载抵消）
                  var _fk = ''
                  try { var _fe2 = document.querySelector('[data-chat-anchor-key]'); if (_fe2 !== null) _fk = String(_fe2.getAttribute('data-chat-anchor-key')) } catch (e5) { _fk = '' }
                  try {
                    if (localStorage.getItem('dshap.pg') !== '0') {
                      var _qd = Date.now() - _q0
                      var _ps = window.__dshapPg || { n: 0, tot: 0, max: 0 }
                      _ps.n++; _ps.tot += _qd; if (_qd > _ps.max) _ps.max = _qd
                      window.__dshapPg = _ps
                      if (Date.now() - (window.__dshapPgFlush || 0) > 1000) {
                        window.__dshapPgFlush = Date.now()
                        localStorage.setItem('dshap.pgStat', JSON.stringify({ polls: _ps.n, qAvg: Math.round(_ps.tot / _ps.n), qMax: _ps.max, rows: afterN, tries: tries, t: Date.now() }))
                      }
                    }
                  } catch (_) { /* 读数失败不影响翻页 */ }
                  if (afterN <= beforeN && _fk === _firstK0) {
                    // 2026-11-30 重启病根治（fixture ?paged=1 定罪：首击后 2400ms 无动静即判「翻到最早」，
                    //   而重启过后宿主第一次拉历史要 >2.4s —— 用户读数「开了半天，最后说找不到」真因）：
                    //   「加载更早」按钮 disabled＝宿主正在取页，此时安静不是"到底"，继续等（硬顶 12s 防空转）；
                    //   按钮空闲（存在但没禁用/已消失）且 2400ms 无动静，才按原逻辑认到底。
                    var _obNow = null
                    try { _obNow = document.querySelector('[class*="_older"] > button') } catch (_oe) { _obNow = null }
                    if (_obNow !== null && _obNow.disabled === true && (Date.now() - _pgT0) < 12000) { setTimeout(pagingPoll, 200); return }
                    if (Date.now() - _pgT0 < 2400) { setTimeout(pagingPoll, 120); return }
                    // 点了但页面一直没变长 = 已经翻到最早一条，再点也没用 → 收手清零，不空转
                    // 2026-11-30 跳转取证（决定性探针）：怀疑递给跳转的原文是**截断版**（带省略号「…」），
            //   它永远不可能出现在页面文字里 → 翻到死也找不到。去掉尾部省略号再查整页，命中即坐实。
            try { if (localStorage.getItem('dshap.dbg') !== '1') throw 0
              // 2026-11-30 09:32 读数定罪「整页含原样=true 却说找不到」＝假阳性：body.innerText
              //   把**我们大纲面板/色块自己显示的原话**也算进去了。克隆 body、剔除全部 dsh* 插件节点再扫。
              var _bdEl = document.body.cloneNode(true)
              try {
                var _pn = _bdEl.querySelectorAll('[id^="dsh"],[class^="dsh"]')
                for (var _pi = 0; _pi < _pn.length; _pi++) _pn[_pi].remove()
              } catch (_pe) { /* ignore */ }
              var _bd = String(_bdEl.textContent || '').replace(/\s+/g, '')
              console.log('[跳转取证] 头=' + String(raw).slice(0, 24) + ' 尾=…' + String(raw).slice(-10) +
                ' 整页含原样=' + (_bd.indexOf(compact) !== -1) +
                ' 整页含去尾=' + (_bd.indexOf(String(compact).replace(/[.…]+$/, '')) !== -1))
            } catch (_) { /* ignore */ }
            // 2026-11-30 定罪读数（用户截图：sk=14:assistant-step15:1 命中=false 但整页含原样=true）
            // ＝存盘 ID 和 DOM 真 ID 对不上。把页面真实锚 ID 原样念出来对比格式。
            try {
              var _akeys = []
              var _ael = document.querySelectorAll('[data-chat-anchor-key]')
              for (var _ai = 0; _ai < _ael.length && _akeys.length < 10; _ai++) _akeys.push(String(_ael[_ai].getAttribute('data-chat-anchor-key')))
              console.log('[跳转取证] 页面真实anchor-key×' + _ael.length + '：' + (_akeys.length ? _akeys.join(' | ') : '（一个都没挂）'))
            } catch (_) { /* ignore */ }
            // 快照判定：翻到最早了，快照里有没有这句话？有＝索引漏了继续报老文案；
            //   没有＝当场告诉用户「这条不在这个会话」，不再白翻（用户要的秒级结论）。
            // 2026-11-30 10:15 判定前先 harvest 一遍：此刻页面挂载最全，刚挂上的行不能算"不存在"。
            var _idxHit = null
            try { idxHarvest(2000); _idxHit = idxHas(compact) } catch (_) { /* ignore */ }
            // 2026-11-30 用户读数（截图「✗ 这条原文不在当前会话里」＋原话「点不过去到标记的
            //   原文里去，从全局视角看为什么」）：快照天生只记录翻页挂载过的行，"没记录"≠
            //   "不在会话"——旧版拿它当铁证当场认输＝必然误判。快照从此只有加速权没有否决权：
            //   走到这里＝翻完了还没找到，报"翻完没找到"，不下"不在本会话"的结论。
            console.log('[索引] 放弃时判定（仅参考，不否决）：快照命中=' + _idxHit)
            progBar('✗ 翻完整个会话没找到这段原文')
            setTimeout(function () { progBar(null) }, 2500)
            console.log('[annotation跳转] 已翻到最早，仍找不到这条原文（可能在别的会话里）')
                    window.__dshAnnLoadMoreTries = 0
                    return
                  }
                  var jumped = false
                  try { jumped = jumpTo(text, color) } catch (ea) { jumped = false }
                  if (jumped && window.__dshAnnPagingAt === stamp) {
                    window.__dshAnnLoadMoreTries = 0
                    progBar(null)
                    // 2026-11-28 用户读数「过去了但不显示标注」：翻页刚挂上的那几行宿主还在排版，
                    //   jumpTo 里那一次 renderMarkers 量到的是空位置 → 色块画不出来。补画机制
                    //   （该画几条 vs 真画出几条，少就下一帧补排，最多 3 帧）原来只有点击路径走，
                    //   翻页链漏了 → 现在补上。
                    try { repaintMarkers() } catch (eb) { /* ignore */ }
                  }
                } catch (e3) { /* ignore */ }
              }
              setTimeout(pagingPoll, 120)
              return true
            }
            if (tries >= 40) {
              console.log('[annotation跳转] 已自动翻满 40 页仍找不到 → 这条原文可能在别的会话里')
              window.__dshAnnLoadMoreTries = 0
              // 2026-11-30 定罪读数（fixture fast 模式）：旧版这里只清计数不收进度条，
              //   屏幕永远停在「⏳ …第 40 页」＝用户看到的"开了半天没结果"。当场给结论再收条。
              progBar('✗ 翻了 40 页还没找到这段原文（可能在别的对话里）')
              setTimeout(function () { progBar(null) }, 3000)
            }
          } catch (_) { /* ignore */ }
          return false
        }
        // 2026-11-27 用户读数「重启过后 1、2 标注是启作用的，3、4 又没有用了……是显示更多
        // 你要去做一下触发，不然不会过去」。盘上实测（宿主 dsh-client-ui-chat/lib/client.js）：
        //   ① 主视图是虚拟滚动（宿主 virtualizer.getTotalSize()），更早那段在 DOM 里根本没挂；
        //   ② 宿主把加载入口做成按钮现场 .mvx7Xq_older button{...cursor:pointer}，
        //      逻辑现场 loadEarlier = () => { viewport.beginPaging(); input.loadOlder() }；
        //   ③ 类名前缀 mvx7Xq_ 是构建哈希，每次升级都变 → 只认 "_older" 子串。
        // 光把 scrollTop 滚到顶不会触发它，必须真点这一下。
        /** 2026-11-30 A方案：从 React fiber 摸宿主官方跳转把手 navigateToTurn（实测形状
         *  盘上取证 app.asar@29252857：navigateToTurn(item)，item.anchor.kind!=='loaded'
         *  时走 request(jump)→loadThrough(seq) 循环翻页直到覆盖目标 seq）。摸到一次就缓存。 */
        /** 2026-11-30 用户「重启后标注跳不过去」根治·刀3：真正拿到目标「第几轮 + 从哪个 seq 起」。
         *  宿主真身（app.asar）：TurnRailItem={turn, prompt, response, anchor:{kind:'unloaded',seq}
         *  | {kind:'loaded',key}}；turnOutline 投影是宿主算好的**全日志轮次表**，每项
         *  {turn,seq,prompt,response}；navigateToTurn 落地靠 viewport.scrollToTurn(jump.turn)
         *  → turn 传 null 永远落不了地（旧版就是传 null，翻完历史静默失败）。
         *  所以从 fiber 里把这张梯子摸出来：谁的 props/hook 里有「带数字 turn 的对象数组」就收。 */
        function annLadder() {
          try {
            if (annLadder._c !== undefined && Date.now() - annLadder._at < 1200) return annLadder._c
          } catch (_0) { /* ignore */ }
          var best = null
          function consider(arr) {
            try {
              if (arr === null || typeof arr !== 'object') return
              var n = arr.length
              if (typeof n !== 'number' || n === 0 || n > 6000) return
              var f = arr[0]
              if (f === null || typeof f !== 'object' || typeof f.turn !== 'number') return
              if (!(typeof f.seq === 'number' || (f.anchor && typeof f.anchor === 'object') || typeof f.anchorKey === 'string')) return
              if (best === null || n > best.length) best = arr
            } catch (_1) { /* ignore */ }
          }
          var el = null
          try {
            el = document.querySelector('[data-chat-turn]') || document.querySelector('[data-chat-flow]')
              || document.querySelector('[data-chat-following-tail]')
          } catch (_2) { el = null }
          if (el !== null) {
            var fk = null
            try { for (var k in el) { if (k.indexOf('__reactFiber$') === 0) { fk = k; break } } } catch (_3) { fk = null }
            var node = fk === null ? null : el[fk]
            var hops = 0
            while (node !== null && node !== undefined && hops < 80) {
              try {
                var pr = node.memoizedProps
                if (pr !== null && typeof pr === 'object') {
                  for (var pk in pr) { var pv = pr[pk]; if (pv && typeof pv === 'object' && typeof pv.length === 'number') consider(pv) }
                }
                var hk = node.memoizedState
                var nh = 0
                while (hk !== null && hk !== undefined && nh < 60) {
                  var hv = hk.memoizedState
                  if (hv && typeof hv === 'object' && typeof hv.length === 'number') consider(hv)
                  else if (hv && typeof hv === 'object' && hv.current && typeof hv.current.length === 'number') consider(hv.current)
                  hk = hk.next
                  nh++
                }
              } catch (_4) { /* ignore */ }
              node = node.return
              hops++
            }
          }
          // 【轮次表盘上回落刀 2026-12-08 · 已撤回占位】量到盘上 dshap.turns.<sid> 的真实形状是
          //   { "<锚键>": <轮号> }（写口 @L11043 tm[a.seqKey]=a.turn），**只有 turn、没有宿主直达要的 seq**；
          //   annLadder() 的契约要的是带 seq 的轮次数组，喂 anchorKey-only 项会把 ladder 语义搞脏。
          //   正确修法在写口那侧：建标时把 seq 一起存进表（读侧兼容旧的纯数字值）。见 CHANGELOG v1.7.88。
          try { annLadder._c = best; annLadder._at = Date.now() } catch (_5) { /* ignore */ }
          return best
        }
        /** 反查某条注解的行锚键属于哪一轮 → {turn, seq}；查不到 null（退回原逻辑，不报错）。 */
        function annResolveAnchor(sk) {
          var arr = null
          try { arr = annLadder() } catch (_) { arr = null }
          if (arr === null) return null
          var rows = []
          try {
            for (var i = 0; i < arr.length; i++) {
              var it = arr[i]
              if (it === null || typeof it !== 'object' || typeof it.turn !== 'number') continue
              var seq = typeof it.seq === 'number' ? it.seq : -1
              var key = typeof it.anchorKey === 'string' ? it.anchorKey : ''
              var a = it.anchor
              if (a && typeof a === 'object') {
                if (typeof a.seq === 'number' && a.seq > 0) seq = a.seq
                if (typeof a.key === 'string' && a.key !== '') key = a.key
              }
              rows.push({ turn: it.turn, seq: seq, key: key })
            }
          } catch (_6) { return null }
          if (rows.length === 0) return null
          // 命中一轮后补 seq：已挂窗口的那几轮只有 key 没有 seq → 用「下一轮的 seq」顶上
          //   （loadThrough 覆盖到下一轮时本轮必然已挂出，多加载一点点，无害）。
          var fixSeq = function (turn, seq) {
            if (seq > 0) return seq
            var bestS = -1
            for (var z = 0; z < rows.length; z++) {
              if (!(rows[z].seq > 0) || !(rows[z].turn > turn)) continue
              if (bestS < 0 || rows[z].seq < bestS) bestS = rows[z].seq
            }
            if (bestS > 0) return bestS
            for (var y = 0; y < rows.length; y++) { if (rows[y].seq > bestS) bestS = rows[y].seq }
            return bestS
          }
          var want = String(sk || '')
          // 【刀·2026-12-24 键归一化命中（用户原话「主要是解决快速去到要去的标注位置的问题…在算法 数据处理上做优化设计」）】
          //   标注存的 seqKey 形如 `14:assistant-step460:6`＝块号:锚键:尾巴；而轮次表里存的 key 常常只是其中一段
          //   （`assistant-step460:6` 或 `14:assistant-step460`）。原先只做整串全等 ⇒ 必然落空，才掉进下面的数字就近猜。
          //   现在两边都剥掉「块号前缀 ^\d+:」和「尾巴 :数字」再比，命中即用那一轮的真 seq（数据侧对齐，不靠猜）。
          var normKey = function (s) {
            var t = String(s || '')
            if (t === '') return ''
            t = t.replace(/^\d+:/, '')
            t = t.replace(/:\d+$/, '')
            return t
          }
          if (want !== '') {
            var wantN = normKey(want)
            for (var r = 0; r < rows.length; r++) {
              if (rows[r].key === '') continue
              if (rows[r].key === want || (wantN !== '' && normKey(rows[r].key) === wantN)) {
                return { turn: rows[r].turn, seq: fixSeq(rows[r].turn, rows[r].seq) }
              }
            }
          }
          // 键里通常带 seq：取键里数字与各轮 seq 最近的那一轮（容差 12，避免误跳太远）
          // 【刀·2026-12-24 治「点旧标注跳错地方」】实测打卡 skipSeq=5|hitN=1|k=14:assistant-step460:6：
          //   键里的数字是 **步号**（step460）不是宿主 seq，原先"容差 12 就近匹配"会让 6/14 撞上窗口里 seq=5 那轮
          //   ⇒ 每次都"成功跳到第 5 轮"，看着就是卡住不动。**改成只认精确相等**，对不上就返回 null 走老链，
          //   宁可不跳也不跳错。同时把轮次表实际范围打进打卡，供下一步建 step→seq 真映射。
          var nums = want.match(/\d+/g)
          if (nums !== null) {
            var bestI = -1
            for (var n2 = 0; n2 < nums.length && bestI < 0; n2++) {
              var v = parseInt(nums[n2], 10)
              if (!(v > 0)) continue
              for (var q2 = 0; q2 < rows.length; q2++) {
                if (rows[q2].seq === v) { bestI = q2; break }
              }
            }
            if (bestI >= 0) return { turn: rows[bestI].turn, seq: fixSeq(rows[bestI].turn, rows[bestI].seq) }
          }
          try {
            var _lo = -1, _hi = -1
            for (var z2 = 0; z2 < rows.length; z2++) {
              var sv = rows[z2].seq
              if (!(sv > 0)) continue
              if (_lo < 0 || sv < _lo) _lo = sv
              if (sv > _hi) _hi = sv
            }
            dshapJT('anchorMiss|n=' + rows.length + '|seqRange=' + _lo + '-' + _hi + '|k=' + want.slice(0, 46))
          } catch (_amx) { /* ignore */ }
          return null
        }
        function findHostNavigator() {
          var dbg = { el: '', hops: 0, maxHook: 0, fn: '', why: '' }
          try { window.__dshapNavDbg = dbg } catch (_) { }
          try { if (window.__dshAnnNav && typeof window.__dshAnnNav.navigateToTurn === 'function') return window.__dshAnnNav } catch (_) { /* ignore */ }
          var el = null
          try { el = document.querySelector('[data-chat-following-tail]') || document.querySelector('[data-chat-flow-kind]') } catch (_) { el = null }
          if (el === null) { dbg.why = 'no-el'; return null }
          dbg.el = el.hasAttribute('data-chat-following-tail') ? 'following-tail' : 'flow-kind'
          var fk = null
          try { for (var k in el) { if (k.indexOf('__reactFiber$') === 0) { fk = k; break } } } catch (_) { fk = null }
          if (fk === null) { dbg.why = 'no-fiber-key'; return null }
          var node = el[fk]
          var hops = 0
          // 2026-12-23：原来只扫每层前 40 个 hook、80 层 fiber。useChatNavigation 在 ChatView 里排在
          //   useChatScroll 内部靠后，ChatView 自身前面的 hook 很容易超过 40 → 永远摸不到把手（runB 实锤：
          //   又退回手搓 hostLoadThroughJump，45.6s 才露出目标行）。放宽到 600 个 hook / 200 层。
          while (node !== null && hops < 200) {
            var hk = node.memoizedState
            var nh = 0
            while (hk !== null && hk.next !== undefined && nh < 600) {
              var ms = hk.memoizedState
              if (ms !== null && typeof ms === 'object' && typeof ms.navigateToTurn === 'function') {
                dbg.hops = hops; dbg.maxHook = nh; dbg.why = 'found'
                try { window.__dshAnnNav = ms } catch (_) { /* ignore */ }
                console.log('[annotation跳转] 官方翻页把手已拿到（fiber 第 ' + hops + ' 层 / 第 ' + nh + ' 个 hook）')
                return ms
              }
              hk = hk.next
              nh++
            }
            if (nh > dbg.maxHook) dbg.maxHook = nh
            node = node.return
            hops++
          }
          dbg.hops = hops; dbg.why = 'not-found'
          try { console.log('[annotation跳转] 没摸到官方把手（宿主内部结构变了）→ 走快速翻页链') } catch (_) { }
          return null
        }
        /** A方案主开关：调一次官方 loadThrough，让宿主自己连翻页把目标 seq 挂出来；
         *  挂出后重入 jumpTo（直达分支 querySelector 命中即滚到位）。8 秒没挂出＝退回翻页链。 */
        function hostNavJump(sk, text, color) {
          // 【第九十刀·2026-12-06】seqKey 的首数字段**不是 seq**，这是「点远处标注卡几十秒」的真病根：
          //   实测盘上 23 条批注的 seqKey 全是 `14:assistant-step<turn>:<part>` —— 14 恒定（块序号），
          //   真正的轮号在后面。旧代码把 14 当 seq 交给 loadThrough，宿主按 `baseSeq <= 14` 判定没覆盖，
          //   于是一路翻到会话开头（≈250 页），主线程连轴转＝输入框锁死、WS 心跳超时断开重连。
          //   现在只认两种可信来源：①轮次表里按 turn 精确查 seq；②老路 annResolveAnchor 兜底。
          //   两条都拿不到就**不发加载**（宁可不跳，也不烧 250 页）。
          var _sk90 = String(sk || '')
          var _tm90 = _sk90.match(/assistant-step(\d+)/)
          var _turn90 = _tm90 !== null ? parseInt(_tm90[1], 10) : -1
          if (!(_turn90 >= 0) && typeof turnForText === 'function') {
            try { _turn90 = turnForText(String(text || '')) } catch (_tf90) { _turn90 = -1 }
          }
          // 【#4 分诊·第一半 · 2026-12-25】用户原话「所有功能不能失效」＋「每次做完没有达到效果」
          //   ⇒ 这一刀把 #2 那本地址簿真正接上：①正则/正文都推不出轮号时先问索引（省掉后面整段搜索）
          //     ②跨会话的条目当场说归属，不再在当前会话里死翻（P3/P7）。可关：localStorage dshap.triage='off'
          try {
            var _IX = window.__dshapAnnIdx
            if (_IX && !_IX.off() && String(localStorage.getItem('dshap.triage') || '') !== 'off') {
              var _sid4 = _IX.sidNow()
              var _rec4 = _IX.get(_sid4, _sk90, text)
              if (_rec4 && _rec4.t >= 0 && !(_turn90 >= 0)) {
                _turn90 = _rec4.t
                try { dshapJT('triage|idxHit|turn=' + _turn90) } catch (_tj4) { /* ignore */ }
              }
              var _own4 = String(window.__dshapAnnJumpSid || '')
              if (_own4 !== '' && _sid4 !== '' && _own4 !== _sid4) {
                try { localStorage.setItem('dshap.navStat', JSON.stringify({ how: 'cross-session-refused', sid: _own4, cur: _sid4, sk: _sk90.slice(0, 40), ts: Date.now() })) } catch (_cs4) { }
                try { progEnd('这条批注属于另一个对话（不是当前这个），没在当前对话里翻找') } catch (_pe4) { }
                return false
              }
            }
          } catch (_tr4) { /* 分诊异常＝照旧走下面的老链，功能不减 */ }
          var seq = 0
          try {
            var _arr90 = annLadder()
            if (_arr90 !== null && _turn90 >= 0) {
              for (var _i90 = 0; _i90 < _arr90.length; _i90++) {
                var _it90 = _arr90[_i90]
                if (_it90 === null || typeof _it90 !== 'object' || _it90.turn !== _turn90) continue
                var _s90 = typeof _it90.seq === 'number' ? _it90.seq : -1
                var _a90 = _it90.anchor
                if (_a90 && typeof _a90 === 'object' && typeof _a90.seq === 'number' && _a90.seq > 0) _s90 = _a90.seq
                if (_s90 > 0) { seq = _s90; break }
              }
            }
          } catch (_l90) { seq = 0 }
          try {
            if (!(seq > 0)) {
              var rj0 = annResolveAnchor(sk)
              if (rj0 !== null && rj0.seq > 0) seq = rj0.seq
            }
          } catch (_rj0) { /* 摸不到轮次表：不发加载 */ }
          if (!(seq > 0)) {
            // 【B刀·认本子·2026-12-24】真病根一条读数钉死：条目 turn=485 属于**另一个会话**
            //   （盘上 session-2a18c327 turns=525 含 485→seq 35143；当前 session-510b6265 只有 138 轮），
            //   而 itemFields=id,text,note,seqKey,rowHead,turn,snap,textOffset **没有 sid**
            //   ⇒ 一直拿别的会话的轮号在本会话里找，永远「换不到 seq」。
            //   官方契约（cordis 原文）：sessions.search(query,signal)→RemoteResult<{items:[{sessionId,snippet}]}>
            //                            uiWorkspace.openSession(target: SessionId)
            //   本段只做一件事：用原文片段查出它属于哪个会话；确属别处就切过去，同会话一律不动老路。
            try {
              var _q91 = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 48)
              var _ss91 = (window.__dshapSessions && typeof window.__dshapSessions.search === 'function') ? window.__dshapSessions : null
              if (_q91.length >= 8 && _ss91) {
                var _sid91 = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
                _ss91.search(_q91, new AbortController().signal).then(function (rr) {
                  var its = (rr && rr.value && rr.value.items) || (rr && rr.items) || []
                  var mine = '', same = 0, i91
                  for (i91 = 0; i91 < its.length; i91++) {
                    var s91 = String((its[i91] && its[i91].sessionId) || '')
                    if (!s91) continue
                    if (s91 === _sid91) { same++; continue }
                    if (!mine) mine = s91
                  }
                  try { localStorage.setItem('dshap.navStat', JSON.stringify({ how: 'searchSid', q: _q91.slice(0, 18), n: its.length, same: same, other: mine.slice(0, 12), ts: Date.now() })) } catch (_n91x) { }
                  if (mine && !same) {
                    var ws91 = window.__dshapUiWs
                    if (ws91 && typeof ws91.openSession === 'function') { try { ws91.openSession(mine) } catch (_o91) { }; progEnd('这条不在当前会话里，已切到它自己的会话（' + mine.slice(0, 8) + '…）。到了以后再点一次，就能落进行。') }
                    else progEnd('这条属于另一个会话（' + mine.slice(0, 8) + '…），但界面切换服务没拿到，没法自动过去。')
                  }
                }).catch(function () { /* 搜索失败：退回下面原有提示 */ })
              }
            } catch (_b91) { /* 认本子失败：不改原有行为 */ }
            // 【探针刀②·2026-12-24（用户批准）】上一条探针挂在另一条链上没被走到（实测无 pgProbe）。
            //   这里才是真正放弃跳转的口子：块号 turn 拿到了、但换不到 seq。本段只读打卡：
            //   取最新一页记录，打出「字段名清单 + 第一条各字段实际值前若干字符」，
            //   看清宿主到底给不给得出能与锚点 key / 块号对上的东西。不改任何行为。
            try {
              var _sid2 = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
              if (_sid2 !== '') {
                fetch('/api/session/page', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'client-request', rpcId: 'dshap-probe2-' + Date.now(), method: 'session/page', payload: { args: { request: { address: { kind: 'session', sessionId: _sid2 }, maxMessages: 2 } } } }) }).then(function (rp) { return rp.ok ? rp.json() : null }).then(function (jp) {
                  var bp = (jp && jp.result !== undefined && jp.result !== null) ? jp.result : jp
                  var ap = (bp && bp.records) || (bp && bp.messages) || (bp && bp.rows) || (bp && bp.items) || (Array.isArray(bp) ? bp : [])
                  // 【探针刀③·2026-12-24】实测 n=0 keys=(empty) ⇒ 请求回来了但按 records/messages/rows/items 都没取到，
                  //   先把**外层真实形状**打出来（顶层键、result 下键、有无 error/message），一次定性不再猜。
                  try {
                    var _ok = jp ? Object.keys(jp).slice(0, 10).join(',') : '(null)'
                    var _rk = (jp && jp.result && typeof jp.result === 'object') ? Object.keys(jp.result).slice(0, 12).join(',') : '-'
                    var _bk = (bp && typeof bp === 'object' && !Array.isArray(bp)) ? Object.keys(bp).slice(0, 14).join(',') : (Array.isArray(bp) ? 'array:' + bp.length : typeof bp)
                    var _er = String((jp && (jp.error || jp.message || jp.detail || (jp.result && jp.result.error))) || '').slice(0, 70)
                    dshapJT('pgShape|top=' + _ok + '|result=' + _rk + '|body=' + _bk + '|err=' + _er)
                  } catch (_shE) { /* ignore */ }
                  var e0 = ap.length ? ((ap[0] && ap[0].event && typeof ap[0].event === 'object') ? ap[0].event : ap[0]) : null
                  var ks = e0 ? Object.keys(e0).slice(0, 18).join(',') : '(empty)'
                  var vs = ''
                  try { if (e0) { for (var vk in e0) { if (vs.length > 150) break; vs += '|' + vk + '=' + String(JSON.stringify(e0[vk]) || '').slice(0, 22) } } } catch (_vE) { }
                  dshapJT('pgProbe2|n=' + ap.length + '|turn=' + _turn90 + '|keys=' + ks + vs.slice(0, 300))
                }).catch(function (ep) { try { dshapJT('pgProbe2Err|' + String(ep && ep.message || ep).slice(0, 40)) } catch (_) { /* ignore */ } })
              }
            } catch (_p2E) { /* 探针失败不影响原提示 */ }
            try { localStorage.setItem('dshap.navStat', JSON.stringify({ how: 'no-seq', turn: _turn90, sk: _sk90, ts: Date.now() })) } catch (_n90) { }
            try { progEnd('这条的轮号拿到了（第 ' + _turn90 + ' 轮），但宿主没给出它的位置序号，所以没有去硬翻整段历史') } catch (_pe90) { }
            return false
          }
          try { localStorage.setItem('dshap.navStat', JSON.stringify({ how: 'loadThrough', turn: _turn90, seq: seq, sk: _sk90, ts: Date.now() })) } catch (_n91) { }
          // 【#4 分诊·写入侧】轮号和 seq 在这里第一次同时到手 ⇒ 顺手记进地址簿，
          //   下次同一批注再点就不用再从 stepN 硬推、也不用查轮次表（P4：只在点击时写，不每拍扫）。
          try {
            var _IX2 = window.__dshapAnnIdx
            if (_IX2 && !_IX2.off() && _turn90 >= 0 && seq > 0) {
              _IX2.put(_IX2.sidNow(), _sk90, { t: _turn90, q: seq, f: String(text || '').replace(/\s+/g, '').slice(0, 40) })
            }
          } catch (_pw4) { /* 记不上不影响这次跳转 */ }
          // 【第一百三十一刀·2026-12-07】用户原话「显示直接上来就95%，然后这边又一直在跑，是不是反了？」
          //   真因（我取错了数）：百分比的分母用的是『progEta 第一次采样时的差距』。宿主搬得快时,
          //   第一次采样已经只剩 1 页 → 比例一上来就 ≈100%,而后面还在继续搬 —— 看着就是反的。
          //   正确分母＝跳转这一刻的最老行 seq 到目标的距离,在这里(还没发起加载时)一次锁死。
          try {
            var _ms131 = 0
            var _nl131 = document.querySelectorAll('[data-chat-anchor-key]')
            for (var _j131 = 0; _j131 < _nl131.length; _j131++) {
              var _m131 = String(_nl131[_j131].getAttribute('data-chat-anchor-key') || '').match(/\d+/)
              if (_m131 === null) continue
              var _v131 = parseInt(_m131[1], 10)
              if (isFinite(_v131) && _v131 > 0 && (_ms131 === 0 || _v131 < _ms131)) _ms131 = _v131
            }
            progEta._abort = false   // 【第一百三十三刀·取消开关】新跳转清掉上次的取消标志
            progEta._start = (_ms131 > seq) ? (_ms131 - seq) : undefined
            progEta._lock131 = _ms131
            progEta._est = progEstMs()   // 【第一百四十二刀】每趟重新取分母（历史中位数）
            progEta._pctMax = 0          // 【第一百四十三刀】新跳转百分比从 0 起，只许往上走
            progEta._needLock = !(_ms131 > 0)   // 【第一百三十八刀】DOM 一条都没扫到 ⇒ 让 poll 用宿主 baseSeq 补锁一次
            // 【第一百三十六刀】整趟起点只在这里锁一次（这里就是"跳转开始"），
            //   与 @L4856 那个每轮重置的 tLT 彻底无关——那是"每段从0跑"的真因。
            progEta._t0 = Date.now()
            progEta._running = true
            progEta._segMax = 0        // 轮次进度历史最大值,保证条只进不退
            progStartClock()
            try { window.__dshapJumpAbort = 0 } catch (_gc) { }   // 【第一百三十七刀】这一趟重新开始
            progEta._last = undefined
            console.log('[annotation跳转] 百分比分母锁死 起点最老seq=' + _ms131 + ' 目标seq=' + seq + ' 跨度=' + (_ms131 > seq ? (_ms131 - seq) : 'n/a'))
          } catch (_lk131) { progEta._start = undefined }
          // 【第九十二刀·2026-12-06】实测读数钉住了这一步：navStat 写下去与 jumpStat 写下去**同一毫秒**
          //   （1796537388982 / 8983）⇒ 这段几乎立刻 return false 了，中间只有一个出口＝下面的 40 页闸。
          //   也就是说轮次表已经摸到了真实 seq=15447，但被"距离 >8000 就不烧"拦下，所以永远到不了。
          //   用户原话：「其实以前已经做到了这一点」「你哪怕是正常的，我过去有个两三秒我能理解」。
          //   现在把闸放到 60000（≈300 页封顶，只为防"这条不在本会话"时打 250 次空请求），
          //   并把真实距离写进 dshap.navStat2，跳转期间整条装饰链静默 25 秒（输入框优先）。
          try { window.__dshapJumpMode = Date.now() + 25000 } catch (_jm92) { }
          // 【第十五刀·2026-12-04 断爬刀】用户读数：跳到"没激活的地方"→ 控制台 `api/chat?chat=…&seq=`
          //   从 51141 每 200 一步一路打到 141（≈250 次，全部 404）＋「已翻到开头，仍没找到这条原文（这个会话没这条）」。
          //   病因就在上面那条宿主契约：覆盖判据 baseSeq<=seq ⇒ 目标 seq 比本页低多少就爬多少页；
          //   而这条标注的原文根本不在这个会话里 ⇒ 250 次空请求把主线程烧满 = 「整个 DeepSeek Harness 卡死」。
          //   改法：拿本页最上一行的 seq 估"还要往回爬多远"，超过 40 页(≈8000，沿用本文件 L3086 既有预算)
          //   就不烧了 —— 当场告诉他原因，交回本地路径。差距在 40 页内的照常跳，功能不减。
          var _refuse15 = 0
          try {
            var _gapRows = allMessageRows()
            var _gapSk = _gapRows.length > 0 ? String(_gapRows[_gapRows.length - 1].getAttribute('data-chat-anchor-key') || '') : ''
            var _gapM = _gapSk.match(/\d+/g)
            var _topSeq = _gapM !== null ? (parseInt(_gapM[0], 10) || 0) : 0
            if (_topSeq > 0 && _topSeq - seq > 60000) _refuse15 = _topSeq - seq
            try { localStorage.setItem('dshap.navStat2', JSON.stringify({ turn: _turn90, seq: seq, topSeq: _topSeq, dist: _topSeq - seq, rows: _gapRows.length, ts: Date.now() })) } catch (_n92) { }
          } catch (_gap0) { /* 估不出距离就不拦，走老路 */ }
          if (_refuse15 > 0) {
            console.log('[annotation跳转] 目标 seq=' + seq + ' 比本页最上行低 ' + _refuse15 + '（>40 页）→ 不烧全量爬取。这条批注仍在列表里没删，只是它要落的那一行没挂在当前页面上')
            try { progEnd('这条批注还在列表里（没删）。它要落的那一行在当前页之外（>40 页），没去硬翻整段历史') } catch (_pe15) { /* 提示画不出不影响拦截 */ }
            return false
          }
          // 【第五刀·2026-12-04 用你的控制台读数定罪】锚点行**已经在页上**却匹配不到文字时，官方链
          //   会自己跟自己转圈：hostNavJump → fireNav → pollNav(每150ms) → jumpTo → hostNavJump …
          //   实测同一个锚连打几十轮 `[跳转锚] 命中=true` + `[跳转计时] 合计=1ms`（一模一样的刷屏），
          //   而且每圈都向宿主发一次 navigateToTurn ⇒ 宿主被推着一页页翻，刷出 `api/…&seq=` 每次
          //   +10 的全屏 404。现在：同一个锚 3 秒内只许进官方链一次（第一次照跑＝能跳的照样跳），
          //   期间直接交回本地路径，不再空烧翻页、也不再刷屏。
          try {
            if (ltRowOf(sk) !== null) {
              if (hostNavJump._onPageSk === sk && Date.now() - (hostNavJump._onPageAt || 0) < 3000) {
                try { window.__dshapNavLoopCut = (window.__dshapNavLoopCut | 0) + 1 } catch (_c1) { /* ignore */ }
                return false
              }
              hostNavJump._onPageSk = sk
              hostNavJump._onPageAt = Date.now()
            }
          } catch (_op) { /* 读不到就当没这回事，走老路 */ }
          var stamp = Date.now()
          try { window.__dshAnnPagingAt = stamp } catch (_) { /* ignore */ }
          // ===== 2026-11-30 刀1（用户原话「按你说的用 loadThrough 改」）=====
          // 病症：重启后在长上下文里跳不回原位。旧链两条：fiber 猜轮次（无保证）＋模拟点
          //   「加载更早」最多 40 下（慢，且按钮没挂出就白等）。
          // 宿主官方门（本机 app.asar 实证）：
          //   · 插件契约 ISession 有 `loadThrough(seq)`（API 声明见 asar 偏移 61331220），
          //     实现注释「Jump loader: page backwards until the window covers seq」；
          //     覆盖判据 `baseSeq <= seq` 即返回 ⇒ 传 0 ＝一直加载到会话开头。
          //   · 入口：ctx.sessions.scope(sid) → ctx.sessions.sessionOf(actx) → face.loadThrough。
          // 所以位置由宿主自己搬过来，我们不再猜坐标；两级加载：先按锚键猜的 seq 试（快），
          //   没挂出再传 0 全量兜底（保证），都不成才退回旧翻页链。
          function ltRowOf(sk) {
            var row = null
            try { row = document.querySelector('[data-chat-anchor-key="' + sk + '"]') } catch (_) { row = null }
            if (row === null) { try { row = document.querySelector('[data-focus-anchor-key="' + sk + '"]') } catch (_2) { row = null } }
            // 【第一百五十刀·2026-12-25 复合键补进到达判据】用户原话「主要是解决快速去到要去的标注位置的问题」。
            //   清洗探针实测：宿主行的 data-chat-anchor-key 有两种写法——纯串 `14:assistant-step20:6`，
            //   和复合形式 `["14:assistant-step20:6",…]` / `group:["process",…,null]`（页面真实键样本已回传）。
            //   :2351 那段拆解兜底只装在**装饰路径**上，到达判据这里没装 ⇒ loadThrough 已把行搬出来,
            //   精确查询却永远 null ⇒ 白扫全文 + 判"没挂出" = 你看到的卡住/到不了。
            //   本段只在精确查询落空时兜一次；找不到照旧走老路（fail-open）。关：localStorage.dshap.ltGroup='off'
            if (row === null) {
              try {
                if (String(localStorage.getItem('dshap.ltGroup') || '') !== 'off') {
                  var _skL = String(sk || ''), _nl = document.querySelectorAll('[data-chat-anchor-key],[data-focus-anchor-key]')
                  for (var _qL = 0; _qL < _nl.length; _qL++) {
                    var _vL = ''
                    try { _vL = String(_nl[_qL].getAttribute('data-chat-anchor-key') || _nl[_qL].getAttribute('data-focus-anchor-key') || '') } catch (_eL) { continue }
                    if (_vL.charCodeAt(0) !== 91 && _vL.indexOf('group:') !== 0) continue   // 91＝左方括号
                    var _arL = null
                    try { _arL = JSON.parse(_vL.indexOf('group:') === 0 ? _vL.slice(6) : _vL) } catch (_pL) { _arL = null }
                    if (!_arL || typeof _arL.indexOf !== 'function') continue
                    if (_arL.indexOf(_skL) >= 0) { row = _nl[_qL]; break }
                  }
                }
              } catch (_gE) { /* 兜底自身出错不影响老逻辑 */ }
            }
            /* 第九十三刀（2026-12-06）：到达判据。
               病灶：sk 是"批注键"（形如 `14:assistant-step238:6`），宿主行上写的是 flowKey
               （`data-chat-anchor-key` = routedNode.key），两套键根本不同名 ⇒ ltRowOf 永远 null
               ⇒ 明明已经搬到位却判"没挂出"，再赔上一次 4914 行的全文扫描。
               宿主源码实证（asar `dsh-client-ui-chat/lib/client.js`）：每行都渲染
               `"data-chat-turn": turn` ⇒ 用 sk 里能读到的轮次直接认行，键对不上也能落地。 */
            // 2026-12-23【跳准一刀】：删掉按 [data-chat-turn="N"] 猜行的兜底。
            //   宿主每一行（user/assistant-step/tool…）都带同一个 data-chat-turn，querySelector 只取
            //   文档序第一行，同轮里必然指错行。到达判据只认行的 data-chat-anchor-key（= 标注键）精确匹配。
            return (row !== null && row.isConnected) ? row : null
          }
          // 2026-11-30 刀7（用户「还是慢呀」）：锚键对不上时（旧标注键格式不同 / 宿主换了 key）
          //   光按 sk 找永远找不到 → 15 秒等待 + 几十次翻页，用户看到的才是「数半天」。
          //   这里按条目里存着的原文再找一遍，找到就落地。
          function ltRowByText(txt) {
            var t = String(txt || '').replace(/\s+/g, '')
            if (t.length < 3) return null
            var probe = t.slice(0, Math.min(24, t.length))
            /* 第九十三刀补：先做一次全文比对再决定要不要逐行扫。
               原文压根不在页面上时（最常见），一次 textContent 就放手，
               不必把 4914 行的 textContent 逐个拼出来（那是几百毫秒到几秒的主线程活）。 */
            try { if (String(document.body.textContent || '').replace(/\s+/g, '').indexOf(probe) === -1) return null } catch (_b93) { }
            var rows = []
            try { rows = document.querySelectorAll('[data-chat-anchor-key],[data-focus-anchor-key]') } catch (_) { rows = [] }
            for (var i = 0; i < rows.length; i++) {
              var el = rows[i]
              if (el.isConnected && String(el.textContent || '').replace(/\s+/g, '').indexOf(probe) > -1) return el
            }
            return null
          }
          // 跳转耗时留读数：面板页脚显示「上次跳转 X.XXs（哪条路命中）」，用户不必开控制台。
          function jumpStatSet(o) {
            try {
              var rec = o || {}
              rec.ts = Date.now()
              window.__dshapJumpStat = rec
              localStorage.setItem('dshap.jumpStat', JSON.stringify(rec))
            } catch (_) { /* ignore */ }
          }
          // 2026-12-23【落点锁一刀】：runB 读数——滚到目标行后 raf2 top=678 在视口内，约 1 秒后
          //   同一行变成 top=2397/h=545（在视口下方）：宿主的历史/排版在主线程忙完后继续长高，把行推走。
          //   落地后 2.8 秒内做几次复量，行跑出视口就再滚回它（新跳转用 token 取消旧补滚）。
          function dshapRelockRow(skR) {
            try {
              var tk = ((window.__dshapRelockToken | 0) + 1) | 0
              window.__dshapRelockToken = tk
              // 2026-12-23【relock 读数】上一版只做不记，无法回答「relock 有没有生效」。
              //   现在每次复量把 {d=延迟ms, top, h, vh, act=是否补滚, key} 写进 dshap.relock。
              //   读法：act:true 的条数>0＝确实补滚过；最后一条 top 在 [8, vh-8] 内＝最终停在视口内。
              var recR = []
              window.__dshapRelockRec = recR
              function flushR() { try { localStorage.setItem('dshap.relock', JSON.stringify({ sk: String(skR || ''), v: 'p2', ts: Date.now(), rec: recR })) } catch (_fl) { } }
              flushR()
              var ds = [140, 360, 750, 1300, 2000, 2800, 4500, 7000]
              for (var di = 0; di < ds.length; di++) {
                (function (delay) {
                  setTimeout(function () {
                    try {
                      if (window.__dshapRelockToken !== tk) return
                      if (window.__dshapJumpAbort) return
                      var rw = ltRowOf(skR)
                      if (rw === null || !rw.isConnected) { recR.push({ d: delay, gone: 1, ts: Date.now() }); flushR(); return }
                      var rb = rw.getBoundingClientRect()
                      var vh = window.innerHeight || document.documentElement.clientHeight || 0
                      var out = (vh > 0) && (rb.top < 8 || rb.bottom > vh - 8)
                      var actR = false
                      if (rb.height > 0 && out) { dshapScrollToRow(rw); actR = true }
                      var rb2 = actR ? rw.getBoundingClientRect() : rb
                      recR.push({ d: delay, top: Math.round(rb2.top), h: Math.round(rb2.height), vh: vh, act: actR, key: String(rw.getAttribute('data-chat-anchor-key') || ''), ts: Date.now() })
                      flushR()
                    } catch (_rl1) { }
                  }, delay)
                })(ds[di])
              }
            } catch (_rl2) { }
          }
          // 2026-12-23【直达一刀】官方导航/loadThrough 已经把正文行挂进 DOM 且精确命中 anchor-key 时，
          //   不再绕回 jumpTo/jumpFast 做第二次全表扫描（runA 05:48:48→56 白烧 8 秒，还滚错 reasoning 行）。
          //   直接滚这一行 → 锁位 → 局部重画标号。
          function dshapDirectLand(row, skD, textD, t0D, howD) {
            try { window.__dshAnnJumpHint = { row: row, text: String(textD || ''), ts: Date.now() } } catch (_dl0) { }
            try { window.__pf && window.__pf.fastIn(String(textD || '')) } catch (_dl1) { }
            try { dshapScrollToRow(row) } catch (_dl2) { }
            try { window.__dshapFastHit = Date.now() } catch (_dl3) { }
            try { window.__dshapJumping = false } catch (_dl4) { }
            try { window.__dshapJumpMode = 0 } catch (_dl5) { }
            var msD = Math.max(0, Date.now() - (Number(t0D) || Date.now()))
            try { progBar('✓ 到了（' + msD + 'ms）') } catch (_dl6) { }
            try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: String(howD || 'direct'), sk: String(skD || ''), ms: msD, ts: Date.now() })) } catch (_dl7) { }
            try { dshapRelockRow(skD) } catch (_dl8) { }
            try { setTimeout(function () { try { dshapPaintAfterJump(String(textD || '')) } catch (_dl9) { } }, 80) } catch (_dl10) { }
            try { repaintMarkers() } catch (_dl11) { }
            return true
          }
          function ltLand(row, byText) {
            if (byText !== true && row !== null && row.isConnected) {
              try { return dshapDirectLand(row, sk, text, window.__dshapJumpT0 || Date.now(), 'lt-direct') } catch (_dld) { }
            }
            try { window.__dshAnnJumpHint = { row: row, text: String(text || ''), ts: Date.now() } } catch (_) { /* ignore */ }
            var ok = false
            try { ok = jumpTo(text, color) } catch (_) { ok = false }
            if (ok === true) { try { dshapRelockRow(sk) } catch (_rl0) { } }
            // 2026-12-02 分段计时表·定位段：jumpTo 内部读数（find=找行 scroll=滚动钉位）
            try { if (ok === true && window.__dshAnnJumpMs) console.log('[跳转分段] 定位段 find=' + window.__dshAnnJumpMs.find + 'ms scroll=' + window.__dshAnnJumpMs.scroll + 'ms') } catch (_) { /* ignore */ }
            if (ok === true && window.__dshAnnPagingAt === stamp) {
              try { window.__dshAnnLoadMoreTries = 0 } catch (_) { /* ignore */ }
              try { repaintMarkers() } catch (_) { /* ignore */ }
            }
            return ok
          }
          /* 2026-11-30 后台采集器的取页口：把宿主 session.loadThrough 暴露到 window。
             文件末尾的「本地全文缓存」是独立 IIFE，看不到这里的 sessions，所以留一个窄口子。
             只读、只借页，不改宿主状态；拿不到就返回 null（采集器据此停手）。 */
          try {
            window.__dshapLoadThrough = function (seq) {
              try {
                var sid9 = readCurrentSessionId()
                if (sid9 === undefined) return null
                var a9 = sessions.scope(sid9)
                if (a9 === undefined || typeof sessions.sessionOf !== 'function') return null
                var f9 = sessions.sessionOf(a9)
                if (!f9 || typeof f9.loadThrough !== 'function') return null
                return f9.loadThrough(seq)
              } catch (_e9) { return null }
            }
          } catch (_w9) { /* ignore */ }
          function hostLoadThroughJump(seqGuess) {
            var face = null
            try {
              var sid = readCurrentSessionId()
              if (sid !== undefined) {
                var actx = sessions.scope(sid)
                if (actx !== undefined && typeof sessions.sessionOf === 'function') face = sessions.sessionOf(actx) || null
              }
            } catch (_lt0) { face = null }
            if (face === null || typeof face.loadThrough !== 'function') {
              console.log('[annotation跳转] 宿主没暴露 session.loadThrough → 走旧链')
              return false
            }
            /* 第九十四刀补（2026-12-06）：把宿主 loadThrough 的"会不会搬"四个前置条件抄下来。
               宿主源码实证（dsh-api-session-controller/lib/client.js）：
                 loadThrough(seq){ this.consumeOlder();
                   if(this.olderRequest!==null) return Promise.resolve();      ← 还有请求在飞
                   if(this.openState!=='open' || !this.hasMore || this.baseSeq<=seq) return Promise.resolve();  ← 已覆盖/没有更早
                   if(this.jumpPromise!==null) return this.jumpPromise;        ← 上一次跳转还没结束
                   if(this.loadingOlder) return Promise.resolve(); ... }
               这四条任一命中都会"立刻交回一个空 promise"，界面上就是"没反应 + 提示找不到"。
               只读，不改宿主任何状态。 */
            try {
              localStorage.setItem('dshap.ltProbe', JSON.stringify({
                hasMore: face.hasMore,
                baseSeq: String(face.baseSeq),
                openState: String(face.openState),
                loadingOlder: face.loadingOlder === true,
                olderBusy: face.olderRequest !== null && face.olderRequest !== undefined,
                jumpBusy: face.jumpPromise !== null && face.jumpPromise !== undefined,
                arg: seqGuess,
                ts: Date.now()
              }))
            } catch (_pb94) { /* 读不到就不记，不影响跳转 */ }
            if (hostNavJump._ltStamp === stamp) return false
            // 退链后 jumpTo 会重入本函数且带新 stamp —— 同一个标注 6 秒内只许试一次，
            // 否则 L4「加载完没挂出」会变成无限重试（实测 8 秒里打了 20 轮 loadThrough）。
            if (hostNavJump._ltDeadSk === sk && Date.now() - (hostNavJump._ltDeadAt || 0) < 6000) return false
            // 目标行已经在页面上（同一会话内跳、或上次已加载到）→ 一次加载都不烧，直接交给直达路径。
            var _rowOn = null
            try { _rowOn = ltRowOf(sk) } catch (_on0) { _rowOn = null }
            if (_rowOn !== null) {
              console.log('[annotation跳转] 目标行已在页面上 → 不调 loadThrough，直接落地')
              // 【第一百五十一刀·2026-12-25 "点了没反应"真凶】上一版这里只 return false，指望上层 jumpTo 去滚,
              //   实测读数钉死：navStat 写着 how:loadThrough、jumpStat **整条为空** ⇒ 本函数静默交出后没人接活,
              //   界面就是你说的"没反应"（第一百五十一刀把复合键补进 ltRowOf 后,这条分支命中得更多,更常没反应）。
              //   现在就地滚过去 + 记一次成败,不再甩锅。关：localStorage.dshap.onpageLand='off'
              try {
                if (String(localStorage.getItem('dshap.onpageLand') || '') !== 'off') {
                  try { jumpStatSet({ ok: true, how: 'on-page', ms: 0 }) } catch (_on1) { /* ignore */ }
                  try { ltLand(_rowOn, false) } catch (_on2) { /* ignore */ }
                  return true
                }
              } catch (_on3) { /* ignore */ }
              return false
            }
            hostNavJump._ltStamp = stamp
            var tLT = Date.now()
            hostNavJump._ltT0 = tLT
            function stage(n) {
              // n=0 先按锚键猜的 seq（快）；n=1 传 0 全量（保证覆盖到会话开头）
              // 2026-11-30 刀8：只按锚键 seq 发一次，永不传 0（传 0 ＝ 让宿主一路走到会话开头）。
              // 第十五刀补：seqGuess 猜不出来时原来退成 target=1 —— 按宿主契约那就是"一路爬到会话开头"，
              //   与传 0 同罪（就是那 250 次 404 的另一半来源）。猜不出位置就不烧，交回本地链。
              if (!(seqGuess > 0)) { console.log('[annotation跳转] 猜不出目标在第几页 → 不烧全量爬取'); return false }
              var target = seqGuess
              /* 【第九十六刀·2026-12-06 用户原话「一点点打开，不要一口气打开」】
                 实测读数把上一刀否了：ltProbe 四道闸全放行（hasMore:true, baseSeq:27226,
                 openState:open, olderBusy:false, jumpBusy:false, arg:16074），
                 ltExit 却是 {waited:30126, settled:false, grown:false, m0:399, m1:399}
                 ⇒ 宿主接了活，30 秒里页面一行没长，界面锁死、输入框打不了字、WS 断开。
                 原因：loadThrough 是"一路到底"的原语，baseSeq 27226 → 16074 差 11152，
                 按每页 200 就是约 56 页连续请求，最后再一次性插进界面。
                 所以给它装油门：每次只推进 dshap.ltstep（默认 600≈3 页）那么多 seq，
                 到站再点一次接着走 —— 每一步都在一两秒内，绝不把窗口摁死。
                 dshap.ltstep='0' 恢复原来"一口气到底"的老行为。 */
              var _step96 = 3000
              try { var _cf96 = localStorage.getItem('dshap.ltstep'); if (_cf96 !== null) { var _v96 = parseInt(_cf96, 10); if (isFinite(_v96) && _v96 >= 0) _step96 = _v96 } } catch (_c96) { }
              if (_step96 > 0) {
                try {
                  var _bs96 = Number(face.baseSeq)
                  if (isFinite(_bs96) && (_bs96 - target) > _step96) target = Math.floor(_bs96 - _step96)
                } catch (_b96) { /* 读不到 baseSeq 就不限幅，走老路 */ }
              }
              try { window.__pf && window.__pf.armJump({ sid: sid, sk: sk, text: text, seqGuess: seqGuess, target: target, baseSeq: Number(face.baseSeq), ltLeft: hostNavJump._ltLeft, tLT: tLT }) } catch (_pf10) { }
              console.log('[annotation跳转] 走宿主官方 loadThrough(seq=' + target + ')' + (n === 0 ? '' : '（全量兜底）'))
              // 【第一百二十四刀·J 2026-12-07】用户原话「K 并发等看完读数再说」——这一刀纯取证，不改任何逻辑。
              //   要回答的问题：宿主这段时间到底发了多少个取上下文的请求？串行还是重叠？各自多久？成没成？
              //   做法：给 window.fetch 套一层只计数的壳（原样透传），只在本次跳转窗口内记账，落 dshap.ctxFetch。
              //   maxInflight>1 ＝ 已经在并发；恒等于 1 ＝ 真串行，K 才有立项理由。
              try {
                if (typeof window.__dshapCtxWrap !== 'function') {
                  var _of124 = (typeof window.fetch === 'function') ? window.fetch : null
                  if (_of124 !== null) {
                    window.__dshapCtxWrap = 1
                    window.fetch = function () {
                      try {
                        var _w124 = window.__dshapCtxWin
                        var _u124 = ''
                        try { _u124 = String((arguments[0] && arguments[0].url) || arguments[0] || '') } catch (_u1) { _u124 = '' }
                        var _hit124 = (_w124 !== null && typeof _w124 === 'object' && (_u124.indexOf('ctx-') !== -1 || _u124.indexOf('/api/chats') !== -1))
                        if (!_hit124) return _of124.apply(window, arguments)
                        _w124.n++; _w124.inflight++; if (_w124.inflight > _w124.maxInflight) _w124.maxInflight = _w124.inflight
                        // 【第一百二十六刀·A 取证口 2026-12-07】用户原话「能不能提前跑到去的位置之后…先读的东西要先计算」,
                        //   成立与否只取决于一件事:宿主取上下文的 URL 能不能按任意 seq 单点拼。这里把 URL 折成模板
                        //   （连续数字→<N>）计数,连同原样样本落 dshap.urlProbe —— 每次返回增量落盘,不依赖跳转收尾那条路。
                        var _tpl124 = _u124
                        try {
                          if (!_w124.tpl) _w124.tpl = {}
                          if (!_w124.samples) _w124.samples = []
                          _tpl124 = _u124.replace(/\/api\/chats[^?]*/, '/api/chats<CHAT>').replace(/\d{3,}/g, '<N>')
                          if (_w124.tpl[_tpl124] === undefined) _w124.tpl[_tpl124] = { n: 0, bad: 0 }
                          if (_w124.samples.length < 6) _w124.samples.push(_u124.slice(0, 220))
                        } catch (_tp1) { /* ignore */ }
                        var _t124 = Date.now()
                        var _p124 = _of124.apply(window, arguments)
                        if (_p124 !== null && typeof _p124 === 'object' && typeof _p124.then === 'function') {
                          return _p124.then(function (r124) {
                            try {
                              _w124.inflight--
                              var _d124 = Date.now() - _t124; _w124.sumDur += _d124; if (_d124 > _w124.maxDur) _w124.maxDur = _d124
                              // 修：ok===false 与 status>=400 各加一次会把失败数记成两倍（离线测试抓到）
                              if (r124 && ((r124.ok === false) || (typeof r124.status === 'number' && r124.status >= 400))) { _w124.fail++; try { if (_w124.tpl && _w124.tpl[_tpl124]) _w124.tpl[_tpl124].bad++ } catch (_tb1) { } }
                              try {
                                if ((_w124.n % 5) === 0 || _w124.n <= 2) {
                                  localStorage.setItem('dshap.urlProbe', JSON.stringify({ n: _w124.n, fail: _w124.fail, tpl: _w124.tpl || {}, samples: _w124.samples || [], ts: Date.now() }))
                                }
                              } catch (_up1) { /* ignore */ }
                            } catch (_r1) { /* ignore */ }
                            return r124
                          }, function (e124) { try { _w124.inflight--; _w124.fail++; _w124.err = String((e124 && e124.message) || e124).slice(0, 80) } catch (_r2) { }; throw e124 })
                        }
                        _w124.inflight--
                        return _p124
                      } catch (_fw1) { return _of124.apply(window, arguments) }
                    }
                  }
                }
                window.__dshapCtxWin = { n: 0, fail: 0, inflight: 0, maxInflight: 0, sumDur: 0, maxDur: 0, err: '', t0: Date.now() }
              } catch (_cw124) { window.__dshapCtxWin = null }
              var settled = false
              hostNavJump._ltSettledAt = 0   // 2026-12-02 分段计时：0=还没完成
              function after() { settled = true; try { if (window.__dshapBeat) window.__dshapBeat.phase = 'render' } catch (_b127) { }; try { if (!hostNavJump._ltSettledAt) hostNavJump._ltSettledAt = Date.now() } catch (_) { /* ignore */ } try { window.__pf && window.__pf.settle() } catch (_pfs) { } }
              try {
                var pr = face.loadThrough(target)
                if (pr !== null && typeof pr === 'object' && typeof pr.then === 'function') pr.then(after, after)
                else after()
              } catch (_lt1) {
                console.log('[annotation跳转] loadThrough 抛错 →', _lt1 && _lt1.message)
                return false
              }
              progShow('官方历史加载：正在把上下文加载到目标位置…')
              // 第八十二刀（用户「跳转一卡输入框就跟着锁死」）：官方加载期间整拍静默 15 秒，
              //   否则宿主每前插一页历史，我这套全量装饰就跟一次（rows=11040 单次 240~546ms），
              //   十几页叠起来＝主线程烧穿。15 秒 > 本函数 poll 上限 4.2 秒，不会长期沉默。
              try { window.__dshapLandPause = Date.now() + 15000 } catch (_lp82) { /* ignore */ }
              function poll() {
                try { window.__pf && window.__pf.tick(Date.now() - tLT, settled, face) } catch (_pft) { }
                // 【第一百三十七刀】取消口提到最前：旧版装在 settled/stall 分支之后(@L5086)，
                //   那之前就有三条 return 把活交给接力或翻页链 ⇒ 取消永远轮不到执行。
                try { if (window.__dshapJumpAbort) { progEta._running = false; progStopClock(); try { jumpStatSet({ ok: false, how: 'cancelled', ms: Date.now() - tLT }) } catch (_jc0) { }; return } } catch (_ga1) { }
                if (window.__dshAnnPagingAt !== stamp) return   // 已被新的跳转接管
                var row = ltRowOf(sk)
                if (row !== null) {
                  try { window.__pf && window.__pf.rowFound(row) } catch (_pfr) { }
                  // 2026-12-02 分段计时表（用户「瓶颈在哪，是渲染还是定位」）：IO段 vs 渲染尾
                  try {
                    var _now = Date.now(); var _st = hostNavJump._ltSettledAt || 0
                    console.log('[跳转分段] 路=锚键命中 总=' + (_now - tLT) + 'ms ｜IO加载=' + (_st ? (_st - tLT) : '?') + 'ms 渲染尾(完成→挂出)=' + (_st ? (_now - _st) : '?') + 'ms')
                    // 【第一百二十四刀·J 2026-12-07】同一条分段账落到盘上，我才能离线读（此前只进 DevTools，等于没测）。
                    try {
                      var _cx124 = (window.__dshapCtxWin && typeof window.__dshapCtxWin === 'object') ? window.__dshapCtxWin : null
                      localStorage.setItem('dshap.jumpSplit', JSON.stringify({ total: (_now - tLT), io: (_st ? (_st - tLT) : -1), tail: (_st ? (_now - _st) : -1), reqs: (_cx124 ? _cx124.n : -1), fails: (_cx124 ? _cx124.fail : -1), maxConc: (_cx124 ? _cx124.maxInflight : -1), avgReq: (_cx124 && _cx124.n ? Math.round(_cx124.sumDur / _cx124.n) : -1), maxReq: (_cx124 ? _cx124.maxDur : -1), ts: Date.now() }))
                      // 【第一百三十二刀·2026-12-07】累积最近 10 次的 io/tail,给进度条取**中位数**用。
                      //   上一刀拿"上一次"的比例当刻度：实测两次分别占 97% 与 34%,差三倍 ⇒ 单次比例当刻度必翻车
                      //   （用户截图「一直显示进度80%」就是这么来的：0.97 被我 clamp 成 0.8）。
                      try {
                        var _h132 = []
                        try { _h132 = JSON.parse(localStorage.getItem('dshap.jumpSplitHist') || '[]') } catch (_hp) { _h132 = [] }
                        if (!Array.isArray(_h132)) _h132 = []
                        var _ioV = (_st ? (_st - tLT) : -1), _tlV = (_st ? (_now - _st) : -1)
                        if (_ioV > 0 && _tlV >= 0) { _h132.push({ io: _ioV, tail: _tlV }); while (_h132.length > 10) _h132.shift() }
                        localStorage.setItem('dshap.jumpSplitHist', JSON.stringify(_h132))
                      } catch (_jh1) { /* ignore */ }
                      window.__dshapCtxWin = null
                    } catch (_js1) { /* ignore */ }
                  } catch (_) { /* ignore */ }
                  jumpStatSet({ ok: true, how: 'loadThrough', ms: Date.now() - tLT }); ltLand(row, false); return
                }
                if (settled === true) {
                  // 锚键对不上（旧标注键格式不同 / 宿主换了 key）→ 按存的原文再找一遍，
                  // 别因为找不到 key 就白等 15 秒再翻几十页。
                  var rowB = ltRowByText(text)
                  if (rowB !== null) {
                    console.log('[annotation跳转] 锚键没对上，按原文文本命中目标行 → 直接落地')
                    try {
                      var _now2 = Date.now(); var _st2 = hostNavJump._ltSettledAt || 0
                      console.log('[跳转分段] 路=原文命中 总=' + (_now2 - tLT) + 'ms ｜IO加载=' + (_st2 ? (_st2 - tLT) : '?') + 'ms 渲染尾(完成→挂出)=' + (_st2 ? (_now2 - _st2) : '?') + 'ms')
                    } catch (_) { /* ignore */ }
                    jumpStatSet({ ok: true, how: '原文命中', ms: Date.now() - tLT })
                    ltLand(rowB, true)
                    return
                  }
                }
                var waited = Date.now() - tLT
                // 2026-11-30 刀8（用户「还是要很久，倒数好长时间，20 秒，然后才过去」＋后台截图）：
                //   截图里 50 条 dsh-resource://api/api/chat?...&seq=N 全是 404，seq 从 8594 一路降到 1337
                //   ＝宿主跳跃加载器**一页一页往回走到会话开头**。上次的全量兜底（传 0）就是那条 20 秒的路。
                //   所以：绝不传 0；只按锚键 seq 发一次请求；页面不再增长就立刻收手（1.6 秒判定）。
                var mountedNow = -1
                try { mountedNow = document.querySelectorAll('[data-chat-anchor-key]').length } catch (_m2) { mountedNow = -1 }
                /* 第九十四刀（2026-12-06）：settled 只代表"宿主把 promise 交回给我们了"，
                   不代表历史已经搬完。宿主控制器里 loadThrough 有一句
                   `if (this.olderRequest !== null) return Promise.resolve()`
                   ⇒ 上一拍还有请求在飞时它**立刻 resolve**，旧逻辑会在 25ms 后当场判"加载结束"
                   并弹出「没在这个会话里找到这条原文」这种假结论。
                   所以：行数没涨、且刚发出去不到 1.5 秒，一律先接着等。 */
                if (hostNavJump._ltMounted0 === undefined || hostNavJump._ltMounted0 === null) hostNavJump._ltMounted0 = mountedNow
                if (mountedNow !== hostNavJump._ltMounted) {
                  hostNavJump._ltMounted = mountedNow
                  hostNavJump._ltMovedAt = Date.now()
                }
                var grown = (hostNavJump._ltMounted0 >= 0 && (mountedNow - hostNavJump._ltMounted0) > 50)
                /* 第九十五刀（2026-12-06）：宿主搬页期间界面**根本不会长行数**。
                   实证（app.asar → dsh-api-session-controller/lib/client.js）：
                     this.jumpPromise=(async()=>{ while(...){ await events.prepend(...) } finally {
                         ... if(pending.pages.length>0) this.prependWindow(pending.pages.reverse().flat(), ...) } })()
                   所有页先攒在 pending.pages 里，等整个循环结束才**一次性**插进界面。
                   所以"行数没长"绝不能等于"停滞"——旧判据在 1.6 秒就误杀，
                   读数证据就是 dshap.jumpStat = {"how":"paged-8-stop"}（被甩回翻页链）。
                   现在：只要宿主的 jumpPromise 还在，就一律当"它在干"，不再拿行数判死；
                   总上限也从 4.2 秒放到 30 秒（真搬历史本来就慢），搬完立刻落地。 */
                var busy95 = false
                try { busy95 = face.jumpPromise !== null && face.jumpPromise !== undefined } catch (_bz95) { busy95 = false }
                if (busy95) hostNavJump._ltMovedAt = Date.now()
                var stalled = Date.now() - (hostNavJump._ltMovedAt || tLT)
                if (settled === true && !grown && (Date.now() - tLT) < 1500) { jT(poll, 60); return }
                if (settled === true || waited > (busy95 ? 9000 : 4200) || (!busy95 && stalled > 1600)) {
                  try { localStorage.setItem('dshap.ltExit', JSON.stringify({ seq: target, waited: waited, stalled: stalled, settled: settled, grown: grown, m0: hostNavJump._ltMounted0, m1: mountedNow, rows: waited, ts: Date.now() })) } catch (_e94) { }
                  try { window.__pf && window.__pf.ltExit({ settled: settled, waited: waited }) } catch (_pfl) { }
                  // 【第二百一十一刀】settled 却没挂出目标行＝老键认不出新行：当场按原文再认一次，
                  //   找到就滚过去＋画标号，不再交回死路。
                  if (settled === true) {
                    try {
                      var _rw211 = dshapFindRowByText(text)
                      if (_rw211 !== null) {
                        try { dshapScrollToRow(_rw211) } catch (_s211b) { }
                        try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'ltscan211', seq: target, ts: Date.now() })) } catch (_js211b) { }
                        try { setTimeout(function () { try { dshapPaintAfterJump(String(text || '')) } catch (_paj211b) { } }, 80) } catch (_t211b) { }
                      }
                    } catch (_l211c) { }
                  }
                  console.log('[annotation跳转] 官方加载没把目标行挂出来（' + (waited / 1000).toFixed(1) + 's，'
                    + (settled === true ? '加载结束' : '页面不再增长') + '）→ '
                    + (settled === true ? '当场明示（不在这个会话），不白翻' : '交回翻页链'))
                  hostNavJump._ltDeadSk = sk
                  hostNavJump._ltDeadAt = Date.now()
                  // 2026-12-02 点击消失修复（用户「点这个不在屏上了，它会聚消过去」＋盘上取证：
                  //   该标注原文只存在于另一个会话的事件流里）：宿主已翻到目标 seq、锚键和原文都扫过
                  //   仍没有 ⇒ 原文确定不在本会话。旧版这时交给翻页链再白翻十几秒、最后无声消失；
                  //   现在当场给一条停 6 秒的明示。只在 settled（真翻完）时截胡，stall/超时仍走旧链。
                  // 【第一百零四刀·2026-12-06 自动接力】用户原话：
                  //   「先做完自动接力再给我，远距离别停在半路提示再点一次」。
                  //   顺序也改了：先算「还差多少」，还有剩余＝没到站，不管宿主是否 settled。
                  //   旧版 settled 就判「不在本会话」，跨远距离时会误判、当场停手。
                  var _left96 = 0
                  try { _left96 = Math.max(0, Number(face.baseSeq) - seqGuess) } catch (_l96) { _left96 = 0 }
                  if (_left96 > 0) {
                    var _rlMax = 8
                    var _nowR = Date.now()
                    var _rl = window.__dshapRelay || null
                    if (!_rl || _rl.sk !== String(sk) || (_nowR - _rl.t0) > 30000) _rl = { sk: String(sk), n: 0, t0: _nowR }
                    _rl.n++
                    window.__dshapRelay = _rl
                    try { localStorage.setItem('dshap.relayStat', JSON.stringify({ n: _rl.n, left: _left96, baseSeq: Number(face.baseSeq), ts: _nowR })) } catch (_rs104) { /* ignore */ }
                    if (_rl.n >= _rlMax) {
                      jumpStatSet({ ok: false, how: 'relay-stop', ms: _nowR - tLT, left: _left96, hops: _rl.n })
                      progEnd('连续搬了 ' + _rl.n + ' 段还没到（还差约 ' + _left96 + ' 条），先停', 6000)
                      return
                    }
                    progBar('⏳ 还在往前搬…（第 ' + _rl.n + ' 段，还差约 ' + _left96 + ' 条）')
                    // 清掉刚写下的「死锚」与 stamp，否则下一段会被本函数开头的双闸当场挡回。
                    hostNavJump._ltStamp = ''
                    hostNavJump._ltDeadSk = ''
                    hostNavJump._ltDeadAt = 0
                    // 让出 120ms：宿主这段空闲，输入框可以打字；然后自动搬下一段。
                    if (progEta._abort === true) { progEta._abort = false; return }   // 【取消开关】不再搬下一段
                    setTimeout(function () {
                      // 【第一百三十七刀】你在这 120ms 里点了取消 → 不再续搬下一段
                      try { if (window.__dshapJumpAbort) return } catch (_ga2) { }
                      try { hostLoadThroughJump(seqGuess) } catch (_rr104) { /* ignore */ }
                    }, 120)
                    return
                  }
                  if (settled === true) {
                    jumpStatSet({ ok: false, how: '不在本会话', ms: Date.now() - tLT })
                    progEnd('没在这个会话里找到这条原文——它可能来自另一个对话', 6000)
                    return
                  }
                  try { jumpTo(text, color) } catch (_lt2) { /* ignore */ }
                  return
                }
                progEta._running = true   // 【第一百三十四刀】有跳转在跑 → Esc 才生效
                try { window.__dshapJumpWait = waited } catch (_gw) { }
                // 【第一百三十八刀】宿主自己的最老 seq 比 DOM 扫描可靠（搬页期间界面根本不长行）
                try { var _bs138 = Number(face.baseSeq); if (isFinite(_bs138) && _bs138 > 0) progEta._hostNow = _bs138 } catch (_hbn) { }
                if (progEta._abort === true) {   // 【第一百三十七刀】不再当场清标志：清了就等于只挡一拍
                  progEta._running = false
                  try { jumpStatSet({ ok: false, how: 'cancelled', ms: waited }) } catch (_jc) { }
                  return
                }
                if (waited > 400) progEta(waited, target)
                jT(poll, 25)   // 【第一百四十刀】改走 jT：取消可当场掐掉
              }
              jT(poll, 25)     // 【第一百四十刀】改走 jT
              return true
            }
            try { hostNavJump._ltMounted = document.querySelectorAll('[data-chat-anchor-key]').length } catch (_m3) { hostNavJump._ltMounted = 0 }
            hostNavJump._ltMounted0 = hostNavJump._ltMounted   // 第九十四刀：每次新跳转都重新记"出发时的行数"
            hostNavJump._ltMovedAt = Date.now()
            return stage(0)
          }
          function fireNav(nav, turnForced, seqForced) {
            // 2026-11-30 刀3：旧版传 anchor.kind='stale' + turn=null，宿主两条判定全不认
            //   （kind 只认 'loaded'|'unloaded'；landJump 靠 scrollToTurn(turn)，null 永远落不了地
            //   → 整段历史翻完再静默失败＝用户看到的「开了半天说找不到」）。现在按真契约传。
            // 2026-12-23：调用方（hostNavJump）已从 sk 里解析出宿主轮号并查到真实 seq 时，直接采用。
            var _navForced = (typeof turnForced === 'number' && isFinite(turnForced) && turnForced >= 0 && typeof seqForced === 'number' && isFinite(seqForced) && seqForced > 0)
            var turnUse = (typeof turnForced === 'number' && isFinite(turnForced) && turnForced >= 0) ? turnForced : null
            var seqUse = (typeof seqForced === 'number' && isFinite(seqForced) && seqForced > 0) ? seqForced : seq
            // 方案A（m01089）：建标注时存下的轮次优先——重启后不必再从纤维里推断。
            try {
              var tm0 = JSON.parse(localStorage.getItem(turnsKey()) || '{}') || {}
              var tHit = tm0[sk]
              // 【seq 同存刀·读侧】老值是 `<轮号>`，新值是 `{t:轮号, s:seq}`，两种都认；
              //   拿到 s 就一并填给 seqUse —— 宿主直达（loadThrough）要的是 seq，不是轮号。
              var _tn1788 = (typeof tHit === 'number') ? tHit : ((tHit && typeof tHit.t === 'number') ? tHit.t : null)
              var _sq1788r = (tHit && typeof tHit.s === 'number' && tHit.s > 0) ? tHit.s : 0
              if (_tn1788 !== null && isFinite(_tn1788) && _tn1788 >= 0) {
                turnUse = _tn1788
                if (_sq1788r > 0) { seqUse = _sq1788r; try { console.log('[annotation跳转] 快照命中：第 ' + _tn1788 + ' 轮 / seq=' + _sq1788r + '（盘上带号，不必再从纤维推断）') } catch (_ls1) { } }
                else try { console.log('[annotation跳转] 快照命中：这条标注建标时记的是第 ' + _tn1788 + ' 轮（老记录没存 seq，仍按轮次走）') } catch (_ls2) { }
              }
            } catch (_tm2) { /* 表坏了就当没有 */ }
            try {
              var rj = annResolveAnchor(sk)
              if (rj !== null) { if (turnUse === null) turnUse = rj.turn; if (rj.seq > 0) seqUse = rj.seq }
              // 【老记录补号刀 2026-12-08】你已有的批注是旧形状（只有轮号、没有 seq）。这次既然从纤维
              //   问到了 seq，就当场写回盘上那张表 —— 下次冷开对话（纤维还没建起来）也能直接直达，
              //   不必再重算一遍。只在盘上那条缺 s 时写一次，不重复写。
              try {
                if (_sq1788r === 0 && seqUse > 0 && typeof turnUse === 'number' && sk !== '') {
                  var _bt1788 = {}
                  try { _bt1788 = JSON.parse(localStorage.getItem(turnsKey()) || '{}') || {} } catch (_b0x) { _bt1788 = {} }
                  _bt1788[sk] = { t: turnUse, s: seqUse }
                  localStorage.setItem(turnsKey(), JSON.stringify(_bt1788))
                  try { console.log('[annotation跳转] 老记录补号：seq=' + seqUse + ' 已写回盘上，下次冷开也能直达') } catch (_b1x) { }
                }
              } catch (_bwx) { /* ignore：补不上不影响本次跳转 */ }
            } catch (_rj) { /* 摸不到梯子就走下面翻页链，不拿 turn=null 去空翻 */ }
            // 2026-12-23：调用方已从标注键解析出轮号并查到 seq 时，以它为准（不信可能过期的快照/纤维缓存）。
            if (_navForced) { turnUse = turnForced; seqUse = seqForced }
            try { localStorage.setItem('dshap.fireDbg', JSON.stringify({ turnForced: turnForced, seqForced: seqForced, turnUse: turnUse, seqUse: seqUse, forced: _navForced, ts: Date.now() })) } catch (_fd0) { }
            if (turnUse === null) {
              // 宿主 landJump 靠 scrollToTurn(turn)：turn 为空＝必然落不了地（旧版就是这样白翻完历史再报找不到）。
              // 摸不到轮次表就直接交回翻页链，让它一页一页验，别烧一次全量加载。
              console.log('[annotation跳转] 摸不到轮次表（turn 必填）→ 直接走翻页链')
              return false
            }
            // 【第十七刀·2026-12-04 补漏刀】用户读数：「在这里往后一直在卡」＋控制台满屏
            //   `api/chat?…&seq=` 从 186621 每 200 一步打到 162621（≈120 次/屏，全 404），
            //   而这一行自己写着「走官方翻页 loadThrough（turn=… seq≈9）」—— 第十五刀的 40 页闸
            //   只加在 hostNavJump 上，这条 fireNav 是**第二个入口**，调的是同一个原语，所以没被拦住。
            //   宿主契约 baseSeq<=seq ⇒ 目标 seq=9 ＝ 一路爬到会话开头 ≈900 页空请求＝主线程烧死。
            //   现在两条入口共用同一道尺子：离本页最上行 >40 页(≈8000) 一律不烧，当场说原因。
            var _refuse17 = 0
            try {
              var _fGapRows = allMessageRows()
              var _fGapSk = _fGapRows.length > 0 ? String(_fGapRows[_fGapRows.length - 1].getAttribute('data-chat-anchor-key') || '') : ''
              var _fGapM = _fGapSk.match(/\d+/g)
              var _fTop = _fGapM !== null ? (parseInt(_fGapM[0], 10) || 0) : 0
              if (_fTop > 0 && seqUse > 0 && _fTop - seqUse > 8000) _refuse17 = _fTop - seqUse
            } catch (_fg) { /* 估不出距离就不拦，走老路 */ }
            if (_refuse17 > 0) {
              console.log('[annotation跳转] fireNav 目标 seq≈' + seqUse + ' 比本页最上行低 ' + _refuse17 + '（>40 页）→ 不烧全量爬取。这条批注仍在列表里没删，只是它要落的那一行没挂在当前页面上')
              try { progEnd('这条批注还在列表里（没删）。它要落的那一行在当前页之外（>40 页），没去硬翻整段历史') } catch (_pe17) { /* 提示画不出不影响拦截 */ }
              return false
            }
            console.log('[annotation跳转] 走官方翻页 loadThrough（turn=' + turnUse + ' seq≈' + seqUse + '）')
            try { localStorage.setItem('dshap.fireDbg2', JSON.stringify({ turnUse: turnUse, seqUse: seqUse, refuse: _refuse17, navHas: !!(nav && typeof nav.navigateToTurn === 'function'), ts: Date.now() })) } catch (_fd1) { }
            try { nav.navigateToTurn({ turn: turnUse, prompt: '', response: '', anchor: { kind: 'unloaded', seq: seqUse } }) } catch (e) {
              try { localStorage.setItem('dshap.fireDbg3', JSON.stringify({ err: String(e && e.message || e), ts: Date.now() })) } catch (_fd2) { }
              console.log('[annotation跳转] 官方把手调用失败 →', e && e.message)
              return false
            }
            var t0 = Date.now()
          function pollNav() {
            if (window.__dshapJumpAbort) return   // 【第一百四十刀·取消贯通】
            var row = null
            try { row = document.querySelector('[data-chat-anchor-key="' + sk + '"]') } catch (_) { row = null }
            if (row === null) { try { row = document.querySelector('[data-focus-anchor-key="' + sk + '"]') } catch (_2) { row = null } }
            if (row !== null && row.isConnected) {
              try { dshapDirectLand(row, sk, text, window.__dshapJumpT0 || t0, 'official-direct'); return } catch (_dlp) { }
              try { window.__dshAnnJumpHint = { row: row, text: String(text || ''), ts: Date.now() } } catch (_) { /* ignore */ }
              var ok = false
              try { ok = jumpTo(text, color) } catch (_) { ok = false }
              if (ok === true && window.__dshAnnPagingAt === stamp) {
                try { window.__dshAnnLoadMoreTries = 0 } catch (_) { /* ignore */ }
                try { dshapRelockRow(sk) } catch (_rlo) { }
                try { repaintMarkers() } catch (_) { /* ignore */ }
                return
              }
            }
            // 2026-12-23：官方导航（navigateToTurn）结束后宿主会自己 reconcile 并用它的行表 scrollToTurn 落地；
            //   这里只负责观测与上色，超时不再回退 jumpTo（否则会重入 hostNavJump 把同一趟跳转重启一遍）。
            if (Date.now() - t0 < 90000) { jT(pollNav, 150); return }
            console.log('[annotation跳转] 官方导航 90 秒内目标行未在 DOM 出现（宿主可能已用自己行表落地）')
          }
          jT(pollNav, 150)
          return true
          }
          // 2026-12-23【跳不准一刀】：优先走宿主官方 navigator.navigateToTurn。
          //   宿主实现（dsh-client-ui-chat ChatNavigation）：navigateToTurn(item) → input.loadThrough(seq)
          //   → settle 后 rAF reconcile() → landJump() → viewport.scrollToTurn(item.turn)（用宿主自己的
          //   turns 表按轮号找锚行再 align），全程由宿主维护 jump/preserving/reading 状态。
          //   旧版先走手搓的 hostLoadThroughJump：自己调 face.loadThrough + 自己用 DOM 猜行，
          //   既不更新宿主 jump 状态，到达判据还会把同轮号的任意一行当成目标（runA：实际落到 step460/514）。
          //   现在官方导航优先，手搓 loadThrough 仅当找不到 navigator 时兜底。
          if (_turn90 >= 0 && seq > 0) {
            var navO = null
            try { navO = findHostNavigator() } catch (_nvo) { navO = null }
            if (navO !== null) {
              try { var _sidO = readCurrentSessionId(); window.__pf && window.__pf.armJump({ sid: _sidO, sk: sk, text: text, seqGuess: seq, target: seq, baseSeq: -1, ltLeft: hostNavJump._ltLeft, tLT: Date.now(), via: 'official' }) } catch (_pfo) { }
              try { localStorage.setItem('dshap.navTry', JSON.stringify({ stage: 'pre', turn: _turn90, seq: seq, sk: sk, sid: _sidO, ts: Date.now() })) } catch (_nt0) { }
              try { progShow('官方导航：正在把上下文加载到目标位置…') } catch (_pso) { /* ignore */ }
              var okO = false
              try { okO = fireNav(navO, _turn90, seq) } catch (_fo) { okO = false }
              try { localStorage.setItem('dshap.navTry', JSON.stringify({ stage: 'post', turn: _turn90, seq: seq, ok: okO, ts: Date.now() })) } catch (_nt1) { }
              if (okO === true) return true
            } else {
              try { localStorage.setItem('dshap.navTry', JSON.stringify({ stage: 'no-nav', turn: _turn90, seq: seq, dbg: window.__dshapNavDbg || null, ts: Date.now() })) } catch (_nt2) { }
            }
          }
          if (hostLoadThroughJump(seq) === true) return true
          var nav0 = findHostNavigator()
          if (nav0 !== null) return fireNav(nav0, _turn90 >= 0 ? _turn90 : undefined, seq)
          // 2026-11-30 重启病根治（用户原话「开了半天，最后你告诉我找不到」）：刚重启那会儿
          //   React fiber 还没挂出 navigateToTurn 把手，旧版当场 return false → 掉进 B 链
          //   慢翻页/按钮缺失即放弃。现在每 250ms 重摸把手，最多 2.5 秒；期间进度条给反馈。
          //   超时置 _gaveUp：本次交回 B 链（jumpTo 重入时直接 return false，不重复重试、无循环）。
          if (hostNavJump._gaveUp === true) return false
          progShow('官方翻页：正在唤起宿主加载…')
          var rt0 = Date.now()
          function retryNav() {
            if (window.__dshapJumpAbort) return   // 【第一百四十刀·取消贯通】
            var navR = null
            try { navR = findHostNavigator() } catch (_) { navR = null }
            if (navR !== null) { if (fireNav(navR) === true) return }
            if (Date.now() - rt0 < 2500) { jT(retryNav, 250); return }
            hostNavJump._gaveUp = true
            console.log('[annotation跳转] 官方把手 2.5 秒没就绪 → 退回快速翻页链')
            try { if (jumpTo(text, color) === true && window.__dshAnnPagingAt === stamp) { try { window.__dshAnnLoadMoreTries = 0 } catch (_) { /* ignore */ }; try { repaintMarkers() } catch (_) { /* ignore */ } } } catch (_9) { /* ignore */ }
          }
          jT(retryNav, 250)
          return true
        }
        /** 点宿主自己的「加载更早/显示更多」按钮；没这个按钮（已挂全）返回 false。 */
        function clickLoadOlder() {
          var btn = null
          try { btn = document.querySelector('[class*="_older"] > button') } catch (_) { btn = null }
          if (btn === null) { try { btn = document.querySelector('[class*="older"] button') } catch (_) { btn = null } }
          // 2026-11-28 用户读数「大纲里非当前那几条点不动，要人去找到激活的方法」：
          //   构建哈希变了 / 这版宿主不叫 _older 时上面两条都抓空 → 永远不去激活。
          //   兜底：按**可见文字**认这个按钮（更早 / 显示更多 / 加载 more），只点真按钮，不动别的。
          if (btn === null) {
            try {
              var bs = document.querySelectorAll('button')
              for (var bi = 0; bi < bs.length; bi++) {
                var tx = String(bs[bi].textContent || '').trim()
                if (tx.length > 0 && tx.length <= 14 && /(更早|加载更多|显示更多|加载|older|more)/i.test(tx)) { btn = bs[bi]; break }
              }
            } catch (_) { btn = null }
          }
          if (btn === null || btn.disabled === true) return false
          // 2026-11-28 用户读数「重启过后现在点都不带动了」：调用方（滚动链 L2466）是
          //   **每一帧点一下**（~30fps，1.6 秒≈25 连击），宿主被猛戳到假死。
          //   在总闸口装节流：900ms 内只准点一次，谁调都一样。返回 false＝这拍被拦。
          var nowMs = Date.now()
          var lastMs = 0
          try { lastMs = Number(window.__dshAnnOlderClickAt || 0) } catch (_) { lastMs = 0 }
          // 2026-11-30 用户原话「过去的时候应该打开过多的上下文……一定要做到秒到」：
          //   900ms 是配合下面固定 1 秒等待拍的；翻页链改成行数轮询后，这里就是唯一限速。
          //   当年假死事故是 ~33ms/击（30fps×50 连点），250ms 仍比它安全 7 倍，宿主每页
          //   fetch 实测 ~100–300ms，再快也只是排队。
          if (nowMs - lastMs < 250) return false
          try { window.__dshAnnOlderClickAt = nowMs } catch (_) { /* ignore */ }
          try { btn.click(); return true } catch (_) { return false }
        }
        /** 找不到时：可能是老消息还没挂载 → 逐屏向上滚，边滚边找（边滚边点「加载更早」）。 */
        // ==== 2026-11-29 目标#9 用户原话「如果卡这些事解决不了，给个进度条了？？」 ====
        // 点条目跳原文最长跑 14 秒（边滚边点「加载更早」把更早的消息挂出来再找），原先这期间
        // 界面上零反馈，人只能靠猜。这里挂一个不定态进度 pill：条纹在动 + 「已翻 N 页 · 已用 X ms」。
        // 三个入口函数只吃参数、不偷外层变量（模块顶层函数纪律）；全部 try 包，画不出来不影响跳转。
        function progNode() {
          try { return document.getElementById('dshap-prog') } catch (_) { return null }
        }
        var __dshapJTimers = []
        // 【第一百四十刀·硬停】用户原话「停就是硬停啊？那不然这个取消是什么作用」。
        //   只立标志等回调自己跑到检查点＝不算停：跳转期发出的每一个 setTimeout/rAF 都登记，取消当场全部 clear。
        //   重绘链 paintOnce 故意不接这里（用户点名保留重绘机制），它不属于"这次跳转"的搬运工作。
        function jT(fn, ms) {
          try {
            var id = setTimeout(function () {
              var k = __dshapJTimers.indexOf(id); if (k >= 0) __dshapJTimers.splice(k, 1)
              if (window.__dshapJumpAbort) return
              fn()
            }, ms)
            __dshapJTimers.push(id)
            return id
          } catch (_) { return setTimeout(fn, ms) }
        }
        function jR(fn) {
          try {
            if (typeof requestAnimationFrame !== 'function') return setTimeout(fn, 16)
            var id = requestAnimationFrame(function (ts) {
              var k = __dshapJTimers.indexOf(id); if (k >= 0) __dshapJTimers.splice(k, 1)
              if (window.__dshapJumpAbort) return
              fn(ts)
            })
            __dshapJTimers.push(id)
            return id
          } catch (_) { return setTimeout(fn, 16) }
        }
        function jKillAll() {
          var n = 0
          try {
            for (var i = 0; i < __dshapJTimers.length; i++) {
              try { clearTimeout(__dshapJTimers[i]) } catch (_a) { }
              try { cancelAnimationFrame(__dshapJTimers[i]) } catch (_b) { }
              n++
            }
          } catch (_c) { }
          __dshapJTimers.length = 0
          return n
        }
        function progShow(label, pct) {
          // 【第一百四十四刀·封锁窗】同 progEta：完成后 5 秒内任何写手都不许把条复活。
          try { if (progEta._finishedAt && Date.now() - progEta._finishedAt < 5000) return } catch (_fw) { }
          // 【第一百四十刀·推翻重来】用户原话「重点是用了多长时间，百分比是多少」「那些按什么调什么…不是重点」。
          //   主角只有两个：已等秒数（大字）、百分比（钉最右）。轮次降成小字，倒数格删除。宽度写死 460px。
          try {
            var el = progNode()
            if (el === null) {
              el = document.createElement('div')
              el.id = 'dshap-prog'
              // 【第一百四十八刀·顶边禁区】原 top:12px → 64px。实测读数：✕ 矩形 top=15，用户原话【那个叉还是点不了】。
        //   尺子08 第一行同款病：贴窗口最上沿(top<64)＝原生标题栏拖拽区，鼠标被窗口装饰吃掉，
        //   网页永远收不到事件——所以 ✕ 的监听、坐标兜底全都白加（事件压根没进页面）。
        // 【第一百八十四刀·用户原话「这条里不要放这个位置……它还是不能关」＋【要么给我放到边上去，这样不碍事儿】】
        //   病根：这里写死 left:50% + translateX(-50%) ＝**永远居中**，正好压在正文行上；上一刀(183)只改了
        //   「完成态」那一段的坐标，**进行中**（正在定位…）照旧居中，所以他看着"什么都没动"。
        //   现在从创建处就贴到右上角（right:12px / left:auto / transform:none），进行中与完成态同一位置；
        //   宽度由固定 460px 改为按内容自适应（max-width 收到 60vw），不再横在正文中央。✕ 仍在最右侧。
        // 【第一百九十五刀·用户原话「一个蓝色的块块和一个黑色的块块，它是两个提示……现在全部放到中间，上面中间」】
        //   刀184 把它从居中挪去了右上，本次照他这句改回**上方水平居中**；top 保持 64px 不动 ——
        //   @L6111 实测过 top<64 落进原生标题栏拖拽区，✕ 收不到事件（第一百四十八刀的病根），不能再往上贴。
        el.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);right:auto;z-index:2147483647;' +
                'width:auto;max-width:min(560px,60vw);box-sizing:border-box;display:flex;flex-direction:column;gap:6px;' +
                'padding:9px 12px;border-radius:14px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;' +
                'color:#fff !important;box-shadow:0 4px 16px rgba(0,0,0,.45);' +
                // 【第一百四十一刀】底色写死一个纯色，删掉渐变与 dshap-prog-slide 跑马灯。
                //   用户原话「我不要你一会儿黄的一会儿白的」——流动渐变叠上完成态残留色＝看着在变色。
                'background-color:#2f6fd0;background-image:none;animation:none;'
              document.body.appendChild(el)
            }
            try {
              for (var z = el.childNodes.length - 1; z >= 0; z--) {
                var cn = el.childNodes[z]
                var keep = cn.nodeType === 1 && (cn.getAttribute('data-dshap-row1') !== null || cn.getAttribute('data-dshap-row2') !== null)
                if (!keep) el.removeChild(cn)
              }
            } catch (_cl) { /* ignore */ }
            // 【第一百四十一刀】监听只绑一次（用 data-click-bound 记，progEnd 抹不掉它），
            //   可点状态则每帧无条件设——两件事分开，才不会再出现「完成态之后点不动」。
            if (el.getAttribute('data-click-bound') !== '1') {
              el.setAttribute('data-click-bound', '1')
              el.addEventListener('click', function (evB) { try { evB.preventDefault(); evB.stopPropagation() } catch (_e1) { }; try { progCancel() } catch (_e2) { } })
            }
            // 【第一百四十一刀·取消口不许被关掉】progEnd(@L5680) 会把 pointerEvents 设成 'none'、cursor 设成
            //   default、并抹掉 data-dshap-clickable；只要它跑过一次而 pill 还活着，这一趟再刷进度时
            //   取消就是块死牌子（用户原话「现在这个鬼玩意儿取消又没有用」）。这里每帧无条件夺回。
            el.removeAttribute('data-final')
            el.style.animation = 'none'
            el.style.backgroundImage = 'none'
            el.style.backgroundColor = '#2f6fd0'          // 清掉完成态的 #8a6d1f / #2e7d32 残留
            el.style.pointerEvents = 'auto'
            el.style.cursor = 'pointer'
            el.setAttribute('data-dshap-clickable', '1')
            function row(attr, css) {
              var r = null
              try { r = el.querySelector('[' + attr + ']') } catch (_q) { r = null }
              if (r === null) { r = document.createElement('div'); r.setAttribute(attr, '1'); r.style.cssText = css; el.appendChild(r) }
              return r
            }
            function cell(host, attr, css) {
              var c = null
              try { c = host.querySelector('[' + attr + ']') } catch (_q2) { c = null }
              if (c === null) { c = document.createElement('span'); c.setAttribute(attr, '1'); c.style.cssText = css; host.appendChild(c) }
              return c
            }
            // 刀178 配套：原 height:21px;overflow:hidden 会把放大后的叉（34px）上下裁掉，
            //   故放开为 min-height:36px;overflow:visible。文字位仍在一行内，未删任何内容。
            var row1 = row('data-dshap-row1', 'display:flex;align-items:center;gap:10px;min-height:36px;overflow:visible;')
            var sec = cell(row1, 'data-dshap-sec', 'font-size:15px;font-weight:700;color:#fff !important;font-variant-numeric:tabular-nums;flex:0 0 auto;')
            cell(row1, 'data-dshap-gap', 'flex:1 1 auto;min-width:0;')
            // 【第一百七十八刀·用户原话「把这个叉做大一点」(截图 pic-1209-2230-86f43c63.png 红框)】
            //   原 font-size:12px;padding:3px 10px ⇒ 实测命中区仅约 20×26，低于尺子02 要求的 ≥32px。
            //   现在字号 12→18px、padding 撑到最小 34×34（min-width/min-height + inline-flex 居中）。只加不减。
            var cx = cell(row1, 'data-dshap-cancel', 'pointer-events:auto;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:34px;min-height:34px;padding:4px 12px;border-radius:14px;background:rgba(0,0,0,.34);font-size:18px;line-height:1;font-weight:600;color:#fff !important;flex:0 0 auto;')
          cx.textContent = '\u2715'
           // 【第一百八十六刀·用户原话「它还是不能关」】读数：全文只有 3 处引用这颗 ✕（建它、完成态放行、注释），
           //   **没有任何一处给它绑 click**——它一直靠父条的冒泡才生效，而完成态把父条 pointerEvents 设成 none，
           //   于是「看得见、点不动」。这里给它绑自己的监听：先 stopPropagation（不再走父条那套），
           //   任务还在跑就照常 progCancel()（保留「停就是硬停」语义），然后把这条提示当场摘掉。
           if (cx.getAttribute('data-x-bound') !== '1') {
             cx.setAttribute('data-x-bound', '1')
             cx.addEventListener('click', function (evX) {
               try { evX.preventDefault(); evX.stopPropagation() } catch (_x186a) { }
               var _wasRunning = false
               try { _wasRunning = !!progEta._running } catch (_x186b) { }
               try { if (_wasRunning) progCancel() } catch (_x186c) { }
               try { var eX = progNode(); if (eX !== null && eX.parentNode) eX.parentNode.removeChild(eX) } catch (_x186d) { }
               try { localStorage.setItem('dshap.progClosed', JSON.stringify({ at: Date.now(), wasRunning: _wasRunning })) } catch (_x186e) { }
             })
           }
          // 【第一百四十六刀】每帧把 ✕ 的真实矩形报出去（外扩 6px），供全局坐标兜底判定。
          //   用户原话【红框里面的叉你让它起作用大哥，你让它可以点啊】。
          try { var _rc146 = cx.getBoundingClientRect(); if (_rc146.width > 0) window.__dshapCancelRect =
            { x: _rc146.left - 6, y: _rc146.top - 6, w: _rc146.width + 12, h: _rc146.height + 12, t: Date.now() } } catch (_gr146) { }
            if (cx.getAttribute('data-bound') !== '1') {
              cx.setAttribute('data-bound', '1')
              cx.addEventListener('click', function (evC) { try { evC.preventDefault(); evC.stopPropagation() } catch (_e3) { }; try { progCancel() } catch (_e4) { } })
            }
            var row2 = row('data-dshap-row2', 'display:flex;align-items:center;gap:10px;height:16px;overflow:hidden;')
            var track = null
            try { track = row2.querySelector('.dshap-prog-track') } catch (_q3) { track = null }
            if (track === null) {
              track = document.createElement('div')
              track.className = 'dshap-prog-track'
              track.style.cssText = 'position:relative;flex:1 1 auto;min-width:0;height:8px;border-radius:5px;background:rgba(255,255,255,.26);overflow:hidden;'
              var fill0 = document.createElement('div')
              fill0.setAttribute('data-dshap-fill', '1')
              fill0.style.cssText = 'height:100%;width:0%;border-radius:5px;background:#fff;transition:width .18s linear;'
              track.appendChild(fill0)
              row2.insertBefore(track, row2.firstChild)
            }
            var lab = cell(row2, 'data-dshap-plabel', 'font-size:12px;font-weight:500;color:#fff !important;opacity:.78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1 1 auto;min-width:40px;font-variant-numeric:tabular-nums;')
            var pv = cell(row2, 'data-dshap-pct', 'font-size:13px;font-weight:700;color:#fff !important;flex:0 0 auto;min-width:40px;text-align:right;font-variant-numeric:tabular-nums;')
            if (progEta._t0 !== undefined) sec.textContent = '已等 ' + ((Date.now() - progEta._t0) / 1000).toFixed(1) + ' 秒'
            if (typeof pct === 'number' && isFinite(pct)) {
              var f = null
              try { f = track.querySelector('[data-dshap-fill]') } catch (_q4) { f = null }
              if (f !== null) f.style.width = Math.max(0, Math.min(100, pct)) + '%'
              try { pv.textContent = Math.round(pct) + '%' } catch (_pv) { }
              progEta._lastPct = pct
            }
            lab.textContent = label || ''
            return
          } catch (_) { /* ignore */ }
        }
        function progTick(pages, ms) {
          // 【第一百三十八刀·收编】同上，不再 textContent 抹结构；只更新文字位（翻页数照报）。
          try {
            var elt = progNode()
            if (elt === null || elt.hasAttribute('data-final')) return
            progShow('正在定位批注… 已翻 ' + pages + ' 页 · ' + ms + ' ms', undefined)
          } catch (_) { /* ignore */ }
        }
        // 2026-12-01 C：官方翻页等待时给「距目标约 N 页 · 预计还要 M 秒」。
        //   只读已挂行的锚键 seq 做参考读数，算不出就退回原文案；不影响任何跳转逻辑。
        //   宿主每页固定 200 条（asar 实证 JUMP_PAGE_MESSAGES=200），按最老行 seq 下降速度估剩余。
        // 【第四十九刀·2026-12-05 百分比＋诊断外露】用户原话「跳很远的时候给到人信息一个进度条，大概百分之
        //   比就行……下面像你截图里那些计算的东西也可以暴露出来」。原先 pill 只有「已翻 N 页」，人在远跳转
        //   面前只能看它转圈猜。现在：pill 里填一条真实百分比进度（按已搬窗口次数算，封顶 95%，到位才 100%），
        //   下面第二行小字把仪表数字直接念出来（行数 rows / 插件本次占用 ms / 挂起网络请求），
        //   这样"慢在宿主挂行还是慢在我自己扫"当场可读，不用再来回截图给我。
        function progPct(pct, label, diag) {
          // 【第一百三十八刀·收编】只走同一个渲染器，别再各写各的。
          try { progShow(label || '', (typeof pct === 'number' && isFinite(pct)) ? pct : undefined) } catch (_) { /* ignore */ }
        }
        // 把仪表数字拼成一行诊断（只读盘上已有读数，不新增任何采集）。
        function progDiag() {
          try {
            var f = (window.__dshapFreeze && window.__dshapFreeze.length) ? window.__dshapFreeze[window.__dshapFreeze.length - 1] : null
            var net = (window.__dshapNet && window.__dshapNet.length) ? window.__dshapNet.length : 0
            var rows = document.querySelectorAll('[data-chat-flow-kind]').length
            return 'rows=' + rows + (f ? ' · 最近冻结' + f.ms + 'ms(插件占' + f.inPlug + 'ms)' : '') + ' · 挂起请求=' + net
          } catch (_) { return '' }
        }
// 【第一百三十六刀·2026-12-07】取代第133刀那套"已等时间÷历史中位"的时间刻度。
        //   那条路实测被否（用户原话「每一次往回闪到30%，然后闪回，下一步又从零走到30%」）——
        //   因为喂进来的 waitedMs 每轮归零。现在百分比只按**轮次**算，与耗时无关。
        //   dshap.jumpSplitHist 仍在累积（@L4971），但只作离线诊断用，进度条不再读它。
        function progStartClock() {
          // 【第一百四十刀·秒表改算法】用户原话「你显示什么已等待200多秒，我现在等了200多秒了嘛，累积的也不对呀」。
          //   实测病根：_t0 全文件只有 @L4676 一处赋值，不走那条入口的路径沿用上次 _t0 ⇒ 秒数跨次续涨；
          //   且心跳 setInterval 一旦起来从不自杀。现在：① 每次开始都重新起算 ② 不跑了就自己 clearInterval。
          try {
            progEta._t0 = Date.now()
            progEta._running = true
            progEta._finishedAt = 0   // 【第一百四十四刀】新跳转开始，解除上一次的完成封锁
            if (progEta._clock !== undefined) return
            progEta._clock = setInterval(function () {
              try {
                if (progEta._running !== true || progEta._t0 === undefined) {
                  try { clearInterval(progEta._clock) } catch (_z1) { }
                  try { delete progEta._clock } catch (_z2) { progEta._clock = undefined }
                  return
                }
                var s136 = null
                try { s136 = document.querySelector('#dshap-prog [data-dshap-sec]') } catch (_q9) { s136 = null }
                if (s136 !== null) s136.textContent = '已等 ' + ((Date.now() - progEta._t0) / 1000).toFixed(1) + ' 秒'
              } catch (_c2) { /* ignore */ }
            }, 100)
          } catch (_c1) { /* ignore */ }
        }
        function progStopClock() {
          // 【第一百四十刀】停表＝连 _t0 一起清掉：不留"上次那趟的起点"，杜绝跨次累积。
          try {
            if (progEta._clock !== undefined) { clearInterval(progEta._clock); progEta._clock = undefined }
            progEta._running = false
            progEta._t0 = undefined
          } catch (_) { /* ignore */ }
        }
        function progEstMs() {
          // 【第一百四十二刀】用户要的百分比分母＝「这次大概要多少秒」，不是数据条数。
          //   取最近 10 次实测 (io+tail) 的中位数；样本不足 3 次时给 45 秒兜底（实测一次远跳 total 47.2 秒）。
          try {
            var h = []
            try { h = JSON.parse(localStorage.getItem('dshap.jumpSplitHist') || '[]') } catch (_hp) { h = [] }
            if (!Array.isArray(h)) h = []
            var tot = []
            for (var i = 0; i < h.length; i++) {
              var it = Number(h[i] && h[i].io), tl = Number(h[i] && h[i].tail)
              // 【第一百四十三刀】两种记法都收：老的分段 {io,tail}，和新的整趟 {total}（progEnd 公共出口记的）
              var v = (it > 0 && tl >= 0) ? (it + tl) : Number(h[i] && h[i].total)
              if (v > 500 && v < 600000) tot.push(v)
            }
            progEta._estSamples = tot.length
            //   判据随需求改（第 2 次）：原要求 ≥3 条才敢用，但用户要的是「跑一轮就估出来」
            //   ⇒ 有 1 条就用它，兜底 45 秒只在一条都没有时用。
            if (tot.length === 0) { progEta._estFallback = true; return 45000 }
            tot.sort(function (a, b) { return a - b })
            progEta._estFallback = false
            return Math.max(3000, tot[Math.floor(tot.length / 2)])
          } catch (_) { progEta._estFallback = true; return 45000 }
        }
        function progEta(waitedMs, targetSeq) {
          // 【第一百四十刀】倒数/速率删除（用户原话「等待的预估时间也不准…不是重点」）。
          //   保留：分母锁死(131)、宿主 baseSeq 补锁(138)、只进不退、搬完给满 100%(139)。
          if (progEta._abort === true) return
          // 【第一百四十四刀·封锁窗】完成消息写出后 5 秒内，本函数一律不再画进度态。
          //   否则轮询下一拍就把「✓ 到了」刷回「预计 ~N 秒 · …」＋蓝条＋取消钮（截图实测）。
          if (progEta._finishedAt && Date.now() - progEta._finishedAt < 5000) return
          try {
            var nowMin = 0
            try {
              var rows136 = document.querySelectorAll('[data-chat-anchor-key]')
              for (var i136 = 0; i136 < rows136.length; i136++) {
                var v136 = parseInt(String(rows136[i136].getAttribute('data-chat-anchor-key') || '').replace(/\D/g, ''), 10)
                if (isFinite(v136) && v136 > 0 && (nowMin === 0 || v136 < nowMin)) nowMin = v136
              }
            } catch (_sc) { nowMin = 0 }
            try { if (progEta._hostNow > 0 && (nowMin === 0 || progEta._hostNow < nowMin)) nowMin = progEta._hostNow } catch (_hn) { }
            var lock = progEta._lock131 || 0
            if (!(lock > 0) && progEta._needLock === true) {
              var _lk138 = (progEta._hostNow > 0) ? progEta._hostNow : nowMin
              if (_lk138 > 0) { lock = _lk138; progEta._lock131 = lock; progEta._needLock = false }
            }
            if (!(lock > 0) || !(targetSeq > 0)) { progShow('正在加载这段历史…', undefined); return }
            var span = lock - targetSeq
            if (span <= 0) { progShow('已在目标附近', 100); return }
            var moved = (nowMin > 0 && nowMin < lock) ? (lock - nowMin) : 0
            if (moved > span) moved = span
            if (!(progEta._segMax >= moved)) progEta._segMax = moved
            else moved = progEta._segMax
            var left = span - moved
            // 【第一百四十二刀·时间口径】分子＝秒表已走，分母＝预估总时长（历史中位数）。
            //   数据搬完(left<=0)不再直接给 100%：实测渲染尾 tail 最长 ≈31 秒还没跑，那时给 100% ＝ 骗人。
            if (!(progEta._est > 0)) progEta._est = progEstMs()
            var _el142 = (progEta._t0 !== undefined) ? (Date.now() - progEta._t0) : 0
            var _p143 = Math.max(0, Math.min(99, Math.round(_el142 / progEta._est * 100)))
            // 【第一百四十三刀·单调闸】用户原话「往上走的正常百分比应该有的样子」。
            //   分母可能中途被重算、_t0 在 @L4676/@L5407 各设一次 ⇒ 裸算会倒退。取本趟历史最大值封顶。
            if (!(progEta._pctMax >= _p143)) progEta._pctMax = _p143
            var pct = progEta._pctMax
            var totTurns = Math.max(1, Math.ceil(span / 200)), doneTurns = Math.floor(moved / 200)
            if (doneTurns > totTurns) doneTurns = totTurns
            // 【第一百四十一刀】left==0 时数据已经到位，卡着的其实是宿主重绘尾巴（实测最长 ≈31 秒）。
            //   这时候写「还差约 0 条」＝看着像坏了；照实说在等什么。
            // 【第一百五十三刀·预计不许低于已等】用户读数【已等 17.9 秒 / 条上写预计 ~3 秒】＝差 6 倍。
            //   progEstMs() 的下限是 Math.max(3000, 中位数)，历史里只要有一条"近跳"短样本，估计就贴在 3 秒地板上；
            //   而近跳/远跳本来差一个数量级，同一个数不可能同时对。这里不猜新公式，只做一件不会错的事：
            //   你已经等了多久，预计就至少是多少 —— 数字会随等待往上抬，绝不再出现"预计3秒等了18秒"。
            //   措辞照用户要求保持「预计 ~N 秒」，不写"未知时长"这类吓人的话。百分比分母不动（单调闸语义不变）。
            var _estLive153 = progEta._est
            if (_el142 > _estLive153) _estLive153 = _el142
            var _estS = Math.round(_estLive153 / 1000)
            var _tailTxt = left <= 0 ? '数据已到，界面重绘中' : ('还差约 ' + left + ' 条')
            // 【第一百七十七刀·判据随需求改（第 1 次）】用户原话「我在顶上要的那个状态显示就是差不多是这个意思
            //   （图：17% 约剩 10 分 20 秒），你那些信息也可以留着」。刀140 我按当时那句「预估时间也不准…不是重点」
            //   把 ETA 删了，现在按新口径加回来：**不用 progEstMs() 的历史中位数**（那正是"预计3秒等了18秒"的来源），
            //   改用实测速率推：总时长 ≈ 已等 ÷ (百分比/100)，剩余 = 总 − 已等。pct 单调、已等在涨 ⇒ 数字只会越跑越准，
            //   绝不倒退；pct 还没起来时不瞎报，写「约剩 计算中…」。
            //   【同日补·用户原话「以后我没让你去除的东西，不能给我去除，也不能给我瞎改」】
            //   上一版我把「预计 ~N 秒」整段**替换**掉了＝擅自去除。现按"只叠加不删"改回：
            //   预计、约剩、尾部诊断三段并存；刀140 删掉的倒数/速率**仍然不加**（那句原话未被撤回，也不许我再猜）。
            var _remTxt177 = '约剩 计算中…'
            try {
              if (left <= 0) { _remTxt177 = '约剩 收尾中' }
              else if (pct >= 3 && _el142 > 500) {
                var _tot177 = _el142 / (pct / 100)
                var _remS177 = Math.max(0, Math.round((_tot177 - _el142) / 1000))
                if (!(progEta._remMax >= _remS177)) progEta._remMax = _remS177
                _remS177 = progEta._remMax
                _remTxt177 = (_remS177 >= 60)
                  ? ('约剩 ' + Math.floor(_remS177 / 60) + ' 分 ' + (_remS177 % 60) + ' 秒')
                  : ('约剩 ' + _remS177 + ' 秒')
              }
            } catch (_r177) { }
            progShow('预计 ~' + _estS + ' 秒 · ' + _remTxt177 + ' · ' + _tailTxt, pct)
          } catch (_) { /* ignore */ }
        }
        // 【第一百三十三刀·取消开关】用户原话「我点过之后去做其他事情，上面这个进度条一直在这是不对的，
        //   我应该有一个停止标注插件去做这件事情的一个开关，关掉它就不做了」。
        //   点取消 = ①立标志让轮询与续翻循环当拍退出 ②条子变「已取消」并自动消失 ③落盘一条 dshap.jumpAbort。
        //   诚实边界：宿主自己已经发出的那个加载请求撤不回来，这里停的是"我不再等它、不再搬下一段、结果到了也丢"。
        function progCancel() {
          try {
            progEta._abort = true
          // 【第一百三十七刀】全局取消标志：原来只有 progEta._abort 且被 @L5086 一拍就清掉，
          //   翻页链/接力链根本不认它 ⇒ 用户点了等于没反应（原话「那个取消没有用」）。
          try { window.__dshapJumpAbort = Date.now() } catch (_ga) { }
            // 【第一百四十刀·硬停】用户原话「停就是硬停啊？那不然这个取消是什么作用」。
            //   这里把跳转期登记的 setTimeout/rAF 全部 clear——不是等它们跑到检查点，是当场掐掉。
            var _kn140 = 0
            try { _kn140 = jKillAll() } catch (_kk) { }
            try { if (progEta._searchTimer !== undefined) { clearTimeout(progEta._searchTimer); progEta._searchTimer = undefined } } catch (_st) { }
            try { localStorage.setItem('dshap.jumpKill', JSON.stringify({ at: Date.now(), timers: _kn140 })) } catch (_kj) { }
          progEta._running = false
          progStopClock()            // 【第一百三十六刀】取消后秒表停
            progEta._start = undefined
            progEta._last = undefined
            try { localStorage.setItem('dshap.jumpAbort', JSON.stringify({ at: Date.now(), waitedMs: (window.__dshapJumpWait || 0) })) } catch (_ja) { }
            progEnd('已取消 · 这次不再继续加载这段历史', 4000)
          } catch (_pcancel) { }
          return true
        }
        // 【第一百四十六刀·取消口兜底D·坐标命中】用户原话【在是点不了，你那个可能是热区描绘得不对吧】。
        //   不看 e.target、不看 pointer-events、不看谁盖在上面：只问一件事——鼠标按下的坐标落在 ✕ 的矩形里就算。
        //   这样 progEnd 那一帧把 pointerEvents 设成 'none'（@L5713）也挡不住取消。捕获阶段绑一次，不随 pill 重建丢失。
        try {
          document.addEventListener('mousedown', function (evX146) {
            try {
              var R = window.__dshapCancelRect
              var P = null; try { P = document.getElementById('dshap-prog') } catch (_gp147) { }
              // 【第一百四十七刀】判活改成【pill 还在 DOM 里】：旧的 1.2 秒矩形新鲜度窗在「99% · 界面重绘中」
              //   阶段会过期（progShow 那时已不再刷新），导致用户真按了也被判成「没在跑」——用户原话【那个叉还是点不了】。
              var x = evX146.clientX, y = evX146.clientY, hit = false, why = 'noRect'
              if (P === null) why = 'noPill'
              else if (R) {
                if (x >= R.x && x <= R.x + R.w && y >= R.y && y <= R.y + R.h) { hit = true; why = 'hit' } else why = 'miss'
              }
              // 记账：最近 8 次按下的判定明细，读盘即可区分【事件没来】/【坐标没命中】/【条已不在】
              try {
                var _hh = []; try { _hh = JSON.parse(localStorage.getItem('dshap.crossHit') || '[]') } catch (_hp) { _hh = [] }
                if (!Array.isArray(_hh)) _hh = []
                _hh.push({ at: Date.now(), x: x, y: y, why: why, rw: R ? Math.round(R.w) : -1, rh: R ? Math.round(R.h) : -1,
                  rx: R ? Math.round(R.x) : -1, ry: R ? Math.round(R.y) : -1, age: R ? (Date.now() - (R.t || 0)) : -1 })
                while (_hh.length > 8) _hh.shift()
                localStorage.setItem('dshap.crossHit', JSON.stringify(_hh))
              } catch (_wh) { }
              if (hit) {
                try { evX146.preventDefault(); evX146.stopPropagation() } catch (_pd146) { }
                try { progCancel() } catch (_pc146) { }
              }
            } catch (_mm146) { /* ignore */ }
          }, true)
        } catch (_ad146) { }
        // 【第一百三十四刀·取消口兜底C】Esc 键取消本次跳转。不依赖 pill 的任何节点存在,
        //   只在有跳转在跑时才拦（progEta._running 由轮询置位/退出时清），平时完全不干扰输入框。
        try {
          document.addEventListener('keydown', function (evEsc) {
            try {
              if (evEsc.key !== 'Escape') return
              if (progEta._running !== true) return
              evEsc.preventDefault()
              progCancel()
            } catch (_esc1) { /* ignore */ }
          }, true)
        } catch (_esc0) { /* ignore */ }
        // ===== 2026-12-01 A'（用户拍板「能快速跳到那个地方就做，不要开新窗口」）=====
        // 空闲预热：页面闲置时借官方 loadThrough 把历史提前翻到本会话批注的最小 seq，
        // 之后点任何批注＝目标行早已挂出＝直达。一滚动/打字即暂停；宿主 loadingOlder
        // 守卫保证与手动翻页不冲突；拿不到 __dshapLoadThrough 窄口子就永不启动。
        var warmIdle = { act: 0 }
        var warmLoop = { tgt: 0, n: 0 }   // 2026-12-02 退避计数：同一目标连撞次数（见下方 warmLoop.n>4 停手）
        function warmSeqScan(getter) {
          var mn = 0
          try {
            var arr = getter()
            for (var i = 0; i < arr.length; i++) {
              var sk = String(arr[i] || '')
              if (sk === '') continue
              // 2026-12-02 真凶修复（用户实测慢路仍 5~12s）：旧版只取 seqKey 第一个数字段，键
              //   `s14:assistant-step96:33` 会算成 14（会话内序号），而真实位置是 96 → 预热一直往
              //   seq=14 翻、永远热不到标注那块，点击只能冷翻页。与跳转主路同口径：先用轮次表
              //   annResolveAnchor 纠正成真实 seq，拿不到才退回首个数字段。
              var v = 0
              try { var rj = annResolveAnchor(sk); if (rj !== null && rj.seq > 0) v = rj.seq } catch (_r) { /* 摸不到轮次表走回落 */ }
              if (!(v > 0)) { var m = /(\d+)/.exec(sk); if (m === null) continue; v = parseInt(m[1], 10) }
              if (isFinite(v) && v > 0 && (mn === 0 || v < mn)) mn = v
            }
          } catch (_) { /* ignore */ }
          return mn
        }
        // 2026-12-02 用户「干等二三十秒没反馈，做个进度条，跑完就能秒到」：预热专用独立进度 pill。
        //   与跳转 pill(dshap-prog) 分开，互不抢节点；pointer-events:none 绝不挡操作。
        function warmPill(label, done) {
          try {
            var el = document.getElementById('dshap-warm-pill')
            // 2026-12-02 修闪烁（用户截图「预热完成 pill 一直闪」）：done 态非幂等——每拍 setInterval
            //   都进来重排一个 3.2s 后删元素的 setTimeout，删完下一拍又新建 → 显示/消失循环＝闪。
            //   已完成且元素还在＝直接返回，不重建、不再排定时器；只在首次进入 done 时排一次删除。
            if (done === true && el !== null && el.getAttribute('data-done') === '1') return
            // 2026-12-02 修闪烁第二刀（用户「重启了还在闪」）：上面那道只挡"元素还在"，挡不住
            //   "3.2s 删完 → 下一拍 el===null → 又新建"。加会话级一次性标志 _finished：完成提示
            //   弹过一次并排定删除后，本会话永不再建（滚动/换会话复位也不重弹，避免反复闪）。
            if (done === true && warmPill._finished === true) return
            if (el === null) {
              el = document.createElement('div')
              el.id = 'dshap-warm-pill'
              // 【第一百二十八刀】用户原话「一个条就行…要么就一直放到顶上」：这是第三个条(预热 pill),
              //   原先钉右下 bottom:140px,与进度条不同处＝同屏两个条各占一角看着像跳来跳去。统一到顶部居中同一坐标。
              el.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:2147483647;min-width:200px;padding:9px 13px;border-radius:20px;font-size:13px;font-weight:600;color:#fff;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.45);background-size:200% 100%;'
              // 【第十六刀·2026-12-04 时间进度条】用户原话「绿色的改成时间进度条」（截图：绿条「✓ 预热完成 · 现在点必秒到」）。
              //   我的判断：那句「现在点必秒到」是**承诺**，它反复落空还钉在屏幕上＝最招人烦的东西。
              //   改成正经的时间进度条：标题一行 + 底槽填充条，填充宽度＝已用时间／预算，跑完填满 100% 再消失。
              //   预算 20s 不是我拍的，取自他控制台实测读数 `[预热] … 耗时=20156ms`。
              el.innerHTML = '<b data-warm-txt style="display:block"></b><div style="height:4px;border-radius:10px;background:rgba(255,255,255,.28);margin-top:7px;overflow:hidden"><i data-warm-bar style="display:block;height:100%;width:0%;border-radius:10px;background:#fff;transition:width .3s linear"></i></div>'
              document.body.appendChild(el)
            }
            if (done === true) {
              el.style.animation = 'none'
              el.style.backgroundImage = 'linear-gradient(90deg,#1f9d55,#37c46f)'
              // 第十八刀：用户截图抓到「✓ 预热完成 · 用时 0.0s」——完成态先于跑动态触发时 _t0 还没赋值，
              //   于是报了个假数。规则：没真量过时间就不印「用时」，宁可少一句也不编。
              var _wt = el.querySelector('[data-warm-txt]'), _wb = el.querySelector('[data-warm-bar]')
              var _wmv = warmPill._t0 ? (Date.now() - warmPill._t0) : 0
              var _doneTxt = (_wmv > 500 ? '✓ 预热完成 · 用时 ' + (_wmv / 1000).toFixed(1) + 's' : '✓ 预热完成')
              if (_wt !== null) _wt.textContent = _doneTxt
              else el.textContent = label || _doneTxt
              if (_wb !== null) _wb.style.width = '100%'
              try { setTimeout(function () { try { if (el.parentNode && el.getAttribute('data-done') === '1') el.parentNode.removeChild(el) } catch (_e) {} }, 3200) } catch (_) {}
              el.setAttribute('data-done', '1')
              warmPill._finished = true   // 2026-12-02 闪烁第二刀：完成提示只弹这一次，删后不再重建
            } else {
              el.removeAttribute('data-done')
              el.style.animation = 'dshap-prog-slide 1.1s linear infinite'
              el.style.backgroundImage = 'linear-gradient(90deg,#8a6d1f,#d9b23a 45%,#8a6d1f)'
              // 第十六刀：跑动态 = 时间进度条（每拍刷新秒数，填充按 已用/20s 走到最多 95%，留 5% 给"完成"那一下）
              if (!warmPill._t0) warmPill._t0 = Date.now()
              var _wt2 = el.querySelector('[data-warm-txt]'), _wb2 = el.querySelector('[data-warm-bar]')
              var _us = Date.now() - warmPill._t0
              if (_wt2 !== null) _wt2.textContent = (label || '预热历史批注…') + ' ' + (_us / 1000).toFixed(1) + 's'
              else el.textContent = label || '预热历史批注…'
              if (_wb2 !== null) _wb2.style.width = Math.min(95, _us / 200) + '%'
            }
          } catch (_) { /* 画不出来不影响预热 */ }
        }
        setInterval(function () {
          try {
            // 【第二十九刀·2026-12-05 预热断粮刀（闸提到最前）】用户原话：「还是一样，激活区之外会卡死」＋「切过后视图会很卡，我打字会有延时」
            //   ＋ 历史读数「一直在显示官方加载上下文，超过半分钟」「IO加载=9800ms 占 81%（病=宿主逐页翻页）」。
            //   病形：这个空闲预热器每 2 秒一拍调宿主 loadThrough，把虚拟滚动窗口**硬翻到激活区之外**去提前挂历史批注；
            //   宿主每次都要重载＋重排整片区域 ⇒ 你正在看/正在打字的当前区被后台反复拽走＝卡死。
            //   下面 scroll/keydown 复位只把 warmLoop.n 归零，归零后又能动满 30 拍 ⇒ 永远停不下来。
            //   改法＝**预热默认关**（它只是"点击时少等几秒"的优化，不是功能；手动跳转那条路一条没动，照样能翻到历史）。
            //   要开回来：localStorage.setItem('dshap.warm','1') 后重开。与第十刀断粮同口径。
            try { if (localStorage.getItem('dshap.warm') !== '1') { if (!window.__dshapWarmOff) { window.__dshapWarmOff = 1; console.log('[预热] 空闲预热已关（第二十九刀·默认断粮）→ 不再后台翻你的窗口；要开：localStorage dshap.warm=1'); try { warmPill('', true) } catch (_w0) {} } return } } catch (_wl) { return }
            if (document.hidden) return
            if (Date.now() - warmIdle.act < 1500) return   // 2026-12-02 用户「2~3秒还是久，争取一秒内」：6s→3s→1.5s，预热更激进
            if (typeof window.__dshapLoadThrough !== 'function') return
            var sidW = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
            if (sidW === '') return
            var tgt = warmSeqScan(function () {
              var a = JSON.parse(localStorage.getItem('dshap.items.' + sidW) || '[]')
              return a.map(function (x) { return x && x.seqKey })
            })
            if (tgt === 0) return
            var old = warmSeqScan(function () {
              var rs = document.querySelectorAll('[data-chat-anchor-key]')
              var out = []
              for (var i = 0; i < rs.length; i++) out.push(rs[i].getAttribute('data-chat-anchor-key'))
              return out
            })
            if (old === 0 || old <= tgt) { warmPill('', true); return }
            // 2026-12-02 用户读数「一直在显示官方加载上下文，超过半分钟」＋控制台证实 loadThrough
            //   返回却没把目标行挂出来：旧版每拍无脑再撞同一目标 → 和跳转链抢宿主单飞、看着像死循环。
            //   现在同一目标最多连撞 4 拍；没进展就停，用户一滚动/一键（warmIdle 更新）自动复位重试。
            if (warmLoop.tgt === tgt) { warmLoop.n++ } else { warmLoop.tgt = tgt; warmLoop.n = 1 }
            // 2026-12-02 预热增强（用户读数 IO加载=9800ms 占 81%，病=宿主逐页翻页；旧上限 4 拍=8s
            //   对长会话不够热完就停手，点击时仍未挂出→又走 9.8s 冷翻页）。放宽到 30 拍(每拍2s≈60s 预热窗)，
            //   覆盖长会话；滚动/按键仍即时复位(warmLoop.n=0)，不打断手动操作。
            if (warmLoop.n > 30) return
            console.log('[预热] 翻向 seq=' + tgt + '（当前最小=' + old + '，第 ' + warmLoop.n + ' 拍）')
            try { var _wp = Math.max(1, Math.ceil((old - tgt) / 200)); warmPill('预热历史批注… 距目标约 ' + _wp + ' 页', false) } catch (_w) {}
            var pr = window.__dshapLoadThrough(tgt)
            if (pr === null || pr === undefined) { warmIdle.act = Date.now(); return }
            if (typeof pr.catch === 'function') pr.catch(function () { warmIdle.act = Date.now() })
          } catch (_) { /* ignore */ }
        }, 2000)   // 2026-12-02 用户要更快：4s→2s 一拍，热得更快（每拍只做几次本地扫描+一次翻页调用，成本可忽略）
        try {
          window.addEventListener('scroll', function () { warmIdle.act = Date.now(); warmLoop.n = 0 }, { capture: true, passive: true })
          window.addEventListener('keydown', function () { warmIdle.act = Date.now(); warmLoop.n = 0 }, true)
        } catch (_) { /* ignore */ }
        // 【自动缓存刀·2026-12-12 用户原话「全部激活改为全部缓存…把这个方法套用到所有其他任何对话里面」】
        //   读数定罪：流畅这条 dshap.warmDb{n:168}（正文已在 IndexedDB）；卡那条 annotation_02 零缓存 ⇒ 跳转只能现场让宿主搬页，
        //   clickLog 实测 rows 131→2360、jumpStat/seen 零记录＝主线程被搬页压死。
        //   「全部激活」真身＝TC0.harvestAll()＝走 /api/session/page 后台取文，**不翻窗口**（会拽窗口的是 dshap.warm 空闲预热，那个默认已关）。
        //   做法＝每 4 秒看一眼 sid：换了会话、界面静置 8 秒、该会话有批注且没跑过 → 后台补采一次。只碰当前 sid 自己的桶。
        //   关：localStorage.dshap.autoCache='off'
        var autoCache = { sid: '', at: 0, done: {} }
        setInterval(function () {
          try {
            if (String(localStorage.getItem('dshap.autoCache') || '') === 'off') return
            if (document.hidden) return
            var sidAC = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
            if (sidAC === '') return
            if (autoCache.sid !== sidAC) { autoCache.sid = sidAC; autoCache.at = Date.now() }
            if (autoCache.done[sidAC]) return
            if (Date.now() - (autoCache.at || 0) < 8000) return
            try { if (Date.now() - warmIdle.act < 4000) return } catch (_) { /* ignore */ }
            var TC1 = null; try { TC1 = window.__dshapTextCache } catch (_) { TC1 = null }
            if (!TC1 || typeof TC1.harvestAll !== 'function' || typeof TC1.state !== 'function') return
            var st1 = null; try { st1 = TC1.state() } catch (_) { st1 = null }
            if (st1 && st1.running) return
            var nIt = 0
            try { nIt = (JSON.parse(localStorage.getItem('dshap.items.' + sidAC) || '[]') || []).length } catch (_) { nIt = 0 }
            autoCache.done[sidAC] = 1
            if (nIt === 0) return
            try { localStorage.setItem('dshap.autoCache', JSON.stringify({ sid: sidAC, items: nIt, at: Date.now() })) } catch (_) { /* ignore */ }
            try { TC1.harvestAll(function () { /* 结果由 dshap.warmDb 读数反映 */ }) } catch (_) { /* ignore */ }
          } catch (_) { /* 自动补采任何出错都不得影响界面 */ }
        }, 4000)
        // 2026-12-02 用户读数「上一个对话的加载框到现在还在跑，关不掉」：跳转被打断/换会话时
        // 收尾没被叫到，胶囊成孤儿。看门狗：转圈超过 45 秒还没落定（data-final）就清掉。
        setInterval(function () {
          try {
            var pel = document.getElementById('dshap-prog')
            if (pel === null || pel.getAttribute('data-final') === '1') return
            var born = parseInt(pel.getAttribute('data-born') || '0', 10)
            if (born === 0) { pel.setAttribute('data-born', String(Date.now())); return }
            if (Date.now() - born > 45000 && pel.parentNode) pel.parentNode.removeChild(pel)
          } catch (_) { /* ignore */ }
        }, 5000)
        function progEnd(finalMsg, dwellMs) {
          progEta._running = false   // 【第一百三十四刀】本次跳转结束，Esc 交还给页面
          // 【第一百七十九刀·编号徽标一个都不出的真账】盘上读数：reachRect=2 / skipView=2 / chipOK=0
          //   ⇒ 两条有坐标锚的标注**全部**被 hostLocalRects('scrollBody') 判成「视口外」；而 CSS Highlight
          //   不需要坐标所以高亮画上了(painted=4)、徽标全军覆没＝用户看到的「跳过去了但看不到我的标注」。
          //   病形＝结论写出时宿主还在平滑滚动，chipTop 与容器矩形瞬时错位。这里在 ✓/✗ 共同出口统一补
          //   两轮装饰（250ms／800ms，走既有节流口 scheduleDecorateAll），只加不减，失败不影响既有行为。
          try {
            setTimeout(function () { try { scheduleDecorateAll() } catch (_d179a) { } }, 250)
            setTimeout(function () { try { scheduleDecorateAll() } catch (_d179b) { } }, 800)
          } catch (_d179) { }
          // 【第一百四十三刀·样本必须记在公共出口】用户要的"跑一轮就估出来"此前不成立：
          //   旧埋点只在锚键命中那条窄路径写，实测 localStorage 里 jumpSplitHist 值记录为 0 条。
          //   这里把条上那条时间轴走过的秒数直接记账（用 _t0 做去重键，progEnd 被重复调也只记一次）。
          try {
            if (progEta._t0 !== undefined) {
              var _h143 = []
              try { _h143 = JSON.parse(localStorage.getItem('dshap.jumpSplitHist') || '[]') } catch (_hp1) { _h143 = [] }
              if (!Array.isArray(_h143)) _h143 = []
              var _last143 = _h143.length ? _h143[_h143.length - 1] : null
              if (!_last143 || _last143.at !== progEta._t0) {
                _h143.push({ total: Date.now() - progEta._t0, at: progEta._t0 })
                while (_h143.length > 10) _h143.shift()
                localStorage.setItem('dshap.jumpSplitHist', JSON.stringify(_h143))
              }
            }
          } catch (_r143) { /* ignore */ }
          progStopClock()            // 【第一百三十六刀】秒表跟着停
          // 【第一百三十五刀】收尾后取消口一并关掉：结果已经出来了，再点不该把「✓到了」变成「已取消」
          try {
            var elx135 = progNode()
            if (elx135 !== null) { elx135.style.pointerEvents = 'none'; elx135.style.cursor = 'default'; elx135.removeAttribute('data-dshap-clickable') }
            // 【第一百八十一刀·用户原话「右上角那个可以关的x 了？？」】上面那道"完成后整条不可点"
            //   是为了防「点一下 ✓到了 变成 已取消」，但它把右上角的 ✕ 一起掐死了（父元素 pointer-events:none，
            //   子元素收不到事件）。这里只把 ✕ 单独放行——CSS 允许子元素把自己的 pointer-events 设回 auto，
            //   正文区仍不可点，取消口恢复。只加不减，不动任何文案。
            try {
              var xb181 = elx135.querySelector('[data-dshap-cancel]')
              if (xb181 !== null) { xb181.style.pointerEvents = 'auto'; xb181.style.cursor = 'pointer' }
            } catch (_x181a) { }
          } catch (_cx135) { }
          dshapProgBeat(false)   // 【第一百二十七刀】收尾兜底停表（防止蓝条一直跳秒）
          // 2026-12-02 点击消失修复：加可选停留时长（毫秒），缺省仍 1400 ＝ 既有调用零影响。
          try {
            var el = progNode()
            if (el === null) return
            if (!finalMsg) { if (el.parentNode) el.parentNode.removeChild(el); return }
            el.setAttribute('data-final', '1')
            el.style.animation = 'none'
            el.style.backgroundImage = 'none'
            // 【第一百四十四刀·修判色】原判据 charAt(0)==='到' 从没命中过：真消息是「✓ 到了…」，
            //   首字符是勾 ⇒ 每次成功都刷成 #8a6d1f（用户说的「一会儿黄」的另一半就藏在这）。
            var _fm144 = String(finalMsg)
            el.style.backgroundColor = (/^[\u2713\u2714到]/.test(_fm144) && !/取消/.test(_fm144)) ? '#2e7d32' : '#8a6d1f'
            progEta._finishedAt = Date.now()   // 【封锁窗起点】5 秒内不许被进度写手复活
            el.textContent = String(finalMsg)
            // 【第一百八十三刀·用户原话「有黑色块的那个关闭的那个东西你也没动啊，那个叉你也没加呀」】
            //   上一刀(181)为什么等于没做：上面这行 ``el.textContent=...`` 会把整条的子节点**全部清空**，
            //   进度条 row1 里那颗旧的取消键跟着一起没了 ⇒ 我再去 querySelector('[data-dshap-cancel]') 必然是 null。
            //   这次在清空之后**当场重建一个真 ✕**：右上角、22×22、自己 pointer-events:auto（父条是 none，
            //   子元素可覆盖），点了就把这条提示摘掉。同时把整条从「居中 top:64」挪到**右上角贴边**——
            //   用户原话【那个黑的一条…要么给我放到边上去…这样不碍事儿】，居中正好压在正文行上。
            try {
              el.style.left = '50%'; el.style.right = 'auto'; el.style.top = '64px'   // 【第204刀·用户原话「怎么又给我放回去了？我没让你动那个地方」】原来这里写 right:12px＝贴边，改回居中
              el.style.transform = 'translateX(-50%)'; el.style.width = 'auto'; el.style.maxWidth = '46vw'   // 同上：transform 不许清成 none
              el.style.paddingRight = '32px'
            } catch (_p183a) { }
            try {
              var xb183 = document.createElement('span')
              xb183.textContent = '✕'
              xb183.setAttribute('data-dshap-finalclose', '1')
              xb183.style.cssText = 'position:absolute;top:4px;right:7px;width:22px;height:22px;line-height:22px;' +
                'text-align:center;font-size:13px;font-weight:700;color:#fff !important;cursor:pointer;' +
                'pointer-events:auto;background:rgba(0,0,0,.30);border-radius:6px;'
              xb183.addEventListener('click', function (evC) {
                try { evC.preventDefault(); evC.stopPropagation() } catch (_e183b) { }
                try { var e9 = progNode(); if (e9 !== null && e9.parentNode) e9.parentNode.removeChild(e9) } catch (_e183c) { }
              })
              el.appendChild(xb183)
            } catch (_e183d) { }
            // 【第一百五十二刀·结论条不许闪一下就没了】用户原话【那个提示闪一下就没了，我还没看清】。
            //   22 处 progEnd 调用里大多数没传停留时长，全吃这里的 1400ms＝1.4 秒，正常阅读速度根本读不完一句中文。
            //   现在按内容分级：成功(✓/到)＝3 秒；取消／没找到／停下／失败这类要他注意的＝6 秒；其余＝4 秒。
            //   显式传了 dwellMs 的调用一律照旧，不动既有语义。
            var _dw152 = Number(dwellMs)
            if (!(_dw152 > 0)) {
              _dw152 = (/^[\u2713\u2714\u5230]/.test(_fm144) && !/\u53d6\u6d88/.test(_fm144)) ? 3000
                : (/\u53d6\u6d88|\u6ca1\u627e\u5230|\u6ca1\u5230|\u505c\u4e0b|\u5148\u505c|\u5931\u8d25|\u6ca1\u6709/.test(_fm144) ? 6000 : 4000)
            }
            setTimeout(function () {
              try {
                var e2 = progNode()
                if (e2 !== null && e2.getAttribute('data-final') === '1' && e2.parentNode) e2.parentNode.removeChild(e2)
              } catch (_) { /* ignore */ }
            }, _dw152)
          } catch (_) { /* ignore */ }
        }
        // keyframes 只注入一次（不塞进插件启动样式，免得动到既有 CSS 锚点）
        function progCss() {
          try {
            if (document.getElementById('dshap-prog-css') !== null) return
            var st = document.createElement('style')
            st.id = 'dshap-prog-css'
            st.textContent = '@keyframes dshap-prog-slide { from { background-position: 200% 0; } to { background-position: 0 0; } }'
              // 【第一百九十八刀·用户原话「这个没有把它放到中间」＋截图那条橄榄黄提示贴在窗口左上】
              //   静态扫全文件（16 处 position:fixed）没有任何一处是左上贴顶，@L6124 创建处已是 left:50%/top:64px，
              //   说明完成态坐标被运行期某处重设过。这里不再逐处追，直接用 !important 把这条钉死在上方居中，
              //   谁重设都盖不过来（写法同 @L1349 那条强制白字规则，同一族手段）。
              + '#dshap-prog{left:50% !important;right:auto !important;top:64px !important;bottom:auto !important;transform:translateX(-50%) !important;}'
            document.head.appendChild(st)
          } catch (_) { /* ignore */ }
        }
        function jumpToScrolling(text, color) {
          // 2026-10-17 ⑦ 修「点大纲跳到原文后，色块/编号有时不显示」：
          //   jumpTo 只负责滚动、不画标记；滚过去的那批行是新挂载的，插件重画时
          //   markersSig 觉得"没变化"就跳过 → 目标行明明有批注却画不出色块/编号。
          //   跳成功后强制重画两次（scheduleMarkerRedraw = decorateAll + 清签名 + renderMarkers），
          //   与 :4364「切会话回来标记不见了」的修法同源。
          // 2026-11-27 ② 用户读数「跳到地方了但标记点和色彩看不到」：新挂载那批行
          //   签名没变会被跳过，重画补到三次（60/400/900ms）。
          var repaintArmed = false
          function repaintMarkers() {
            try { window.__dshapMark && window.__dshapMark('repaintMarkers') } catch (_m) { /* ignore */ }
            // 2026-11-27 用户读数「到位置后显示标记用了很长时间，最好不要有延时」：
            //   原来全靠 setTimeout(60/400/900) 补画 → 到位后要等 60ms 起步才见色块。
            // 2026-11-27 ② 用户读数「标记都不显示了」＋控制台一屏刷几百行
            //   「[annotation诊断] 条目= 4 色块节点= 0」：命中的那一刻在**同一帧内**
            //   清空重建，会把宿主自己的挂行/滚动回调卷进来（清完→宿主重挂→签名又变→再清），
            //   转成自激循环，越刷越画不出来。现在改成**下一帧只画一次**
            //   （rAF ≈16ms，肉眼看不出延时），并用 repaintArmed 闸门保证同一时刻只排一次，
            //   不叠帧、不自激；另留一次 250ms 兜底给刚挂载那批行。
            // 2026-11-29 目标#6 用户读数「上次点击=120ms」：decorateAll 是点击回调里唯一的同步全量重扫，
            //   挪进下面 paintOnce 与 renderMarkers 同批跑（同一个 repaintArmed 闸门管着，不会叠帧/自激）。
            if (repaintArmed) return
            repaintArmed = true
            // 2026-11-27 用户读数「3 4 不显示」+「应该先找到位置，再去做标注动作」：
            //   上一版判据是 childElementCount === 0（整层空了才补排），但 1、2 已经画上去了
            //   → 层非空 → 补排永不触发 → 3、4 就算下一帧排版好了也没人再画一次。
            //   正确判据＝**该画的条目数 vs 层里真画出来的条目数**：按 data-ann-index 去重，
            //   少一个就说明有条目定位失败/还没排版，补排下一帧，最多 3 帧后收手
            //   （真有永久定位不到的条目——如未发送批注——也只多跑 3 帧，不自激）。
            var tries = 0
            var paintOnce = function () {
              repaintArmed = false
              // 【第七十刀·2026-12-06】用户原话（m01957）「把跳转和输入彻底拆开，它跳它的，我打我的」。
              //   这里就是输入框被锁死的直接来源：快速链刚命中（行早就挂在页上、也早就装饰过），
              //   这一段仍会跑一次全量 decorateAll()（历史读数 3972ms＝插件的头号长任务），
              //   并且清掉 markersSig 逼 renderMarkers 全量重建；更糟的是外层排了 40/90/160/250ms 四档，
              //   一次点击＝四趟全量。用户连点 13 下（间隔 17ms）＝几十趟。
              //   现在：快速链命中后 2000ms 内，这一拍只重画标记层，不重扫 DOM、不动签名。
              var _fastHit = false
              try { _fastHit = (Date.now() - (window.__dshapFastHit || 0)) < 2000 } catch (_fh) { _fastHit = false }
              if (!_fastHit) { try { decorateAll() } catch (_) { /* 装饰失败不影响重画 */ } }
              try {
                if (!_fastHit) markersSig = null
                renderMarkers(true)
                var want = markerListFor().length
                if (want > 0 && tries < 3) {
                  var got = {}
                  var hl = overlay.querySelectorAll('[data-ann-index]')
                  for (var hi = 0; hi < hl.length; hi++) got[hl[hi].getAttribute('data-ann-index')] = 1
                  var have = 0
                  for (var kk in got) { if (Object.prototype.hasOwnProperty.call(got, kk)) have++ }
                  if (have < want) {
                    tries++
                    if (typeof requestAnimationFrame === 'function') { requestAnimationFrame(paintOnce); return }
                  }
                }
              } catch (_) { /* ignore */ }
            }
            if (typeof requestAnimationFrame === 'function') {
              // 2026-12-02 用户读数「位置对了只颜色晚，大概 2 秒」：原来只排「下一帧 + 一次 250ms 兜底」，
              //   宿主挂行稍慢就错过那一帧，只能等 tries 补到第 3 帧才追上 ≈2 秒。改成排一组密集补画档
              //   （40/90/160/250ms），宿主一挂好行当场见色；paintOnce 幂等（每次先 markersSig=null 重画），
              //   多跑几档只是更快贴上来，不是同帧清重建、不卷宿主回调，故不自激。
              // 【第七十刀·2026-12-06】四档（40/90/160/250）是为「宿主编完挂行慢、色块要追上来」排的；
              //   快速链命中时行早已在位，四档＝同一件轻活白干四遍。改成下一帧 ＋ 一次 250ms 兜底。
              try { requestAnimationFrame(paintOnce); setTimeout(paintOnce, 250); return } catch (_) { /* ignore */ }
            }
            setTimeout(paintOnce, 16)
            if (typeof scheduleMarkerRedraw === 'function') scheduleMarkerRedraw(250)
          }
          // 2026-12-01 刀1（用户「瞬间落到原文」）：目标常在未加载区，markerListFor() 里没有它 →
          //   jumpTo 里 annSk='' → 直达从不触发 → 掉进旧翻页链干等宿主挂行（实测 ~10s）。
          //   盘上 persistRestored 那份全量清单带 seqKey 且与挂载无关，直接按文本取 sk 喂官方 hostNavJump
          //   （内部 loadThrough 翻页到目标 seq）。命中即落地；取不到 sk/不可达一律静默退回下面的 jumpTo 链。
          // 【第四十四刀·2026-12-05 掐兜底链】用户原话「把兜底链掐掉」＋「我只要点超出现在这个之外的标记，
          //   它就会卡，而且是把整个界面卡死」。病根读数：本会话 rows=9683 / nodes=227621 且宿主不做虚拟化，
          //   这条链每 ~180ms 替用户点一次「加载更早」逼宿主挂新行（历史探针 res:"searching"→ev:"exhaust"
          //   legs:4 rows:427），每挂一页整篇重排 2~3 秒 ⇒ 既没跳到、又把主线程压死。
          //   现在默认**不追**：目标没挂载就当场报一句话收手。要恢复老行为：localStorage.setItem('dshap.jumpSearch','1')
          var _jsOn = false
          try { _jsOn = localStorage.getItem('dshap.jumpSearch') === '1' } catch (_) { _jsOn = false }
          try {
            if (_jsOn && typeof hostNavJump === 'function' && typeof restoredStoreKey === 'function') {
              var rawT = String(text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
              var compT = rawT.replace(/\s+/g, '')
              if (compT.length >= 2) {
                var rsArr = JSON.parse(localStorage.getItem(restoredStoreKey()) || '[]')
                for (var rsi = 0; rsi < rsArr.length; rsi++) {
                  var rt = String((rsArr[rsi] && rsArr[rsi].text) || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '')
                  var rsk = String((rsArr[rsi] && rsArr[rsi].seqKey) || '')
                  if (rsk === '' || rt === '') continue
                  if (rt.indexOf(compT) !== -1 || compT.indexOf(rt) !== -1) {
                    if (hostNavJump(rsk, text, color)) { try { window.__dshAnnListPause = Date.now() + 4000 } catch (_) {}; repaintMarkers(); return 'found' }
                    break
                  }
                }
              }
            }
          } catch (_) { /* ignore */ }
          if (jumpTo(text, color)) { repaintMarkers(); return 'found' }
          // 【第四十四刀·收手】走到这里＝目标这条没挂载。默认（_jsOn=false）当场报一句话就走：
          //   不进 rAF 循环、不替用户点「加载更早」、一帧都不空转。要恢复老行为：localStorage.setItem('dshap.jumpSearch','1')
          if (_jsOn === false) {
            // 【第四十六刀·2026-12-05 窗口跟跳转走】用户原话「我只激活我当前要的那一个标注的地方的上下文的前后，
            //   其他东西不就扔掉嘛……你再激活到那个地方的时候，你再激活这一部分不就完了吗」。
            //   上一刀的错：我还是一页页往前翻、翻过的全留在页上 ⇒ 越翻越重，最后整篇压死主线程（必须重启才活）。
            //   盘上读数支持你的方案：抓到过 rows 从 9813 塌回 108 ⇒ 宿主自己会"搬窗口、扔旧的"。
            //   所以现在：**一次都不点「加载更早」**，只把目标 seq 交给官方把手 hostNavJump(loadThrough)，
            //   由宿主把窗口挪到那一小段（旧的它自己扔），到位即停。每 1400ms 只看一眼，不连轴。
            var _stN = 0, _ST_MAX = 20, _ST_GAP = 1400
            var _stepTimer = null
            var skOf = function () {
              try {
                if (typeof restoredStoreKey !== 'function') return ''
                var rawT = String(text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
                var compT = rawT.replace(/\s+/g, '')
                if (compT.length < 2) return ''
                var rsArr = JSON.parse(localStorage.getItem(restoredStoreKey()) || '[]')
                for (var rsi = 0; rsi < rsArr.length; rsi++) {
                  var rt = String((rsArr[rsi] && rsArr[rsi].text) || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '')
                  var rsk = String((rsArr[rsi] && rsArr[rsi].seqKey) || '')
                  if (rsk === '' || rt === '') continue
                  if (rt.indexOf(compT) !== -1 || compT.indexOf(rt) !== -1) return rsk
                }
              } catch (_) { /* ignore */ }
              return ''
            }
            var _sk = skOf()
            // 【第一百四十五刀】同快速链：这条"挪窗口找那条"的路径也要在出发时解除上一次的取消毒，
            //   否则上次取消过一次，以后每次跳转第一拍就 @L5873 return，永远画不出标号。
            try { window.__dshapJumpAbort = 0 } catch (_ja145b) { }
            var stepSearch = function () {
              _stepTimer = null
              if (window.__dshapJumpAbort) return   // 【第一百四十刀·取消贯通】
              if (typeof window.__dshapFused === 'function' && window.__dshapFused()) return
              if (jumpTo(text, color)) {
                try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: true, how: 'win@' + _stN, ts: Date.now() })) } catch (_) {}
                // 第五十刀：远跳转命中＝行数刚暴涨的那一刻，先立静默期再补画（只画一次，不逐拍全扫）
                try { window.__dshapLandPause = Date.now() + 2500 } catch (_) {}
                repaintMarkers(); progEnd('', 0); return
              }
              if (_stN >= _ST_MAX || _sk === '') {
                try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: (_sk === '' ? 'no-seq' : 'win-exhaust@') + _stN, ts: Date.now() })) } catch (_) {}
                progEnd(_sk === '' ? '这条批注没有定位信息（没存到 seq），没去翻整段历史' : '宿主搬了 ' + _stN + ' 次窗口还没挂出这条，已停下', 4500); return
              }
              _stN++
              try { progPct((_stN / _ST_MAX) * 95, '把窗口挪到那条原文…第 ' + _stN + ' 次', progDiag()) } catch (_) {}
              // 只喊宿主搬窗口，自己不点任何按钮；同一个 seq 内部已有「3 秒内不重入」的闸
              try { hostNavJump(_sk, text, color) } catch (_) {}
              if (typeof setTimeout === 'function') { _stepTimer = jT(stepSearch, _ST_GAP) }
            }
            try {
              window.__dshapClickCost = { res: _sk === '' ? 'no-seq' : 'window-move' }
              if (typeof setTimeout === 'function') { _stepTimer = jT(stepSearch, 120) }
              return 'windowing'
            } catch (_) { /* ignore */ }
            return 'notloaded'
          }
          // 2026-11-27 用户读数「点了完全没反应，页面一动不动」——病根实测：
          //   宿主 0.2.2-rc.5 的 dsh-client-ui-chat/lib/client.js 里 "data-conversation-scroll"
          //   **写入次数 = 0**（该串只出现在 CSS 选择器中，DOM 上不存在）；第二个兜底
          //   [data-chat-flow] 同样不存在（rc.5 只有 data-chat-flow-key / -kind）。
          //   → sc 一直是 null → 直接 return 'missing' → 界面上一动不动。
          //   现在不依赖任何属性/构建哈希类名：从任意一条消息行往上找第一个真能滚的祖先。
          var sc = null
          try { sc = document.querySelector('[data-conversation-scroll]') } catch (_) { /* ignore */ }
          if (sc === null) {
            try {
              var seed = document.querySelector('[data-chat-flow-kind]') || document.querySelector('[class*="flowItem"]')
              // 判定器 C 实测：行内部也可能有 overflow:auto 的小滚动区（折叠块/代码块），
              // 抓它会「滚了个寂寞」。所以一路收集，最后取 clientHeight 最大的那个——
              // 视口级滚动区必然比内部小窗高。
              var cands = []
              while (seed !== null) {
                if (seed.scrollHeight - seed.clientHeight > 40) {
                  var oy = ''
                  try { oy = window.getComputedStyle(seed).overflowY } catch (_) { oy = '' }
                  if (oy === 'auto' || oy === 'scroll') cands.push(seed)
                }
                seed = seed.parentElement
              }
              for (var ci = 0; ci < cands.length; ci++) {
                if (sc === null || cands[ci].clientHeight > sc.clientHeight) sc = cands[ci]
              }
            } catch (_) { /* ignore */ }
          }
          if (sc === null) {
            // 2026-11-30 判定器定罪（_ann_probe3 场景：目标行不在屏＋页面没可滚容器）：
            //   旧版这里直接 return 'missing' ＝ 界面一个字都不出，用户读数「点了完全没反应」。
            //   现在当场用进度条念一句失败原因，2.5 秒后自收，不再静默。
            try {
              console.log('[annotation跳转] 没找到可滚动的消息区（页面太短或宿主结构变了）→ 当场提示')
              progBar('✗ 没能定位：没找到可滚动的消息区')
              setTimeout(function () { progBar(null) }, 2500)
            } catch (_) { /* ignore */ }
            return 'missing'
          }
          // 2026-11-27 ① 用户读数「滚动过程太慢、看起来像卡顿」：离散台阶 → 改成
          //   一次匀速滑行（rAF）：先滑到顶、再滑到底，每 110ms 查一次给挂载留一拍。
          // 2026-11-29 目标#5 用户原话「多点几下，它会变得不去到你标注的地方」：
          //   旧版每次点击都新起一条独立的 rAF 滚动状态机，各自往自己那条拽 scrollTop、还抢着点
          //   「加载更早」，最长跑 14 秒。连点 10 条就有 10 条同时在跑互相拉扯 → 后点的被先点的拖回原地。
          //   现在换成"最后一下说话"：进来先换令牌（上一条下一拍核对不上就自己收手），本条用新令牌跑完。
          var myJump = {}
          try { jumpToScrolling._token = myJump } catch (_) { /* 拿不到函数名就不启用互斥 */ }
          var total = Math.max(1, sc.scrollHeight - sc.clientHeight)
          var sfrom = sc.scrollTop, sto = 0, t0 = Date.now(), last = 0, leg = 0, done = false
          // 边滚边点「加载更早」：宿主是按钮驱动，不点就不挂新行（每 3 拍≈180ms 一次）。
          var olderBeat = 0, pagesLoaded = 0, progLast = 0, tRun = Date.now()
          // 【复查修正·第4处】翻页节拍独立变量（与扫描降频解耦，见下方 tick 里的用法）
          var lastLoad = 0
          setTimeout(function () { done = true; progEnd('没找到这条批注（14 秒内没翻到）') }, 14000)
          var tick = function () {
            // 【第一百三十七刀·取消口】这条链原先只认「限时到点 / 你在打字 / 熔断」三个出口，
            //   最长跑满 14 秒 ≈800 帧，每 ~180ms 点一次宿主「加载更早」——用户点了取消它照点不误，
            //   这就是「那个取消没有用」的主因（原话）。现在第一拍就查全局标志。
            try { if (window.__dshapJumpAbort) { progStopClock(); return } } catch (_ga3) { }
            // 令牌不是自己的 = 用户已经点了别的条目 → 当场停手，不再抢滚动条
            if (done) return
            try { if (jumpToScrolling._token !== myJump) return } catch (_) { /* ignore */ }
            // 2026-11-28 用户读数「大纲里非当前激活的那几条点不动，要人去找到激活的方法」：
            //   旧版只滑一趟（顶→底）就收手，且 total 是开跑那一刻算死的——宿主挂了更早的
            //   那批之后内容变长，它就再也没往新长出来的那段找过。现在：
            //   ① total 每拍重算；② 爬到顶就原地停一会儿、连着点「加载更早」，等内容真长出来
            //   再继续爬；③ 预算 9s → 14s。每一拍照旧试 jumpTo，命中当场停 + 同帧画标记。
            // 【第十三刀·2026-12-04 滚动帧刀】原话「只要你点过大纲找位置…越来越卡」＋「有多出出来没有用的程在跑」。
            //   这个 tick 是 requestAnimationFrame 驱动的（≈每 16ms 一次，最长 14 秒 ≈ 800 次），而旧版**每帧**读一次
            //   sc.scrollHeight/clientHeight ⇒ 每帧强制浏览器重排一次整篇会话。这里改成 250ms 才算一次
            //   （total 只用来定"爬到顶/底"的终点，250ms 的滞后看不出来）；首帧照旧算，行为不变。
            if (Date.now() - (tick._totAt || 0) >= 250) {
              tick._totAt = Date.now()
              var _tPrev = total
              total = Math.max(1, sc.scrollHeight - sc.clientHeight)
              // 内容真变长了才刷新"最后一次长高"的时刻（熔断的计时基准）
              if (total > _tPrev + 8) tick._growAt = Date.now()
            }
            // 【第四十二刀·2026-12-05 熔断刀】用户原话「点了激活区以外的标注点，他没跳过去，
            //   然后这个时候它就开始卡」。读数定罪：这条链最长跑 14 秒 ≈800 帧，每 140ms 一次 jumpTo、
            //   每 ~180ms 点一次宿主「加载更早」逼它挂行；目标不在这个会话时（实测 noRange=20/painted=0）
            //   这 14 秒全是白烧，还把行数越推越大 → 每拍重排整篇 → 界面卡死。
            //   熔断条件：已经翻过 ≥3 页，且内容连续 2.5 秒没再变长 ⇒ 当场收手，不再空转。
            //   关掉的口子：localStorage `dshap.fuse2` = '0' 退回原来的 14 秒跑满。
            // ===== 【第六十五刀·跳转限时 + 打字即停】2026-12-06 =====
            //   用户原话：「我哪怕是正常的，我从A跳到B，他过去有个两三秒我能理解，娘的现在跳过去，他妈几十秒？」
            //   读数定罪：这条链只有「翻过≥3页 且 连续2.5秒内容没再变长」才熔断；而跳远时**每翻一页内容都在变长**
            //   ⇒ 熔断条件永远不成立 ⇒ 一路翻到你找到为止（历史实测爬 14 秒，用户感受是几十秒动不了）。
            //   加两道闸，功能一条不删：①总时限（默认 3000ms，localStorage `dshap.jumplimit` 可调）
            //   ②你一按键盘就当场收手（用户底线「跳转过程必须能打字」）。
            try {
              if (!window.__dshapJumpKeyHook) {
                window.__dshapJumpKeyHook = 1
                document.addEventListener('keydown', function () { window.__dshapKeyAt = Date.now() }, true)
              }
            } catch (_jk0) { /* ignore */ }
            var _jl = 3000
            try { var _lv = parseInt(localStorage.getItem('dshap.jumplimit') || '', 10); if (_lv > 0) _jl = _lv } catch (_j0) { /* ignore */ }
            var _jt = Date.now() - tRun
            if (_jt > _jl) {
              done = true
              try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: '限时到点', ms: _jt, pages: pagesLoaded, ts: Date.now() })) } catch (_j1) { /* ignore */ }
              progEnd('这条批注在很远的地方，先停在这里——界面已经还给你，可以打字')
              return
            }
            if (window.__dshapKeyAt && Date.now() - window.__dshapKeyAt < 1200) {
              done = true
              try { localStorage.setItem('dshap.jumpStat', JSON.stringify({ ok: false, how: '你在打字', ms: _jt, pages: pagesLoaded, ts: Date.now() })) } catch (_j2) { /* ignore */ }
              progEnd('你在打字，跳转先停下')
              return
            }
            var _f2on = true
            try { _f2on = localStorage.getItem('dshap.fuse2') !== '0' } catch (_f0) { /* ignore */ }
            if (_f2on && Date.now() - tRun > 4000 && Date.now() - (tick._growAt || tRun) > 2500) {
              done = true
              try {
                window.__dshapClickCost = { res: 'fuse(stalled)', roll: Date.now() - tRun, pages: pagesLoaded }
                localStorage.setItem('dshap.jumpStat', JSON.stringify({
                  ok: false, how: '熔断·内容不再变长', ms: Date.now() - tRun, pages: pagesLoaded, ts: Date.now()
                }))
              } catch (_) { /* ignore */ }
              progEnd('没找到这条批注（已停止翻页，不再占用界面）')
              return
            }

            var atTop = sc.scrollTop <= 1
            if (Date.now() - progLast > 120) { progLast = Date.now(); progTick(pagesLoaded, Date.now() - tRun) }
            if (atTop && sto === 0 && Date.now() - t0 < 1600) {
              // 【复查修正·第5处】这里原来每帧（≈16ms）就可能点一次「加载更早」，%2 只隔掉一半 ⇒
              //   点击后最初 1.6 秒内约 50 次逼宿主拉历史，是"一点下去就卡"最可能的来源。
              //   统一到 400ms 节拍（与下方 lastLoad 共用），行为仍是"连续点，直到内容变长"。
              if (Date.now() - lastLoad > 400) {
                lastLoad = Date.now()
                if (clickLoadOlder()) pagesLoaded++
              }
              jR(tick); return
            }
            var span = Math.abs(sto - sfrom)
            var dur = Math.min(300, 70 + span * 0.08)
            var k = Math.min(1, (Date.now() - t0) / dur)
            sc.scrollTop = sfrom + (sto - sfrom) * k
            // 【第十三刀·滚动帧刀·续】60ms→140ms 才试一次 jumpTo：实测一次 jumpTo 自身只要 2~3ms，
            //   但它要全量读批注清单 + 逐条 querySelector + 念两行日志（截图里同一段刷七八遍就是它）。
            //   140ms 对"爬 14 秒找一条"毫无影响（人眼看不出），调用次数直接砍到不到四分之一。
            // 【第六十刀·2026-12-06 空闲等待刀】用户原话「跳出激活区域就卡顿／对话框里我不能打字」＋
            //   「如果实在上下文太远在这等」（接受等待，但要看得见、要能打字）。
            //   读数定罪：这条链每 140ms 无条件把已挂载的行**全文扫一遍**找原文，而宿主挂页是按钮驱动、
            //   几百毫秒才有新行进来 ⇒ 绝大多数扫描扫的是同一批内容，纯白烧；行数越大越烧
            //   （实测过 10,584 行的会话），主线程被连续喂满 → 输入框一个字进不去。
            //   改法：**只在内容真的变长之后才扫一次**（tick._growAt 是上面 250ms 一算的"最后变高时刻"），
            //   没长内容就什么都不做，把主线程还给界面；同时留 900ms 兜底节拍防漏。
            //   关掉的口子：localStorage `dshap.idlewait` = '0' 退回原来的每 140ms 无条件扫。
            var _iwOn = true
            try { _iwOn = localStorage.getItem('dshap.idlewait') !== '0' } catch (_i0) { /* ignore */ }
            // 【复查修正·第4处】翻页节奏必须独立：上一处把 clickLoadOlder 关进了 _due 块，
            //   而 _due 已变成 900ms ⇒ 逼宿主挂页从 ~420ms 掉到 ~2.7s 一次，等待反而变慢约 6 倍，
            //   与用户要求「尽量接近秒到」相反。现在拆开：扫描按 _due 降频（省主线程），
            //   翻页按自己的 400ms 节拍走（不让"找不到"变成"找不到还更慢"）。
            if (Date.now() - lastLoad > 400) {
              lastLoad = Date.now()
              if (clickLoadOlder()) pagesLoaded++
            }
            var _due = _iwOn
              ? (Date.now() - last > 900 || (tick._growAt || 0) > last)
              : (Date.now() - last > 140)
            if (_due) {
              last = Date.now()
              // 【第六十刀·判定器】这一刀声称"等待期间的白扫大幅减少"，那就得能自己量：
              //   每扫一次记次数/耗时，节流 1500ms 落 dshap.scanStat。
              //   判读：一次点击若扫了几十次而 rows 一直不变 ⇒ 白扫还在；次数少、tot 小 ⇒ 空闲等待生效。
              //   退让口 localStorage dshap.scan='0'。
              var _scT0 = Date.now()
              var _hit = jumpTo(text, color)
              try {
                if (localStorage.getItem('dshap.scan') !== '0') {
                  var _sd = Date.now() - _scT0
                  var _ss = window.__dshapScan || { n: 0, tot: 0, max: 0 }
                  _ss.n++; _ss.tot += _sd; if (_sd > _ss.max) _ss.max = _sd
                  window.__dshapScan = _ss
                  if (Date.now() - (window.__dshapScanFlush || 0) > 1500) {
                    window.__dshapScanFlush = Date.now()
                    // 【复查修正·第1处】这里原来写了一次 querySelectorAll('[data-chat-flow-kind]') 去数行数——
                    //   而这一刀的目的正是"别再在等待链里全扫"，等于自己给自己加回来一次全扫。去掉。
                    //   行数本来就由上面 250ms 一算的 total 反映在熔断判据里，不需要重复量。
                    localStorage.setItem('dshap.scanStat', JSON.stringify({ scans: _ss.n, sAvg: Math.round(_ss.tot / _ss.n), sMax: _ss.max, pages: pagesLoaded, t: Date.now() }))
                  }
                }
              } catch (_) { /* ignore */ }
              if (_hit) {
                done = true; repaintMarkers(); progEnd('到了')
                try {
                  if (window.__dshapClickCost) { window.__dshapClickCost.roll = Date.now() - t0; window.__dshapClickCost.res = 'found(滚动)' }
                } catch (_) { /* ignore */ }
                return
              }
            }
            if (k < 1) { jR(tick); return }
            if (++leg >= 4) { done = true; progEnd('没找到这条批注'); return }
            sfrom = sc.scrollTop; sto = (leg % 2 === 1) ? total : 0; t0 = Date.now()
            jR(tick)
          }
          // 【第六十刀·续】原来进度条是在状态机跑起来之后才点亮，从"点下去"到"看得见"之间有一段
          //   像死掉的空窗（用户原话「就出一个提示或者是进度条」）。现在先亮条再开跑。
          progCss(); progShow('正在定位批注… 已翻 0 页 · 0 ms')
          jR(tick)
          return 'searching'
        }
        /** 被"大纲里删掉"的批注，对应插件标记的原始编号集合。 */
        function hiddenIndexSet() {
          var hidden = readMap(hideKey())
          var set = {}
          try {
            var list = markerListFor()
            for (var i = 0; i < list.length; i++) {
              var t = String((list[i] && list[i].text) || '')
              if (hidden['S|' + t] === 1) set[String(i + 1)] = 1
            }
          } catch (_) { /* ignore */ }
          return set
        }
        /** ① 按编号给徽标上色；② 把"已从大纲删除"的编号/高亮整条藏掉（只藏标记，不动正文）。 */
        function currentColorHex() { return readColor() || '#ffc300' }
        function colorMode() {
          try {
            var m = localStorage.getItem('dshap.mode')
            return (m === 'uni' || m === 'idx') ? m : 'idx'
          } catch (_) { return 'idx' }
        }
        var _lastColor = ''
        var _lastMode = ''
        var markerObserver = null
        /** 插件重画标记时才动手（childList 观察；我只改 style，不会再触发它 → 不会自激）。 */
        function ensureMarkerObserver() {
          if (markerObserver !== null) return
          try {
            var layers = []
            var o = document.querySelector('[data-annotation-overlay]')
            var n = document.querySelector('[data-annotation-num-layer]')
            if (o !== null) layers.push(o)
            if (n !== null) layers.push(n)
            if (layers.length === 0) return
            markerObserver = new MutationObserver(function () { applyMarkerState() })
            for (var i = 0; i < layers.length; i++) markerObserver.observe(layers[i], { childList: true })
          } catch (_) { markerObserver = null }
        }
        /* 2026-11-27 修「重启软件后，标注的色彩会不显示出来」。
         * 症状真形：重启后标记都在，但每条各自的颜色没了 —— 全部回落到样式表兜底色
         * （徽标 #4c9aff 蓝、高亮 rgba(255,195,0,.15) 黄，见 :1080/:1084 那两条规则）。
         * 根因：逐条上色只发生在 applyMarkerState() 里，而它此前只有四个触发口 ——
         *   选色(:1615/:1723)、开大纲面板(:2211/:2219)、点跳转(:2332/:2500)、删色(:2707)，
         *   全是**交互**；冷启动与标记重建路径上没有任何一处调用它。
         *   而"标记一出现就上色"的 MutationObserver 又只在 applyMarkerState 内部才挂（:2160），
         *   等于先有鸡：没人调它 → observer 不存在 → 标记长出来了也没人补色。
         * 修法：加一个补色看门狗。只在"屏幕上确有标记、且该标记身上没有内联色"时才动手，
         *   平时一次 querySelectorAll 就返回，不写样式、不刷整页；图层被宿主重建成新节点也能自愈。 */
        function markerColorGap() {
          try {
            var marks = document.querySelectorAll('.dsh-ann-num, .dsh-ann-hl')
            // 【2026-12-04 用户「他一直在闪」】本函数＝补色看门狗的"有没有缺口"判据，
            //   原判据只认**内联** --ann-hl / background。字体色(ink)模式已改成 CSS Highlight
            //   染色，压根不建 .dsh-ann-hl、也永远不带内联变量 → 这里恒返回 true，
            //   于是每个周期都 applyMarkerState() 全量重画一次 ＝ 你看到的闪(还白烧性能)。
            //   现在：凡是选了字体色的批注，它的色由 CSS 规则负责，不再向它索要内联变量。
            var _inkKeys = {}
            try {
              var _sm = JSON.parse(localStorage.getItem('dshap.itemStyles') || '{}')
              for (var sk in _sm) if (_sm[sk] === 'ink') _inkKeys[sk] = 1
            } catch (_) { /* ignore */ }
            var _isInkText = function (t) { return _inkKeys[String(t || '').replace(/\s+/g, '').slice(0, 80)] === 1 }
            for (var i = 0; i < marks.length; i++) {
              var el = marks[i]
              if (el.style.display === 'none') continue
              if (el.className === 'dsh-ann-num') { if (!el.style.background) return true } else if (!el.style.getPropertyValue('--ann-hl')) return true
            }
            // 字体色的批注不需要 .dsh-ann-hl 存在；但**银光笔**的批注若一块都没有，仍算缺口
            try {
              if (window.CSS && CSS.highlights) {
                var qs = (typeof markerListFor === 'function') ? markerListFor() : null
                if (qs && qs.length) {
                  for (var qi = 0; qi < qs.length; qi++) {
                    var qt = String((qs[qi] && qs[qi].text) || '')
                    if (qt !== '' && !_isInkText(qt)) {
                      // 【2026-12-04 改读注册色】浮层已删，判据不再找 .dsh-ann-hl 节点；
                      //   改问 CSS.highlights 有没有登记(两种画法都往那里写)。
                      if (!(window.CSS && CSS.highlights && CSS.highlights.size > 0)) return true
                    }
                  }
                }
              }
            } catch (_) { /* ignore */ }
          } catch (_) { /* ignore */ }
          return false
        }
        try {
          if (typeof setInterval === 'function') setInterval(function () {
            try { if (markerColorGap()) applyMarkerState() } catch (_g) { /* ignore */ }
          }, 1500)
        } catch (_) { /* ignore */ }
        /* 2026-11-30 色对质 v2（用户截图「徽标橙黄/色块绿，文本就在页面顶部」——v1 只核对
         * buildMarkers 同一轮的两个输入从没报过 → 定罪：劈叉发生在**不同绘制路径先后画**。
         * v2 不猜调用方，直接量屏幕：按 data-ann-text 前缀把徽标与色块配对，读各自实际渲染色，
         * 不一致打一条 [色对质]（同组合只报一次，不刷屏）。 */
        var _cc2Seen = {}
        function colorConfrontScreen() {
          try {
            var nums = document.querySelectorAll('.dsh-ann-num')
            for (var i = 0; i < nums.length; i++) {
              var nb = nums[i]
              if (nb.style.display === 'none') continue
              var n = String(nb.textContent || '').replace(/\D/g, '')
              if (!n) continue
              var ntxt = String(nb.getAttribute('data-ann-text') || '')
              var hls = document.querySelectorAll('.dsh-ann-hl')
              for (var j = 0; j < hls.length; j++) {
                var h = hls[j]
                if (h.style.display === 'none') continue
                var htxt = String(h.getAttribute('data-ann-text') || '')
                if (!(ntxt && htxt && ntxt.replace(/\s+/g, '').slice(0, 24) === htxt.replace(/\s+/g, '').slice(0, 24))) continue
                var mN = String(nb.style.background || getComputedStyle(nb).backgroundColor).match(/\d+/g)
                var mH = String(h.style.getPropertyValue('--ann-hl') || h.style.background || getComputedStyle(h).backgroundColor).match(/\d+/g)
                if (!mN || !mH || mN.length < 3 || mH.length < 3) continue
                var k = n + '|' + mN.slice(0, 3).join(',') + '|' + mH.slice(0, 3).join(',')
                if (_cc2Seen[k]) continue
                _cc2Seen[k] = 1
                console.log('[色对质] #' + n + ' 徽标rgb=' + mN.slice(0, 3).join(',') + ' 色块rgb=' + mH.slice(0, 3).join(',') +
                  ' 徽标键头=' + JSON.stringify(ntxt.replace(/\s+/g, '').slice(0, 14)) + ' 色块键头=' + JSON.stringify(htxt.replace(/\s+/g, '').slice(0, 14)))
              }
            }
          } catch (_) { /* ignore */ }
        }
        // 2026-11-30 10:05 探针使命完成，**停掉每4秒全页扫**（用户读数「点的过程非常卡」——
        //   每次扫全部徽标×全部色块×getComputedStyle，是卡顿来源之一）。病根已定位：
        //   色表脏值→笔色兜底（已在 colorForItem 根治），此定时器不再需要。
        try {
          if (false && typeof setInterval === 'function') setInterval(function () { try { colorConfrontScreen() } catch (_c2) { /* ignore */ } }, 4000)
        } catch (_) { /* ignore */ }
        /** 每条批注**各记各的颜色**（存 localStorage['dshap.itemColors']，键 = 该条原文）。
         *  - 这条记录过颜色 → **永久用它**，后面在面板里再选别的颜色**不会**把它刷掉；
         *  - 没记录过 → 回落**编号色表**（1 黄 2 红 3 绿…）。
         *  🎨 里选色 = 给"接下来新建的那些批注"定色，不是全局重刷 —— 这条就是"颜色全同步"的根治。 */
        // 【回滚刀180·用户原话「之前是没有问题，任何问题都没有的，看看那代码是怎么写的」】
        //   盘上对照实证：npm dsh-xwide-annotation@1.6.0(308,431B) 与 GitHub XWIDE/main(535,272B) 里
        //   颜色键**都是**下面这一行全局常量 ⇒ 全局共用是**原设计**（同一句话在任何对话里同色），不是串味 bug。
        //   我把它改成按 sid 分桶会让新会话读不到旧颜色＝把好功能改坏，故恢复原样。
        var ITEM_COLOR_KEY = 'dshap.itemColors'
        // 【归属先于数量 · 2026-12-10 用户原话「只要是标记，只记录或者控制删除修改，使用，只是在当前对话」】
        //   上面这把是全局键（原设计：同一句话在任何对话里同色）。它的问题是**写侧不分对话**——
        //   A 对话给某句话记的颜色，会永久盖到 B 对话的同句话上，且 B 永远改不掉（改一次写回同一张全局表）。
        //   现改为：写入只进 dshap.itemColors.<sid>；读取先读本会话桶，桶空了才回落旧全局键兜一次
        //   ⇒ 历史颜色不丢（回滚刀180 那条实证守住了），但从今往后每条对话各记各的，不再互相污染。
        //   拿不到 sid ＝ 空键，readMap/writeMap 已统一拒读拒写，绝不落到共享桶。
        function itemColorKey() {
          try {
            var s = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
            if (s !== '' && s !== 'undefined' && s !== 'null') return ITEM_COLOR_KEY + '.' + s
          } catch (_) { /* ignore */ }
          return ''
        }
        function colorMapForRead() {
          var m = readMap(itemColorKey())
          try { if (Object.keys(m).length > 0) return m } catch (_) { /* ignore */ }
          return filteredGlobalColors()   // 【串色闸·2026-12-12】兜历史也只兜本会话真有的那句话，见下方同名函数
        }
        // 【串色闸·2026-12-12 用户红线原话「一定要对应于当前的对话……不要再犯这样的错了」】
        //   写侧早已只进 dshap.itemColors.<sid>，但读侧回落旧全局表时**不加甄别** ⇒ A 对话给某句话记的颜色
        //   会永久盖到 B 对话的同句话上（B 还改不掉：改一次写回自己桶，可旧全局那条一直在前面挡着）。
        //   改法＝回落表先过归属：只保留「归一化后能和本会话条目列表里的某句话前缀互含」的条目。
        //   sid 拿不到 ＝ 一条都不兜（fail-closed，宁可退回编号色也不串会话）。
        //   关：localStorage.dshap.colorLeak='off' 恢复旧的无条件回落。
        function filteredGlobalColors() {
          var g = readMap(ITEM_COLOR_KEY)
          try {
            if (String(localStorage.getItem('dshap.colorLeak') || '') === 'off') return g
            if (Object.keys(g).length === 0) return g
            var bk = itemColorKey()
            if (bk === '') return {}
            var its = []
            try { its = JSON.parse(localStorage.getItem('dshap.items.' + bk.slice(ITEM_COLOR_KEY.length + 1)) || '[]') || [] } catch (_) { its = [] }
            var pats = []
            for (var iF = 0; iF < its.length; iF++) {
              var tF = String(normColorKey(String((its[iF] && its[iF].text) || ''))).replace(/\s+/g, '')
              if (tF.length >= 6) pats.push(tF)
            }
            if (pats.length === 0) return {}
            var out = {}
            for (var kG in g) {
              if (String(kG).slice(0, 2) !== 'S|') continue
              var vG = String(kG).slice(2).replace(/\s+/g, '')
              if (vG.length < 6) continue
              for (var jF = 0; jF < pats.length; jF++) { if (vG.indexOf(pats[jF]) === 0 || pats[jF].indexOf(vG) === 0) { out[kG] = g[kG]; break } }
            }
            return out
          } catch (_) { return {} }
        }
        function writeColorMap(m) { var k = itemColorKey(); if (k !== '') writeMap(k, m) }
        function colorForItem(text, idx) {
          var m = colorMapForRead()
          // 2026-11-30 用户原话「小标的色彩和本身标的文字色彩没有对应上」：页面徽标/大纲徽标/色块
          //   三处调用有的传裸原文、有的传带「批注：…」尾巴的全文 → 查表键与哈希键劈叉，同一条两种色。
          //   入口统一去尾巴＝所有调用方共用同一个键（旧手记色仍按原键兜底一次）。
          var t0 = String(text || '')
          // 【刀①补 2026-12-03 · 用户「不是黄色，是所有标的颜色都对应不上」】
          //   以前只去「批注：」尾巴,**没去省略号** → 大纲传的是截断版「前N字…」,正文传的是全文:
          //   ①精确查表两侧都落空 ②连下面的"前缀互含"扫描也失效(截断串多一个 … 就不再互相包含)
          //   ③双双掉进哈希兜底,而哈希键一个取全文前24字、一个取截断串 → 桶不同 → 每一条都两种色。
          //   现统一走 normColorKey(去尾巴＋去尾部省略号),写侧(:4188)同用此键。
          var tk = normColorKey(t0)
          var v = m['S|' + tk] !== undefined ? m['S|' + tk] : (m['S|' + t0] !== undefined ? m['S|' + t0] : undefined)
          // 2026-11-30 定罪读数（徽标蓝/色块绿，键头相同）：大纲条目是截断版（带省略号、不足24字），
          //   正文徽标是全文版 → 精确查表都落空、哈希桶又不同。前缀互含即认同一条：
          //   存色表条目少（几十条），线性扫一遍比哈希劈叉便宜。
          if (v === undefined) {
            try {
              var _pk = tk.replace(/\s+/g, '')
              if (_pk.length >= 6) {
                for (var _mk in m) {
                  if (_mk.slice(0, 2) !== 'S|') continue
                  var _mv = String(_mk.slice(2)).replace(/\s+/g, '')
                  if (_mv.length < 6) continue
                  if (_mv.indexOf(_pk) === 0 || _pk.indexOf(_mv) === 0) { v = m[_mk]; break }
                }
              }
            } catch (_) { /* ignore */ }
          }
          if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) return v
          // 2026-11-30 10:05 根治「徽标先是蓝、过一会儿才变对色」（用户原话）：表里有这条但值是
          //   旧格式脏值（非 #rrggbb）时，旧版这里回落到**当前笔色**（常是蓝）＝出生即错色，
          //   等补画循环/手动调色把表修干净才变对。现在脏值一律当"没记过色"走下面的哈希稳定色，
          //   **绝不再碰笔色**；脏值本身由 applyMarkerState 顺手清掉（自愈）。
          try {
            // 2026-11-30 用户读数（小标2绿/色块黄仍劈叉）：大纲条目文本是**截断**的（带省略号），
            //   正文徽标拿的是全文 → 去尾巴也还不等长，哈希各算各的。哈希键统一取
            //   「去空白后前 24 字」：截断版/全文版落同一桶；手记色查表仍在上面按全键优先，不受影响。
            var hk = tk.replace(/\s+/g, '').slice(0, 24)
            if (hk.length >= 2) {
              var hv = 0
              for (var hi = 0; hi < hk.length; hi++) hv = (hv * 31 + hk.charCodeAt(hi)) & 0x7fffffff
              hv = (hv ^ (hv >>> 8)) >>> 0   // 2026-11-29 混高位：中文短串低 3 位分布差，不混会全撞一色
              return colorForIndex(hv % 8)
            }
          } catch (_) { /* ignore */ }
          // 2026-10-16：笔色被「恢复默认」清掉之后，回落到**编号色表**（1 黄 2 红 3 绿…），
          // 而不是让所有标记变成同一个颜色 —— 面板里那句「立刻回落到编号色表」终于兑现。
          var n = parseInt(idx, 10)
          return (n > 0) ? colorForIndex(n - 1) : '#ffc300'
        }
        /** 【刀① 2026-12-03 · 用户「标黄色它显示别的颜色」】统一取色出口。
         *   正文 <mark>、大纲小标签、跳转预览行**三处只认这一个函数**，杜绝"同一套原文各自算色"。
         *   同时把命中来源写到 window.__dshapColSrc 供面板定罪：item＝查到了用户选的色，
         *   hash＝表里没有这条、按文字哈希兜底（＝用户看到的"标黄显绿"）。 */
        function normColorKey(t) {
          var s = String(t || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
          // 去尾部省略号（… 与 ...），让大纲的截断版与正文的全文落同一个键/同一个哈希桶
          s = s.replace(/\s*(?:\.{3}|…+)\s*$/, '').trim()
          return s === '' ? String(t || '') : s
        }
        function resolveItemColor(text, idx) {
          var c = colorForItem(text, idx)
          try {
            var m = colorMapForRead(), tk = normColorKey(text)
            window.__dshapColSrc = (m['S|' + tk] !== undefined ? 'item:' : 'hash:') + c
            window.__dshapColKey = tk.replace(/\s+/g, '').slice(0, 24)
          } catch (_) { /* ignore */ }
          return c
        }
        function rememberItemColor(text, hex) {
          if (typeof text !== 'string' || text === '') return
          if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return
          var m = colorMapForRead()
          // 【刀② 2026-12-03】写入也走 normColorKey —— 以前原样塞键（带「批注：」尾巴/多余空白），
          //   与读侧的键劈叉 → 查不中 → 按哈希随便配一个色 ＝ 「标黄显绿」。旧键仍由读侧前缀互含兜住。
          m['S|' + normColorKey(text)] = hex
          writeColorMap(m)
        }
        // 【2026-12-03 静态探针定罪的病根】本函数藏在**这层匿名作用域内**，而 wrapRangeInk /
        //   renderMarkersJump 是 apply 下的兄弟函数 → 它们**调不到** resolveItemColor：
        //   ReferenceError 被调用点的 catch 吞掉 → 传进去的 colIn/bgIn 是空串 →
        //   wrapRangeInk 落到写死的默认绿 #7ec87e ＝ 用户读数「突然大家全部闪绿」「正文颜色不对应」。
        //   大纲那处能生效是因为它就在这层作用域里（静态栈：匿名<匿名<块@L5082）。
        //   修法＝挂到 window 做跨作用域桥，调用点一律走桥。
        try { window.__dshapResolveColor = resolveItemColor; window.__dshapRememberColor = rememberItemColor } catch (_) { /* ignore */ }
        function quoteTextAt(idxNum) {
          try {
            var list = markerListFor()
            if (idxNum > 0 && list[idxNum - 1]) return String(list[idxNum - 1].text || '')
          } catch (_) { /* ignore */ }
          return ''
        }
        /** 2026-10-16 修「标记过一会儿自己就不显示」①：高亮块的"看得见"下限。
         *  高亮只有 18% 不透明度，深色（例：#5b1541 深紫）在深色主题上等于**没画**。
         *  只把"当高亮用"的那一份色提到亮度下限（WCAG 相对亮度 ≥0.45），
         *  **不动**编号徽标的颜色 —— 你选的颜色仍然是你选的那个。 */
        function hlVisibleColor(hex) {
          try {
            if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return hex
            function ch2lin(x) { var v = parseInt(x, 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
            function lumOf(h) { return 0.2126 * ch2lin(h.slice(1, 3)) + 0.7152 * ch2lin(h.slice(3, 5)) + 0.0722 * ch2lin(h.slice(5, 7)) }
            function mix(h, t) {
              var out = '#'
              for (var i = 1; i < 6; i += 2) {
                var v = parseInt(h.slice(i, i + 2), 16)
                var m = Math.round(v + (255 - v) * t)
                var s = m.toString(16)
                out += s.length === 1 ? '0' + s : s
              }
              return out
            }
            if (lumOf(hex) >= 0.45) return hex
            for (var t = 0.1; t <= 0.9001; t += 0.1) { var c = mix(hex, t); if (lumOf(c) >= 0.45) return c }
            return mix(hex, 0.9)
          } catch (_) { return hex }
        }
        // 【2026-12-04 用户「我选的黄,出来的是绿」「哪个色都是绿色」「小标在闪」】
        //   实测定罪：主链(buildMarkersCore)那段 try 里调 resolveItemColor 会 ReferenceError 被吞
        //   → 正文染色恒掉硬兜底 #7ec87e(绿)；而徽标是被本作用域的"出生摄像头"用 colorForItem
        //   (hash 取色)补上的黄，两边一边表色一边哈希色、互相覆盖 ＝ 闪。
        //   修法：把取色出口挂到 window(任何作用域都可达)，全文件只认这一个口。
        try { window.__dshapResolve = resolveItemColor; window.__dshapVisible = hlVisibleColor } catch (_) { /* ignore */ }
      // 【2026-12-04 定罪于用户控制台读数】errs=[..., "colAtCallSite:ReferenceError:hexToRgba is not defined", ...]
      //   ＋「徽标出生空底→事后补色」：主链(buildMarkersCore)不在本作用域，直接调 hexToRgba / inkSafe
      //   一律 ReferenceError 被 catch(_) 吞 ⇒ 颜色只能靠摄像头周期补扫，既劈叉又多烧一轮扫描。
      //   这两个函数一并挂口，主链从此只走 window.__dshap*。
      try { window.__dshapRgba = hexToRgba; window.__dshapInk = inkSafe } catch (_) { /* ignore */ }
// 【2026-12-04 用户「把这些残留一起改成读 Highlight 注册色」】浮层(.dsh-ann-hl)已删除，
//   但大纲圆点/列表/劈叉检查都还在 DOM 里找那个节点取"正文同源的实心色"⇒ 恒空、串回兜底色。
//   现在唯一色源＝#dshap-hl-style 上每条注册留下的 data-dshap-q<编号> 签名：
//   字体色存的是实心 hex(直接用)；银光笔存的是 'g'+rgba(...)，取其 RGB 三段还原成实心 hex。
try {
  window.__dshapHlColor = function (idx) {
    try {
      var sn = document.getElementById('dshap-hl-style')
      if (!sn) return ''
      var v = String(sn.getAttribute('data-dshap-q' + idx) || '')
      if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v
      if (v.charAt(0) === 'g') {
        var m = v.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
        if (m) {
          var hx = function (n) { var s = parseInt(n, 10).toString(16); return s.length === 1 ? '0' + s : s }
          return '#' + hx(m[1]) + hx(m[2]) + hx(m[3])
        }
      }
      return ''
    } catch (_) { return '' }
  }
} catch (_) { /* ignore */ }

// 【画法过滤刀14 · 2026-12-08】同一个签名口顺带读出**画法**：值以 'g' 开头＝银光笔，'#...'＝字体色，空＝未知。
//   大纲的「字体色 / 银光笔」过滤项就靠它，口径与上面取色完全同源（同一个属性，不另立字段）。
try {
  window.__dshapHlMode = function (idx) {
    try {
      var sn = document.getElementById('dshap-hl-style')
      if (!sn) return ''
      var v = String(sn.getAttribute('data-dshap-q' + idx) || '')
      if (v.charAt(0) === 'g') return 'glow'
      if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return 'ink'
      return ''
    } catch (_) { return '' }
  }
} catch (_) { /* ignore */ }

        function applyMarkerState() {
          try { window.__pf && window.__pf.mark('applyMarkerState') } catch (_pfa) { }
          try {
            var custom = readColor()
            var sig = String(custom)
            var marks = document.querySelectorAll('.dsh-ann-num, .dsh-ann-hl')
            // 效率优先：屏幕上没有标记、且当前笔色也没变 → 立刻返回
            if (marks.length === 0 && _lastColor === sig) return
            ensureMarkerObserver()
            // 写 CSS 自定义属性会触发整页样式重算 → 只在真的变了才写
            if (_lastColor !== sig) { applyColor(custom !== null ? custom : colorForIndex(0)); _lastColor = sig }
            var hid = hiddenIndexSet()
            var hiddenMap = readMap(hideKey())
            var itemMap = colorMapForRead()
            var itemDirty = false
            for (var i = 0; i < marks.length; i++) {
              var el = marks[i]
              var ix = el.getAttribute('data-ann-index')
              var idxNum = parseInt(ix || '0', 10)
              // 2026-10-16 修「标记过一会儿自己就不显示」②：隐藏**按原文**判定，不再只按下标。
              // 下标是建标记那一刻贴上的，切会话 / 重开 / 恢复正文标记之后清单会重排，
              // 下标与文字一旦错位，就会把**别人的**标记藏掉。文字才是稳定键（= dshap.hidden 的键）。
              var qtext = el.getAttribute('data-ann-text')
              if (qtext === null || qtext === '') qtext = quoteTextAt(idxNum)
              var isHidden = (qtext !== '' && hiddenMap['S|' + qtext] === 1)
              if (!isHidden && qtext === '' && ix !== null && hid[ix] === 1) isHidden = true   // 兜底：没有文字可依据时才用下标
              if (isHidden) { el.style.display = 'none'; continue }
              if (el.style.display === 'none') el.style.display = ''
              // 2026-11-28 治闪（用户原话「色彩一闪一闪，一会儿蓝色一会儿黄色」「字 4 1 会闪蓝色」）：
              //   这条在屏上认不出原文时，colorForItem('') 会按**编号**另取一个色，
              //   而建标记时用的是**当时的笔色** —— 两套色轮流盖＝交替闪。
              //   取不到文字就保持它现在的样子，不猜色。
              if (qtext === '') {
                if (el.className === 'dsh-ann-num') { if (!el.style.background) el.style.background = readColor() || '#ffc300'; el.style.color = inkOn(el.style.background) }
                else if (!el.style.getPropertyValue('--ann-hl')) {
                  var c0 = hlVisibleColor(readColor() || '#ffc300')
                  var r0 = hexToRgba(c0, 0.18)
                  el.style.setProperty('--ann-hl', r0); el.style.background = r0
                }
                continue
              }
              var col = colorForItem(qtext, idxNum)
              // 老批注第一次上色时，把颜色**固化**到这条身上；
              // 之后再改笔色只影响新批注，不会回头把这些刷掉 —— 这就是"只改当前这一条"。
              if (qtext !== '') {
                // 2026-11-30 定罪（截图：徽标品红/色块绿，用户「说过很多回」）：固化**写入键**是
                //   data-ann-text 原样（可能带「批注：…」尾巴），而 colorForItem 查表键是去尾版
                //   （L3346）→ 同一条批注在表里存出两个键、两种色，徽标和色块各读各的＝永久劈叉。
                //   写入键与查询键统一为去尾版 tk。
                var _tkw = String(qtext).replace(/\s*批注[:：][\s\S]*$/, '').trim() || String(qtext)
                var _oldV = itemMap['S|' + _tkw] !== undefined ? itemMap['S|' + _tkw] : itemMap['S|' + qtext]
                // 2026-11-30 自愈：表里的脏值（非 #rrggbb）是「先蓝后变」的病根，见到就清，
                //   下一遍按哈希稳定色重新固化。
                if (_oldV !== undefined && !(typeof _oldV === 'string' && /^#[0-9a-fA-F]{6}$/.test(_oldV))) {
                  delete itemMap['S|' + _tkw]; delete itemMap['S|' + qtext]; itemDirty = true; _oldV = undefined
                }
                if (_oldV === undefined) { itemMap['S|' + _tkw] = col; itemDirty = true }
                if (itemMap['S|' + qtext] !== undefined && qtext !== _tkw) { delete itemMap['S|' + qtext]; itemDirty = true }
              }
              if (el.className === 'dsh-ann-num') {
                el.style.background = col
                (function () { var k = inkSafe(col); el.style.color = k.c; if (k.s !== '') { el.style.textShadow = k.s } else { el.style.textShadow = '' } })()
              } else {
                // 高亮块用**每元素一个变量**：样式表里那条规则带 !important，
                // 直接写 inline background 会被它压掉 → 用 --ann-hl 才能逐条变色。
                // 2026-10-16 修「标记看不见」：先提到亮度下限，再算 18% 的高亮色（编号徽标仍用 col 原色）
                var rgba = hexToRgba(hlVisibleColor(col), 0.32)
                el.style.setProperty('--ann-hl', rgba)
                el.style.background = rgba
              }
            }
            // 2026-12-01 用户「统一和标记的色彩一样」：编号徽标若自身 data-ann-text 为空会退 CSS 默认蓝(#4c9aff)，而同号高亮有文本→绿，永久劈叉。
            //   这里以「同号高亮」的 colorForItem 色为准强制覆盖每个编号，编号不再依赖自己可能为空的文本。纯追加，不改上面任何上色逻辑。
            try {
              // 【2026-12-04 改读注册色】原来遍历 .dsh-ann-hl(浮层)取色；浮层已删 ⇒ 恒空。
              //   现在直接扫 #dshap-hl-style 上的 data-dshap-q<编号> 签名，色源与正文物理同源。
              var _idxCol = {}
              try {
                var _bsn = document.getElementById('dshap-hl-style')
                if (_bsn && _bsn.attributes) {
                  for (var _bi = 0; _bi < _bsn.attributes.length; _bi++) {
                    var _an = String(_bsn.attributes[_bi].name || '')
                    if (_an.indexOf('data-dshap-q') !== 0) continue
                    var _bk = _an.slice('data-dshap-q'.length)
                    if (_bk === '' || _idxCol[_bk] !== undefined) continue
                    var _rv = (typeof window.__dshapHlColor === 'function') ? String(window.__dshapHlColor(_bk) || '') : ''
                    _idxCol[_bk] = _rv !== '' ? _rv : colorForItem('', parseInt(_bk, 10) || 0)
                  }
                }
              } catch (_) { /* ignore */ }
              var _bn = document.querySelectorAll('.dsh-ann-num[data-ann-index]')
              for (var _ni = 0; _ni < _bn.length; _ni++) {
                var _nk = _bn[_ni].getAttribute('data-ann-index')
                var _nc = _idxCol[_nk]
                if (_nc === undefined) continue
                // 2026-12-02 降级（用户「颜色对应不上、错乱」根治第3刀）：源头已统一（色块/徽标共用 _pn+hlCol），
                //   这里**只在徽标自己没底色时兜底**，不再主动重刷 —— 旧版拿会漂移的编号当键张冠李戴。
                if (/^#[0-9a-fA-F]{6}$/.test(_nc) && !_bn[_ni].style.background) {
                  _bn[_ni].style.background = _nc
                  var _nks = inkSafe(_nc); _bn[_ni].style.color = _nks.c
                  if (_nks.s !== '') { _bn[_ni].style.textShadow = _nks.s } else { _bn[_ni].style.textShadow = '' }
                }
              }
            } catch (_) { /* ignore */ }
            // ===== 2026-12-02 只读诊断（用户「小标的颜色又对应不上了，而且错乱了」）=====
            //   不改任何上色行为，只逐编号打印：徽标底色 vs 色块源色、两者文本、DOM 父子关系、
            //   颜色来源(手记表/哈希/编号表)。签名去重＝状态没变不重复刷。把 [配色诊断] 那段贴我即可定罪。
            try {
              var _dgHl = {}, _dgNum = {}, _dgOrder = []
              var _dh = document.querySelectorAll('.dsh-ann-hl[data-ann-index]')
              for (var _di = 0; _di < _dh.length; _di++) {
                var _dk2 = _dh[_di].getAttribute('data-ann-index'); if (_dk2 === null) continue
                if (_dgHl[_dk2] === undefined) {
                  var _dt2 = String(_dh[_di].getAttribute('data-ann-text') || '')
                  _dgHl[_dk2] = { col: colorForItem(_dt2, parseInt(_dk2, 10) || 0), txt: _dt2.slice(0, 14), par: String((_dh[_di].parentElement && _dh[_di].parentElement.className) || ''), inside: '' }
                  _dgOrder.push(_dk2)
                }
              }
              var _dn = document.querySelectorAll('.dsh-ann-num[data-ann-index]')
              for (var _dj = 0; _dj < _dn.length; _dj++) {
                var _nk2 = _dn[_dj].getAttribute('data-ann-index'); if (_nk2 === null) continue
                var _bg2 = String(_dn[_dj].style.background || '')
                var _hlNode = _dgHl[_nk2] ? (function () { var q = document.querySelector('.dsh-ann-hl[data-ann-index="' + _nk2 + '"]'); return q })() : null
                var _rel = '无同号色块'
                if (_hlNode) {
                  if (_hlNode.contains(_dn[_dj])) _rel = '徽标在色块内'
                  else if (_dn[_dj].contains(_hlNode)) _rel = '色块在徽标内'
                  else if (_hlNode.parentElement === _dn[_dj].parentElement) _rel = '同父兄弟'
                  else _rel = '不同父!'
                }
                if (_dgNum[_nk2] === undefined) { _dgNum[_nk2] = { bg: _bg2, txt: String(_dn[_dj].getAttribute('data-ann-text') || '').slice(0, 14), rel: _rel }; if (_dgOrder.indexOf(_nk2) < 0) _dgOrder.push(_nk2) }
              }
              var _dgSig = ''
              for (var _dkk = 0; _dkk < _dgOrder.length; _dkk++) { var _q = _dgOrder[_dkk]; _dgSig += _q + ':' + (_dgNum[_q] ? _dgNum[_q].bg : '-') + '/' + (_dgHl[_q] ? _dgHl[_q].col : '-') + '/' + (_dgNum[_q] ? _dgNum[_q].rel : '-') + ';' }
              if (_dgSig !== (window.__dshapDbgColorSig || '')) {
                window.__dshapDbgColorSig = _dgSig
                var _mapNow = colorMapForRead()
                for (var _dm = 0; _dm < _dgOrder.length; _dm++) {
                  var _kk = _dgOrder[_dm], _n = _dgNum[_kk], _h = _dgHl[_kk]
                  var _srct = _h ? _h.txt : (_n ? _n.txt : '')
                  var _tkd = String(_srct).replace(/\s*批注[:：][\s\S]*$/, '').trim()
                  var _src = (_mapNow['S|' + _tkd] !== undefined || _mapNow['S|' + _srct] !== undefined) ? '手记表' : ((_tkd.replace(/\s+/g, '').length >= 2) ? '哈希' : '编号表')
                  var _same = (_n && _h) ? (String(_n.bg).toLowerCase().indexOf(String(_h.col).slice(1, 7).toLowerCase()) >= 0 || _n.bg.toLowerCase() === _h.col.toLowerCase()) : false
                  // 2026-12-02 降噪（用户批「只报异常」）：一致=Y 不打印，只有劈叉(N!)才报。
                  if (!_same) console.log('[配色诊断·异常] 编号' + _kk + ' 徽标底=' + (_n ? _n.bg : '(无徽标)') + ' 色块源=' + (_h ? _h.col : '(无色块)') + ' 关系=' + (_n ? _n.rel : '-') + ' 来源=' + _src + ' 徽标文「' + (_n ? _n.txt : '') + '」色块文「' + (_h ? _h.txt : '') + '」')
                }
              }
            } catch (_) { /* ignore */ }
            if (itemDirty) writeColorMap(itemMap)
          } catch (_) { /* ignore */ }
        }
        // 2026-12-02 徽标出生摄像头（颜色错乱+落地后消失排查）：.dsh-ann-num 一进 DOM 就自动打印
        //   inline/计算底色、取色输入文字、同号色块底色、父节点。用户跳一次即得出生现场读数。
        if (!window.__dshapNumCam) {
          window.__dshapNumCam = true
          try {
            // 2026-12-03 卡顿第三刀（用户「继续」）：旧写法对**每个 addedNode** 跑一次
            //   querySelectorAll('.dsh-ann-num')，且零节流 ⇒ 宿主流式输出每帧都进这个回调，
            //   成本＝新增子树规模 × 每 token。而徽标是插件自己插的那几十个，绝大多数 DOM 变动里根本没有。
            //   改成 150ms 合并 + 幂等全局扫（补色晚 150ms 肉眼不可见）。异常报告加去重键 chk<编号>——
            //   周期扫描若不去重，同一个劈叉会被反复打印成 console 洪水，那本身就会卡。
            var _camPend = null
            var camSweep = function () {
              var els
              try { els = document.querySelectorAll('.dsh-ann-num') } catch (_) { return }
              window.__dshapCamSeen = window.__dshapCamSeen || {}
              for (var _ck = 0; _ck < els.length; _ck++) {
                var _ce = els[_ck]
                var _cni = String(_ce.getAttribute('data-ann-index') || '?')
                // 2026-12-02 根治（出生读数定罪：inline底=(空)→吃 CSS/笔色粉兜底）：
                //   任何链漏上色的徽标，出生这一刻就按「同文字+同编号」补成条目色＝与色块同键同色。
                if (!_ce.style.background) {
                  try {
                    var _fixCol = String((typeof window.__dshapResolve === 'function' ? window.__dshapResolve(String(_ce.getAttribute('data-ann-text') || ''), parseInt(_cni, 10) || 0) : '') || '')
                    if (_fixCol === '') { try { if (!window.__dshapCamSeen['nores' + _cni]) { window.__dshapCamSeen['nores' + _cni] = 1; console.log('[徽标摄像头] 编号=' + _cni + ' 取色出口无值，跳过补色(不再刷哈希色)') } } catch (_) { /* ignore */ } }
                    else {
                    _ce.style.background = _fixCol
                    var _fk = inkSafe(_fixCol); _ce.style.color = _fk.c; if (_fk.s !== '') _ce.style.textShadow = _fk.s
                    // 2026-12-02 降噪（用户批了「只报异常」）：出生空底是已知常态，补色成功不刷；同编号只报一次。
                    if (!window.__dshapCamSeen['fix' + _cni]) { window.__dshapCamSeen['fix' + _cni] = 1; console.log('[徽标摄像头] 编号=' + _cni + ' 出生空底→已按条目色补 ' + _fixCol) }
                    }
                  } catch (_) { /* ignore */ }
                }
                // 2026-12-03：劈叉检查每个编号只做一次（旧写法只在出生时做，改成周期扫后不去重＝刷屏）
                if (window.__dshapCamSeen['chk' + _cni]) continue
                try {
                  var _chh = document.querySelector('.dsh-ann-hl[data-ann-index="' + _cni + '"]')
                  var _cbg = String(_ce.style.background || getComputedStyle(_ce).backgroundColor)
                  // 【2026-12-04 改读注册色】同号色块节点已不存在，"正文源色"直接问注册色口
                  var _hbgRaw = (typeof window.__dshapHlColor === 'function') ? String(window.__dshapHlColor(String(_cni)) || '') : ''
                  var _match = false
                  if (_hbgRaw) {
                    if (_hbgRaw.charAt(0) === '#') {
                      var _rr = parseInt(_hbgRaw.slice(1, 3), 16), _gg = parseInt(_hbgRaw.slice(3, 5), 16), _bb = parseInt(_hbgRaw.slice(5, 7), 16)
                      _match = _cbg.indexOf('rgb') === 0 && _cbg.indexOf(String(_rr)) >= 0 && _cbg.indexOf(String(_gg)) >= 0 && _cbg.indexOf(String(_bb)) >= 0
                    } else _match = _cbg.toLowerCase() === _hbgRaw.toLowerCase()
                  }
                  window.__dshapCamSeen['chk' + _cni] = 1
                  if (!_match) console.log('[徽标摄像头·异常] 编号=' + _cni + ' 徽标底=' + _cbg + ' 同号色块=' + (_hbgRaw || '(无)') + ' 徽标文「' + String(_ce.getAttribute('data-ann-text') || '').slice(0, 14) + '」')
                } catch (_) { /* ignore */ }
              }
            }
            // 【第五十二刀·同刀】这是徽标**自检**（只 console.log 异常，不影响功能），
            //   却和主 observer 一样挂 body/subtree/childList ⇒ 打字时每 150ms 扫一遍全树。
            //   节流放宽到 900ms：诊断照做，打字路径上少抢 6 倍次数。关口同 dshap.lt='0' 系列。
            var _camObs = new MutationObserver(function () {
              if (_camPend !== null) return
              _camPend = setTimeout(function () { _camPend = null; camSweep() }, 900)
            })
            _camObs.observe(document.body, { childList: true, subtree: true })
          } catch (_) { /* ignore */ }
        }
        var listOpen = false
        var listTimer = null
        var listSig = ''
        function listSignature() {
          var items = collectAnnotations()
          // 【刀·2026-12-24 性能①治「点一下卡很久」】原写法每 1200ms 把 **全部条目的原文全文**拼成一根
          //   大字符串再比（实测 cacheCount≈473 ⇒ O(全部正文字符)，是主线程最大头）。
          //   签名只用来判"有没有变"，摘要足够：条数 + 每条(长度·首12·尾12·备注长度)。
          //   代价：同一条只改中间且长度不变的极端情况可能漏判——但批注文本变化必然伴随长度或首尾变化。
          var s = String(items.length)
          for (var i = 0; i < items.length; i++) {
            var t = String(items[i].text || '')
            var nt = items[i].note ? String(items[i].note) : ''
            s += '|' + t.length + ':' + t.slice(0, 12) + '~' + (t.length > 24 ? t.slice(-12) : '') + '#' + nt.length
          }
          return s
        }
        function setListOpen(v) {
          listOpen = v
          if (listOpen) {
            applyMarkerState()
            listSig = listSignature()
            renderList()
            listPanel.style.display = 'block'
            syncListPanelToBtn()
            clampIntoView(listPanel)
            if (listTimer === null) {
              listTimer = setInterval(function () {
                // 2026-12-01 刀2（治①「点击/跳转瞬间卡」）：hostNavJump 官方 loadThrough 异步翻页那几秒里，
                //   本回调每 1200ms 的全量 applyMarkerState+listSignature 会抢主线程拖慢落地。
                //   刀1 命中时置 window.__dshAnnListPause=到期时间戳，这里到点前直接让路一轮。
                if (window.__dshAnnListPause && Date.now() < window.__dshAnnListPause) return
                // 【刀·2026-12-24 计时探针】实测页面挂载行已从 300 涨到 **3638**（催搬页生效），
                //   这一拍的全量刷新成本随行数线性涨 ⇒ 先量到每拍毫秒数再决定砍哪一处，不猜。
                //   只读计时，不改行为；结果写 window.__dshapTick，由探针每 3s 上报。
                var _tk0 = Date.now()
                applyMarkerState()
                var sig = listSignature()
                try {
                  var _tkd = Date.now() - _tk0
                  var _tco = window.__dshapTick || (window.__dshapTick = { n: 0, ms: 0, max: 0, last: 0 })
                  _tco.n++; _tco.ms += _tkd; _tco.last = _tkd
                  if (_tkd > _tco.max) _tco.max = _tkd
                } catch (_tkx) { /* ignore */ }
                if (sig !== listSig) { listSig = sig; renderList() }
              }, 1200)
            }
          } else {
            listPanel.style.display = 'none'
            if (listTimer !== null) { clearInterval(listTimer); listTimer = null }
          }
        }
        // 2026-11-29 目标#11 用户原话「加一栏颜色过滤…就是我选过的颜色…只看某个颜色的」。
        // paletteOf(items, colorFn) → { rows: 每条底色（与 items 同序，小写 hex）, pal: 去重调色板 [{hex,n}] }
        // 只收**这批条目里真出现过的**颜色：没用过的颜色不进过滤栏（用户原话「我选过的颜色」）。
        function paletteOf(items, colorFn) {
          var rows = [], pal = [], seen = {}
          for (var i = 0; i < items.length; i++) {
            var n = (items[i].idx !== undefined && items[i].idx > 0) ? items[i].idx : (i + 1)
            var h = String(colorFn(items[i].text, n)).toLowerCase()
            rows.push(h)
            if (seen[h] === undefined) { seen[h] = { hex: h, n: 1 }; pal.push(seen[h]) } else seen[h].n++
          }
          return { rows: rows, pal: pal }
        }
        // 当前选中的过滤色（null＝全部）。只是视图态，不改任何批注数据。
        var colorFilter = null
        // 【画法过滤刀14 · 2026-12-08 用户「给批注大纲这里再加一层过滤，就是把这两个单独做一个过滤项」＋截图两个按钮「字体色 / 银光笔」】
        //   null＝不过滤；'ink'＝只看字体色；'glow'＝只看银光笔。与颜色过滤并存（两条同时生效＝交集）。
        var modeFilter = null
        function renderList() {
          listPanel.innerHTML = ''
          var items = collectAnnotations()
          var head = document.createElement('div')
          // 2026-11-27 用户读数「这里排放不下，放成两排」：标题独占第一排，
          // 勾选与按钮换到第二排（flex-wrap + 标题 flex:1 1 100%）。
          head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-weight:600;flex-wrap:wrap;'
          var ht = document.createElement('span')
          ht.style.cssText = 'flex:1 1 100%;'
          ht.textContent = '批注大纲（' + items.length + '）'
          head.appendChild(ht)
          // 拖动状态回显：按住时显示「按住中…」，移动时显示「拖动中」—— 用来一眼确认监听收到事件没有
          var dragHint = document.createElement('span')
          dragHint.setAttribute('data-dshap-dragstate', '1')
          dragHint.style.cssText = 'font-size:10px;font-weight:400;color:var(--dsw-alias-label-tertiary,#888);white-space:nowrap;'
          head.appendChild(dragHint)
          // 「锁定位置」勾选（2026-10-30 用户要求）：勾上＝浮卡不能拖；取消＝可随意移动，位置自动记住
          var lockWrap = document.createElement('label')
          lockWrap.setAttribute('data-dshap-nodrag', '1')
          lockWrap.title = '勾上＝锁定位置（拖不动）；取消＝可以随意拖到别处，位置会记住'
          lockWrap.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:11px;font-weight:400;'
            + 'color:var(--dsw-alias-label-tertiary,#999);cursor:pointer;user-select:none;white-space:nowrap;'
          var lockBox = document.createElement('input')
          lockBox.type = 'checkbox'
          lockBox.checked = isListLocked()
          lockBox.style.cssText = 'margin:0;cursor:pointer;'
          lockBox.addEventListener('change', function () { setListLocked(!!lockBox.checked) })
          var lockTxt = document.createElement('span')
          lockTxt.textContent = '锁定位置'
          lockWrap.appendChild(lockBox)
          lockWrap.appendChild(lockTxt)
          head.appendChild(lockWrap)
          // 「全部标注显示」勾选（2026-11-27 用户要求，位置＝锁定位置／自动携带之间＝他红框处）：
          // 勾上＝列出盘上全部批注（含宿主还没渲染出来的早期消息，标「不在屏上」）；不勾＝只列当前能对上屏的。
          var allWrap = document.createElement('label')
          allWrap.setAttribute('data-dshap-nodrag', '1')
          allWrap.title = '不勾＝只显示已激活（对话里已加载出来）的标注；勾上＝显示整个对话里的全部标注（更早、还没滚动到/未渲染的也列出，标成「待激活」）'
          allWrap.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:11px;font-weight:400;'
            + 'color:var(--dsw-alias-label-tertiary,#999);cursor:pointer;user-select:none;white-space:nowrap;'
          var allBox = document.createElement('input')
          allBox.type = 'checkbox'
          allBox.checked = isListAll()
          allBox.style.cssText = 'margin:0;cursor:pointer;'
          allBox.addEventListener('change', function () {
            setListAll(!!allBox.checked)
            listSig = ''   // 强制重画：条数与「不在屏上」标签随勾选变化
            renderList()
            // 【第一百八十二刀·勾上＝自动连拍搬到位】用户原话「这个勾勾上之后，它应该是直接给我翻到最上面」
            //   「不管你上下文有多远，它都全部显示……不然这个勾没有任何意义」。取消勾选＝立刻停泵。
            try { if (typeof window.__dshapWarmAuto === 'function') window.__dshapWarmAuto(!!allBox.checked) } catch (_w182) { }
          })
          var allTxt = document.createElement('span')
          allTxt.textContent = '显示全部标注'
          allWrap.appendChild(allBox)
          allWrap.appendChild(allTxt)
          head.appendChild(allWrap)
          // 「自动携带批注」勾选（2026-11-26 用户要求）：勾上＝每次发送自动拼批注块；
          // 不勾＝不自动进入每轮对话，只有草稿里用「@」显式引用批注时才拼入。
          var aaWrap = document.createElement('label')
          aaWrap.setAttribute('data-dshap-nodrag', '1')
          aaWrap.title = '勾上＝每次发消息自动带上批注；取消＝不自动注入，只有你在输入框里用 @ 引用时才带上'
          aaWrap.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:11px;font-weight:400;'
            + 'color:var(--dsw-alias-label-tertiary,#999);cursor:pointer;user-select:none;white-space:nowrap;'
          var aaBox = document.createElement('input')
          aaBox.type = 'checkbox'
          aaBox.checked = isAutoAttach()
          aaBox.style.cssText = 'margin:0;cursor:pointer;'
          aaBox.addEventListener('change', function () { setAutoAttach(!!aaBox.checked) })
          var aaTxt = document.createElement('span')
          aaTxt.textContent = '自动携带'
          aaWrap.appendChild(aaBox)
          aaWrap.appendChild(aaTxt)
          head.appendChild(aaWrap)
          var hb = document.createElement('div')
          hb.style.cssText = 'display:flex;align-items:center;gap:8px;'
          // 2026-11-27 用户读数「一键清空 / 恢复已隐藏 点了没反应」：与 ✏/🗑 同一病因
          // （宿主升级后 click 会被吞），改成 pointerdown + click 双绑、400ms 去重。
          var bindHeadAct = function (btn, fn) {
            var lastDown = 0
            var fire = function (e) {
              e.stopPropagation(); e.preventDefault()
              // 2026-12-02 同 bindAct：400ms 死锁 → 只把「紧跟这次 pointerdown 的 click」当重复，
              // 连点「一键清空／恢复已隐藏」不再被吞。双绑本身保留（宿主 0.2.2-rc.3 起 click 可能不上来）。
              if (e.type === 'click') { if (Date.now() - lastDown < 350) return } else { lastDown = Date.now() }
              fn()
            }
            btn.addEventListener('pointerdown', fire)
            btn.addEventListener('click', fire)
          }
          var clearAll = document.createElement('span')
          clearAll.textContent = '一键清空'
          clearAll.title = '清空这一对话里的全部批注（正文里的黄底与编号一起去掉）'
          clearAll.style.cssText = 'cursor:pointer;font-size:13px;font-weight:600;padding:5px 12px;border-radius:8px;'
            + 'border:1px solid rgba(255,90,90,.6);background:rgba(255,90,90,.18);'
          bindHeadAct(clearAll, function () { confirmClear = true; listSig = ''; renderList() })
          hb.appendChild(clearAll)
          // 「清空可恢复」勾选（2026-11-28 用户要求）：勾上＝清空前存快照，可整份放回（默认）；
          // 取消＝清空就是真清掉，「恢复清空」按钮变灰失效。
          var recWrap = document.createElement('label')
          recWrap.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;'
          recWrap.title = '勾上＝一键清空前先存一份，可用「恢复清空」放回；取消＝清空不留底，「恢复清空」失效'
          var recBox = document.createElement('input')
          recBox.type = 'checkbox'
          recBox.checked = isClearRec()
          recBox.style.cssText = 'margin:0;cursor:pointer;'
          recBox.addEventListener('change', function (e) {
            e.stopPropagation()
            setClearRec(!!recBox.checked)
            listSig = ''
            renderList()
          })
          var recTxt = document.createElement('span')
          recTxt.textContent = '清空可恢复'
          recWrap.appendChild(recBox)
          recWrap.appendChild(recTxt)
          hb.appendChild(recWrap)
          var hidCount = 0
          try {
            var hmap = readMap(hideKey())
            for (var hk in hmap) { if (hmap[hk] === 1) hidCount++ }
          } catch (_) { /* ignore */ }
          if (hidCount > 0) {
            var restore = document.createElement('span')
            restore.textContent = '恢复清空(' + hidCount + ')'
            restore.title = isClearRec()
              ? '把之前「删除/清空」掉的批注恢复显示（内容还在，只是被藏起来了）'
              : '「清空可恢复」已取消 ＝ 清空不留底，此项失效'
            restore.style.cssText = 'font-size:13px;font-weight:600;padding:5px 12px;border-radius:8px;'
              + (isClearRec()
                ? 'cursor:pointer;border:1px solid rgba(120,200,120,.6);background:rgba(120,200,120,.18);'
                : 'cursor:not-allowed;opacity:.42;border:1px solid rgba(150,150,150,.4);background:rgba(150,150,150,.12);')
            bindHeadAct(restore, function () {
              if (!isClearRec()) return
              writeMap(hideKey(), {})
              // 2026-11-27「只恢复一条」修法：把清空前存的待发送快照整份放回，
              //   按 text 去重，放回后重写队列 + 刷新角标。
              try {
                var snap = JSON.parse(localStorage.getItem(clearBackupKey()))
                if (Object.prototype.toString.call(snap) === '[object Array]') {
                  for (var s = 0; s < snap.length; s++) {
                    var st = String((snap[s] && snap[s].text) || '')
                    if (st === '') continue
                    var dup = false
                    for (var q = 0; q < ui.quotes.length; q++) {
                      if (String((ui.quotes[q] && ui.quotes[q].text) || '') === st) { dup = true; break }
                    }
                    if (!dup) ui.quotes.push(snap[s])
                  }
                  writePendingQuotes(readCurrentSessionId())
                  updateChip()
                }
                localStorage.removeItem(clearBackupKey())
              } catch (_) { /* ignore */ }
              listSig = ''
              applyMarkerState()
              renderList()
            })
            hb.appendChild(restore)
          }
          var cb = document.createElement('span')
          cb.textContent = '✕'; cb.title = '关闭 (Esc)'
          // 2026-12-02 用户指图「将这个叉移到这个角上」：从工具行挪到面板右上角（listPanel=position:fixed 可作锚）。
          cb.setAttribute('data-dshap-nodrag', '1')
          // 【刀178b·同类同标准】用户要「把这个叉做大一点」，尺子02 要求全文件扫同类：面板这颗原本
          //   font-size:18px;padding:2px 6px ⇒ 命中区约 22×26，同样低于 ≥32px。现与进度条那颗对齐（min 34×34）。
          //   top 从 6px 抬到 10px 只是让它离窗口顶更远一点；真正"点不动"的根因（top<64＝原生标题栏拖拽带，
          //   @L5940）由探针刀176 量出真实矩形后再定，这里不猜着挪进内容区、也不删这颗叉。
          cb.style.cssText = 'cursor:pointer;display:inline-flex;align-items:center;justify-content:center;'
            + 'box-sizing:border-box;min-width:34px;min-height:34px;padding:4px 8px;font-size:20px;line-height:1;'
            + 'color:var(--dsw-alias-label-secondary,#aaa);'
            + 'position:absolute;top:10px;right:10px;z-index:3;'
          cb.addEventListener('click', function (e) { e.stopPropagation(); setListOpen(false) })
          listPanel.appendChild(cb)
          head.appendChild(hb)
          listPanel.appendChild(head)
          // 2026-11-28 自查行（查「重启后条目丢了」）：当前会话 id + 本会话盘上条数
          //   + 盘上所有 dshap.items.* 桶的条数。只读，不改任何数据。
          try {
            var dbg = document.createElement('div')
            dbg.setAttribute('data-dshap-nodrag', '1')
            dbg.style.cssText = 'font-size:10px;line-height:1.4;color:var(--dsw-alias-label-tertiary,#8a8a8a);'
              + 'margin:0 0 8px;padding:4px 6px;border:1px dashed rgba(150,150,150,.35);border-radius:6px;'
              + 'white-space:normal;word-break:break-all;'
            var curSid = String(readCurrentSessionId() || '(空)')
            var buckets = []
            for (var ki = 0; ki < localStorage.length; ki++) {
              var kk = localStorage.key(ki)
              if (!kk || kk.indexOf('dshap.items.') !== 0) continue
              var cn = -1
              try {
                var pv = JSON.parse(localStorage.getItem(kk))
                if (Object.prototype.toString.call(pv) === '[object Array]') cn = pv.length
              } catch (_) { /* ignore */ }
              buckets.push(kk.replace('dshap.items.session-', '').slice(0, 8) + '=' + cn)
            }
            var mine = -1
            try {
              var mv = JSON.parse(localStorage.getItem('dshap.items.' + (readCurrentSessionId() || 'unknown')))
              if (Object.prototype.toString.call(mv) === '[object Array]') mine = mv.length
            } catch (_) { /* ignore */ }
            dbg.textContent = '自查 当前sid=' + curSid.replace('session-', '').slice(0, 8)
              + ' 本会话盘上=' + mine + '条 | 盘上全部清单桶: '
              + (buckets.length ? buckets.join(', ') : '一把都没有')
            // 【第一百七十一刀·把跳转依赖变成看得见的读数】用户原话「不要重复没有做到，然后让我来在这试」。
            //   跳转能不能走，取决于能不能摸到宿主内部的 loadThrough；以前它只在失败时才露一句。
            //   现在打开大纲就直接列出来，断在哪一环一眼可见（**只做存在性检查，绝不调用**，免得白搬历史）。
            try {
              var depF = []
              try { depF.push('sessions=' + ((typeof sessions !== 'undefined' && sessions) ? '有' : '无')) } catch (_d0) { depF.push('sessions=?') }
              try { depF.push('scope=' + ((typeof sessions !== 'undefined' && sessions && typeof sessions.scope === 'function') ? '有' : '无')) } catch (_d1) { }
              try { depF.push('sessionOf=' + ((typeof sessions !== 'undefined' && sessions && typeof sessions.sessionOf === 'function') ? '有' : '无')) } catch (_d2) { }
              try { depF.push('窄口=' + ((typeof window.__dshapLoadThrough === 'function') ? '已装' : '未装')) } catch (_d3) { }
              try { var ladF = annLadder(); depF.push('轮次表=' + ((ladF && ladF.length) ? (ladF.length + '条') : '空')) } catch (_d4) { }
              dbg.textContent += ' || 跳转体检 ' + depF.join(' ')
            } catch (_dp0) { }
            // 【刀·2026-12-24 待激活分岔外露】用户原话「『待激活』有的有用有的没有用」。
            //   徽标只看原文渲染没渲染；点它有没有反应看这条带不带轮次定位(seqKey)。
            //   缺 seqKey 的条目走到 @L6323「猜不出目标在第几页」就 return false＝点了没反应。
            //   这里只数盘上的数，不点、不调宿主，重启即可看见。
            try {
              if (Object.prototype.toString.call(mv) === '[object Array]' && mv.length > 0) {
                var _okSeq = 0, _badTxt = []
                for (var _si = 0; _si < mv.length; _si++) {
                  var _it = mv[_si] || {}
                  var _sq = _it.seqKey !== undefined && _it.seqKey !== null && _it.seqKey !== '' ? _it.seqKey : (_it.seq > 0 ? _it.seq : null)
                  if (_sq !== null) { _okSeq++ } else if (_badTxt.length < 3) { _badTxt.push(String(_it.text || _it.quote || '(无文本)').slice(0, 8)) }
                }
                dbg.textContent += ' || 定位覆盖=' + _okSeq + '/' + mv.length
                  + (_badTxt.length ? '（缺：' + _badTxt.join('、') + '…点了没反应）' : '（全带定位）')
              }
            } catch (_sq0) { }
            // 【#4配额·2026-12-25】迁移结果以前只写盘不外露（实测 dshap.migStat 全文件只有写、没有读）
            //   ⇒ 「算不出轮号的那几条」你永远看不到。现在直接念在自查行末尾，重启即可见。
            try {
                          var _ms7 = null
                          try { _ms7 = JSON.parse(localStorage.getItem('dshap.migStat') || 'null') } catch (_m25) { _ms7 = null }
                          if (_ms7 && typeof _ms7 === 'object') {
                            var _mTxt = []
                            if (_ms7.stamped) _mTxt.push('补归属' + _ms7.stamped + '条')
                            if (_ms7.quarantined) _mTxt.push('串家的已隔离' + _ms7.quarantined + '条')
                            if (_ms7.sweptKeys) _mTxt.push('回收旧标记键' + _ms7.sweptKeys + '个')
                            if (_ms7.noTurnN) {
                              var _mS = [], _ml = _ms7.noTurn || []
                              for (var _mi = 0; _mi < _ml.length && _mi < 3; _mi++) _mS.push(String((_ml[_mi] && _ml[_mi].t) || '').slice(0, 10))
                              _mTxt.push('认不出轮号' + _ms7.noTurnN + '条（' + _mS.join('、') + (_ml.length > 3 ? '…' : '') + '，一条没删）')
                            }
                            if (_mTxt.length) dbg.textContent += ' || 迁移 ' + _mTxt.join(' · ')
                          }
            } catch (_ms0) { }
            // 2026-11-29 目标#6：上次点击耗时（jump＝同步跳转段，roll＝滚动找到的总时长）
            try {
              var cc = window.__dshapClickCost
              if (cc) dbg.textContent += ' || 上次点击=' + cc.last + 'ms' + (cc.roll !== undefined ? ' 滚动落定=' + cc.roll + 'ms' : '') + ' 结果=' + cc.res + ' 累计' + cc.n + '次'
            } catch (_) { /* ignore */ }
            listPanel.appendChild(dbg)
          } catch (_) { /* ignore */ }
          // 2026-10-30：整个浮卡都能拖（锁定位置后拖不动）；打开时先把上次位置还原
          try { makeListDraggable() } catch (_) { /* ignore */ }
          try { syncListPanelToBtn() } catch (_) { /* ignore */ }
          // 【第一百七十六刀·把「✕ 到底能不能点」变成盘上读数】@L5940 我自己早就写下：top<64＝原生标题栏
          //   拖拽带，网页收不到事件，而 ✕ 正是 top:6px。但一直没量过**这一版**的真实位置，所以不猜——
          //   只读不改样式：量面板顶边、✕ 的矩形、以及中心点 elementFromPoint 实际命中谁。
          setTimeout(function () {
            try {
              var kids176 = listPanel.children, cbP = null
              for (var qi176 = 0; qi176 < kids176.length; qi176++) { if (kids176[qi176].textContent === '✕') { cbP = kids176[qi176]; break } }
              var pr176 = listPanel.getBoundingClientRect()
              var cr176 = (cbP !== null) ? cbP.getBoundingClientRect() : null
              var hit176 = 'no-x', pe176 = 'n/a'
              if (cr176 !== null && cr176.width > 0) {
                var hEl176 = document.elementFromPoint(Math.round(cr176.left + cr176.width / 2), Math.round(cr176.top + cr176.height / 2))
                if (hEl176 === null) { hit176 = 'null' }
                else { hit176 = (hEl176 === cbP) ? 'self' : (hEl176.tagName + '.' + String(hEl176.className || '').slice(0, 22)); pe176 = getComputedStyle(hEl176).pointerEvents }
              }
              localStorage.setItem('dshap.uiProbe', JSON.stringify({
                panelTop: Math.round(pr176.top), panelH: Math.round(pr176.height),
                xTop: (cr176 !== null) ? Math.round(cr176.top) : -1, xH: (cr176 !== null) ? Math.round(cr176.height) : -1,
                hit: hit176, pe: pe176, deadZone: (cr176 !== null && cr176.top < 64) ? 1 : 0, ts: Date.now()
              }))
            } catch (_up176) { }
          }, 400)
          if (confirmClear) {
            var warn = document.createElement('div')
            warn.style.cssText = 'margin:0 0 10px;padding:8px 10px;border-radius:8px;background:rgba(255,90,90,.16);'
              + 'border:1px solid rgba(255,90,90,.5);font-size:12px;line-height:1.5;'
            var wt = document.createElement('div')
            wt.textContent = '⚠️ 确定清空全部 ' + items.length + ' 条批注吗？清空后大纲里就不再显示，且不可撤销。'
            warn.appendChild(wt)
            var wb = document.createElement('div')
            wb.style.cssText = 'display:flex;gap:8px;margin-top:8px;'
            var yes = document.createElement('button')
            yes.textContent = '确定清空'
            yes.style.cssText = 'padding:5px 14px;border-radius:8px;cursor:pointer;font-size:13px;border:1px solid rgba(255,90,90,.7);background:rgba(255,90,90,.28);'
            yes.addEventListener('click', function (e) { e.stopPropagation(); clearAllItems(items); confirmClear = false; listSig = ''; renderList() })
            var no = document.createElement('button')
            no.textContent = '取消'
            no.style.cssText = 'padding:5px 14px;border-radius:8px;cursor:pointer;font-size:13px;'
            no.addEventListener('click', function (e) { e.stopPropagation(); confirmClear = false; listSig = ''; renderList() })
            wb.appendChild(yes); wb.appendChild(no)
            warn.appendChild(wb)
            listPanel.appendChild(warn)
          }
          if (editingItem !== null) {
            var ebar = document.createElement('div')
            ebar.style.cssText = 'display:flex;gap:6px;margin:0 0 8px;'
            var ei = document.createElement('input')
            ei.type = 'text'
            ei.value = editingItem.note
            ei.placeholder = '批注内容（回车保存，Esc 取消）'
            ei.style.cssText = 'flex:1 1 auto;min-width:0;padding:4px 6px;border-radius:6px;'
              + 'border:1px solid var(--dsw-alias-border-inverted,#444);background:rgba(127,127,127,.14);color:#eaeaea;font-size:12px;'
            var okb = document.createElement('button')
            okb.textContent = '保存'
            okb.style.cssText = 'padding:8px 14px;border-radius:6px;cursor:pointer;font-size:12px;'
            var cxb = document.createElement('button')
            cxb.textContent = '取消'
            cxb.style.cssText = 'padding:8px 14px;border-radius:6px;cursor:pointer;font-size:12px;'
            function _commitEdit() { saveNote(editingItem, ei.value) }
            okb.addEventListener('click', function (e) { e.stopPropagation(); _commitEdit() })
            cxb.addEventListener('click', function (e) { e.stopPropagation(); editingItem = null; listSig = ''; renderList() })
            ei.addEventListener('keydown', function (e) {
              e.stopPropagation()
              if (e.key === 'Enter') _commitEdit()
              else if (e.key === 'Escape') { editingItem = null; listSig = ''; renderList() }
            })
            ebar.appendChild(ei); ebar.appendChild(okb); ebar.appendChild(cxb)
            listPanel.appendChild(ebar)
            setTimeout(function () { try { ei.focus(); ei.select() } catch (_) { /* ignore */ } }, 0)
          }
          // ==== 目标#11 颜色过滤栏：只列这批批注实际出现过的颜色，点一个只看那个色 ====
          var cfilter = paletteOf(items, colorForItem)
          if (colorFilter !== null) {
            var stillThere = false
            for (var kf = 0; kf < cfilter.pal.length; kf++) if (cfilter.pal[kf].hex === colorFilter) stillThere = true
            if (!stillThere) colorFilter = null
          }
          if (cfilter.pal.length >= 2) {
            var fbar = document.createElement('div')
            fbar.setAttribute('data-dshap-nodrag', '1')
            fbar.setAttribute('data-dshap-colorfilter', '1')
            fbar.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 8px;'
            var flbl = document.createElement('span')
            flbl.textContent = '颜色过滤'
            flbl.style.cssText = 'font-size:12px;color:var(--dsw-alias-label-tertiary,#999);white-space:nowrap;'
            fbar.appendChild(flbl)
            var fall = document.createElement('button')
            fall.textContent = '全部'
            fall.style.cssText = 'min-width:32px;height:32px;padding:0 10px;border-radius:16px;cursor:pointer;font-size:12px;font-weight:700;'
              + 'border:2px solid ' + (colorFilter === null ? '#fff' : 'transparent') + ';background:rgba(127,127,127,.22);color:#eaeaea;'
              + 'display:inline-flex;align-items:center;justify-content:center;'
            fall.addEventListener('click', function (e) { e.stopPropagation(); colorFilter = null; listSig = ''; renderList() })
            fbar.appendChild(fall)
            for (var pk = 0; pk < cfilter.pal.length; pk++) {
              (function (cell) {
                var b = document.createElement('button')
                b.setAttribute('data-dshap-colorcell', cell.hex)
                b.title = '只看这个颜色（' + cell.n + ' 条）；再点一下恢复全部'
                // 2026-11-29 用户箭头指「淡黄底那个看不清」：这里原先只走 inkOn（黑白二选一），
                // 列表徽标那行走的是 inkSafe —— 底色与黑白都拉不到 4.5:1 时，inkSafe 会补一圈反向光晕兜住字形。
                // 两处口径统一，免得同一种淡色在列表里清楚、在过滤条里糊。
                var _kc = inkSafe(cell.hex)
                b.style.cssText = 'min-width:32px;height:32px;border-radius:16px;cursor:pointer;font-size:12px;font-weight:700;padding:0 8px;'
                  + 'border:2px solid ' + (colorFilter === cell.hex ? '#fff' : 'transparent') + ';background:' + cell.hex + ';color:' + _kc.c + ' !important;'
                  + (_kc.s !== '' ? 'text-shadow:' + _kc.s + ';' : '')
                  + 'display:inline-flex;align-items:center;justify-content:center;'
                b.textContent = String(cell.n)
                b.addEventListener('click', function (e) {
                  e.stopPropagation()
                  colorFilter = (colorFilter === cell.hex) ? null : cell.hex
                  listSig = ''
                  renderList()
                })
                fbar.appendChild(b)
              })(cfilter.pal[pk])
            }
            listPanel.appendChild(fbar)
          }
          // ==== 画法过滤刀14 · 2026-12-08 用户「再加一层过滤，把这两个单独做一个过滤项」(截图：字体色 / 银光笔) ====
          try {
            var _inkN = 0, _glowN = 0
            for (var mi = 0; mi < items.length; mi++) {
              var _mit = items[mi]
              var _midx = (_mit.idx !== undefined && _mit.idx > 0) ? _mit.idx : (mi + 1)
              var _mm = (typeof window.__dshapHlMode === 'function') ? window.__dshapHlMode(_midx) : ''
              // 未注册签名的按插件兜底口径算作字体色（paint 侧模式取不到时也兜回 'ink'），免得"一过滤就空"
              if (_mm === 'glow') _glowN++; else _inkN++
            }
            if (items.length >= 1) {
              var mbar = document.createElement('div')
              mbar.setAttribute('data-dshap-nodrag', '1')
              mbar.setAttribute('data-dshap-modefilter', '1')
              mbar.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 8px;'
              var mlbl = document.createElement('span')
              mlbl.textContent = '画法过滤'
              mlbl.style.cssText = 'font-size:12px;color:var(--dsw-alias-label-tertiary,#999);white-space:nowrap;'
              mbar.appendChild(mlbl)
              ;[['', '全部'], ['ink', '字体色 ' + _inkN], ['glow', '银光笔 ' + _glowN]].forEach(function (p) {
                var bb = document.createElement('button')
                bb.textContent = p[1]
                bb.title = '只看这一类；再点一下恢复全部（与上面的颜色过滤取交集）'
                bb.style.cssText = 'min-width:32px;height:32px;padding:0 10px;border-radius:16px;cursor:pointer;font-size:12px;font-weight:700;'
                  + 'border:2px solid ' + (((modeFilter || '') === p[0]) ? '#fff' : 'transparent') + ';background:rgba(127,127,127,.22);color:#eaeaea;'
                  + 'display:inline-flex;align-items:center;justify-content:center;'
                bb.addEventListener('click', function (e) {
                  e.stopPropagation()
                  modeFilter = ((modeFilter || '') === p[0]) ? null : p[0]
                  listSig = ''
                  renderList()
                })
                mbar.appendChild(bb)
              })
              // 【第一百九十七刀·用户原话「在这里加一个 全部激活 按钮……点点一下，大不了再多点，双击一下它就过去了」】
              //   「待激活」＝it.offscreen（@L8379）：原文还没渲染进页面。唯一的激活手段＝走列表行同一个入口
              //   jumpTo(text)（@L4705，行点击在 @L8473 也是调它），逐条把那段滚出来渲染。
              //   再点一次＝硬停：掐掉后面排队的那些（不是只把按钮文案改了）。
              var actAllBtn = document.createElement('button')
      actAllBtn.setAttribute('data-ann-all', '1')
              actAllBtn.textContent = '全部缓存'
              actAllBtn.title = '一批只翻 3 页（约 4 秒）就交回界面；还有没亮的就再点一下接着来，直到剩 0。跑的过程中再点一下＝停'
              actAllBtn.style.cssText = 'min-width:32px;height:32px;padding:0 10px;border-radius:16px;cursor:pointer;font-size:12px;font-weight:700;'
                + 'border:2px solid rgba(47,111,208,.9);background:rgba(47,111,208,.28);color:#fff !important;'
                + 'display:inline-flex;align-items:center;justify-content:center;margin-left:auto;max-width:132px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:0 0 auto;'
              actAllBtn.addEventListener('click', function (e) {
                              e.stopPropagation()
                              // 【第二百刀·用户原话「这个点完之后，那些字也没有消失啊，所以是不是没有用啊？」＋「能不能多线程的分区域式的局部一块块的这样激活，这样速度会快一些」】
                              //   废掉上一版「逐条 jumpTo 来回跳」：屏幕只有一个窗口，跳到第 N 条时前面的必然又滚出视野，永远激活不完。
                              //   现走宿主窄口 __dshapLoadThrough 的分页采集器 harvestAll(@L14769)：从当前最小 seq 一路往上，每页把
                              //   整段更早的消息拉进页面并收进正文缓存，单向一趟不回头＝你要的「分区域一块块」。
                              //   （真并行做不到：JS 单线程＋宿主只有一个消息流，两路同时搬页会互相打断；分页串行已比来回跳快一个量级。）
                              var TC0 = null
                              try { TC0 = window.__dshapTextCache } catch (_) { TC0 = null }
                              if (!TC0 || typeof TC0.harvestAll !== 'function') { actAllBtn.textContent = '宿主没给窄口'; setTimeout(function () { try { actAllBtn.textContent = '全部缓存' } catch (_) { } }, 1800); return }
                var st0 = null; try { st0 = TC0.state() } catch (_) { st0 = null }
                function safeLeft() { try { var n = 0; for (var q = 0; q < items.length; q++) { var it = items[q]; if (!it || !it.offscreen) continue; var kn = false; try { kn = !!(TC0 && TC0.find && TC0.find(it.text)) } catch (_kf) { kn = false } if (!kn) n++ } return n } catch (_) { return -1 } }
      function btnNow() { var q = null; try { q = document.querySelector('[data-ann-all]') } catch (_) { }; return q || actAllBtn }
                function actLog(ev, stx) { try { if (!window.localStorage) return; var o = { at: Date.now(), ev: ev, left: safeLeft(), cnt: (TC0 && TC0.count) ? TC0.count() : -1, low: (TC0 && TC0.low) ? TC0.low() : null }; if (stx) { o.pages = stx.pages || 0; o.stop = stx.stop || '' } window.localStorage.setItem('dshap.actAll', JSON.stringify(o)) } catch (_al) { try { console.log('[全部激活] 探针写失败', ev, String(_al)) } catch (_c) { } } }
                var doneA = false
                if (st0 && st0.running) { try { TC0.stopHarvest() } catch (_) { }; actLog('stop-manual'); actAllBtn.textContent = '已停'; setTimeout(function () { try { actAllBtn.textContent = '全部缓存' } catch (_) { } }, 2000); return }
                // 【第202刀·用户原话「你现在点它，什么反应都没有了」＋「能不能分布式的多段同时激活」】
                //   并发否掉的理由在盘上有实证（@L5633-5637 抄录的宿主源码）：loadThrough 自带三把互斥锁
                //   (olderRequest / jumpPromise / loadingOlder)，任一命中就 return Promise.resolve() 空转 ⇒ 多段同开只有第一段动。
                //   「点了没反应」＝两件事撞车：①@L14885 空闲预热每 8 秒自己跑一趟 harvestAll，手一按命中 running 被当成停；
                //   ②起来的第一页被 olderRequest 锁吞掉 ⇒ 采集器判无进展当场停。改法：先无条件掐掉预热那趟，等 420ms 让在飞请求落地再起。
                try { TC0.stopHarvest() } catch (_) { }
                actAllBtn.textContent = '准备中…'
                setTimeout(function () {
                  actLog('start')
                    // 【第208刀·用户原话「之前这里不是有一个计时器吗？怎么又没有了呢？」】全部激活这条路以前没人起表，框是空的。
                    try { if (typeof progStartClock === 'function') progStartClock() } catch (_) { }
                  var tickA = null
                  try {
    TC0.harvestAll(function (stF) {
                      if (tickA !== null) { try { clearInterval(tickA) } catch (_) { } tickA = null }
                        try { if (typeof progStopClock === 'function') progStopClock() } catch (_) { }
                      var nLeft = safeLeft(); doneA = true
                      // 【读数刀·2026-12-24 逐条 find（用户指令「重启后点全部缓存，看打卡里每条 find 的命中读数」）】
                      //   纯记录、零行为改动。判的是唯一那个问题：这段原文到底在不在正文缓存里。
                      //   Y|seq=N|at=M＝在（且 seq 就是跳转该去的那一轮，不用再碰轮次表）；N＝缓存里确实没这句。
                      try {
                        var _fe = []
                        for (var _fq2 = 0; _fq2 < items.length && _fe.length < 12; _fq2++) {
                          var _fi2 = items[_fq2]
                          if (!_fi2) continue
                          var _fh2 = null
                          try { _fh2 = (TC0 && typeof TC0.find === 'function') ? TC0.find(_fi2.text) : null } catch (_h2e) { _fh2 = null }
                          _fe.push((_fh2 ? ('Y|seq=' + _fh2.seq + '|at=' + _fh2.at) : 'N') + '~' + String(_fi2.text || '').replace(/\s+/g, '').slice(0, 8))
                        }
                        dshapJT('findEach=[' + _fe.join(',') + ']cnt=' + ((TC0 && TC0.count) ? TC0.count() : -1))
                      } catch (_fex) { /* ignore */ }
                      // 【刀·2026-12-24 逐条补取（用户原话「全部缓存 还是不能 消除 原文不在视野」）】
                      //   读数实证：cacheCount=494 但徽标不消 ⇒ find() 已是子串匹配仍落空，因为采集器只收
                      //   [data-chat-anchor-key] 的助手正文行，而标注常标在**用户自己发的那句**上（seqKey=13:input-message…），
                      //   那句话从没进过缓存。这里对清单里仍未命中的条目，按它自己的锚点单独要那一轮正文拉进页面再 harvest；
                      //   正文一旦进缓存，find() 自然命中 ⇒ 徽标自己消失（不加任何假标记）。查不到锚点的条目直接跳过＝fail-open。
                      try {
                        var _fmQ = [], _fmI = 0
                        for (var _fq = 0; _fq < items.length && _fmQ.length < 8; _fq++) {
                          var _fi = items[_fq]
                          if (!_fi || !_fi.offscreen) continue
                          var _fh = false; try { _fh = !!(TC0.find && TC0.find(_fi.text)) } catch (_fe) { _fh = false }
                          if (_fh) continue
                          var _fs = null; try { _fs = annResolveAnchor(String(_fi.seqKey || '')) } catch (_ae) { _fs = null }
                          if (_fs === null || !(typeof _fs.seq === 'number' && _fs.seq > 0)) continue
                          _fmQ.push({ it: _fi, seq: _fs.seq })
                        }
                        var _fmStep = function () {
                          if (_fmI >= _fmQ.length) { if (_fmQ.length > 0) { try { renderList() } catch (_) { } } return }
                          var job = _fmQ[_fmI++]
                          try {
                            if (typeof window.__dshapLoadThrough === 'function') window.__dshapLoadThrough(job.seq)
                          } catch (_) { }
                          setTimeout(function () {
                            try { if (typeof TC0.harvest === 'function') TC0.harvest() } catch (_) { }
                            setTimeout(_fmStep, 700)
                          }, 1300)
                        }
                        if (_fmQ.length > 0) { try { dshapJT('fillMissing=' + _fmQ.length) } catch (_) { }; setTimeout(_fmStep, 400) }
                      } catch (_fmx) { /* ignore */ }
                      actLog('end', { stop: (stF && stF.stop) || '', pages: (stF && stF.pages) || 0, left: nLeft, low: TC0.low ? TC0.low() : null })
                      var bE = btnNow(); if (bE) { bE.textContent = (nLeft === 0) ? '✓ 已缓存' : ((stF && stF.stop === 'top') ? '到顶·剩 ' + nLeft : (stF && stF.stop === 'batch') ? ('这批完·再点·剩 ' + nLeft) : ('第 ' + ((stF && stF.pages) || 0) + '页·剩 ' + nLeft));                        if (nLeft === 0) { bE.style.background = 'rgba(46,160,67,.35)'; bE.style.borderColor = 'rgba(46,160,67,.9)' } else if (bE !== actAllBtn) { actAllBtn.textContent = bE.textContent } }
                      listSig = ''
                      setTimeout(function () { try { renderList() } catch (_) { } }, 300)
                      setTimeout(function () { try { var bR = btnNow(); bR.textContent = '全部缓存'; bR.style.background = 'rgba(47,111,208,.28)'; bR.style.borderColor = 'rgba(47,111,208,.9)' } catch (_) { } }, 6000)
                    }, 3)
                  } catch (_hE) { actAllBtn.textContent = '启动失败'; actLog('throw') }
                  try {
                    tickA = setInterval(function () {
                      var s1 = null; try { s1 = TC0.state() } catch (_) { return }
                      if (!s1 || !s1.running) { if (tickA !== null) { try { clearInterval(tickA) } catch (_) { } tickA = null }; return }
                      try { renderList() } catch (_) { }
                      var bT = btnNow(); if (bT) bT.textContent = '加载 ' + (s1.pages || 0) + '页·剩 ' + safeLeft()
                    }, 500)
                  } catch (_) { }
                  // 【第203刀】看门狗：3.2 秒还既没 running 也没结束 ⇒ 不再挂「准备中」，把失败摊出来
                  setTimeout(function () {
                    var s2 = null; try { s2 = TC0.state() } catch (_) { s2 = null }
                    if (doneA) return
                    if (!s2 || !s2.running) {
                      try { window.localStorage.setItem('dshap.actAll', JSON.stringify({ at: Date.now(), ev: 'not-started', cnt: (TC0 && TC0.count) ? TC0.count() : -1, low: (TC0 && TC0.low) ? TC0.low() : null })) } catch (_) { }
                      try { actAllBtn.textContent = '没启动·缓存' + ((TC0 && TC0.count) ? TC0.count() : '?') } catch (_) { }
                    }
                  }, 3200)
                }, 420)
                            })
              mbar.appendChild(actAllBtn)
              listPanel.appendChild(mbar)
            }
          } catch (_) { /* ignore */ }
          if (items.length === 0) {
            var empty = document.createElement('div')
            empty.textContent = '本对话暂无批注'
            empty.style.cssText = 'color:#bdbdbd;padding:6px 0;'
            listPanel.appendChild(empty)
            return
          }
          // C 方案（用户 m01283「只针对快照，也只针对当前对话」）：点条目本地渲染建标时存下来的
          //   那一整段原文，并把被批注的那句高亮出来。零宿主往返 → 重启后也是毫秒级。
          var annFillDetail = function (detail, it) {
            detail.textContent = ''
            var snap = String(it.snap || '')
            var sel = String(it.text || '')
            // 面板条目可能来自 collectAnnotations 的精简映射（不带 snap）→ 按原文回头去盘上清单查一次
            if (snap === '' && sel !== '') {
              try {
                var dl2 = markerListFor()
                for (var dj = 0; dj < dl2.length; dj++) {
                  if (String(dl2[dj].text || '') === sel && dl2[dj].snap) { snap = String(dl2[dj].snap); break }
                }
              } catch (_dk) { /* 查不到就退回只看那一句 */ }
            }
            var body = snap !== '' ? snap : sel
            var idx = sel !== '' ? body.indexOf(sel) : -1
            var pre = ''
            var mid = body
            var post = ''
            if (idx >= 0) {
              pre = body.slice(0, idx)
              mid = body.slice(idx, idx + sel.length)
              post = body.slice(idx + sel.length)
            }
            if (pre !== '') detail.appendChild(document.createTextNode(pre))
            if (mid !== '') {
              var mk = document.createElement('mark')
              mk.textContent = mid
              mk.style.cssText = 'background:rgba(255,206,84,.38);color:inherit;border-radius:3px;padding:0 2px;'
              detail.appendChild(mk)
            }
            if (post !== '') detail.appendChild(document.createTextNode(post))
            if (snap === '') {
              var hint = document.createElement('div')
              hint.textContent = '（这条是老标注，没存整段原文；下面只有被批注的那一句）'
              hint.style.cssText = 'margin-top:6px;font-size:12px;color:#9a9a9a;'
              detail.appendChild(hint)
            }
            if (it.note) {
              var nt = document.createElement('div')
              nt.textContent = '【批注】' + it.note
              nt.style.cssText = 'margin-top:8px;padding-top:6px;border-top:1px dashed rgba(127,127,127,.35);color:#e6e6e6;'
              detail.appendChild(nt)
            }
            detail.setAttribute('data-filled', '1')
            detail.setAttribute('data-source', snap !== '' ? 'snapshot' : 'quote-only')
          }
          // C 方案的真身（用户 m01439「还是非常的卡……C不能实现吗」）：
          //   不是"在面板里看副本"，而是**把本地快照块插进对话区并立刻滚过去**——零网络往返，
          //   位置按建标时记的 turn 尽量贴近真实位置；内容明确标成「本地快照」不冒充原文。
          var annSnapOverrideText = ''
          var annSnapInFlow = function (it) {
            try {
              var sel = String(it.text || '')
              var snap = String(it.snap || '')
              if (snap === '' && sel !== '') {
                try {
                  var dl3 = markerListFor()
                  for (var dk3 = 0; dk3 < dl3.length; dk3++) {
                    if (String(dl3[dk3].text || '') === sel && dl3[dk3].snap) { snap = String(dl3[dk3].snap); break }
                  }
                } catch (_d3) { snap = '' }
              }
              if (annSnapOverrideText !== '') snap = annSnapOverrideText
              var body = snap !== '' ? snap : sel
              if (body === '') return false
              var old = document.querySelectorAll('.dshap-flow-snap')
              for (var oi = 0; oi < old.length; oi++) { if (old[oi].parentNode !== null) old[oi].parentNode.removeChild(old[oi]) }
              var anyRow = document.querySelector('[data-chat-flow-kind],[data-chat-anchor-key]')
              var host = (anyRow !== null && anyRow.parentElement !== null) ? anyRow.parentElement : document.querySelector('#chat')
              if (host === null) return false
              var box = document.createElement('div')
              box.className = 'dshap-flow-snap'
              box.setAttribute('data-dshap-snap', '1')
              box.style.cssText = 'margin:10px 0;padding:10px 12px;border-radius:10px;'
                + 'background:rgba(255,206,84,.10);border-left:4px solid #ffce54;'
                + 'font-size:14px;line-height:1.75;white-space:pre-wrap;word-break:break-word;color:inherit;'
              var banner = document.createElement('div')
              banner.textContent = '本地缓存原文 · 0 往返（不向宿主取历史）· 已定位并高亮'
              banner.style.cssText = 'font-size:12px;line-height:1.5;margin-bottom:6px;opacity:.75;'
              box.appendChild(banner)
              var idx = sel !== '' ? body.indexOf(sel) : -1
              if (idx >= 0) {
                box.appendChild(document.createTextNode(body.slice(0, idx)))
                var mk2 = document.createElement('mark')
                mk2.textContent = body.slice(idx, idx + sel.length)
                mk2.style.cssText = 'background:rgba(255,206,84,.42);color:inherit;border-radius:3px;padding:0 2px;'
                box.appendChild(mk2)
                box.appendChild(document.createTextNode(body.slice(idx + sel.length)))
              } else {
                box.appendChild(document.createTextNode(body))
              }
              if (it.note) {
                var nt2 = document.createElement('div')
                nt2.textContent = '【批注】' + it.note
                nt2.style.cssText = 'margin-top:8px;padding-top:6px;border-top:1px dashed rgba(127,127,127,.35);font-size:13px;'
                box.appendChild(nt2)
              }
              // 落点：找第一条「轮次 >= 本条轮次」的行，插在它前面；找不到就放到最末
              var at = null
              var want = (typeof it.turn === 'number' && it.turn >= 0) ? it.turn : -1
              if (want >= 0) {
                var rows = host.querySelectorAll('[data-chat-turn]')
                for (var ri = 0; ri < rows.length; ri++) {
                  var rn = Number(rows[ri].getAttribute('data-chat-turn'))
                  if (isFinite(rn) && rn >= want) { at = rows[ri]; break }
                }
              }
              if (at !== null && at.parentNode !== null) at.parentNode.insertBefore(box, at)
              else host.appendChild(box)
              try { box.scrollIntoView({ block: 'center' }) } catch (_sc) { box.scrollIntoView() }
              // React 容器重绘会把这个块清掉：2 秒内每 250ms 补挂一次（判据在页面上，不在我这一行代码里）
              var keepN = 0
              var keepT = setInterval(function () {
                keepN++
                if (document.body.contains(box) === false) {
                  try { host.appendChild(box) } catch (_kn) { /* 宿主换容器了，放弃补挂 */ }
                }
                if (keepN > 8) clearInterval(keepT)
              }, 250)
              return true
            } catch (_snapflow) { return false }
          }
          // 2026-12-01 用户 m01813（截图 `pic-1201-0006-9ca80ba8.png`）判「这个功能没有用」：
          //   那张图上那块副本被追加在会话最末（turn 取不到就走 appendChild），他本来就在最底部，
          //   等于凭空多出一条假消息；而且只复制出一句话，没让他「看到整段」。
          //   改法：不再往宿主正文里写任何东西（.dshap-flow-snap 停用），改成插件自己的阅读浮层——
          //   一次给出这一段＋前后文，0 往返；真位置由「↦ 跳正文」按需去连，后台进行、不挡人。
          var annReaderOpen = function (it) {
            try {
              var oldR = document.getElementById('dshap-reader')
              if (oldR !== null && oldR.parentNode !== null) oldR.parentNode.removeChild(oldR)
              var need = String((it && (it.snap || it.text)) || '')
              var hit = null
              try {
                if (window.__dshapTextCache && typeof window.__dshapTextCache.find === 'function' && need !== '') {
                  hit = window.__dshapTextCache.find(need)
                }
              } catch (_rd0) { hit = null }
              var mem = {}
              try { mem = (window.__dshapTextCache && window.__dshapTextCache.mem) ? window.__dshapTextCache.mem : {} } catch (_rd1) { mem = {} }
              var wrap = document.createElement('div')
              wrap.id = 'dshap-reader'
              wrap.setAttribute('data-dshap', 'reader')
              wrap.style.cssText = 'position:fixed;inset:0;z-index:2147482000;display:flex;align-items:stretch;justify-content:flex-end;background:rgba(0,0,0,.52);'
              var pane = document.createElement('div')
              pane.style.cssText = 'width:min(880px,86vw);height:100%;overflow:auto;background:#17181a;color:#e8e8e8;'
                + 'box-shadow:-12px 0 40px rgba(0,0,0,.55);padding:18px 22px 90px;font-size:15px;line-height:1.9;'
              var hd = document.createElement('div')
              hd.style.cssText = 'position:sticky;top:-18px;margin:-18px -22px 14px;padding:14px 22px;background:#1d1f22;'
                + 'border-bottom:1px solid rgba(127,127,127,.3);display:flex;gap:10px;align-items:center;font-size:13px;'
              var hdT = document.createElement('div')
              hdT.style.cssText = 'flex:1 1 auto;min-width:0;color:#d8d8d8;'
              hdT.innerHTML = '<b style="font-size:14px;color:#fff">本地文字块</b> · 0 往返（不向宿主取历史） · '
                + (hit !== null ? '命中缓存第 <b>' + hit.seq + '</b> 条' : '未命中缓存，用建标时存的这一段')
              hd.appendChild(hdT)
              var jb = document.createElement('button')
              jb.type = 'button'
              jb.textContent = '↦ 跳正文'
              jb.style.cssText = 'flex:0 0 auto;cursor:pointer;border:1px solid rgba(127,127,127,.5);background:transparent;'
                + 'color:#e8e8e8 !important;border-radius:8px;padding:4px 10px;font-size:13px;'
              jb.addEventListener('click', function () {
                try { jumpToScrolling(need, '') } catch (_jb) { /* 宿主跳转失败不影响本地阅读 */ }
              })
              hd.appendChild(jb)
              var xb = document.createElement('button')
              xb.type = 'button'
              xb.textContent = '✕'
              xb.title = '关闭（Esc）'
              xb.style.cssText = 'flex:0 0 auto;cursor:pointer;border:0;background:transparent;color:#e8e8e8 !important;font-size:16px;padding:0 4px;'
              xb.addEventListener('click', function () { if (wrap.parentNode !== null) wrap.parentNode.removeChild(wrap) })
              hd.appendChild(xb)
              pane.appendChild(hd)
              // 正文：命中就以它为中心取前后各 8 条（缓存里有的才拼），没有就只显示这一条
              var seqs = []
              for (var k in mem) { if (Object.prototype.hasOwnProperty.call(mem, k)) { var kn = parseInt(k, 10); if (isFinite(kn)) seqs.push(kn) } }
              seqs.sort(function (a, b) { return a - b })
              var pick = []
              if (hit !== null) {
                for (var si = 0; si < seqs.length; si++) {
                  if (seqs[si] >= hit.seq - 8 && seqs[si] <= hit.seq + 8) pick.push(seqs[si])
                }
              }
              if (pick.length === 0 && need !== '') pick.push(-1)
              var markDone = false
              for (var pi = 0; pi < pick.length; pi++) {
                var sq = pick[pi]
                var full = String(sq === -1 ? (it.snap || need) : (mem[String(sq)] || ''))
                if (full === '') continue
                if (full.length > 3000) full = full.slice(0, 3000) + '…'
                var bd = document.createElement('div')
                bd.style.cssText = 'margin:0 0 14px;padding:10px 14px;border-radius:10px;background:rgba(255,255,255,.04);'
                  + 'border:1px solid rgba(127,127,127,.18);white-space:pre-wrap;word-break:break-word;'
                if (sq !== -1) {
                  var tg = document.createElement('div')
                  tg.textContent = 'seq ' + sq
                  tg.style.cssText = 'font-size:12px;color:#8b8b8b;margin-bottom:4px;'
                  bd.appendChild(tg)
                }
                var isHitRow = (markDone === false) && need !== '' && full.indexOf(need) >= 0
                if (isHitRow) {
                  markDone = true
                  var p0 = full.indexOf(need)
                  var preT = document.createTextNode(full.slice(0, p0))
                  var mk = document.createElement('mark')
                  mk.textContent = need
                  mk.style.cssText = 'background:rgba(255,206,84,.38);color:inherit;padding:1px 2px;border-radius:4px;'
                  var postT = document.createTextNode(full.slice(p0 + need.length))
                  bd.appendChild(preT); bd.appendChild(mk); bd.appendChild(postT)
                  bd.setAttribute('data-hit', '1')
                  bd.style.borderColor = 'rgba(255,206,84,.55)'
                } else {
                  bd.appendChild(document.createTextNode(full))
                }
                if (pi === pick.length - 1 && String(it.note || '') !== '') {
                  var nt3 = document.createElement('div')
                  nt3.textContent = '【批注】' + String(it.note)
                  nt3.style.cssText = 'margin-top:8px;padding-top:6px;border-top:1px dashed rgba(127,127,127,.35);font-size:13px;color:#e0d3a8;'
                  bd.appendChild(nt3)
                }
                pane.appendChild(bd)
              }
              if (markDone === false && need !== '') {
                var tip0 = document.createElement('div')
                tip0.style.cssText = 'font-size:13px;color:#b9b9b9;'
                tip0.textContent = '（原文里没找到被批注的那一句，可能这条是老标注；下面只有存的片段）'
                pane.appendChild(tip0)
              }
              // 底部进度：后台补齐历史时每 600ms 刷新一次，看得见「在连」，但不用等它
              var ft = document.createElement('div')
              ft.id = 'dshap-reader-ft'
              ft.style.cssText = 'position:sticky;bottom:-90px;margin:18px -22px -90px;padding:12px 22px;background:#1d1f22;'
                + 'border-top:1px solid rgba(127,127,127,.3);font-size:13px;color:#cfcfcf;display:flex;gap:12px;align-items:center;'
              var ftT = document.createElement('div')
              ftT.style.cssText = 'flex:1 1 auto;'
              ft.appendChild(ftT)
              var hy = document.createElement('button')
              hy.type = 'button'
              hy.textContent = '后台补齐历史'
              hy.style.cssText = 'flex:0 0 auto;cursor:pointer;border:1px solid rgba(127,127,127,.5);background:transparent;'
                + 'color:#e8e8e8 !important;border-radius:8px;padding:4px 10px;font-size:13px;'
              hy.addEventListener('click', function () {
                try {
                  if (typeof window.__dshapTextCache.harvestAll === 'function') window.__dshapTextCache.harvestAll(function () {})
                } catch (_hy) { /* 补齐失败不影响已缓存的部分 */ }
              })
              ft.appendChild(hy)
              pane.appendChild(ft)
              function paintFt() {
                var st0 = { kind: 'idle', before: 0, low: 0 }
                var cnt = 0
                try {
                  var s1 = window.__dshapTextCache.state()
                  if (s1 && typeof s1 === 'object' && typeof s1.kind === 'string') st0 = s1
                  cnt = window.__dshapTextCache.count()
                } catch (_pf) { st0 = { kind: 'none', before: 0, low: 0 }; cnt = 0 }
                if (st0.kind === 'page') {
                  ftT.textContent = '后台同步中：已借到 seq ' + st0.before + '（当前最低 ' + st0.low + '）· 本地已攒 ' + cnt + ' 条 · 不用等它'
                } else if (st0.kind === 'none') {
                  ftT.textContent = '本地已攒 ' + cnt + ' 条（这个宿主没暴露后台取页口，只能攒看过的）'
                } else {
                  ftT.textContent = '后台同步：空闲 · 本地已攒 ' + cnt + ' 条' + (st0.stop ? '（上次停因：' + st0.stop + '）' : '')
                }
              }
              paintFt()
              var ftT2 = setInterval(paintFt, 600)
              wrap.appendChild(pane)
              wrap.addEventListener('click', function (ev) {
                if (ev.target === wrap) { clearInterval(ftT2); if (wrap.parentNode !== null) wrap.parentNode.removeChild(wrap) }
              })
              xb.addEventListener('click', function () { clearInterval(ftT2) })
              function onKeyR(e) { if (e.key === 'Escape') { clearInterval(ftT2); if (wrap.parentNode !== null) wrap.parentNode.removeChild(wrap); document.removeEventListener('keydown', onKeyR, true) } }
              document.addEventListener('keydown', onKeyR, true)
              document.body.appendChild(wrap)
              // React 容器不会清到这里（挂在 body 上），但面板重画会重建行：这块不依赖宿主，只要 body 在
              return true
            } catch (_rd) {
              // 自查口：浮层没打开时把真错因留在页面上，不用开控制台猜
              try { window.__dshapReaderErr = String((_rd && _rd.stack) || _rd) } catch (_rd2) { /* 忽略 */ }
              return false
            }
          }
          for (var i = 0; i < items.length; i++) {
            (function (idx, it) {
              // 目标#11：过滤中且这条不是那个色 → 整条不建
              if (colorFilter !== null && cfilter.rows[idx] !== colorFilter) return
              // 【画法过滤刀14】口径与上面统计一致：编号取 it.idx，未注册签名按兜底算字体色(ink)
              if (modeFilter !== null) {
                var _fidx = (it.idx !== undefined && it.idx > 0) ? it.idx : (idx + 1)
                var _fmode = (typeof window.__dshapHlMode === 'function') ? window.__dshapHlMode(_fidx) : ''
                if (_fmode !== 'glow') _fmode = 'ink'
                if (_fmode !== modeFilter) return
              }
              var rowEl = document.createElement('div')
              rowEl.style.cssText = 'display:flex;gap:8px;align-items:flex-start;padding:6px;border-radius:8px;cursor:pointer;'
              rowEl.addEventListener('mouseenter', function () { rowEl.style.background = 'rgba(127,127,127,.18)' })
              rowEl.addEventListener('mouseleave', function () { rowEl.style.background = 'transparent' })
              var badgeNum = (it.idx !== undefined && it.idx > 0) ? it.idx : (idx + 1)
              var badge = document.createElement('span')
              var badgeBg = (function () {
                // 2026-12-01 刀C2（用户「小标颜色和标记色彩一样」）：大纲圆点借用同号正文高亮的颜色，物理同源必一致。
                // 2026-12-01 22:04 复发订正（截图 pic-1201-2155-7fcd0e20：五个圆点全成灰底，用户「同样的错误又在犯」）：
                //   高亮块存的是**32% 半透明**色（L3913 hexToRgba(...,0.32)），旧写法正则连 rgba( 一起放行 →
                //   半透明铺在深色面板上＝灰。徽标是实心块，只准接受**不透明**色；带 alpha 的一律回退算法色
                //   （与上方「颜色过滤」胶囊同一个 colorForItem，所以色相仍与高亮同源，只是不再半透明）。
                try {
                  // 【2026-12-03 桥重搭】优先读新 <mark> 上写死的实心色（wrapRangeInk 写的
                  //   data-ann-col），这样大纲圆点与正文底色**必然同一个值**，不再各自算一遍。
                  // 【真凶 2026-12-03 · 用户「还是绿色」+ 截图「过滤胶囊有粉3黄2青2，徽标却全绿」】
                  //   以前顺序＝先回读正文 mark 的 data-ann-col → 再回读老高亮块 → 最后才查色表。
                  //   正文属性里是哈希兜底绿，于是**永远盖住色表**：我改 resolveItemColor 毫无反应，
                  //   因为它排在第③优先级。现改为**色表精确命中(item:)最优先**，落空才回退读 DOM。
                  var _tcol = resolveItemColor(it.text, badgeNum)
                  if (String(window.__dshapColSrc || '').indexOf('item:') === 0) return _tcol
                  var _mk = document.querySelector('mark.dsh-ann-mark[data-ann-index="' + String(badgeNum) + '"]')
                  if (_mk) {
                    var _mc = String(_mk.getAttribute('data-ann-col') || '').trim()
                    if (/^#[0-9a-fA-F]{3,8}$/.test(_mc)) return _mc
                  }
                  // 【2026-12-04 改读注册色】浮层已删，列表不再去 DOM 找 .dsh-ann-hl；
                //   直接问编号的注册色口(字体色给实心 hex，银光笔把 rgba 还原成实心 hex)。
                var _regc = (typeof window.__dshapHlColor === 'function') ? String(window.__dshapHlColor(String(badgeNum)) || '') : ''
                if (/^#[0-9a-fA-F]{3,8}$/.test(_regc)) return _regc
                var _hb = null
                  if (_hb) {
                    var _hc = String(_hb.style.background || _hb.style.backgroundColor || '').trim()
                    var _ma = _hc.match(/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/i)
                    if (/^#[0-9a-fA-F]{3,8}$/.test(_hc)) return _hc
                    if (_ma && parseFloat(_ma[1]) >= 0.999) return _hc
                  }
                } catch (_) { /* ignore */ }
                return resolveItemColor(it.text, badgeNum) || '#e8e8e8'
              })()
              badge.textContent = String(badgeNum)
              badge.style.cssText = 'flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;'
                + 'min-width:32px;height:32px;border-radius:16px;font-size:13px;font-weight:700;color:' + inkSafe(badgeBg).c + ' !important;' + (inkSafe(badgeBg).s !== '' ? 'text-shadow:' + inkSafe(badgeBg).s + ';' : '')
                + 'background:' + badgeBg + ';'
              rowEl.appendChild(badge)
              var body = document.createElement('div')
              body.style.cssText = 'flex:1 1 auto;min-width:0;'
              var t = document.createElement('div')
              t.textContent = it.text || '(无原文)'
              t.style.cssText = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'
              body.appendChild(t)
              if (it.note) {
                var nt = document.createElement('div')
                nt.textContent = '批注：' + it.note
                nt.style.cssText = 'color:#cfcfcf;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'
                body.appendChild(nt)
              }
              rowEl.appendChild(body)
              if (it.pending) {
                var pt = document.createElement('span')
                pt.textContent = '未发送'
                pt.style.cssText = 'flex:0 0 auto;font-size:12px;color:#cfcfcf;border:1px solid currentColor;border-radius:6px;padding:0 6px;'
                rowEl.appendChild(pt)
              }
              // 【第一百九十九刀·用户原话「这个点完之后，那些字也没有消失啊，所以是不是没有用啊？」】
              //   旧判据 it.offscreen ＝ textOnScreen(@L3386)，只认**此刻挂在 DOM 上的气泡标签**。屏幕只有一个窗口：
              //   逐条跳过去时前面的必然又滚出视野 ⇒ 徽标永远消不掉，「全部激活」看着就像点了没反应。
              //   不是按钮坏了，是判据问错了问题。现改问正文缓存 __dshapTextCache.find()：查得到这段原文＝那一段
              //   真被 loadThrough 拉进页面并收进过缓存（持久，不随滚动失效）＝这条已激活，不再挂徽标。
              var _actKnown = false
              try { if (window.__dshapTextCache && typeof window.__dshapTextCache.find === 'function') { _actKnown = !!window.__dshapTextCache.find(it.text) } } catch (_akE) { _actKnown = false }
              if (it.offscreen && !_actKnown) {
                // 「全部标注」列出来的早期条目：宿主还没渲染这一行，跳不过去，但条数与原文看得见
                var ot = document.createElement('span')
                // 【刀·2026-12-24 徽标说实话】用户读数「出面这样的情况怎么处理」＋探针实证（missN=3、
                //   视野停在第84轮、这三条在第7/20轮）：旧文案「待激活」让人以为坏了。真话是
                //   「原文在第 N 轮·不在当前视野」。轮次号取 seqKey 冒号前的序号（与自愈 @L5384 同一口径），
                //   取不到就退回不带号的实话文案（fail-open）。
                // 【刀·2026-12-24 徽标说真轮次】原先取 seqKey 冒号前的数＝块号，显示出来的「原文在第 N 轮」是假数字。
                //   改走 annResolveAnchor（与跳转同一个口径）：查得到就给真轮次；查不到就退回实话文案，不编数。
                var _turnN = ''
                // 【刀·2026-12-24 徽标也先问正文缓存】实测 jt=anchorMiss|n=115|seqRange=-1--1 ⇒ DOM 轮次表
                //   一个有效 seq 都没有，annResolveAnchor 恒空 ⇒ 这里永远只能显示「原文不在视野」，
                //   连第几轮都不给。正文缓存 find() 返回的 seq 是真轮次，先问它；问不到才退回旧口径（fail-open）。
                try {
                  var _tcb = window.__dshapTextCache
                  if (_tcb && typeof _tcb.find === 'function') {
                    var _fb = _tcb.find(it.text)
                    if (_fb !== null && _fb !== undefined && _fb.seq > 0) _turnN = String(_fb.seq)
                  }
                } catch (_bbE) { /* 原样走老路 */ }
                if (_turnN === '') {
                  try {
                    var _rr = annResolveAnchor(String(it.seqKey || ''))
                    if (_rr !== null && typeof _rr.seq === 'number' && _rr.seq > 0) _turnN = String(_rr.seq)
                  } catch (_btE) { _turnN = '' }
                }
                // 【#5·2026-12-25】徽标先问地址簿（P6：那条永远消不掉的「原文不在视野」）。
                //   索引里有轮号 ⇒ 说明位置已经记住、点这一行就能过去，于是换成实话文案＋点它可收掉（只收提示，不删批注）。
                //   关闸：localStorage dshap.badgeIdx='off'
                try {
                  var _IXb = window.__dshapAnnIdx
                  if (_IXb && !_IXb.off() && String(localStorage.getItem('dshap.badgeIdx') || '') !== 'off') {
                    var _rb5 = _IXb.get(_IXb.sidNow(), String(it.seqKey || ''), it.text)
                    if (_rb5 && _rb5.t >= 0) {
                      _turnN = String(_rb5.t)
                      ot.textContent = '原文在第 ' + _turnN + ' 轮 · 位置已记住（点行直接过去）'
                      ot.title = '插件已把这条的轮号存进地址簿：点这一行就能跳过去。\n点这个提示可以把它收掉（只收提示，不删批注）。'
                      ot.style.borderStyle = 'solid'
                      ot.style.cursor = 'pointer'
                      ot.addEventListener('click', function (ev5) {
                        try { ev5.stopPropagation() } catch (_) { /* ignore */ }
                        try { if (ot.parentNode !== null) ot.parentNode.removeChild(ot) } catch (_) { /* ignore */ }
                      })
                    }
                  }
                } catch (_bd5) { /* 问不到就保留原来的实话文案 */ }
                ot.textContent = _turnN === '' ? '原文不在视野' : ('原文在第 ' + _turnN + ' 轮')
                ot.title = '这条的原文在第 ' + _turnN + ' 轮，宿主当前只渲染了视野内的行，所以这里点不动它。\n'
                  + '要看内容：直接点右边的「全文」（读插件缓存，不用宿主搬页）。\n'
                  + '要跳过去：往上滚到那一轮附近，这个提示会自动消失。'
                ot.style.cssText = 'flex:0 0 auto;font-size:12px;color:#9a9a9a;border:1px dashed currentColor;border-radius:6px;padding:0 6px;'
                rowEl.appendChild(ot)
              }
              var acts = document.createElement('div')
              acts.style.cssText = 'flex:0 0 auto;display:flex;gap:8px;align-items:center;'
              // 宿主 0.2.2-rc.3 起 click 可能不上来：pointerdown 也认，400ms 内去重防双触发
              var bindAct = function (btn, fn) {
                var lastDown = 0
                var fire = function (e) {
                  e.stopPropagation(); e.preventDefault()
                  // 2026-12-02 用户读数「连点被吞：要点第二下才算数」。旧写法是一把 400ms 死锁，
                  // 它想挡的是「同一次按下派生出的重复 click」，实际把「用户的下一次真点击」也吞了。
                  // 现在只认 pointerdown 之后 350ms 内的那个 click 为重复；下一次 pointerdown 立刻执行。
                  if (e.type === 'click') { if (Date.now() - lastDown < 350) return } else { lastDown = Date.now() }
                  fn()
                }
                btn.addEventListener('pointerdown', fire)
                btn.addEventListener('click', fire)
              }
              var eb = document.createElement('span')
              // 2026-11-28：这里的 ✏ 在用户机器上被 emoji 字体画成一个白色疙瘩（截图可见），
              // 换成带「文字呈现」选择符的铅笔，强制按普通字形渲染。
              eb.textContent = '\u270E\uFE0E'; eb.title = '改批注'
              eb.style.cssText = 'cursor:pointer;font-size:20px;line-height:1;padding:6px 10px;border-radius:8px;'
                + 'border:1px solid var(--dsw-alias-border-inverted,#444);background:rgba(127,127,127,.12);'
              eb.addEventListener('mouseenter', function () { eb.style.background = 'rgba(127,127,127,.28)' })
              eb.addEventListener('mouseleave', function () { eb.style.background = 'rgba(127,127,127,.12)' })
              bindAct(eb, function () { editItem(it) })
              var db = document.createElement('span')
              db.textContent = '🗑'; db.title = '清除这条（本地隐藏，不改历史消息）'
              db.style.cssText = 'cursor:pointer;font-size:20px;line-height:1;padding:6px 10px;border-radius:8px;'
                + 'border:1px solid var(--dsw-alias-border-inverted,#444);background:rgba(127,127,127,.12);'
              db.addEventListener('mouseenter', function () { db.style.background = 'rgba(255,90,90,.28)' })
              db.addEventListener('mouseleave', function () { db.style.background = 'rgba(127,127,127,.12)' })
              bindAct(db, function () { removeItem(it) })
              acts.appendChild(eb); acts.appendChild(db)
              rowEl.appendChild(acts)
              // 2026-11-27 用户读数「点条目不动、不会跳到标记位置」：整行也只绑了 click，
              // 与 ✏/🗑 同一病因 → 复用 bindAct（pointerdown + click，400ms 去重）。
              // S1（2026-11-30 用户原话「像打开文本文件似的瞬间看到内容」「长上下文卡顿没解决」）：
              //   点行＝当场展开全文（it.text/note 画批注时就存了盘，不碰宿主、零翻页）；
              //   「跳正文」降级成展开区里的小按钮，想跳再跳。
              // 2026-12-02 用户原话「缩略的这一块是直接跳过去，而点旁边这个应该是……段落文字全部展示在这里。
              //   你预览一下，不想过去就没必要跳过去」（判据随需求改，第 1 次：原「↦ 跳正文」按钮与点行重复，撤）
              //   → 旁边按钮＝原地展开/收起这条批注的完整原文（盘上存的 it.text，不碰宿主、零等待）。
              var goBtn = document.createElement('span')
              goBtn.textContent = '▤ 全文'; goBtn.title = '在这里展开/收起这条批注的完整原文（不跳转、不等待）'
              goBtn.style.cssText = 'cursor:pointer;font-size:12px;padding:2px 8px;border-radius:6px;'
                + 'border:1px solid var(--dsw-alias-border-inverted,#555);color:#9ecbff;'
              bindAct(goBtn, function () {
                if (detail.style.display !== 'none') {
                  detail.style.display = 'none'
                  goBtn.textContent = '▤ 全文'
                  return
                }
                var fullTxt = String(it.text || '(无原文)')
                if (fullTxt.length > 4000) fullTxt = fullTxt.slice(0, 4000) + '…'
                detail.textContent = fullTxt + (it.note ? '\n批注：' + it.note : '')
                detail.style.display = 'block'
                goBtn.textContent = '▤ 收起'
              })
              acts.insertBefore(goBtn, eb)
              var detail = document.createElement('div')
              detail.style.cssText = 'display:none;flex:1 1 100%;margin:6px 0 2px;padding:8px 10px;border-radius:8px;'
                + 'background:rgba(127,127,127,.10);font-size:13px;line-height:1.7;white-space:pre-wrap;'
                + 'word-break:break-word;color:#e8e8e8;border-left:3px solid ' + (resolveItemColor(it.text, badgeNum) || '#e8e8e8') + ';'
              var statusEl = document.createElement('div')
              statusEl.style.cssText = 'display:none;flex:1 1 100%;font-size:12px;line-height:1.6;color:#9ecbff;margin:-2px 0 6px;'
              // 2026-12-01 用户 m（截图 pic-1201-0133-228f7cf0.png）：「我没要后面这个展开来的大面板，
              //   包括里面这个小的面板，展开这么多文字也不需要呀，我想的是在原文里面去看快速定位呀」
              //   → 点行＝直接发起宿主跳转落到原文，并关闭大纲面板；不再开本地文字块浮层、不再展开全文。
              bindAct(rowEl, function () {
                var oldMiss = listPanel.querySelector('.dshap-miss')
                if (oldMiss !== null) oldMiss.remove()
                // 【第八十五刀·2026-12-06】这里才是「点大纲一行」的真实入口。原来这行直接调
                //   jumpToScrolling（40 页翻页老链），所以我第六十九/七十二/七十六/八十四刀
                //   全部挂在 jumpTo 上的快速链一次都没被执行过。盘上证据：用户点完，
                //   jumpStat 仍是旧值、clickLog 也没有对应记录 —— 两条同时沉默，
                //   说明这次点击根本没进 jumpTo。
                //   现在改走 jumpTo：内部路由到 jumpFast（按 turn 认行 → 命中即滚），
                //   未命中再交宿主 nav 搬窗口；翻页老链不再从这个入口进来。
                // 【第八十七刀】先撑起跳转窗口再发起：这 8 秒内装饰链全部让路，
                //   主线程只留给"搬窗口"和"输入框"，到站时被清零立刻恢复装饰。
                try { window.__dshapJumpMode = Date.now() + 8000 } catch (_jwm) { /* ignore */ }
                // 【第一百七十五刀】原来这里 `var resRow='jumping'` 写死后就不接返回值了：
                //   `if (resRow==='missing')` 永远不成立 ⇒ 跳转失败时界面零提示，用户只看到"点了没反应"；
                //   我这边也拿不到结果（盘上 dshap.jumpStat 一条都没有）。现在真接住 + 落盘。
                var resRow = 'jumping'
                var tRow0 = Date.now()
// 【#4 分诊·归属戳】点这条时把它自己的归属挂出去，供 hostNavJump 判「是不是当前对话」（P7）。
try { window.__dshapAnnJumpSid = String(it.sid || it.sessionId || window.__dshapSid || '') } catch (_sj4) { }
try { resRow = String(jumpTo(it.text, resolveItemColor(it.text, badgeNum), String(it.seqKey || ''))) } catch (_jtE) { resRow = 'throw:' + (_jtE && _jtE.message) }
                try { localStorage.setItem('dshap.rowJumpRes', JSON.stringify({ res: resRow, ms: Date.now() - tRow0, num: badgeNum, txt: String(it.text || '').slice(0, 40), ts: Date.now() })) } catch (_clE) { }
                if (resRow === 'missing') {
                  var toastRow = document.createElement('div')
                  toastRow.textContent = '未找到该句（可能已滚出或被重排），面板留着再试一次'
                  toastRow.style.cssText = 'position:fixed;left:50%;top:64px;bottom:auto;transform:translateX(-50%);z-index:2147483000;'
                    + 'background:#2b1d1f;color:#ff8a8a;font-size:13px;padding:8px 14px;border-radius:10px;border:1px solid rgba(255,138,138,.4);'
                  document.body.appendChild(toastRow)
                  setTimeout(function () { if (toastRow.parentNode !== null) toastRow.remove() }, 2500)
                } else {
                  // 2026-12-02 用户读数「多点几下它自己就把窗口关了，我没动任何东西」：
                  //   整行(含行内空白 padding)都绑了跳转，且只要返回不是 'missing'（连跳转失败的
                  //   error 也算）就 setListOpen(false) → 点到行间空隙就"误关"。
                  //   修法：跳转后**面板保持开着**，关面板只认 ✕(L4241) 和 Esc。
                }
              })
              // 2026-12-02 刀①（用户「压到1秒左右」）：鼠标悬停大纲行＝静默预取目标页。
              //   人从看到到点下去 ≥1 秒，把 IO加载(实测5200ms)藏进这段时间；点时已在页面＝直达。
              //   只借官方 loadThrough（与空闲预热同一直口），宿主单飞守卫防冲突；同目标6s内不重撞。
              rowEl.addEventListener('mouseenter', function () {
                try {
                  if (typeof window.__dshapLoadThrough !== 'function') return
                  var mSeq = /(\d+)/.exec(String(it.seqKey || ''))
                  if (mSeq === null) return
                  var tgtS = parseInt(mSeq[1], 10)
                  if (!(tgtS > 0)) return
                  if (window.__dshapHoverWarm && window.__dshapHoverWarm.tgt === tgtS && Date.now() - window.__dshapHoverWarm.at < 6000) return
                  try {
                    var rsH = document.querySelectorAll('[data-chat-anchor-key]')
                    for (var ih = 0; ih < rsH.length; ih++) {
                      var kh = String(rsH[ih].getAttribute('data-chat-anchor-key') || '')
                      if (kh.indexOf(tgtS + ':') === 0 || kh === String(tgtS)) return   // 已在页面，不烧加载
                    }
                  } catch (_rh) { /* ignore */ }
                  window.__dshapHoverWarm = { tgt: tgtS, at: Date.now() }
                  var prH = window.__dshapLoadThrough(tgtS)
                  if (prH !== null && prH !== undefined && typeof prH.catch === 'function') prH.catch(function () { /* ignore */ })
                } catch (_) { /* 预取失败不影响任何东西 */ }
              })
              listPanel.appendChild(rowEl)
              listPanel.appendChild(detail)
              listPanel.appendChild(statusEl)
            })(i, items[i])
          }
          var lf = document.createElement('div')
          lf.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px solid rgba(127,127,127,.25);font-size:12px;line-height:1.7;color:var(--dsw-alias-label-tertiary,#999);'
          // 2026-12-03（用户原话「框里的数据移到…这里红框的位置」）：原来这里的
          //   「上次跳转 / 诊断 / 慢拍」三行整块搬进自检浮窗（perfLines + detail），
          //   页脚恢复成只有版本与署名，不再占地方。
          // 2026-12-01 刀B（版本串三处打架）：这一行才是**真被渲染**的页脚；
          //   L8529 的 ANN_FOOT_TEXT 常量从没上屏，改版本号只改这里。
          //   数值以用户 2026-12-03 拍板的统一号 **v1.7.5** 为准（页脚 + 自检「关于」两处同值）。
 lf.innerHTML = 'dsh-xwide-annotation <b>v1.8.127</b> · 2026-12-25 跳转落位改成平滑居中（关：dshap.center=off）<br>'
             + '适配 DeepSeek Harness <b>0.2.x</b>（实测 0.2.21 / Electron）<br>'
            + '原作者 <a href="https://github.com/omdsh-dev/dsh-annotation" target="_blank" rel="noreferrer">omdsh-dev（MIT）</a>'
            + ' · 发布页：<a href="https://github.com/XWIDE/dsh-xwide-annotation" target="_blank" rel="noreferrer">github.com/XWIDE/dsh-xwide-annotation</a><br>'
            + '升级 <a href="https://github.com/XWIDE" target="_blank" rel="noreferrer"><b>X-WIDE</b></a> · '
            + '<a href="https://space.bilibili.com/374064919" target="_blank" rel="noreferrer">B 站 374064919</a> · '
            + '<a href="mailto:xiupk@sina.com.cn">xiupk@sina.com.cn</a>'
            + '<br><span id="dshap-frz" style="color:#e0623c;display:inline-block;margin-top:4px">冻结归因待命（还没抓到长任务）</span>'
          listPanel.appendChild(lf)
        }
        listBtn.addEventListener('click', function (e) { e.stopPropagation(); setListOpen(!listOpen) })
        function onKeyList(e) { if (e.key === 'Escape' && listOpen) setListOpen(false) }
        document.addEventListener('keydown', onKeyList, true)
        // 主触发 = MutationObserver（插件一重画就跟着上色/隐藏）；
        // 这个定时只当**兜底自愈**用：2.5s 一次，且**窗口不可见时直接跳过**，几乎不吃性能。
        var _lastFlowRows = -1
        var badgeTimer = setInterval(function () {
          if (document.hidden === true) return
          var _bt0 = Date.now()
          applyMarkerState()
          // 2026-10-16 修「过一会儿标记自己就不显示」③：宿主重排 DOM 会把标记层清空，
          // 而**没有任何东西**负责重画（切会话那条路已单独补过）。这里兜一次：
          // 清单里还有条目、屏幕上却一个标记都没有 → 立刻重画。
          try {
            // 【2026-12-03 修我这两刀造成的回归 · 用户「多点几下就开始变卡，整个系统都变卡」】
            //   这条兜底判据原本认 .dsh-ann-hl/.dsh-ann-num（overlay 时代的类名）。老路拆掉后它
            //   **永远数到 0**,于是每一拍都误判"标记全丢了"→ 每拍 scheduleMarkerRedraw 全量重画,
            //   永不消停 ＝ 越点越卡。现改认新的行内 mark（同一条桥的另一头）。
            if (document.querySelectorAll('mark.dsh-ann-mark').length === 0 && markerListFor().length > 0) {
              if (typeof scheduleMarkerRedraw === 'function') scheduleMarkerRedraw(120)
            }
          } catch (_) { /* ignore */ }
          // 2026-10-16 ⑤ 修用户点名的「只有出现在『加载更早』里的批注，在原文里不显示标记」：
          //   点「加载更早」是宿主把历史消息**插进**会话流 —— 那批行从没被扫过，
          //   挂在它们身上的批注条目就永远没登记进 restoredItems，原文自然画不出色块/编号。
          //   这里只盯一个廉价信号：会话流的行数。**只在行数变多的那一拍**重扫 + 重画
          //   （scheduleMarkerRedraw 会先跑 decorateAll 再强制重画），平时零成本。
          try {
            var flowRows = document.querySelectorAll('[data-chat-flow-kind], [data-time-hover-root]').length
            if (_lastFlowRows !== -1 && flowRows > _lastFlowRows) {
              if (typeof scheduleMarkerRedraw === 'function') scheduleMarkerRedraw(300)
            }
            _lastFlowRows = flowRows
          } catch (_) { /* ignore */ }
          try { if (window.__dshTickCost) window.__dshTickCost('badgeTick', Date.now() - _bt0) } catch (_) { /* ignore */ }
        }, 2500)

        // ---------- ⑧ 只读性能探针（2026-10-17 追加 · 纯新增；**不调用就一行都不跑**）----------
        // 目的：把用户报的「上下文多的时候，展开后的对话标注有点失效」变成**数字**——
        // 一次重画几毫秒、清单几条、定位成功几条、屏幕上画了几个。
        // 只测不改数据来源：唯一副作用是强制重画一次（这就是被测对象）。
        window.__dshapPerfTest = function () {
          var rep = { at: new Date().toISOString(), items: 0, located: 0 }
          try {
            var list = markerListFor()
            rep.items = list.length
            var t0 = Date.now()
            for (var i = 0; i < list.length; i++) { if (locateQuote(list[i].text, list[i])) rep.located++ }
            rep.msLocateAll = Date.now() - t0                       // N 条批注全定位一遍
            var t1 = Date.now()
            markersSig = null
            renderMarkers()
            rep.msDraw = Date.now() - t1                            // 一帧完整重画
                        rep.domHl = ((window.CSS && CSS.highlights) ? CSS.highlights.size : 0)
            rep.domNum = document.querySelectorAll('.dsh-ann-num').length
            rep.flowRows = document.querySelectorAll('[data-chat-flow-kind], [data-time-hover-root]').length
            rep.itemColors = (function () { try { return Object.keys(JSON.parse(localStorage.getItem('dshap.itemColors') || '{}')).length } catch (_) { return -1 } })()
            rep.hiddenKeys = (function () { try { return Object.keys(JSON.parse(localStorage.getItem('dshap.hidden') || '{}')).length } catch (_) { return -1 } })()
          } catch (e) { rep.error = String((e && e.message) ? e.message : e) }
          try { console.log('[__dshapPerfTest] ' + JSON.stringify(rep)) } catch (_) { /* ignore */ }
          return rep
        }

        // ---------- ⑨ 只读遥测（2026-10-17 追加 · 纯新增）：让 Agent 不用问用户就知道「线上跑的是哪版 + 标记真画出来几条」
        var DSHAP_BUILD = '20261017-1410-10c'   // ⑩ 行锚点 + ⑩b 偏移 + ⑩c 诊断
        window.__dshapBuild = DSHAP_BUILD
        window.__dshapTelemetry = function (why) {
          var s = { at: new Date().toISOString(), build: DSHAP_BUILD, why: String(why || '') }
          try {
                        s.hl = ((window.CSS && CSS.highlights) ? CSS.highlights.size : 0)
            s.num = document.querySelectorAll('.dsh-ann-num').length
            s.tags = document.querySelectorAll('[data-annotation-bubble-tag]').length
            s.rows = document.querySelectorAll('[data-chat-flow-kind], [data-time-hover-root]').length
            s.items = (typeof markerListFor === 'function') ? markerListFor().length : -1
            // ⑩c 诊断：只在「清单有、标记却是 0」时才算 —— 把每条为什么画不出来记下来
            // （rh=有 rowHead / sk=有 seqKey / rg=有 range / loc=locateQuote 成不成 / row=rowHead 能对上某行）
            try {
              if (s.items > 0 && s.hl === 0 && typeof markerListFor === 'function') {
                var _dl = markerListFor(), _dg = []
                var _rowsD = document.querySelectorAll('[data-chat-flow-kind], [data-time-hover-root]')
                for (var _i = 0; _i < _dl.length && _i < 6; _i++) {
                  var _q = _dl[_i]
                  var _d = { rh: _q.rowHead ? 1 : 0, sk: _q.seqKey ? 1 : 0, rg: _q.range ? 1 : 0, off: (_q.textOffset >= 0 ? _q.textOffset : -1) }
                  try { _d.loc = locateQuote(_q.text, _q) !== null ? 1 : 0 } catch (_e1) { _d.loc = -1 }
                  try {
                    if (_q.rowHead) {
                      for (var _j = 0; _j < _rowsD.length; _j++) {
                        if (String(_rowsD[_j].textContent || '').slice(0, 24) === _q.rowHead) { _d.row = 1; break }
                      }
                    }
                  } catch (_e2) { /* ignore */ }
                  _d.head = String(_q.rowHead || '').slice(0, 10)
                  _dg.push(_d)
                }
                s.diag = _dg
              }
            } catch (_eD) { s.diagErr = String((_eD && _eD.message) ? _eD.message : _eD) }
            var hist = []; try { hist = JSON.parse(localStorage.getItem('dshap.telemetry') || '[]') } catch (_) { hist = [] }
            if (!Array.isArray(hist)) hist = []; hist.push(s)
            while (hist.length > 24) hist.shift()
            localStorage.setItem('dshap.telemetry', JSON.stringify(hist))
          } catch (e) { s.error = String((e && e.message) ? e.message : e) }
          return s
        }
        var _telRows = -1, _telAt = 0
        window.__dshapTelTick = function () {   // 行数变了立刻采一行；否则 30 秒采一次（5 秒看一眼）
          try {
            var rows = document.querySelectorAll('[data-chat-flow-kind], [data-time-hover-root]').length
            var now = Date.now()
            if (rows !== _telRows) { _telRows = rows; _telAt = now; return window.__dshapTelemetry('rows') }
            if (now - _telAt > 30000) { _telAt = now; return window.__dshapTelemetry('beat') }
          } catch (_) { /* ignore */ }
          return null
        }
        if (typeof setInterval === 'function') setInterval(function () { window.__dshapTelTick() }, 5000)

        // ---------- 给"添加批注"卡片用的配色行（调色挪进标注面板）----------
        function buildColorRow() {
          var wrap = document.createElement('div')
          wrap.style.cssText = 'display:flex;align-items:center;gap:9px;margin-top:12px;flex-wrap:wrap;'
          // 关键：拦住 pointerdown，否则会被宿主判定为"点到了卡片外面"而把卡片关掉
          wrap.addEventListener('pointerdown', function (e) { e.stopPropagation() })
          wrap.addEventListener('click', function (e) { e.stopPropagation() })
          var lbl = document.createElement('span')
          lbl.className = 'dshap-lbl'
          lbl.textContent = '颜色'
          lbl.style.cssText = 'font-size:13px;color:#eaeaea;font-weight:600;'
          wrap.appendChild(lbl)
          var cur = readColor()
          function markOn(hex) {
            var all = wrap.querySelectorAll('[data-swatch]')
            for (var i = 0; i < all.length; i++) {
              all[i].style.borderColor = (all[i].getAttribute('data-swatch') === hex) ? '#fff' : 'transparent'
            }
          }
          /** 在卡片里选色 = 把颜色**记到这条批注身上**（新建就是 ui.quote；编辑就是那条的原文）。 */
          function bindToCard(hex) {
            set(hex)
            markOn(hex)
            try {
              var txt = ''
              if (ui !== undefined && ui !== null) {
                if (ui.editingId !== null && ui.editingId !== void 0) {
                  for (var qi = 0; qi < ui.quotes.length; qi++) {
                    if (ui.quotes[qi].id === ui.editingId) { txt = String(ui.quotes[qi].text || ''); break }
                  }
                } else {
                  txt = String(ui.quote || '')
                }
              }
              if (txt !== '') { rememberItemColor(txt, hex); applyMarkerState() }
            } catch (_) { /* ignore */ }
          }
          PRESETS.forEach(function (p) {
            var sw = document.createElement('div')
            sw.setAttribute('data-swatch', p.hex)
            sw.title = p.name
            sw.style.cssText = 'width:28px;height:28px;border-radius:8px;cursor:pointer;'
              + 'border:2px solid ' + (cur === p.hex ? '#fff' : 'transparent') + ';background:' + p.hex + ';'
            sw.addEventListener('click', function (ev) {
              ev.stopPropagation()
              bindToCard(p.hex)
            })
            wrap.appendChild(sw)
          })
          readCustoms().forEach(function (hex) {
            var cwb = document.createElement('div')
            cwb.setAttribute('data-swatch', hex)
            cwb.title = hex + '（右键删除这颗自定义色）'
            cwb.style.cssText = 'width:28px;height:28px;border-radius:8px;cursor:pointer;'
              + 'border:2px solid ' + (cur === hex ? '#fff' : 'transparent') + ';background:' + hex + ';'
            cwb.addEventListener('click', function (ev) { ev.stopPropagation(); bindToCard(hex) })
            // 2026-11-27 用户读数「这里面用右键清除当前自己定义色块 / 自定义出来的色块没法清除」：
            // 卡片里这排自定义色原来**根本没有删除入口**（删除只在另一个🎨面板里）→ 就地加右键。
            var dropIt = function (ev) {
              ev.preventDefault(); ev.stopPropagation()
              var list = readCustoms()
              var idx = list.indexOf(hex)
              if (idx !== -1) { list.splice(idx, 1); saveCustoms(list) }
              if (readColor() === hex) { try { clearColor() } catch (_) { /* ignore */ } }
              wrap.parentNode.replaceChild(buildColorRow(), wrap)
            }
            cwb.addEventListener('contextmenu', dropIt)
            // 右键在宿主里不一定通得到，双击作为兜底（同一个函数，不会重复删）
            cwb.addEventListener('dblclick', dropIt)
            wrap.appendChild(cwb)
          })
          // 彩虹色块 = 展开/收起**自带「确定 / 取消」**的取色盘。
          // 不再用原生 input[type=color]：原生盘没有确定键，只能点别处关闭（用户 2026-10-16 点名要明确按钮）。
          // 取色盘挂在卡片**内部**：wrap 已拦截 pointerdown/click，不会被宿主判成「点到了卡片外面」而关掉卡片。
          var cw = document.createElement('div')
          cw.title = '自定义颜色：点开取色盘，选完点「确定」'
          cw.style.cssText = 'position:relative;width:28px;height:28px;border-radius:8px;cursor:pointer;'
            + 'border:2px solid transparent;background:conic-gradient(#ff4444,#ffc300,#2ecc71,#00c8ff,#b06bff,#ff4444);'
          var cardPicker = null
          function closeCardPicker() {
            if (cardPicker !== null) { try { cardPicker.remove() } catch (_) { /* ignore */ } cardPicker = null }
          }
          cw.addEventListener('click', function (ev) {
            ev.stopPropagation()
            if (cardPicker !== null) { closeCardPicker(); return }
            resetPickerSeed(cur)
            cardPicker = document.createElement('div')
            cardPicker.style.cssText = 'flex:1 1 100%;margin-top:6px;'
            cardPicker.addEventListener('pointerdown', function (e) { e.stopPropagation() })
            cardPicker.addEventListener('click', function (e) { e.stopPropagation() })
            renderPicker(cardPicker, function (hex) {
              bindToCard(hex)   // 把颜色记到这条批注身上 + 立刻刷正文标记
              addCustom(hex)
              closeCardPicker()
            }, function () { closeCardPicker() })
            wrap.appendChild(cardPicker)
          })
          // 2026-11-27 用户读数「自定义颜色，和右键取消还没做」：
          //   原来右键只绑在**已存的自定义色块**上；一旦这排里没有自定义色（截图实测：
          //   只有 4 颗预设 + 彩虹口），就没有任何可右键的东西 → 「取消当前生效的自定义色」
          //   这个动作根本没有入口。现在把右键/双击直接绑到彩虹方块本身：
          //   右键 = 取消当前生效色（回到默认编号色）+ 刷新正文标记 + 重建这一排。
          var cancelCurrent = function (ev) {
            ev.preventDefault(); ev.stopPropagation()
            try { clearColor() } catch (_) { /* ignore */ }
            try { applyMarkerState() } catch (_) { /* ignore */ }
            try { wrap.parentNode.replaceChild(buildColorRow(), wrap) } catch (_) { /* ignore */ }
          }
          cw.title = '自定义颜色：点开取色盘，选完点「确定」；右键＝取消当前颜色'
          cw.addEventListener('contextmenu', cancelCurrent)
          cw.addEventListener('dblclick', cancelCurrent)
          wrap.appendChild(cw)
          return wrap
        }
        colorRowBuilder = buildColorRow

        // ---------- @ 引用某一条批注（在输入框里打 @ 弹出批注清单）----------
        var mentionPanel = document.createElement('div')
        mentionPanel.id = 'dshap-mention'
        mentionPanel.style.cssText = 'display:none;position:fixed;z-index:2147483646;box-sizing:border-box;'
          + 'width:360px;max-height:40vh;overflow:auto;padding:8px;border-radius:10px;'
          + 'border:1px solid var(--dsw-alias-border-inverted,#444);'
          + 'background:var(--dsw-alias-bg-layer-2,#2c2c2e);color:var(--dsw-alias-label-primary,#eee);'
          + 'font-family:var(--dsw-font-family,system-ui);font-size:12px;'
          + 'box-shadow:var(--dsw-shadow-lv3,0 8px 24px rgba(0,0,0,.4));'
        document.body.appendChild(mentionPanel)
        var mentionItems = []
        var mentionIdx = 0
        function composerInput() {
          try { return document.querySelector('[data-composer-card] [data-composer-input]') } catch (_) { return null }
        }
        function closeMention() { mentionPanel.style.display = 'none'; mentionItems = [] }
        function renderMention() {
          mentionPanel.innerHTML = ''
          if (mentionItems.length === 0) {
            var e0 = document.createElement('div')
            e0.textContent = '暂无批注可引用'
            e0.style.cssText = 'color:#bdbdbd;padding:4px;'
            mentionPanel.appendChild(e0)
            return
          }
          for (var m = 0; m < mentionItems.length; m++) {
            (function (k) {
              var it = mentionItems[k]
              var row = document.createElement('div')
              row.textContent = (k + 1) + '. ' + (it.text || '') + (it.note ? '（批注：' + it.note + '）' : '')
              row.style.cssText = 'padding:5px 6px;border-radius:7px;cursor:pointer;white-space:nowrap;'
                + 'overflow:hidden;text-overflow:ellipsis;'
                + (k === mentionIdx ? 'background:rgba(127,127,127,.3);' : '')
              row.addEventListener('mousedown', function (ev) { ev.preventDefault(); ev.stopPropagation(); insertMention(it) })
              mentionPanel.appendChild(row)
            })(m)
          }
        }
        function placeMention() {
          var inp = composerInput()
          if (inp === null) return
          var r = inp.getBoundingClientRect()
          // 【第一百一十九刀·位置 2026-12-06】用户原话「将这个…弹出…拉位置…放到我画的红框的位置」：
          //   旧写法把清单浮层的左边对齐到输入框左边缘 ⇒ 整块贴在屏幕左上、盖住正文。
          //   现在贴视口右侧（右留 16px），竖直仍在输入框上方不动 —— 只挪水平位置，宽度/字号/条目都不改。
          var _w119 = mentionPanel.offsetWidth || 360
          var _vw119 = window.innerWidth || document.documentElement.clientWidth || 1200
          // 【第一百一十九刀·B 2026-12-06】上一刀按「贴右边缘」落错了位置。实测你圈的红框（_probes\redbox119b.py）：
          //   现浮层框 L=61→R=587（宽 526 图像像素，面板 CSS 宽写死 360 ⇒ 缩放≈1.46，视口 CSS 宽≈1657）；
          //   目标框 L=1052→R=1706 ⇒ 左边界 = 1052/1.46 ≈ 720px ＝ **视口宽的 43.5%**，不是屏幕最右。
          //   所以水平位置改成 vw*0.435；窗口太窄放不下时退化成贴右（不越界）。竖直方向不动。
          var _x119 = Math.round(_vw119 * 0.435)
          if (_x119 + _w119 + 8 > _vw119) _x119 = Math.max(8, _vw119 - _w119 - 8)
          mentionPanel.style.left = _x119 + 'px'
          mentionPanel.style.top = Math.round(Math.max(8, r.top - mentionPanel.offsetHeight - 8)) + 'px'
        }
        function openMention() {
          mentionItems = collectAnnotations()
          if (mentionItems.length === 0) return
          mentionIdx = 0
          renderMention()
          mentionPanel.style.display = 'block'
          placeMention()
          clampIntoView(mentionPanel)
        }
        function insertMention(it) {
          var txt = '引文：「' + (it.text || '') + '」' + (it.note ? '（批注：' + it.note + '）' : '') + '\n'
          var inp = composerInput()
          closeMention()
          if (inp === null) return
          try { inp.focus() } catch (_) { /* ignore */ }
          var ok = false
          try { ok = document.execCommand('insertText', false, txt) } catch (_) { ok = false }
          if (!ok) {
            try {
              if (typeof inp.value === 'string') inp.value = inp.value + txt
              else inp.textContent = (inp.textContent || '') + txt
              inp.dispatchEvent(new Event('input', { bubbles: true }))
            } catch (_) { /* ignore */ }
          }
        }
        function onMentionKey(e) {
          if (mentionPanel.style.display === 'block') {
            if (e.key === 'ArrowDown') { mentionIdx = Math.min(mentionIdx + 1, mentionItems.length - 1); renderMention(); e.preventDefault(); e.stopPropagation(); return }
            if (e.key === 'ArrowUp') { mentionIdx = Math.max(mentionIdx - 1, 0); renderMention(); e.preventDefault(); e.stopPropagation(); return }
            if (e.key === 'Enter') { insertMention(mentionItems[mentionIdx]); e.preventDefault(); e.stopPropagation(); return }
            if (e.key === 'Escape') { closeMention(); e.preventDefault(); e.stopPropagation(); return }
            return
          }
          if (e.key === '@') {
            var t = e.target
            if (t !== null && t.closest !== undefined && t.closest('[data-composer-card]') !== null) {
              setTimeout(openMention, 0)
            }
          }
        }
        // 挂在 window 捕获相：必须**早于**插件自己的 document 捕获 Enter（否则回车已经被它发出去）
        window.addEventListener('keydown', onMentionKey, true)

        return function () {
          try { document.removeEventListener('keydown', onKey, true) } catch (_) { /* ignore */ }
          try { document.removeEventListener('pointerdown', onDocDown, true) } catch (_) { /* ignore */ }
          try { document.removeEventListener('keydown', onKeyList, true) } catch (_) { /* ignore */ }
          try { window.removeEventListener('keydown', onMentionKey, true) } catch (_) { /* ignore */ }
          if (badgeTimer !== null) clearInterval(badgeTimer)
          if (markerObserver !== null) { try { markerObserver.disconnect() } catch (_) { /* ignore */ } markerObserver = null }
          if (listTimer !== null) { clearInterval(listTimer); listTimer = null }
          dot.remove(); panel.remove(); listBtn.remove(); listPanel.remove(); mentionPanel.remove()
          // 注意：**故意不删注入的 <style>**。apply() 会跑多次，每个实例的 cleanup 都会执行；
          // 若在这里删样式，就可能把"新实例刚检测到已存在、因而没重建"的那份样式删掉 ——
          // 于是高亮底色整片回退成插件的默认黄（这正是"颜色又丢了"的元凶之一）。
          // 样式是按 id 幂等的静态规则，留着无害。
        }
      })()
      // ② 2026-10-16 整段移除：这里原本留着一个「诊断探针」——量到圆点 DOM 尺寸为 0×0 时，
      //    用 !important 把 dot 强行撑成 120×120 的**红方块**，并在控制台打 ANNOT-PROBE 日志。
      //    它会在某些时机把那块红方块闪出来 —— 就是用户报的「莫名其妙出现一个红色的框，然后消失」。
      //    纯诊断代码、无任何外部引用（_probeDot/_info 都是块内局部量），删除后不影响任何功能。

      // 优先级（自上而下，命中即返回）：
      // ① uiSession 服务的 `adapter.current`（HostObservable<binding>，binding.key =
      //    sessionId）—— 0.1.7 起的公开选中态：selection 收进 ClientSessions 私有
      //    selection，list 快照不再带 current。已对照 0.1.7-rc.2 与 0.2.0-rc.2 内核
      //    源码核实（packages/client/ui-session/src/client/index.ts:312 起暴露）。
      // ② `localStorage['dsh.sessions.current'].sessionId` —— 内核 workspace 服务
      //    持久化的选择态（`createSnapshotStore({}, { persist: { name: ... } })`，
      //    写入形状 `{ sessionId }`，会话归档时由内核 clearArchivedCurrent 自行清理）。
      //    0.1.6-alpha.2 ~ 0.1.6 上这是唯一真实可用的路径（#68 的考证）。
      // ③ list 快照上的 `current` —— 0.1.6-alpha.2 之前的宿主，该字段是精确选中值。
      // ④ list 行上的 `retainedBy.mainView > 0` —— 公开成员，兜底「尚未落盘 / 存储
      //    被清」的场景。它是「主视图 retain 的会话」而非选中值：内核自己也只在
      //    id 未知时才用它猜，故排在精确值之后。
      // （曾挂在 sessions 服务上的 `currentProvideInfo` 只存在于旧源码线
      // packages/client/runtime，上游现契约已无此成员，不再尝试。）
      var uiSessionService = null

      /** ui-session 服务（惰性探测：apply 时机早于它注册时下次再取）。 */
      function uiSessionFace() {
        if (uiSessionService === null) {
          try { uiSessionService = ctx.get('uiSession') || null } catch (_) { uiSessionService = null }
        }
        return uiSessionService
      }

      /** ① 命中时返回可订阅的选中态源（HostObservable），否则 null。 */
      function currentSessionSource() {
        try {
          var face = uiSessionFace()
          var adapter = face !== null ? face.adapter : undefined
          var source = adapter !== undefined && adapter !== null ? adapter.current : undefined
          if (source !== undefined && source !== null
            && typeof source.getSnapshot === 'function' && typeof source.subscribe === 'function') return source
        } catch (_) { /* 旧版内核：无 uiSession */ }
        return null
      }

      function readCurrentSessionId() {
        try {
          var source = currentSessionSource()
          if (source !== null) {
            var binding = source.getSnapshot()
            if (binding !== undefined && binding !== null && binding.key !== undefined) return binding.key
          }
        } catch (_) { /* 落到下一级 */ }
        try {
          if (typeof localStorage !== 'undefined') {
            var raw = localStorage.getItem('dsh.sessions.current')
            if (raw !== null) {
              var parsed = JSON.parse(raw)
              // 【2026-12-04 实测修正】你控制台读数：这个键的实际存值是**被 JSON 包过的字符串**
              //   （打出来带前导引号 "session-2a18c327…），不是对象。原判断只认
              //   typeof parsed === 'object' && parsed.sessionId ⇒ 这一级兜底从来没通过过。
              //   现两种形状都认：字符串直接用（剥掉引号由 JSON.parse 完成），对象仍取 .sessionId。
              if (typeof parsed === 'string' && parsed !== '') return parsed
              if (parsed !== null && typeof parsed === 'object'
                && typeof parsed.sessionId === 'string' && parsed.sessionId !== '') return parsed.sessionId
            }
          }
        } catch (_) { /* 落到下一级 */ }
        try {
          var snap = sessions.list.getSnapshot()
          if (snap !== undefined && snap !== null) {
            if (typeof snap.current === 'string' && snap.current !== '') return snap.current
            var byId = snap.byId
            if (byId !== undefined && byId !== null && typeof byId === 'object') {
              var ids = Array.isArray(snap.ids) ? snap.ids : Object.keys(byId)
              for (var i = 0; i < ids.length; i++) {
                var retained = byId[ids[i]] !== undefined && byId[ids[i]] !== null
                  ? byId[ids[i]].retainedBy : null
                if (retained !== null && typeof retained === 'object'
                  && typeof retained.mainView === 'number' && retained.mainView > 0) return ids[i]
              }
            }
          }
        } catch (_) { /* 落到下一级 */ }
        return undefined
      }
      // 2026-12-02 索引修复：方案A那段是独立 IIFE，够不到本闭包里的 readCurrentSessionId
      // （所以它当年只能从 URL/performance 瞎探、永远拿不到 sid → 索引从没建成）。
      // 按既有 __dshap* 挂点惯例把它递出去，只读、不改任何行为。
      try { window.__dshapReadSid = readCurrentSessionId } catch (_) { /* ignore */ }

      var host = document.createElement('div')
      host.setAttribute('data-annotation-for-dsh', '')
      document.body.appendChild(host)
      // 【2026-12-04 用户原话「删除 浮层的代码不要留了」】浮层**不再进 DOM**(原先这里 createElement
      //   + cssText position:fixed + document.body.appendChild，共 4 行已删)：两种画法都走
      //   CSS Highlight API，屏幕上不存在任何自建覆盖层。
      //   下面这个同名变量保留成一个**从不插入文档的游离节点**，只因盘上还有 30 处旧引用
      //   (滚动跟随 transform / 点击判定 contains / 卸载 remove / 遥测计数)会直接点它；
      //   留着它＝那些调用静默无效，删掉它＝那 30 处 ReferenceError 被 catch 吞掉、连带把
      //   标号跟随和卸载清理一起打瘫。等那 30 处逐条改完再删这一行。
      var overlay = document.createElement('div')

      // 编号单独成层：overlay 是 z-index 900 的 stacking context，编号挂在里面
      // 只能跟着它走——既会被宿主里层级更高的内容压住，也会被输入框/头部的
      // 裁剪一起切掉（表现为「滚到输入框上就不显示」）。分层之后编号有自己
      // 统一的层级（1100，仍低于胶囊/菜单层），不随宿主文档结构变化，也不再
      // 参与标记层的裁剪。
      var numLayer = document.createElement('div')
      numLayer.setAttribute('data-annotation-num-layer', '')
      // 【2026-12-04 用户原话「不有浮动层」「浮层的代码不要留了」】不再 appendChild 进 body：
      //   编号已改为插进正文文字流(见 buildMarkersCore)，这个 fixed 层没有任何东西可承载。
      //   变量保留成游离节点只为让残留引用(numLayer.textContent / .remove / clipPath)静默无效，
      //   直接删行会让那些引用抛 ReferenceError 被 catch 吞掉、连带打断它们所在的整段逻辑。
      numLayer.style.cssText = 'display:none;'

      var ui = {
        mode: 'closed',      // closed | actions | editing | composing
        editingId: null,     // 非空 = 正在编辑该 id 的已有批注（点角标进入）
        quote: '',
        quotes: [],          // [{ id, text, note, range, seqKey, rowHead, textOffset, ctxBefore, ctxAfter }]
        noteDraft: '',
        pos: { left: 0, top: 0 },
        error: null,
        busy: false,
        lastKey: '',
        pendingAnchor: null,
        el: null,
      }

      function readPendingQuotes(sessionId) {
        // 【隔离刀6 2026-12-07】只读本会话那一把键。
        // 旧版两处串流已删：① 无 sid 去读全局兜底键；② 本会话为空时把兜底键整份「并入当前会话」
        //   （与 117 刀的搬回传送带同病：A 攒的待发送会永久坐实到 B 名下）。
        // 代价（已报备）：宿主晚绑 sid 那一拍的待发送批注不落盘，宁缺勿串。
        if (sessionId === undefined || sessionId === null || sessionId === '') return []
        try {
          return parsePendingQuotes(localStorage.getItem(pendingStorageKey(sessionId)))
        } catch (err) {
          console.warn('[annotation] 读取待发送批注失败：', err)
          return []
        }
      }

      function writePendingQuotes(sessionId) {
        try {
          // 【隔离刀6 2026-12-07 用户「所有的数据只针对于当前对话」】
          // 旧版无 sid 时写全局兜底键 dshap.pending.__no-session__：那是把所有对话的待发送
          // 堆进同一个筐，下一个拿到 sid 的对话会被 readPendingQuotes 整份并入 —— 又一处串流。
          if (sessionId === undefined || sessionId === null || sessionId === '') {
            try { console.log('[隔离] 无sid拒绝写待发送队列') } catch (_) { /* ignore */ }
            return
          }
          var key = pendingStorageKey(sessionId)
          if (ui.quotes.length === 0) {
            localStorage.removeItem(key)
          } else {
              annSetLS(key, stringifyPendingQuotes(ui.quotes))
          }
        } catch (err) {
          console.warn('[annotation] 保存待发送批注失败：', err)
        }
      }

      function writeCurrentPendingQuotes() {
        writePendingQuotes(readCurrentSessionId())
      }

      var ignoreUntil = 0
      var settleTimer = null

      // ---------- IME 合成 latch（对齐官方 InputBar composingRef）----------
      // macOS / 豆包等：compositionend 之后才会到 keydown(Enter, isComposing=false,
      // keyCode=13)，仅查 isComposing / 229 挡不住「上屏确认 Enter」。若此时
      // attachAndSend → setDraft，会打断合成，表现为只能打出拼音字母。
      // 延迟清 latch 与 InputBar 一致（略放宽到 50ms，兼容第三方输入法时序）。
      var imeComposing = false
      var imeClearTimer = null
      var imeTouchedAt = 0
      function markImeComposing() {
        imeComposing = true
        imeTouchedAt = Date.now()
        if (imeClearTimer !== null) {
          clearTimeout(imeClearTimer)
          imeClearTimer = null
        }
      }
      function markImeEnded() {
        if (imeClearTimer !== null) clearTimeout(imeClearTimer)
        imeClearTimer = setTimeout(function () {
          imeComposing = false
          imeClearTimer = null
        }, 50)
      }
      /** @param {KeyboardEvent} e */
      function isImeKeyBlocked(e) {
        if (e.isComposing === true || e.keyCode === 229) {
          imeTouchedAt = Date.now()
          return true
        }
        // compositionend 偶尔会丢失。只在浏览器已明确报告「非合成」且 latch
        // 1.2 秒没有活动时复位，避免一次异常把之后所有 Enter 永久锁死。
        if (imeComposing && imeClearTimer === null && Date.now() - imeTouchedAt >= 1200) {
          imeComposing = false
        }
        return imeComposing
      }
      document.addEventListener('compositionstart', markImeComposing, true)
      document.addEventListener('compositionend', markImeEnded, true)

      // ---------- 轻提示 ----------
      var toastTimer = null
      function showToast(msg) {
        try {
          var old = document.querySelector('[data-annotation-toast]')
          if (old !== null) old.remove()
          var el = document.createElement('div')
          el.setAttribute('data-annotation-toast', '')
          el.textContent = msg
          el.style.cssText = 'position:fixed;z-index:1300;left:50%;top:64px;bottom:auto;transform:translateX(-50%);max-width:min(420px,calc(100vw - 24px));padding:8px 14px;border-radius:10px;background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));border:1px solid var(--dsw-alias-border-inverted);box-shadow:var(--dsw-shadow-lv3);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family,system-ui);font-size:12px;pointer-events:none;'
          document.body.appendChild(el)
          if (toastTimer !== null) clearTimeout(toastTimer)
          toastTimer = setTimeout(function () {
            toastTimer = null
            if (el.parentNode) el.parentNode.removeChild(el)
          }, 3000)
        } catch (_) { /* toast 失败忽略 */ }
      }

      // ---------- 选区监听 ----------
      function selectionKey(sel) {
        if (sel === null || sel.rangeCount === 0) return ''
        var r = sel.getRangeAt(0)
        return String(r.startContainer === r.endContainer ? 1 : 0)
          + ':' + r.startOffset + ':' + r.endOffset + ':' + sel.toString().length
      }

      function onSelection() {
        if (ui.mode !== 'closed' && host.childNodes.length === 0) {
          ui.mode = 'closed'
          ui.lastKey = ''
        }
        if (ui.mode === 'editing' || ui.mode === 'composing' || ignoreUntil > Date.now()) return
        var sel = window.getSelection()
        if (sel === null || sel.isCollapsed || sel.rangeCount === 0) {
          clearSettle()
          return
        }
        var range = sel.getRangeAt(0)
        var anc = range.commonAncestorContainer
        var ancEl = anc instanceof Element ? anc : (anc && anc.parentElement)
        if (ancEl !== null && ancEl.closest) {
          if (ancEl.closest('[data-annotation-for-dsh]') || ancEl.closest('[data-annotation-overlay]')
            || ancEl.closest('[data-annotation-num-layer]')
            || ancEl.closest('[data-composer-card]') || ancEl.closest('[data-input-scroll]')) {
            clearSettle()
            return
          }
        }
        if (host.contains(anc) || overlay.contains(anc) || numLayer.contains(anc)) {
          clearSettle()
          return
        }
        var text = sel.toString().trim()
        if (text.length === 0) { clearSettle(); return }
        var key = selectionKey(sel)
        var rootEl = annotationRootOf(range.commonAncestorContainer)
        var source = documentSourceOf(range.commonAncestorContainer)
        var selSessionId = readCurrentSessionId()
        if (source !== null && selSessionId !== undefined && source.sessionId !== selSessionId) { try{console.log('[批注诊断] B 选区所在会话与当前会话不一致→不弹')}catch(_e){}; rootEl = null }
        if (rootEl === null) { try{console.log('[批注诊断] A 认不出这段文字属于哪条消息→不弹')}catch(_e){}; clearSettle(); closeToolbar(); return }
        if (ui.mode === 'actions' && key === ui.lastKey && text === ui.quote && rootEl === ui.selectionRoot
          && (ui.source && ui.source.sourceUrl) === (source && source.sourceUrl)) { clearSettle(); return }
        clearSettle()
        settleTimer = setTimeout(function () {
          settleTimer = null
          if (ui.mode === 'editing' || ui.mode === 'composing') return
          var s = window.getSelection()
          if (s === null || s.isCollapsed || selectionKey(s) !== key) { try{console.log('[批注诊断] D1 250ms内选区变了/被取消→不弹')}catch(_e){}; return }
          var r = s.getRangeAt(0)
          if (annotationRootOf(r.commonAncestorContainer) !== rootEl) { try{console.log('[批注诊断] D2 250ms内这段文字换了所属消息→不弹')}catch(_e){}; return }
          var currentSource = documentSourceOf(r.commonAncestorContainer)
          var settleSessionId = readCurrentSessionId()
          if ((currentSource && currentSource.sourceUrl) !== (source && source.sourceUrl)
            || (source !== null && settleSessionId !== undefined && source.sessionId !== settleSessionId)) return
          var rect = r.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) { try{console.log('[批注诊断] C 选区矩形宽或高为0(量不到位置)→不弹')}catch(_e){}; return }
          var p = placeAbove(rect, 40)
          if (ui.mode === 'actions' && ui.quote === text && (ui.source && ui.source.sourceUrl) === (source && source.sourceUrl)) {
            ui.lastKey = key
            ui.pos = p
            if (ui.el !== null && ui.el.style) {
              ui.el.style.left = p.left + 'px'
              ui.el.style.top = p.top + 'px'
            }
            return
          }
          ui.lastKey = key
          ui.mode = 'actions'
          ui.quote = text
          ui.source = source
          ui.selectionRoot = rootEl
          ui.error = null
          ui.pos = p
          try{console.log('[批注诊断] OK 已弹出+批注按钮')}catch(_e){}
          render()
        }, 250)
      }
      document.addEventListener('selectionchange', onSelection)

      function clearSettle() {
        if (settleTimer !== null) { clearTimeout(settleTimer); settleTimer = null }
      }

      function onHostPointerDown() { ignoreUntil = Date.now() + 80 }
      host.addEventListener('pointerdown', onHostPointerDown)

      function onDocPointerDown(e) {
        if (ui.mode === 'actions' && !host.contains(e.target) && !overlay.contains(e.target)) {
          closeToolbar()
        }
      }
      document.addEventListener('pointerdown', onDocPointerDown, true)

      var anchorRaf = false
      var lostSince = 0
      var ANCHOR_LOST_MS = 1000
      // 【刀37】滚动时间戳：onLayoutChange 里据此跳过全文档定位（滚动不冒泡，必须 capture）
      try {
        if (!window.__dshapScrollHooked) {
          window.__dshapScrollHooked = 1
          document.addEventListener('scroll', function () { window.__dshapScrollAt = Date.now() }, { capture: true, passive: true })
        }
      } catch (_) { /* ignore */ }
      function onLayoutChange() {
        if (!__dshapOwner()) return   // 旧实例不再随滚动/缩放重绘（2026-11-27）
        if (anchorRaf) return
        anchorRaf = true
        requestAnimationFrame(function () {
          anchorRaf = false
          // 【2026-12-04 滚动跟随已删】原来这里靠 followSettleTimer 判断"滚动中就先不重画、
          //   停下 140ms 再补一次"。编号现在长在正文里跟手，补偿和这次补画都不需要了，
          //   所以布局一变就直接重画(见下两行)。代价：滚动时重画次数变多，需盯是否加重卡顿。
          if (ui.quotes.length > 0) {
            renderMarkers()
          } else if (markerListFor().length > 0) {
            renderMarkers()
          }
          updateChip()
          if (ui.mode === 'editing' && ui.el !== null) positionEditor(ui.el, ui.pos.left, ui.pos.top)
          if (ui.mode !== 'actions' || ui.quote === '') return
          var rect = null
          var sel = window.getSelection()
          if (sel !== null && !sel.isCollapsed && sel.rangeCount > 0) {
            var live = sel.getRangeAt(0)
            if (annotationRootOf(live.commonAncestorContainer) === ui.selectionRoot
              && (documentSourceOf(live.commonAncestorContainer)?.sourceUrl || '') === (ui.source && ui.source.sourceUrl || '')
              && sel.toString().trim() === ui.quote) {
              rect = live.getBoundingClientRect()
            }
          }
          if (rect === null) {
            // 【刀37·滚动上限】原来这里无条件 locateQuote() —— 全文档找引文（21.7 万节点），
            //   而滚动时视口窗口一直变、DOM 批次暴涨，等于每帧扫一遍全文 ⇒ 用户「点未激活区的
            //   标注就卡着」。滚动后 250ms 内不找，等停稳再补（滚动本身有 rAF 重画兜底）。
            if (Date.now() - (window.__dshapScrollAt || 0) < 250) return
            var range = locateQuote(ui.quote, ui.source)
            if (range !== null) rect = range.getBoundingClientRect()
          }
          if (rect === null || rect.width === 0 || rect.height === 0) {
            if (lostSince === 0) lostSince = Date.now()
            if (Date.now() - lostSince > ANCHOR_LOST_MS) { lostSince = 0; closeToolbar() }
            return
          }
          lostSince = 0
          var p = placeAbove(rect, 40)
          if (Math.abs(p.left - ui.pos.left) + Math.abs(p.top - ui.pos.top) > 2) {
            ui.pos = p
            if (ui.el !== null && ui.el.style) {
              ui.el.style.left = p.left + 'px'
              ui.el.style.top = p.top + 'px'
            } else {
              render()
            }
          }
        })
      }
      // 【第二十五刀·2026-12-05 滚动落地刀】用户路径「到位置之后再去找标注的地方 → 整个卡死」定位到的账：
      //   原注册 `addEventListener('scroll', onLayoutChange, true)` **非被动**（挡合成器），而 onLayoutChange 的
      //   rAF 体每帧跑 renderMarkers() 全量重画 + updateChip()，必要时还 locateQuote 全文找原文 ⇒ 连续滚动＝
      //   每帧一次全量重画，主线程被吃满＝整个 DSH 卡死。:6159 我自己留过「需盯是否加重卡顿」，就是这笔。
      //   改法（功能不减）：滚动只记时间戳，**最快 200ms 才补一次重画**（≤5 次/秒，画面在动时慢也看不见）；
      //   resize、DOM 变化（新行挂载/翻页）仍走原来的直接路径，所以滚到新地方照样会上色、照样能定位。
      var _settleT = null
      function onScrollLayout() {
        if (!__dshapOwner()) return
        try { window.__dshAnnScrollAt = Date.now() } catch (_) { /* ignore */ }
        if (_settleT !== null) return
        _settleT = setTimeout(function () { _settleT = null; try { onLayoutChange() } catch (_) { /* ignore */ } }, 200)
      }
      window.addEventListener('scroll', onScrollLayout, { capture: true, passive: true })
      window.addEventListener('resize', onLayoutChange)
      // 把内层的 onLayoutChange 交给外层的 ResizeObserver（内容长高/重排 → 标记当场归位，不等下一次重画）
      LAYOUT_NOTIFY = onLayoutChange

      // ==== 2026-10-16 滚动「跟手」优化（只改插件内部，不动标记层的挂载方式）====
      // 改前：每滚一帧 onLayoutChange 都跑 renderMarkers()，而它要 locateQuote() 在 DOM 里
      //      重新找每条批注的原文、再 getClientRects() 量位置、再重建节点 —— 主线程跟不上滚动帧，
      //      标记就成了「半天才挪过来」。
      // 改后：滚动期间**只**给现成的两层做 translateY（合成层操作，一帧两次赋值，零查找零布局），
      //      标记贴着文字一起走；滚停 ~140ms 才真正重画一次（那时画面是静止的，慢也看不见）。
      // 安全：全程 try/catch。【2026-12-04 用户读数「整片标号钉在屏幕原位不动」】原写法一次异常就
      //   永久 followEnabled=false ⇒ 补偿再也不跑，标号整片钉死。现改为记错误到 __dshapFollowErr、
      //   保持启用，下一次 scroll 事件自动重试(补偿逻辑本身未动)。
      // 【2026-12-04 用户拍板「这个不要了」＝删滚动跟随】原 49 行整块移除：
      //   FOLLOW_SETTLE_MS / followEnabled / followBaseTop / followY / followSettleTimer、
      //   followScroller() / applyFollow() / noteFollowBaseline() / onScrollFollow()、
      //   window.__dshapFollowReset 口、以及 scroll 捕获监听。
      // 为什么可以删：编号已改为插进正文文字流(buildMarkersCore)，跟手是结构自带的；
      //   overlay/numLayer 两个浮层也都已脱离文档，translateY 补偿没有承载对象。
      // 代价(已知)：滚动停下后不再有一次"补画"，滚动期间 onLayoutChange 会直接重画。

      function mutationRelevant(mutations) {
        // 【第三十刀·断自激环 2026-12-05】插小标(:7954 insertNode)会惊动本观察器 → onLayoutChange
        //   → renderMarkers → markersSignature 的 chip: 计数变了(:6641) → 又重画 → 又插小标＝自激环。
        //   两道既有防线都是空的：①下面的白名单认 [data-annotation-chip] 等**容器属性**，而小标身上
        //     只有 class=dsh-ann-num + data-ann-index，一个都不匹配；②:7950 的 window.__dshapMute
        //     是同步 +1/-1，而 MutationObserver 回调是**微任务**，轮到时早已归零 ⇒ 结构上拦不住。
        //   改法＝与 :986-994 同一条判据下到这里：**本条 mutation 增删的节点全是我方产物**才算无关。
        //   自愈保留：宿主 React 把小标连同正文一起重建时 addedNodes 里必然混着宿主节点 → 仍判相关。
        //   characterData 不动(照旧算变化)——正文真的改了字必须重画。
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i]
          if (m.type === 'childList' && (m.addedNodes.length > 0 || m.removedNodes.length > 0)) {
            var _own = true, _ki = 0
            for (; _own && _ki < m.addedNodes.length; _ki++) { if (!__dshapOwnNode(m.addedNodes[_ki])) _own = false }
            for (_ki = 0; _own && _ki < m.removedNodes.length; _ki++) { if (!__dshapOwnNode(m.removedNodes[_ki])) _own = false }
            if (_own) { try { window.__dshapMutSkip = (window.__dshapMutSkip | 0) + 1 } catch (_) { /* ignore */ }; continue }
          }
          var t = m.target
          var el = t instanceof Element ? t : (t && t.parentElement)
          if (el === null || !el.closest) return true
          if (el.closest('[data-composer-card]') || el.closest('[data-input-scroll]')
            || el.closest('[data-annotation-for-dsh]') || el.closest('[data-annotation-overlay]')
            || el.closest('[data-annotation-num-layer]')
            || el.closest('[data-annotation-chip]') || el.closest('[data-annotation-tip-layer]')) {
            continue
          }
          return true
        }
        return false
      }
      var _moLast = 0
      var _moDropped = 0
      var observer = new MutationObserver(function (mutations) {
        // 【2026-12-04 恢复 inline <mark> 的前置条件】插 mark 会触发本观察器 → onLayoutChange
        //   → 再插 mark ＝ 反馈环，这就是 19:25 那版"整个软件卡到对话框打不进字"的真机制。
        //   盘上实测此前**没有任何**观察器抑制位(只有 suppressClickUntil 管点击)。现在自插期间计数>0 直接跳过。
        if ((window.__dshapMute | 0) > 0) return
        if (Date.now() < (window.__dshapMuteUntil || 0)) return // 自插窗口（跨微任务有效，见 :8200 刀37）
        // 【第三十七刀·2026-12-05 用户「还是有一样对话框里都打写很卡」＋「点未激活区的标注就卡着」】
        //   document.body + subtree 单靠 mutationRelevant 挡不住打字产物（composer 高度、IME 候选、
        //   草稿行增删）；每批都 onLayoutChange→rAF→locateQuote 全文档找引文（21.7 万节点）。
        //   ⇒ 这里限流 250ms：丢掉的那批不丢语义（1s 兜底轮询 + 行插入另有 scheduleDecorateAll）。
        var _moNow = Date.now()
        if (_moNow - _moLast < 250) { _moDropped++; return }
        _moLast = _moNow
        try { window.__dshapMoStat = { at: _moNow, batches: (_moDropped + 1), dropped: _moDropped, rows: (window.__dshapCullStat && window.__dshapCullStat.all) || 0 } } catch (_) { /* ignore */ }
        _moDropped = 0
        if (!mutationRelevant(mutations)) return
        onLayoutChange()
        // 2026-11-27 性能刀：DOM 有相关变化 → 兜底轮询立刻回到 1s 快档（否则空闲退避到 5s 后，
        // 新消息要等最多 5 秒才上色）。本回调在微任务阶段跑，标记出现仍然即时，零延时不变。
        try { wakeDecorate() } catch (_) { /* ignore */ }
        // 只有「消息行插入」批次才同步执行气泡装饰（隐藏批注块 + 贴标签）：
        // MutationObserver 回调在微任务阶段运行，早于浏览器绘制，
        // 用户看不到「先显示批注块再隐藏」的闪烁。
        // 流式输出期的主体 mutation 是 attributes/characterData（每个 token 帧一层
        // class/style/文本变更，实测 20s 内 245 批次 0 个 childList）：行插入本来
        // 就携带完整批注块，逐一触发全文档扫描（decorateAll 是 querySelectorAll +
        // 每行子树查询 + textContent，成本随会话长度线性增长）会在长会话上白白
        // 烧主线程；漏网场景由下方 1s 兜底轮询覆盖。
        // 【第五十二刀·2026-12-05 打字不再冒充"消息行插入"】用户「主要是卡打字这一块」。
        //   原判据只看 mutation 的 type==='childList'，**没判它是不是消息行**：输入框每敲一个字
        //   都会往 composer 里插文本/元素节点 ⇒ 命中 ⇒ scheduleDecorateAll() 全量装饰；
        //   同一条链上 _camObs(L5189) 也挂 body/subtree/childList，每 150ms 再扫一遍徽标。
        //   现在：addedNodes 里必须真有消息行特征([data-chat-flow-kind]/[data-chat-anchor-key])才算，
        //   否则落到下面的限流芯片路径。被跳过的批次数记 dshap.typingStat（内存累计＋3s 节流落盘）。
        var hasRowInsert = false
        var _skipN = 0
        for (var i = 0; i < mutations.length; i++) {
          var mu = mutations[i]
          if (mu.type !== 'childList') continue
          var an = mu.addedNodes, hitRow = false
          for (var k = 0; k < an.length; k++) {
            var ndc = an[k]
            if (ndc.nodeType !== 1) continue
            if (ndc.hasAttribute && (ndc.hasAttribute('data-chat-flow-kind') || ndc.hasAttribute('data-chat-anchor-key'))) { hitRow = true; break }
            if (ndc.querySelector && ndc.querySelector('[data-chat-flow-kind],[data-chat-anchor-key]')) { hitRow = true; break }
          }
          if (hitRow) { hasRowInsert = true; break }
          _skipN++
        }
        if (_skipN > 0) {
          try {
            window.__dshapTypSkip = (window.__dshapTypSkip || 0) + _skipN
            var _tnow = Date.now()
            if (_tnow - (window.__dshapTypFlush || 0) > 3000) {
              window.__dshapTypFlush = _tnow
              localStorage.setItem('dshap.typingStat', JSON.stringify({ skip: window.__dshapTypSkip, t: _tnow }))
            }
          } catch (_) { /* ignore */ }
        }
        if (hasRowInsert) {
          scheduleDecorateAll()
          return
        }
        // 流式批次: 只做助手回复芯片的限流装饰(行内 data-streaming 守卫已保证
        // 流式中不做替换, 结束后的首拍芯片滞后 ≤500ms), 不再逐批全文档扫描。
        scheduleAssistantDecorate()
      })
      // 【治卡 2026-12-03 · 用户「卡到对话框里打不进字，重启四回才不卡」】
      //   原来还开着 attributes:true + characterData:true：宿主每出一个 token 都要进本回调一遍
      //   (注释 :6069 自证「实测 20s 内 245 批次全是 attributes」)，而我这几轮加的 mark 刷色也在
      //   写属性 → 每写一次就把兜底轮询拽回 1s 快档 → 长会话上每秒一次全量重扫 ＝ 打字都卡。
      //   插件真正需要的只有「消息行插入」(childList)；属性批次只用来补芯片，那里有 1s 兜底轮询覆盖。
      observer.observe(document.body, { childList: true, subtree: true })

      function onKeyDown(e) {
        if (!__dshapOwner()) return   // 旧实例不再抢键盘（inactive context 报错的来源，2026-11-27）
        if (e.key === 'Escape') {
          if (ui.mode !== 'closed') closeToolbar()
          return
        }
        // 【回车随输入框发送】在 composer 里按 Enter（且已收集批注、非输入法合成）：
        // 提交前一刻把批注块拼进草稿，composer 自己的 Enter 提交继续——模型收到
        // 批注清单 + 用户输入的问题。用户始终看不到文本被塞进去。
        // IME 铁律（v1.3.10 修了 nativeEvent.keyCode；v1.3.11 补 compositionend
        // 后 Enter keyCode=13 的时序洞）：合成期 / 上屏确认 Enter 绝不能 setDraft。
        // 修饰键守卫（v1.3.18 修 issue #10）：Shift+Enter 换行、Alt+Enter 默认路径
        // 不触发拼稿；裸 Enter 继续处理带文字草稿，Cmd/Ctrl+Enter 只接管空草稿
        // 的纯批注。已有文字时交回 composer，保留宿主的 Queue / Steer 策略。
        // 纯批注的 Cmd/Ctrl+Enter 需要在这里直接提交：composer 的 accelerated 路径在
        // 「运行中 + 有排队消息」时会走 steerQueue，而不是发送当前草稿；我们在
        // capture 阶段 setDraft 后 stopPropagation，主动 submit('queue')，保证
        // 纯批注能直接发出，同时不会把批注块明文留在输入框。
        if (e.key === 'Enter' && !e.shiftKey && !e.altKey
          && ui.quotes.length > 0) {
          // 双分支门控：DSH ≥0.1.2 是 div[data-composer-input] 输入区，≤0.1.1 是 textarea。
          // 1.4.6 适配 0.1.2 时移除了 textarea 分支，旧核心上 Enter 因此不再拼入批注块
          // （只剩发送按钮路径可用）。两条分支并行保留。
          var input = e.target instanceof Element &&
            (e.target.closest('[data-composer-input]') ||
              (e.target instanceof HTMLTextAreaElement && e.target.closest('[data-composer-card]')))
          if (input && input.closest('[data-composer-card]') !== null) {
            if (isImeKeyBlocked(e)) {
              // 宿主的合成尾窗可能短于这里的 50ms。仅在本来会拼批注的
              // 手势上拦住宿主提交；不 preventDefault，保留输入法确认行为。
              if (shouldGuardImeEnter(e)) e.stopPropagation()
              return
            }
            var attached = attachAndSend(e)
            if (attached && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              e.stopPropagation()
              submitAttached()
            }
          }
        }
      }
      // capture 阶段：必须先于 composer 自己的 Enter 处理（React 在容器层冒泡
      // 提交）——否则等我们执行时消息已提交，拼稿永远太迟。
      document.addEventListener('keydown', onKeyDown, true)

      function submitAttached() {
        var current = readCurrentSessionId()
        if (current === undefined) {
          console.warn('[annotation] 无法确定当前会话，批注直接提交已跳过')
          return
        }
        var scoped = sessions.scope(current)
        if (scoped === undefined) {
          console.warn('[annotation] 当前会话 scope 不可用，批注直接提交已跳过')
          return
        }
        try {
          ctx.conversation.input.for(scoped).submit('queue')
        } catch (err) {
          console.warn('[annotation] 批注直接提交失败：', err)
        }
      }

      function sendButtonOf(target) {
        if (!(target instanceof Element) || typeof target.closest !== 'function') return null
        var button = target.closest('button')
        if (!(button instanceof HTMLButtonElement)
          || button.closest('[data-composer-card]') === null) return null
        var label = button.getAttribute('aria-label')
        return label === '发送消息' || label === 'Send message' ? button : null
      }

      // 鼠标/触控发送不经过 textarea 的 Enter 路径。pointerdown 能覆盖宿主因
      // 空草稿而禁用的发送按钮；已有文字时只拼稿，后续 click 仍由宿主提交。
      function onSendPointerDown(e) {
        if (ui.quotes.length === 0 || e.button !== 0) return
        var button = sendButtonOf(e.target)
        if (button === null) return
        var wasDisabled = button.disabled
        if (!attachAndSend({ ctrlKey: false, metaKey: false }) || !wasDisabled) return
        e.preventDefault()
        e.stopPropagation()
        submitAttached()
      }

      // 键盘/辅助技术激活按钮时没有 pointerdown，以 detail=0 的 click 补齐。
      function onSendKeyboardClick(e) {
        if (e.detail !== 0 || ui.quotes.length === 0 || sendButtonOf(e.target) === null) return
        attachAndSend({ ctrlKey: false, metaKey: false })
      }
      document.addEventListener('pointerdown', onSendPointerDown, true)
      document.addEventListener('click', onSendKeyboardClick, true)

      // ---------- 渲染 ----------
      function iconButton(cls, icon, title, onClick) {
        var b = document.createElement('button')
        b.type = 'button'
        b.className = cls
        b.title = title
        b.appendChild(icon())
        b.addEventListener('click', function () { ignoreUntil = Date.now() + 80; onClick() })
        return b
      }

      function ghostButton(icon, label, title, disabled, onClick) {
        var b = document.createElement('button')
        b.type = 'button'
        b.className = 'dsh-ann-ghost'
        b.title = title
        if (icon !== null) b.appendChild(icon())
        b.appendChild(document.createTextNode(label))
        b.disabled = disabled === true
        b.addEventListener('click', function () { ignoreUntil = Date.now() + 80; onClick() })
        return b
      }

      function render() {
        host.textContent = ''
        ui.el = null
        if (ui.mode === 'actions') {
          var bar = document.createElement('div')
          bar.className = 'dsh-ann-bar'
          bar.style.left = ui.pos.left + 'px'
          bar.style.top = ui.pos.top + 'px'
          var already = ui.quotes.some(function (q) { return q.text === ui.quote && (q.sourceUrl || '') === (ui.source && ui.source.sourceUrl || '') })
          bar.appendChild(ghostButton(
            already ? null : ICONS.plus,
            already ? t('actions.already') : t('actions.annotate'),
            already ? t('actions.alreadyTitle') : t('actions.annotateTitle'),
            already,
            enterEditing,
          ))
          host.appendChild(bar)
          ui.el = bar
        } else if (ui.mode === 'editing') {
          var card = document.createElement('div')
          card.className = 'dsh-ann-card'
          card.style.left = ui.pos.left + 'px'
          card.style.top = ui.pos.top + 'px'
          ui.el = card
          var head = document.createElement('div')
          head.className = 'dsh-ann-card-head'
          makeEditorDraggable(head, card)
          var headMain = document.createElement('div')
          headMain.className = 'dsh-ann-card-headmain'
          var title = document.createElement('div')
          title.className = 'dsh-ann-card-title'
          title.textContent = ui.editingId !== null ? t('edit.editTitle') : t('edit.addTitle')
          headMain.appendChild(title)
          // 【2026-12-04 用户原话「做在这里面两个选择，让我可以自己选，默认 Highlight API（字体色）方法。
          //   分别叫 字体色 还有 银光笔」】＝这条批注用哪种画法，由你在这张卡片上现场选。
          //   ink＝字体色(CSS Highlight，浏览器直接画在字上)；glow＝银光笔(浮层色块垫在字下面)。
          var _cardText = function () {
            try {
              if (ui.editingId !== null && ui.editingId !== void 0) {
                for (var ei = 0; ei < ui.quotes.length; ei++) { if (ui.quotes[ei].id === ui.editingId) return String(ui.quotes[ei].text || '') }
                return ''
              }
              return String(ui.quote || '')
            } catch (_) { return '' }
          }
          // 键＝与主链(:7416)完全一致的内联归一化。原先调 normColorKey，它在本作用域不可达时
          //   抛错被 catch 吞掉 → _modeGet 永远兜回 'ink'、_modeSet 永远写不进去 ＝ 你截图的
          //   「银光笔还是不能选」。现在把错误摊到 window.__dshapModeErr，不再无声失败。
          var _mk = function (t) { return String(t || '').replace(/\s+/g, '').slice(0, 80) }
          var _modeGet = function () { try { var m = JSON.parse(localStorage.getItem('dshap.itemStyles') || '{}'); return m[_mk(_cardText())] || 'ink' } catch (e) { try { window.__dshapModeErr = 'get:' + String((e && e.message) || e) } catch (_) { /* ignore */ } return 'ink' } }
          var _modeSet = function (v) { try { var t0 = _cardText(); if (t0 === '') { try { window.__dshapModeErr = 'empty-text' } catch (_) { /* ignore */ } return } var m = JSON.parse(localStorage.getItem('dshap.itemStyles') || '{}'); m[_mk(t0)] = v; localStorage.setItem('dshap.itemStyles', JSON.stringify(m)); applyMarkerState() } catch (e) { try { window.__dshapModeErr = 'set:' + String((e && e.message) || e) } catch (_) { /* ignore */ } } }
          var _modeRow = document.createElement('div')
          _modeRow.style.cssText = 'display:flex;align-items:center;gap:5px;margin-left:10px;'
          _modeRow.addEventListener('pointerdown', function (e) { e.stopPropagation() })
          var _modeBtns = []
          ;[['ink', '字体色'], ['glow', '银光笔']].forEach(function (pair) {
            var b = document.createElement('button')
            b.type = 'button'
            b.textContent = pair[1]
            b.setAttribute('data-ann-mode', pair[0])
            b.style.cssText = 'font-size:12px;line-height:18px;padding:1px 9px;border-radius:999px;cursor:pointer;border:1px solid #555;background:transparent;color:#bbb;'
            b.addEventListener('click', function (ev) { ev.stopPropagation(); _modeSet(pair[0]); _modePaint() })
            _modeBtns.push(b); _modeRow.appendChild(b)
          })
          var _modePaint = function () {
            var curM = _modeGet()
            for (var mi = 0; mi < _modeBtns.length; mi++) {
              var on = _modeBtns[mi].getAttribute('data-ann-mode') === curM
              _modeBtns[mi].style.background = on ? '#eaeaea' : 'transparent'
              _modeBtns[mi].style.color = on ? '#17181a' : '#bbb'
              _modeBtns[mi].style.borderColor = on ? '#eaeaea' : '#555'
            }
          }
          _modePaint()
          headMain.appendChild(_modeRow)
          // 编辑已有批注时，标题右侧紧邻一个删除按钮（新增批注没有可删对象）。
          if (ui.editingId !== null) {
            var editingId = ui.editingId
            var del = document.createElement('button')
            del.type = 'button'
            del.className = 'dsh-ann-qdel'
            del.title = t('edit.delete')
            del.setAttribute('aria-label', t('edit.delete'))
            del.appendChild(ICONS.trash())
            del.addEventListener('click', function () {
              closeToolbar()
              removeQuote(editingId)
            })
            headMain.appendChild(del)
          }
          head.appendChild(headMain)
          head.appendChild(iconButton('dsh-ann-icon', ICONS.close, t('common.cancel'), closeToolbar))
          card.appendChild(head)
          var quote = document.createElement('div')
          quote.className = 'dsh-ann-quote'
          quote.textContent = truncate(quoteWithSource({ text: ui.quote, sourcePath: ui.source && ui.source.sourcePath }), 200)
          quote.title = quoteWithSource({ text: ui.quote, sourcePath: ui.source && ui.source.sourcePath })
          card.appendChild(quote)
          var ta = document.createElement('textarea')
          ta.className = 'dsh-ann-input'
          ta.placeholder = t('edit.placeholder')
          ta.value = ui.noteDraft
          ta.spellcheck = false
          ta.addEventListener('input', function () { ui.noteDraft = ta.value })
          ta.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey && !isImeKeyBlocked(e)) { e.preventDefault(); saveAnnotation() }
          })
          card.appendChild(ta)
          // 本地升级：把配色行直接放进"添加/编辑批注"卡片（就地选色）
          try {
            // 新建批注：若当前有选定颜色，先把这条记成那个颜色（"每支笔记自己的色"）。
            // 编辑已有批注时不预置，避免一碰卡片就把老颜色刷掉。
            if (ui.editingId === null && typeof ui.quote === 'string' && ui.quote !== '') {
              var _curPen = readColor()
              if (_curPen !== null) rememberItemColor(ui.quote, _curPen)
            }
          } catch (_) { /* ignore */ }
          try {
            if (typeof colorRowBuilder === 'function') {
              var _colorRow = colorRowBuilder()
              if (_colorRow !== null) card.appendChild(_colorRow)
            }
          } catch (_) { /* ignore */ }
          var row = document.createElement('div')
          row.className = 'dsh-ann-row'
          var save = document.createElement('button')
          save.type = 'button'
          save.className = 'dsh-ann-action'
          save.appendChild(ICONS.check())
          save.appendChild(document.createTextNode(t('edit.save')))
          save.addEventListener('click', saveAnnotation)
          row.appendChild(save)
          card.appendChild(row)
          if (ui.error !== null) {
            var err = document.createElement('div')
            err.className = 'dsh-ann-error'
            err.textContent = ui.error
            card.appendChild(err)
          }
          host.appendChild(card)
          ta.focus()
          ta.setSelectionRange(ta.value.length, ta.value.length)
          requestAnimationFrame(function () {
            if (card.isConnected) positionEditor(card, ui.pos.left, ui.pos.top)
          })
        }
      }

      function positionEditor(card, left, top) {
        ui.pos = {
          left: Math.max(8, Math.min(left, window.innerWidth - card.offsetWidth - 8)),
          top: Math.max(8, Math.min(top, window.innerHeight - card.offsetHeight - 8)),
        }
        card.style.left = ui.pos.left + 'px'
        card.style.top = ui.pos.top + 'px'
      }

      function makeEditorDraggable(head, card) {
        var drag = null
        head.addEventListener('pointerdown', function (e) {
          if (e.button !== 0 || !e.isPrimary || e.target.closest('button')) return
          var r = card.getBoundingClientRect()
          drag = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top }
          head.setPointerCapture(e.pointerId)
          e.preventDefault()
        })
        head.addEventListener('pointermove', function (e) {
          if (drag === null || e.pointerId !== drag.id) return
          positionEditor(card, e.clientX - drag.x, e.clientY - drag.y)
        })
        head.addEventListener('lostpointercapture', function () { drag = null })
      }

      // ---------- 批注标记 ----------
      var markersSig = null
      function markersSignature(blockers) {
        var parts = []
        var sigList = markerListFor()
        /* 【2026-12-04 卡顿第二刀·真身】用户原话「目标就是流畅」「确保所有功能能用的前题下」「就是不瞎改」。
           旧签名对每条批注各跑一次 locateQuote(全页定位) ＋ quoteRects(getClientRects＝强制排版)，
           而本函数被 renderMarkers 每帧调用（scroll / resize / ResizeObserver）；又因为 markerListFor()
           里 loadRestored()>0 会把 markersSig 置 null(L6968) ⇒ 这道签名闸永远判「变了」
           ⇒ 每帧 N 次全页定位 ＋ N 次强制排版。对上用户读数形状：「先是秒到，然后点点就卡」
           「卡的都动不了，我只能重启」。
           新签名只装「真的需要重画」的三件事：①清单内容(下标＋行锚 seqKey＋原文前缀)
           ②宿主助手行数(翻页/回收行会变) ③标记还挂不挂在页面上(小标个数＋Highlight 登记数，
           被 React 擦掉 → 数字掉下来 → 照常重建，自愈)。几何不进签名：编号长在正文里、底色由浏览器
           画，滚动时结构上不可能错位，本来就不需要重画。不受影响的功能：遮挡裁剪 clipPath 仍在
           renderMarkers 里每帧更新；跳转落点走 sync=true 强制重建；新增/删除批注、改原文都会翻签名。 */
        for (var i = 0; i < sigList.length; i++) {
          var q = sigList[i]
          parts.push(i + ':' + String((q && q.seqKey) || '') + ':' + String((q && q.text) || '').slice(0, 24))
        }
        try { parts.push('rows:' + document.querySelectorAll('[data-chat-flow-kind="assistant-step"]').length) } catch (_) { /* ignore */ }
        try { parts.push('chip:' + document.querySelectorAll('.dsh-ann-num').length) } catch (_) { /* ignore */ }
        try { parts.push('hl:' + ((window.CSS && CSS.highlights) ? CSS.highlights.size : -1)) } catch (_) { /* ignore */ }
        // 遮挡区（输入框 + 会话头部）也进签名：它们改变时编号必须重走
        // 让位/隐藏，否则旧位置会被裁剪成半截残影。
        for (var b = 0; b < blockers.length; b++) {
          var br = blockers[b]
          parts.push('b:' + Math.round(br.left) + ',' + Math.round(br.top) + ',' + Math.round(br.width) + ',' + Math.round(br.height))
        }
        return parts.join('|')
      }

      /** 按 CSS Modules local 名取宿主元素的可见矩形：类名形如 `wSkVaW_header`
       *  （哈希前缀随版本变），故认「以 _<local> 收尾的 class token」，
       *  headerActions / composerSeatInner 这类同前缀兄弟名不会被误认。 */
      function hostLocalRects(local) {
        var out = []
        var found = document.querySelectorAll('[class*="_' + local + '"]')
        var re = new RegExp('(^|\\s)[^\\s]*_' + local + '(\\s|$)')
        for (var i = 0; i < found.length; i++) {
          var cls = found[i].getAttribute('class') || ''
          if (!re.test(cls)) continue
          var r = found[i].getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) continue
          if (r.bottom <= 0 || r.top >= window.innerHeight) continue
          out.push(r)
        }
        return out
      }

      /** 会话列的可视范围（x 轴 + 上沿）：优先 `data-conversation-scroll`（#63，
       *  data 属性跨版本稳定，已核实 0.2.0-rc.2 仍在 ui-chat/ChatView.tsx），
       *  找不到时退回 scrollBody 类名启发式取并集。侧边栏文件预览的批注与
       *  顶栏横带在 x 轴上重叠（#57），顶栏挖洞必须限制在会话列内。 */
      function conversationColumnRange() {
        var view = document.querySelector('[data-conversation-scroll]')
        var r = view !== null && typeof view.getBoundingClientRect === 'function'
          ? view.getBoundingClientRect() : null
        if (r === null || r.width <= 0) {
          var rects = hostLocalRects('scrollBody')
          if (rects.length === 0) return null
          var left = Infinity
          var right = -Infinity
          var top = Infinity
          for (var i = 0; i < rects.length; i++) {
            left = Math.min(left, rects[i].left)
            right = Math.max(right, rects[i].right)
            top = Math.min(top, rects[i].top)
          }
          return { left: left, right: right, top: top }
        }
        return { left: r.left, right: r.right, top: r.top }
      }

      /** 会盖住会话内容的宿主头部：标记层是 fixed 定位，原生绘制顺序上恒在
       *  头部之上——只有把头部区域从标记层裁掉，编号与高亮才会像会话内容
       *  一样被头部遮住。
       *  #63：只取会话列以内的部分。顶栏横带在侧边栏上方同样延伸，若整幅
       *  裁掉会把侧边栏文件批注一并裁掉；且类名启发式（_<header>）也会误中
       *  侧边栏自己的头——故逐个矩形与会话列求交，完全在列外的直接丢弃。 */
      function hostHeaderRects() {
        var col = conversationColumnRange()
        var rects = hostLocalRects('header')
        if (col === null) return []
        var out = []
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i]
          var left = Math.max(r.left, col.left)
          var right = Math.min(r.right, col.right)
          if (right - left <= 0) continue
          out.push({
            left: left, right: right, top: r.top, bottom: r.bottom,
            width: right - left, height: r.bottom - r.top,
          })
        }
        return out
      }

/** 输入区（整块 composer 容器，含输入卡片与下方统计行）——不是单个
       *  `[data-composer-card]`：卡片下方那段同样被容器盖住，编号落在那里
       *  会像「显示在对话区下面」。找不到容器时退回输入卡片。 */
      function hostComposerRects() {
        var rects = hostLocalRects('composerSeat')
        if (rects.length > 0) return rects
        var card = document.querySelector('[data-composer-card]')
        if (card === null) return []
        var r = card.getBoundingClientRect()
        return r.width > 0 && r.height > 0 ? [r] : []
      }

      /** 外框保留、逐个矩形挖空（evenodd）：标记层的裁剪路径。 */
      function clipWithHoles(rects) {
        var d = 'polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0'
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i]
          d += ', ' + r.left + 'px ' + r.top + 'px, ' + r.right + 'px ' + r.top + 'px, '
            + r.right + 'px ' + r.bottom + 'px, ' + r.left + 'px ' + r.bottom + 'px, '
            + r.left + 'px ' + r.top + 'px'
        }
        return d + ')'
      }

      var lastDiagLogAt = 0   // 诊断日志节流戳（2026-11-27）
      // ===== 2026-12-03 文字着色 + 行内小标（用户原话「那些色块块…换成我那个文字着色模式…
      //   保留 123456 那个小色块」＋澄清「不要括号不要圆点，有一个 1 或者什么小块块就行」）=====
      //   零几何：不 querySelectorAll、不 getBoundingClientRect。按 range 覆盖到的**每个文本节点**
      //   分别包一个 <mark>（跨 <strong>/换行也能包住），颜色写在 mark 身上；编号做成挂在第一段
      //   文字前的行内 span ＝ 位置由浏览器管，永不飘、滚动零开销、颜色不可能串到别的行。
      //   返回 false＝一条都没包住（空选区等）→ 调用方退回老的 overlay 画法。
      function wrapRangeInk(range, pn, q, colIn, bgIn) {
        var marks = []
        try {
          // 【2026-12-03 去依赖】颜色一律由**调用点**算好传进来（调用点与老路同作用域，老路一直
          //   能正常画色＝那条取色链是通的）。本函数内不再调 colorForItem / hexToRgba /
          //   hlVisibleColor，彻底排除"辅助函数取不到→抛错被吞→返回 false→退回老色块"这一类病。
          var col = (typeof colIn === 'string' && colIn) ? colIn : ''
          var bg = (typeof bgIn === 'string' && bgIn) ? bgIn : ''
          // 【2026-12-03 用户「突然大家全部闪绿」】以前空色直接落写死的 #7ec87e。
          //   现在：① 走 window 桥取真实色（本函数作用域够不到 colorForItem，只能走桥）；
          //   ② 底色自己按 #rrggbb 解析成 rgba，不调外部函数；③ 桥也拿不到才用兜底绿。
          if (col === '') {
            try {
              var _bf = window.__dshapResolveColor
              if (typeof _bf === 'function') col = String(_bf(String((q && q.text) || ''), pn) || '')
            } catch (_) { /* ignore */ }
            if (!/^#[0-9a-fA-F]{3,8}$/.test(col)) col = '#7ec87e'
          }
          if (bg === '') {
            var _hx = col.replace('#', '')
            if (_hx.length === 3) _hx = _hx[0] + _hx[0] + _hx[1] + _hx[1] + _hx[2] + _hx[2]
            if (/^[0-9a-fA-F]{6}$/.test(_hx)) {
              bg = 'rgba(' + parseInt(_hx.slice(0, 2), 16) + ',' + parseInt(_hx.slice(2, 4), 16) + ',' + parseInt(_hx.slice(4, 6), 16) + ',.32)'
            } else { bg = 'rgba(126,200,126,.32)' }
          }
          // 【2026-12-03 修「一行里挤出 7 个 13」】重画链每轮都会重新走到同一条标注,以前每次都
          //   新插一个 <mark>+徽标,旧的还在 → 标号越堆越多。这里先去重:同一标号且同一段原文
          //   已经有 mark 了,就直接算成功,不再包第二层。
          var _dupSel = 'mark.dsh-ann-mark[data-ann-index="' + pn + '"]'
          try {
            var _old = document.querySelectorAll(_dupSel)
            for (var d = 0; d < _old.length; d++) {
              if ((_old[d].getAttribute('data-ann-text') || '') === String(q.text || '')) {
                // 【2026-12-03 用户「大纲对了、正文还是绿」＋「突然全部闪绿」＝真凶】
                //   以前这里直接 return true：旧 mark 保留**第一次画出来**的那份色(多为兜底绿)，
                //   之后无论色表怎么变都不再更新 → 大纲每轮重建所以正确，正文永远留着旧绿。
                //   现在就地把它刷成当前色（连同它的徽标），仍然不重复包第二层。
                try {
                  // 【2026-12-03 自我回归止血】:6086 的观察器配了 attributes:true，这里无条件写
                  //   style/setAttribute 会惊动它 → 重画 → 又写 → **无限循环**(用户读数：重启后第一次
                  //   很久、随后整个软件卡死)。改成**值确实不同才写**，第二次起值已相等＝不再产生
                  //   mutation，环自己断掉。
                  if (_old[d].getAttribute('data-ann-col') !== col) {
                    _old[d].setAttribute('data-ann-col', col)
                    _old[d].style.backgroundColor = bg
                  }
                  var _nb = _old[d].previousElementSibling
                  if (_nb && _nb.getAttribute('data-ann-index') === String(pn) && /border-radius/.test(_nb.getAttribute('style') || '')) {
                    if (!new RegExp('background:\\s*' + col.replace('#', '#') + ';?', 'i').test(_nb.getAttribute('style') || '')) _nb.style.background = col
                  }
                } catch (_) { /* ignore */ }
                return true
              }
            }
          } catch (_) { /* ignore */ }
          // 先收集再改：一边遍历一边动 DOM 会漏节点。
          // 【2026-12-03 修「标记不出来颜色」真因】TreeWalker **永不访问 root 自身**：标注落在同一个
          //   文本节点内时（rangeFromOffset :720/:728 的 setStart/setEnd 常用同一个 nodes[i]），
          //   commonAncestorContainer 就等于那个文本节点 → nextNode() 立刻 null → 一个都收不到
          //   → return false，而老路已屏蔽 ＝ 什么都不显示。故 root 是文本节点时直接取它自己。
          var tnList = []
          var cand = []
          var _cac = range.commonAncestorContainer
          if (_cac && _cac.nodeType === 3) cand.push(_cac)
          else if (_cac) {
            var tw = document.createTreeWalker(_cac, NodeFilter.SHOW_TEXT, null)
            while (tw.nextNode()) cand.push(tw.currentNode)
          }
          for (var z = 0; z < cand.length; z++) {
            var tn = cand[z]
            if (!tn.data || !tn.data.length) continue
            var a = (tn === range.startContainer) ? range.startOffset : 0
            var b = (tn === range.endContainer) ? range.endOffset : tn.data.length
            if (b <= a) continue
            tnList.push({ n: tn, a: a, b: b })
          }
          for (var w = 0; w < tnList.length; w++) {
            try {
              var sr = document.createRange()
              sr.setStart(tnList[w].n, tnList[w].a)
              sr.setEnd(tnList[w].n, tnList[w].b)
              var mk = document.createElement('mark')
              mk.className = 'dsh-ann-mark'
              mk.setAttribute('data-ann-index', String(pn))
              mk.setAttribute('data-ann-text', String(q.text || ''))
              // 【2026-12-03 重搭「刀C2」那座桥】老 overlay 拆掉后，右侧大纲圆点借色的
              //   .dsh-ann-hl[data-ann-index] 永远查不到 → 掉回 colorForItem 兜底，与正文色错开。
              //   现在把**实心色**直接写在 mark 上，列表去读它，仍是物理同源。
              mk.setAttribute('data-ann-col', col)
              mk.style.backgroundColor = bg
              mk.style.color = 'inherit'
              sr.surroundContents(mk)
              marks.push(mk)
            } catch (e1) { try { window.__dshapInkErr = 'wrap:' + e1.name + ':' + e1.message } catch (_) { /* ignore */ } }
          }
          if (marks.length === 0) { try { window.__dshapInkErr = 'empty cand=' + cand.length + ' tnList=' + tnList.length } catch (_) { /* ignore */ }; return false }
          var bdg = document.createElement('span')
          bdg.textContent = String(pn)
          bdg.setAttribute('data-ann-index', String(pn))
          // 【2026-12-03 用户「正文里的颜色还没出来」＋「图标改大到跟字差不多」】
          //   ① 色：与右侧大纲走同一条「色表命中优先」的取法，不再只吃调用点那份 col。
          //   ② 尺寸：以前 font-size:10px / 14px 方块，比正文字还小一圈；现按正文字号走(14px)，
          //      方块 20px、圆角 10px ＝ 跟红框里那一格差不多大。
          var _bcol = col
          try {
            // 【2026-12-03】本函数作用域够不到 resolveItemColor（静态探针定罪），只能走 window 桥；
            //   以前直接写 resolveItemColor(...) ＝ ReferenceError 被吞，等于这行从来没生效过。
            var _bf2 = window.__dshapResolveColor
            if (typeof _bf2 === 'function') {
              _bf2(String((q && q.text) || ''), pn)
              if (String(window.__dshapColSrc || '').indexOf('item:') === 0) _bcol = String(window.__dshapColSrc).slice(5)
            }
          } catch (_) { /* ignore */ }
          bdg.style.cssText = 'display:inline-block;font-size:14px;line-height:20px;min-width:20px;height:20px;'
            + 'padding:0 4px;margin-right:4px;border-radius:10px;text-align:center;font-weight:700;'
            + 'background:' + _bcol + ';vertical-align:baseline;cursor:pointer;'
          try { var ks = inkSafe(_bcol); bdg.style.color = ks.c; if (ks.s !== '') bdg.style.textShadow = ks.s } catch (_) { /* ignore */ }
          bdg.addEventListener('click', function (ev) { ev.stopPropagation(); try { openEditorFor(q) } catch (_) { /* ignore */ } })
          marks[0].parentNode.insertBefore(bdg, marks[0])
          return true
        } catch (e0) { try { window.__dshapInkErr = 'OUTER:' + e0.name + ':' + e0.message + '@' + String((e0.stack || '').split('\n')[1] || '').trim() } catch (_) { /* ignore */ }; return marks.length > 0 }
      }

      // 2026-11-28 治「多点几轮就卡」：滚动/裁剪每变一次就把整层标记清空重建，
      //   连点 5 行＝5 次全量重建叠在一起。这里把重建合并成"这一波改动结束后只建一次"。
      var buildQueued = false
      // 滚动戳（配合上面"滚动中不重建"）：捕获阶段抓所有滚动容器，passive 不参与阻塞。
      if (!window.__dshAnnScrollHook) {
        window.__dshAnnScrollHook = true
        try {
          window.addEventListener('scroll', function () { window.__dshAnnScrollAt = Date.now() }, { capture: true, passive: true })
        } catch (_) { /* ignore */ }
      }
      function queueBuildMarkers() {
        // 【排队计数刀 2026-12-08·纯只读探针】区分「上游根本不叫」与「叫了被闸挡掉」：
        //   calls＝被叫次数；gateScroll/gateSig/gatePaging＝三道 return 闸；runs＝真跑到 buildMarkers 的次数。
        //   不改任何控制流，每个分支只做 ++ 后照原样走。
        try {
          var _qs = window.__dshapQueueStat || (window.__dshapQueueStat = { calls: 0, dup: 0, gateScroll: 0, gateSig: 0, gatePaging: 0, runs: 0 })
          _qs.calls++
        } catch (_) { /* ignore */ }
        if (buildQueued) { try { window.__dshapQueueStat.dup++ } catch (_) {} ; return }
        buildQueued = true
        setTimeout(function () {
          buildQueued = false
          if (!__dshapOwner()) return
          // ===== 2026-12-03 滚动中一律不重建（用户读数：「点这个轴从最尾点到最上面…延时感也就
          //   3~4 秒之间，但是你现在咱现在这个插件做的直接卡死」）=====
          //   对照实验证明：5169 行本身宿主拖完全程只要 3~4 秒 ＝ 渲染不是病；
          //   病是拖动途中宿主不断回收/复用行 → 助手行数每帧都变 → 下面那道签名脏检查必然失效
          //   → 一路"清空+全量重扫"叠着跑，主线程被占满＝整窗锁死。
          //   所以：离最近一次滚动不足 300ms 就**什么都不做**，只把这一拍往后推。
          //   代价：拖动过程中色块不更新（旧的还挂着），手停 300ms 后补一拍画齐。
          if ((Date.now() - (window.__dshAnnScrollAt || 0)) < 300) { try { window.__dshapQueueStat.gateScroll++ } catch (_) {} ; setTimeout(queueBuildMarkers, 200); return }
          // 2026-12-02 根治「选字/滚动卡 5~10 秒」（用户点破：标色每次都全页扫描，定位成本过高）。
          //   读数 slowTicks buildMarkers ms=5116 rows=4037＝每条批注×全部行重扫。但选字/普通滚动时
          //   批注清单与页面行数根本没变，旧色块也还挂在 DOM 上 → 这一整轮清空+重扫纯属浪费。
          //   脏检查：签名(批注集+当前助手行数)未变 且 色块数仍匹配 → 直接跳过，不清空不重扫。
          //   真有新批注 / 宿主翻页改了行数 / 色块被擦光 → 签名或色块数对不上，照常重建（自愈）。
          try {
            var _sigL = markerListFor()
            var _sigRows = document.querySelectorAll('[data-chat-flow-kind="assistant-step"]').length
            var _sigChips = 0; try { _sigChips = document.querySelectorAll('.dsh-ann-num').length } catch (_) { /* ignore */ }
            // 【2026-12-04 自愈半边·与第二刀配套】小标个数进签名：宿主 React 重渲染把编号擦掉时，
            //   CSS.highlights 的登记数不会掉（Range 脱挂但注册名还在），只有 chip 计数能发现
            //   「画出来的东西没了」⇒ 掉了就重建；滚进新区域多出编号也重建。两者都不变才算
            //   「上一拍还挂着」→ 跳过。功能不减，只是把"要不要重扫"问全了。
            var _sig = _sigL.length + '#' + _sigRows + '#chip:' + _sigChips + '#' + _sigL.map(function (x) { return String((x && x.seqKey) || '') + ':' + String((x && x.text) || '').slice(0, 16) }).join('|')
            /* 2026-12-04 卡顿第一刀（用户原话「现在点一点就卡，先是秒到，然后点点就卡，有多出出来没有用的程在跑」）：
                   这道闸门原本靠 overlay.childElementCount>0 判断「上一拍画过了」。但浮层已按
                   「删除 浮层的代码不要留了」摘掉、也从没 appendChild 进文档（全文命中 0）⇒ 条件恒假
                   ⇒ 每次滚动 / IntersectionObserver 命中 / 选字都跑一遍全量重扫（每条批注×全部行，
                   盘上历史读数 n=buildMarkers ms=5032 rows=4037）。现在改问真正的落点：CSS.highlights
                   登记的条数够不够。够＝上一拍的标记还挂着 → 跳过；被宿主重渲染擦掉 → size 掉下来 →
                   照常重建（自愈）。保留 overlay 那条老判据，将来若换回浮层画法仍然成立。 */
             var _hlOk = (typeof CSS !== 'undefined' && CSS.highlights && CSS.highlights.size >= _sigL.length)
             // 【第一百五十刀】用户原话【小角标就那个数字标，有的时候不显示。你需要点一下它才显示】。
              //   上面注释自己写明：宿主 React 重渲染会擦掉编号，而 CSS.highlights 登记数不掉（Range 脱挂、注册名还在）。
              //   所以「签名没变 + _hlOk」在编号已被擦光时依然成立 ⇒ 这一拍 return，编号一直空着，
              //   直到点一下改了清单/行数，签名才变、才补画。现在把「编号还在」列为跳过的硬前提。
              if (_sig === queueBuildMarkers._sig && _sigChips > 0 && (_hlOk || overlay.childElementCount > 0)) { try { window.__dshapQueueStat.gateSig++ } catch (_) {} ; return }
            // 2026-12-02 根治「跳到对应位置还卡」（用户读数：官方直达失败→逐页翻，每翻一页行数变→
            //   又全量重扫上色＝满屏长任务）。翻页途中 __dshAnnPagingAt 每页刷新一次；只要它 <3.5s
            //   且色块已挂着 → 这一页先不重扫（闷头翻到位），落位后翻页章停更 3.5s，下一拍自然补画。
            if ((Date.now() - (window.__dshAnnPagingAt || 0)) < 3500 && (typeof CSS !== 'undefined' && CSS.highlights && CSS.highlights.size > 0)) { try { window.__dshapQueueStat.gatePaging++ } catch (_) {} ; return }
            queueBuildMarkers._sig = _sig
          } catch (_) { /* 取签名失败不影响正常重建 */ }
          overlay.textContent = ''
          numLayer.textContent = ''
          try { window.__dshapQueueStat.runs++ } catch (_) { /* ignore */ }
          buildMarkers()
          // 诊断：条目>0 而色块=0 → 匹配不到原文。
          // 2026-11-28 升级（用户读数「重启好了显示 v1.7.4 但核心问题没解决」+ 截图里
          // 反复出现「条目=4 色块节点=0」却看不出卡在哪一层）：这行现在自曝 DOM 形状——
          // 用的哪个选择器命中、扫到几行、每条原文分别「在整页里吗 / 在消息行里吗」。
          try {
            // 2026-12-02 默认静默（用户投诉「上下文一多还是卡」）：这段诊断每 3s 就把整页
            //   body.textContent 拉平＋逐条 indexOf，长会话下是实打实的每帧大字符串分配。
            //   要开回：控制台 localStorage.setItem('dshap.diag','1') 后刷新。
            if (window.localStorage && window.localStorage.getItem('dshap.diag') === '1') {
            var dbgList = markerListFor()
            if (dbgList.length > 0 && overlay.childElementCount === 0) {
              var dbgNow = Date.now()
              if (dbgNow - lastDiagLogAt > 3000) {
                lastDiagLogAt = dbgNow
                var dbgSrc = 'none'
                var dbgRows = []
                try {
                  if (document.querySelectorAll('[data-chat-flow-kind="assistant-step"]').length > 0) {
                    dbgSrc = 'chat-flow-assistant'; dbgRows = Array.prototype.slice.call(document.querySelectorAll('[data-chat-flow-kind="assistant-step"]'))
                  } else if (document.querySelectorAll('[data-chat-flow-kind]').length > 0) {
                    dbgSrc = 'chat-flow-any'; dbgRows = Array.prototype.slice.call(document.querySelectorAll('[data-chat-flow-kind]'))
                  } else if (document.querySelectorAll('[data-time-hover-root]').length > 0) {
                    dbgSrc = 'time-hover-root'; dbgRows = Array.prototype.slice.call(document.querySelectorAll('[data-time-hover-root]'))
                  }
                } catch (_) { /* ignore */ }
                var dbgBody = String(document.body && document.body.textContent || '').replace(/\s+/g, '')
                var dbgRowTxt = dbgRows.map(function (r) { return String(r.textContent || '').replace(/\s+/g, '') })
                var dbgEach = dbgList.slice(0, 6).map(function (q, qi) {
                  var needle = String(q.text || '').replace(/\s*批注[:：][\s\S]*$/, '').replace(/\s+/g, '').slice(0, 24)
                  if (needle.length < 4) return '#' + (qi + 1) + ' 原文太短'
                  var inRow = -1
                  for (var ri = 0; ri < dbgRowTxt.length; ri++) { if (dbgRowTxt[ri].indexOf(needle) !== -1) { inRow = ri; break } }
                  var _dk = String(q.text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
                  var _dc = ''
                  try { _dc = colorForItem(_dk, qi + 1) + '/' + colorForItem(String(q.text || ''), qi + 1) } catch (_e2) { _dc = '?' }
                  return '#' + (qi + 1) + ' 整页=' + (dbgBody.indexOf(needle) !== -1 ? 'Y' : 'N') + ' 行内=' + (inRow === -1 ? 'N' : ('行' + inRow)) +
                    ' sk=' + (String((q && q.seqKey) || '') === '' ? '无' : '有') + ' 色(裸/全)=' + _dc
                }).join(' | ')
                console.log('[annotation诊断] 条目=', dbgList.length,
                  ' 色块=', overlay.childElementCount, ' 编号=', numLayer.childElementCount,
                  '|| 行源=', dbgSrc, ' 行数=', dbgRows.length, '||', dbgEach)
              }
            }
            }
          } catch (_) { /* ignore */ }
        }, 90)
      }

      // 2026-11-29 第4项实测读数：跳转合计 476/864ms，其中**定位=1ms、绘制=474/864ms**。
      //   病灶＝落点走 renderMarkers(true)：清空整层 + 对**每一条**批注各跑一次全页定位（locateQuoteImpl）。
      //   跳转其实只要让"点的那一条"当场有色 → 这里只补画 window.__dshAnnJumpHint 那一条：
      //   · 不清空 overlay/numLayer ⇒ 其余标记原地不动，不会出现他投诉过的「一闪一闪」；
      //   · 目标矩形直接用 jumpTo 已经找到的那一行算（allNormSpans+rangeFromOffset），零全页扫；
      //   · 全量对齐交给下一帧合并队列 queueBuildMarkers()（滚动路径本来就走这条路）。
      function renderMarkersJump() {
        // 第三十六刀·熔断：用户主动跳转＝立刻解除停手，点了照样秒到（周期活仍等自然到期）
        window.__dshapFuseUntil = 0
        var painted = 0
        try {
          var jh = window.__dshAnnJumpHint
          if (!jh || !jh.row || !jh.row.isConnected) return 0
          if ((Date.now() - jh.ts) > 5000) return 0
          var txt = String(jh.text || '')
          var bare = txt.replace(/\s*批注[:：][\s\S]*$/, '').trim()
          if (bare.length < 2) return 0
          var markerList = markerListFor()
          // 找到这条在清单里的下标 → 编号/颜色与全量重建完全同一口径（visIdx 优先）
          var idx = -1
          for (var i = 0; i < markerList.length; i++) {
            var t0 = String((markerList[i] && markerList[i].text) || '')
            if (t0 === '') continue
            if (t0 === txt || t0.indexOf(bare) >= 0 || bare.indexOf(t0) >= 0) { idx = i; break }
          }
          var item = idx >= 0 ? markerList[idx] : { text: txt }
          var num = (item.visIdx > 0) ? item.visIdx : ((idx >= 0 ? idx : 0) + 1)
          var spans = allNormSpans(jh.row.textContent || '', bare)
          if (!spans || spans.length === 0) return 0
          var range = rangeFromOffset(jh.row, spans[0].start, spans[0].end - spans[0].start)
          if (range === null) return 0
          var rects = null
          // ===== 2026-12-03 用户拍板「先屏蔽掉老的算法吧」：这条增量补画链以前只画 overlay 色块
          //   （你截图那个色块就是它画的，主链上一刀没管到它）。现在同样切到文字着色，零几何。
          // 【2026-12-04 用户读数「是不是两套着色器在启用」＋截图同一条原文上出现绿9+黄9】
          //   上一刀只停了主链,这条增量补画链还在插 <mark> → 两种标号并存。现按你的拍板停用:
          //   不再调用 wrapRangeInk、也不再 return 0 挡住下面,直接走浮层色块(不动宿主 DOM)。
          //   颜色沿用 resolveItemColor(与大纲同一套表优先算法),下面 overlay 段不再另算一份。
          // 【2026-12-04 用户截图「还有这种重叠的，这个效果不对」】上一刀我让这条增量链也去画浮层
          //   色块，结果同一条原文被**主链＋增量链各画一块**，两块半透明叠在一起就是你看到的加深/重叠。
          //   正确分工＝这条链只负责补定位，**一律不画**；色块与编号统一由主链(buildMarkersCore)画一份。
          return 0
          var _col1 = '', _bg1 = ''
          try { _col1 = resolveItemColor(txt, num); _bg1 = hexToRgba(hlVisibleColor(_col1), 0.32) } catch (_c1) { try { window.__dshapInkErr = 'colAtIncSite:' + _c1.name + ':' + _c1.message } catch (_) { /* ignore */ } }
          rects = quoteRects(range, item)
          var col = _col1 || colorForItem(txt, num)
          var rgba = _bg1 || hexToRgba(hlVisibleColor(col), 0.32)
          for (var c = 0; c < rects.length; c++) {
            var rect = rects[c]
            if (rect.width === 0 || rect.height === 0) continue
            var hl = document.createElement('div')
            hl.className = 'dsh-ann-hl'
            hl.setAttribute('data-ann-index', String(num))
            hl.setAttribute('data-ann-text', txt)
            hl.style.setProperty('--ann-hl', rgba)
            hl.style.background = rgba
            hl.style.left = rect.left + 'px'
            hl.style.top = rect.top + 'px'
            hl.style.width = rect.width + 'px'
            hl.style.height = rect.height + 'px'
            overlay.appendChild(hl)
            painted++
          }
          // 编号徽标：与 buildMarkers 同一套摆位/遮挡判定（抄自 :5070-5122），只画这一个
          var anchor = null
          for (var k = 0; k < rects.length; k++) {
            var r = rects[k]
            if (r.width === 0 || r.height === 0) continue
            if (r.top > -8 && r.top < window.innerHeight) { anchor = r; break }
          }
          if (anchor === null && rects.length > 0 && rects[0].width > 0) anchor = rects[0]
          if (anchor !== null) {
            var chipH = 16
            var lineH = anchor.height > 28 ? 28 : anchor.height
            var chipTop = Math.round(anchor.top + (lineH - chipH) / 2)
            if (chipTop < 4) chipTop = 4
            if (chipTop + chipH > window.innerHeight - 4) chipTop = Math.max(4, window.innerHeight - 4 - chipH)
            var chipLeft = Math.max(4, Math.min(anchor.left - 26, window.innerWidth - 24))
            var skipChip = false
            var views = hostLocalRects('scrollBody')
            for (var vc = 0; vc < views.length; vc++) {
              var vr = views[vc]
              if (chipLeft + 26 <= vr.left || chipLeft >= vr.right) continue
              if (chipTop < vr.top || chipTop + 18 > vr.bottom) skipChip = true
              break
            }
            var blockers = hostComposerRects()
            for (var bc = 0; bc < blockers.length && !skipChip; bc++) {
              var bk = blockers[bc]
              if (chipLeft + 34 <= bk.left || chipLeft >= bk.right) continue
              if (chipTop + 34 > bk.top && chipTop < bk.bottom) skipChip = true
            }
            if (!skipChip) {
              var chip = document.createElement('div')
              chip.className = 'dsh-ann-num'
              chip.setAttribute('data-ann-index', String(num))
              chip.setAttribute('data-ann-text', txt)
              chip.textContent = String(num)
              chip.style.background = col
              var _ks = inkSafe(chip.style.background)
              chip.style.color = _ks.c
              if (_ks.s !== '') chip.style.textShadow = _ks.s
              // 与已存在的徽标错开（同一行可能贴着别的编号）
              var exist = numLayer.querySelectorAll('.dsh-ann-num')
              var tries = 0
              while (tries < 12) {
                var clash = false
                for (var e = 0; e < exist.length; e++) {
                  var er = exist[e].getBoundingClientRect()
                  if (Math.abs(er.left - chipLeft) < 28 && Math.abs(er.top - chipTop) < 28) { clash = true; break }
                }
                if (!clash) break
                chipLeft += 28
                if (chipLeft > window.innerWidth - 40) { chipLeft = 4; chipTop += 28 }
                tries++
              }
              chip.style.left = chipLeft + 'px'
              chip.style.top = chipTop + 'px'
              numLayer.appendChild(chip)
              painted++
            }
          }
        } catch (_) { /* 补画失败不影响跳转本身 */ }
        return painted
      }
      // 【第一百零八刀·2026-12-06】到站只补画"你点的那一条"（O(1)，毫秒级）。
      //   用户原话：「最多延迟0.5秒，最好是0.2或者0.3秒之间」。
      try { window.__dshapJumpPaint = renderMarkersJump } catch (_br108) { /* ignore */ }

      function renderMarkers(sync) {
        if (window.__dshapMark) window.__dshapMark('renderMarkers')
        if (partOff('render')) return // 第三十八刀·分块闸（归因用，dshap.offParts）
        if (typingQuiet()) return // 第八十二刀·输入优先闸（弹层重画最贵，打字时一律让路）
        if (!__dshapOwner()) return   // 被新实例顶替的旧实例：不再清建立标记层（2026-11-27）
        // 2026-10-16 本地升级（用户要求"滚动时标记别消失"）：只挖去输入区，
        // 不再挖会话头部 → 原文滚到标题栏下面时高亮/编号仍可见，不再整条消失。
        var holes = hostComposerRects()
        overlay.style.clipPath = holes.length > 0 ? clipWithHoles(holes) : 'none'
        // 编号层用同一条裁剪路径兜底：编号只允许出现在会话内容可视区里，
        // 绝不压在输入框或会话头部之上（定位逻辑已先让位/隐藏，这里是保险）。
        numLayer.style.clipPath = overlay.style.clipPath
        var sig = markersSignature(holes)

        if (sig !== markersSig || sync === true) {
          markersSig = sig
          // 2026-11-28 用户读数「到位置后显示他的时间延时稍有点久，前面你几乎做的同步的」：
          //   上面那套 90ms 合并是为了治「连点几轮就卡」，但它把**跳转落点**那一次也拖了 90ms。
          //   现在落点走 sync=true：当场清建（取消已排队的合并帧），滚动路径仍走合并。
          if (sync === true) {
            buildQueued = false
            overlay.textContent = ''
            numLayer.textContent = ''
            buildMarkers()
          } else {
            queueBuildMarkers()
          }
        }
        // 【2026-12-04】此处原为 noteFollowBaseline()（滚动跟手的基线校准）。
        //   跟随机制整块已删，留着这行调用会抛 ReferenceError 打断本次重画——已摘掉。
        // 2026-11-27 第四刀：每轮画完顺手落盘一次（persistRestored 内部按内容指纹去重，
        // 清单没变就不写；原来只有 registerRestoredItems 那一处调用，新加的批注永远轮不到它）。
        try { persistRestored() } catch (_) { /* ignore */ }
      }

      // ==== 2026-10-16 ③「重启后正文标记消失」的安全版修复（只加"登记恢复"这一件事）====
      // 原因：批注发送后条目只存在页面内存里（ui.quotes 被清空、localStorage 的待发送表也删了），
      //      但**批注块一直留在消息原文里** —— decorateAll 本来就会把每条消息的批注重新解析出来，
      //      以前那份数据只喂给鼠标悬停面板，正文标记（色块 + 编号）拿不到，所以一重启就空。
      // 这里只把恢复出来的那批登记一份、画标记时一起用；拿不到就退回 ui.quotes，行为同改前。
      var restoredItems = []
      // 【墓碑表 2026-12-07 用户原话「删除那个还是不行，点垃圾桶那个就是删除，还是做不到」】
      // 病根：删除只改内存/本桶，但条目有两条复活路 —— ①正文气泡标签被 registerRestoredItems 扫回
      //   ②盘上清单被 loadRestored 每轮回灌；而且这条原文常在多个对话正文里都存在（按原文匹配认领），
      //   所以"删了又出现"。修法：删过的原文记进本会话专属墓碑表，两条复活路一律跳过。
      //   键 dshap.tomb.<sid> —— 只认真 sid，绝不用 anon/unknown，别的对话不受影响。
      function tombKey() {
        try {
          var sid = readCurrentSessionId()
          if (sid !== '' && sid !== 'undefined' && sid !== 'null') return 'dshap.tomb.' + sid
        } catch (_) { /* ignore */ }
        return ''
      }
      function isTomb(txt) {
        try {
          var k = tombKey()
          if (k === '' || txt === undefined || txt === null || txt === '') return false
          var raw = localStorage.getItem(k)
          if (raw === null || raw === '' || raw === '[]') return false
          return raw.indexOf(JSON.stringify(String(txt))) >= 0
        } catch (_) { return false }
      }
      function addTomb(txt) {
        try {
          var k = tombKey()
          if (k === '' || txt === undefined || txt === null || txt === '') return
          var arr = []
          try { arr = JSON.parse(localStorage.getItem(k) || '[]') } catch (_) { arr = [] }
          if (!arr || !arr.length) arr = []
          var t2 = String(txt)
          for (var ti = 0; ti < arr.length; ti++) { if (arr[ti] === t2) return }
          arr.push(t2)
          if (arr.length > 400) arr = arr.slice(arr.length - 400)
          localStorage.setItem(k, JSON.stringify(arr))
        } catch (_) { /* ignore */ }
      }
      function markerListFor() {
        try {
          if (restoredItems.length === 0) {
            // 2026-10-16 ④ 重启兜底：万一 buildMarkers 先于 decorateAll 跑到（重启后正文标记会空），
            // 就地把已经贴好的用户气泡标签扫一遍，用它们自带的 __annotationItems 临时登记。
            // 选择器/取数方式与 collectAnnotations 第②段（1520-1540 行）完全一致：标签是
            // [data-annotation-bubble-tag]，条目挂在 tag.__annotationItems（不是宿主容器上）。
            // 不改任何状态结构、不新增存储；扫不到就照旧退回 ui.quotes（行为同改前）。
            try {
              var tags = document.querySelectorAll('[data-annotation-bubble-tag]')
              for (var ri = 0; ri < tags.length; ri++) {
                var its = tags[ri].__annotationItems
                if (its && its.length) {
                  // ⑩ 顺带把标签所在行传进去，让恢复出来的条目也有行锚点
                  var rowOfTag = null
                  try {
                    rowOfTag = tags[ri].closest('[data-chat-flow-kind], [data-time-hover-root]')
                  } catch (_) { rowOfTag = null }
                  registerRestoredItems(its, rowOfTag)
                }
              }
            } catch (_) { /* 忽略 */ }
          }
          // 2026-11-27：正文标签也扫不到（重启后最常见的形状）→ 回灌上次落盘的清单，
          // 锚点字段随条目一起回来，后面的 locateQuote 仍能命中；一条都不剩才退回 ui.quotes。
          // 2026-11-29 用户原话「重启不能消失」。旧条件要求 restoredItems 为空才读盘：重启后只要正文
          // 扫回 1 条（宿主先挂出最近几行就会这样），盘上其余几条永远不回灌 —— 正是「标了 5 项只剩 4 项」。
          // 现在每次都问盘上要，重复的由 loadRestored 内部按原文去重（L4704）挡掉，不会画两遍。
          if (loadRestored() > 0) { markersSig = null }
          // 2026-11-28 用户读数「会出两个数字」（截图红框「3 7」画在同一条原文上）：
          //   旧版直接 restoredItems.concat(ui.quotes)，同一条文字在两份列表里各有一份
          //   → 一条原文被画两次、编号还不同（一个取 restored 下标、一个取 concat 后下标），
          //   同时 buildMarkers 对重复条目各跑一次全页定位 = 白付一倍开销（就是那"延迟"）。
          //   现在按原文去重，**保留 restoredItems 里那份**（它带 seqKey/rowHead 锚点，定位更准），
          //   ui.quotes 里没出现过的（本轮新加的未发送批注）照旧追加，行为不变坏。
          if (restoredItems.length > 0) {
            var seenText = {}
            var merged = []
            for (var mi = 0; mi < restoredItems.length; mi++) {
              var mt = String((restoredItems[mi] && restoredItems[mi].text) || '')
              if (mt !== '') seenText[mt] = 1
              merged.push(restoredItems[mi])
            }
            var qs = ui.quotes || []
            for (var qi = 0; qi < qs.length; qi++) {
              var qt2 = String((qs[qi] && qs[qi].text) || '')
              if (qt2 !== '' && seenText[qt2] === 1) continue
              merged.push(qs[qi])
            }
            // 2026-11-29 目标#4 用户读数「这张图里面标注的序号又错了」（3 条显示 10/11/12）：
            //   这份列表带着已被隐藏/清空的旧条目，下标就数到它们身上。这里按"可见条目"重新连续编号，
            //   隐藏的不占号；正文色块与右侧列表都改读这个号，两边永远一致且从 1 开始。
            try {
              var hmapV = readMap(hideKey())
              var vno = 0
              for (var vi = 0; vi < merged.length; vi++) {
                var vt = String((merged[vi] && merged[vi].text) || '')
                // 2026-12-01 刀3（用户「建第一个标注应该是1，现在从2开始」）：空文字的幽灵旧条目
                //   以前会 ++vno 占掉 1 号，真第一条就成了 2。现在空文字与隐藏条目一样 visIdx=0 不占号。
                if (vt === '' || hmapV[keyOf(merged[vi])] === 1) { merged[vi].visIdx = 0; continue }
                vno++; merged[vi].visIdx = vno
              }
              // 【2026-12-07 用户读数「删完后没有消失」】上面只把隐藏条目标成 visIdx=0（不占号），
              //   但全文件 12 处 visIdx 全是拿来编号的，没有任何一处按它跳过绘制 ⇒ 色块与编号角标照画。
              //   这里直接从清单里剔掉（隐藏表 ∪ 墓碑表双保险，sid 拿不到时墓碑仍能挡），
              //   下游 buildMarkers / 大纲都拿不到它，删除才算真到底。
              merged = merged.filter(function (x) {
                if (!x || !(x.visIdx > 0)) return false
                try { if (isTomb(String(x.text || ''))) return false } catch (_) {}
                return true
              })
            } catch (_) { /* 拿不到隐藏表就不改编号 */ }
            return merged
          }
        } catch (_) { /* 退回下面 */ }
        try { return ui.quotes || [] } catch (_) { return [] }
      }
      function registerRestoredItems(items, rowEl) {
        try {
          if (!items || !items.length) return
          // 2026-10-17 ⑩：登记时顺手带上「行级锚点」（seqKey + rowHead，语义对齐 :789 的
          // rowHead 分支：rowHead = 该行 textContent 的原样前 24 字）。
          // 以前这里只登记文本，locateQuote 的四个锚点分支全被跳过 → 只能走全局扫描，
          // 而扫描的接受门槛在"没有上下文"时恒为假 → 这批条目一个标记也画不出来
          // （遥测实测：items=4、hl=0；对照 anchored 那份 hl=20）。带行锚点后走 :789。
          var rowKey = ''
          var rowHead = ''
          try {
            if (rowEl !== null && rowEl !== undefined) {
              rowKey = rowEl.getAttribute('data-chat-anchor-key')
                || rowEl.getAttribute('data-focus-anchor-key') || ''
              rowHead = String(rowEl.textContent || '').slice(0, 24)
            }
          } catch (_) { /* 拿不到就当没有锚点，行为同改前 */ }
          var block = []
          for (var i = 0; i < items.length; i++) {
            var it = items[i]
            if (!it || !it.text) continue
            var txt = String(it.text)
            if (txt === '') continue
            if (isTomb(txt)) continue   // 【墓碑表】本对话删过的原文，扫回来也不再显示
            // 方案A：这一批条目此刻就挂在 rowEl 里 → 顺手记下轮次号
            var rowTurn = -1
            try {
              var rt = rowEl
              while (rt !== null && rt !== undefined && rt !== document.body && !rt.hasAttribute('data-chat-turn')) rt = rt.parentElement
              if (rt !== null && rt !== undefined && rt !== document.body && rt.hasAttribute('data-chat-turn')) {
                var rtn = Number(rt.getAttribute('data-chat-turn'))
                if (isFinite(rtn) && rtn >= 0) rowTurn = rtn
              }
            } catch (_rt0) { rowTurn = -1 }
            var dup = false
            for (var j = 0; j < restoredItems.length; j++) { if (restoredItems[j].text === txt) { dup = true; break } }
            for (var k = 0; k < block.length; k++) { if (block[k].text === txt) { dup = true; break } }
            if (!dup) {
              // ⑩b：把「这条原文在该行里的字符偏移」也算出来 —— :793 的 rowHead 分支靠它精确定位
              var rowOff = -1
              try {
                var rowText0 = (rowEl !== null && rowEl !== undefined) ? String(rowEl.textContent || '') : ''
                var sp0 = allNormSpans(rowText0, txt)
                if (sp0 !== null && sp0.length > 0) rowOff = sp0[0].start
              } catch (_o) { rowOff = -1 }
              // C 方案：老条目没存快照 → 这一行恰好挂在页面上，就当场把整段原文补进条目
              var rowSnap = ''
              try {
                if (typeof it.snap === 'string' && it.snap !== '') rowSnap = it.snap
                else if (rowEl !== null && rowEl !== undefined) {
                  rowSnap = String(rowEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 4000)
                }
              } catch (_sn) { rowSnap = '' }
              block.push({
                id: 'R|' + txt, text: txt, note: String(it.note || ''), pending: false,
                seqKey: rowKey, rowHead: rowHead, textOffset: rowOff,
                turn: (typeof it.turn === 'number' && it.turn >= 0) ? it.turn : rowTurn,
                snap: rowSnap,
              })
            }
          }
          if (block.length > 0) {
            // decorateAll 从**最新**的消息往下扫，所以每批往前拼 → 最终顺序＝最老的在前（编号 1、2、3…）
            restoredItems = block.concat(restoredItems)
            persistRestored()        // 2026-11-27：顺手落盘，重启后回灌（见 markerListFor 的读回分支）
            markersSig = null        // 签名作废：下面立刻按新清单重画一次
            renderMarkers()
          }
        } catch (_) { /* 忽略 */ }
      }
      /* 2026-11-27 修「重启软件后，正文标注的色彩/标记不显示」第三刀：清单持久化。
       * 读数依据：自检面板 `高亮 0 · 编号 0 · 批注条 0` 对上遥测 `清单 4`；markerListFor()
       * （上面）只有两个来源——DOM 标签上挂的 __annotationItems 与运行时 ui.quotes，
       * **两份都是内存态**，重启即清零；全文 grep 持久键只有位置/色表/隐藏表/清空备份，
       * 没有一份批注清单 → 大纲靠重新扫正文能列出条目，正文标记却拿不到数据（一条也画不出）。
       * 这里新增一个按会话的清单键：登记成功就写盘（只留定位必需的 5 个字段 + 行锚点三件套，
       * 上限 200 条），markerListFor() 在两处来源都空时原样回灌——锚点仍在，locateQuote
       * 仍能按 rowHead/seqKey 命中，所以画得出色块与编号。写失败/读失败一律静默退回旧行为。 */
      function restoredStoreKey() {
         // 2026-11-28 用户原话「重启前我标了5项，现在只有4项，有些机制你没做好」。
         // 实测：改之前盘上全部 dshap.* 只有 7 把键，清单键 .items 一把都没有 ——
         // persistRestored() 从来没写成功过一次。原因就在这行：它调的 hideKey() 定义在
         // 另一个函数的作用域里，这里看不见它，一调就抛 ReferenceError，又被上层
         // catch(_) {} 静吞，于是「落盘」从未发生；重启后只能靠重扫气泡正文猜，
         // 5 条猜回 4 条。改成自己算键名（此函数内只用顶层的 readCurrentSessionId），
         // 拿不到会话 id 就退回全局键，保证无论如何都写得出去。实测这一刀后盘上出现
         // dshap.items.session-… 共 4 条 / 722 B。
         try {
           var sid = (typeof readCurrentSessionId === 'function') ? String(readCurrentSessionId() || '') : ''
           if (sid !== '' && sid !== 'undefined' && sid !== 'null') return 'dshap.items.' + sid
         } catch (_) { /* ignore */ }
         // 【隔离刀1 2026-12-07 用户「每一个对话对应每一个对话各自的标注」】
         // 旧版此处退到 sessionStorage.anonSid：同一标签页内切对话它不变 => A 对话无 sid 那拍写的
         // 批注被 B 对话读到同一把桶（截图读数：两桶内容重合＋列表全标「不在屏上」）。
         // 现在只认真 sid，拿不到返回空串，由 persistRestored/loadRestored 拒写拒读。
         // 代价（已报备）：无 sid 那一拍的批注不落盘，重启丢一条；宁可少存不可串家。
         return ''
       }
      function persistRestored() {
        try {
          // 【隔离刀1-b 2026-12-07】无真 sid ⇒ 不落盘（旧版会写进共享 anonSid 桶串给别的对话）
          if (restoredStoreKey() === '') {
            try { console.log('[隔离] 无sid拒绝写清单') } catch (_) {}
            return
          }
          // 【刀8 配套】切会话换身份后 1.2s 内拒写（那时页面上还是上一个对话的节点）
          if (window.__dshapNoPersist === true) {
            try { console.log('[串流闸] 切会话窗口内拒绝写清单') } catch (_) {}
            return
          }
          // 2026-11-27 第四刀（用户读数「重启后只有一条有效；清空后重加、不重启好用」）：
          // 根因＝这里以前只写 restoredItems。它仅由「扫正文标签 __annotationItems」或「回灌落盘」
          // 两条路填充，而**新加的批注进的是 ui.quotes**，一条不进这个数组 → 落盘的清单永远极少，
          // 盘上实测零把 .items 键（_probe_ls_keys.txt: items_hits=0），重启自然无东西可回灌。
          // 改成吃 markerListFor() ＝ restoredItems ∪ ui.quotes，正是页面上真实存在的那份清单。
          // 不叫 markerListFor()，直接拼两份内存态：那个函数在清单为空时会回头扫标签并
          // 触发 registerRestoredItems→renderMarkers，从落盘里再叫它等于给自己埋重入口。
          var src = (restoredItems || []).concat(ui.quotes || [])
          // 【#6·2026-12-25】写盘之前逐条盖上归属 sid：跨会话守卫（#4）与迁移（#7）都读这个字段。
          //   关闸：localStorage dshap.sidLock='off'
          try {
            if (String(localStorage.getItem('dshap.sidLock') || '') !== 'off') {
              var _sid6 = String(restoredStoreKey()).replace('dshap.items.', '')
              if (_sid6 !== '') {
                for (var _i6 = 0; _i6 < src.length; _i6++) {
                  try { if (src[_i6] && typeof src[_i6] === 'object' && src[_i6].sid !== _sid6) src[_i6].sid = _sid6 } catch (_) { /* ignore */ }
                }
              }
            }
          } catch (_sl6) { /* 盖不上照常落盘，不因此丢批注 */ }
          // 【第一百九十刀·用户原话「不是哪处收窄了呀，首先那个大纲视图就没有全部显示…我已经勾上全部显示，
          //   全部标注都没有显示全部标注啊」】盘上铁证（_bucket.py）：本对话桶 dshap.items.session-28f54b40…
          //   只有 1 条，且是唯一那条最短的「18.9万」；面板当场显示 7 条、自查行「本会话盘上=1条」。
          //   病根两条，都在下面这两段旧逻辑里：
          //     ① src 只吃 restoredItems ∪ ui.quotes，而面板列表(@L3441 collectAnnotations)还多吃一路
          //        **正文气泡上挂的 __annotationItems** ⇒ 那一路的条目从来没进过盘，重启/勾选都没它；
          //     ② 正文闸要求「去空格后 >8 字 且 能在已渲染正文里 indexOf 到原文」，长批注常带省略号／
          //        Markdown 渲染差异 ⇒ indexOf 必然落空 ⇒ 被当串流拦掉（越长的越存不下，正好对上读数）。
          //   改法＝把气泡那一路也收进 src，并同时建成"本页确实标着"白名单 _onScreenAnn；
          //   闸门对白名单放行（这些条目本来就在当前对话正文里挂着气泡，不是串流），防串流目标不变：
          //   既不在屏、正文里又找不到的外来条目，照旧一条都不写。
          var _onScreenAnn = {}
          try {
            var _bgTags = document.querySelectorAll('[data-annotation-bubble-tag]')
            for (var _bt = 0; _bt < _bgTags.length; _bt++) {
              var _bArr = _bgTags[_bt].__annotationItems
              if (!Array.isArray(_bArr)) continue
              for (var _bk = 0; _bk < _bArr.length; _bk++) {
                var _bit = _bArr[_bk]
                if (!_bit || !_bit.text) continue
                src.push(_bit)
                _onScreenAnn[String(_bit.text).replace(/\s+/g, '')] = 1
              }
            }
          } catch (_bge) { /* 扫不到气泡＝照旧只写内存那份 */ }
          // 【根治刀5 · 2026-12-08 leveldb 铁证】用户读数：「把『类人脑分层记忆』那份…」明确属于另一个
          //   对话，却在盘上躺在本对话桶 dshap.items.session-4cb83c76… 里 ⇒ 串流发生在**写入侧**：
          //   切对话那一拍 DOM/内存混进别对话的条目，这里按当前 sid 一落盘就把它"坐实"成本对话数据。
          //   闸＝原文必须能在**当前页面已渲染的消息行正文**里找到才允许写（选择器沿用全篇通用的
          //   [data-chat-flow-kind]，非新造）。正文总量 <400 字＝还没渲染出来，整闸停用（宁缺勿串
          //   ≠ 宁可误删：那种情况照旧放行，避免第一百一十七刀防的"半份快照盖盘"复发）。
          var _bodyGate = ''
          var _bodyGateOn = false
          try {
            var _bgRows = document.querySelectorAll('[data-chat-flow-kind]')
            for (var _bi = 0; _bi < _bgRows.length; _bi++) _bodyGate += (_bgRows[_bi].textContent || '')
            // 【第一百九十三刀·用户原话「B……这个版本里面所有有的错误都不能再出现，先让我拿到一个基本上可用的版本」】
      //   正文闸的出生时刻已用盘上对比钉死：bak-20261207-before-isolation＝0 处 → bak-20261208-0029-before-loc-m＝10 处，
      //   即 12-08 凌晨那一刀带进来的新东西。它的判据是「批注原文去空格 >8 字、且在**当前已渲染**的正文里 indexOf 找不到
      //   ⇒ 不许落盘」。长对话绝大多数正文根本没渲染（宿主虚拟滚动），于是你所有长批注都被挡在盘外，
      //   桶里只剩最短那条「18.9万」⇒ 勾「显示全部标注」能并回来的上限就那么多 ⇒ 「这又是一小段」。
      //   修法：**不删代码，只让总开关永不置真**——14 处引用与 _gateDrop 统计保持完整语法，不会退化成未定义变量（那才是新错误）。
      //   防串会话另有三道守卫在位（空 sid 拒写 / 切会话 1.2s 内拒写 / 半份清单守卫），不依赖这道闸。
      if (false && _bodyGate.length >= 400) { _bodyGateOn = true; _bodyGate = _bodyGate.replace(/\s+/g, '') }
          } catch (_) { _bodyGateOn = false }
          var _gateDrop = 0
          var out = []
          var seenTxt = {}
          for (var pi = 0; pi < src.length && out.length < 200; pi++) {
            var it0 = src[pi]
            if (!it0 || !it0.text) continue
            if (seenTxt[it0.text]) continue
            seenTxt[it0.text] = 1
            if (_bodyGateOn) {
              var _probe = String(it0.text).replace(/\s+/g, '')
              // 【第一百九十二刀·用户原话「你去看看之前我有备份的没有问题的这个程序」】
              //   实测对比（同目录 grep 计数）：正文闸 `_bodyGate` 在 good-20261202 / keep-v1.7.52 /
              //   bak-20261209-0530 三份备份里都是 **0 处**，只有当前文件有 12 处 ⇒ 这道闸是 12-09 之后
              //   才加的新东西，就是它把长批注全挡在盘外（>8 字＋整条 indexOf 命中才算数，
              //   引用文本带省略号／Markdown 渲染差异时必然落空），列表因此只剩一小段。
              //   这里按"退回以前行为"来放宽，但**不取消闸**：三级放行——
              //     ① 整条原文能在正文里找到；② 本页确实挂着这条的气泡（第一百九十刀白名单）；
              //     ③ 取原文前 40 字做前缀匹配（治截断/渲染差异）。
              //   三条都不中才拦＝外来对话的条目在本对话正文里连前 40 字都对不上，防串流目标保留。
              if (_probe.length > 8 && !_onScreenAnn[_probe]) {
                var _hit192 = _bodyGate.indexOf(_probe) >= 0
                if (!_hit192) {
                  var _pre192 = _probe.slice(0, 40)
                  if (_pre192.length >= 12) _hit192 = _bodyGate.indexOf(_pre192) >= 0
                }
                if (!_hit192) { _gateDrop++; continue }
              }
            }
            out.push({ id: String(it0.id || ('R|' + it0.text)), text: String(it0.text), note: String(it0.note || ''), seqKey: String(it0.seqKey || ''), rowHead: String(it0.rowHead || ''), turn: (typeof it0.turn === 'number' && it0.turn >= 0) ? it0.turn : -1, snap: String(it0.snap || ''), textOffset: typeof it0.textOffset === 'number' ? it0.textOffset : -1 })
          }
          // 【第一百八十五刀·用户原话「它应该是全部显示所有的，它应该是很长的一条」「这个做用就是让你知道这个对话里面多少条」】
          //   实测病链（本次读数：列表 6 条 vs 自查「本会话盘上=1条」）：
          //     刀5 正文闸把**不在当前已渲染视图**里的条目挡在 out 外（_gateDrop++）；
          //     刀9(根治刀9) 又因"闸拦过东西＋正文≥2000字"判定 _washAllowed ⇒ 跳过刀117 的防半份守卫；
          //     @L10373 setItem 整把覆盖 ⇒ **盘上历史条目被"看不见"当成"该删"永久抹掉**，越用越短。
          //   改法＝落盘前先把盘上本桶旧清单并回来（按原文去重，只增不减）：
          //     · 刀5 的防串流目标**完全保留**——新条目照样要过正文闸才进得来；
          //     · 但已入库的旧条目不再因为"这一屏没渲染到"而被删（用户规矩：没让去除的不许去除）。
          //   上限从 200 放宽到 400（并集后会变长），仍是硬闸，防爆 localStorage。
          try {
            var _uRaw185 = localStorage.getItem(restoredStoreKey())
            if (_uRaw185 !== null && _uRaw185 !== '' && _uRaw185 !== '[]') {
              var _uOld185 = JSON.parse(_uRaw185)
              if (Array.isArray(_uOld185)) {
                for (var _ui185 = 0; _ui185 < _uOld185.length && out.length < 400; _ui185++) {
                  var _oit185 = _uOld185[_ui185]
                  if (!_oit185 || !_oit185.text) continue
                  var _otxt185 = String(_oit185.text)
                  if (seenTxt[_otxt185]) continue
                  seenTxt[_otxt185] = 1
                  out.push(_oit185)
                }
              }
            }
          } catch (_u185e) { /* 读盘失败＝照旧只写内存这份，不挡正常落盘 */ }
          var payload = JSON.stringify(out)
          try { if (_gateDrop > 0) console.log('[串流闸] 拦下 ' + _gateDrop + ' 条正文里找不到的条目，未写入本对话桶') } catch (_) { /* ignore */ }
          // 【第一百一十七刀·B 2026-12-06】防半份快照盖掉盘上清单：切会话那一拍 restoredItems 被清空、
          //   DOM 还没装饰完，这份内存快照可能是空的或只剩几条 ⇒ 旧版直接盖盘＝「切回来之前标好的没了」。
          //   判据：新份为 0 而盘上有货 ⇒ 拒写；缩水到不足盘上三分之一 ⇒ 拒写（典型半份）。
          //   小幅增删（正常删单条/隐藏）照写不受影响；用户显式清空走的是自己 setItem('[]')，不经这里。
          try {
            // 【根治刀9 · 2026-12-08｜04:2x 重贴：本刀曾被另一对话 Agent 的旧底稿覆盖掉一次】
            //   刀5 与第一百一十七刀在打架：闸拦掉脏条目后 out 变小，这条"防半份盖写"守卫
            //   就把清洗结果判成半份 **拒写** ⇒ 盘上脏数据永远洗不掉（实测：盘上 8 条／闸只剩 1 条）。
            //   改法＝闸确实拦下过东西、且正文已加载够多(≥2000字)时，跳过本守卫放行写入。
            var _washAllowed = (_bodyGateOn && _gateDrop > 0 && _bodyGate.length >= 2000)
            var _oldRaw117 = localStorage.getItem(restoredStoreKey())
            var _oldN117 = 0
            if (_oldRaw117 !== null && _oldRaw117 !== '' && _oldRaw117 !== '[]') {
              var _oldArr117 = JSON.parse(_oldRaw117)
              if (Array.isArray(_oldArr117)) _oldN117 = _oldArr117.length
            }
            if (!_washAllowed && _oldN117 > 0 && (out.length === 0 || out.length * 3 < _oldN117)) {
              console.log('[annotation] 拒写半份清单：内存 ' + out.length + ' 条 / 盘上 ' + _oldN117 + ' 条')
              return
            }
            try { if (_washAllowed && _oldN117 > out.length) console.log('[串流闸] 清洗落盘：' + _oldN117 + ' → ' + out.length + ' 条') } catch (_) { /* ignore */ }
          } catch (_) { /* 读盘失败不挡正常落盘 */ }
          if (persistRestored._sig === payload) return
          persistRestored._sig = payload
            annSetLS(restoredStoreKey(), payload)
          try { dshapStoreInvalidate() } catch (_inv1) { /* ignore */ }
          // 刚写的这份就是内存里的这份：把当前键标成"已回灌"，省掉后续每轮的读盘+parse
          try { loadRestored._loadedKey = restoredStoreKey() } catch (_) { /* ignore */ }
        } catch (_) { /* ignore */ }
      }
      // 2026-11-28 用户原话「像某种清空的机制，应该要做一下」：
      //   每个会话都会留下 pending / hidden / items / cleared 四把键，过去只增不减。
      //   这里记一份"最近用过哪些会话"的索引，超过 40 个就把最久没用的那批键删掉。
      //   当前会话永远保留；删的是盘上残留，不影响正在看的这份。
      var SESSION_INDEX_KEY = 'dshap.sessionIndex'
      var SESSION_KEEP = 40
      function touchSessionIndex(sid) {
        try {
          if (sid === undefined || sid === null || sid === '') return
          var idx = {}
          try { idx = JSON.parse(localStorage.getItem(SESSION_INDEX_KEY) || '{}') } catch (_) { idx = {} }
          if (!idx || typeof idx !== 'object') idx = {}
          idx[String(sid)] = Date.now()
          localStorage.setItem(SESSION_INDEX_KEY, JSON.stringify(idx))
        } catch (_) { /* ignore */ }
      }
      function pruneStaleSessions() {
        try {
          var idx = {}
          try { idx = JSON.parse(localStorage.getItem(SESSION_INDEX_KEY) || '{}') } catch (_) { return }
          if (!idx || typeof idx !== 'object') return
          var cur = ''
          try { cur = String(readCurrentSessionId() || '') } catch (_) { cur = '' }
          var ids = Object.keys(idx)
          // 2026-12-03「切几轮就卡」对症刀（用户拍板「按字节预算删孤儿 textIdx」）：
          //   文本索引每会话一把、单把最大 4MB，旧清理只在会话数>40 时才动手 ⇒ 十几把就卡也永不触发。
          //   这里按总字节封顶，超了就按「最后使用时间」从旧到新删；不在索引里的当最旧；当前会话永不碰。
          //   必须放在下面那句 return 之前，否则照样进不去。批注本身不丢，重开老会话时索引会重建一次。
          var TEXTIDX_PREFIX = 'dshap.textIdx.'
          var TEXTIDX_BYTE_CAP = 24 * 1024 * 1024
          try {
            var tIdx = []
            var total = 0
            for (var k = 0; k < localStorage.length; k++) {
              var lk = localStorage.key(k)
              if (!lk || lk.indexOf(TEXTIDX_PREFIX) !== 0) continue
              var tsid = lk.slice(TEXTIDX_PREFIX.length)
              var tsz = 0
              try { tsz = String(localStorage.getItem(lk) || '').length } catch (_) { tsz = 0 }
              total += tsz
              tIdx.push({ sid: tsid, key: lk, sz: tsz, at: (idx[tsid] || 0) })
            }
            if (total > TEXTIDX_BYTE_CAP && tIdx.length > 1) {
              tIdx.sort(function (a, b) { return a.at - b.at })
              var freed = 0
              for (var ti = 0; ti < tIdx.length && total > TEXTIDX_BYTE_CAP; ti++) {
                if (tIdx[ti].sid === cur) continue
                try { localStorage.removeItem(tIdx[ti].key); total -= tIdx[ti].sz; freed++ } catch (_) { /* ignore */ }
              }
              if (freed > 0) console.log('[annotation] 文本索引超字节预算，按最久没用删掉 ' + freed + ' 把（剩 ' + Math.round(total / 1048576) + ' MB / 上限 24 MB）')
            }
          } catch (_) { /* ignore */ }
          if (ids.length <= SESSION_KEEP) return
          ids.sort(function (a, b) { return (idx[b] || 0) - (idx[a] || 0) })
          var doomed = ids.slice(SESSION_KEEP)
          var removed = 0
          for (var i = 0; i < doomed.length; i++) {
            var sid = doomed[i]
            if (sid === cur) continue
            var enc = encodeURIComponent(sid)
            var cands = [
              PENDING_STORAGE_PREFIX + enc,
              HIDE_KEY + '.' + sid,
              HIDE_KEY + '.' + sid + '.items',
              HIDE_KEY + '.' + sid + '.cleared',
              // 2026-12-03「切几轮就卡」真凶：文本索引每会话一个、单键最大 4MB，旧清单漏了它 ⇒ 永久堆积。
              //   写入端是 'dshap.textIdx.' + sid（裸 id，未 encodeURIComponent），这里必须同样用裸 sid 才删得掉。
              'dshap.textIdx.' + sid
            ]
            for (var j = 0; j < cands.length; j++) { try { localStorage.removeItem(cands[j]); removed++ } catch (_) { /* ignore */ } }
            delete idx[sid]
          }
          localStorage.setItem(SESSION_INDEX_KEY, JSON.stringify(idx))
          if (removed > 0) console.log('[annotation] 清理久未使用的会话残留键：', removed, '把（保留最近', SESSION_KEEP, '个会话）')
        } catch (_) { /* ignore */ }
      }
      function loadRestored() {
        try {
          // 每次装载：给当前会话盖个"用过了"的戳，稍后据此清理最久没用的会话残留
          touchSessionIndex(readCurrentSessionId())
          // 2026-11-29：markerListFor 现在每轮画标记都会走到这里，防抖掉，否则一轮堆几十个清理定时器。
          if (typeof setTimeout === 'function' && !loadRestored._pruneQueued) {
                    loadRestored._pruneQueued = true
                    setTimeout(function () { loadRestored._pruneQueued = false; pruneStaleSessions() }, 12000)
                  }
        } catch (_) { /* ignore */ }
        try {
          // 2026-11-29 用户读数「点批注条目时卡，这回还不显示」：上一刀把回灌条件放开成"每轮都要"，
          // 于是每次点击都 读盘+JSON.parse+全量并入，buildMarkers 再对每条（含正文已不存在的 offscreen）
          // 各跑一次全文档 locateQuote = 越点越卡、真正该画的反被挤掉。语义应为：同一份盘上清单只回灌一次。
          var rk = restoredStoreKey()
          if (rk === '') {
            try { console.log('[隔离] 无sid拒绝读清单') } catch (_) {}
            return 0
          }
          if (loadRestored._loadedKey === rk) return 0
          loadRestored._loadedKey = rk
          var rawR = localStorage.getItem(rk) || '[]'
          // 【隔离刀1-b 2026-12-07】此处原有「第一百一十七刀·A」搬回逻辑：本会话清单为空时
          // 主动去 anonSid / .unknown 桶把内容搬进当前会话名下并删源。这正是 A 的批注被永久
          // 坐实到 B 对话的传送带 —— 整段删除，跨桶一律不搬。
          var arr = JSON.parse(rawR || '[]')
          if (!arr || !arr.length) return 0
          var n = 0
          for (var li = 0; li < arr.length; li++) {
            var q0 = arr[li]
            if (!q0 || !q0.text) continue
            if (isTomb(q0.text)) continue   // 【墓碑表】本对话删过的原文，盘上有也不回灌
            var seen = false
            for (var lj = 0; lj < restoredItems.length; lj++) { if (restoredItems[lj].text === q0.text) { seen = true; break } }
            if (seen) continue
            restoredItems.push({ id: String(q0.id || ('R|' + q0.text)), text: String(q0.text), note: String(q0.note || ''), pending: false, seqKey: String(q0.seqKey || ''), rowHead: String(q0.rowHead || ''), turn: (typeof q0.turn === 'number' && q0.turn >= 0) ? q0.turn : -1, snap: String(q0.snap || ''), textOffset: typeof q0.textOffset === 'number' ? q0.textOffset : -1 })
            n++
          }
          return n
        } catch (_) { return 0 }
      }
      // ===== 2026-12-03 新思路（用户原话「Obsidian用的是IntersectionObserver」）=====
      //   实测盘上 _ref\sidebar-highlights：IntersectionObserver 命中 0，而 sidebar-view.ts
      //   里 scroll 命中 123 / viewport 5 —— 它快的真正原因不是"扫得快"，是**从不在打开时处理全文**：
      //   列表读已存数据（秒开），正文只处理当前可见区，滚动时增量补。
      //   我们此前所有刀都在优化"一次扫完 4476 行"，方向本身就错了。这里改成可见区优先：
      //   · 每条批注先按身份证（seqKey→行元素）问一句"它所在行在视口附近吗"，不在就本拍跳过；
      //   · 滚进视口由 IntersectionObserver 触发 queueBuildMarkers() 增量补画。
      //   拿不到 seqKey / 找不到行的，一律**不拦截**（走老路），保证不比改前差。
      var VIEW_MARGIN = 2
      var VIEW_SKIP = 0
      function rowNearViewport(el) {
        try {
          if (!el || !el.isConnected) return true
          var r = el.getBoundingClientRect()
          var vh = window.innerHeight || document.documentElement.clientHeight || 800
          return r.bottom > -vh * VIEW_MARGIN && r.top < vh * (1 + VIEW_MARGIN)
        } catch (_) { return true }
      }
      function itemRowEl(q) {
        try {
          var k = String((q && q.seqKey) || '')
          if (k.length < 4) return null
          var esc = (window.CSS && CSS.escape) ? CSS.escape(k) : k.replace(/["\\]/g, '\\$&')
          var _hit0 = document.querySelector('[data-chat-anchor-key="' + esc + '"]')
            || document.querySelector('[data-focus-anchor-key="' + esc + '"]')
          if (_hit0 !== null) return _hit0
          // 【第一百零九刀·2026-12-06 治「到第 10 条标注开始卡」】
          //   读数：slowTicks 每拍 ms=134~141、worst=126~145ms#6/#7/#9/#11…#16、skip=0。
          //   skip=0 说明上面那道「视口外的条目先不定位」从没生效 —— 因为这里按整串 seqKey
          //   精确匹配 data-chat-anchor-key 永远是 null，于是每条都放行去全页扫 3399 行。
          //   宿主节点 key 形如 'assistant-step262:13'，正是 seqKey 的后半段 ⇒ 用包含匹配再探一次。
          //   探到就能让视口裁剪真正起作用：看不见的条目不花定位成本，滚过去时 IO 会补拍。
          var _m0 = String(k).match(/(assistant-step\d+:\d+)/)
          if (_m0 !== null) {
            var _p0 = _m0[1]
            var _sel0 = ['data-chat-node-key', 'data-chat-anchor-key', 'data-chat-flow-key']
            for (var _i0 = 0; _i0 < _sel0.length; _i0++) {
              var _e0 = null
              try { _e0 = document.querySelector('[' + _sel0[_i0] + '*="' + _p0 + '"]') } catch (_q0) { _e0 = null }
              if (_e0 !== null && _e0.isConnected) return _e0
            }
          }
          return null
        } catch (_) { return null }
      }
      var IO_SEEN = typeof WeakSet === 'function' ? new WeakSet() : null
      function observeRowsForMarkers() {
        try {
          if (typeof IntersectionObserver !== 'function') return
          if (!observeRowsForMarkers._io) {
            observeRowsForMarkers._io = new IntersectionObserver(function (es) {
              var any = false
              for (var z = 0; z < es.length; z++) { if (es[z].isIntersecting) { any = true; break } }
              if (any) { try { queueBuildMarkers() } catch (_q) { /* ignore */ } }
            }, { rootMargin: '150% 0px' })
          }
          var rs = assistantRows()
          for (var z2 = 0; z2 < rs.length; z2++) {
            var el = rs[z2]
            if (IO_SEEN && IO_SEEN.has(el)) continue
            try { observeRowsForMarkers._io.observe(el); if (IO_SEEN) IO_SEEN.add(el) } catch (_) { /* ignore */ }
          }
        } catch (_) { /* IO 不可用＝退回全量老路 */ }
      }
      // 【第六十三刀·2026-12-06】用户原话「直接按那个跳转过去的方法，一点点打开，不要按什么一口气打开」。
      //   原来单拍预算 150ms：超了就 break 再退避重排 ⇒ 每一拍仍把主线程连压 150ms，叠上 badgeTick(70ms)
      //   等其它拍，输入框长期只剩极短空档＝"打不了字"。现在把单拍预算压到一帧（默认 12ms）：
      //   拍与拍之间本来就有 90ms 合并间隔与退避 ⇒ 打字与补画真正交替；标注慢几十~几百毫秒补齐（用户已接受）。
      //   可调：localStorage dshap.mbuild='30' 改预算（1~200）；'0' 恢复旧的 150ms。
      function mBuildBudget() {
        var v = -1
        try { v = parseInt(localStorage.getItem('dshap.mbuild'), 10) } catch (_) { v = -1 }
        if (v === 0) return 150
        if (v > 0 && v <= 200) return v
        // 【第一百五十一刀】用户原话【原文里面的标记显示偏慢】。第六十三刀把单拍预算压到 12ms 是为了【能打字】，
        //   代价就是补齐慢（每条只给 12ms，二十几条要排好几拍）。这里不全局放宽——全局放宽＝打字又卡——
        //   而是只在「手停下、不在翻页途中」时放开：距最近一次滚动/翻页 >800ms 认定没在打字，这一拍给 40ms；
        //   一滚动或一翻页立刻退回 12ms。可用 dshap.mbuild 覆盖本判断。
        try {
          var _idle = Math.max(window.__dshAnnScrollAt || 0, window.__dshAnnPagingAt || 0)
          if ((Date.now() - _idle) > 800) return 40
        } catch (_) { /* ignore */ }
        return 12
      }
      function buildMarkers() {
        var _bm0 = Date.now()
        // 2026-12-03 卡顿这一刀：本拍开「行文本按拍缓存」，拍尾关掉并留读数。
        //   extra 里带 items（批注条数）/ pulls（本拍真拉了几行）/ hits（省掉几次重复拉平）——
        //   以前账本只有 ms+rows，看不出「条数×行数」这笔账，现在慢一拍就能直接对上。
        ROWTXT.on = true; ROWTXT.hits = 0; ROWTXT.pulls = 0; ROWTXT.items = -1
        VIEW_SKIP = 0
        try { observeRowsForMarkers() } catch (_) { /* ignore */ }
        try { buildMarkersCore() } finally {
          try {
            ROWTXT.on = false
            try { window.__dshapRowTxt = { items: ROWTXT.items, pulls: ROWTXT.pulls, hits: ROWTXT.hits, skipped: VIEW_SKIP } } catch (_) { /* ignore */ }
            if (window.__dshTickCost) {
              var _sg = buildMarkersCore._seg || {}
              window.__dshTickCost('buildMarkers', Date.now() - _bm0, 'items=' + ROWTXT.items + ' pulls=' + ROWTXT.pulls + ' hits=' + ROWTXT.hits + ' skip=' + VIEW_SKIP
                + ' list=' + (_sg.list || 0) + ' loop=' + (_sg.loop || 0) + ' qr=' + (_sg.qr || 0) + ' n=' + (_sg.n || 0)
                + ' abort=' + (buildMarkersCore._abort || 0) + ' tool=' + (_sg.tool || 0)
                + ' ink=' + (_sg.ink || 0) + ' inkFail=' + (_sg.inkFail || 0) + ' noRange=' + (_sg.nr || 0)
                + ' worst=' + (buildMarkersCore._worst || 0) + 'ms#' + (buildMarkersCore._worstAt === undefined ? '-' : buildMarkersCore._worstAt)
                + ' miss=[' + ((buildMarkersCore._missIdx110 || []).join(',')) + ']'
                + ' near=' + (buildMarkersCore._near110 === undefined ? '-' : buildMarkersCore._near110)
                + '/' + (buildMarkersCore._far110 === undefined ? '-' : buildMarkersCore._far110))
            }
          } catch (_) { /* ignore */ }
          ROWTXT.on = false
        }
      }
      function buildMarkersCore() {
        // 【拍打点刀 2026-12-08·纯只读探针】记录每一拍的进入时刻与本拍起点，用来区分
        //   「每拍只肯干 12ms」与「拍与拍之间空等」两种病。不改任何控制流、不提前 return。
        try {
          var _tk = window.__dshapTickAt || (window.__dshapTickAt = [])
          _tk.push({ at: Date.now(), n: (window.__dshapLocStat && window.__dshapLocStat.hit) || 0 })
          if (_tk.length > 400) _tk.shift()
        } catch (_) { /* ignore */ }
        if (window.__dshapMark) window.__dshapMark('buildMarkersCore')
        if (window.__dshapFused && window.__dshapFused()) return 0 // 第三十六刀·熔断：界面被别的东西占死时不抢拍
        if (partOff('markers')) return 0 // 第三十八刀·分块闸（归因用，dshap.offParts）
        // 【根治刀6 · 2026-12-08 用户读数「还会出现闪烁的情况」】刀1 是无条件**每帧**注销，
        //   而重画受预算限制（每条 12ms／闲时 40ms，@L9785）二十几条要排好几拍 ⇒
        //   注销掉到画回来之间那几拍屏幕上没有颜色 ＝ 用户看到的闪烁。
        //   改法＝清单指纹不变就不注销（注销块移到下方 markerList 取到之后，复用不重复扫描）：
        //   只有条数或内容真变了（删除/新增/清空/改文本）那一拍才整批注销重建。
        //   平时每帧不碰注册表 ⇒ 不闪；删除那一拍仍清一次 ⇒ 色块残留照样治。
        // 2026-12-03 分段打表（用户读数「items=5 却要 5930ms，且 pulls=0」＝逐行扫描根本没跑，
        //   我前三刀的落点全错）：这里把本拍拆成 list（取清单）/ loc（循环内定位）/ 其余（画块上色），
        //   随 extra 一起进慢拍账本 → 下次页脚直接念出那 5.9 秒属于哪一段。纯计时，不改任何行为。
        var _segA = Date.now(); var LIST_MS = 0; var LOC_MS = 0; var LOC_N = 0
        var markerList = markerListFor()
        LIST_MS = Date.now() - _segA
        // 【刀6 落点】清单已取到，就地算指纹；不变就不注销注册表（治闪烁），变了才整批注销。
        try {
          var _fp = String(markerList.length)
          for (var _fi = 0; _fi < markerList.length && _fi < 60; _fi++) {
            _fp += '|' + String((markerList[_fi] && markerList[_fi].text) || '').length
          }
          // 【僵尸号抽查刀 2026-12-08】用户原话「切回来…位置都已经缓冲完了，但你到那个地方却是空的，
          //   没有渲染出之前标注的地方」。上面那道指纹只比 **条数＋每条文本长度**，看不到 DOM 身份：
          //   切回同一个对话时清单文字一模一样 ⇒ 指纹不变 ⇒ 注册表按刀6 故意不注销，可页面是宿主**新挂**
          //   的节点，旧高亮 Range 的 startContainer 早已 isConnected=false（本文件 :1216 注释早就点过这个
          //   病灶）⇒ CSS.highlights 里挂的全是僵尸号，浏览器什么颜色都画不出来，而且只要不改/删任何一条
          //   批注就永远不自愈（＝用户说的"有时候又好了"＝他随手删了一条，指纹才变）。
          //   做法＝指纹相同时再抽查注册表**第一个** dshap-q 号的 Range 是否还挂在活节点上（O(1)），
          //   死了就把 _hlFp 清空，强制走下面既有的整批注销重建。带 3 秒节流，防"重建后仍未定位成功"来回闪。
          try {
            if (buildMarkersCore._hlFp === _fp && window.CSS && CSS.highlights) {
              if (!(buildMarkersCore._hlForceAt > Date.now())) {
                var _zk = null, _zit = CSS.highlights.keys()
                for (var _zi = _zit.next(); !_zi.done; _zi = _zit.next()) {
                  if (String(_zi.value).indexOf('dshap-q') === 0) { _zk = _zi.value; break }
                }
                if (_zk !== null) {
                  var _zset = CSS.highlights.get(_zk)
                  var _zr = (_zset && _zset.size) ? _zset.values().next().value : null
                  if (_zr && (_zr.startContainer == null || _zr.startContainer.isConnected === false)) {
                    buildMarkersCore._hlForceAt = Date.now() + 3000
                    buildMarkersCore._hlFp = ''
                    try { console.log('[空窗自愈] 注册表抽查到失效 Range ⇒ 强制重建高亮') } catch (_) { /* ignore */ }
                  }
                }
              }
            }
          } catch (_) { /* ignore */ }
          if (buildMarkersCore._hlFp !== _fp) {
            buildMarkersCore._hlFp = _fp
            if (window.CSS && CSS.highlights) {
              var _staleNames = []
              var _hlIt = CSS.highlights.keys()
              for (var _hi = _hlIt.next(); !_hi.done; _hi = _hlIt.next()) {
                var _hn0 = String(_hi.value)
                if (_hn0.indexOf('dshap-q') === 0) _staleNames.push(_hn0)
              }
              for (var _sj = 0; _sj < _staleNames.length; _sj++) CSS.highlights.delete(_staleNames[_sj])
            }
          }
        } catch (_) { /* ignore */ }
        try { ROWTXT.items = markerList.length } catch (_) { /* ignore */ }
        // 【2026-12-04 落盘诊断】我让你连敲了五轮控制台，违规，改法＝把关键数写进 localStorage，
        //   以后你只读一次(dshap.diag.last)就能定案。这里记「清单到底读到几条、sid 是什么」：
        //   读到 0 条 ⇒ 病在取清单；读到 >0 而屏幕空 ⇒ 病在画的那段。
        // 【sid 单一来源刀·2026-12-10】readCurrentSessionId() 是本插件**唯一实测能拿到 sid 的那套**
        //   （走宿主 store），但它是内层闭包私有 ⇒ 全文缓存那边取不到。这里把它挂到 window，
        //   供 __dshapTextCache.curSid() 优先读；首拍若还没值，那边 sidWatch 每 2 秒会再认一次并补回灌。
        try { var _sidOut = readCurrentSessionId(); if (_sidOut) window.__dshapSid = String(_sidOut) } catch (_) { /* ignore */ }
        try {
          localStorage.setItem('dshap.diag.last', JSON.stringify({
            t: Date.now(), sid: String(readCurrentSessionId() || ''), listLen: markerList.length,
            storeLen: (function () { try { var a = JSON.parse(localStorage.getItem('dshap.items.' + readCurrentSessionId()) || '[]'); return a.length } catch (_e) { return -1 } })()
          }))
        } catch (_) { /* ignore */ }
        if (markerList.length === 0) {
          // 【2026-12-04 补上一刀留下的洞】原先这里直接 return ⇒ 批注全删光后清扫轮不到执行，
          //   屏幕上的标号会全部残留(你截图里那种"多出一个标"的极端情形)。没批注就该没号，当场清干净。
          try { numLayer.textContent = '' } catch (_) { /* ignore */ }
          return
        }
        var placed = []
        // 【2026-12-04 用户截图「多出一个标」】主链此前**从不查重也不清空**(全文件仅 L6716/L6909
        //   清空，都在已关掉的旧链里) ⇒ 每重画一次就多攒一批号。又因本循环有 150ms 预算会中途
        //   break(:7332)，不能整层清空(会把这轮没拍到的清光)。改法＝记下本轮真画出的编号，
        //   循环后只删"不在本轮集合里"的旧 chip：既去重复，也不误伤待补拍的。
        // 【第十九刀·2026-12-04 续扫刀】keep 表改成**跨轮累积**（配合下面的断点续扫）：
        //   从第 N 条接着扫时，前面那些条本轮没画，若 keep 表每拍清零，末尾的幂等清扫会把它们
        //   已经画好的标号删掉。所以这张表挂在 buildMarkersCore 上跨轮保留；只有「批注条数变了」
        //   时才清空重建（那才是真需要重扫的时刻）。
        var _chipKeep = buildMarkersCore._chipKeep || (buildMarkersCore._chipKeep = {})
        var _segB = Date.now(); var LOOP_MS = 0; var QR_MS = 0; var TOOL_SKIP = 0; var INLINE_OK = 0; var INLINE_FAIL = 0; var NO_RANGE = 0; var SKIP_VIEW = 0, SKIP_BLOCK = 0, CHIP_OK = 0, NO_ANCHOR = 0, REACH_RECT = 0
        // 【第一百一十刀·读数】本拍「连位置都没找到」的条目编号，写进 x 串 miss=[…]，
        //   让用户一眼分清"压根没画"和"画了但没标号"。
        try { buildMarkersCore._missIdx110 = [] } catch (_) { /* ignore */ }
        // 2026-12-02 B 优化（用户原话「整个过程操作都会延迟个一两秒」）：本循环对**每条**批注各跑一次
        //   locateQuote 全页定位；而选字/滚动/合并帧会反复重建 → O(条数×全页) 就是那一两秒。
        //   这里按「原文+行锚」缓存定位结果：命中且 range 仍在页面上就跳过全页扫描，DOM 变了(isConnected=false)自动失效重扫。
        var _locCache = buildMarkers._locCache || (buildMarkers._locCache = {})
        // 【2026-12-04 卡顿第四刀·画循环半边（用户原话「还是卡，我就要这个秒到的感觉」「去找是哪一段导致的卡」）】
        //   读数：[annotation] 本拍超 150ms 预算，第 11/13 条起本轮放弃 → 等滚动补拍；同屏 [跳转] 条目#7
        //   a=k=14:assistant-step236:4 命中=false ⇒ 有几条批注的原文行压根没挂在页上（宿主是滑动窗口）。
        //   这些"找不到"的每条都要吃满自己那 25ms 定位预算才认输，十来条正好凑满 150ms；而放弃分支
        //   立刻 queueBuildMarkers() 重排 ⇒ 每次滚动/变动再烧一轮＝「先秒到、点点就卡到动不了」。
        //   改法＝只对「锚点行不在页上」的条目记一次失败；本机行数没变（＝没翻进新行）之前不再重找，
        //   行数一变当场作废＝翻页进来马上能画。锚点行在页上的条目一律照旧（那条路本来就便宜）。
        //   只动画循环；点跳转走 locateQuote 直路，一个字没改＝手动跳转不受影响。
        var _missBack = buildMarkers._missBack || (buildMarkers._missBack = {})
        var _tickRows = -1
        try { _tickRows = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) { /* ignore */ }
        // ===== 【第十九刀·2026-12-04 续扫刀（用户原话「卡还是卡」＋图 pic-1205-0029）】=====
        //   读数：控制台连着几十行「本拍超 150ms 预算，第 11/19 条起本轮放弃 ｜本拍最贵条目 #9=47ms／#10=50ms」
        //   ⇒ 最贵的单条只有 47~53ms，150ms **不是哪一条吃掉的**，而是每拍都从第 0 条重扫、前 10 条反复付费
        //      ＝常驻空转（你说的「多出没有用的程序在跑」）。
        //   改法＝记下放弃位置，下一拍从那一条**接着扫**；行数变了(翻进新行)或批注条数变了 → 归零全量重扫，
        //         画满一圈也归零。所以翻页、增删批注照样立刻全画，一条功能没删。
        var _startAt = 0
        try {
          if (buildMarkersCore._mlLen !== markerList.length) {
            buildMarkersCore._mlLen = markerList.length
            buildMarkersCore._resumeAt = 0
            for (var _ck0 in _chipKeep) { delete _chipKeep[_ck0] }
          } else if (buildMarkersCore._resumeRows === _tickRows && buildMarkersCore._resumeAt > 0) {
            _startAt = buildMarkersCore._resumeAt
          }
        } catch (_) { _startAt = 0 }
        if (!(_startAt > 0) || _startAt >= markerList.length) _startAt = 0
        // 【第一百一十刀·2026-12-06 用户原话「两个点差的太远的时候，先把离视口最近的那条先画出来，
        //   别按标注顺序一条条排队，距离远的再补拍」】
        //   读数：slowTicks worst=224ms#24 / 239ms#23 / 227ms#23 —— 最贵的条目恰好排在 23、24 位，
        //   每拍从第 0 条顺序扫，扫到它们时预算早用光（abort 每拍 +1）⇒ 永远轮不到＝「各别半天找不到」。
        //   现在按「行中心与视口中心距离」升序处理：近的先画，远的后补，连行都认不出的排最后。
        //   排序算不出就保持原顺序（任何异常都不影响功能）。
        try {
          var _vh110 = window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 800
          var _mid110 = _vh110 / 2
          var _dist110 = []
          for (var _di110 = 0; _di110 < markerList.length; _di110++) {
            var _dv110 = 1e9
            try {
              var _de110 = itemRowEl(markerList[_di110])
              if (_de110 !== null && _de110.isConnected) {
                var _dr110 = _de110.getBoundingClientRect()
                _dv110 = Math.abs((_dr110.top + _dr110.height / 2) - _mid110)
              }
            } catch (_de110e) { _dv110 = 1e9 }
            _dist110.push(_dv110)
          }
          var _ord110 = []
          for (var _oi110 = 0; _oi110 < markerList.length; _oi110++) _ord110.push(_oi110)
          _ord110.sort(function (_a110, _b110) { return _dist110[_a110] - _dist110[_b110] })
          var _sorted110 = []
          for (var _si110 = 0; _si110 < _ord110.length; _si110++) _sorted110.push(markerList[_ord110[_si110]])
          // 【第一百一十五刀·2026-12-06 用户原话「怎么全是1 了？？？？？？」】
          //   病根：上面按「离视口远近」重排了 markerList，而编号那句还是 i+1（排序后的位次），
          //   于是每一条拿到的都是"它排第几"，屏幕上全是 1。排序只许改**处理顺序**，不许改**编号**。
          //   这里把原始下标留一份，循环里编号一律查它。
          buildMarkersCore._orig110 = null /* 第一百一十六刀：i 已保持原始下标，不再查表 */
          buildMarkersCore._order116 = _ord110
          var _order116 = buildMarkersCore._order116
          buildMarkersCore._near110 = Math.round(_dist110[_ord110[0]] || 0)
          buildMarkersCore._far110 = Math.round(_dist110[_ord110[_ord110.length - 1]] || 0)
        } catch (_o110e) { buildMarkersCore._orig110 = null /* 排不了：编号回退 i+1 */ }
        // 【第一百零八刀·目标优先】跳转刚落地时，把"你点的那一条"排到本轮第一位，
        //   并把这一拍预算放宽，保证 0.2~0.3 秒内把它画出来（用户原话「最多延迟0.5秒」）。
        var _jumpIdx108 = -1
        var _budget108 = mBuildBudget()
        // 【全命中一次挂完刀 2026-12-09·用户原话「画到屏幕上这一步每次都得重做？？那缓存的意义何在」】
        //   读数依据（_diag_backcost.py，rows=4000／30 条）：坐标缓存已生效（盘上 dshap.loc=2846B），
        //   但切回仍要 3.6 s —— 因为标号是"每拍 12~40ms、十几拍挂完"的碎拍模式，
        //   每拍真干活只有 50 ms，剩下全花在排期上。缓存省掉了"找位置"，没省掉"分拍挂"。
        //   改法＝**整批都能在坐标账本里查到（全命中）⇒ 这一拍免分拍，一口气挂完**；
        //   只要有一条不在账本上（新批注／文本变了），就退回原来的碎拍逻辑（不冒新风险）。
        //   硬上限 400 ms：远低于历史上把整窗锁死的 2900~5900 ms，不会重现卡死。
        var _allHit147 = false
        try {
          _allHit147 = !!(window.__dshapLocApi && markerList.length > 0)
          if (_allHit147) {
            for (var _ah147 = 0; _ah147 < markerList.length; _ah147++) {
              if (!window.__dshapLocApi.known(String((markerList[_ah147] && markerList[_ah147].text) || ''))) { _allHit147 = false; break }
            }
          }
          try { window.__dshapAllHit = _allHit147 ? 1 : 0 } catch (_) { /* ignore */ }
        } catch (_ah147e) { _allHit147 = false }
        try {
          var _jt108 = String(window.__dshapJumpText || '')
          if (_jt108 !== '') {
            var _jb108 = _jt108.replace(/\s*批注[:：][\s\S]*$/, '').trim()
            for (var _ji108 = 0; _ji108 < markerList.length; _ji108++) {
              var _jx108 = String((markerList[_ji108] && markerList[_ji108].text) || '')
              if (_jx108 === '' || _jb108.length < 2) continue
              if (_jx108 === _jt108 || _jx108.indexOf(_jb108) >= 0 || _jb108.indexOf(_jx108) >= 0) { _jumpIdx108 = _ji108; break }
            }
            window.__dshapJumpText = ''
            if (_jumpIdx108 >= 0) {
              var _jk116 = (_order116 && typeof _order116.indexOf === 'function') ? _order116.indexOf(_jumpIdx108) : _jumpIdx108
              _startAt = (_jk116 >= 0 ? _jk116 : _jumpIdx108); _budget108 = 120
            }
          }
        } catch (_j108e) { /* ignore */ }
        // 【第一百一十六刀·2026-12-06 用户原话「他原来是什么标号，就是什么标号」】
        //   排序只改**遍历顺序**：_k116 是第几个处理，i 是它在清单里的原始下标。
        //   编号/去重/续扫全用 i，所以屏幕上永远是原来的号，不因"谁离视口近"变号。
        for (var _k116 = _startAt; _k116 < markerList.length; _k116++) {
          var i = (_order116 && _order116.length === markerList.length && _order116[_k116] !== undefined) ? _order116[_k116] : _k116
          var q = markerList[i]
          // 【坐标账本刀 v3·免预算放行 2026-12-08】实测读数（rows=4000／30 条）：每拍只给 12ms
          //   （mBuildBudget @L9969），而控制台那句「超 150ms 预算」是旧文案 ⇒ 每拍只推进约 2 条，
          //   三十条排十几拍＝画全要 12.5 秒。单变量 A/B：dshap.mbuild=200 时画全 4.1 秒（快 3.1 倍）。
          //   改法＝**只有"坐标账本里有这条"的才免预算**（命中＝查表+rangeFromOffset，O(1)），
          //   未命中一律照原样受 12/40ms 管 ⇒ 打字防卡那条既有行为一个字节没动。
          var _cheapHit = false
          try { _cheapHit = !!(window.__dshapLocApi && window.__dshapLocApi.known(String(q.text || ''))) } catch (_) { _cheapHit = false }
          LOC_N++
          // ===== 【第九刀·2026-12-04 归因读数（纯读数，不改任何行为）】=====
          //   面板读数「skip=12 loop=155」＝14 条里只处理了 1~2 条就花掉 155ms，但说不出是哪一条、
          //   哪一步。这里用「下一条开始时刻 − 本条开始时刻」给每条计时（一拍多 14 次 Date.now，
          //   成本可忽略），最贵的一条写进面板 worst=…ms#第几条。有了这个数才敢下真刀，禁照着猜改。
          var _itNow = Date.now()
          if (_k116 === _startAt) { buildMarkersCore._worst = 0; buildMarkersCore._worstAt = -1 }
          if (_k116 > _startAt && (_itNow - _itPrev) > (buildMarkersCore._worst || 0)) { buildMarkersCore._worst = _itNow - _itPrev; buildMarkersCore._worstAt = _k116 }
          var _itPrev = _itNow   // var 提到函数顶（每轮赋值），避免严格模式下隐式全局
          // ===== 2026-12-03 止血刀（用户原话「长上下文依旧使用标注很卡的问题，会卡死不能动只能重启」）=====
          //   实测读数：rows=5169 时这一拍 2903/5830/5930ms —— 主线程被独占 6 秒＝整窗卡死。
          //   病根还没定位到（list/loop/qr 三个数还没读回来），但**先不许它把界面锁死**：
          //   本拍累计超过 150ms 就当场收手，剩下的交给滚动/IntersectionObserver 补拍。
          //   代价：极端长的会话里，远处批注可能晚一两帧才出现（本来 v1.7.28 就是"近了再画"）。
          // 【第一百四十六刀·跳转期放宽预算】实测读数（pic-1206-2337）：控制台连念
          //   「第 3/29 → 4/29 → 5/29 → 6/29 → 7/29 条起本轮放弃」，而「本拍最贵条目 #5=40ms」
          //   ⇒ 单条只要几十毫秒，150ms 其实烧在循环体外（构建 markerList／排序），每拍只推进 1 条；
          //   又因 @L9733 把 __dshapJumpText 一拍就清空，目标优先只生效一拍，错过就退回默认起点慢慢爬
          //   ＝ 用户看到的「标号死活不出来」（DOM 实测 num:2 / rows:1621）。
          //   改法＝刚跳转（5 秒内）这一段时间预算放宽到 600ms，每拍多画几条；
          //   600ms 远低于历史上把整窗锁死的 2900~5900ms（@L9756 读数），不恢复卡死。
          var _jumpFree146 = false
          try {
            var _jh146 = window.__dshAnnJumpHint
            _jumpFree146 = !!(_jh146 && _jh146.row && (Date.now() - _jh146.ts) < 5000)
          } catch (_f146) { _jumpFree146 = false }
          // 【坐标账本刀 v3·补画专用预算 2026-12-08】上一版写成 `!_cheapHit`＝命中就**完全**免预算，
          //   实测代价（rows=4000／reps=3）：切回画全 12.5s→4.3s（好），但首屏 451ms→1344ms（坏）
          //   ＝第一拍把 30 条一次抢完，连近处标号都被挤晚了。改法＝命中时预算**放宽到至少 120ms**
          //   而不是无限：既比原来的 12/40ms 快很多，又给这一拍留了收尾点；120ms 远低于当年锁死整窗的 2900~5900ms。
          if (_k116 > _startAt && (Date.now() - _segA) > (_allHit147 ? 400 : (_jumpFree146 ? 600 : (_cheapHit ? Math.max(_budget108, 120) : _budget108)))) {
            try { buildMarkersCore._abort = (buildMarkersCore._abort || 0) + 1 } catch (_) { /* ignore */ }
            // 【第十九刀·续扫刀①】记下放弃位置＋当时的行数：下一拍从这一条接着扫（上面读 _resumeAt）。
            try { buildMarkersCore._resumeAt = _k116; buildMarkersCore._resumeRows = _tickRows } catch (_) { /* ignore */ }
            // 【第十九刀·续扫刀②日志限流】DevTools 开着时每条 console.log 都要画 DOM，这条原来每秒刷几十条
            //   ＝我自己成了负优化。同一个放弃点 4 秒内只念一次；放弃点变了当场念（信息不丢）。
            var _abKey = i + '/' + markerList.length
            if (buildMarkersCore._abLogAt === undefined || buildMarkersCore._abLogKey !== _abKey || (Date.now() - buildMarkersCore._abLogAt) >= 4000) {
              buildMarkersCore._abLogAt = Date.now(); buildMarkersCore._abLogKey = _abKey
              console.log('[annotation] 本拍超 150ms 预算，第 ' + i + '/' + markerList.length + ' 条起本轮放弃 → 下拍从这条接着扫'
                // 【第十一刀·2026-12-04 点名刀（纯读数）】用户看的是控制台，而 worst= 原来只写进自检面板
                //   ⇒ 他在控制台里看不见（我落点选错）。同一个数顺手念到这行尾巴，下次截图自带答案。
                + ' ｜本拍最贵条目 #' + (buildMarkersCore._worstAt === undefined ? '-' : buildMarkersCore._worstAt)
                + '=' + (buildMarkersCore._worst || 0) + 'ms')
            }
            // ===== 【第七刀·2026-12-04 画循环自锁刹车】=====
            //   读数（pic-1204-1953）：这条「本拍超 150ms 预算」在一张截图里**连着十几行不中断**，
            //   序号从 1/14 爬到 16/14 —— 旧版放弃分支**立刻** queueBuildMarkers() 重排，下一拍又从
            //   第 0 条烧满 150ms 再放弃＝常驻空转（你说的「多出没有用的程序在跑」）。
            //   改法＝两次重排之间加间隔：连续放弃按 250→500→1000→2000→2500ms 退避，最多每 2.5 秒
            //   抢一次主线程；到点仍会自动补拍（下面的 setTimeout），滚动/进出视口照旧立刻重画。
            //   超过 5 秒没再放弃＝当新起点，退避自动归零（不会一直拖着慢半拍）。功能一条没删。
            var _abNow = Date.now()
            var _abLast = buildMarkersCore._abAt || 0
            var _abFresh = (_abLast === 0 || (_abNow - _abLast) > 5000)
            // 【退避上限刀 2026-12-08】平台从 2500 → 600ms。读数依据（判据第 3 次修正后的真基线）：
            //   rows=4000／30 条 冷开画全 5352ms、切回 4589ms，而定位（坐标缓存 3345B）早已跑完 ⇒
            //   大头是"稳态每 2.5 秒才补一拍"的干等，不是活本身。逃生口：localStorage dshap.abgap=<ms> 写回任意值。
            var _abCap = 600
            try { var _g108 = parseInt(localStorage.getItem('dshap.abgap') || '', 10); if (_g108 > 0) _abCap = _g108 } catch (_) { /* ignore */ }
            var _abGap = _abFresh ? 0 : Math.min((buildMarkersCore._abMul || 1) * 250, _abCap)
            buildMarkersCore._abMul = _abFresh ? 2 : Math.min((buildMarkersCore._abMul || 1) * 2, 10)
            buildMarkersCore._abAt = _abNow
            if (_abNow - _abLast >= _abGap) { try { queueBuildMarkers() } catch (_) { /* ignore */ } }
            else { setTimeout(function () { try { queueBuildMarkers() } catch (_ab2) { /* ignore */ } }, _abGap) }
            break
          }
          // 可见区闸门（2026-12-03 新思路）：所在行离视口上下各 2 屏以外 → 本拍不定位、不上色。
          //   只在"能拿到行元素"时才拦；拿不到一律放行走老路（滚进视口后 IO 会再拍一次补画）。
          try {
            var _vr = itemRowEl(q)
            // 【死锁破刀 2026-12-08】实测读数（rows=4000／播 6 条）：``__dshapRowTxt={items:6,skipped:5}``
            //   ＝清单齐全、5 条被这道闸拦掉。而拦掉＝**连定位都没跑** ⇒ 坐标账本永远写不上 ⇒
            //   下次加载 ``_cheapHit`` 依旧是假 ⇒ 又被拦＝**互相饿死的死锁**。这正是用户那句
            //   「标了 5 项只剩 4 项」「不管你怎么跑它就是不显示」的机制（数据一条没丢，是远处的不画）。
            //   改法＝**只在空闲拍放开**：手停/翻页停 >800ms（就是 mBuildBudget @L10068 给 40ms 的那档）
            //   才让远处条目进来补画；一滚动立刻退回拦＝打字时那道防卡的老行为一个字节没动。
            var _idleNow = false
            try {
              var _idleAt = Math.max(window.__dshAnnScrollAt || 0, window.__dshAnnPagingAt || 0)
              _idleNow = (Date.now() - _idleAt) > 800
            } catch (_) { _idleNow = false }
            if (_vr !== null && !rowNearViewport(_vr) && !_cheapHit && !(_idleNow && _budget108 >= 40)) { VIEW_SKIP++; continue }
          } catch (_) { /* ignore */ }
          var _lk = String(q.text || '') + '' + String(q.seqKey || '')
          // 【第四刀·挡在定位前面】锚点行不在页上 ＋ 上一拍这条就没找到 ＋ 行数没变 ⇒ 本拍不再重找。
          //   刚跳过（5 秒内）的一律放行，让跳转落地瞬间就能补画；行数一变＝翻进新行，也一律放行。
          try {
            var _mb = _missBack[_lk]
            // 【第十二刀·2026-12-04 挂页也退避】读数点名（pic-1204-2152~2154）：控制台连着几十行
            //   「本拍超 150ms 预算，第 13/16 条起本轮放弃 ｜本拍最贵条目 #13=48ms／77ms／347ms」——
            //   每拍都从头扫到同一条、同一行重扫一遍；而这条的锚点行**就挂在页上**，
            //   第四刀的条件写的是 `_vr === null`（只管"行不在页上"），正好把它放过去了。
            //   现在：行在页上也拦，但要求**连着失败 ≥2 次**才拦（第一次照旧放行 ⇒ 新出现的批注当场就能画）；
            //   刚跳转（5 秒内）／行数一变（翻进新行＝内容可能改了）一律放行。功能不减，只不再空转。
            if (_mb && _mb.rows === _tickRows && (Date.now() - _mb.at) < ((_vr === null || _vr === undefined) ? 3000 : 8000)) {
              var _jhv = window.__dshAnnJumpHint
              if ((_vr === null || _vr === undefined || (_mb.n | 0) >= 2) && !(_jhv && _jhv.row && (Date.now() - _jhv.ts) < 5000)) {
                // 【退避熔断刀 2026-12-08】用户读数「特别长的一个对话里面，有个别的不显示啊，就不管你
                //   怎么跑，它都会到这个位置，然后就是不显示；绝大部分是正确显示」。探针实测：带 seqKey
                //   的三条**连 locateQuote 都没进过**（我在 locateQuote 出口装的判死账本一次没响，
                //   _probe_locfail.py GATE FAIL 就是这个读数），说明它们被这道退避直接 continue 掉了。
                //   第四刀/第十二刀写这道的理由是"别再每拍空转"，理由成立；但它没有上限——一条只要
                //   偶然连败两次，此后每拍都被跳过、每次跳过又把 at 续期，等于**永久锁死**＝用户那句
                //   「不管你怎么跑」。
                //   改法＝加熔断：同一条累计被跳 6 次，就清掉它的退避记录、强制放行一次真定位
                //   （失败会由老路重新记账，不会变成每拍空转——6 次的节奏本身就是新的节流）。
                //   只动这一处 continue，不动 VIEW_SKIP、不动 3000/8000 这两个窗口值。
                _mb.skip = (_mb.skip | 0) + 1
                if (_mb.skip < 6) { NO_RANGE++; continue }
                delete _missBack[_lk]
                try {
                  if (localStorage.getItem('dshap.locFail') !== 'off') {
                    var _bs = JSON.parse(localStorage.getItem('dshap.locFail') || '[]')
                    var _bq = String(q.text || '').slice(0, 30), _bk = _bq + '@' + (String(q.seqKey || '') || '-')
                    var _bslot = -1
                    for (var _b2 = 0; _b2 < _bs.length; _b2++) { if (_bs[_b2].k === _bk) { _bslot = _b2; break } }
                    if (_bslot < 0) _bs.push({ k: _bk, q: _bq, sk: String(q.seqKey || '') || '-', off: (q.textOffset >= 0 ? q.textOffset : '-'), row: 'backoff-fuse', n: 1, at: Date.now() })
                    else { _bs[_bslot].n += 1; _bs[_bslot].row = 'backoff-fuse'; _bs[_bslot].at = Date.now() }
                    if (_bs.length > 40) _bs = _bs.slice(_bs.length - 40)
                    localStorage.setItem('dshap.locFail', JSON.stringify(_bs))
                    console.log('[退避熔断] 「' + _bq + '」被跳过 6 次 ⇒ 强制重试一次')
                  }
                } catch (_) { /* ignore */ }
              }
            }
          } catch (_) { /* ignore：读不到就当没这回事，走老路 */ }
          // 2026-11-27 决定性读数「条目= 4 色块节点= 0」：四条全定位不到 → 一个色块都不画。
          //   病根同「点了跳不过去」：大纲/恢复出来的条目文字带着「批注： xxx」这段尾巴，
          //   正文里根本没有这段，整串永远匹配不到。这里**先用原文试，失败再用剥掉尾巴的裸文试**
          //   （不替换原路径，保证原本能匹配的绝不变坏）。
          var range = null
          // 【可见性闸·2026-12-12】错题本 #2026-12-09c 是同一条病，但当时只给「跳转快路」加了闸，这条复用路径漏了。
          //   宿主缓冲会把历史行**留在 DOM 但折叠**（hidden / height:0）⇒ isConnected 仍为 true ⇒ 旧 Range 被当成有效缓存复用，
          //   可它的 getClientRects() 是空的 ⇒ 高亮注册成功、却拿不到 anchor ⇒ NO_ANCHOR++
          //   ＝你看到的「标号 2 不显示、点过去也不往原文跳」。实时读数：painted=4 hlDom=2 而 numDom=0 noAnchor=2。
          //   现在复用前先量一次有没有真实像素；没有就丢缓存走下面的全页重找（fail-open，不比改前差）。
          //   关：localStorage.dshap.locVisGate='off'
          try {
            var _hitR = _locCache[_lk]
            if (_hitR && _hitR.startContainer && _hitR.startContainer.isConnected) {
              var _visOK = true
              if (String(localStorage.getItem('dshap.locVisGate') || '') !== 'off') {
                try {
                  _visOK = false
                  var _rr = _hitR.getClientRects ? _hitR.getClientRects() : null
                  for (var _z = 0; _rr && _z < _rr.length; _z++) { if (_rr[_z].height > 0 && _rr[_z].width > 0) { _visOK = true; break } }
                } catch (_) { _visOK = true }
              }
              if (_visOK) range = _hitR
              else { try { delete _locCache[_lk] } catch (_) { /* ignore */ } }
            }
          } catch (_) { /* ignore */ }
          if (range === null) range = locateQuote(q.text, q)
          if (range === null) {
            try {
              var bareQ = String(q.text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
              if (bareQ.length >= 2 && bareQ !== String(q.text)) range = locateQuote(bareQ, q)
            } catch (_) { /* ignore */ }
          }
          if (range !== null) { try { _locCache[_lk] = range; delete _missBack[_lk] } catch (_) { /* ignore */ } }
          if (range === null) {
            // 2026-11-27 用户原话「先给他找到那个位置，然后再去做标注动作」：
            //   上面两条路都靠"从锚点重新找"，锚点对不上就永远画不出。跳转那一步其实已经
            //   把命中的行找出来了（jumpTo 里挂在 window.__dshAnnJumpHint），这里直接拿
            //   **那一行**来定位原文 = 到位之后再画标记，不再二次查找。
            //   只在 5 秒内的跳转、且那一行还挂在页面上时才用，避免拿旧行画错位置。
            try {
              var jh = window.__dshAnnJumpHint
              if (jh && jh.row && jh.row.isConnected && (Date.now() - jh.ts) < 5000) {
                var jb = String(q.text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
                if (jb.length >= 2) {
                  var jSpans = allNormSpans(jh.row.textContent || '', jb)
                  if (jSpans.length > 0) {
                    var jr = rangeFromOffset(jh.row, jSpans[0].start, jSpans[0].end - jSpans[0].start)
                    if (jr !== null) range = jr
                  }
                }
              }
            } catch (_) { /* ignore */ }
          }
          if (range === null) {
            // 【第四刀·记一次失败】原文路径＋剥尾巴＋跳转提示行都试过仍没找到 ⇒ 记下当时行数与时刻,
            //   下一拍开头照这条记录决定要不要跳过（见上面 _missBack）；行数一变即作废。
            try { var _pm = _missBack[_lk] || {}; _missBack[_lk] = { at: Date.now(), rows: _tickRows, n: ((_pm.n | 0) + 1) } } catch (_) { /* ignore */ }
            try { if (buildMarkersCore._missIdx110) buildMarkersCore._missIdx110.push(i) } catch (_) { /* ignore */ }
            continue
          }
          // 2026-11-30 用户点名「不能快速跳到对应的位置」根治（刀2·自愈回填）：
          //   老批注出生早于身份证字段，jumpTo 拿不到 seqKey 只能全文爬。这里画块命中
          //   那一刻＝原文行必在 DOM 上，顺手把它所在行的锚键写回条目并落盘——
          //   每条被显示过一次后就永久具备「按行ID直达」能力。纯增量：有键的不动。
          if (!q.seqKey) {
            try {
              var _bcN = range.startContainer
              var _bcEl = _bcN && _bcN.nodeType === 1 ? _bcN : (_bcN && _bcN.parentElement)
              var _bcRow = _bcEl && _bcEl.closest ? _bcEl.closest('[data-chat-anchor-key],[data-focus-anchor-key]') : null
              if (_bcRow !== null && _bcRow !== undefined) {
                q.seqKey = String(_bcRow.getAttribute('data-chat-anchor-key') || _bcRow.getAttribute('data-focus-anchor-key') || '')
                // 2026-11-30 用户报障「现在连正常标注都很卡」：这里原来每条命中就
                //   persistRestored() 一次＝画 N 条序列化全量清单 N 遍。改成去抖合批：
                //   本轮画完 800ms 后统一落盘一次，结果一样、开销从 N 次降到 1 次。
                if (q.seqKey !== '') { try {
                  if (!persistRestored._bt) persistRestored._bt = setTimeout(function () {
                    persistRestored._bt = null
                    try { persistRestored() } catch (_pe) { /* ignore */ }
                  }, 800)
                } catch (_pe) { /* ignore */ } }
              }
            } catch (_) { /* 回填失败不影响画块 */ }
          }
          // ===== 2026-12-03 工具块不进标注域（用户原话「把它整个当成一个文本…压根儿就不加载
          //   它的一些需 Agent 需要调用的，还有那些工具信息了」）=====
          //   宿主渲染不归插件管，做不到"不加载"；能做到的是等效的一半：**落在工具块里的原文
          //   一律不画标记**（色块串到工具副本上＝你说的"色块不统一"头号来源）。
          //   选择器复用现成的 toolSel()（:9585），匹配不到＝照旧画，不比改前差。
          if (range !== null) {
            try {
              var _tc = range.commonAncestorContainer
              var _te = (_tc && _tc.nodeType === 1) ? _tc : (_tc && _tc.parentElement)
              if (_te && _te.closest && _te.closest(toolSel())) {
                TOOL_SKIP++
                console.log('[annotation] 命中的原文落在工具块内 → 本轮不画（工具内容不算正文）')
                continue
              }
            } catch (_) { /* ignore */ }
          }
          // ===== 2026-12-03 折中刀（用户原话「那些色块块…换成我那个文字着色模式…保留现在他标注的
          //   那个小色块 123456」）=====
          //   不再量几何：直接把命中的原文用 <mark> 包住，颜色写在它身上；编号变成挂在同一段文字
          //   前面的行内小标。位置交给浏览器 → 不飘、滚动零开销、颜色不可能串到别的行。
          //   【2026-12-03 用户拍板「先屏蔽掉老的算法吧，这样效率高一点」＋「有点像 word 直接标
          //   文字颜色嘛，那些小色块块应该用另外一种方式去画，最节省资源的方式」】
          //   → 只要拿得到 range 就**一律只走文字着色，不再退回 overlay**：老那套（量矩形＋绝对
          //   定位色块＋浮空编号＋避让计算＋防碰撞循环）整段不执行。
          //   代价（已当面告知）：包不住的那几条本轮不显示，靠 inkFail= 摊出来再决定要不要补。
          //   【2026-12-03 20:2x 回退半步（用户「标不了颜色」）】上一刀把兜底屏死了：新路没验通
          //   就整段不执行老路 ＝ 标注直接不可用。现在改成**新路成功才走新路，失败立刻退回老色块**，
          //   功能先还给你；ink=/inkFail= 继续摊数，等 ink 稳定 >0 再真正拆老路。
          if (range !== null) {
            var _pn0 = (q.visIdx > 0) ? q.visIdx : (i + 1)
            // 颜色在这里算（与老路 :7238 同一行写法、同一作用域），取不到就让函数用兜底色
            var _col0 = '', _bg0 = ''
            try {
              // 【刀① 2026-12-03】改走统一出口 resolveItemColor（并撤掉上一刀那个读不存在的 q.color）。
              // 【2026-12-04】本作用域直接调它会 ReferenceError 被吞(＝正文恒绿的病根)，改走 window 口。
              _col0 = (typeof window.__dshapResolve === 'function') ? window.__dshapResolve(String(q.text || ''), _pn0) : ''
              // 【2026-12-04 定罪读数 hexToRgba is not defined】这两个也在另一个作用域，一律走口。
              _bg0 = (typeof window.__dshapRgba === 'function' && typeof window.__dshapVisible === 'function' && _col0)
                ? window.__dshapRgba(window.__dshapVisible(_col0), 0.32) : ''
            } catch (_ce) { try { window.__dshapInkErr = 'colAtCallSite:' + _ce.name + ':' + _ce.message } catch (_) { /* ignore */ } }
            // 【2026-12-04 用户拍板「没有用的删除吧，它反而把程序弄得不稳定」＋「色彩现在是对的了，我只是要不卡」】
            //   插 <mark> 进宿主 DOM 这套(wrapRangeInk)是 19:25 引入的，代价＝惊动宿主 React 重渲染，
            //   实测读数：整个软件卡到对话框打不进字、重启四回才恢复。现按你的决定**停用**，
            //   不再调用它、也不再 continue，直接往下走只往自己浮层里画色块的画法(一个字节不动宿主)。
            //   颜色沿用上面算好的 _col0；wrapRangeInk 函数体先留着，等你验过不卡了再清干净。
            if (_bg0) { INLINE_OK++ } else { INLINE_FAIL++ }
          } else {
            // 【第一百七十四刀·盘上读数钉死的中断点】我自己从 leveldb 读到 diag.last 恒为
            //   painted=0 / reachRect=0 / noRange=4（locN=4，页面 227 行）。对照代码：
            //   range===null 时只记了个数就往下走，拿着 null 去调 quoteRects() ⇒ 抛错把**整轮绘制打断**，
            //   于是后面本来能画的候选也全部没机会画。现在记完数立刻换下一条（fail-open：画不了这条，不拖累别的）。
            NO_RANGE++
            try { buildMarkersCore._seg = { list: LIST_MS, loop: Date.now() - _segB, qr: QR_MS, n: LOC_N, tool: TOOL_SKIP, ink: INLINE_OK, inkFail: INLINE_FAIL, nr: NO_RANGE } } catch (_) { /* ignore */ }
            continue
          }
          var _qr0 = Date.now()
          var rects = quoteRects(range, q)
            REACH_RECT++
          QR_MS += Date.now() - _qr0
          // 每条都回填一次（循环里任何地方 return/continue 都拿得到最新值）：
          //   list=取清单 loop=循环已花 qr=其中 quoteRects(几何/强制重排) n=处理条数
          try { buildMarkersCore._seg = { list: LIST_MS, loop: Date.now() - _segB, qr: QR_MS, n: LOC_N, tool: TOOL_SKIP, ink: INLINE_OK, inkFail: INLINE_FAIL, nr: NO_RANGE } } catch (_) { /* ignore */ }
          // 2026-12-02 根治「小标的颜色对应不上、错乱」（用户原话）：本循环里**色块贴 i+1、
          //   徽标贴 q.visIdx**＝同一条两个编号 → L4018 那段按编号互刷时张冠李戴。
          //   统一口径＝与增量补画链(L6137)完全一致的 visIdx 优先编号，色块/徽标共用这一个 num。
          // 【第一百一十五刀】编号＝**原始顺序**位次（不是排序位次），否则屏幕上全是 1。
          var _pn
            try {
              var _o110pn = null
              _pn = (q.visIdx > 0) ? q.visIdx
                : ((_o110pn && _o110pn.length === markerList.length && _o110pn[i] !== undefined) ? (_o110pn[i] + 1) : (i + 1))
            } catch (_pnE) { _pn = (q.visIdx > 0) ? q.visIdx : (i + 1) }
          // 【2026-12-04 用户原话「不能直接对字标色吗？」】色块不再铺浮层 div(会悬空/重叠)，
          //   改用 CSS Highlight API：把这段 Range 注册进 CSS.highlights，由浏览器自己把底色画在
          //   字上。零 DOM 改动(不卡)、天生跟随滚动(不悬空)、一条 Range 一份色(不重叠)。
          //   实测本机 Edge 158.0.4370.45 支持(该 API 自 Chrome 105)。编号小圆点仍需浮层定位。
          // 【2026-12-04 用户「两种都要，让我自己选，默认字体色」】这条批注用哪种画法看卡片上选的：
          //   ink＝字体色(CSS Highlight，浏览器直接画在字上，跟随滚动/不重叠)
          //   glow＝银光笔(浮层色块垫在字下面；每轮先清掉本编号旧块防重叠，且只画看得见的位置)
          var _qMode = 'ink'
          // 键必须与卡片(:6255)完全一致；这里**内联**同一份归一化，不调 normColorKey——
          //   它在本作用域不可达时会抛错被 catch 吞掉，导致模式永远兜回 'ink'(银光笔"选不上"的真因)。
          try {
            var _mkey = String(q.text || '').replace(/\s+/g, '').slice(0, 80)
            _qMode = (JSON.parse(localStorage.getItem('dshap.itemStyles') || '{}')[_mkey]) || 'ink'
          } catch (_) { /* ignore */ }
          if (_qMode !== 'glow') {
            // 【2026-12-04 用户「我选的是字体色,显示出来却是荧光笔」】需求被我理解错了：
            //   字体色＝**把字染成挑的那个颜色**(color)，不是垫底色(background)——
            //   画 background 就和银光笔撞成同一种效果，两个选项等于白给。
            //   实测本机 Edge 该 API 的 color 生效：探针 B 变量取到像素 [0,255,0]。
            var _hcol = ''
            try { _hcol = (typeof window.__dshapVisible === 'function') ? window.__dshapVisible(_col0) : _col0 } catch (_) { /* ignore */ }
            if (!/^#[0-9a-fA-F]{3,8}$/.test(String(_hcol))) _hcol = ''
            try {
              var _hname = 'dshap-q' + _pn
              if (_hcol !== '') hlRule(_hname, '::highlight(' + _hname + '){ color:' + _hcol + '; }', _hcol)
              var _hset = (window.CSS && CSS.highlights && typeof Highlight === 'function') ? new Highlight() : null
              if (_hset) { _hset.add(range); CSS.highlights.set(_hname, _hset); INLINE_OK++ } else { INLINE_FAIL++; try { window.__dshapHlErr = 'no-Highlight-ctor' } catch (_) { /* ignore */ } }
            } catch (_he) { try { window.__dshapHlErr = String((_he && _he.message) || _he) } catch (_) { /* ignore */ } }
          } else {
            // 【2026-12-04 用户原话「浮层色块 不要了 删除他」「删除 浮层的代码不要留了」】
            //   银光笔不再铺浮层 div(靠视口坐标定位＝悬空条/重叠/漂移的唯一来源)，
            //   改用同一条 CSS Highlight API 画**背景色**：零 DOM 改动 ⇒ 结构上不可能漂，
            //   也没有插 <mark> 惊动宿主 React 的代价。实测本机 Edge 158 该 API 可用(字体色已生效)。
            var _ghex = ''
            try { _ghex = String((typeof window.__dshapResolve === 'function' ? window.__dshapResolve(String(q.text || ''), _pn) : '') || '') } catch (_) { /* ignore */ }
            try { if (_ghex !== '' && typeof window.__dshapVisible === 'function') _ghex = String(window.__dshapVisible(_ghex) || '') } catch (_) { /* ignore */ }
            var _grgba = ''
            if (/^#[0-9a-fA-F]{6}$/.test(_ghex)) {
              _grgba = 'rgba(' + parseInt(_ghex.slice(1, 3), 16) + ',' + parseInt(_ghex.slice(3, 5), 16) + ',' + parseInt(_ghex.slice(5, 7), 16) + ',.32)'
            } else if (/^rgb/.test(String(_bg0))) { _grgba = String(_bg0) }
            try {
              if (_grgba === '') { try { window.__dshapHlErr = 'glow-no-color idx=' + _pn } catch (_) { /* ignore */ } }
              else {
                var _gname = 'dshap-q' + _pn
                // 同一个编号只留一条规则：从字体色切到银光笔时，把旧的 color 规则整条换掉，不叠加
                hlRule(_gname, '::highlight(' + _gname + '){ background:' + _grgba + '; }', 'g' + _grgba)
                var _gset = (window.CSS && CSS.highlights && typeof Highlight === 'function') ? new Highlight() : null
                if (_gset) { _gset.add(range); CSS.highlights.set(_gname, _gset); INLINE_OK++ } else { INLINE_FAIL++; try { window.__dshapHlErr = 'glow-no-Highlight-ctor' } catch (_) { /* ignore */ } }
              }
            } catch (_ge) { try { window.__dshapHlErr = 'glow:' + String((_ge && _ge.message) || _ge) } catch (_) { /* ignore */ } }
          }
          var anchor = null
          for (var k = 0; k < rects.length; k++) {
            var r = rects[k]
            if (r.width === 0 || r.height === 0) continue
            if (r.top > -8 && r.top < window.innerHeight) { anchor = r; break }
          }
          if (anchor === null && rects.length > 0 && rects[0].width > 0) anchor = rects[0]
            if (anchor === null) NO_ANCHOR++
          if (anchor !== null) {
            // 2026-10-16 用户点名「这个偏移能取消吗」——编号原来固定摆在原文**上方 20px**，
            // 结果它飘在上下两行之间、跟标注的那行对不齐（截图实测：编号 y=154..177，
            // 它标注的高亮框 y=183..218）。改成**跟原文那一行垂直居中**。
            var chipH = 16
            var lineH = anchor.height > 28 ? 28 : anchor.height   // 多行选区只对齐第一行
            var chipTop = Math.round(anchor.top + (lineH - chipH) / 2)
            if (chipTop < 4) chipTop = 4
            if (chipTop + chipH > window.innerHeight - 4) chipTop = Math.max(4, window.innerHeight - 4 - chipH)
            // 2026-10-16 本地升级：不再把编号钳回正文区上沿 —— 编号跟着原文走，
            // 滚动经过标题栏区域时仍然可见（只避让输入区，见下方 blockers）。
            // 编号现在跟正文同一行了，横向必须让开第一个字 → 挪进左边距。
            var chipLeft = Math.max(4, Math.min(anchor.left - 26, window.innerWidth - 24))
            // 编号只允许出现在「会话正文实际看得见」的地方：跟正文一样，滚出
            // 内容可视区就消失，绝不贴边钉住（钉住会浮在输入框上/下面的空处）。
            // 两条判据：① 落在正文滚动容器里；② 不与宿主遮挡 UI（会话头部、
            // 整块输入区）相交。任一不满足就整条不渲染——不渲染也就不会出现
            // 被裁掉半截的"阴影残影"。
            // 【第二百零九刀 · 2026-12-10 治「数字标消失」】这里原本有两道闸（scrollBody 视口判 + composer
            //   避让），它们是 overlay 时代残留：#202 之后徒标是正文文字流里的 inline-block（position:static/
            //   z-index:auto），位置由浏览器管，滚动时跟文字一样被容器裁剪，结构上不可能出现「被裁掉半截的残影」；
            //   闸却拿假想坐标 chipLeft=anchor.left-26 去与宿主矩形求交 ＝误杀。盘上定罪读数 dshap.diag.last
            //   （2026-12-10 15:18）：reachRect=2 skipBlock=2 chipOK=0 numDom=0 hlDom=2 ＝页面上唯一可达的两条
            //   标注全部被输入区闸枪毕；颜色走 CSS 注册表不受影响 ⇒ 症状「有色无标」。
            //   删除两循环，SKIP_VIEW/SKIP_BLOCK 计数保留恒 0 监效；此症若复发先看这两个计数。
            var skipChip = false   // 第209刀：恒 false ＝徒标跟着文字渲染，不再按假想坐标判死刑
            if (!skipChip) {
              CHIP_OK++
              var chip = document.createElement('div')
              chip.className = 'dsh-ann-num'
              chip.setAttribute('data-ann-index', String(_pn))   // 2026-12-02 与色块共用 _pn（旧版这里用 visIdx、色块用 i+1＝同条两号＝错乱源头）
              chip.setAttribute('data-ann-text', String(q.text || ''))   // 隐藏判定按文字，不按会错位的下标（2026-10-16）
              chip.textContent = String(_pn)
              // 同上（2026-11-27「闪蓝色」）：编号徽标也在建的同一刻上色，不留补色空窗。
              // 样式必须先于配色：cssText 是整条覆盖，放后面会抹掉 background/color。
              chip.style.cssText = 'position:static;display:inline-block;font-size:11px;line-height:16px;'
                + 'min-width:16px;height:16px;padding:0 4px;margin:0 3px;border-radius:5px;text-align:center;'
                + 'font-weight:700;vertical-align:baseline;cursor:pointer;z-index:auto;'
              try {
                // 2026-12-02 根治「颜色对应不上」：徽标**直接复用上面刚给色块算好的 hlCol**，
                //   不再自己再跑一次 colorForItem —— 两处哪怕文本差一个空格都会分叉。
                // 【2026-12-04 用户「小标色彩太淡/色彩不对」】上一刀把色块那段删了，hlCol 随之变成
                //   undefined → 这里静默退回 colorForItem() 的 hash 取色，**绕过了你挑的颜色表**，
                //   所以标号显示的是哈希色而不是你选的色。现改用主链开头 resolveItemColor(表优先)
                //   算出的 _col0 —— 与正文染色、大纲图标同一个来源。
                var _chipCol = (typeof _col0 !== 'undefined' && _col0) ? _col0
                  : (typeof window.__dshapResolve === 'function' ? String(window.__dshapResolve(String(q.text || ''), _pn) || '') : '')
                // 【2026-12-04 定罪读数「出生空底」】hlVisibleColor/inkSafe 在本作用域够不到，
                //   旧写法直接调 ⇒ ReferenceError 被下面 catch 吞掉 ⇒ 标号出生无底无色，
                //   只能等「徽标摄像头」周期补扫(多烧一轮扫描＝他说的越久越卡的一部分)。改走口。
                var _cbg = (_chipCol && typeof window.__dshapVisible === 'function')
                  ? String(window.__dshapVisible(_chipCol) || _chipCol) : _chipCol
                if (_cbg) chip.style.background = _cbg
                // 2026-11-30 用户读数「文内标的色彩还是没统一」（#2 绿徽标/黄色块）：代码上两处
                //   已同源，屏幕上仍劈叉 → 加同刻对质：徽标色 vs 上面刚画的色块色，不一致就打出来。
                try {
                  var _ccN = chip.style.background
                  var _ccH = (typeof hlCol !== 'undefined' && hlCol) ? String(hlCol) : 'n/a'
                  if (_ccH !== 'n/a' && _ccN.indexOf(_ccH.slice(0, 7)) === -1 && _ccN.toLowerCase() !== _ccH.toLowerCase()) {
                    console.log('[annotation色对质] idx=' + (i + 1) + ' 徽标=' + _ccN + ' 色块源色=' + _ccH + ' 文本=' + String(q.text || '').slice(0, 18))
                  }
                } catch (_) { /* ignore */ }
                // 字色走同一个 inkSafe(对比度≥4.5:1、浅底优先深墨、不够就加描边)，
                //   且传的是**算出来的那个 hex**，不再回读 style.background(空串会算错)。
                var _ks = (_cbg && typeof window.__dshapInk === 'function') ? window.__dshapInk(_cbg) : { c: '#17181A', s: '' }
                chip.style.color = _ks.c; if (_ks.s !== '') chip.style.textShadow = _ks.s
                // 2026-11-29 目标#10 补扫：这里原来有一行 chip.style.color = '#fff' 把上面 inkOn() 算好的
                // 黑/白字硬覆盖回白字（黄底 #ffc300 + 白字只有 1.9:1，就是你说的「颜色变浅字看不清」）。已删。
              } catch (_ce2) {
                // 【2026-12-04】不再静默吞：上色失败必须留名，否则又是"屏幕错了盘上看不出来"。
                try { window.__dshapChipColErr = String((_ce2 && _ce2.name) || '') + ':' + String((_ce2 && _ce2.message) || _ce2) } catch (_) { /* ignore */ }
              }
              // 【2026-12-04 用户原话「不有浮动层」】以下整段几何摆位(避让/碰撞/clash/left-top/
              //   numLayer.appendChild)删除，改抄参照版 bak-20261203-2215 :6480-6488 的写法：
              //   小标作为 inline-block 直接 insertNode 进正文文字流 ⇒ 跟着字走，
              //   结构上不可能漂，也不再有任何 fixed 覆盖层。
              // 【2026-12-04 用户「小色块还可以在大一些」「数字色彩的算法要用样的，确保字能看清」】
              //   原先这段样式写在配色之后：cssText 会**整条覆盖内联样式**，把上面刚设好的
              //   background / color / textShadow 一起冲掉 ⇒ 底色退回 CSS 类、字色按空串算，
              //   就是你截图里那块"纯青无字"。现在样式挪到配色之前(见上)，这里只留注释。
              //   尺寸同时放大：min-width 16 / line-height 16 / font-size 11 / padding 0 4px / radius 5。
              ;(function (q) { chip.addEventListener('click', function (ev) { ev.stopPropagation(); openEditorFor(q) }) })(q)
              try {
                // 去重(抄参照版 :6432)：同编号+同原文已经有标了就不再插第二个
                var _dup = false
                try {
                  var _dp = document.querySelectorAll('.dsh-ann-num[data-ann-index="' + _pn + '"]')
                  for (var _di0 = 0; _di0 < _dp.length; _di0++) {
                    if ((_dp[_di0].getAttribute('data-ann-text') || '') === String(q.text || '')) { _dup = true; break }
                  }
                } catch (_) { /* ignore */ }
                if (_dup) { _chipKeep[String(_pn)] = 1 }
                else {
                  window.__dshapMute = (window.__dshapMute | 0) + 1
                  // 刀37：计数器在微任务阶段必为 0（同步块结束就减回去了），所以另记一个截止时间，
                  //   让 MutationObserver 在本次插入引发的批次里真能跳过。
                  window.__dshapMuteUntil = Date.now() + 60
                  try {
                    var _ir = range.cloneRange()
                    _ir.collapse(true)
                    _ir.insertNode(chip)
                    // 【2026-12-04 用户图证「数字是青的、看不清」＋原话「算法是现成的」】
                    //   inkSafe 算出的深墨被 ::highlight(...){color:...} 盖掉 —— 该规则的着色
                    //   优先级高于内联样式，而小标正好落在高亮 Range 内部。CSS.highlights 里存的是
                    //   **同一个 live Range 对象**，所以把起点推到小标之后，颜色立刻不再染编号；
                    //   正文那段的范围一个字符没少(起点原本就在第一个字前)。
                    try { range.setStartAfter(chip) } catch (_se) {
                      try { window.__dshapChipRangeErr = 'idx=' + _pn + ':' + String((_se && _se.message) || _se) } catch (_) { /* ignore */ }
                    }
                    _chipKeep[String(_pn)] = 1
                    // 【第一百一十三刀·2026-12-06 读数】用户图证：第 9 号是**纯青色块、无数字**
                    //   （放大 6 倍确认，背景 #00c8ff / 宽 21px），而同批第 10 号的绿「2」正常。
                    //   光看截图分不清是「textContent 空」还是「字色=底色」，所以插入后当场把
                    //   序号/字色/底色/实测宽度记进一处分账，重启后一次读清，不再猜。
                    try {
                      var _cdg = {}
                      try { _cdg = JSON.parse(localStorage.getItem('dshap.chipDbg') || '{}') } catch (_cg0) { _cdg = {} }
                      var _crg = null
                      try { _crg = chip.getBoundingClientRect() } catch (_cg1) { _crg = null }
                      _cdg[String(_pn)] = {
                        t: String(chip.textContent || ''),
                        c: String(chip.style.color || ''),
                        b: String(chip.style.background || ''),
                        w: _crg ? Math.round(_crg.width) : -1,
                        h: _crg ? Math.round(_crg.height) : -1,
                        ts: Date.now()
                      }
                      localStorage.setItem('dshap.chipDbg', JSON.stringify(_cdg))
                    } catch (_cg2) { /* ignore */ }
                  } finally {
                    window.__dshapMute = (window.__dshapMute | 0) - 1
                  }
                }
              } catch (_ie) {
                try { window.__dshapChipErr = 'insert:' + String((_ie && _ie.message) || _ie) } catch (_) { /* ignore */ }
              }
            }
          }
        }
        // 【第十九刀·续扫刀③】只有**真扫到尾**才把断点归零（中断 break 出来时 i < 条数，必须留着）。
        try { if (_k116 >= markerList.length) buildMarkersCore._resumeAt = 0 } catch (_) { /* ignore */ }
        // 【自续排刀 2026-12-08】实测排队计数：被叫 26 次／真跑 17 拍／间隔中位 348 ms，
        //   且签名闸=翻页闸=0 ⇒ 每拍画不完不是因为"跳过重扫"被拦，而是**没人立刻续排下一拍**，
        //   要等上游（MutationObserver／宿主帧）平均 240 ms 后再叫一次。30 条要排 17 拍 ⇒ 白等 ≈5.9 s。
        //   改法＝本拍没扫到尾（``_resumeAt > 0``）就当场自己续排一次，不等上游。
        //   防自转：连续自续排上限 60 次（30 条约需 17 拍，留 3 倍余量），到顶就交回上游；
        //   真扫到尾时计数归零。逃生口 localStorage dshap.selfq='off'。
        try {
          if ((buildMarkersCore._resumeAt || 0) > 0 && typeof queueBuildMarkers === 'function'
              && localStorage.getItem('dshap.selfq') !== 'off') {
            buildMarkersCore._selfq = (buildMarkersCore._selfq || 0) + 1
            if (buildMarkersCore._selfq <= 60) {
              try { window.__dshapSelfq = buildMarkersCore._selfq } catch (_) { /* ignore */ }
              queueBuildMarkers()
            }
          } else {
            buildMarkersCore._selfq = 0
          }
        } catch (_) { /* ignore */ }
        // 幂等清扫：删掉不在本轮集合里的旧 chip（重复的、批注已删的、编号变了的）。
        //   只在本轮真画出过东西时才扫——中途 break 且一条没画成时不动，避免把上一轮的好标号清空。
        //   （第十九刀后 _chipKeep 跨轮累积，所以续扫那几拍也不会误删前面画好的标号。）
        // 【根治刀4 · 2026-12-08 用户读数「标签还在，但是颜色是可以马上删除了」】
        //   颜色靠上面按前缀整批注销已经即时消失；角标不消失的原因在文件末尾的清扫判据：
        //   它按 `data-ann-index`(编号) 决定留不留，而删除会让编号整体重排 ⇒ 被删那条留下的旧角标
        //   其编号在新清单里"照样存在"，于是被判为合法保留、钉在原处不动。
        //   改法＝与颜色对称：一旦本轮清单比上轮**变少**（＝刚发生删除/清空），先把本插件全部角标
        //   摘掉，再让本轮全量重画。只在变少时清，避开第一百一十四刀那个"续扫中途误删标号"的老坑
        //   （那种情况清单条数不变，不会触发这里）。
        try {
          var _curLenForSweep = (typeof markerList !== 'undefined' && markerList) ? markerList.length : -1
          var _prevLen = -1
          try { _prevLen = (typeof buildMarkersCore._lastListLen === 'number') ? buildMarkersCore._lastListLen : -1 } catch (_) { _prevLen = -1 }
          if (_prevLen >= 0 && _curLenForSweep >= 0 && _curLenForSweep < _prevLen) {
            var _ghostChips = document.querySelectorAll('.dsh-ann-num')
            for (var _gi = 0; _gi < _ghostChips.length; _gi++) {
              if (_ghostChips[_gi].parentNode) _ghostChips[_gi].parentNode.removeChild(_ghostChips[_gi])
            }
            // 就地清空(不替换对象)：_chipKeep 是 @L9852 那个对象的局部引用，换对象会让本轮后续读到旧引用
            try { for (var _dk in _chipKeep) { if (Object.prototype.hasOwnProperty.call(_chipKeep, _dk)) delete _chipKeep[_dk] } } catch (_) { /* ignore */ }
          }
          if (_curLenForSweep >= 0) buildMarkersCore._lastListLen = _curLenForSweep
        } catch (_) { /* ignore */ }
        try {
          var _kept = 0
          for (var kk in _chipKeep) { if (Object.prototype.hasOwnProperty.call(_chipKeep, kk)) _kept++; }
          // 【第一百一十四刀·2026-12-06 用户原话「9标出错了」】真因就在这里删错了：
          //   盘上读数 dshap.diag.last = {listLen:25, noRange:0, painted:0, hlDom:18, numDom:0}
          //   —— 高亮画了 18 块，标号一个不剩；用户截图里第 9 号只剩一块纯青色块、没有数字。
          //   链路：批注从 25→26 条时 9090 把 _chipKeep 清空 → 全量重扫，但预算 12ms 只扫前几条就中断，
          //   _resumeAt 记下断点；**下一拍是续扫**，_chipKeep 里只有续扫这几条的编号，
          //   而这里「不在 keep 里就删」把前面几拍画好的标号全删了 ⇒ 屏幕上只剩色块。
          //   判据：中断拍（_resumeAt>0）一律不清扫；只有真扫完一圈（_resumeAt===0）才允许删过期标号。
          //   退让口：localStorage dshap.sweepabort='1' 恢复旧行为（每拍都扫）。
          var _abort114 = false
          try { _abort114 = (buildMarkersCore._resumeAt > 0) } catch (_ab0) { _abort114 = false }
          var _allowSweep = true
          try { if (localStorage.getItem('dshap.sweepabort') !== '1') _allowSweep = !_abort114 } catch (_ab1) { _allowSweep = true }
          if (_kept > 0 && _allowSweep) {
            var _old = document.querySelectorAll('.dsh-ann-num')
            var _rm = 0
            for (var oi = 0; oi < _old.length; oi++) {
              if (_chipKeep[_old[oi].getAttribute('data-ann-index') || ''] === 1) continue
              if (_old[oi].parentNode) { _old[oi].parentNode.removeChild(_old[oi]); _rm++ }
            }
            try { buildMarkersCore._chipSweep = { kept: _kept, removed: _rm, dom: document.querySelectorAll('.dsh-ann-num').length, abort: _abort114 } } catch (_) { /* ignore */ }
          } else {
            try { buildMarkersCore._chipSweep = { kept: _kept, removed: 0, dom: document.querySelectorAll('.dsh-ann-num').length, abort: _abort114, skipped: 1 } } catch (_) { /* ignore */ }
          }
        } catch (_) { /* ignore */ }
        // 【2026-12-04 落盘诊断·第二段】清单有货但屏幕空时，到底是"定位不到锚点"还是"画了又被清"：
        //   noRange=定位失败条数，painted=画成的块数，loopMs=本拍耗时(超 150ms 会中途 break)。
        try {
          var _pv = JSON.parse(localStorage.getItem('dshap.diag.last') || '{}')
          // 【探针修正·2026-12-10】这里过去写的是 LIST_LEN —— 本作用域**没有这个变量**，
          //   所以 dshap.diag.last.listLen 永远落 -1，把"清单到底几条"这个最关键的数一直读成假的。
          //   改用同函数 L11640 已有的 _curLenForSweep（就是 markerList.length），只读取值，不动任何逻辑。
          _pv.noRange = NO_RANGE; _pv.painted = INLINE_OK; _pv.locN = LOC_N; _pv.listLen = (typeof _curLenForSweep!=='undefined'?_curLenForSweep:-1); _pv.reachRect = REACH_RECT; _pv.skipView = SKIP_VIEW; _pv.skipBlock = SKIP_BLOCK; _pv.chipOK = CHIP_OK; _pv.noAnchor = NO_ANCHOR; _pv.loopMs = Date.now() - _segB
                    _pv.hlDom = ((window.CSS && CSS.highlights) ? CSS.highlights.size : 0)
          _pv.numDom = document.querySelectorAll('.dsh-ann-num').length
          // 第四十一刀探针：这一条能证明"内容可见性规则真的进了页面"（拿不到页面就只能读盘验证）
          try {
            var _st = document.getElementById(STYLE_ID)
            // 【第四十五刀·2026-12-05 点击面包屑】盘上读数否掉了第四十四刀的靶子：重启后用户点了
            //   激活区以外仍然卡，但 dshap.jumpStat 一条都没写（还是两天前的旧值）⇒ 卡死不是跳转链产生的。
            //   教训 U46：没有"症状触发那一刻"的读数就不许下病因结论。这里无条件记录每一次点击
            //   （标签/类名/是否点在标注物上/当时挂载行数），成本＝一次 querySelectorAll，不做任何渲染改动。
            try {
              if (!window.__dshapCrumb) {
                window.__dshapCrumb = true
                document.addEventListener('click', function (ev) {
                  var t = ev.target
                  var tag = (t && t.tagName) ? String(t.tagName).toLowerCase() : '?'
                  var cls = ''
                  try { cls = String((t && t.className) || '').slice(0, 44) } catch (_) { /* ignore */ }
                  var ann = null
                  try { ann = (t && t.closest) ? !!t.closest('.dsh-ann-num,.dsh-ann-hl,[data-ann-index]') : null } catch (_) { /* ignore */ }
                  var nrows = -1
                  try { nrows = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) { /* ignore */ }
                  window.__dshapClickAt = Date.now()
                  var log = []
                  try { log = JSON.parse(localStorage.getItem('dshap.clickLog') || '[]') } catch (_) { log = [] }
                  if (!log || !log.push) log = []
                  log.push({ t: Date.now(), tag: tag, cls: cls, ann: ann, rows: nrows })
                  if (log.length > 40) log = log.slice(log.length - 40)
                  try { localStorage.setItem('dshap.clickLog', JSON.stringify(log)) } catch (_) { /* ignore */ }
                }, true)
              }
            } catch (_) { /* ignore */ }
            _pv.cv = !!(_st && _st.textContent && _st.textContent.indexOf('content-visibility') !== -1)
            _pv.cvRows = (function () { try { return document.querySelectorAll('[data-chat-flow-kind]').length } catch (_e) { return -1 } })()
          } catch (_e) { /* ignore */ }
          localStorage.setItem('dshap.diag.last', JSON.stringify(_pv))
        } catch (_) { /* ignore */ }
      }

      // ---------- 动作 ----------
      function captureAnchor(text) {
        var anchor = {
          range: null, seqKey: '', rowHead: '', textOffset: -1, turn: -1, rowText: '',
          ctxBefore: '', ctxAfter: '',
        }
        try {
          var sel = window.getSelection()
          if (sel === null || sel.isCollapsed || sel.rangeCount === 0) return anchor
          var live = sel.getRangeAt(0)
          var liveText = live.toString()
          // 选区文本与 settle 快照一致才持有 live range；不一致（选区微变、DOM
          // 被批注芯片等装饰改写）时也绝不返回全空锚——尽力抓行级锚点
          // （seqKey/rowHead），让 locateQuote 在锚点消息内宽松重定位。
          var textMatch = liveText.trim() === text
            || liveText.trim().replace(/\s+/g, ' ') === text.replace(/\s+/g, ' ')
          if (textMatch) {
            anchor.range = live.cloneRange()
          }
          var source = documentSourceOf(live.commonAncestorContainer)
          if (source !== null) {
            anchor.sourceUrl = source.sourceUrl
            anchor.sourcePath = source.sourcePath
            anchor.textOffset = offsetOfRangeInRow(source.root, live) + liveText.indexOf(text)
            return anchor
          }
          var node = live.commonAncestorContainer
          var el = node instanceof Element ? node : (node !== null ? node.parentElement : null)
          // 主视图锚 key 为 data-chat-anchor-key；focus-chat 视图为
          // data-focus-anchor-key，两者等价（消息 seq 锚定）。
          while (el !== null && el !== document.body
            && !el.hasAttribute('data-chat-anchor-key')
            && !el.hasAttribute('data-focus-anchor-key')) {
            el = el.parentElement
          }
          if (el !== null
            && (el.hasAttribute('data-chat-anchor-key') || el.hasAttribute('data-focus-anchor-key'))) {
            anchor.seqKey = el.getAttribute('data-chat-anchor-key')
              || el.getAttribute('data-focus-anchor-key') || ''
            // 2026-11-30 方案A（用户 m01089「建标注时把 seq/turn 存下来」）：
            //   标注那一刻行一定在 DOM 里 → 顺手把轮次号存进条目，以后跳转零推断。
            try {
              var tEl = el
              while (tEl !== null && tEl !== document.body && !tEl.hasAttribute('data-chat-turn')) tEl = tEl.parentElement
              if (tEl !== null && tEl.hasAttribute('data-chat-turn')) {
                var tn = Number(tEl.getAttribute('data-chat-turn'))
                if (isFinite(tn) && tn >= 0) anchor.turn = tn
              }
            } catch (_t0) { /* 拿不到轮次就还是 -1 */ }
            // C 方案（m01283）：建标这一刻把这一整行原文存成快照。重启后不再需要宿主加载
            //   任何一页历史，点条目直接本地渲染这一段。上限 4000 字（正常一步回复远小于此）。
            try {
              var rowAll = String(el.textContent || '').replace(/\s+/g, ' ').trim()
              if (rowAll !== '') anchor.rowText = rowAll.slice(0, 4000)
            } catch (_t1) { /* 快照拿不到不影响标注本身 */ }
            if (textMatch) {
              var itemText = el.textContent || ''
              var realOff = offsetOfRangeInRow(el, live)
              if (realOff >= 0) {
                anchor.textOffset = realOff
                anchor.ctxBefore = itemText.slice(Math.max(0, realOff - 24), realOff)
                anchor.ctxAfter = itemText.slice(realOff + text.length, realOff + text.length + 24)
              }
            }
          }
          var row = assistantRowOf(live.commonAncestorContainer)
          if (row !== null) {
            anchor.rowHead = (row.textContent || '').slice(0, 24)
          }
        } catch (_) { /* 抓取失败则保持空锚 */ }
        return anchor
      }

      function enterEditing() {
        ui.mode = 'editing'
        ui.noteDraft = ''
        ui.error = null
        ui.editingId = null
        ui.pendingAnchor = captureAnchor(ui.quote)
        render()
      }

      /** 点击角标数字 → 重新打开该批注的编辑面板（预填批注内容，可修改后保存）。 */
      function openEditorFor(q) {
        ui.mode = 'editing'
        ui.quote = q.text
        ui.source = q
        // 【同步刀12 第2处 · 2026-12-08】预填前先问便签表（面板的笔只写那张表），
        //   两把 key 都问：这条可能按 pending(P|id) 存，也可能按正文(S|text) 存。
        var _prefill = null
        try {
          if (typeof window.__dshapGetNote === 'function') {
            _prefill = window.__dshapGetNote({ pending: true, id: q.id })
            if (_prefill === null && q.text) _prefill = window.__dshapGetNote({ pending: false, text: String(q.text) })
          }
        } catch (_) { /* ignore */ }
        ui.noteDraft = _prefill !== null ? _prefill : (q.note !== undefined ? q.note : '')
        ui.error = null
        ui.editingId = q.id
        ui.pendingAnchor = null
        var range = locateQuote(q.text, q)
        var rect = range !== null ? range.getBoundingClientRect() : null
        ui.pos = rect !== null && rect.width > 0
          ? placeAbove(rect, 40)
          : { left: 8, top: 8 }
        render()
      }
      // 【第一百零三刀】跳到站后要"显示这条批注的内容"：openEditorFor 在另一个闭包里，
      //   用 window 桥把它接出来（jumpFast 那边只管调用，不复制逻辑）。
      try { window.__dshapOpenEditor = openEditorFor } catch (_oe103) { /* ignore */ }

      /** 组装批注块；只有附带正文时才添加「提问：」分隔标记。 */
      function buildBlock(hasQuestion, onlyList) {
        // 2026-11-30 10:24 「自动携带」不勾时只拼 @ 过的那几条（用户原话「@只进来，其他不会被带进来」）：
        //   传 onlyList＝按这份子集拼，不传＝照旧全量。
        var list = onlyList || ui.quotes
        var n = list.length
        var parts = list.map(function (q, i) {
          var s = (i + 1) + '. ' + quoteWithSource(q).replace(/\n/g, '\n   ')
          if (q.note !== undefined && q.note.trim() !== '') {
            s += '\n   ' + t('block.notePrefix') + q.note.replace(/\n/g, '\n    ')
          }
          return s
        })
        return t(hasQuestion ? 'block.head' : 'block.headOnly', { n: n }) + '\n\n'
          + parts.join('\n\n')
          + '\n\n' + t(hasQuestion ? 'block.format' : 'block.formatOnly', { n: n })
          + (hasQuestion ? '\n\n' + t('block.marker') : '')
      }

      function shouldAttachForEnter(e, draft) {
        return !(e.ctrlKey || e.metaKey) || draft.trim() === ''
      }

      /** 裸斜杠开头的草稿按宿主约定是命令（/goal、/model 等）：
       *  宿主输入机靠「草稿以命令 token 开头」维持命令声明。 */
      function isCommandDraft(draft) {
        return draft.trimStart().charAt(0) === '/'
      }

      /** 合成结束后的保护窗只拦住原本会携带批注的提交。
       *  原生合成信号仍交给宿主编辑器，草稿读取不改动合成文本。 */
      function shouldGuardImeEnter(e) {
        if (imeClearTimer === null || e.isComposing === true || e.keyCode === 229) return false
        var current = readCurrentSessionId()
        if (current === undefined) return false
        try {
          var scoped = sessions.scope(current)
          if (scoped === undefined) return false
          var draft = ctx.conversation.input.for(scoped).state.getSnapshot().draft || ''
          return shouldAttachForEnter(e, draft) && !isCommandDraft(draft)
        } catch (_) { return false }
      }

      /** 提交前把批注块拼进 composer 草稿（随回车一起发送）。
       *  返回 true 表示批注块已在草稿中（本次刚拼入，或之前已拼入未发送）。 */
      function attachAndSend(e) {
        var current = readCurrentSessionId()
        if (current === undefined) {
          console.warn('[annotation] 无法确定当前会话，批注未拼入草稿')
          showToast(t('toast.noSession'))
          return false
        }
        try {
          var scoped = sessions.scope(current)
          if (scoped === undefined) {
            console.warn('[annotation] 当前会话 scope 不可用，批注未拼入草稿')
            showToast(t('toast.noSession'))
            return false
          }
          var shell = ctx.conversation.input.for(scoped)
          var st = shell.state.getSnapshot()
          var draft = st.draft || ''
          // 「自动携带批注」开关（2026-11-26 用户要求）：不勾＝不自动拼入每轮对话；
          // 只有草稿里显式出现「@」（把批注 @ 到对话里）时才拼，其余原样发送。
          // 2026-11-30 10:24 修「@一条却全带进来」（用户原话「@只进来…其他的是不会被带进来的呀」）：
          //   不勾时只拼引文真出现在草稿里的那几条；一条都没@到就整个不拼。
          var _onlyMentioned = null
          if (!((typeof window.__dshapIsAutoAttach === 'function') ? !!window.__dshapIsAutoAttach() : true)) {
            if (draft.indexOf('@') === -1) return false
            _onlyMentioned = []
            for (var _mi = 0; _mi < ui.quotes.length; _mi++) {
              var _mt = String((ui.quotes[_mi] && ui.quotes[_mi].text) || '').replace(/\s+/g, ' ').trim()
              if (_mt !== '' && draft.replace(/\s+/g, ' ').indexOf(_mt.slice(0, 40)) !== -1) _onlyMentioned.push(ui.quotes[_mi])
            }
            if (_onlyMentioned.length === 0) { console.log('[annotation] 草稿有@但没有批注引文命中，不拼块'); return false }
          }
          if (!shouldAttachForEnter(e, draft)) return false
          // 斜杠命令不拼批注（issue #20）：批注块前置会破坏命令 token 前缀，
          // 宿主 watchClaim 释放声明后 /goal 被降级为普通消息；后置追加则会
          // 把块原样并入命令参数。命令草稿原样放行，批注保留待下一条消息。
          if (isCommandDraft(draft)) {
            showToast(t('toast.skipCommand'))
            return false
          }
          // 草稿已含批注块（上次追加未发送）→ 不重复追加（zh/en 双哨兵）。
          if (hasAnnotationBlock(draft)) {
            annotationAttached = true
            return true
          }
          var hasQuestion = draft.trim() !== ''
          var block = buildBlock(hasQuestion, _onlyMentioned)
          shell.setDraft(block + (hasQuestion ? '\n' + draft : ''))
          annotationAttached = true
          console.log('[annotation] 批注块已拼入草稿，回车将随消息发送（' + ui.quotes.length + ' 条）')
          return true
        } catch (err) {
          console.warn('[annotation] 批注拼稿失败：', err)
          showToast(t('toast.attachFail') + (err && err.message ? err.message : err))
          return false
        }
      }

      // 批注保存/删除完成后把焦点还给 composer 输入框（光标在末尾），
      // 用户可直接回车发送，无需再点一下输入框。
      // preventScroll：长会话中选中文字时输入框可能在视口外，默认 focus
      // 会强制滚动页面（视觉上"卡一下"）；延迟一帧让卡片关闭动画先完成，
      // 焦点回归更平滑。
      function focusComposer() {
        var input = document.querySelector('[data-composer-card] [data-composer-input]')
        if (!(input instanceof HTMLElement) || !input.isContentEditable) return
        requestAnimationFrame(function () {
          if (!input.isConnected) return
          input.focus({ preventScroll: true })
          var selection = window.getSelection()
          if (selection !== null) {
            selection.selectAllChildren(input)
            selection.collapseToEnd()
          }
        })
      }

      function saveAnnotation() {
        var text = ui.quote
        if (text === '') { ui.error = t('error.noSelection'); render(); return }
        var note = ui.noteDraft.trim()
        // 编辑已有批注（点击角标进入）：按 id 更新批注内容。
        if (ui.editingId !== null) {
          for (var ei = 0; ei < ui.quotes.length; ei++) {
            if (ui.quotes[ei].id === ui.editingId) {
              ui.quotes[ei].note = note
              // 【同步刀11 第3处 · 2026-12-08】这里原本只改内存里那条，大纲面板读的是便签表 ⇒ 正文改了大纲不动。
              //   现在同一拍也写进那张表（key 与面板算的完全一致：pending→P|id，已发送→S|text）⇒ 双向同步。
              try {
                if (typeof window.__dshapSetNote === 'function') {
                  // 两把 key 都写：列表里这条可能按 pending(P|id) 显示，也可能已发送回灌后按正文(S|text) 显示，
                  //   只写一把会错配 ⇒ 冗余一条，保证哪个都能查到。
                  window.__dshapSetNote({ pending: true, id: ui.quotes[ei].id }, note)
                  if (ui.quotes[ei].text) window.__dshapSetNote({ pending: false, text: String(ui.quotes[ei].text) }, note)
                }
              } catch (_) { /* ignore */ }
              ui.editingId = null
              ui.pendingAnchor = null
              ui.noteDraft = ''
              ui.error = null
              writeCurrentPendingQuotes()
              closeToolbar()
              updateChip()
              // 2026-11-30 用户点名「第一个标记不显示，从第二个开始才显示」：保存/编辑这类
              //   出生动作走的异步合并帧+签名比对，新条目锚点还没登记时签名可能不变 → 首条漏画。
              //   出生即作废签名+同步重画（与跳转落点同一套已验证姿势），后续滚动路径不受影响。
              markersSig = null
              renderMarkers(true)
              focusComposer()
              return
            }
          }
          ui.editingId = null
        }
        if (!ui.quotes.some(function (q) { return q.text === text && (q.sourceUrl || '') === (ui.pendingAnchor && ui.pendingAnchor.sourceUrl || '') })) {
          var a = ui.pendingAnchor || { range: null, seqKey: '', rowHead: '', textOffset: -1, ctxBefore: '', ctxAfter: '' }
          ui.quotes.push({
            id: 'q-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            text: text,
            note: note,
            range: a.range,
            ...(a.sourceUrl ? { sourceUrl: a.sourceUrl, sourcePath: a.sourcePath } : {}),
            seqKey: a.seqKey,
            rowHead: a.rowHead,
            textOffset: a.textOffset,
            turn: (typeof a.turn === 'number' && a.turn >= 0) ? a.turn : -1,
            snap: String(a.rowText || ''),
            ctxBefore: a.ctxBefore,
            ctxAfter: a.ctxAfter,
          })
          // 【刀①补2 2026-12-03 · 用户「所有标的颜色都对应不上，现在都是一个颜色」】
          //   定罪：弹窗里那排色块只写全局笔色 dshap.color(:1470)，而「每条各色的色表」全插件仅两处会写
          //   （面板取色器 :5414 / 编辑框画笔 :6264）→ 新增批注从来没往色表里写过色，
          //   正文与大纲双双掉进哈希兜底 ＝ 每条都不是用户选的色。保存即固化当时笔色。
          try {
            var _pen0 = readColor()
            if (_pen0 && /^#[0-9a-fA-F]{3,8}$/.test(String(_pen0))) rememberItemColor(text, String(_pen0))
          } catch (_) { /* ignore */ }
          // 方案A：把「锚键 → 轮次」单独落一张表，重启后不依赖纤维推断也能按轮次直达。
          try {
            if (a.seqKey && typeof a.turn === 'number' && a.turn >= 0) {
              var tm = {}
              try { tm = JSON.parse(localStorage.getItem(turnsKey()) || '{}') || {} } catch (_tm0) { tm = {} }
              // 【seq 同存刀 2026-12-08 · v1.7.88】用户读数（截图那张蓝框）「进入新的对话，他都随便点，
              //   它都要弹出这个框来（⏳ 只在视野附近 501 行里找这条…）」＋「重新开的对话里面，如果以前
              //   有标注的话，总点不出来」＋「存缓存…切换或重启 DeepSeek Harness 都能去到该去的位置，
              //   不用每一次都那样重新的去计算」。
              //   量到的断点：这张表原来只存 `锚键→轮号`，**没存宿主直达要的 seq**；而 hostNavJump
              //   （@L4840 起）只认从 React 纤维现取的 seq —— 刚打开一个对话时纤维里只有窗口内那几十行
              //   ⇒ seq 取不到 ⇒「宁可不跳」（第九十刀）⇒ 掉到第八十六刀 ±250 行兜底 ⇒ 弹框＋点不出来。
              //   现在建标那一刻顺手用 annResolveAnchor(锚键) 把 seq 一起问出来存进去——那一刻那一行
              //   就在页上，解析得到。值形状 `<轮号>` 升级为 `{t:轮号, s:seq}`；**读侧两种都认**，
              //   旧数据不迁移、不丢（老条目照旧按轮号走老路，新出生的条目起就带 seq）。
              var _sq1788 = -1
              try { var _ra1788 = annResolveAnchor(String(a.seqKey)); if (_ra1788 && typeof _ra1788.seq === 'number' && _ra1788.seq > 0) _sq1788 = _ra1788.seq } catch (_r1788) { _sq1788 = -1 }
              tm[a.seqKey] = _sq1788 > 0 ? { t: a.turn, s: _sq1788 } : a.turn
              var tks = Object.keys(tm)
              if (tks.length > 400) { for (var ti = 0; ti < tks.length - 400; ti++) delete tm[tks[ti]] }
              localStorage.setItem(turnsKey(), JSON.stringify(tm))
            }
          } catch (_tm1) { /* 落盘失败不影响标注本身 */ }
        }
        writeCurrentPendingQuotes()
        ui.pendingAnchor = null
        ui.noteDraft = ''
        ui.error = null
        closeToolbar()
        updateChip()
        // 同上（2026-11-30「第一个标记不显示」）：新批注出生这一刻强制同步重画，
        //   不等合并帧、不靠签名变化碰运气。第一条当场可见。
        markersSig = null
        renderMarkers(true)
        focusComposer()
      }

      function removeQuote(id) {
        // 【垃圾桶失效修复 2026-12-07 用户原话「这个按钮之前是没有作用的，失效了」】
        // 旧版只滤内存 ui.quotes，盘上 dshap.items.<sid> 一条没删；而 markerListFor() 每帧都会
        //   loadRestored() 问盘上要 ⇒ 当帧消失、下一帧原样复活（与「一键清空」当年同款病，见 :3222）。
        var _rmTxt = ''
        try {
          var _allRm = (ui.quotes || []).concat(restoredItems || [])
          for (var rqi = 0; rqi < _allRm.length; rqi++) {
            if (String(_allRm[rqi].id) === String(id)) { _rmTxt = String(_allRm[rqi].text || ''); break }
          }
        } catch (_) { /* ignore */ }
        // 【2026-12-07 运行时读数定案】控制台实测：点了垃圾桶 → 墓碑写了、items 桶「一个字节都没变」。
        //   真因＝列表显示的是截断/加工过的串，与桶里存的原文不全等 ⇒ 旧版全等匹配一条都命中不了。
        //   现在：同 id ∪ 全等 ∪ 互为包含（≥8 字才允许包含，防误删短句）。
        function delHit(it) {
          try {
            if (!it) return false
            if (String(it.id) === String(id)) return true
            var t = String(it.text || '')
            if (t === '' || _rmTxt === '') return false
            if (t === _rmTxt) return true
            if (t.length >= 8 && _rmTxt.length >= 8) {
              if (t.indexOf(_rmTxt) >= 0 || _rmTxt.indexOf(t) >= 0) return true
            }
            return false
          } catch (_) { return false }
        }
        // 【删除探针 2026-12-07】同一假设连错三次，停止推断，把命中数直接打到屏幕上：
        //   内存q=ui.quotes 命中 / 恢复r=restoredItems 命中 / 盘d=本会话桶命中 / 文=拿到的原文前段
        try {
          var _nQ = (ui.quotes || []).filter(delHit).length
          var _nR = (restoredItems || []).filter(delHit).length
          var _nD = 0
          var _rkP = restoredStoreKey()
          if (_rkP !== '') {
            var _aP = []
            try { _aP = JSON.parse(localStorage.getItem(_rkP) || '[]') } catch (_) { _aP = [] }
            _nD = (_aP || []).filter(delHit).length
          }
          console.log('[删除探针] id=' + String(id) + ' 内存=' + _nQ + ' 恢复=' + _nR + ' 盘=' + _nD + ' 键=' + _rkP + ' 文=' + String(_rmTxt).slice(0, 40))
          if (typeof showToast === 'function') {
            showToast('删除探针 内存' + _nQ + ' / 恢复' + _nR + ' / 盘' + _nD + '　文[' + String(_rmTxt).slice(0, 12) + ']')
          }
        } catch (_) { /* ignore */ }
        if (_rmTxt !== '') addTomb(_rmTxt)   // 【墓碑表】先记账，再动手删
        ui.quotes = ui.quotes.filter(function (q) { return !delHit(q) })
        try {
          restoredItems = (restoredItems || []).filter(function (it) { return !delHit(it) })
        } catch (_) { /* ignore */ }
        // 直接从盘上那把桶剔（内存可能没装全）：读桶 → 按 delHit 过滤 → 被剔的原文记墓碑 → 写回。
        try {
          var _rkDisk = restoredStoreKey()
          if (_rkDisk !== '') {
            var _arrD = []
            try { _arrD = JSON.parse(localStorage.getItem(_rkDisk) || '[]') } catch (_) { _arrD = [] }
            if (_arrD && _arrD.length) {
              var _keepD = []
              for (var dj = 0; dj < _arrD.length; dj++) {
                if (delHit(_arrD[dj])) { try { if (_arrD[dj].text) addTomb(String(_arrD[dj].text)) } catch (_) {} ; continue }
                _keepD.push(_arrD[dj])
              }
              if (_keepD.length !== _arrD.length) {
                annSetLS(_rkDisk, JSON.stringify(_keepD))
                persistRestored._sig = JSON.stringify(_keepD)
                loadRestored._loadedKey = _rkDisk
                try { console.log('[删除] 桶内剔除 ' + (_arrD.length - _keepD.length) + ' 条，剩 ' + _keepD.length) } catch (_) {}
              }
            }
          }
        } catch (_) { /* ignore */ }

        // 显式重写本会话桶：这是用户明确的删除，不适用「防半份盖写」守卫（它守的是切会话空快照）。
        // 只碰 restoredStoreKey() 这一把桶 —— 别的对话不受影响。
        try {
          var _rkDel = restoredStoreKey()
          if (_rkDel !== '') {
            var _keepDel = []
            var _seenDel = {}
            var _srcDel = (restoredItems || []).concat(ui.quotes || [])
            for (var di = 0; di < _srcDel.length && _keepDel.length < 200; di++) {
              var dit = _srcDel[di]
              if (!dit || !dit.text || _seenDel[dit.text]) continue
              _seenDel[dit.text] = 1
              _keepDel.push({ id: String(dit.id || ('R|' + dit.text)), text: String(dit.text), note: String(dit.note || ''), seqKey: String(dit.seqKey || ''), rowHead: String(dit.rowHead || ''), turn: (typeof dit.turn === 'number' && dit.turn >= 0) ? dit.turn : -1, snap: String(dit.snap || ''), textOffset: typeof dit.textOffset === 'number' ? dit.textOffset : -1 })
            }
            annSetLS(_rkDel, JSON.stringify(_keepDel))
            persistRestored._sig = JSON.stringify(_keepDel)
            loadRestored._loadedKey = _rkDel
            try { dshapStoreInvalidate() } catch (_) { /* ignore */ }
          } else {
            try { console.log('[隔离] 无sid：本次删除只改内存，不落盘') } catch (_) { /* ignore */ }
          }
        } catch (_) { /* ignore */ }
        writeCurrentPendingQuotes()
        updateChip()
        render()
        // 同上（2026-11-30）：删除后编号要立刻连续重排，同步画不给合并帧留窗口
        markersSig = null
        renderMarkers(true)
        // 面板正在显示时同步重建：否则删掉的条目还留在面板里，必须重新 hover 才消失。
        if (tipOwner === chipLayer) showChipTip()
      }

      function closeToolbar() {
        if (ui.mode === 'closed') return
        clearSettle()
        ui.mode = 'closed'
        ui.error = null
        ui.busy = false
        ui.lastKey = ''
        ui.editingId = null
        render()
      }

      // ---------- 输入框旁的批注标签（N 条批注 · 悬浮看全部内容） ----------
      // 「N 条批注」那颗的显示开关（配色窗口里那行）：'0' = 不显示。默认显示（键不存在＝显示）。
    function chipHidden () { try { return window.localStorage.getItem('dshap.chip.visible') === '0' } catch (eCh) { return false } }
    var chipLayer = document.createElement('div')
      chipLayer.setAttribute('data-annotation-chip', '')
      chipLayer.style.cssText = 'position:fixed;z-index:10;display:none;align-items:center;gap:4px;height:24px;padding:0 10px;border-radius:12px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:12px;color:var(--dsw-alias-label-primary);cursor:default;animation:dsh-ann-pop .12s var(--ds-ease-in-out, ease);'
      document.body.appendChild(chipLayer)
      var tipLayer = document.createElement('div')
      tipLayer.setAttribute('data-annotation-tip-layer', '')
      document.body.appendChild(tipLayer)
      // tipLayer 是三类悬浮面板（输入框胶囊 / 气泡标签 / 回复芯片）共享的单例容器。
      // 记录当前面板的归属元素：任何清空都必须指名归属，无归属清空会误杀用户
      // 正在观看的面板——宿主 layout mutation 会高频触发 updateChip，面板刚显示
      // 就被抹掉（表现为「芯片显示内容后直接消失」）。
      var tipOwner = null
      function clearTip(owner) {
        if (owner !== undefined && tipOwner !== owner) return
        tipLayer.textContent = ''
        tipOwner = null
      }
      function presentTip(owner, el) {
        tipLayer.textContent = ''
        tipLayer.appendChild(el)
        tipOwner = owner
      }
      // 共享容器的监听器只注册一次（sharedTipMouseEnter / sharedTipMouseLeave）。
      // 气泡标签与回复芯片会被反复重建：原先每个面板在 mouseenter 里都往共享容器
      // 追加一对监听器却从不移除，每重建一代净增两个闭包（持有已废弃的 grace 定时器
      // 与被移出 DOM 的触发元素）。这里改为两处固定监听器 + 一个「当前面板的关闭钩子」
      // 指针（tipActiveHide），由面板在 mouseenter 时登记，真正关闭后解除。
      var tipActiveHide = null
      function sharedTipMouseEnter() {
        if (tipActiveHide === null) return
        tipActiveHide.keep()
      }
      function sharedTipMouseLeave() {
        if (tipActiveHide === null) return
        tipActiveHide.hide()
      }
      tipLayer.addEventListener('mouseenter', sharedTipMouseEnter)
      tipLayer.addEventListener('mouseleave', sharedTipMouseLeave)
      var observedComposer = null
      var composerObserver = typeof ResizeObserver === 'function'
        ? new ResizeObserver(onLayoutChange)
        : null

      /** 待发送胶囊必须让开整个输入区：队列的「立即发送」按钮在卡片上方
       *  的 dock 内（#60）。优先稳定的 data hook，旧宿主认完整 CSS local，
       *  不能误中 composerSeatInner；没有 seat 的宿主仍以输入卡片为锚。 */
      function composerSeatOf(card) {
        var seat = card.closest('[data-composer-seat]')
        if (seat !== null) return seat
        for (var el = card.parentElement; el !== null; el = el.parentElement) {
          if (/(^|\s)\S*_composerSeat(\s|$)/.test(el.getAttribute('class') || '')) return el
        }
        return card
      }

      function updateChip() {
        if (ui.quotes.length === 0) {
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        chipLayer.textContent = ''
        var b = document.createElement('b')
        b.style.cssText = 'color:var(--dsw-alias-text-accent,#4c9aff);font-weight:700;'
        b.textContent = String(ui.quotes.length)
        chipLayer.appendChild(b)
        chipLayer.appendChild(document.createTextNode(plural('chip.count', ui.quotes.length)))
        var card = document.querySelector('[data-composer-card]')
        var seat = card === null ? null : composerSeatOf(card)
        if (seat !== observedComposer) {
          if (composerObserver !== null) composerObserver.disconnect()
          observedComposer = seat
          // 队列增加/展开时卡片尺寸可能完全不变，要观察包含 dock 的 seat。
          if (composerObserver !== null && seat !== null) composerObserver.observe(seat)
        }
        if (card === null) {
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        var r = card.getBoundingClientRect()
        if (r.width === 0 || r.height === 0 || r.right <= 0 || r.bottom <= 0
          || r.left >= window.innerWidth || r.top >= window.innerHeight) {
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        // display:none 时 offsetWidth 为 0；先显示再量，首帧也能正确对齐长文案。
        chipLayer.style.display = chipHidden() ? 'none' : 'flex'
        var w = chipLayer.offsetWidth || 80
        var h = chipLayer.offsetHeight || 24
        var top = Math.min(r.top, seat.getBoundingClientRect().top) - h - 6
        // 不能把胶囊钳回 seat 内而遮住队列控件；空间恢复后下一次布局刷新会重显。
        if (top < 8) {
          chipLayer.style.display = 'none'
          clearTip(chipLayer)
          return
        }
        // 2026-11-27 用户读数「移到红框位置」：红框＝输入卡右上角那颗圆形按钮**左边的空白**。
        // 上一刀改成贴最左（r.left+10）跑得太远 → 改成右对齐但让开那颗钮（约 56px）。
        // 【第一百五十五刀·挪到中间】用户原话【这3个按钮，就直接挪到中间来吧，中间这一块干扰最少，放到我画的红框的位置】。
        //   「自动重启／立即总结」两颗是读这颗的矩形贴到它左边的（thought-chain client.js:550-556），
        //   所以这颗居中＝三颗整行跟着居中，不需要另建容器。top 一字未动（截图读数：红框与它们同一横带，只差水平位置）。
        //   历史：2026-11-27 曾贴最右让开圆钮 56px；本次按用户新位置改成输入卡几何居中。
        var __xwRowLeft = function (mySel, myW) {
          // 【一排整体居中·与 thought-chain lib/client.js 的 xwRowLeft 同逻辑，改顺序必须两边一起改】
          //   左→右固定顺序：倒计时框 → 自动重启 → 立即总结 → N条批注；不在场的不计入总宽 ⇒ 剩下的自动重排。
          try {
            var XW_ROW = ['[data-xw-delaybox]', '[data-xw-autorbtn]', '[data-xw-cbtn]', '[data-annotation-chip]'];
            var items = [], k = -1, i, el, wd, total, vw, x;
            for (i = 0; i < XW_ROW.length; i++) {
              if (XW_ROW[i] === mySel) { k = items.length; items.push(myW || 80); continue; }
              el = document.querySelector(XW_ROW[i]);
              if (!el || el.style.display === 'none') continue;
              items.push(el.offsetWidth || 80);
            }
            if (k < 0) return null;
            total = 0;
            for (i = 0; i < items.length; i++) total += items[i];
            total += 8 * Math.max(0, items.length - 1);
            vw = document.documentElement.clientWidth || window.innerWidth || 1200;
            x = Math.max(8, Math.round((vw - total) / 2));
            for (i = 0; i < k; i++) x += items[i] + 8;
            return x;
          } catch (e) { return null; }
        };
        var __xwChipL = __xwRowLeft('[data-annotation-chip]', w);
        chipLayer.style.left = (__xwChipL === null ? Math.max(8, r.left + (r.width - w) / 2) : __xwChipL) + 'px'
        chipLayer.style.top = top + 'px'
      }

      // 悬停宽限：标签与面板间有间隙，鼠标跨越间隙的瞬间不在任何元素上——
      // 离开后给 250ms 宽限期，期间进入面板则取消关闭（官方 HoverCard 的
      // pointer-grace 同款思路），同时杜绝闪烁循环。
      //
      // 但固定 250ms 只是「赌手快」：面板定位是 r.bottom + 6 或 r.top - h - 6，
      // 与触发元素之间有 6px 间隙，指针停在间隙里把宽限走满，面板照样消失；
      // 触摸板细调或系统卡顿更容易命中。这里改成确定性判定：宽限到点时复查
      // **实时**指针位置，只要还在「触发元素 + 面板 + 间隙容差」的并集内就不关闭。
      //
      // 必须用实时坐标：mouseleave 事件的 clientX/clientY 是离开那一刻的，
      // 250ms 后再拿它判断会读到过期位置，等于没判。
      var TIP_GAP_TOLERANCE = 10
      var livePointerX = null
      var livePointerY = null
      function onTipPointerMove(e) {
        livePointerX = e.clientX
        livePointerY = e.clientY
      }
      document.addEventListener('pointermove', onTipPointerMove, true)
      function pointerInsideRect(r) {
        if (r === undefined || r === null) return false
        if (livePointerX === null || livePointerY === null) return false
        return livePointerX >= r.left - TIP_GAP_TOLERANCE && livePointerX <= r.right + TIP_GAP_TOLERANCE
          && livePointerY >= r.top - TIP_GAP_TOLERANCE && livePointerY <= r.bottom + TIP_GAP_TOLERANCE
      }
      /** 实时指针是否仍在任一已展开面板内（含间隙容差）。 */
      function pointerWithinTipLayer() {
        for (var i = 0; i < tipLayer.childNodes.length; i++) {
          var node = tipLayer.childNodes[i]
          if (node.nodeType !== 1 || typeof node.getBoundingClientRect !== 'function') continue
          if (pointerInsideRect(node.getBoundingClientRect())) return true
        }
        return false
      }
      /** 关不关面板的统一判据：指针还在面板上或触发元素上就保持展开。 */
      function shouldKeepTipOpen(trigger) {
        if (pointerWithinTipLayer()) return true
        if (trigger === undefined || trigger === null) return false
        if (typeof trigger.getBoundingClientRect !== 'function') return false
        return pointerInsideRect(trigger.getBoundingClientRect())
      }
      var hoverGrace = null
      // 触发元素由调用方传入：面板留在 DOM 里时指针常常停在触发元素上
      // （还没移进面板），只判面板矩形会误关。
      function scheduleHide(trigger) {
        if (hoverGrace !== null) clearTimeout(hoverGrace)
        hoverGrace = setTimeout(function () {
          hoverGrace = null
          if (shouldKeepTipOpen(trigger)) return
          releaseActiveTip()
          clearTip(chipLayer)
        }, 250)
      }
      function cancelHide() {
        if (hoverGrace !== null) { clearTimeout(hoverGrace); hoverGrace = null }
      }
      /** 面板已真正关闭时解除登记：此后共享容器上的 mouseenter/leave 不再有对象可派发。 */
      function releaseActiveTip() {
        tipActiveHide = null
      }
      chipLayer.addEventListener('mouseenter', function () {
        cancelHide()
        showChipTip()
        tipActiveHide = { keep: cancelHide, hide: function () { scheduleHide(chipLayer) } }
      })
      chipLayer.addEventListener('mouseleave', function () { scheduleHide(chipLayer) })

      // B1（2026-10-17）：同一个「批注浮层」原本被写了两份（chip 提示 / 气泡标签提示），抽成这一处。
      // 只搬结构、不改字面量：两份的 cssText 与文案 key 原样保留，因此外观零变化。
      var ANN_TIP_BOX_CSS = 'position:fixed;z-index:1160;box-sizing:border-box;width:300px;max-width:calc(100vw - 16px);padding:10px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:12px;color:var(--dsw-alias-label-primary);'
      var ANN_TIP_NUM_CSS = 'display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;margin-right:6px;border-radius:9px;background:var(--dsw-alias-text-accent,#4c9aff);color:#fff;font-size:12px;font-weight:700;'
      function buildAnnTip(opts) {
        var list = (opts && opts.items) || []
        var el = document.createElement('div')
        el.className = 'dsh-ann-tip'
        el.style.cssText = ANN_TIP_BOX_CSS
        var head = document.createElement('div')
        head.style.cssText = 'font-weight:600;margin-bottom:6px;'
        head.textContent = t(opts.titleKey, { n: list.length })
        el.appendChild(head)
        for (var i = 0; i < list.length; i++) {
          var it = list[i]
          var item = document.createElement('div')
          item.style.cssText = 'padding:6px 0;border-top:1px solid var(--dsw-alias-border-strong,#444);'
          var num = document.createElement('span')
          num.style.cssText = ANN_TIP_NUM_CSS
          num.textContent = String(i + 1)
          var body = document.createElement('span')
          body.style.cssText = 'font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary);'
          body.textContent = opts.textOf(it, i)
          item.appendChild(num)
          item.appendChild(body)
          var nt = opts.noteOf ? opts.noteOf(it, i) : ''
          if (nt) {
            var note = document.createElement('div')
            note.style.cssText = 'font-size:12px;color:var(--dsw-alias-label-secondary);margin:2px 0 0 22px;word-break:break-word;'
            note.textContent = t('tip.notePrefix') + truncate(nt, 60)
            item.appendChild(note)
          }
          if (opts.onDelete) {
            var del = document.createElement('button')
            del.type = 'button'
            del.textContent = t('tip.del')
            del.style.cssText = 'margin-left:8px;background:transparent;border:1px solid rgba(255,107,107,.4);color:#ff8a8a;border-radius:6px;font-size:12px;cursor:pointer;padding:7px 10px;'
            ;(function (one) {
              del.addEventListener('click', function (ev) {
                ev.stopPropagation()
                opts.onDelete(one)
              })
            })(it)
            item.appendChild(del)
          }
          el.appendChild(item)
        }
        return el
      }

      function showChipTip() {
        if (ui.quotes.length === 0) return
        var el = buildAnnTip({
          titleKey: 'tip.title',
          items: ui.quotes,
          textOf: function (q) { return truncate(quoteWithSource(q), 100) },
          noteOf: function (q) { return (q.note !== undefined && q.note.trim() !== '') ? q.note : '' },
          onDelete: function (q) { removeQuote(q.id) }
        })
        presentTip(chipLayer, el)
        var r2 = chipLayer.getBoundingClientRect()
        var w2 = 300
        var gap = 8
        // 浮窗只允许出现在正文可见区里（避开会话头部与整块输入区）：批注条数多
        // 时先把它限制在这个高度内、内部滚动——否则十来个批注会把浮窗顶出屏幕
        // 或压到输入框上，看起来就是"浮窗显示错乱"。
        var topLimit = gap
        var heads = hostHeaderRects()
        for (var hi = 0; hi < heads.length; hi++) {
          if (r2.left + w2 <= heads[hi].left || r2.left >= heads[hi].right) continue
          if (heads[hi].bottom + gap > topLimit) topLimit = heads[hi].bottom + gap
        }
        var bottomLimit = window.innerHeight - gap
        var seats = hostComposerRects()
        for (var si = 0; si < seats.length; si++) {
          if (r2.left + w2 <= seats[si].left || r2.left >= seats[si].right) continue
          if (seats[si].top - gap < bottomLimit) bottomLimit = seats[si].top - gap
        }
        var room = Math.round(r2.top - gap - topLimit)
        if (room < 120) room = Math.round(bottomLimit - r2.bottom - gap)
        room = Math.max(80, room)
        el.style.maxHeight = room + 'px'
        el.style.overflowY = 'auto'
        var h2 = Math.min(el.offsetHeight || 120, room)
        var top = r2.top - h2 - gap
        if (top < topLimit) top = r2.bottom + gap
        if (top + h2 > bottomLimit) top = bottomLimit - h2
        el.style.left = Math.max(8, Math.min(r2.left, window.innerWidth - w2 - 8)) + 'px'
        el.style.top = Math.round(Math.max(topLimit, top)) + 'px'
        el.style.width = w2 + 'px'
      }

      // ---------- 发送完成监听（草稿从有内容变空 → 清空批注集） ----------
      var inputUnsub = null
      // 仅当批注块真正拼入过草稿（用户按过回车）才在草稿清空时清除批注，
      // 避免普通草稿编辑（打字后删字）误触发「已发送」判定而清空批注集。
      var annotationAttached = false
      var inputWatchTimer = null
      function tryWatchInputDraft(id) {
        try {
          var sc = sessions.scope(id)
          if (sc === undefined) return false
          var sh = ctx.conversation.input.for(sc)
          if (sh === undefined || sh === null || typeof sh.state.subscribe !== 'function') return false
          var hadDraft = false
          inputUnsub = sh.state.subscribe(function () {
            var d = (sh.state.getSnapshot().draft || '').trim()
            var wasHad = hadDraft
            hadDraft = d !== ''
            if (ui.quotes.length === 0) return
            // 发送完成：草稿从有内容变空 → 脚标消失、编号下次从 1 开始；
            // 同时在刚发出的用户消息气泡上贴「N 条批注」标签。
            if (wasHad && d === '' && annotationAttached) {
              var sentItems = ui.quotes.map(function (q) {
                return { text: quoteWithSource(q), note: q.note || '' }
              })
              ui.quotes = []
              annotationAttached = false
              writeCurrentPendingQuotes()
              clearTip(chipLayer)
              updateChip()
              renderMarkers()
              pendingDeco.push({ items: sentItems })
              kickDecorate()
            }
          })
          return true
        } catch (_) { inputUnsub = null; return false }
      }
      // 发送清空只认这里的「草稿有→空」迁移（装饰扫描不再兜底，见 decorateAll）。
      // 插件可能先于会话加载完成：current 未定、scope/input 尚不可用时订阅会失败，
      // 必须每秒重试直到挂上，否则一次发送的清空被漏掉，已发送的批注会永远留在
      // 待发送集里，之后每次 Enter 都重新拼进草稿。
      function watchInputDraft() {
        if (inputWatchTimer !== null) { clearInterval(inputWatchTimer); inputWatchTimer = null }
        if (typeof inputUnsub === 'function') { inputUnsub(); inputUnsub = null }
        // 会话切换时旧 scope 的订阅由上层先释放，这里只负责挂上当前会话；
        // 切换后若 scope 尚不可用，仍靠下方的 1s 重试补齐（同 watchInputDraft 原有语义）。
        // 注意：切换后必须重新订阅新会话的草稿，否则“草稿有→空”的发送清空权威会
        // 继续监听旧会话，新会话发送后待发送批注永远不清（每次 Enter 重复拼稿）。
        var id = readCurrentSessionId()
        if (id !== undefined && tryWatchInputDraft(id)) return
        inputWatchTimer = setInterval(function () {
          var cur = readCurrentSessionId()
          if (cur !== undefined && tryWatchInputDraft(cur)) {
            clearInterval(inputWatchTimer)
            inputWatchTimer = null
          }
        }, 1000)
      }

      /** 把批注块文本从用户消息气泡里藏掉（模型消息内容不受影响）：
       *  用户气泡是纯文本渲染（MessageText，单个文本节点），
       *  找到最后一个「\n提问：」（老格式回退「\n问题：」），
       *  保留其后的用户问题，整块批注文本从 DOM 移除。
       *  返回是否成功（内容未渲染完时返回 false，轮询稍后重试）。 */
      function hideAnnotationBlock(row) {
        try {
          var bubble = row.querySelector('[class*="bubble"]')
          if (bubble === null) return false
          var nodes = []
          var full = ''
          var walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT)
          var n
          while ((n = walker.nextNode()) !== null) {
            nodes.push(n)
            full += n.nodeValue || ''
          }
          // 纯批注用完整首尾文案识别，避免原文中的「提问：」被误当成正文分隔符。
          // 语言列表取自词典本身：多一种语言（ru）就自动多一条识别路径。
          var annotationOnly = Object.keys(STR).some(function (lang) {
            return full.indexOf(dictVal(lang, 'block.headOnly')) === 0
              && full.trimEnd().endsWith(dictVal(lang, 'block.formatOnly'))
          })
          if (annotationOnly) {
            nodes.forEach(function (node) { node.nodeValue = '' })
            return true
          }
          // 标记定位：当前语言优先（zh「提问：」/ en「Ask:」，均先带「\n」再裸匹配），
          // 另兼容另一语言与「问题：」老格式，保证历史消息跨语言切换可解析。
          var markers = blockMarkers()
          var marker = -1
          var markerStr = ''
          for (var p = 0; p < markers.length && marker === -1; p++) {
            var idx = full.lastIndexOf(markers[p])
            if (idx !== -1) { marker = idx; markerStr = markers[p] }
          }
          if (marker === -1) return false
          // 连同分隔标记一起切掉，保留其后的问题。
          var skip = markerStr.length
          // 定位到具体文本节点。
          var pos = 0
          var ti = -1
          var inner = 0
          for (var j = 0; j < nodes.length; j++) {
            var len = (nodes[j].nodeValue || '').length
            if (marker < pos + len) { ti = j; inner = marker - pos; break }
            pos += len
          }
          if (ti === -1) return false
          // 去掉标记及其前的所有内容，保留其后的问题。
          nodes[ti].nodeValue = (nodes[ti].nodeValue || '').slice(inner + skip).replace(/^\s+/, '')
          for (var m2 = ti - 1; m2 >= 0; m2--) {
            if (nodes[m2].parentNode !== null) nodes[m2].parentNode.removeChild(nodes[m2])
          }
          // 清理空元素。
          var empties = bubble.querySelectorAll('div,span,p')
          for (var e = 0; e < empties.length; e++) {
            var em = empties[e]
            if (em.parentNode !== null && (em.textContent || '').trim() === '') em.remove()
          }
          return true
        } catch (err) {
          console.warn('[annotation] 气泡隐藏手术失败：', err)
          return false
        }
      }

      /** 从气泡文本反解析批注条目（用于刷新后旧消息的 hover 内容）。 */
      function parseItemsFromBubble(row) {
        try {
          var b = row.querySelector('[class*="bubble"]')
          var text = (b ? b.textContent : '') || ''
          var mi = -1
          for (var mk = 0; mk < PARSE_MARKERS.length; mk++) {
            var pmi = text.lastIndexOf(PARSE_MARKERS[mk])
            if (pmi > mi) mi = pmi
          }
          if (mi !== -1) text = text.slice(0, mi)
          var nl = text.indexOf('\n\n')
          var body = nl === -1 ? '' : text.slice(nl + 2)
          var out = []
          // 2026-11-30 第二刀（用户读数「清空后新建第一个号是6」）：从正文「批注：」块复活
          //   的条目以前**不过墓碑闸**，被清空/删除的旧批注定格在历史消息里，每次刷新都长回来
          //   占号。这里按与大纲同一口径过滤：dshap.hidden.<sid>，键 'S|'+原文。
          var _hidMap = {}
          try {
            var _sidH = ''
            try { _sidH = String(readCurrentSessionId() || '') } catch (_) { _sidH = '' }
            if (_sidH === '') { try { _sidH = window.sessionStorage.getItem('dshap.anonSid') || 'unknown' } catch (_) { _sidH = 'unknown' } }
            var _hp = JSON.parse(localStorage.getItem('dshap.hidden.' + _sidH))
            if (_hp !== null && typeof _hp === 'object') _hidMap = _hp
          } catch (_) { /* 拿不到隐藏表就不过滤（行为同改前） */ }
          var parts = body.split('\n\n')
          for (var i = 0; i < parts.length; i++) {
            var mm = /^(\d+)\.\s*([\s\S]*)$/.exec(parts[i])
            if (mm === null) continue
            var item = mm[2]
            var note = ''
            var nm = /\n\s*(?:批注：|Note:|Примечание:)\s*([\s\S]*)$/.exec(item)
            if (nm !== null) { note = nm[1].trim(); item = item.slice(0, nm.index) }
            var _txtF = item.replace(/\n   /g, '\n').trim()
            if (_hidMap['S|' + _txtF] === 1) continue
            out.push({ text: _txtF, note: note })
          }
          return out
        } catch (_) { return [] }
      }

      /** 在用户气泡上贴「批注 ×N」标签（hover 显示条目内容）。 */
      function attachBubbleTag(row, items) {
        if (row.querySelector('[data-annotation-bubble-tag]') !== null) return
        var bubble = row.querySelector('[class*="bubble"]') || row
        var tag = document.createElement('span')
        tag.setAttribute('data-annotation-bubble-tag', '')
        tag.textContent = t('bubble.tag', { n: items.length })
        tag.style.cssText = 'display:inline-flex;align-items:center;height:20px;padding:0 8px;margin:4px 0 0 4px;border-radius:10px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));color:var(--dsw-alias-label-secondary);font-family:var(--dsw-font-family,system-ui);font-size:12px;cursor:default;'
        ;(function (list) {
          tag.addEventListener('mouseenter', function () {
            tipActiveHide = { keep: bubbleKeep, hide: bubbleHide }
            var el = buildAnnTip({
              titleKey: 'bubble.title',
              items: list,
              textOf: function (it) { return truncate(cleanQuoteLabel(it.text), 50) },
              noteOf: function (it) { return it.note !== '' ? it.note : '' }
            })
            presentTip(tag, el)
            var r2 = tag.getBoundingClientRect()
            var w2 = 300
            var h2 = el.offsetHeight || 120
            var left = Math.max(8, Math.min(r2.left, window.innerWidth - w2 - 8))
            var top = r2.bottom + 6
            if (top + h2 > window.innerHeight - 8) top = r2.top - h2 - 6
            el.style.left = left + 'px'
            el.style.top = Math.max(8, top) + 'px'
            el.style.width = w2 + 'px'
          })
          var bubbleGrace = null
          function bubbleHide() {
            if (bubbleGrace !== null) clearTimeout(bubbleGrace)
            bubbleGrace = setTimeout(function () {
              bubbleGrace = null
              if (shouldKeepTipOpen(tag)) return
              releaseActiveTip()
              clearTip(tag)
            }, 250)
          }
          function bubbleKeep() {
            if (bubbleGrace !== null) { clearTimeout(bubbleGrace); bubbleGrace = null }
          }
          // 只登记关闭钩子，不再往共享 tipLayer 上追加监听器（见 tipActiveHide 注释）
          tag.addEventListener('mouseleave', bubbleHide)
        })(items)
        tag.__annotationItems = items
        bubble.appendChild(tag)
        console.log('[annotation] 气泡已贴批注标签 ×' + items.length)
      }

      /** 发送完成时暂存批注数据（供气泡 hover 面板使用）。 */
      var pendingDeco = []

      // ---------- 助手回复中的「Annotation N：」→ 悬浮批注芯片 ----------

      /** 找到该回复行之前最近一条携带批注标签的用户消息的条目数据。 */
      function findPrevAnnotationItems(row) {
        var rows = allMessageRows()
        var idx = rows.indexOf(row)
        if (idx === -1) return null
        for (var i = idx - 1; i >= 0; i--) {
          var tag = rows[i].querySelector('[data-annotation-bubble-tag]')
          if (tag !== null && Array.isArray(tag.__annotationItems) && tag.__annotationItems.length > 0) {
            return tag.__annotationItems
          }
        }
        return null
      }

      /** 扫描所有已结束流式输出的助手行：把「Annotation N：」替换为可悬浮芯片。 */
      /** 流式 mutation 批次的芯片装饰限流: 前导 + 500ms 拖尾, 每批次最多触发一次
       *  增量扫描(只扫助手行), 代替逐批全文档 decorateAll。 */
      var lastAssistantDecorate = 0
      var assistantDecorateTimer = null
      function scheduleAssistantDecorate() {
        var now = performance.now()
        if (now - lastAssistantDecorate >= 500) {
          lastAssistantDecorate = now
          decorateAssistantAnnotations()
          return
        }
        if (assistantDecorateTimer !== null) return
        assistantDecorateTimer = setTimeout(function () {
          assistantDecorateTimer = null
          lastAssistantDecorate = performance.now()
          decorateAssistantAnnotations()
        }, 500 - (now - lastAssistantDecorate))
      }

      function decorateAssistantAnnotations() {
        if (typingQuiet()) return 0 // 第八十二刀·输入优先闸（全量扫助手行的入口，打字时让路）
        var hits = 0   // 2026-11-27 性能刀：回报本轮真干了活的行数，供兜底定时器判断"空闲"
        var rows = assistantRows()
        for (var i = 0; i < rows.length; i++) {
          var el = rows[i]
          if (!isAssistantRow(el) && !isFocusAssistantRow(el)) continue
          // 新版 data-streaming 标记在 AssistantMarkdown 内部元素上（行元素
          // 本身没有）——必须查行内，否则流式输出途中就把「Annotation N：」
          // 替换成芯片，与 React 正在更新的文本节点冲突，整条回复可能渲染
          // 异常（表现为看不到回复消息）。
          if (el.hasAttribute('data-streaming') || el.querySelector('[data-streaming]') !== null) continue
          if (el.querySelector('[data-annotation-reply-chip]') !== null) continue
          if ((el.textContent || '').indexOf('Annotation') === -1) continue
          var items = findPrevAnnotationItems(el)
          // 拿不到条目数据就干脆不生成芯片，保留原文「Annotation N：」——
          // 一个 hover 只显示「未找到对应批注条目」的占位芯片没有任何价值。
          if (items === null || items.length === 0) continue
          decorateAnnotationLabels(el, items)
          hits++
        }
        return hits
      }

      /** 在行内所有文本节点中找「Annotation N：」（不区分大小写），替换为芯片。 */
      function decorateAnnotationLabels(row, items) {
        var re = /Annotation[\s\u200b\u200c\u200d\u00ad]*(\d+)[\s\u200b\u200c\u200d\u00ad]*[:：]?/gi
        // 先快照所有文本节点，再逐个处理：遍历中途修改树会让 TreeWalker
        // 指针失效（处理完第一个节点后遍历就断了）——这是「只有第一个
        // Annotation 变成芯片」的根因。
        var nodes = []
        var walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
        var n
        while ((n = walker.nextNode()) !== null) nodes.push(n)
        var done = 0
        for (var i = 0; i < nodes.length; i++) {
          n = nodes[i]
          if (n.parentNode === null) continue
          var v = n.nodeValue || ''
          re.lastIndex = 0
          if (!re.test(v)) continue
          var frag = document.createDocumentFragment()
          var last = 0
          re.lastIndex = 0
          var m
          var replaced = 0
          while ((m = re.exec(v)) !== null) {
            if (m.index > last) frag.appendChild(document.createTextNode(v.slice(last, m.index)))
            var num = parseInt(m[1], 10)
            var item = items[num - 1]
            // 编号越界（比如模型自己在思考里写了「Annotation 5：」，实际只有 3 条）
            // 不是真正的逐条回应：原文照旧，不生成芯片。
            if (item !== undefined) {
              frag.appendChild(makeReplyChip(num, item))
              replaced++
              done++
            } else {
              frag.appendChild(document.createTextNode(m[0]))
            }
            last = m.index + m[0].length
          }
          // 一个都没真正替换时绝不碰 DOM：否则 replaceChild 会用一个内容相同的
          // 新节点换上，产生 childList mutation → MutationObserver → 全量装饰 →
          // 再替换…… 自激成死循环，把客户端主线程打满。
          if (replaced === 0) continue
          if (last < v.length) frag.appendChild(document.createTextNode(v.slice(last)))
          n.parentNode.replaceChild(frag, n)
        }
        // 匹配不到完整「Annotation N：」时静默：正文里出现 annotation 这个词
        // （模型自己的措辞、英文注解说明等）本来就不该产生任何日志。
        if (done > 0) {
          console.log('[annotation] 回复批注芯片 ×' + done, row.querySelectorAll('[data-annotation-reply-chip]').length + ' 个元素')
        }
      }

      /** 构造「Annotation N」芯片（hover 显示该批注的原文与批注内容）。
       *  `item` 必定存在：调用方只在编号能对应到批注条目时才生成芯片。 */
      function makeReplyChip(num, item) {
        var chip = document.createElement('span')
        chip.setAttribute('data-annotation-reply-chip', '')
        chip.style.cssText = 'display:inline-flex;align-items:center;height:20px;padding:0 6px;margin:0 2px;border-radius:10px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));color:var(--dsw-alias-text-accent,#4c9aff);font-family:var(--dsw-font-family,system-ui);font-size:12px;font-weight:600;cursor:default;vertical-align:middle;'
        chip.textContent = 'Annotation ' + num
        var grace = null
        function hide() {
          if (grace !== null) clearTimeout(grace)
          grace = setTimeout(function () {
            grace = null
            if (shouldKeepTipOpen(chip)) return
            releaseActiveTip()
            clearTip(chip)
          }, 250)
        }
        function keep() {
          if (grace !== null) { clearTimeout(grace); grace = null }
        }
        chip.addEventListener('mouseenter', function () {
          tipActiveHide = { keep: keep, hide: hide }
          var el = document.createElement('div')
          el.className = 'dsh-ann-tip'
          el.style.cssText = 'position:fixed;z-index:1160;width:320px;max-width:calc(100vw - 16px);padding:10px 12px;border-radius:12px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:12px;color:var(--dsw-alias-label-primary);'
          var head = document.createElement('div')
          head.style.cssText = 'font-weight:600;margin-bottom:6px;'
          head.textContent = t('reply.headWithQuote', { n: num })
          el.appendChild(head)
          var quote = document.createElement('div')
          quote.style.cssText = 'font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);word-break:break-word;padding:6px 8px;border-radius:8px;background:rgba(127,127,127,.12);'
          quote.textContent = truncate(cleanQuoteLabel(item.text), 140)
          el.appendChild(quote)
          if (typeof item.note === 'string' && item.note !== '') {
            var note = document.createElement('div')
            note.style.cssText = 'font-size:12px;color:var(--dsw-alias-text-accent,#4c9aff);margin-top:6px;word-break:break-word;'
            note.textContent = t('reply.notePrefix') + truncate(item.note, 80)
            el.appendChild(note)
          }
          presentTip(chip, el)
          var r2 = chip.getBoundingClientRect()
          var w2 = 320
          var h2 = el.offsetHeight || 100
          var left = Math.max(8, Math.min(r2.left, window.innerWidth - w2 - 8))
          var top = r2.bottom + 6
          if (top + h2 > window.innerHeight - 8) top = r2.top - h2 - 6
          el.style.left = left + 'px'
          el.style.top = Math.max(8, top) + 'px'
          el.style.width = w2 + 'px'
        })
        chip.addEventListener('mouseleave', hide)
        return chip
      }

      /** 全局轮询装饰：找所有「携带批注块但未装饰」的用户气泡 → 隐藏批注块 + 贴标签。
       *  不依赖发送事件链：异步渲染、刷新后的历史消息都能被覆盖。 */
      // 【第十四刀·2026-12-04 切片刀】原话「一卡它并不是说跳不到要去的位置，而整个 DeepSeek Harness 给直接卡死」。
      //   读数两条：① 面板 `decorateAll 546ms rows=7796 work=0`（扫 7796 行、一件活没干成）；
      //   ② 盘上对比中午那份(13:54)与现在 —— 扫全量的调用次数一模一样(allMessageRows 5/anchorQSA 9/decorate 3)
      //   ⇒ **不是代码变了，是同一套 O(行数) 扫描踩在越来越大的会话上**，正好对上"上午不卡、下午卡死"。
      //   调度器每 ≥120ms 就允许同步跑一遍，而一遍要 546ms ⇒ 队列永远排不完 = 主线程烧满
      //   （本文件下面那条旧注释自己就写着这个症状：「把主线程烧满——表现就是客户端卡死、什么都点不动」）。
      //   改法：一整遍切成 ≤DA_SLICE 行的小片，一片跑完立刻交还主线程，下一片 setTimeout(0) 续跑；
      //   游标只在一整遍扫完后归零 ⇒ 每一遍仍然扫到所有行，只是摊开，不再有 546ms 的整块。
      var DA_SLICE = 260
      var _daCur = -1
      var _daSweepWork = 0
      // 【第三十九刀·2026-12-05 摊薄刀】裁剪生效时 kept≪all（实测 83/9402），每拍扫 83 行就
      //   满足 `_daCur < 0`，于是下面这个 O(全部助手行) 的 decorateAssistantAnnotations 被
      //   从"一整遍扫完才跑一次"变成"每拍都跑"。实测代价：slowTicks 每 ~250ms 一条
      //   decorateAll 240~304ms（work=0，白跑），freeze 记到 inPlug=8389ms / ms=9632ms。
      //   裁过时按 DA_ANN_MS 摊薄（不裁时仍是一整遍一次，原行为不动）。
      var _daAnnAt = 0
      var DA_ANN_MS = 3000
      // 【第八十二刀·2026-12-06 输入优先闸】用户原话「跳转过程标注不刷新也必须能打字，这是底线」
      //   + 「之前好像没有这个鬼毛病，跳转一卡输入框就跟着锁死」。
      //   盘上读数：大会话 rows=11040；贴标注全量扫描单次 240~546ms；卡顿时长任务连发
      //   16.7s / 7.3s / 2.7~3.1s×十几条。键盘活动后 700ms 内，所有重型装饰入口直接让路
      //   （不取行、不读 rect、不扫 DOM），停止输入后下一拍自然恢复（tick 不停、数据不丢）。
      //   退让口：localStorage dshap.typemute='0' 恢复旧行为。
      function typingQuiet() {
        try {
          if (localStorage.getItem('dshap.typemute') === '0') return false
          // 【第八十七刀·2026-12-06】用户原话：「把跳转和输入彻底拆开 —— 它跳它的，我打我的」。
          //   跳转进行中（点下去后 8 秒窗口内），所有重型装饰入口一律让路：这期间主线程
          //   只留给宿主搬窗口和输入框，标记晚一点出现可以接受，打字卡死不可以。
          //   窗口在 jumpFast 命中时被清零（到站即恢复装饰）。
          try {
            var _jm87 = window.__dshapJumpMode | 0
            if (_jm87 > 0) {
              if (Date.now() < _jm87) {
                window.__dshapJumpMute = (window.__dshapJumpMute | 0) + 1
                try { localStorage.setItem('dshap.jumpMuteStat', String(window.__dshapJumpMute)) } catch (_js87) { /* ignore */ }
                return true
              }
              window.__dshapJumpMode = 0
            }
          } catch (_jmE) { /* ignore */ }
          var ka = window.__dshapKeyAt
          if (!ka) return false
          var since = Date.now() - ka
          if (since < 0 || since > 700) return false
          window.__dshapTypingMute = (window.__dshapTypingMute | 0) + 1
          try { localStorage.setItem('dshap.typemuteStat', String(window.__dshapTypingMute)) } catch (_s) { /* ignore */ }
          return true
        } catch (_tq) { return false }
      }
      function decorateAll() {
        try { window.__dshapMark && window.__dshapMark('decorateAll') } catch (_m) { /* ignore */ }
        if (window.__dshapMark) window.__dshapMark('decorateAll')
        if (window.__dshapFused && window.__dshapFused()) return 0 // 第三十六刀·熔断
        if (partOff('deco')) return 0 // 第三十八刀·分块闸（归因用，dshap.offParts）
        if (typingQuiet()) return 0 // 第八十二刀·输入优先闸（用户在打字，全量装饰让路）
        // 【第一百刀·2026-12-06 空转退避】盘上读数（重启后 18 秒窗口，`dshap.longTasks`）：
        //   25 条长任务全部 73~179ms，其中 `n.decorateAll` 高达 **81~103 次** ⇒ decorateAll
        //   每约 175ms 就被叫一次、每次占 74ms ⇒ 主线程四成时间在扫地，输入框偶发丢键。
        //   而同一个窗口 `dshap.cullStat` 是 kept 53 / all 10584 ⇒ 裁剪是生效的，行不是问题，
        //   **被叫得太频**才是问题。做法：一整趟扫完发现这趟一件活都没干（work===0），
        //   连续 3 趟就退避 1.5 秒再回来；只要有一趟真干活就立刻归零。
        //   退让口：localStorage dshap.decoidle='0'。
        try {
          if (window.__dshapDecoBackoff > Date.now() && localStorage.getItem('dshap.decoidle') !== '0') return 0
        } catch (_di0) { /* ignore */ }
        // 【第五十刀·2026-12-05 跳远落地静默期】盘上读数 cvAutoOff {ms:16219, plugTop:"decorateAll=3335", rows:10100}
        //   ⇒ 跳远命中的那一拍，宿主刚把行数从几百挂到 10100，我的 700ms 行缓存必然失效：这一拍既要
        //   querySelectorAll 全扫 22 万节点属性，又要 cullNearby 二分读 25 次 getBoundingClientRect——
        //   而读屏外行的 rect 等于命令浏览器把省下的布局全补回来（v1.7.35 反向优化同一病根）。
        //   做法：命中后置 __dshapLandPause，静默期内 decorateAll 整拍跳过（不取行、不读 rect），
        //   让宿主先把行挂完、布局先稳定；代价＝批注标号晚约 2.5 秒出现，界面不再卡。
        //   关掉的口子：localStorage `dshap.landPause` = '0'。
        // 【补链刀 2026-12-08】用户原话「切回来再去找信息时……到那个地方却是空的，没有渲染出之前标注的
        //   地方」。实测这道闸是**断链**的：本函数在下面就 return 0，而自己那条补排调用在 :11749（闸的
        //   **后面**），静默期内的每一拍因此＝既没画、也没安排下一次再画；页面若静止（切回对话、跳转
        //   落地后不再有新 mutation）就永远空着，直到滚一下或再点一次才出来。
        //   做法＝return 之前先排一次"到点自动补画"，用 __dshapLandRetry 去重（只排一张，不叠）。
        //   时长跟着闸自己走（到它过期 +80ms），不擅自改那两个置位值（:5088=15s / :6062=2.5s 各有来历）。
        try {
          if (window.__dshapLandPause > Date.now() && localStorage.getItem('dshap.landPause') !== '0') {
            if (!window.__dshapLandRetry) {
              window.__dshapLandRetry = 1
              var _lpWait = Math.max(120, window.__dshapLandPause - Date.now() + 80)
              setTimeout(function () {
                window.__dshapLandRetry = 0
                try { scheduleDecorateAll() } catch (_lpr) { /* ignore */ }
              }, _lpWait)
            }
            return 0
          }
        } catch (_) { /* ignore */ }
         var _da0 = Date.now()
        var work = 0   // 2026-11-27 性能刀：本轮真改动了 DOM 的行数（0＝页面没新东西，兜底可退避）
        try {
          // 第三十九刀·分段计时：下一轮读数要能分辨"取行+强制布局"与"助手行扫描"各占多少
          var _segRowsMs = 0
          var _segAnnMs = 0
          var _r0 = Date.now()
          var rows = allMessageRows(true)
          _segRowsMs = Date.now() - _r0
          // 裁过＝这一段是"看得见＋上下 2000px"，跨拍索引会指错行 ⇒ 游标不复用，每拍只处理这一段
          var _culled = !!(window.__dshapCullStat && window.__dshapCullStat.applied && window.__dshapCullStat.kept < window.__dshapCullStat.all)
          if (_culled || _daCur < 0 || _daCur >= rows.length || decorateAll._daLast !== rows[rows.length - 1]) { _daCur = rows.length - 1; _daSweepWork = 0 }
          decorateAll._daLast = _culled ? null : rows[rows.length - 1]
          var _daLo = Math.max(-1, _daCur - DA_SLICE)
          for (var i = _daCur; i > _daLo; i--) {
            var el = rows[i]
            if (el.hasAttribute('data-pending-steering')) continue
            if (el.querySelector('[data-annotation-bubble-tag]') !== null) continue
            var b = el.querySelector('[class*="bubble"]')
            if (b === null || !hasAnnotationBlock(b.textContent || '')) continue
            // 最新一条优先消费发送时暂存的数据；其余从气泡文本反解析（须在隐藏前）。
            var items = null
            var fromSend = false
            if (i === rows.length - 1 && !_culled && pendingDeco.length > 0) { items = pendingDeco[0].items; fromSend = true }
            if (items === null || items.length === 0) { items = parseItemsFromBubble(el); fromSend = false }
            if (!hideAnnotationBlock(el)) continue // 内容未渲染完 → 留给下轮（发送暂存数据不弹出）
            if (fromSend) pendingDeco.shift()
            attachBubbleTag(el, items)
            work++
            // 2026-10-16 ③：同一批条目也登记给正文标记系统 —— 重启/重开对话后靠这里
            // 把色块和编号重新画出来（以前这份只喂给悬停面板，所以一重启就没了）。
            try { registerRestoredItems(items, el) } catch (_) { /* 恢复失败不影响正常功能 */ }
            // 这里绝不清空待发送批注：DOM 层面无法区分「刚发送的消息」与「会话
            // 切换/刷新后重新渲染的历史消息」，历史消息重装饰曾被误判为已发送而
            // 清空刚恢复的待发送批注（issue #28 复测）。发送清空的唯一权威是
            // watchInputDraft 的「草稿有→空」迁移，其初始化时序洞由订阅重试补齐。
          }
          _daCur = _daLo
          if (_daCur < 0) {
            // 助手回复：把「Annotation N：」变为可悬浮的批注芯片（内容取自最近一条带批注的用户消息）。
            //   第十四刀：挪到"一整遍扫完"才跑 —— 它自己也要扫行，跟着每片跑＝白扫几十遍。
            //   第三十九刀：裁剪让"一整遍"缩短到 83 行 ⇒ 上面那句又被打破，必须再按时间摊薄。
            //   判定器：_probes\ann_throttle_probe.cjs
            var _aNow = Date.now()
            if (!_culled || _aNow - _daAnnAt >= DA_ANN_MS) {
              _daAnnAt = _aNow
              var _a0 = Date.now()
              work += decorateAssistantAnnotations()
              _segAnnMs = Date.now() - _a0
            }
            _daSweepWork += work
            work = _daSweepWork
            // 【第一百刀】这一趟真干了几件活：0 件＝空转，连续 3 趟空转就退避 1.5 秒。
            try {
              if (work === 0) {
                decorateAll._idle = (decorateAll._idle || 0) + 1
                if (decorateAll._idle >= 3) {
                  decorateAll._idle = 0
                  window.__dshapDecoBackoff = Date.now() + 1500
                  try { localStorage.setItem('dshap.decoIdleStat', JSON.stringify({ backoffAt: Date.now(), ts: Date.now() })) } catch (_di1) { }
                }
              } else {
                decorateAll._idle = 0
              }
            } catch (_di2) { /* ignore */ }
          } else if (typeof setTimeout === 'function') {
            // 还有没扫完的行：交还主线程，下一片排到队尾（不是同步递归，绝不连轴）
            setTimeout(function () { try { scheduleDecorateAll() } catch (_) { /* ignore */ } }, 0)
          }
        } catch (err) {
          _daCur = -1   // 第十四刀：出过一次错就归零重扫，绝不让游标卡在坏处再也不动
          console.warn('[annotation] 装饰扫描失败：', err)
        }
        try { if (window.__dshTickCost) window.__dshTickCost('decorateAll', Date.now() - _da0, 'work=' + work + ' q=' + (_segRowsMs || 0) + ' a=' + (_segAnnMs || 0)) } catch (_) { /* ignore */ }
        return work
      }

      var decoTimer = null
      /** 全量装饰的合并调度：首个批次立即执行（气泡隐藏要赶在浏览器绘制前，
       *  否则会闪一下批注块），紧随其后的批次合并进 120ms 窗口。
       *  原因：装饰本身会改宿主 DOM（贴标签、换芯片、切气泡文本）并再次触发
       *  MutationObserver，一条回复上的多次替换会在长会话里滚成高频全量扫描，
       *  把主线程烧满——表现就是客户端卡死、什么都点不动。 */
      var decorateAllPending = null
      var lastDecorateAllAt = 0
      function scheduleDecorateAll() {
        var now = performance.now()
        if (now - lastDecorateAllAt >= 120) {
          lastDecorateAllAt = now
          decorateAll()
          return
        }
        if (decorateAllPending !== null) return
        decorateAllPending = setTimeout(function () {
          decorateAllPending = null
          lastDecorateAllAt = performance.now()
          decorateAll()
        }, 120)
      }
      // 2026-11-27 性能刀「多用几下后会很卡」：兜底轮询原来是**永久每秒一次全量扫描**，
      // 而每行的成本（行内 querySelector ×2 ＋ textContent 全文本拼接）随会话长度线性增长
      // ——会话越长、每秒烧的主线程越多。改成空闲退避：连续 3 轮零改动就降到 5s 一轮，
      // MutationObserver 一有相关变化立刻 wakeDecorate() 回到 1s（标记出现仍然即时上色，零延时）。
      var decoIdleRounds = 0
      var decoFastMs = 1000
      var decoSlowMs = 5000
      var decoCurMs = 1000
      function setDecoRate(ms) {
        if (decoTimer === null || decoCurMs === ms) return
        decoCurMs = ms
        clearInterval(decoTimer)
        decoTimer = setInterval(decoTick, ms)
      }
      // 2026-11-28 「不显示标注了」实测根因：decorateAll 里一行只要贴过
      // [data-annotation-bubble-tag] 就 continue（L5524），永远不会再走
      // registerRestoredItems —— 而正文色块/编号的数据全靠那一行喂。于是标记一旦随
      // 重绘／虚拟列表回收丢掉，就再也补不回来，盘上表现就是 work 恒为 0、n 一直涨。
      // 补一条复活路：本轮零改动且清单为空时，拿页面上现成标签自带的清单重新登记。
      function reviveFromTags() {
        var n = 0
        try {
          var tags = document.querySelectorAll('[data-annotation-bubble-tag]')
          for (var i = 0; i < tags.length; i++) {
            var its = tags[i].__annotationItems
            if (!its || !its.length) continue
            var rowEl = null
            try { rowEl = tags[i].closest('[data-chat-flow-kind], [data-time-hover-root]') } catch (_) { /* ignore */ }
            try { registerRestoredItems(its, rowEl); n++ } catch (_) { /* ignore */ }
          }
        } catch (_) { /* ignore */ }
        return n
      }
      // 极简遥测：13:45 版原本没有这套东西（回滚时才发现"眼睛"被一起滚掉了）。每 20 轮写一把
      // dshap.p2，离线可读。判据：rounds 在涨＝循环活着；items>0 且 revived 有数＝清单真补上了。
      var pulseRounds = 0, pulseWork = 0, pulseRevive = 0
      function writePulse() {
        try {
          var rowsN = 0
          try { rowsN = allMessageRows().length } catch (_) { /* ignore */ }
          localStorage.setItem('dshap.p2', JSON.stringify({
            t: Date.now(), rounds: pulseRounds, work: pulseWork, revived: pulseRevive,
            items: (typeof restoredItems === 'undefined' ? -1 : restoredItems.length),
            tags: document.querySelectorAll('[data-annotation-bubble-tag]').length,
            rows: rowsN
          }))
        } catch (_) { /* ignore */ }
      }
      // 【第六十二刀·2026-12-06】读数发现常驻指纹：长任务里「500ms + 300ms 成对、每 1.085s 重复」
      //   连续 11 秒不断（st 611259→622919），主线程被占约 77%。周期与 decoTimer 的 1000ms
      //   (`decoFastMs`) 吻合，而 decoTick 每轮都调 decorateAll。这里只加计时，不改行为：
      //   每轮 decorateAll 耗时落 dshap.decoStat（n/avg/max/work + 最近 12 条 ≥100ms 明细），
      //   退让口 `localStorage dshap.dstat='0'`。
      var DECO_STAT = { n: 0, tot: 0, max: 0, work: 0, slow: [], w: 0 }
      function dstatDeco(ms, work) {
        try {
          if (localStorage.getItem('dshap.dstat') === '0') return
          DECO_STAT.n++
          DECO_STAT.tot += ms
          if (ms > DECO_STAT.max) DECO_STAT.max = ms
          DECO_STAT.work += (work || 0)
          if (ms >= 100) {
            DECO_STAT.slow.push({ ms: ms, work: work, k: DECO_STAT.n, t: Date.now() })
            if (DECO_STAT.slow.length > 12) DECO_STAT.slow.shift()
          }
          if (Date.now() - DECO_STAT.w > 1500) {
            DECO_STAT.w = Date.now()
            var o = { n: DECO_STAT.n, avg: Math.round(DECO_STAT.tot / DECO_STAT.n), max: DECO_STAT.max, work: DECO_STAT.work, slow: DECO_STAT.slow, t: Date.now() }
            localStorage.setItem('dshap.decoStat', JSON.stringify(o))
            window.__dshapDecoStat = o
          }
        } catch (_) { /* ignore */ }
      }
      function decoTick() {
        var work = 0, _dt0 = Date.now()
        try { work = decorateAll() || 0 } catch (_) { /* ignore */ }
        try { dstatDeco(Date.now() - _dt0, work) } catch (_) { /* ignore */ }
        pulseRounds++
        if (work > 0) {
          decoIdleRounds = 0
          setDecoRate(decoFastMs)   // 有活干 → 立刻回快档
          return
        }
pulseWork += work
        // 死锁复活（用户原话「不显示标注了」）：本轮零改动、清单又是空的 → 说明标记数据
        // 从没喂进来过，就从页面现成的气泡标签把它们捞回来重登记。
        if (work === 0 && restoredItems.length === 0) {
          var rv = reviveFromTags()
          pulseRevive += rv
          if (rv > 0) { decoIdleRounds = 0; setDecoRate(decoFastMs); writePulse(); return }
        }
        if (pulseRounds % 20 === 0) writePulse()
        decoIdleRounds++
        if (decoIdleRounds >= 3) setDecoRate(decoSlowMs)
      }
      function wakeDecorate() {
        decoIdleRounds = 0
        setDecoRate(decoFastMs)
      }
      function kickDecorate() {
        decorateAll()
        if (decoTimer === null) decoTimer = setInterval(decoTick, decoFastMs)
      }

      // ---------- locale 服务（zh/en）订阅与实时回流 ----------
      // locale.subscribe() 触发时：重绘打开中的浮层、更新输入框旁计数与历史气泡标签。
      // 服务缺失（旧 host / 测试环境）时保持 zh，全部功能不变。
      var localeUnsub = null
      function applyLocale() {
        var next = 'zh'
        try {
          if (ctx.locale !== undefined && ctx.locale !== null
            && typeof ctx.locale.getSnapshot === 'function') {
            var snap = ctx.locale.getSnapshot()
            if (snap !== undefined && snap !== null && snap.active) next = String(snap.active)
          }
        } catch (_) { /* keep zh */ }
        if (next === currentLang) return
        setLang(next)
        if (ui.mode !== 'closed') render()
        updateChip()
        // 打开的悬浮面板按新语言关闭（下次 hover 以新语言重建）。
        clearTip()
        var tags = document.querySelectorAll('[data-annotation-bubble-tag]')
        for (var i = 0; i < tags.length; i++) {
          var items = tags[i].__annotationItems
          if (Array.isArray(items)) tags[i].textContent = t('bubble.tag', { n: items.length })
        }
      }
      applyLocale()
      if (ctx.locale !== undefined && ctx.locale !== null
        && typeof ctx.locale.subscribe === 'function') {
        try { localeUnsub = ctx.locale.subscribe(applyLocale) } catch (_) { localeUnsub = null }
      }

      // ---------- 待发送批注按会话恢复 ----------
      // 0.1.6-alpha.2 起选择态已移出 list store：list.subscribe 不再于会话切换时触发。
      // 切换检测三层并行（onSessionSwitch 幂等，重复触发无害）：
      // ① uiSession 的 current source（0.1.7+ 精确；uiSession 晚于插件注册时，
      //    onSessionSwitch 内的惰性探测仍能读到，订阅缺口由轮询兜底）；
      // ② list.subscribe（0.1.6-alpha.2 之前的宿主精确）；
      // ③ 1s 轮询（新宿主上 ② 永不触发、① 缺席时它是唯一触发点）。
      var lastSessionId = readCurrentSessionId()
      ui.quotes = readPendingQuotes(lastSessionId)
      // 2026-10-16 ⑥ 用户复现：**切到别的对话再切回来，正文里的色块+编号就不见了**。
      //   根因：切会话这一刻新会话的消息 DOM 还没渲染完，紧接着那句 renderMarkers() 拿到的是空清单；
      //   之后 decorateAll 见到「已贴标签」的历史行会直接跳过（4051 行），于是**再没有任何东西**
      //   触发一次重画 —— 标记就一直空着。这里补两次延时重画（只多算两次签名，不开新轮询）：
      //   延迟窗口内 DOM 已渲染，markerListFor() 能从上一次贴好的气泡标签里把条目取回来。
      function scheduleMarkerRedraw(ms) {
        try {
          if (typeof setTimeout !== 'function') return
          setTimeout(function () {
            try { decorateAll() } catch (_) { /* 装饰失败不影响重画 */ }
            try { markersSig = null; renderMarkers() } catch (_) { /* ignore */ }
          }, ms)
        } catch (_) { /* ignore */ }
      }
      function onSessionSwitch() {
        var cur = readCurrentSessionId()
        if (cur === lastSessionId) return
        var _swT0 = performance.now() // 2026-12-03 计时探针：量插件这一拍占多少毫秒
        // 【根治刀8 · 2026-12-08】串流的真正动作在这里：换身份的**同一拍**页面上还是上一个对话的
        //   消息节点，decorateAll/registerRestoredItems 会把那些气泡条目认领进内存，紧接着
        //   persistRestored 就按**新 sid** 落盘 ⇒ 旧对话的标注被"坐实"进新对话的桶
        //   （盘上铁证：别的对话的原文躺在 dshap.items.<本对话sid> 里）。
        //   做法＝挂一个 1.2s 拒写闸：这一秒内禁止任何清单落盘，等宿主把页面换成新对话内容、
        //   新对话再从自己的桶 loadRestored 回来。代价（已报备）：切换后 1.2 秒内新建的批注不落盘。
        try {
          window.__dshapNoPersist = true
          if (typeof setTimeout === 'function') setTimeout(function () { try { window.__dshapNoPersist = false } catch (_) { /* ignore */ } }, 1200)
        } catch (_) { /* ignore */ }
        writePendingQuotes(lastSessionId)
        lastSessionId = cur
        if (ui.mode !== 'closed') closeToolbar()
        ui.quotes = readPendingQuotes(cur)
        // 2026-10-16 ③：恢复清单按会话隔离 —— 切会话必须丢掉，否则编号会串会话；
        // 新会话的 DOM 装饰完成后会由 decorateAll 重新登记。
        try { restoredItems = [] } catch (_) { /* ignore */ }
        // 【隔离刀2 2026-12-07 用户「所有功能只对应当前对话，不应互相串流」】
        // 旧注释承诺「切到新对话当场清掉上一份」，盘上一直没有对应动作 —— 这里补上：
        // (1) 匿名身份当场作废：同标签页切对话不再共用同一把 anonSid
        try { window.sessionStorage.removeItem('dshap.anonSid') } catch (_) { /* ignore */ }
        // (2) 回灌/落盘签名一起作废，否则新会话被旧会话的 _loadedKey 挡住、读不到自己那份
        try { loadRestored._loadedKey = null } catch (_) { /* ignore */ }
        try { persistRestored._sig = null } catch (_) { /* ignore */ }
        // (3) 本拍若拿不到 sid，明确不追回（宁缺勿串）
        try { console.log('[隔离] 切会话换身份 sid=' + String(cur || '(空,本拍不落盘)')) } catch (_) { /* ignore */ }
        annotationAttached = false
        // 旧会话未消费的发送暂存作废：留着会被新会话的历史消息误消费（错贴标签）；
        // 旧会话那条消息回切后会由气泡反解析路径重新装饰。
        pendingDeco.length = 0
        ui.noteDraft = ''
        clearTip()
        updateChip()
        watchInputDraft()
        renderMarkers()
        scheduleMarkerRedraw(400)    // DOM 渲染完成后重画一次（覆盖"切回来标记不见了"）
        scheduleMarkerRedraw(1500)   // 再兜一次（慢渲染 / 长会话）
        // 2026-12-03 计时探针：把「插件切会话这一拍的毫秒数」写进 localStorage（盘上 leveldb，重启不丢，我能自己读）。
        try {
          var _ms = Math.round(performance.now() - _swT0)
          var _pk = 'dshap.switchPerf'
          var _pa = []
          try { _pa = JSON.parse(localStorage.getItem(_pk) || '[]') } catch (_) { _pa = [] }
          if (!Array.isArray(_pa)) _pa = []
          _pa.push([Date.now(), _ms])
          if (_pa.length > 40) _pa = _pa.slice(-40)
          localStorage.setItem(_pk, JSON.stringify(_pa))
          // 2026-12-03 补一刀：本插件是纯客户端（没有 host 入口），localStorage 那份被 Electron 独占锁住，
          //   我从外面读不到 ⇒ 同时 POST 给思考链插件的 switch-perf 口，落到 data\switchperf.jsonl 我自己读。
          try {
            fetch('/api/xwide/settings', {
              method: 'POST', credentials: 'include',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: 'switch-perf', ms: _ms })
            }).catch(function () { /* ignore */ })
          } catch (_) { /* ignore */ }
        } catch (_) { /* ignore */ }
      }
      var unsubList = null
      var unsubSession = null
      var switchTimer = null
      try {
        if (sessions.list !== undefined && sessions.list !== null
          && typeof sessions.list.subscribe === 'function') {
          unsubList = sessions.list.subscribe(onSessionSwitch)
        }
      } catch (_) { unsubList = null }
      try {
        var uiSource = currentSessionSource()
        if (uiSource !== null) unsubSession = uiSource.subscribe(onSessionSwitch)
      } catch (_) { unsubSession = null }
      switchTimer = setInterval(onSessionSwitch, 1000)
      function unsubSessionSwitch() {
        try { if (typeof unsubList === 'function') unsubList() } catch (_) { /* ignore */ }
        try { if (typeof unsubSession === 'function') unsubSession() } catch (_) { /* ignore */ }
        if (switchTimer !== null) { clearInterval(switchTimer); switchTimer = null }
      }
      var unsub = unsubSessionSwitch

      watchInputDraft()
      kickDecorate()
      updateChip()

      // ---------- 清理 ----------
      return function () {
        try { colorStudio() } catch (_) { /* ignore */ }
        clearSettle()
        document.removeEventListener('selectionchange', onSelection)
        document.removeEventListener('pointerdown', onDocPointerDown, true)
        document.removeEventListener('keydown', onKeyDown, true)
        document.removeEventListener('pointermove', onTipPointerMove, true)
        document.removeEventListener('pointerdown', onSendPointerDown, true)
        document.removeEventListener('click', onSendKeyboardClick, true)
        document.removeEventListener('compositionstart', markImeComposing, true)
        document.removeEventListener('compositionend', markImeEnded, true)
        document.removeEventListener('pointermove', onTipPointerMove, true)
        if (imeClearTimer !== null) { clearTimeout(imeClearTimer); imeClearTimer = null }
        window.removeEventListener('scroll', onLayoutChange, true)
        window.removeEventListener('resize', onLayoutChange)
        host.removeEventListener('pointerdown', onHostPointerDown)
        observer.disconnect()
        if (typeof unsub === 'function') unsub()
        if (inputWatchTimer !== null) { clearInterval(inputWatchTimer); inputWatchTimer = null }
        if (typeof inputUnsub === 'function') inputUnsub()
        if (typeof localeUnsub === 'function') localeUnsub()
        if (decoTimer !== null) { clearInterval(decoTimer); decoTimer = null }
        if (decorateAllPending !== null) { clearTimeout(decorateAllPending); decorateAllPending = null }
        if (composerObserver !== null) composerObserver.disconnect()
        chipLayer.remove()
        tipLayer.remove()
        host.remove()
        overlay.remove()
        numLayer.remove()
      }
    }

    // 【第五十四刀·2026-12-06 长任务归因器】用户读数原话：「现在还是在那个卡的时候打不了字，之前你改的没有这个问题」
//   ⇒ 卡顿期间主线程被长任务独占，输入事件排队等不到。本刀**不修任何东西**，只把「卡的那一刻是哪个脚本、
//   哪个函数在跑」记进 localStorage，由盘外探针 ldb_dump.cjs 直接读盘——不要求用户碰控制台。
//   阈值 200ms（打字能跟上手时不该出现这种帧）；buffered:true 可回溯本页此前的记录。
//   退让口：localStorage dshap.lag='0'。数据键：dshap.lagStat。仪表整体 try 包住，坏了不影响功能。
try {
  if (localStorage.getItem('dshap.lag') !== '0' && typeof PerformanceObserver === 'function') {
    var _lagBy = {}, _lagWorst = [], _lagN = 0, _lagOver = 0, _lagFlush = 0
    var lagOwn = function (u) {
      if (!u) return '(inline)'
      var m = /node_modules\/([^/]+)\//.exec(u) || /app\.asar[/\\]([^/\\]+)/.exec(u)
      return m ? (m[1] || m[2]) : String(u).split('/').pop().slice(0, 26)
    }
    var lagSink = function () {
      var now = Date.now()
      if (now - _lagFlush < 1500) return
      _lagFlush = now
      var top = Object.keys(_lagBy).map(function (k) { return [k, _lagBy[k]] })
        .sort(function (a, b) { return b[1] - a[1] }).slice(0, 6)
      try {
        localStorage.setItem('dshap.lagStat', JSON.stringify({
          n: _lagN, over: _lagOver, by: top, worst: _lagWorst.slice(-8), t: now
        }))
      } catch (_) { /* 写不进去就丢，不影响功能 */ }
    }
    var _lagSup = PerformanceObserver.supportedEntryTypes || []
    var _lagKind = _lagSup.indexOf('long-animation-frame') >= 0 ? 'long-animation-frame'
      : (_lagSup.indexOf('longtask') >= 0 ? 'longtask' : null)
    if (_lagKind) {
      var _lagPo = new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
          _lagN++
          var d = Math.round(e.duration || 0)
          if (d < 200) return
          _lagOver++
          var scr = []
          var ss = e.scripts || []
          for (var si = 0; si < ss.length; si++) {
            var src = lagOwn(ss[si].sourceURL || ss[si].invoker || '')
            var ms = Math.round(ss[si].duration || 0)
            _lagBy[src] = (_lagBy[src] || 0) + ms
            scr.push(src + ':' + ms + (ss[si].sourceFunctionName ? '#' + String(ss[si].sourceFunctionName).slice(0, 18) : ''))
          }
          _lagWorst.push({ ms: d, blk: Math.round(e.blockingDuration || 0), by: scr.slice(0, 4) })
          if (_lagWorst.length > 20) _lagWorst.shift()
          lagSink()
        })
      })
      _lagPo.observe({ type: _lagKind, buffered: true })
      try { window.__dshapLag = function () { return localStorage.getItem('dshap.lagStat') } } catch (_) { /* ignore */ }
    }
  }
} catch (_) { /* 仪表异常绝不影响批注功能 */ }

// 【第五十七刀·2026-12-06 按键尺子】用户原话「还卡」——而本插件已被读数否掉两次（cv/cull 关着仍卡、
//   harvest avg=1ms、freeze inPlug:0），所以这一刀不再在自己身上找，改成量症状本体：
//   你敲一个键到界面真响应之间隔了多少毫秒。做法：keydown 捕获阶段记 t0，下一个 requestAnimationFrame
//   落地视为"这帧画完了"，dt＝该键的实际响应延迟；同拍抓 DOM 行数/节点数，用来判"是不是 DOM 太大"。
//   只读不拦：不 preventDefault、不 stopPropagation、不改任何行为。
//   退让口：localStorage dshap.keylag='0'；数据落 localStorage dshap.keyLag（我用 leveldb 探针自己读）。
try {
  if (typeof document !== 'undefined' && document.addEventListener) {
    var _kBusy = false, _kT0 = 0, _kStat = { n: 0, slow: 0, max: 0, worst: [] }
    document.addEventListener('keydown', function () {
      try {
        // 【复查修正·第3处】同上：这把按键尺子的活也干完了（实测 n=197、slow:0、max:84ms ⇒ 打字链清白），
        //   但它挂在 keydown 上、**每敲一个键同步写一次 localStorage**——正好压在用户抱怨的那条路径上。
        //   结论已到手，改为默认不启动；要复测：localStorage.setItem('dshap.keylag','1')。
        if (localStorage.getItem('dshap.keylag') !== '1') return
        if (_kBusy) return
        _kBusy = true; _kT0 = Date.now()
        requestAnimationFrame(function () {
          try {
            var dt = Date.now() - _kT0
            _kBusy = false; _kStat.n++; _kStat.max = Math.max(_kStat.max, dt)
            if (dt >= 150) {
              _kStat.slow++
              var rows = 0, nodes = document.getElementsByTagName('*').length
              try { rows = document.querySelectorAll('[data-chat-flow-kind],[data-chat-anchor-key]').length } catch (_) {}
              _kStat.worst.push({ ms: dt, rows: rows, nodes: nodes })
              if (_kStat.worst.length > 8) _kStat.worst.shift()
            }
            localStorage.setItem('dshap.keyLag', JSON.stringify({ n: _kStat.n, slow: _kStat.slow, max: _kStat.max, worst: _kStat.worst, t: Date.now() }))
          } catch (_) { _kBusy = false }
        })
      } catch (_) { /* ignore */ }
    }, true)
  }
} catch (_) { /* 尺子异常绝不影响批注功能 */ }

// 【第五十九刀·2026-12-06 帧尺子】用户原话「点超过激活的就卡」；盘上实测 dshap.longTasks=[] （一个≥200ms
//   的 JS 长任务都没有）＋ dshap.pgStat 空（没进翻页链）⇒ 卡的不是本插件的 JS，也不是翻页轮询。
//   浏览器把 layout/paint 记在**帧间隔**里、不算 JS 长任务，所以这一刀直接量画面：
//   你点一下之后连续采 6 秒 requestAnimationFrame 间隔，记最慢一帧多少毫秒、掉了几帧、当时 DOM 多少行/节点。
//   判读：maxFrame ≥500ms 且 rows 上万 ⇒ 定罪"DOM 太大→排版绘制压死画面"（与我的 JS 无关）；
//         maxFrame 一直 <100ms ⇒ 界面其实没卡，"半天过不去"是**等待宿主挂页没有反馈**，那是另一类问题。
//   只读不拦：不 preventDefault、不改行为。退让口 localStorage dshap.frame='0'；数据落 dshap.frameStat。
try {
  if (typeof document !== 'undefined' && document.addEventListener) {
    var _fRun = false
    document.addEventListener('click', function () {
      try {
        // 【复查修正·第2处】这把帧尺子的活已经干完了（实测 maxFrame:102ms／slowFrames:0，
        //   证明"点击那一刻画面没掉帧"），而它的代价是**每次点击都起一条持续 6 秒、每帧回调的 rAF 循环**。
        //   留着它＝我自己变成界面里的常驻负载，与"别动我的功能"相冲。改为默认不启动，
        //   要复测再开：localStorage.setItem('dshap.frame','1')。
        if (localStorage.getItem('dshap.frame') !== '1') return
        if (_fRun) return
        _fRun = true
        var _ft0 = performance.now(), _worst = 0, _slow = 0, _n = 0, _end = _ft0 + 6000
        var _rows0 = 0, _nodes0 = 0
        try { _rows0 = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) {}
        _nodes0 = document.getElementsByTagName('*').length
        requestAnimationFrame(function tick() {
          try {
            var now = performance.now(), dt = now - _ft0
            _ft0 = now; _n++
            if (dt > _worst) _worst = dt
            if (dt >= 250) _slow++
            // 修自己上一刀的错：原来只在 6 秒采完才落盘，用户回话时还没写完 ⇒ dshap.frameStat 读不到。
            //   现在每 1500ms 节流实时落盘，中途就能读；采满 6 秒再落最后一次（带 done:true）。
            try {
              if (now - (window.__dshapFrameFlush || 0) > 1500) {
                window.__dshapFrameFlush = now
                localStorage.setItem('dshap.frameStat', JSON.stringify({
                  frames: _n, maxFrame: Math.round(_worst), slowFrames: _slow,
                  rows0: _rows0, nodes0: _nodes0, t: Date.now()
                }))
              }
            } catch (_) { /* ignore */ }
            if (now < _end) requestAnimationFrame(tick)
            else {
              _fRun = false
              var _rows1 = 0
              try { _rows1 = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) {}
              localStorage.setItem('dshap.frameStat', JSON.stringify({
                frames: _n, maxFrame: Math.round(_worst), slowFrames: _slow,
                rows0: _rows0, rows1: _rows1, nodes0: _nodes0,
                nodes1: document.getElementsByTagName('*').length, t: Date.now()
              }))
            }
          } catch (_) { _fRun = false }
        })
      } catch (_) { /* ignore */ }
    }, true)
  }
} catch (_) { /* 尺子异常绝不影响批注功能 */ }

exports.name = 'dsh-xwide-annotation'
    /* ===== 【索引层 #2 · 2026-12-25 用户原话「大刀阔斧地改，但所有功能不能失效」】=====
   目的：把「这条标注在第几轮」从每次现推/现扫，变成一次算好、按会话分桶存住。
   为什么不能拿宿主锚点键当地址：盘上实测同一行有三种键写法（纯串×16 / ["…"×22 / group:["…"×27），
     键一变就瞎 ⇒ 退化成逐行扫正文（jumpTrace 实测 sk=11101ms / rows=6821＝你说的"等好久"）。
   红线：① 按 sid 分桶，跨会话绝不互查（P7）；② 只在写入/点击时读，不每拍扫（P4）；
         ③ 整块可关：localStorage.dshap.idx='off' ⇒ 下面全部口返回空，旧链照跑，功能不减。 */
// 【第二百三十五刀·配额写失败不再静吞】盘上读数：全文件 QuotaExceeded 命中 = 0，
//   所有 localStorage.setItem 外面都套着 catch(_) ⇒ 空间满 / 单键过大时你的批注其实没存住，
//   界面一个字都不提示，只能事后发现"我标的东西没了"（错题本 P5 红线：静默失败藏一整天）。
//   现在真正存批注数据的 5 个写点统一走这里：计数 + 首次与每分钟一次的可见告警 + console 原文。
//   探针/颜色/位置那类键丢了不伤数据，一律不动。关提示：localStorage dshap.qwarn='off'（计数照记）
function annSetLS(key, val) {
  try { localStorage.setItem(key, val); return true } catch (e) {
    var st = null
    try { st = window.__dshapQErr } catch (_q0) { }
    if (!st) { st = { n: 0, key: '', ts: 0, told: 0 }; try { window.__dshapQErr = st } catch (_q1) { } }
    st.n++; st.key = String(key); st.ts = Date.now()
    try {
      if (String(localStorage.getItem('dshap.qwarn') || '') !== 'off' && (st.told === 0 || Date.now() - st.told > 60000)) {
        st.told = Date.now()
        // progBar 定义在 apply() 内部，顶层够不着 ⇒ 这里自己插一条极简提示（自带 ✕、12 秒自撤，不常驻）
        try {
          var old = document.getElementById('dshap-qwarn')
          if (old !== null && old.parentNode !== null) old.parentNode.removeChild(old)
          var bar = document.createElement('div')
          bar.id = 'dshap-qwarn'
          bar.setAttribute('style', 'position:fixed;left:50%;transform:translateX(-50%);bottom:96px;z-index:2147483647;' +
            'background:#5a1f1f;color:#fff !important;border:1px solid #b3524e;border-radius:8px;padding:8px 12px;' +
            'font-size:13px;line-height:1.5;max-width:70vw;box-shadow:0 6px 22px rgba(0,0,0,.45);cursor:pointer')
          bar.textContent = '⚠ 本地存储写不进去，这条改动没存住：' + String((e && e.name) || e) + '　✕'
          bar.title = '再点一下关闭本提示（累计失败 ' + st.n + ' 次，最近键 ' + st.key + '）'
          bar.onclick = function () { try { bar.parentNode.removeChild(bar) } catch (_rm0) { } }
          ;(document.body || document.documentElement).appendChild(bar)
          setTimeout(function () { try { if (bar.parentNode !== null) bar.parentNode.removeChild(bar) } catch (_rm1) { } }, 12000)
        } catch (_btq) { }
      }
    } catch (_q2) { }
    try { console.log('[annotation] 本地存储写入失败 key=' + key + ' err=' + String((e && e.name) || e)) } catch (_q3) { }
    return false
  }
}
var ANNIDX = { m: {}, sid: '', dirty: 0 }
function annIdxKey(sid) { return 'dshap.idx.' + String(sid || 'unknown') }
function annIdxLoad(sid) {
  sid = String(sid || 'unknown')
  if (ANNIDX.sid === sid && ANNIDX.m) return ANNIDX.m
  ANNIDX.sid = sid; ANNIDX.m = {}
  try { var r = localStorage.getItem(annIdxKey(sid)); if (r) ANNIDX.m = JSON.parse(r) || {} } catch (_ix0) { ANNIDX.m = {} }
  return ANNIDX.m
}
function annIdxSave() {
  if (!ANNIDX.dirty) return
  try { localStorage.setItem(annIdxKey(ANNIDX.sid), JSON.stringify(ANNIDX.m)); ANNIDX.dirty = 0 } catch (_ix1) { /* 存不下只影响下次省多少，不影响批注本身 */ }
}
window.__dshapAnnIdx = {
  off: function () { try { return String(localStorage.getItem('dshap.idx') || '') === 'off' } catch (_ix2) { return false } },
  // 写：某会话里某条标注的坐标（轮号只在同一会话内有意义 ⇒ 主键带 sid）
  put: function (sid, key, rec) {
    if (this.off() || !key || !rec) return false
    var m = annIdxLoad(sid); var k = String(key); var old = m[k]
    if (old && old.t === rec.t && old.q === rec.q && old.f === rec.f) return false
    m[k] = { t: rec.t, q: rec.q, f: rec.f }; ANNIDX.dirty = 1; annIdxSave(); return true
  },
  // 读：先认条目键，再认原文指纹（fp＝原文前 40 字压掉空白），命中返回 {t,q,f}
  get: function (sid, key, text) {
    if (this.off()) return null
    var m = annIdxLoad(sid); var r = m[String(key || '')]
    if (r) return r
    if (text) {
      var fp = String(text).replace(/\s+/g, '').slice(0, 40)
      if (fp) { for (var k2 in m) { if (m[k2] && m[k2].f === fp) return m[k2] } }
    }
    return null
  },
  count: function (sid) { if (this.off()) return 0; var m = annIdxLoad(sid), n = 0; for (var k in m) n++; return n },
  sidNow: function () { try { return String(window.__dshapSid || '') } catch (_ix3) { return '' } }
}

// 【#7·2026-12-25 一次性迁移】老批注没有归属字段 ⇒ 跨会话守卫判不了、P3 的「说清在哪条对话」出不来。
//   这里按**桶名**给每条补 sid；发现 sid 与桶名不符的（＝真串进来的）不删，整条挪进 dshap.quarantine.<sid>；
//   算不出轮号的（A 类）只列清单进 dshap.migStat 给用户过目，一条都不删（P5）。跑过的桶记 dshap.mig.<桶>=1。
//   关闸：localStorage dshap.migrate='off'
try {
  if (String(localStorage.getItem('dshap.migrate') || '') !== 'off' && String(localStorage.getItem('dshap.migAll') || '') !== '1') {
    var _mk7 = []
    for (var _qi = 0; _qi < localStorage.length; _qi++) {
      var _qk = localStorage.key(_qi)
      if (_qk && _qk.indexOf('dshap.items.') === 0) _mk7.push(_qk)
    }
    var _rep7 = { buckets: 0, stamped: 0, quarantined: 0, noTurnN: 0, noTurn: [] }
    for (var _m7 = 0; _m7 < _mk7.length; _m7++) {
      var _k7 = _mk7[_m7]
      var _sid7 = _k7.slice('dshap.items.'.length)
      var _arr7 = null
      try { _arr7 = JSON.parse(localStorage.getItem(_k7) || '[]') } catch (_) { continue }
      if (!Array.isArray(_arr7)) continue
      var _keep7 = []
      var _chg7 = false
      for (var _n7 = 0; _n7 < _arr7.length; _n7++) {
        var _o7 = _arr7[_n7]
        if (!_o7 || typeof _o7 !== 'object') { _keep7.push(_o7); continue }
        if (typeof _o7.sid === 'string' && _o7.sid !== '' && _o7.sid !== _sid7) {
          var _qq7 = []
          try { _qq7 = JSON.parse(localStorage.getItem('dshap.quarantine.' + _sid7) || '[]') } catch (_) { _qq7 = [] }
          if (!Array.isArray(_qq7)) _qq7 = []
          _qq7.push({ from: _o7, movedAt: Date.now() })
          try { localStorage.setItem('dshap.quarantine.' + _sid7, JSON.stringify(_qq7)) } catch (_) { /* 存不下就留着别动 */ continue }
          _rep7.quarantined++; _chg7 = true
          continue
        }
        if (typeof _o7.sid !== 'string' || _o7.sid === '') { _o7.sid = _sid7; _chg7 = true; _rep7.stamped++ }
        var _skk7 = String(_o7.seqKey || '')
        if (_skk7 === '' || !/assistant-step\d+/.test(_skk7)) {
          _rep7.noTurnN++
          if (_rep7.noTurn.length < 30) _rep7.noTurn.push({ b: _sid7.slice(0, 8), t: String(_o7.text || '').slice(0, 24) })
        }
        _keep7.push(_o7)
      }
      if (_chg7) { try { localStorage.setItem(_k7, JSON.stringify(_keep7)) } catch (_) { /* 写回失败＝保持原样 */ } }
      _rep7.buckets++
    }
    if (_rep7.buckets > 0) {
      _rep7.ts = Date.now()
      // 【#4配额·2026-12-25】标记由「每桶一键 dshap.mig.<桶>」收成「全局一键 dshap.migAll」。
      //   只在整趟循环跑完之后写 ⇒ 中途抛异常＝不写＝下次重来，与老语义一致（fail-open）。
      try { localStorage.setItem('dshap.migAll', '1') } catch (_) { /* 配额满＝下次再试，不动数据 */ }
      // 回收老版留下的逐桶标记键（内容只有 '1'，不含任何批注），腾 localStorage 额度
      try {
        var _oldMig = []
        for (var _zi = localStorage.length - 1; _zi >= 0; _zi--) {
          var _zk = localStorage.key(_zi)
          if (_zk && _zk.indexOf('dshap.mig.dshap.items.') === 0) _oldMig.push(_zk)
        }
        _rep7.sweptKeys = _oldMig.length
        for (var _zj = 0; _zj < _oldMig.length; _zj++) { try { localStorage.removeItem(_oldMig[_zj]) } catch (_) { /* ignore */ } }
      } catch (_) { /* ignore */ }
      try { localStorage.setItem('dshap.migStat', JSON.stringify(_rep7)) } catch (_) { /* ignore */ }
      try { console.log('[标注迁移] 桶 ' + _rep7.buckets + ' · 补归属 ' + _rep7.stamped + ' · 隔离串家 ' + _rep7.quarantined + ' · 算不出轮号 ' + _rep7.noTurnN + '（都没删）') } catch (_) { /* ignore */ }
    }
  }
} catch (_mg7) { /* 迁移整体失败＝数据一律不动 */ }
exports.inject = ['sessions', 'conversation', 'locale', 'uiSession']
    exports.apply = apply

    return module.exports
  },
})

// ============================================================================
// [2026-10-16 追加 · 纯新增，上面一行未改] __dshapSelfTest() —— 批注插件活体自测
//
// 用法：页面控制台执行  __dshapSelfTest()            → 返回报告对象
//                        __dshapSelfTest('print')    → 同时打表/打印问题清单
//
// 只读：仅读 DOM 与 getComputedStyle，不写状态、不改样式、不发请求 —— 随时可跑。
// 为什么必须有「活体」这一把（尺子 07 记的已知局限）：离线判定器
// （_annot_extract/ui_contrast.cjs）只能算样式表里写死的颜色，算不出「父元素临时
// 改过背景 / 主题变量被覆盖之后」的真实底色 —— 而「白底白字」那类事故正藏在那里。
//
// 五组检查：0 挂载 · 1 状态 · 2 样式越界（会不会刷到宿主）· 3 对比度（≥4.5:1）· 4 命中区（≥32px）
// ============================================================================
;(function () {
  'use strict'
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (typeof window.__dshapSelfTest === 'function') return   // 已装过就不重复装

  var NS = '[data-annotation-for-dsh]'
  var STYLE_ID = 'annotation-for-dsh-style'
  var MIN_RATIO = 4.5     // 尺子 07：正文对比度 ≥4.5:1
  var MIN_HIT = 32        // 尺子 02：命中区 ≥32px
  var MIN_SWATCH = 28     // 尺子 02：色块 ≥28px
  var CAP = 25            // 每类问题最多列 25 条

  function all(sel, root) {
    try { return Array.prototype.slice.call((root || document).querySelectorAll(sel)) } catch (e) { return [] }
  }
  function one(sel, root) {
    try { return (root || document).querySelector(sel) } catch (e) { return null }
  }
  function cs(el) { try { return window.getComputedStyle(el) } catch (e) { return null } }
  function visible(el) {
    var s = cs(el); if (!s) return false
    if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false
    var r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  function parseColor(v) {
    if (!v) return null
    var m = /^rgba?\(([^)]+)\)$/i.exec(String(v).trim()); if (!m) return null
    var p = m[1].split(/[,\/\s]+/).filter(function (x) { return x !== '' })
    if (p.length < 3) return null
    var r = parseFloat(p[0]), g = parseFloat(p[1]), b = parseFloat(p[2])
    var a = p.length > 3 ? parseFloat(p[3]) : 1
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null
    return [r, g, b, isNaN(a) ? 1 : a]
  }
  function effectiveBg(el) {          // 活体向上找「第一个不透明底色」，全透明就落到 body
    var node = el
    while (node && node.nodeType === 1) {
      var bg = parseColor((cs(node) || {}).backgroundColor)
      if (bg && bg[3] > 0.02) return bg
      node = node.parentElement
    }
    var bb = parseColor((cs(document.body) || {}).backgroundColor)
    return (bb && bb[3] > 0.02) ? bb : [255, 255, 255, 1]
  }
  function lum(rgb) {
    var c = [rgb[0], rgb[1], rgb[2]].map(function (v) {
      v = v / 255
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  function contrast(fg, bg) {
    var a = lum(fg), b = lum(bg), hi = Math.max(a, b), lo = Math.min(a, b)
    return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100
  }
  function tag(el) {
    var c = el.className
    var name = (typeof c === 'string' && c.trim()) ? '.' + c.trim().split(/\s+/).slice(0, 3).join('.') : el.tagName.toLowerCase()
    var t = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 16)
    return name + (t ? '「' + t + '」' : '')
  }
  function ownText(el) {              // 只看元素自己的文字节点（不含子元素）
    var s = ''
    for (var i = 0; i < el.childNodes.length; i++) {
      if (el.childNodes[i].nodeType === 3) s += el.childNodes[i].nodeValue
    }
    return s.replace(/\s+/g, ' ').trim()
  }
  function styleRules() {             // 含 @media 内层，全部拍平
    var st = document.getElementById(STYLE_ID)
    if (!st) return { error: '找不到 #' + STYLE_ID }
    var top
    try { top = st.sheet && st.sheet.cssRules } catch (e) { return { error: 'cssRules 不可读：' + e.message } }
    if (!top) return { error: '#STYLE_ID 的 sheet 为空' }
    var out = []
    ;(function walk(rules) {
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i]
        if (r.selectorText) out.push(r)
        if (r.cssRules && r.cssRules.length && r.selectorText === undefined) walk(r.cssRules)
      }
    })(top)
    return { rules: out }
  }

  function checkMount() {
    var got = styleRules()
    return {
      style_el: !!document.getElementById(STYLE_ID),
      style_rules: got.rules ? got.rules.length : -1,
      style_error: got.error || null,
      host: !!one(NS),
      overlay: all('[data-annotation-overlay]').length,
      num_layer: all('[data-annotation-num-layer]').length,
      chip_layer: all('[data-annotation-chip]').length,
      tip_layer: all('[data-annotation-tip-layer]').length,
      probe_hint: '控制台过滤 ANNOT-PROBE 可看 apply() 是否跑过'
    }
  }

  function checkState() {
    var items = 0
    var tags = all('[data-annotation-bubble-tag]')
    tags.forEach(function (t) {
      var arr = t.__annotationItems
      if (arr && typeof arr.length === 'number') items += arr.length
    })
    var idx = {}
    all('[data-ann-index]').forEach(function (el) { idx[el.getAttribute('data-ann-index')] = 1 })
    return {
      highlights: all('.dsh-ann-hl').length,
      number_chips: all('.dsh-ann-num').length,
      distinct_index: Object.keys(idx).length,
      bubble_tags: tags.length,
      items_in_tags: items,
      reply_chips: all('[data-annotation-reply-chip]').length,
      open_card: all('.dsh-ann-card').length,
      toast: all('[data-annotation-toast]').length,
      draft_input: all('.dsh-ann-input').length
    }
  }

  // 一条选择器算不算「待在插件自己的命名空间里」：
  //   ① 以 [data-annotation-for-dsh] 开头（插件宿主容器）→ 合规
  //   ② 最左边那个简单选择器是插件自己的类（.dsh-ann-…）/ data-annotation-* 属性 → 只有插件元素会命中它，合规
  //   ③ 其余（`*` / `button` / `div` / `.foo` / `#bar` …）→ 能刷到宿主元素，算越界（历史事故类型）
  function isNamespaced(sel) {
    var s = String(sel || '').trim()
    if (!s) return true
    if (s.indexOf('[data-annotation-for-dsh]') === 0) return true
    if (s.charAt(0) === '.') return /^\.dsh-ann-[A-Za-z0-9_-]+/.test(s)
    if (s.charAt(0) === '[') return /^\[data-annotation-/.test(s)
    if (s.charAt(0) === '#') return /^#(annotation-for-dsh|dsh-ann-)/.test(s)
    return false
  }

  function checkStyleLeak() {
    var got = styleRules()
    if (!got.rules) return { rules_total: 0, important_color_decls: 0, unnamespaced_selectors: [], error: got.error }
    var rules = got.rules, unnamespaced = [], important = 0
    rules.forEach(function (r) {
      var txt = r.cssText || ''
      if (/!\s*important/i.test(txt) && /(^|[\s;{])(color|background|background-color)\s*:/i.test(txt)) important++
      var sel = r.selectorText
      if (!sel) return
      sel.split(',').forEach(function (part) {
        var s = part.trim()
        if (!s) return
        if (isNamespaced(s)) return                                    // 在插件命名空间里 → 合规
        if (unnamespaced.length < CAP) unnamespaced.push(s)
      })
    })
    return {
      rules_total: rules.length,
      important_color_decls: important,
      unnamespaced_selectors: unnamespaced,
      note: 'unnamespaced_selectors 非空 = 这些规则既没有 [data-annotation-for-dsh] 前缀、最左边也不是 .dsh-ann-*，可能刷到宿主元素（历史事故类型）'
    }
  }

  function checkContrast() {
    var bad = [], checked = 0
    all(NS + ' *').forEach(function (el) {
      if (!ownText(el)) return
      var s = cs(el); if (!s || !visible(el)) return
      var fg = parseColor(s.color); if (!fg || fg[3] < 0.02) return
      checked++
      var bg = effectiveBg(el)
      var cr = contrast(fg, bg)
      if (cr < MIN_RATIO && bad.length < CAP) {
        bad.push({ el: tag(el), ratio: cr, fg: s.color, bg: 'rgb(' + bg.slice(0, 3).join(',') + ')', need: MIN_RATIO })
      }
    })
    return { checked_text_nodes: checked, violations: bad }
  }

  function checkHitArea() {
    var small = []
    all(NS + ' button, ' + NS + ' [role="button"], ' + NS + ' [data-swatch], ' + NS + ' .dsh-ann-action, ' + NS + ' .dsh-ann-qdel').forEach(function (el) {
      if (!visible(el)) return
      var r = el.getBoundingClientRect()
      var min = el.hasAttribute('data-swatch') ? MIN_SWATCH : MIN_HIT
      if (r.width < min || r.height < min) {
        if (small.length < CAP) small.push({ el: tag(el), size: Math.round(r.width) + '×' + Math.round(r.height), need: min })
      }
    })
    return { violations: small }
  }

  // 2026-10-17 追加 · 第 6 组检查：批注数据落在 localStorage 的三把键（颜色 / 隐藏 / 角标位置）。
  // 只读。为什么必须查：颜色和隐藏都是**永久固化**的（键 dshap.itemColors / dshap.hidden），
  // 用户报的「取消自定义颜色后没回到有用颜色」「过一会儿标记自己不见了」都住在这两把键里。
  function checkStorage() {
    function keys(k) {
      // 【刀180b·跟着刀180 一起改】颜色和样式桶已改成 `k + '.' + sid`（一切以对话为基准），
      //   这里若还只读旧的全局名，会把"本会话有 3 条颜色"误报成 0 条 ⇒ 以后我自己会被这条误导。
      //   现按前缀把该名字下所有桶合并来看（跨会话排障时一眼看全），一条都没有才返回 null。
      try {
        var out = null
        for (var i = 0; i < localStorage.length; i++) {
          var nk = localStorage.key(i)
          if (!nk || nk.indexOf(k) !== 0) continue
          var o = JSON.parse(localStorage.getItem(nk) || 'null')
          if (!o || typeof o !== 'object') continue
          if (out === null) out = {}
          for (var kk in o) { if (Object.prototype.hasOwnProperty.call(o, kk)) out[kk] = o[kk] }
        }
        return out
      } catch (e) { return null }
    }
    var colors = keys('dshap.itemColors'), hidden = keys('dshap.hidden')
    var dark = [], parse_errors = []
    if (!colors || typeof colors !== 'object') parse_errors.push('dshap.itemColors 不是合法 JSON')
    if (!hidden || typeof hidden !== 'object') parse_errors.push('dshap.hidden 不是合法 JSON')
    if (colors && typeof colors === 'object') {
      Object.keys(colors).forEach(function (k) {
        var hex = String(colors[k] || '')
        if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return
        var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16)
        var L = 0.2126 * Math.pow((r / 255 + 0.055) / 1.055, 2.4) +
                0.7152 * Math.pow((g / 255 + 0.055) / 1.055, 2.4) +
                0.0722 * Math.pow((b / 255 + 0.055) / 1.055, 2.4)
        if (L < 0.45 && dark.length < CAP) dark.push(hex + ' ← ' + String(k).slice(0, 24))
      })
    }
    var nHidden = (hidden && typeof hidden === 'object') ? Object.keys(hidden).filter(function (k) { return hidden[k] === 1 || hidden[k] === '1' }).length : -1
    return {
      item_colors: colors ? Object.keys(colors).length : -1,
      hidden_active: nHidden,
      dark_colors: dark,
      parse_errors: parse_errors,
      note: 'dark_colors 非空 = 这些固化色亮度 <0.45（插件已用 hlVisibleColor 提亮后才画，这里只报历史值）；hidden_active = 当前按文字隐藏的条数'
    }
  }

  function run(print) {
    var checks = {
      mount: checkMount(),
      state: checkState(),
      style_leak: checkStyleLeak(),
      contrast: checkContrast(),
      hit_area: checkHitArea(),
      storage: checkStorage()
    }
    var problems = []
    if (!checks.mount.style_el) problems.push('样式表 #' + STYLE_ID + ' 不在（插件没起或已被卸载）')
    if (!checks.mount.host) problems.push('宿主容器 ' + NS + ' 不在（插件没挂上）')
    if (checks.style_leak.unnamespaced_selectors && checks.style_leak.unnamespaced_selectors.length) {
      problems.push('样式越界 ' + checks.style_leak.unnamespaced_selectors.length + ' 条：' +
        checks.style_leak.unnamespaced_selectors.slice(0, 3).join(' | '))
    }
    if (checks.contrast.violations.length) {
      problems.push('对比度不足 ' + checks.contrast.violations.length + ' 处（最低 ' +
        checks.contrast.violations[0].ratio + ':1）')
    }
    if (checks.hit_area.violations.length) problems.push('命中区偏小 ' + checks.hit_area.violations.length + ' 处')
    if (checks.storage && checks.storage.parse_errors && checks.storage.parse_errors.length) {
      problems.push('批注数据键损坏：' + checks.storage.parse_errors.join('；'))
    }
    var report = {
      ok: problems.length === 0,
      at: new Date().toISOString(),
      url: (typeof location !== 'undefined' ? location.href : ''),
      thresholds: { contrast: MIN_RATIO, hit: MIN_HIT, swatch: MIN_SWATCH },
      problems: problems,
      checks: checks
    }
    if (print) {
      try {
        console.log('%c[__dshapSelfTest] ' + (report.ok ? 'OK' : 'FAIL ' + problems.length + ' 个问题'),
          report.ok ? 'color:#22c55e' : 'color:#ef4444')
        if (problems.length) console.log(problems.join('\n'))
        if (checks.contrast.violations.length) console.table(checks.contrast.violations)
        if (checks.hit_area.violations.length) console.table(checks.hit_area.violations)
        console.log(report)
      } catch (e) { /* 控制台不可用时静默 */ }
    }
    return report
  }

  var api = function (arg) { return run(arg === true || arg === 'print' || arg === 'table') }
  api.version = '1.0'
  api.help = '用法：__dshapSelfTest() 返回报告对象；__dshapSelfTest("print") 附带打表。只读、无副作用。'
  try { window.__dshapSelfTest = api } catch (e) { /* ignore */ }
})()

// ============================================================================
// [2026-11-28 追加 · 纯新增] __dshapPerfTest() —— 在真页面里实测「点批注到到位」耗时
//   用法：控制台执行 __dshapPerfTest()      → 返回报告对象（会真的滚动一次）
//         __dshapPerfTest('print')          → 同时打表
//   背景：无头 playwright 进真 GUI 返 401（宿主只认 dsh web 打印的带 token URL），
//   盘上也量不到那个 token，所以合成宿主页只能量「代码路径耗时」。这条把测量搬进
//   真页面：量的是你现在这个会话、这些真实消息行。判据与场景矩阵一致——
//   已挂载目标应 ≤120ms；命中后必须真进视口（否则说明又被宿主粘性置底拽走了）。
// ============================================================================
;(function () {
  if (typeof window === 'undefined' || typeof window.__dshapSelfTest !== 'function') return
  if (typeof window.__dshapPerfTest === 'function') return
  var run = function (print) {
    var out = { at: new Date().toISOString(), url: location.href, rows: [], slow: [], miss: [] }
    var list = []
    try { list = (typeof markerListFor === 'function' ? markerListFor() : []) || [] } catch (_) { list = [] }
    if (!list.length) { out.note = '当前页没有批注条目，无法测跳转'; return out }
    for (var i = 0; i < list.length && i < 12; i++) {
      var it = list[i] || {}
      var txt = String(it.text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
      if (txt === '') continue
      var sk = String(it.seqKey || '')
      var mounted = false
      try {
        mounted = !!(sk && (document.querySelector('[data-chat-anchor-key="' + sk + '"]') || document.querySelector('[data-focus-anchor-key="' + sk + '"]')))
      } catch (_) { mounted = false }
      var t0 = performance.now(), ret = null
try { ret = jumpTo(txt, it.color || '', String(it.seqKey || '')) } catch (e) { ret = 'throw:' + (e && e.message) }
      var ms = Math.round((performance.now() - t0) * 10) / 10
      var inView = false
      try {
        var el = sk ? document.querySelector('[data-chat-anchor-key="' + sk + '"]') : null
        if (el) { var r = el.getBoundingClientRect(); inView = r.bottom > 0 && r.top < window.innerHeight }
      } catch (_2) { inView = false }
      var rec = { i: i, ms: ms, seqKey: sk !== '', mounted: mounted, ret: String(ret), inViewport: inView }
      out.rows.push(rec)
      if (mounted && ms > 120) out.slow.push(rec)
      if (ret === true && !inView) out.miss.push(rec)
    }
    out.ok = out.slow.length === 0 && out.miss.length === 0
    if (print) { try { console.table(out.rows); console.log(out.ok ? '[__dshapPerfTest] OK' : '[__dshapPerfTest] 慢 ' + out.slow.length + ' 条 · 到位失败 ' + out.miss.length + ' 条') } catch (_3) {} }
    return out
  }
  var api2 = function (arg) { return run(arg === true || arg === 'print') }
  api2.help = '用法：__dshapPerfTest() 实测点批注到到位耗时（会滚动）；判据 已挂载≤120ms 且必须进视口。'
  try { window.__dshapPerfTest = api2 } catch (e) { /* ignore */ }
})()

// ============================================================================
// [2026-10-16 追加 · 纯新增] 自检角标：不用开发者工具也能看到自检结果
//
// 屏幕左下角一个小胶囊：
//     绿色「● 批注自检 OK」 / 红色「● 批注自检 N 个问题」
//     单击 = 重新自检 + 展开/收起明细        双击 = 本次隐藏（刷新后回来）
// 只读体检；角标挂在 body 上（不进批注插件的宿主容器），不碰插件任何状态与样式。
// 批注区 DOM 有变化时（开启高亮、写批注、发消息）自动重跑一次，节流 900ms。
// ============================================================================
;(function () {
  'use strict'
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (window.__dshapSelftestBadge) return
  window.__dshapSelftestBadge = '2.0'   // 第 10 版：顶边 y<64 落在窗口标题栏区 → 点击被系统吃掉（rect=1050,0 而计数恒 0）；存档位置与拖动都避开该区   // 第 7 版：面板内「查遮挡」（本机无 DevTools）   // 第 6 版：自检明细搬进面板（不依赖浮层）   // 第 5 版：交互改在 window 捕获相   // 2026-10-18：加大命中区 + 圆点可拖 + 箭头自绑 + 事件探针

  var ID = 'dshap-selftest-badge'
  var POS_KEY = 'dshap-badge-pos'
  var VIS_KEY = 'dshap-badge-visible'   // 插件页那行「配置」里的开关写的键：'0' = 隐藏角标
  var box = null, pill = null, panel = null, dot = null, label = null, chev = null, dotMark = null, expanded = false, collapsed = false, pending = null, pendingFade = null, tries = 0, started = false
  // 2026-10-17 修：双击胶囊 = 本次隐藏（只藏这一趟，不写 localStorage，刷新就回来）
  var hideThisSession = false

  function imp(el, prop, val) { try { el.style.setProperty(prop, val, 'important') } catch (e) { /* ignore */ } }
  function find(id) { try { return document.getElementById(id) } catch (e) { return null } }
  function v(x) { return (x === undefined || x === null) ? '–' : x }

  // 插件页那一行的「配置」里有个开关，写的就是 VIS_KEY（'0' = 关）。
  // 开关不用刷新页面 —— 开关插件会派发 dshap-badge-visible-change 事件，这里立刻响应。
  function hiddenBySwitch() {
    if (hideThisSession) return true   // 2026-10-17 修：双击隐藏的会话内状态
    // 2026-10-18 用户要求：默认**不显示**，要在插件页「配置」里打开才露面（打开＝写 '1'，关掉＝写 '0'）
    try { return !!(window.localStorage && window.localStorage.getItem(VIS_KEY) !== '1') } catch (e) { return true }
  }

  function applyVisible() {
    if (hiddenBySwitch()) {
      if (box) imp(box, 'display', 'none')
      if (dot) imp(dot, 'display', 'none')
      try { if (typeof console !== 'undefined') console.log('[dshap-badge] 已按插件页开关隐藏（打开开关后立即回来）') } catch (e) {}
      return
    }
    build()
    if (!box) return
    // 安静模式（2026-10-16 用户选 B）：自检**没有问题**时完全不露面 —— 平时不占地方、不挡你操作；
    //   一旦查出问题（样式越界 / 对比度 / 命中区 / 挂载）立刻自己冒出来。正在展开细看时保持可见。
    // 2026-10-30 修「面板里勾了没效果」：安静模式过去把**显式勾选**也叫回去（自检 OK → display:none），
    //   于是那颗「显示自检角标」勾上以后什么也不出现（实测：胶囊建出来了 231×46，display 被改成 none）。
    //   现在加一条闸：勾上＝用户点名要看 → 安静模式不再插手，胶囊一律露面。
    var explicit = false
    try { explicit = !!(window.localStorage && window.localStorage.getItem(VIS_KEY) === '1') } catch (eX) { explicit = false }
    var last = null
    try { last = window.__dshapLastReport || null } catch (eQ) { last = null }
    var quiet = !explicit && !!(last && last.ok === true && !expanded)
    if (quiet) { imp(box, 'display', 'none'); if (dot) imp(dot, 'display', 'none') }
    else if (collapsed) { imp(box, 'display', 'none'); if (dot) imp(dot, 'display', 'block') }
    else { imp(box, 'display', 'flex'); if (dot) imp(dot, 'display', 'none') }
    if (!started) { started = true; run(); watch() }
  }

  function build() {
    if (box) return box
    if (find(ID)) {
      // 2026-10-18 第 9 版（真根因）：页面上有**同 id 的重影**。`getElementById` 只返回文档里第一个，
      //   旧写法也只用它摘**一个** → 后面几代 bundle 留下的同名浮层全都留着：用户看见并点的是**上一代那个没有事件的死壳**，
      //   而面板里「查遮挡」量到的却是另一个隐藏副本（实测 `角标矩形=0,0 0×0` ＝ 零尺寸＝没参与布局的节点）。
      //   做法＝用 querySelectorAll 把**所有**同名节点一次清干净，再按当前代码重建一份（位置从 localStorage 读，不跳位）。
      var purged = 0
      try {
        var dups = document.querySelectorAll('#' + ID + ', #' + ID + '-dot')
        for (var di = 0; di < dups.length; di++) {
          try { if (dups[di] && dups[di].parentNode) { dups[di].parentNode.removeChild(dups[di]); purged++ } } catch (eD) { /* ignore */ }
        }
      } catch (eQ) { /* ignore */ }
      try { window.__dshapBadgePurged = purged } catch (eP) { /* ignore */ }
      box = null; pill = null; panel = null; dot = null; label = null; chev = null; dotMark = null
    }
    if (!document.body && !document.documentElement) return null
    box = document.createElement('div'); box.id = ID
    try { window.__dshapBadgeEl = function () { return box } } catch (eBE) { /* ignore */ }   // 面板里的「查遮挡」要用**当前这一代**的元素量，别用 getElementById（会量到重影）
    var saved = null
    try { saved = JSON.parse((window.localStorage && window.localStorage.getItem(POS_KEY)) || 'null') } catch (e) { saved = null }
    imp(box, 'position', 'fixed')
    // v2.0 关键：顶边 y<64 落在**窗口原生标题栏区**——那里的点击被系统吃掉、网页永远收不到（实测 rect=1050,0 → 计数恒 #0）
    // 所以这种存档位置视为无效，回默认右下角；拖动时也不许再进这个区
    if (saved && typeof saved.right === 'number' && typeof saved.top === 'number' && saved.top >= 64) {
      imp(box, 'right', saved.right + 'px'); imp(box, 'top', saved.top + 'px')    // 拖过的位置（贴右 + 贴顶）
    } else if (saved && typeof saved.left === 'number' && typeof saved.top === 'number' && saved.top >= 64) {
      imp(box, 'left', saved.left + 'px'); imp(box, 'top', saved.top + 'px')      // 旧格式兼容
    } else {
      imp(box, 'right', '16px'); imp(box, 'bottom', '16px')   // 默认右下角：左下角会压住侧栏底部的按钮
    }
    try { if (saved && saved.collapsed) collapsed = true } catch (e0) { /* ignore */ }
    imp(box, 'z-index', '2147483646'); imp(box, 'display', 'flex'); imp(box, 'flex-direction', 'column')
    imp(box, 'pointer-events', 'auto')   // 第 9 版：重影清除后恢复可交互（上一版临时改过 none）
    imp(box, 'align-items', 'flex-end'); imp(box, 'gap', '6px')
    imp(box, 'font', '13px/1.55 system-ui, "Microsoft YaHei", sans-serif')   // 2026-10-18 用户要求「稍微做大一点」：12px → 13px
    imp(box, 'transition', 'opacity .25s')

    pill = document.createElement('div'); pill.id = ID + '-pill'
    imp(pill, 'padding', '7px 14px'); imp(pill, 'min-height', '30px'); imp(pill, 'border-radius', '999px'); imp(pill, 'cursor', 'move')   // 2026-10-18：胶囊加大（命中区 ≥30px 高），光标改成 move 表明可拖
    imp(pill, 'pointer-events', 'auto')   // 第 9 版：恢复可点可拖
    imp(pill, 'border', '1px solid #666'); imp(pill, 'background', 'rgba(24,24,26,.94)'); imp(pill, 'color', '#e5e5e5')
    imp(pill, 'box-shadow', '0 2px 10px rgba(0,0,0,.4)'); imp(pill, 'user-select', 'none'); imp(pill, 'white-space', 'nowrap')
    // 文字放进一个子 span：直接改 pill.textContent 会把 × 那个子元素一起抹掉（踩过一次）
    label = document.createElement('span'); label.textContent = '● 自检 …'; pill.appendChild(label)
    // 2026-10-16 ⑤ 用户批注：「加个小箭头/详情字样，让人一眼知道能点开」——只加一个箭头，不改原有布局
    chev = document.createElement('span'); chev.id = ID + '-chev'; chev.textContent = '▾'
    // 2026-10-18 用户报「那个箭头也没有用」：箭头原来只是个装饰 span（靠冒泡给胶囊），
    // 现在给它自己的 id、≥28px 命中区，并绑自己的点击（stopPropagation，避免和胶囊各切一次）
    imp(chev, 'margin-left', '8px'); imp(chev, 'opacity', '.85')
    imp(chev, 'display', 'inline-block'); imp(chev, 'min-width', '28px'); imp(chev, 'min-height', '26px')
    imp(chev, 'line-height', '26px'); imp(chev, 'text-align', 'center'); imp(chev, 'font-size', '14px')
    imp(chev, 'cursor', 'pointer'); imp(chev, 'pointer-events', 'auto')   // 第 9 版：箭头恢复可点
    try { chev.title = '展开/收起明细' } catch (eC1) {}
    chev.addEventListener('click', function (ev) {
      try { ev.stopPropagation() } catch (eC2) {}
      if (typeof suppressClickUntil === 'number' && suppressClickUntil && Date.now() < suppressClickUntil) return
      expanded = !expanded; run(); applyVisible()
    })
    pill.appendChild(chev)
    try { pill.title = 'v1.9：单击=看明细｜×=收成小圆点｜按住可拖到任意角落（重影已清）' } catch (e) {}
    // 2026-10-16 B：只有「刚拖完那一下」的 click 被丢掉（300ms 窗口），不再用常驻的 moved 标志 ——
    //   旧写法把 moved 留着不清，拖过一次之后**第一次点击会被永久吞掉**，看起来就是「点不动」。
    pill.addEventListener('click', function () {
      if (typeof suppressClickUntil === 'number' && suppressClickUntil && Date.now() < suppressClickUntil) return
      expanded = !expanded; run(); applyVisible()
    })

    // 一个**永远看得见**的开关：胶囊右边的 × = 收起成一个小圆点；点圆点 = 展开回来。
    // 没有"藏起来就找不回来"的状态 —— 不靠刷新、不靠快捷键、不靠右键菜单，开关始终在屏幕上。
    dot = document.createElement('div'); dot.id = ID + '-dot'
    // 2026-10-16 ⑤ 用户批注：「收起成圆点后，圆点上也留个小标记」——
    //   圆点里放一个状态符号（●=OK / !=有问题），同时把命中区做成 32px（尺子/02：命中区 ≥32px）
    imp(dot, 'display', 'none'); imp(dot, 'width', '40px'); imp(dot, 'height', '40px'); imp(dot, 'border-radius', '50%')   // 2026-10-18：圆点 32 → 40px，好点也好拖
    imp(dot, 'pointer-events', 'auto')   // 第 9 版：圆点恢复可点可拖
    imp(dot, 'background', 'rgba(24,24,26,.92)'); imp(dot, 'border', '1px solid #666')
    imp(dot, 'box-shadow', '0 2px 8px rgba(0,0,0,.4)'); imp(dot, 'cursor', 'pointer'); imp(dot, 'user-select', 'none')
    imp(dot, 'align-items', 'center'); imp(dot, 'justify-content', 'center')
    dotMark = document.createElement('span'); dotMark.textContent = '●'
    imp(dotMark, 'font-size', '16px'); imp(dotMark, 'line-height', '1'); imp(dotMark, 'color', '#22c55e')
    dot.appendChild(dotMark)
    // 2026-10-18 修：圆点**一建出来就是浮层**并按上次位置摆好（旧代码只在收起那一刻补坐标，
    // 从 body 末尾的静态块冒出来 → 落在文档流末端，看不见也点不着）
    imp(dot, 'position', 'fixed'); imp(dot, 'z-index', '2147483646')
    if (saved && typeof saved.dotRight === 'number' && typeof saved.dotTop === 'number' && saved.dotTop >= 64) {   // v2.0：同上，圆点也不许停在标题栏区
      imp(dot, 'right', saved.dotRight + 'px'); imp(dot, 'top', saved.dotTop + 'px'); imp(dot, 'left', 'auto'); imp(dot, 'bottom', 'auto')
    } else { imp(dot, 'right', '16px'); imp(dot, 'bottom', '16px') }
    try { dot.title = '批注自检（点一下展开；按住可拖到任意角落）' } catch (e12) {}
    dot.addEventListener('click', function () {
      if (typeof suppressClickUntil === 'number' && suppressClickUntil && Date.now() < suppressClickUntil) return
      expanded = true; setCollapsed(false); run()
    })   // 2026-10-17 修：点圆点=展开并立刻看结果（旧写法在自检 OK 时一点就把角标整个点没了）

    // 2026-10-18 用户报「小圆点不能拖」：拖动以前只绑在胶囊上，圆点从来没绑过 → 给圆点自己一套拖动
    var dDrag = false, dMoved = false, dsx = 0, dsy = 0, dRight = 16, dTop = 0
    function pt(ev) { var t = ev.touches && ev.touches[0] ? ev.touches[0] : ev; return { x: t.clientX || 0, y: t.clientY || 0 } }
    function dotStart(ev) {
      var r = null
      try { r = dot.getBoundingClientRect() } catch (eD1) { r = null }
      if (!r || typeof r.right !== 'number' || typeof r.top !== 'number') return
      dDrag = true; dMoved = false
      var p = pt(ev); dsx = p.x; dsy = p.y; dRight = viewW() - r.right; dTop = r.top
    }
    function dotMove(ev) {
      if (!dDrag) return
      var p = pt(ev), dx = p.x - dsx, dy = p.y - dsy
      if (Math.abs(dx) + Math.abs(dy) > 8) dMoved = true
      if (!dMoved) return
      imp(dot, 'right', Math.round(Math.max(0, Math.min(Math.max(0, viewW() - 44), dRight - dx))) + 'px'); imp(dot, 'left', 'auto')
      imp(dot, 'top', Math.round(Math.max(64, Math.min(Math.max(64, viewH() - 44), dTop + dy))) + 'px'); imp(dot, 'bottom', 'auto')   // v2.0：顶边留 64px，避开窗口标题栏
    }
    function dotEnd() {
      if (!dDrag) return
      dDrag = false
      if (!dMoved) return
      suppressClickUntil = Date.now() + 150   // 拖完那一下不算点击
      saveState()
    }
    dot.addEventListener('mousedown', dotStart); dot.addEventListener('touchstart', dotStart)
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('mousemove', dotMove); document.addEventListener('mouseup', dotEnd)
      document.addEventListener('touchmove', dotMove); document.addEventListener('touchend', dotEnd)
    }

    // 诊断探针（2026-10-18）：真的收到过几次按下/点击，写进 window.__dshapBadgeClicks
    // —— 用户报「点不动」时能分清是「事件根本没到」（被上层挡住）还是「事件到了、处理没生效」。
    function probe(ev) {
      try {
        window.__dshapBadgeClicks = (window.__dshapBadgeClicks || 0) + 1
        var n = ev.target, tag = ''
        try { tag = (n && (n.id || n.tagName)) || '?' } catch (eT) { tag = '?' }
        window.__dshapBadgeLastEvent = ev.type + ' @' + tag
        // 2026-10-18：把计数写进胶囊上**永远看得见**的小标签（不用点开面板就能读）
        try { if (probeTag) probeTag.textContent = '#' + window.__dshapBadgeClicks + ' v2.0' } catch (eP3) {}
      } catch (eP) { /* ignore */ }
    }
    box.addEventListener('pointerdown', probe, true); box.addEventListener('click', probe, true)
    dot.addEventListener('pointerdown', probe, true); dot.addEventListener('click', probe, true)

    // 2026-10-18（第 4 次修「点不动」）：**整套交互搬到 window 捕获相**。
    // 病因：插件自己在 document 捕获相挂着三个 pointerdown 监听（:1539 / :2669 / :2915），
    // 任何一处 stopPropagation，元素级的 mousedown/click 就永远收不到；DOM 桩测不出这条链。
    // window 捕获相是整条链的最上游 —— 没有任何东西能挡在它前面，所以从这儿接管一定收得到。
    var probeTag = null
    var wDrag = false, wMoved = false, wPart = '', wsx = 0, wsy = 0, wRight = 0, wTop = 0
    function hitPart(ev) {
      var el = null
      try { el = ev.target } catch (eH1) { return '' }
      for (var i = 0; i < 7 && el; i++) {   // 向上找 7 层认 id，不用 closest('#id')（避开宿主差异）
        var idn = ''
        try { idn = el.id || '' } catch (eH2) { idn = '' }
        if (idn === ID + '-close') return 'close'
        if (idn === ID + '-chev') return 'chev'
        if (idn === ID + '-dot') return 'dot'
        if (idn === ID + '-pill') return 'pill'
        if (idn === ID) return 'box'
        el = el.parentNode
      }
      return ''
    }
    function wAction(part) {
      if (part === 'close') setCollapsed(true)
      else if (part === 'dot') { expanded = true; setCollapsed(false); run() }
      else if (part === 'chev' || part === 'pill') { expanded = !expanded; run(); applyVisible() }
    }
    function wStart(ev) {
      var part = hitPart(ev)
      if (!part) return
      probe(ev)
      wPart = part; wDrag = true; wMoved = false
      var p = pt(ev); wsx = p.x; wsy = p.y
      var el = (part === 'dot') ? dot : box
      var r = null
      try { r = el.getBoundingClientRect() } catch (eW1) { r = null }
      if (r && typeof r.right === 'number' && typeof r.top === 'number') { wRight = viewW() - r.right; wTop = r.top }
    }
    function wMove(ev) {
      if (!wDrag) return
      var p = pt(ev), dx = p.x - wsx, dy = p.y - wsy
      if (Math.abs(dx) + Math.abs(dy) > 8) wMoved = true
      if (!wMoved) return
      var el = (wPart === 'dot') ? dot : box
      var w = 44, h = 44
      try { var rr = el.getBoundingClientRect(); w = Math.round(rr.width) || 44; h = Math.round(rr.height) || 44 } catch (eW2) {}
      imp(el, 'right', Math.round(Math.max(0, Math.min(Math.max(0, viewW() - w), wRight - dx))) + 'px')
      imp(el, 'left', 'auto'); imp(el, 'bottom', 'auto')
      imp(el, 'top', Math.round(Math.max(64, Math.min(Math.max(64, viewH() - h), wTop + dy))) + 'px')   // v2.0：顶边留 64px，标题栏区点了没反应
    }
    function wEnd() {
      if (!wDrag) return
      wDrag = false
      var part = wPart; wPart = ''
      // 拖完那一下不算点击；动作已在此处完成 → 压住冒泡的 click，避免切换两次
      suppressClickUntil = Date.now() + 250
      if (wMoved) { saveState(); return }
      wAction(part)
    }
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('pointerdown', wStart, true)
      window.addEventListener('pointermove', wMove, true); window.addEventListener('pointerup', wEnd, true)
      // 兼容只发 mouse / touch 事件的场景（Electron 老版本、触屏）
      window.addEventListener('mousedown', function (ev) { if (!wDrag) wStart(ev) }, true)
      window.addEventListener('mousemove', wMove, true); window.addEventListener('mouseup', wEnd, true)
      window.addEventListener('touchstart', wStart, true); window.addEventListener('touchmove', wMove, true)
      window.addEventListener('touchend', wEnd, true)
    }

    var close = document.createElement('span')
    close.id = ID + '-close'
    // 2026-10-18：× 的命中区从「padding 0 4px」的一小条做成 ≥28×26px（尺子/02 命中区要求）
    imp(close, 'margin-left', '8px'); imp(close, 'display', 'inline-block'); imp(close, 'min-width', '28px'); imp(close, 'min-height', '26px')
    imp(close, 'line-height', '26px'); imp(close, 'text-align', 'center'); imp(close, 'font-size', '16px')
    imp(close, 'border-radius', '6px'); imp(close, 'opacity', '.85'); imp(close, 'cursor', 'pointer'); imp(close, 'pointer-events', 'auto')   // 第 9 版：× 恢复可点
    close.textContent = '\u00d7'
    try { close.title = '收起成小圆点（点圆点就展开回来）' } catch (e13) {}
    close.addEventListener('click', function (ev) { try { ev.stopPropagation() } catch (e14) {} setCollapsed(true) })
    pill.appendChild(close)
    // 2026-10-18：胶囊上**永远看得见**的诊断小标签 —— 不用点开面板就能读「收到几次事件」，
    // 用户报「点不动」时一眼能分清是「事件没到（被挡住）」还是「事件到了、处理没生效」。
    probeTag = document.createElement('span'); probeTag.id = ID + '-probe'; probeTag.textContent = '#0 v2.0'
    imp(probeTag, 'margin-left', '8px'); imp(probeTag, 'font-size', '12px'); imp(probeTag, 'opacity', '.7')
    try { probeTag.title = '诊断：已收到几次指针事件。点几下胶囊，数字不动＝事件被上层挡住；在涨＝处理没生效' } catch (ePT) {}
    pill.appendChild(probeTag)

    function currentPos() {
      var o = {}
      try { var r = box.getBoundingClientRect(); o.right = Math.round(viewW() - r.right); o.top = Math.round(r.top) } catch (e15) { o = {} }
      return o
    }
    function saveState() {
      // 2026-10-18：连圆点自己的位置一起存（圆点现在可拖）
      try {
        var q = currentPos(); q.collapsed = collapsed
        try { var rd = dot.getBoundingClientRect(); q.dotRight = Math.round(viewW() - rd.right); q.dotTop = Math.round(rd.top) } catch (eD3) { /* ignore */ }
        window.localStorage.setItem(POS_KEY, JSON.stringify(q))
      } catch (e16) { /* ignore */ }
    }
    // 【作用域桥刀 2026-12-08】下方外层的 window.__dshapBadgeOpen 调不到本闭包里的 setCollapsed，
    //   实测读数：__dshapBadgeOpen() 抛 ReferenceError: setCollapsed is not defined ⇒ 配色窗口「重跑自检」一调就炸。
    //   纯追加：把引用交给外层全局（function 声明会被提升，放定义前同样有效）；用户点角标走的内层 handler 不动。
    try { window.__dshapSetCollapsedRef = setCollapsed } catch (_) { /* ignore */ }
    function setCollapsed(v) {
      collapsed = !!v
      if (collapsed) {
        imp(box, 'display', 'none')
        imp(dot, 'position', 'fixed')   // 2026-10-18 修：圆点从 body 末尾的静态块改成浮层，否则它落在文档流末端、看不见也点不着
        imp(dot, 'z-index', '2147483646'); imp(dot, 'pointer-events', 'auto')   // 第 9 版：恢复可点
        var st = ['right', 'left', 'top', 'bottom'], i2, v2
        for (i2 = 0; i2 < 4; i2++) {
          v2 = ''
          try { v2 = box.style.getPropertyValue(st[i2]) } catch (e17) { v2 = '' }
          imp(dot, st[i2], v2 ? v2 : 'auto')
        }
        imp(dot, 'display', 'block')
      } else {
        imp(dot, 'display', 'none')
        imp(box, 'display', 'flex')
      }
      saveState()
      applyVisible()   // 开关关着时，收起/展开都不许把角标露出来
      try { if (typeof console !== 'undefined') console.log('[dshap-badge] ' + (collapsed ? '已收成小圆点（点圆点展开）' : '已展开为胶囊')) } catch (e18) {}
    }
    // 2026-10-17 修：双击 = 本次隐藏（文件头注释承诺的行为；旧写法是「切换展开」，双击等于白点）
    pill.addEventListener('dblclick', function (e) { e.preventDefault(); hideThisSession = true; applyVisible() })

    // 按住胶囊可以拖到任意角落；**必须真的拖动了才改定位** —— 只点一下不许跳位置。
    // 锚点用「贴右 + 贴顶」：面板是右对齐的，贴右锚定后它只会往左长，不会跑出屏幕。
    var dragging = false, moved = false, sx = 0, sy = 0, sRight = 16, sTop = 0
    var suppressClickUntil = 0   // 只有"刚拖完"那一下点击被丢掉；拖完立刻归零，不留后遗症
    function viewW() { return (typeof window.innerWidth === 'number' && window.innerWidth) || 0 }
    function viewH() { return (typeof window.innerHeight === 'number' && window.innerHeight) || 0 }
    function dragStart(e) {
      var r = null
      try { r = box.getBoundingClientRect() } catch (err) { r = null }
      if (!r || typeof r.right !== 'number' || typeof r.top !== 'number') return
      dragging = true; moved = false
      sx = e.clientX || 0; sy = e.clientY || 0
      sRight = viewW() - r.right; sTop = r.top
      // 这里**不动定位**：等真移动超过 3px 再切坐标系（否则 mousedown 一响位置就变 = 点一下跳一下）
    }
    function dragMove(e) {
      if (!dragging) return
      var dx = (e.clientX || 0) - sx, dy = (e.clientY || 0) - sy
      // 2026-10-17 修「点不动」根因：阈值 3px 太苛刻 —— 鼠标/触控板从按下到抬起手就拖不拑 3px，
      //   于是每次普通点击都被当成“拖动”，紧接的 click 被 suppressClickUntil 吞掉 → 看起来就是点不了。
      if (Math.abs(dx) + Math.abs(dy) > 8) moved = true
      if (!moved) return
      var right = Math.max(0, Math.min(Math.max(0, viewW() - 60), sRight - dx))
      var top = Math.max(0, Math.min(Math.max(0, viewH() - 24), sTop + dy))
      imp(box, 'right', Math.round(right) + 'px'); imp(box, 'left', 'auto')
      imp(box, 'top', Math.round(Math.max(64, top)) + 'px'); imp(box, 'bottom', 'auto')   // v2.0：顶边留 64px
      imp(box, 'opacity', '1')
    }
    function dragEnd() {
      if (!dragging) return
      dragging = false
      if (!moved) return
      saveState()
      moved = false                        // 立刻归零：不许留下"下一次点击被吞掉"的状态
      suppressClickUntil = Date.now() + 150   // 2026-10-17 修：真拖完才短暂吞一下，300ms 太长容易连正常点击一起吞掉
    }
    pill.addEventListener('mousedown', dragStart)
    pill.addEventListener('touchstart', dragStart)
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('mousemove', dragMove); document.addEventListener('mouseup', dragEnd)
      document.addEventListener('touchmove', dragMove); document.addEventListener('touchend', dragEnd)
    }

    // 闲着 8 秒自动淡到 35%，鼠标移上去恢复 —— 平时不挡视线
    function scheduleFade() { if (typeof setTimeout === 'function') pendingFade = setTimeout(function () { imp(box, 'opacity', '.35') }, 8000) }
    pill.addEventListener('mouseenter', function () { imp(box, 'opacity', '1'); if (typeof clearTimeout === 'function') clearTimeout(pendingFade); scheduleFade() })
    pill.addEventListener('mouseleave', scheduleFade)
    scheduleFade()

    box.appendChild(pill)

    panel = document.createElement('div'); panel.id = ID + '-panel'
    imp(panel, 'display', 'none'); imp(panel, 'max-width', '560px'); imp(panel, 'max-height', '60vh')   // 2026-10-18：明细面板加大
    imp(panel, 'pointer-events', 'auto'); imp(panel, 'font-size', '13px'); imp(panel, 'cursor', 'auto')
    imp(panel, 'overflow', 'auto'); imp(panel, 'padding', '8px 10px'); imp(panel, 'border-radius', '8px')
    imp(panel, 'border', '1px solid #444'); imp(panel, 'background', 'rgba(17,17,19,.97)'); imp(panel, 'color', '#e5e5e5')
    imp(panel, 'white-space', 'pre-wrap'); imp(panel, 'box-shadow', '0 4px 18px rgba(0,0,0,.5)')
    box.appendChild(panel)

    ;(document.body || document.documentElement).appendChild(box)
    try { (document.body || document.documentElement).appendChild(dot) } catch (e19) { /* ignore */ }
    if (collapsed) setCollapsed(true)
    return box
  }

  // 诊断文字集中到浮窗：这两段在插件装载时就绪，不依赖配色面板是否被打开过（2026-11-27）。
  var ANN_HINT_TEXT = 'v2.0：实测你的浮标停在**顶边 y=0**——那是窗口标题栏区，点击被系统吃掉、网页永远收不到事件（所以计数恒 #0）。现在存档位置自动作废并回到右下角，拖动也不许再进顶部 64px 以内。'
   var ANN_FOOT_TEXT = 'dsh-xwide-annotation v1.8.92 · 2026-12-23 跳转走宿主官方导航＋认行精确＋落点锁带读数 / 适配 DeepSeek Harness 0.2.x（实测 0.2.21 / Electron）/ 原作者 omdsh-dev · dsh-annotation v1.4.11（MIT）· 发布页 github.com/XWIDE/dsh-xwide-annotation / X-WIDE · B 站 374064919 · xiupk@sina.com.cn'
  // 2026-12-03 用户原话「框里的数据移到…红框的位置」：把原来印在**页脚**的三行
  //   （上次跳转 / 诊断 / 慢拍）搬到自检浮窗里「阈值」那行下面。
  //   自检面板走 textContent（:9282），所以这里出的是**纯文本**，不带任何 <b>。
  function perfLines() {
    var out = []
    try {
      var stRaw = null
      try { stRaw = JSON.parse(localStorage.getItem('dshap.jumpStat') || 'null') } catch (_st) { stRaw = null }
      if (stRaw !== null && typeof stRaw.ms === 'number') {
        var stHow = (stRaw.how && String(stRaw.how).length) ? String(stRaw.how)
          : (stRaw.ok === true ? '官方加载命中' : '退回翻页链（慢）')
        out.push('  上次跳转 ' + (stRaw.ms / 1000).toFixed(2) + 's · ' + stHow)
      } else out.push('  上次跳转 ——（本会话还没点过批注）')
      var stRawStr = null, stErr = ''
      try { stRawStr = localStorage.getItem('dshap.slowTicks') } catch (e1) { stErr = ' getItem:' + (e1 && e1.name) }
      var stArr = [], pErr = ''
      if (stRawStr) { try { stArr = JSON.parse(stRawStr) || [] } catch (e2) { pErr = ' parse:' + (e2 && e2.name) } }
      var hitN = 0
      try { hitN = (window.__dshapIdxHit || 0) } catch (_) { /* ignore */ }
      out.push('  诊断 命中(快路径)=' + hitN + ' 存储=' + (stRawStr === null ? 'null' : String(stRawStr.length) + 'B') + stErr + pErr)
      // 2026-12-03 文字着色的成败直接摊在面板上：新路很快，不再触发 ≥80ms 慢拍记录，
      //   只靠 SLOW_TICKS 就读不到 ink 了。ink=上色成功 inkFail=包不住 noRange=连位置都没找到。
      try {
        var _s0 = buildMarkersCore._seg || {}
        out.push('  着色 ink=' + (_s0.ink || 0) + ' inkFail=' + (_s0.inkFail || 0)
          + ' noRange=' + (_s0.nr || 0) + ' 跳过工具块=' + (_s0.tool || 0)
          + ' 错=' + (window.__dshapInkErr || '无')
          // 【刀①判定器】色源：item:＝查到了用户选的色；hash:＝表里没这条、按文字哈希兜底（＝显错色）
          + ' 色源=' + (window.__dshapColSrc || '未取') + ' 键=' + (window.__dshapColKey || '-')
          // 【定罪探针 2026-12-03】色表实况：条数＋第一条键的头 18 字＋笔色。
          //   条数=0 → 从来没写进去过(写入侧断)；条数>0 但色源=hash → 键劈叉；色源=item 还错色 → 显示侧被覆盖。
          + ' 色表=' + (function () {
            try {
              var mm = readMap(ITEM_COLOR_KEY), ks = Object.keys(mm)
              return ks.length + (ks.length ? ('[' + String(ks[0]).replace(/^S\|/, '').slice(0, 18) + '→' + mm[ks[0]]) : '')
            } catch (_) { return '读失败' }
          })() + ' 笔色=' + (function () { try { return readColor() || '空' } catch (_) { return '?' } })())
      } catch (_) { /* ignore */ }
      if (stArr && stArr.length) {
        for (var si = Math.max(0, stArr.length - 4); si < stArr.length; si++) {
          var e = stArr[si]
          var ago = (e.t && Date.now() > e.t) ? ' ·距今' + Math.round((Date.now() - e.t) / 1000) + 's' : ''
          out.push('    ' + e.n + ' ' + e.ms + 'ms/rows' + e.rows + (e.x ? ' ' + e.x : '') + ago)
        }
      } else out.push(pErr ? '    原始值前 60：' + String(stRawStr).slice(0, 60) : '    慢拍 0（无 >80ms 的拍）')
    } catch (e3) { out.push('  诊断 整块抛错：' + (e3 && e3.name) + ' ' + String(e3 && e3.message).slice(0, 60)) }
    return out
  }

  function detail(r) {
    var c = r.checks || {}, m = c.mount || {}, s = c.state || {}, l = c.style_leak || {}, k = c.contrast || {}, h = c.hit_area || {}
    var pr = r.problems || [], leak = l.unnamespaced_selectors || [], cv = k.violations || [], hv = h.violations || []
    var out = [], i
    out.push('自检时间 ' + v(r.at) + '   ' + v(r.url))
    out.push('阈值：对比度 ≥4.5:1 · 命中区 ≥32px · 色块 ≥28px')
    // 用户原话「框里的数据移到…红框的位置」＝就放在这行下面、「问题（N）」上面
    out.push('')
    out.push('性能（原页脚三行，搬到这里）')
    out = out.concat(perfLines())
    out.push('')
    out.push('问题（' + pr.length + '）')
    if (pr.length) { for (i = 0; i < pr.length; i++) out.push('  · ' + pr[i]) } else out.push('  · 无')
    out.push('')
    out.push('数字')
    out.push('  挂载：样式表 ' + (m.style_el ? '✓' : '✗') + '（规则 ' + v(m.style_rules) + ' 条）· 宿主 ' + (m.host ? '✓' : '✗') +
      ' · overlay ' + v(m.overlay) + ' / num ' + v(m.num_layer) + ' / chip ' + v(m.chip_layer) + ' / tip ' + v(m.tip_layer))
    if (m.style_error) out.push('  样式表读取：' + m.style_error)
    out.push('  状态：高亮 ' + v(s.highlights) + ' · 编号 ' + v(s.number_chips) + ' · 不同编号 ' + v(s.distinct_index) +
      ' · 批注条 ' + v(s.bubble_tags) + '（条内批注 ' + v(s.items_in_tags) + '）· 回复芯片 ' + v(s.reply_chips))
    out.push('  样式：规则 ' + v(l.rules_total) + ' 条 · !important 颜色 ' + v(l.important_color_decls) + ' 条 · 越界选择器 ' + leak.length + ' 条')
    for (i = 0; i < leak.length; i++) out.push('     越界 → ' + leak[i])
    out.push('  对比度：检查 ' + v(k.checked_text_nodes) + ' 个文本节点 · 违规 ' + cv.length)
    for (i = 0; i < cv.length; i++) out.push('     ' + cv[i].ratio + ':1  ' + cv[i].el + '   字色 ' + cv[i].fg + ' / 底色 ' + cv[i].bg)
    out.push('  命中区：违规 ' + hv.length)
    for (i = 0; i < hv.length; i++) out.push('     ' + hv[i].size + '（需 ≥' + hv[i].need + 'px）  ' + hv[i].el)
    try {
      var tl = JSON.parse(localStorage.getItem('dshap.telemetry') || '[]')
      var lastTl = tl.length ? tl[tl.length - 1] : null
      out.push('  遥测：构建 ' + (window.__dshapBuild || '?') + ' · 采样 ' + tl.length + ' 条' +
        (lastTl ? ' · 最近 高亮 ' + lastTl.hl + ' / 编号 ' + lastTl.num + ' / 清单 ' + lastTl.items + ' / 行 ' + lastTl.rows + '（' + lastTl.why + ' ' + lastTl.at + '）' : ''))
    } catch (eTl) { /* ignore */ }
    // 2026-11-27 用户「框里的信息全移到这汽泡里去」（方向：诊断文字归浮窗，配色面板只留配色）
    // 2026-11-27「框里的信息全移到这汽泡里去」：这两段从配色面板搬进浮窗明细；
    // 文本是 detail 上方的装载期常量，不依赖配色面板是否被打开过。
    if (typeof ANN_HINT_TEXT === 'string' && ANN_HINT_TEXT !== '') out.push('', ANN_HINT_TEXT)
    if (typeof ANN_FOOT_TEXT === 'string' && ANN_FOOT_TEXT !== '') out.push('', '关于', '  ' + ANN_FOOT_TEXT)
    return out.join('\n')
  }

  function paint(r) {
    build()
    if (!pill || !panel) return
    if (hiddenBySwitch()) { applyVisible(); return }   // 开关关着：照常自检，但不显示角标
    var n = (r.problems || []).length
    var labelText = r.ok ? '● 自检 OK' : '● 自检 ' + n + ' 问题'
    if (label) label.textContent = labelText; else pill.textContent = labelText
    try { if (chev) chev.textContent = expanded ? '▴' : '▾' } catch (eC2) {}
    try { if (dotMark) { dotMark.textContent = r.ok ? '●' : '!'; imp(dotMark, 'color', r.ok ? '#22c55e' : '#f87171') } } catch (eC3) {}
    try { pill.title = (r.ok ? '自检 OK' : '自检 ' + n + ' 个问题') + '（单击' + (expanded ? '收起明细 ▴' : '看明细 ▾') + ' / × 收起成小圆点 / 按住可拖）' } catch (e) {}
    imp(pill, 'background', r.ok ? 'rgba(20,83,45,.95)' : 'rgba(127,29,29,.95)')
    imp(pill, 'color', r.ok ? '#d1fae5' : '#fee2e2')
    imp(pill, 'border-color', r.ok ? '#22c55e' : '#ef4444')
    // 2026-11-27 收口：明细归自检浮窗（点胶囊展开），配色窗口只留配色与一行摘要。
    // v2.0 说明与版本落款已在 detail() 末尾拼进去，这里不用另写。
    panel.textContent = detail(r) + '\n\n指针事件计数 ' + (typeof window.__dshapBadgeClicks === 'number' ? window.__dshapBadgeClicks : 0) +
      '（最后一次 ' + (window.__dshapBadgeLastEvent || '无') + '）— 点几下胶囊/圆点，这个数字不动＝事件被上层挡住了（不是按钮坏了）'
    imp(panel, 'display', expanded ? 'block' : 'none')
    applyVisible()   // 自检一出结果就按安静模式决定露不露面（没问题就不露面）
  }

  try { window.__dshapBadgeOpen = function () { expanded = true; try { if (typeof window.__dshapSetCollapsedRef === 'function') window.__dshapSetCollapsedRef(false) } catch (_) { /* ignore */ } applyVisible(); run() } } catch (eOp) { /* ignore */ }   // 2026-11-27：配色窗口的「重跑自检」把气泡展开并刷新｜2026-12-08 改走【作用域桥】，原来直接调 setCollapsed 必抛 ReferenceError
  function run() {
    // 2026-11-27 用户「这些信息到这里来」：一点开就先把面板亮出来，别等自检跑完才有东西看。
    try { if (expanded && panel) { panel.textContent = '自检中…（约 1 秒，跑完自动出明细）'; imp(panel, 'display', 'block'); applyVisible() } } catch (eNow) { /* ignore */ }
    if (typeof window.__dshapSelfTest !== 'function') {
      if (tries++ < 60 && typeof setTimeout === 'function') { setTimeout(run, 1000); return }
      paint({ ok: false, at: new Date().toISOString(), url: '', problems: ['__dshapSelfTest 不存在（插件没加载，或页面没刷新）'], checks: {} })
      return
    }
    var r
    try { r = window.__dshapSelfTest() }
    catch (e) { r = { ok: false, at: new Date().toISOString(), url: '', problems: ['自检自身抛异常：' + (e && e.message)], checks: {} } }
    window.__dshapLastReport = r
    paint(r)
    try { if (typeof console !== 'undefined') console.log('[dshap-badge] ' + ((label && label.textContent) ? label.textContent : pill.textContent)) } catch (e) {}
  }

  function watch() {
    if (typeof MutationObserver === 'undefined') return
    var host = null
    try { host = document.querySelector('[data-annotation-for-dsh]') } catch (e) { host = null }
    if (!host) return
    var mo = new MutationObserver(function () {
      if (pending && typeof clearTimeout === 'function') clearTimeout(pending)
      if (typeof setTimeout === 'function') pending = setTimeout(run, 900)
    })
    try { mo.observe(host, { childList: true, subtree: true, attributes: true }) } catch (e) { /* ignore */ }
  }

  function boot() {
    applyVisible()   // 可见性由插件页那行的开关决定；第一次可见时顺手启动自检与 DOM 监听
    // 2026-10-30：面板里勾上那颗「显示自检角标」＝点名要看 → 连明细一起摊开，并且清掉「双击收成小圆点/本次隐藏」的残留，
    //   这样勾选的第一下就一定看得见东西（原来勾完只把胶囊按在安静模式里，用户读到的是「没效果」）。
    try {
      if (typeof window.addEventListener === 'function') window.addEventListener('dshap-badge-visible-change', function () {
        var on = false
        try { on = !!(window.localStorage && window.localStorage.getItem(VIS_KEY) === '1') } catch (eV) { on = false }
        if (on) { hideThisSession = false; collapsed = false; expanded = true }
        applyVisible()
      })
    } catch (e20) { /* ignore */ }
  }

  if (typeof setTimeout === 'function') setTimeout(boot, 1200)
  else boot()
})()

/* ══ A 方案 · 文字索引缓存 v1（2026-11-30 用户批准「做」）═══════════════════
 * 宿主是虚拟列表：滚出视野的消息会被真正卸载，跳转拿文字在 DOM 里捞必然时灵时不灵。
 * 这里改用**官方只读口** POST /api/session/page（schema 实测自 app.asar：
 *   {address:{kind:'session',sessionId}, beforeSeq?, maxMessages?}，cold-safe、按 seq 回溯），
 * 会话打开后静默把全文拉一遍，建 {seq → 文本} 索引存内存＋localStorage。
 * 本段只读宿主数据、不碰任何宿主行为；跳转改造（查索引→算页数→闭眼翻页）是下一步。 */
;(function dshapTextIndex() {
  var PAGE = 200          // 每次拉的条数
  var MAX_ROUNDS = 80     // 最多 1.6 万条，够二三十 k 的会话兜底
  var idx = null          // {sessionId, map:{seq:text}, done:false, at:ts}

  function findSessionId() {
    // 2026-12-02 索引修复第一通道：主插件挂出的权威 sid 读取器（宿主 uiSession → LS → store）。
    // 下面 URL/performance/DOM 探测降级为兜底——实测 dsh-app:// 下它们永远拿不到 sid。
    try {
      if (typeof window.__dshapReadSid === 'function') {
        var s0 = String(window.__dshapReadSid() || '')
        if (s0 !== '') { console.log('[方案A索引] sid 来自 __dshapReadSid: ' + s0.slice(0, 24)); return s0 }
      }
    } catch (_) { /* 落到兜底探测 */ }
    // 2026-11-30 实测：页面 origin=dsh-app://app，URL/LS 里没有 sid；宿主聊天数据走 WebSocket，
    // performance 里 /api/ 条目为 0。v3：先扩缓冲区（默认 250 会被挤爆），失败时把
    // 「条目总数 / api 条数 / 头 5 条样本」原样打出来——一次分清 缓冲/frame/键名 三种可能。
    try {
      if (typeof performance !== 'undefined') {
        try { performance.setResourceTimingBufferSize && performance.setResourceTimingBufferSize(10000) } catch (_) { /* ignore */ }
        var es = performance.getEntriesByType ? performance.getEntriesByType('resource') : []
        var apiN = 0, samples = [], sid = ''
        for (var i = es.length - 1; i >= 0; i--) {
          var u = String(es[i].name || '')
          if (u.indexOf('/api/') !== -1) {
            apiN++
            if (samples.length < 5) samples.push(u.slice(0, 160))
          }
          var m = u.match(/[?&](?:sessionId|session_id|sid|conversationId|threadId)=([^&#]+)/i)
          if (m && !sid) sid = decodeURIComponent(m[1])
        }
        if (sid) { console.log('[方案A索引] sid 来自 performance 条目: ' + sid.slice(0, 24)); return sid }
        // 键名不认识的兜底：404 那类 URL 形如 …/api/ch…?<key>=<8位hex>&seq=N —— 把 seq 参数所在的 query 值当候选
        for (var j2 = es.length - 1; j2 >= 0; j2--) {
          var u2 = String(es[j2].name || '')
          if (/[?&]seq=\d+/.test(u2)) {
            var m2 = u2.match(/[?&]([A-Za-z_]+)=([A-Za-z0-9]{6,40})&(?:[^&]*=)*seq=/)
            if (m2) { console.log('[方案A索引] sid 候选(键=' + m2[1] + '): ' + m2[2]); return m2[2] }
          }
        }
        console.log('[方案A索引] v3 诊断: 资源条目总数=' + es.length + ' api条数=' + apiN + (samples.length ? ' 样本:\n' + samples.join('\n') : ' （一条 /api/ 都没有＝数据在别的 frame 或全走 WS）'))
      }
    } catch (eDbg) { try { console.log('[方案A索引] v3 诊断异常: ' + (eDbg && eDbg.message)) } catch (_) {} }
    try {
      var el = document.querySelector('[data-session-id]')
      if (el && el.getAttribute('data-session-id')) return el.getAttribute('data-session-id')
    } catch (_) { /* ignore */ }
    return ''
  }
  function msgText(msg) {
    // 防御式取文本：message 形状未知，先 parts/content/text，再退化为整条 JSON 的关键串
    try {
      if (typeof msg === 'string') return msg
      var c = msg && (msg.text || msg.content)
      if (typeof c === 'string') return c
      if (Array.isArray(c)) {
        var out = []
        for (var i = 0; i < c.length; i++) { var p = c[i]; if (p && typeof p.text === 'string') out.push(p.text) }
        if (out.length) return out.join('\n')
      }
      // 2026-12-02 补：event 包装的正文常再挂一层 message/data（同文件上面刚钉的形状）
      if (msg && !c) {
        var deep = msg.message || msg.data
        if (deep && deep !== msg) { var dt = msgText(deep); if (dt) return dt }
      }
    } catch (_) { /* ignore */ }
    return ''
  }
  function build() {
    var sid = findSessionId()
    if (!sid) { console.log('[方案A索引] 没找到 sessionId（URL/DOM/LS 都空）→ 30 秒后重试'); setTimeout(build, 30000); return }
    // 【数据侧优化·清旧键 2026-12-03 · 用户「重启完第一次会很久，后面整个软件卡死」】
    //   上一刀只保证"以后不再写这么胖"，但盘上**历史遗留的胖键**（实测 leveldb 4.39 MB）还躺着，
    //   每轮读它照样卡。这里开拉之前先扫一遍：凡超过 600 KB 预算的 textIdx 一律删掉重建。
    try {
      var _pk = [], _pl = 0
      for (var _pi = 0; _pi < localStorage.length; _pi++) {
        var _k = localStorage.key(_pi)
        if (_k && _k.indexOf('dshap.textIdx.') === 0) { _pk.push(_k); _pl += (localStorage.getItem(_k) || '').length }
      }
      for (var _pj = 0; _pj < _pk.length; _pj++) {
        var _v = localStorage.getItem(_pk[_pj]) || ''
        if (_v.length > 600000) { localStorage.removeItem(_pk[_pj]); console.log('[方案A索引] 删除超预算旧索引 ' + _pk[_pj].slice(0, 30) + '… 体积=' + _v.length) }
      }
      if (_pk.length) console.log('[方案A索引] textIdx 盘点：键数=' + _pk.length + ' 合计字符=' + _pl)
    } catch (_) { /* ignore */ }
    // ===== 【第八刀·2026-12-04 开机白烧刀（用户原话「有多出出来没有用的程在跑」「减少计算量」）】=====
    //   读数（pic-1204-1951）：`[方案A索引] 完成(轮次A) 条数=5801 用时=4977ms`，紧接一行
    //   `体积 1784415B 超预算，已丢弃该会话索引` —— 每次开机花 **5 秒**把这个会话整本拉一遍，
    //   然后因为装不进 localStorage（预算 600 KB）**当场扔掉**，一分钱没换到。
    //   全文件搜过：这份索引没有任何人读（window.__dshapTextIndex 只有赋值、零读取；
    //   dshap.textIdx.* 只有清理程序在扫）。跳转走的是 DOM 直路（fastLocateByIndex），不碰它。
    //   改法＝上次丢掉过的会话，这次直接不拉（记一个几十字节的标记键），7 天后自动过期再试一次。
    //   没超预算的小会话照旧照拉照存 —— 功能与判定一个字没改。
    try {
      var _skKey = 'dshap.idxSkip.' + sid
      var _skAt = Number(localStorage.getItem(_skKey) || 0)
      if (_skAt > 0 && (Date.now() - _skAt) < 7 * 24 * 3600 * 1000) {
        console.log('[方案A索引] 该会话上次超预算已丢弃 → 本次不再拉全量（省一次整会话遍历）')
        return
      }
      if (_skAt > 0) localStorage.removeItem(_skKey)
    } catch (_) { /* ignore */ }
    if (idx && idx.sessionId === sid) return
    idx = { sessionId: sid, map: {}, done: false, at: Date.now() }
    try { window.__dshapTextIndex = idx } catch (_) { /* ignore */ }
    console.log('[方案A索引] 开拉 sid=' + sid.slice(0, 18) + '… 每页 ' + PAGE)
    var before = undefined, rounds = 0, t0 = Date.now(), gotFirstShape = false
    function step() {
      if (rounds++ >= MAX_ROUNDS) { finish('到达轮数上限') ; return }
      var payload = { address: { kind: 'session', sessionId: sid }, maxMessages: PAGE }
      // 2026-12-02 asar history() 原文：throughSeq＝inclusive log cut，beforeSeq＝日志偏移量（不是序号）。
      // 实测只翻 1 页就「拉到头」＝把 minSeq 当 beforeSeq 传、第二页空。改成 throughSeq=minSeq-1 往前回退。
      if (typeof before === 'number') payload.throughSeq = before - 1
      // 2026-12-02 实测回包明说：网关要 client-request 信封（type/rpcId/method/payload），裸参数整包被拒
      // 第二道实测（gateway/internal 原文）：payload 必须＝{args:{…}} 恰好一键（asar remoteRequest 判定）
      fetch('/api/session/page', {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        // 2026-12-02 gateway/arguments-invalid 原文「missing `request`; unexpected `address`,`maxMessages`」
        // ⇒ args 必须恰好一键名为 request，address/maxMessages/beforeSeq 全装进 request 内层
        body: JSON.stringify({ type: 'client-request', rpcId: 'dshap-' + Date.now() + '-' + rounds, method: 'session/page', payload: { args: { request: payload } } })
      }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status)
        return r.json()
      }).then(function (j) {
        // 2026-12-02 实测：宿主回的是 JSON-RPC 信封 {type,rpcId,result}——messages 在 result 里
        // （result.messages / result.rows / result.items；若 result 本身是数组就直接用）。
        // 旧解析只认顶层 j.messages，读到空 5ms 就误判「拉到头」＝缓存永远建不成的第二道病。
        var body = (j && j.result !== undefined && j.result !== null) ? j.result : j
        // result 若还是 {ok,…} 包装（成功时正文常挂 data/page/args），再剥一层
        // 2026-12-02 实测 result={ok:true,value:{…}}＝成功回包，正文在 value 里（旧链漏 value⇒读空误判拉到头）
        if (body && !Array.isArray(body) && typeof body.ok === 'boolean') body = body.value || body.data || body.page || body.args || body
        // 对称防御：网关回包也可能套单键 {args:{…}}——单键就剥，最多两层
        for (var uw = 0; uw < 2 && body && !Array.isArray(body) && Object.keys(body).length === 1; uw++) {
          var inner = body[Object.keys(body)[0]]
          if (!inner || typeof inner !== 'object') break
          body = inner
        }
        var arr = (body && (body.records || body.messages || body.rows || body.items)) || (Array.isArray(body) ? body : [])
        if (!gotFirstShape) {
          gotFirstShape = true
          try {
            console.log('[方案A索引] 首页形状 keys=' + Object.keys(j || {}).join(',') + ' 条数=' + arr.length +
              ' result类型=' + (Array.isArray(body) ? 'array' : typeof body) +
              (body && !Array.isArray(body) ? ' resultKeys=' + Object.keys(body).slice(0, 12).join(',') : ''))
            // 2026-12-02 实测 result={ok,error}＝宿主拒绝了这个请求——把拒绝原因原文念出来，照着修
            if (body && !Array.isArray(body) && (body.ok === false || body.error)) {
              console.log('[方案A索引] 宿主拒绝: ' + JSON.stringify(body.error || body).slice(0, 300))
            }
          } catch (_) {}
        }
        var minSeq = before
        for (var i = 0; i < arr.length; i++) {
          // 2026-12-02 实测+asar 源码钉死：records 每条＝{type:'event', event:{seq,…}}（historyRecordFirstSeq
          // 原文 return record.event.seq）。旧代码读平铺 msg.seq → 746 条全被跳过、索引空建。
          var rec = arr[i]
          var msg = (rec && rec.event && typeof rec.event === 'object') ? rec.event : rec
          var sq = msg && (typeof msg.seq === 'number' ? msg.seq : msg.seqNo)
          if (typeof sq !== 'number') continue
          if (typeof minSeq !== 'number' || sq < minSeq) minSeq = sq
          var tx = msgText(msg)
          // 【数据侧优化 2026-12-03 · 用户「重启完第一次会很久，后面整个软件卡死，是数据上还需要优化」】
          //   以前每条存 4000 字 → 一个会话的索引键实测把 leveldb 撑到 4.39 MB
          //   (@deepseek-ai\dsh-desktop\Local Storage\leveldb\012313.ldb)，每次读都要 JSON.parse 整坨。
          //   定位只用得到**前缀**（hintMissAtStepT 那套按开头匹配），400 字足够且体积降到 1/10。
          if (tx) idx.map[sq] = tx.slice(0, 400)
        }
        if (arr.length === 0 || typeof minSeq !== 'number' || minSeq === before) { finish(arr.length === 0 ? '拉到头' : 'seq 不再前进') ; return }
        before = minSeq
        setTimeout(step, 120)   // 让出主线程，静默后台
      }).catch(function (e) { finish('请求失败：' + (e && e.message)) })
    }
    function finish(why) {
      idx.done = true
      var n = Object.keys(idx.map).length
      console.log('[方案A索引] 完成(' + why + ') 条数=' + n + ' 用时=' + (Date.now() - t0) + 'ms')
      try {
        var blob = JSON.stringify(idx)
        // 【数据侧优化 同上】阈值 4 MB → 600 KB；**超限时顺手把这个旧胖键删掉**——以前只是"不写",
        //   盘上那份 4 MB 的老键永远留着,每轮读它照样卡。
        if (blob.length < 600000) localStorage.setItem('dshap.textIdx.' + sid, blob)
        else { try { localStorage.setItem('dshap.idxSkip.' + sid, String(Date.now())); localStorage.removeItem('dshap.textIdx.' + sid); console.log('[方案A索引] 体积 ' + blob.length + ' 超预算，已丢弃该会话索引（下次开机不再拉全量）') } catch (_) { /* ignore */ } }
      } catch (_) { /* ignore */ }
    }
    step()
  }
  if (typeof setTimeout === 'function') setTimeout(build, 6000)   // 等宿主路由/登录态就绪
  // 2026-11-30 用户点名「以前设置的一些勾选不起作用了」核对手段：开机 3 秒后把六个
  //   勾选的盘上真值念一遍（console 筛「勾选」）。值对＝设置在、生效逻辑问题；
  //   值不对＝根本没落盘。一眼分清病在哪层，不用再猜。直接读键，不依赖内层作用域。
  if (typeof setTimeout === 'function') setTimeout(function () {
    try {
      // 【隔离刀3 2026-12-07】一次性洗历史污染：anonSid 共享兜底(11-29)＋搬回传送带(12-06 117刀)
      // 期间写脏的桶 —— 这些条目的原文不属于任何真会话，就是截图里「全标不在屏上」那批。
      // 只删 anon-/unknown 前缀，真会话桶 dshap.items.session-* 一律不碰。
      try {
        var _kill = []
        for (var _ki = 0; _ki < window.localStorage.length; _ki++) {
          var _kk = window.localStorage.key(_ki)
          if (_kk === null) continue
          if (/^dshap\.items\.anon-/.test(_kk) || _kk === 'dshap.items.unknown' ||
            /^dshap\.hidden.*\.(anon-|unknown)/.test(_kk) || /\.unknown\.items$/.test(_kk) ||
            /__no-session__/.test(_kk)) _kill.push(_kk)
        }
        for (var _kj = 0; _kj < _kill.length; _kj++) { try { window.localStorage.removeItem(_kill[_kj]) } catch (_) {} }
        if (_kill.length > 0) console.log('[隔离] 已洗污染桶 ' + _kill.length + ' 把: ' + _kill.join(', '))
      } catch (_) { /* ignore */ }
      var g = function (k) { try { return window.localStorage.getItem(k) } catch (_) { return '(读不到)' } }
      console.log('[勾选] 锁定位置=', g('dshap.list.lock.v1'), ' 全部标注=', g('dshap.listAll'),
        ' 自动携带=', g('dshap.autoattach.v1'), ' 清空可恢复=', g('dshap.clearRecoverable'),
        ' 自检角标=', g('dshap-badge-visible'), ' 正文chip=', g('dshap.chip.visible'),
        ' ｜缺省: 锁=无(不勾) 全部=无(不勾) 携带≠0即勾 恢复≠0即勾 角标=1才勾 chip≠0即勾')
    } catch (_) { /* ignore */ }
  }, 3000)
})()

/* ══ 本地全文缓存 v1（2026-11-30 用户点名：网页版一点就过去，这里为什么做不到）
 * 病根：宿主聊天区是滑动窗口，读历史必须按轮次一页页向后端要（一次远跳 ≈50 次往返 ≈20s）。
 * 对策：把看到过的每一行正文按 seq 抠下来存 IndexedDB，攒成「整段文本」；之后定位＝本地 indexOf，
 *      毫秒级、零往返、重启后仍在。本段只读 DOM 与自己的库，不碰宿主行为。 */
;(function dshapTextCache() {
  if (typeof window === 'undefined') return
  var DB_NAME = 'dshapIdx'
  var STORE = 'txt'
  var mem = {}          // seq -> 文本
  // 【A刀·2026-12-24 完整锚点key表（用户批准「按 A→B 连着做」）】
  //   实证病根：seqOf(@L15734) 只抓 key 里第一个数字段 ⇒ 助手行 `14:assistant-step7:4` 抓 14、
  //   **你发的每一行** `13:input-message889f…` 也抓 13，几百条用户消息全挤进 mem[13] 同一个假槽互相覆盖，
  //   所以 516 条缓存里等于没有它们（打卡无 skipCacheSeq 就是这么来的）。
  //   这里另建一张以**完整 anchor key** 为键的正文表，谁都不覆盖谁；B 阶段再用这张表的 key 去反查真 seq。
  var keyMem = {}       // 完整 data-chat-anchor-key -> 文本
  var keyLen = {}       // 完整 key -> 原始长度（只在没见过时付一次 textContent）
  // 【刀·2026-12-24】挂到 window：点击链在另一处闭包里，B 阶段要按 key 反查得能拿到这张表
  try { window.__dshapKeyMem = keyMem } catch (_) { /* ignore */ }
  var blocks = {}       // seq -> { body, tools[] }（1.7.14 数据层：正文与工具片段分开存）
  var count = 0
  var db = null
  var sid = ''
  var lastHarvest = 0

  function log() {
    try { console.log.apply(console, ['[全文缓存]'].concat(Array.prototype.slice.call(arguments))) } catch (_) {}
  }

  function curSid() {
    // 【sid 单一来源刀·2026-12-10 盘上实证】`dsh.sessions.current` 在 leveldb 里 **hits=0**（这个键根本不存在），
    //   而下面两级是它唯一的取源 ⇒ 本函数**恒返 ''** ⇒ warmFromDb 开局 `sid===''` 直接 return，
    //   回灌从没跑过一次（复扫读数：dshap.warmDb 无记录）。插件另有一套**灵的**取 sid 逻辑
    //   （走宿主 store：currentSessionSource().getSnapshot().key，diag.last.sid 就是它给的，实测有值），
    //   但它在内层闭包里，本 IIFE 够不着 ⇒ 由那边把结果挂到 window.__dshapSid，这里优先读它。
    try { if (window.__dshapSid) return String(window.__dshapSid) } catch (_) {}
    try {
      var raw = window.localStorage.getItem('dsh.sessions.current')
      if (raw) { var o = JSON.parse(raw); if (o && o.sessionId) return String(o.sessionId) }
    } catch (_) {}
    try {
      var el = document.querySelector('[data-session-id]')
      if (el) { var a = el.getAttribute('data-session-id'); if (a) return a }
    } catch (_) {}
    return ''
  }

  function openDb(cb) {
    if (typeof indexedDB === 'undefined') { cb(null); return }
    try {
      var req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = function () {
        try { req.result.createObjectStore(STORE) } catch (_) {}
      }
      req.onsuccess = function () { cb(req.result) }
      req.onerror = function () { cb(null) }
    } catch (_) { cb(null) }
  }

  // 【第二十八刀·2026-12-05 批量落盘刀】用户读数（pic-1205-0302）：「一定要是有很长的一个时间的等待」
  //   ＋ 控制台 `[全文缓存] 就绪 …已缓存 0 条` → `攒到 928 条（本次 +883）`。
  //   真形状：原来 dbPut 每存一条正文就 `db.transaction(STORE,'readwrite')` 开**一个**事务，
  //   重启补缓存 883 条＝883 个事务排队提交（IndexedDB 提交要落盘、同 store 上串行）⇒
  //   开机那一下整界面被这条队列拖住。上一刀的 60ms 采集预算管不到它（那是 DOM 侧，这是磁盘侧）。
  //   改法＝攒批：**200 条或 1.2 秒**合成一个事务（883 条从 883 个事务降到 ~5 个）；
  //   pagehide 时立刻冲一次。代价（如实报）：极端情况下关机/关页正好卡在窗口里，
  //   最近 ≤1.2 秒内新收的正文没写进磁盘——内存里的 mem[] 仍在，本会话功能不受影响，
  //   只影响"下次开机预热"能省多少。
  var PENDING = [], _flushAt = Date.now(), _flushTimer = 0
  function dbFlush() {
    _flushTimer = 0
    if (!db || !PENDING.length) return
    var batch = PENDING.splice(0, PENDING.length)
    try {
      var tx = db.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE)
      for (var bi = 0; bi < batch.length; bi++) st.put(batch[bi].v, batch[bi].k)
      try { window.__dshapDbTx = (window.__dshapDbTx | 0) + 1 } catch (_) { /* ignore */ }
    } catch (_) { PENDING = batch.concat(PENDING) /* 事务开失败：这批退回队首，不吞数据 */ }
  }
  function dbPut(seq, text) {
    if (!db) return
    PENDING.push({ k: sid + '|' + seq, v: text })
    if (PENDING.length >= 200) { if (_flushTimer) { clearTimeout(_flushTimer); _flushTimer = 0 } _flushAt = Date.now(); dbFlush(); return }
    var np = Date.now()
    if ((np - _flushAt) >= 1200) { _flushAt = np; dbFlush() }
    else if (!_flushTimer) { _flushTimer = setTimeout(dbFlush, 1200) }
  }
  try { window.addEventListener('pagehide', function () { try { dbFlush() } catch (_) {} }) } catch (_) { /* ignore */ }

  // 【回灌刀·2026-12-10 用户原话「重启了，或者是切过不同的对话，它的缓冲都是起效的，不用每一次都去缓冲它」】
  //   盘上实证：本库过去**只有写侧**（dbPut→IndexedDB 库 dshapIdx / store txt，键 `sid|seq`），
  //   全文件搜 dbGet/getAll/回灌 零命中，boot() 只有 openDb + harvest ⇒ 重启后 mem={} ，
  //   所有"已激活"状态归零，又得从头一页页翻。这一刀补上缺的那半条路：
  //   把**当前会话**那批正文一次读回 mem —— find() 立刻命中＝点开就秒到，不用再缓冲一遍。
  //   归属先于数量：只认 `sid|` 前缀，绝不跨会话回灌；mem 里已有的（DOM 刚采的更新）不覆盖。
  function warmFromDb(cb) {
    var n = 0
    if (!db || sid === '') { if (typeof cb === 'function') cb(0); return }
    try {
      var tx = db.transaction(STORE, 'readonly'), stx = tx.objectStore(STORE)
      var rv = stx.getAll(), rk = stx.getAllKeys()
      tx.oncomplete = function () {
        try {
          var vs = rv.result || [], ks = rk.result || [], pre = sid + '|'
          for (var i = 0; i < ks.length; i++) {
            var kk = String(ks[i])
            if (kk.indexOf(pre) !== 0) continue                 // 别的会话的一律不进
            var sq = kk.slice(pre.length)
            if (mem[sq] !== undefined) continue
            mem[sq] = String(vs[i] || ''); count++; n++
          }
          try { localStorage.setItem('dshap.warmDb', JSON.stringify({ n: n, total: count, sid: sid, ts: Date.now() })) } catch (_) { /* ignore */ }
          if (n > 0) log('开机回灌 ' + n + ' 条（盘上缓存命中，不必重翻）· 现共 ' + count + ' 条')
        } catch (_) { /* 回灌失败不影响采集，harvest 照旧攒 */ }
        if (typeof cb === 'function') cb(n)
      }
      tx.onerror = function () { if (typeof cb === 'function') cb(0) }
    } catch (_) { if (typeof cb === 'function') cb(0) }
  }

  function seqOf(row) {
    try {
      var k = row.getAttribute('data-chat-anchor-key') || row.getAttribute('data-chat-node-key') || ''
      var m = /(\d+)/.exec(k)
      return m ? Number(m[1]) : null
    } catch (_) { return null }
  }

  // 1.7.14 数据层：把一行拆成正文 body + 工具片段 tools[]。
  //   选择器是候选表（真宿主结构未逐版实测），匹配不到＝整体进 body，行为不比旧版差；
  //   可用 localStorage dshap.toolSel 追加候选（逗号分隔），不用改代码。
  var TOOL_SEL_BASE = '[data-tool-call],[data-tool-key],details.dsh-tool,.tool-call,[data-tool-name]'
  function toolSel() {
    var extra = ''
    try { extra = String(localStorage.getItem('dshap.toolSel') || '') } catch (_) {}
    return TOOL_SEL_BASE + (extra ? ',' + extra : '')
  }
  function splitRow(row) {
    var full = String(row.textContent || '').replace(/\s+/g, ' ').trim()
    var out = { body: full, tools: [] }
    try {
      var clone = row.cloneNode(true)
      var ts = clone.querySelectorAll(toolSel())
      if (!ts || ts.length === 0) return out
      for (var t = ts.length - 1; t >= 0; t--) {
        var tt = String(ts[t].textContent || '').replace(/\s+/g, ' ').trim()
        if (tt.length > 0) out.tools.unshift({ text: tt })
        try { ts[t].parentNode.removeChild(ts[t]) } catch (_rm) {}
      }
      out.body = String(clone.textContent || '').replace(/\s+/g, ' ').trim()
    } catch (_) { out = { body: full, tools: [] } }
    return out
  }

  var lenMem = {}
  // 2026-12-03 卡顿第三刀（用户读数「都到毫秒级别了，600ms 太长，几十毫秒差不多」＋「其他东西保持功能不变」）：
  // 旧写法每拍把**所有挂载行**各读一遍 textContent —— 读这个值本身就要遍历整棵子树并物化字符串，
  // 成本＝会话总字数，第一/二刀只是降频，没去掉这个线性项。
  // 现在改成事件驱动：观察器只把「真发生变化的那一行」记进 DIRTY，harvest 只付脏行 + 没见过的新行的钱；
  // 其余行连 textContent 都不读。响应从「等下一次轮询」变成「变化即办（闸门 80ms）」。
  var DIRTY = {}
  function markDirty(node) {
    try {
      var row = node && node.closest ? node.closest('[data-chat-anchor-key]') : null
      if (!row) row = node && node.parentElement ? node.parentElement.closest('[data-chat-anchor-key]') : null
      if (!row) return
      var q = seqOf(row)
      if (q !== null) DIRTY[q] = true
    } catch (_) { /* 观察器上报失败不影响采集本身 */ }
  }
  // 【第五十五刀·2026-12-06 修 partOff 作用域】用户截图红字实测读数：
  //   `Uncaught ReferenceError: partOff is not defined  at harvest (client.js:11208)  at boot (client.js:11349)`
  //   根因：第三十八刀把 partOff 定义在 apply 的内层作用域（L1356，4 空格缩进），而 harvest 是模块级函数
  //   （2 空格缩进）够不着它 ⇒ harvest **每调一次就抛一次**（boot 一次 + DOM 每次变化一次 + 2s 定时器一次），
  //   索引永远攒不完，异常本身也在占主线程。另三个调用点(render/markers/deco)在内层能看见，所以没报。
  //   改法：这里补一个模块级同名定义（函数声明提升，harvest 立刻可见）；内层那个继续遮蔽外层，行为不变。
  //   语义与 L1356 那份逐字一致，不新增逻辑。退让口同原开关：localStorage dshap.offParts。
  function partOff(n) {
    try {
      var raw = localStorage.getItem('dshap.offParts')
      if (!raw) return false
      return (',' + String(raw).replace(/\s+/g, '') + ',').indexOf(',' + n + ',') >= 0
    } catch (_) { return false }
  }

  function harvest() {
    if (window.__dshapMark) window.__dshapMark('harvest')
    if (window.__dshapFused && window.__dshapFused()) return 0 // 第三十六刀·熔断
    if (partOff('harvest')) return 0 // 第三十八刀·分块闸（归因用，dshap.offParts）
    var now = Date.now()
    if (now - lastHarvest < 80) return 0 // 第三刀：400→80ms。因为只扫脏行，重放已经不再贵，闸门压到几十毫秒级别响应
    lastHarvest = now
    var rows = []
    try { rows = document.querySelectorAll('[data-chat-anchor-key]') } catch (_) { return 0 }
    var added = 0
    // 【第二十六刀·2026-12-05 采集预算刀】用户读数（pic-1205-0250）：「至少不卡死了，但从一点跳到另一个点还是很卡」
    //   ＋ 控制台成串「[全文缓存] 攒到 840→916 条（本次 +1）」。病形：跳转把一整片新区激活 ⇒ 几百行同时
    //   「没攒过」，而下面 :10462 的 `rows[i].textContent` 在跳过判断**之前**——每行都要把整棵子树拼成字符串，
    //   一拍之内全付 ⇒ 主线程被独占几百 ms＝他感觉的"跳一下卡一下"。
    //   改法＝给单拍设时间上限（60ms，每 32 行看一次表），到点收手；没收到的行标进 _hold，
    //   下一拍开头照旧处理（末尾 DIRTY=_hold）。**采集仍然一条不丢，只是不再一口气付完。**
    var _hb0 = Date.now(); var _hold = {}
    // 【第三十三刀·预算闸门前移 2026-12-05】 leveldb 实测读数：大会话(rows=8857) 里 ≥3s 长任务 17 条、
    //   最大 18,751ms，且尾部出现「每约 4 秒一次、每次 3.7~3.8s」的**周期性**连击；小会话(rows=161)
    //   同代码 0 条、最大仅 852ms ⇒ 成本随挂载行数线性增长，而 `setInterval(harvest,2000)` 每 2 秒重放一遍。
    //   旧写法两个洞：① 预算检查在 `seqOf()` 与跳过判断**之后**，且每 32 行才看一次表 ⇒ 一行超贵就整拍失控；
    //   ② 到点只是 `_hold[sq]=true; continue`——**continue 不结束循环**，剩下几千行照样跑完，60ms 是假的。
    //   改法：闸门提到每行之首、每行都看表(一次 Date.now 远低于任何 DOM 读)，到点立刻 break 并把
    //   **剩余全部行**标进 _hold（采集一条不丢，只是分拍付）。
    var _HB_MS = 40
    for (var i = 0; i < rows.length; i++) {
      if ((Date.now() - _hb0) > _HB_MS) {
        for (var j = i; j < rows.length; j++) { var _sq2 = seqOf(rows[j]); if (_sq2 !== null) _hold[_sq2] = true }
        harvest._cut = (harvest._cut | 0) + 1
        break
      }
      var sq = seqOf(rows[i])
      if (sq === null) continue
      // 【A刀·2026-12-24】先按完整 key 记一份正文（放在跳过判断之前：用户行的假 sq=13 早被 mem 判成"攒过"，
      //   放后面这一拍就永远轮不到它）。只读一次长度、只在没见过时拼串，成本受上面的 40ms 预算闸管。
      try {
        var _kk = String(rows[i].getAttribute('data-chat-anchor-key') || '')
        if (_kk !== '' && keyLen[_kk] === undefined) {
          var _kraw = rows[i].textContent || ''
          keyLen[_kk] = _kraw.length
          if (_kraw.length > 1) keyMem[_kk] = String(_kraw).replace(/\s+/g, ' ').trim()
        }
      } catch (_kpE) { /* 单行取键失败不影响整拍 */ }
      // 没变脏、且以前攒过的行 ⇒ 直接跳过，一次 textContent 都不读（这就是省掉的线性项）
      if (!DIRTY[sq] && mem[sq] !== undefined) continue
      // 2026-12-03 卡顿第一刀（用户读数「现在还是非常卡顿」）：旧写法每拍对**每一条已挂载行**都要
      // textContent → replace(/\s+/g,' ') → trim 重建一遍字符串，成本＝会话总字数；又被
      // MutationObserver(:9371)＋setInterval(harvest,2000)(:9372) 以 ~8次/秒 重放 ⇒ 聊天越长越卡，
      // 与内存无关（正好对上历史读数「重启也不行，还是越来越卡＝数据量驱动」）。
      // 现在先只比浏览器内部的原始长度（不生成新串、不走正则）：没变长的行当场跳过，
      // 只有真在长高的行（流式输出时通常就最后一两行）才付 replace / splitRow 的钱。
      var raw = rows[i].textContent || ''
      if (lenMem[sq] === raw.length) continue
      lenMem[sq] = raw.length
      var tx = String(raw).replace(/\s+/g, ' ').trim()
      if (tx.length < 2) continue
      var old = mem[sq]
      if (old && old.length >= tx.length) continue
      mem[sq] = tx
      count++
      added++
      dbPut(sq, tx)
      try { blocks[sq] = splitRow(rows[i]) } catch (_) {}
    }
    // 【第二十六刀·日志限流】这条原来「本次 +1」也念一行,跳转时成串刷几十行;DevTools 开着时
    //   每条 console.log 都要画一次 DOM（实测右上角几百条）＝我自己成了放大器。同一条信息 ≥5 秒念一次。
    if (added > 0 && (now - (harvest._logAt | 0)) >= 5000) { harvest._logAt = now; log('攒到 ' + count + ' 条（本次 +' + added + '）') }
    // 第三刀：本轮处理过的脏行清零；【第二十六刀】没来得及处理的行（_hold）重新标脏，下拍接着收，不漏
    DIRTY = _hold
    return added
  }

  // 找某段原文落在哪一条：先用原文，退化到前 40 字
  function find(text) {
    var q = String(text || '').replace(/\s+/g, ' ').trim()
    if (q.length < 4) return null
    // 【A刀·2026-12-24】先查完整 key 表：用户消息在 mem(seq) 里天生存不下（见 keyMem 注释），
    //   命中这里就带 key 返回（seq=0＝真轮次待 B 阶段反查），徽标与「全文」据此即可生效。
    for (var tK = 0; tK < 3; tK++) {
      var nK = [q, q.slice(0, 60), q.slice(0, 40)][tK]
      if (nK.length < 4) continue
      for (var kk in keyMem) {
        var atK = keyMem[kk].indexOf(nK)
        if (atK !== -1) return { seq: 0, key: kk, at: atK, text: keyMem[kk], needle: nK }
      }
    }
    var tries = [q, q.slice(0, 60), q.slice(0, 40)]
    for (var t = 0; t < tries.length; t++) {
      var needle = tries[t]
      if (needle.length < 4) continue
      for (var k in mem) {
        var at = mem[k].indexOf(needle)
        if (at !== -1) return { seq: Number(k), at: at, text: mem[k], needle: needle }
      }
    }
    return null
  }

  // ── 2026-11-30 v2 后台采集器 ──────────────────────────────────────────────
  //   用户原话：「它是有几十段，每一段能不能一次给它拼成一个整段」。
  //   宿主只会「按轮次装一页」，所以这里按「当前最小 seq - 1」向宿主借上一页，
  //   每借到一页就把 DOM 里的正文收进本库；不滚页面、不改宿主数据、可随时停。
  var allRun = null     // 正在跑时的状态对象，跑完置 null
  function minMounted() {
    var low = null
    try {
      var rowsR = document.querySelectorAll('[data-chat-anchor-key]')
      for (var i = 0; i < rowsR.length; i++) {
        var sq = seqOf(rowsR[i])
        if (sq === null) continue
        if (low === null || sq < low) low = sq
      }
    } catch (_) {}
    return low
  }
          function harvestAll(cb, maxPages) {   // 【第205刀·用户原话「我一次不要激活这么多…几乎秒激活的这么一个」】maxPages＝一批跑几页；不传＝老行为整趟
    if (allRun !== null) {
      // 已经在跑：把回调挂上去，别让调用方永远等（判定器实测会挂死）
      if (typeof cb === 'function') { try { allRun.cbs.push(cb) } catch (_) {} }
      return allRun
    }
    var st = { pages: 0, added: 0, low: minMounted(), stop: '', running: true, cbs: [] }
    allRun = st
    var noProg = 0
    var finished = false
    function finish() {
      if (finished) return
      finished = true
      st.running = false
      allRun = null
      log('采集结束(' + st.stop + ') · 页数 ' + st.pages + ' · 已缓存 ' + count + ' 条 · 最小 seq ' + (st.low === null ? '-' : st.low))
      // 【#3·2026-12-25】整趟采集跑到结束时，顺手把本会话每条批注的轮号记进地址簿。
      //   只在「全部缓存」那一趟各跑一次（P4：不许每拍扫）。新定位＝①轮号一次算准 ②徽标按索引重判，不承诺跳更快。
      try {
        var _IXh = window.__dshapAnnIdx
        if (_IXh && !_IXh.off() && String(localStorage.getItem('dshap.idxHarvest') || '') !== 'off') {
          var _sid3 = _IXh.sidNow()
          var _arih = null
          try { _arih = JSON.parse(localStorage.getItem('dshap.items.' + _sid3) || '[]') } catch (_jh3) { _arih = null }
          if (Array.isArray(_arih)) {
            var _pn3 = 0
            for (var _ih3 = 0; _ih3 < _arih.length; _ih3++) {
              var _km3 = String((_arih[_ih3] && _arih[_ih3].seqKey) || '')
              var _tm3 = _km3.match(/assistant-step(\d+)/)
              if (_km3 === '' || _tm3 === null) continue
              _IXh.put(_sid3, _km3, { t: parseInt(_tm3[1], 10), q: 0, f: String((_arih[_ih3] && _arih[_ih3].text) || '').replace(/\s+/g, '').slice(0, 40) })
              _pn3++
            }
            log('地址簿已记 ' + _pn3 + '/' + _arih.length + ' 条轮号（下次点击不再反查原文）')
          }
        }
      } catch (_ixhE) { /* 记不上不影响这次采集 */ }
      if (typeof cb === 'function') { try { cb(st) } catch (_) {} }
      var wl = st.cbs || []
      for (var w = 0; w < wl.length; w++) { try { wl[w](st) } catch (_) {} }
      st.cbs = []
    }
    function step() {
      if (st.stopNow === true) { st.stop = 'aborted'; finish(); return }
      if (!window.__dshapLoadThrough) { st.stop = 'no-api'; log('宿主没暴露 loadThrough → 采集器停手（只收眼前这些行）'); finish(); return }
      var low = minMounted()
      if (low === null) { st.stop = 'no-rows'; finish(); return }
      if (low <= 1) { st.stop = 'top'; finish(); return }
      var r = null
      try { r = window.__dshapLoadThrough(low - 1) } catch (_e) { r = null }
      if (r === null) { st.stop = 'no-api'; finish(); return }
      setTimeout(function () {
        // 【第205刀·审计读数定病根】harvest() 单拍只有 60ms 预算(@L14724)，到点把没收的行标进 _hold；
        //   旧写法每页只采一拍就翻下一页 ⇒ 整趟跑到顶了，列表里还留一堆「待激活」。现每页连补 4 拍
        //   （间隔 130ms ＞ harvest 自身 80ms 节流，不然补的那几拍会被节流吃掉），把这页真正收干净。
        var _setN = 0
        function settlePage() {
          st.added += harvest(); _setN++
          if (_setN < 4) { setTimeout(settlePage, 130); return }
        var nl = minMounted()
        st.pages++
        if (nl !== null && nl < low) { st.low = nl; noProg = 0 } else { noProg++ }
        log('采集第 ' + st.pages + ' 页 · 最小 seq=' + (nl === null ? '-' : nl) + ' · 已缓存 ' + count + ' 条')
        if (noProg >= 2) { st.stop = 'no-progress'; finish(); return }
          if (st.pages >= (maxPages || 80)) { st.stop = maxPages ? 'batch' : 'page-cap'; finish(); return }
          if (st.stopNow === true) { st.stop = 'aborted'; finish(); return }
          setTimeout(step, 350)
        }
        settlePage()   // 【第206刀】上一刀定义了 settlePage 却没调用 ⇒ 每页一次都不采集，这里补上
      }, 1200)
    }
    step()
    return st
  }

  function boot() {
    sid = curSid()
    // 【回灌刀·2026-12-10】库一就绪就把本会话历史正文读回来（异步，不挡 harvest、不挡界面首帧）
    openDb(function (d) { db = d; try { warmFromDb() } catch (_) { /* ignore */ } })
    harvest()
    try {
      if (typeof MutationObserver !== 'undefined') {
        var mo = new MutationObserver(function (ms) {
          // 第三刀：不再"有变化就全量扫"，只把变化的那一行记脏，然后立刻采（几十毫秒响应）
          for (var mi = 0; mi < ms.length; mi++) {
            var mm = ms[mi]
            if (mm.type === 'childList') {
              for (var ni = 0; ni < mm.addedNodes.length; ni++) markDirty(mm.addedNodes[ni])
              markDirty(mm.target)
            } else {
              markDirty(mm.target)
            }
          }
          var _pfh0 = window.__pf ? Date.now() : 0
          try { harvest() } finally { if (_pfh0 && window.__pf) { try { window.__pf.span('harvest.mo', Date.now() - _pfh0) } catch (_pfh1) { } } }
        })
        var root = document.querySelector('[data-chat-flow]') || document.body
        if (root) mo.observe(root, { childList: true, subtree: true })
      }
    } catch (_) {}
    // 用户滚动/宿主翻页时行会换一批，定时空扫一遍，把新出现的行补进索引
    // 【第五十六刀·2026-12-06 harvest 自计时】盘上实测读数（dshap.longTasks）：27 秒内 24 条长任务，
    //   其中 11 条 1,531~1,888ms，节奏每约 2.4~2.7 秒一次 —— 用户症状「卡的时候打不了字」本体。
    //   本行 setInterval(harvest,2000) 周期与之吻合；且第五十五刀修好 partOff 之前 harvest 一调就抛
    //   ReferenceError＝等于没跑，修好后它才真正开始每 2 秒跑满，所以必须直接量它每轮多少毫秒。
    //   做法：只在定时器这条链外面包一层计时，**harvest 本体一个字不动**；结果落 dshap.harvestStat。
    //   判读：若 max/avg 接近 1700ms ⇒ harvest 定罪；若稳定 <40ms 而 longTasks 仍有 1.7s ⇒ 本插件洗清，转查别处。
    //   退让口：localStorage dshap.hstat='0' 停止记录（不影响采集本身）。
    function harvestTimed() {
      var _h0 = Date.now()
      try { return harvest() } finally {
        try { window.__pf && window.__pf.span('harvest', Date.now() - _h0) } catch (_pf20) { }
        try {
          if (localStorage.getItem('dshap.hstat') !== '0') {
            var _dt = Date.now() - _h0
            var _hs = window.__dshapH || { n: 0, tot: 0, max: 0, over: 0 }
            _hs.n++; _hs.tot += _dt; _hs.last = _dt
            if (_dt > _hs.max) _hs.max = _dt
            if (_dt >= 200) _hs.over++
            window.__dshapH = _hs
            var _hn = Date.now()
            if (_hn - (window.__dshapHFlush || 0) > 1500) {
              window.__dshapHFlush = _hn
              localStorage.setItem('dshap.harvestStat', JSON.stringify({
                n: _hs.n, avg: Math.round(_hs.tot / _hs.n), max: _hs.max, over: _hs.over, t: _hn
              }))
            }
          }
        } catch (_) { /* 计时失败不影响采集 */ }
      }
    }
    try { setInterval(harvestTimed, 2000) } catch (_) {}
    // 【回灌刀·切会话半边 ·2026-12-10 用户原话「或者是切过不同的对话，它的缓冲都是起效的」】
    //   切到另一条对话：内存必须**换成那条自己那份**（旧的不清掉＝find() 会命中上一条会话的文本＝串），
    //   然后把它盘上存的那批读回来。所以切过去的头一拍就是热的，不用重新缓冲一遍。
    var _lastSidW = sid
    function sidWatch() {
      try {
        if (partOff('harvest')) return
        var c = curSid()
        if (c === '' || c === _lastSidW) return
        _lastSidW = c; sid = c
        mem = {}; blocks = {}; lenMem = {}; count = 0
        try { dbFlush() } catch (_) { /* ignore */ }
        warmFromDb()
        harvest()
        log('切会话 → 换成这条自己那份缓存')
      } catch (_) { /* ignore */ }
    }
    try { setInterval(sidWatch, 2000) } catch (_) {}
    // 空闲自动采集：页面稳定 8 秒后开始一次（只在当前会话、只读 DOM）。
    // 手动触发：控制台 __dshapTextCache.harvestAll()；想关掉：localStorage dshap.noHarvest=1
    // 【第十刀·2026-12-04 断粮刀】开机 8 秒自动全量翻页采集 = 用户原话「有多出出来没有用的程在跑」。
    //   实测读数（pic-1204-2119/2121）：[全文缓存] 攒到 886 条（本次 +828），右侧同一时间刷出
    //   几百条 /api/chats/…&seq=N 的 404，每页 loadThrough→等1.2s→harvest 全量扫 DOM→写 IndexedDB，
    //   最多 80 页≈2 分钟，正好盖在他点选/滚动那段时间上 ⇒ 整窗卡。
    //   现在改成**默认不自动跑**，只保留：① harvest() 每 2 秒收眼前这些行（便宜，批注照常恢复）；
    //   ② 手动口 __dshapTextCache.harvestAll()；③ 想要自动全量的话 localStorage dshap.harvestAll=1。
    try {
      setTimeout(function () {
        try {
          if (String(localStorage.getItem('dshap.noHarvest') || '') === '1') return
          if (String(localStorage.getItem('dshap.harvestAll') || '') !== '1') {
            console.log('[全文缓存] 自动全量采集已关（第十刀断粮）→ 只收眼前这些行；要开：localStorage dshap.harvestAll=1')
            return
          }
        } catch (_) {}
        if (minMounted() === null) return
        harvestAll()
      }, 8000)
    } catch (_) { /* ignore */ }
    try {
      window.__dshapTextCache = {
        find: find,
        harvest: harvest,
        count: function () { return count },
        harvestAll: harvestAll,
        stopHarvest: function () { if (allRun !== null) { allRun.stopNow = true } },
        state: function () { return allRun },
        blocks: blocks,
        low: minMounted,
        mem: mem,
        sid: function () { return sid }
      }
      log('就绪 sid=' + (sid || '(未取到)') + ' 已缓存 ' + count + ' 条')
    } catch (_) {}
  }

  try { setTimeout(boot, 1500) } catch (_) {}
})()

// ===== 【第二十一刀·2026-12-05 抓凶器（纯取证）＋第二十二刀放宽/熔断】=====
//   用户图证 pic-1205-0037：满屏 `GET dsh-app://api/chats_summer?session=…&after=…&token=…&skip=NNNNN`，
//   skip 每行 +50（11303→16629），全部 404，累计 521 个错误还在涨。
//   用户图证 pic-1205-0103（放宽的原因）：洪水换了脸 —— `dsh-app://api/chats?skip=14480 → 18900+`，
//   步长 +10，同样全 404，累计 **745 errors**。上一版只盯 `chats_summer` 所以一条没抓到＝我条件写窄了。
//   盘上取证：全 profile（含本插件全部备份）搜 `chats_summer` / `api/chats?skip` **零命中** ⇒ 运行时拼串或在宿主包里。
//
//   现在做两件事：
//   ① 抓栈（默认开）：凡是 `dsh-app://api/` 且带 `skip=` 的请求，念出前 4 次的**调用栈**并计数；
//      另外用真实响应码统计**连续 404 次数**写进 window.__dshapSummer.e404（这才叫量到，不靠猜）。
//   ② 熔断（**默认关**，行为零变化）：`localStorage dshap.blockChatsFlood='1'` 后重启，一旦连续 404 ≥ 8 次，
//      就对同一个接口直接回一个空列表（`{"items":[],"sessions":[],"chats":[]}`，status 200），
//      让那个"失败也加 skip"的循环拿到"没有更多了"从而停下。这是**因果实验开关**：开了就不卡＝凶手就是它。
//   拆掉：`window.__dshapSummerOff()`；不打日志：`localStorage dshap.noSummerWatch='1'`。
;(function () {
  try {
    if (String(localStorage.getItem('dshap.noSummerWatch') || '') === '1') return
    if (!(typeof window !== 'undefined' && typeof window.fetch === 'function')) return
    var _of = window.fetch
    var W = window.__dshapSummer || (window.__dshapSummer = { n: 0, stacks: 0, e404: 0, blocked: 0 })
    // 【第二十三刀·2026-12-05 限速刀（把上一刀的"熔断"整个撤掉）】用户实测读数：**开了熔断 → 侧栏会话列表变空**。
    //   这条副作用是硬证据：`api/chats?skip=` 是宿主侧栏的**真数据源**，不是坏掉的垃圾空转。
    //   ⇒ 拦截作废（砍真功能违反你的前提「确保所有功能能用的前题下」）。改成**只限速、一个请求都不拦**：
    //     连续 404 ≥ 8 次之后，同一分页模式的请求**照发**，但强制每 ≥260ms 才放一个（≤4 次/秒），
    //     把「每秒几十次 fetch ＋ 每次的错误处理」这个密度压下去；返回内容仍由服务端决定，语义一字未改。
    //   关掉限速：localStorage dshap.noFloodThrottle='1'（重启生效）。顺手把误开的熔断键清掉，防侧栏再空。
    var _throttle = String(localStorage.getItem('dshap.noFloodThrottle') || '') !== '1'
    W.throttleOn = _throttle
    W.blockOn = false
    try { if (String(localStorage.getItem('dshap.blockChatsFlood') || '') === '1') localStorage.removeItem('dshap.blockChatsFlood') } catch (_) { /* ignore */ }
    window.__dshapSummerOff = function () { try { window.fetch = _of } catch (_) {} }
    // 「像洪水」的判据：URL 里带 skip= 分页参数，且是 /api/chat… 或 …_summer（chats / chats_summer 都算）
    var _isFlood = function (u) { return u.indexOf('skip=') >= 0 && (u.indexOf('/api/chat') >= 0 || u.indexOf('_summer') >= 0) }
    var _slot = 0
    window.fetch = function (input) {
      var _args = arguments
      var _u = ''
      try {
        _u = typeof input === 'string' ? input : (input && input.url) || ''
      } catch (_) { _u = '' }
      if (!_isFlood(_u)) { return _of.apply(window, _args) }
      W.n = (W.n | 0) + 1
      if (W.stacks < 4) {
        W.stacks = (W.stacks | 0) + 1
        var _st = '[抓凶器] 第 ' + W.n + ' 次分页请求（看 skip）：' + _u.slice(0, 190)
          + '\n调用栈↓\n' + String((new Error('flood').stack) || '(无栈)').split('\n').slice(1, 9).join('\n')
        console.log(_st)
        // 【掉线刀补】同一份栈落盘，免得失手错过截图；localStorage 写不进就算了
        try { if (typeof window.__dshapFloodLog === 'function') window.__dshapFloodLog(_st) } catch (_) { /* ignore */ }
      }
      // 【限速刀】只有连续 404 ≥8 次才生效（健康时一律直发，正常体验一点不碰）
      if (_throttle && (W.e404 | 0) >= 8) {
        var _nowT = Date.now()
        var _waitT = 260 - (_nowT - _slot)
        if (!(_waitT > 0)) { _waitT = 0; _slot = _nowT } else { _slot = _nowT + _waitT }
        if (_waitT > 0) {
          W.throttled = (W.throttled | 0) + 1
          return new Promise(function (_res) {
            setTimeout(function () { try { _res(_of.apply(window, _args)) } catch (_te) { _res(null) } }, _waitT)
          })
        }
      }
      var _p = null
      try { _p = _of.apply(window, _args) } catch (_fe) { W.e404 = (W.e404 | 0) + 1; throw _fe }
      try {
        if (_p && typeof _p.then === 'function') {
          _p.then(function (r) {
            if (r && r.status === 404) { W.e404 = (W.e404 | 0) + 1 } else if (r && r.ok) { W.e404 = 0 }
          }, function () { W.e404 = (W.e404 | 0) + 1 })
        }
      } catch (_) { /* ignore */ }
      return _p
    }
    console.log('[抓凶器] 已挂上（放宽版：凡 /api/chat*_…?skip= 都算）。连续 404 计数看 window.__dshapSummer.e404；限速=' + (_throttle ? '开(≥260ms/次)' : '关') + '，熔断已撤（它会清空侧栏）')
  } catch (_) { /* ignore */ }
})()

// ===== 【第二十四刀·2026-12-05 掉线刀】=====
//   用户原话「总是被断开」。实测定位（本轮）：
//     · 宿主包 F:\deepseekharness\resources\app.asar（209,083,007 B）搜 `chats_summer` / `api/chats` / `?skip=` **全 0 命中**
//       ⇒ 那堵 404 不是宿主前端写的，运行时拼串或别的插件发的 ⇒ 必须靠调用栈指名；
//     · 他截图里另有红字 `ws://…/handleOf/ws/notices` 失败、`/api/events net::ERR_FAILED` ⇒ 事件流也在挂＝"被断开"的直接来源；
//     · 本插件搜 `WebSocket|EventSource` 只有注释，我自己不开任何连接，WS 也不走 fetch ⇒ 与上一刀限速无关。
//   这一刀做两件事，都**只记录、不改行为**，而且**写进 localStorage**（不再依赖截图时机）：
//     ① 包一层 WebSocket：记下每次 close 的 code/reason/url + 次数 → localStorage dshap.wsLog（最近 14 条），
//        控制台只在第 1、5、15… 次打一行，不刷屏；连接本身原样返回，不拦不拖。
//     ② 把「抓凶器」的洪水调用栈同时落盘 localStorage dshap.floodLog（最近 12 条）。
//   自查口（控制台敲）：`__dshapDrop()` → 一次打印【掉线统计＋洪水栈】，不用翻 Network。
//   关掉：localStorage dshap.noDropWatch='1'（重启生效）。
;(function () {
  try {
    if (String(localStorage.getItem('dshap.noDropWatch') || '') === '1') return
    if (!(typeof window !== 'undefined' && typeof window.WebSocket === 'function')) return
    var _OW = window.WebSocket
    var LOGK = 'dshap.wsLog', FLK = 'dshap.floodLog'
    var push = function (k, line) {
      try {
        var a = JSON.parse(String(localStorage.getItem(k) || '[]'))
        if (!Array.isArray(a)) a = []
        a.push(line)
        while (a.length > 14) a.shift()
        localStorage.setItem(k, JSON.stringify(a))
      } catch (_) { /* 存不下就算了 */ }
    }
    // 让「抓凶器」那段也能落盘（两段各自独立，缺一段也不报错）
    try {
      window.__dshapFloodLog = function (s) { push(FLK, String(s).slice(0, 600)) }
    } catch (_) { /* ignore */ }
    var D = window.__dshapDropStat || (window.__dshapDropStat = { opened: 0, closed: 0, errs: 0 })
    window.__dshapDrop = function () {
      var ws = [], fl = []
      try { ws = JSON.parse(String(localStorage.getItem(LOGK) || '[]')) } catch (_) {}
      try { fl = JSON.parse(String(localStorage.getItem(FLK) || '[]')) } catch (_) {}
      console.log('【掉线统计】开=' + (D.opened | 0) + ' 断=' + (D.closed | 0) + ' 错=' + (D.errs | 0) + '（本页面自打开起）')
      console.log('【最近断开】\n' + (ws.length ? ws.join('\n') : '(无)'))
      console.log('【洪水调用栈（落盘版）】\n' + (fl.length ? fl.join('\n---\n') : '(无，说明这一页没发过 ?skip= 请求)'))
      return { ws: ws.length, flood: fl.length }
    }
    function PatchedWS(url, protocols) {
      var s = (protocols === undefined) ? new _OW(url) : new _OW(url, protocols)
      try {
        D.opened = (D.opened | 0) + 1
        var _t0 = Date.now()
        s.addEventListener('close', function (ev) {
          D.closed = (D.closed | 0) + 1
          var line = '断 code=' + (ev && ev.code) + (ev && ev.reason ? ' reason=' + String(ev.reason).slice(0, 60) : '')
            + ' 活了=' + (Date.now() - _t0) + 'ms ' + String(url).slice(0, 120)
          push(LOGK, line)
          if ((D.closed | 0) === 1 || (D.closed | 0) % 10 === 0) { console.log('[掉线刀] 第 ' + D.closed + ' 次断开 → ' + line + '（明细敲 __dshapDrop()）') }
        })
        s.addEventListener('error', function () {
          D.errs = (D.errs | 0) + 1
          push(LOGK, '错 ' + String(url).slice(0, 120))
        })
      } catch (_) { /* 记不上也不影响连接 */ }
      return s
    }
    PatchedWS.prototype = _OW.prototype
    try { PatchedWS.CONNECTING = _OW.CONNECTING; PatchedWS.OPEN = _OW.OPEN; PatchedWS.CLOSING = _OW.CLOSING; PatchedWS.CLOSED = _OW.CLOSED } catch (_) {}
    window.WebSocket = PatchedWS
    window.__dshapDropOff = function () { try { window.WebSocket = _OW } catch (_) {} }
    console.log('[掉线刀] 已挂上：WebSocket 的断/错会记进 localStorage dshap.wsLog，自查敲 __dshapDrop()')
  } catch (_) { /* ignore */ }
})()

// ============================================================================
// 【发布说明 · 2026-12-25】原此处的"测试回传探针"（POST 到本机 :18899）已整体移除。
//   它是本机调试用的，别人机器没有接收端会持续产生失败请求；移除后插件行为与之前完全一致。
// ============================================================================
