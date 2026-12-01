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

    // ============================== 样式 ==============================
    var STYLE_ID = 'annotation-for-dsh-style'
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
        '  justify-content: center; min-width: 15px; height: 15px; padding: 0 2px;',
        '  border-radius: 8px; border: none;',
        '  background: var(--dsw-alias-text-accent, #4c9aff); color: #fff;',
        '  font-family: var(--dsw-font-family, system-ui); font-size: 10px; font-weight: 700; line-height: 1;',
        '  vertical-align: super; box-shadow: 0 1px 2px rgba(0,0,0,.3); pointer-events: auto; cursor: pointer;',
        '  transition: filter .12s ease; }',
        '.dsh-ann-num:hover { filter: brightness(1.15); }',
        'body:has([role="dialog"][aria-modal="true"]) [data-annotation-overlay],',
        'body:has([role="dialog"][aria-modal="true"]) [data-annotation-num-layer] { display: none; }',
        '.dsh-ann-tip { animation: dsh-ann-pop .12s var(--ds-ease-in-out, ease); }',
        // 可交互浮层始终使用不透明主题底色；菜单 token 在新版宿主可能带 alpha，
        // 默认状态、键盘聚焦和鼠标悬停都不能让正文穿透影响可读性。
        '@keyframes dsh-ann-fadein { from { opacity: 0; } to { opacity: 1; } }',
      ].join('\n')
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

    function quoteWithSource(q) {
      return q.sourcePath ? '[' + q.sourcePath + ']\n' + q.text : q.text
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
    function allMessageRows() {
      var modern = document.querySelectorAll('[data-chat-flow-kind]')
      if (modern.length > 0) return Array.prototype.slice.call(modern)
      var focus = focusMessageRows()
      if (focus.length > 0) return focus
      return Array.prototype.slice.call(document.querySelectorAll('[data-time-hover-root]'))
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
    // 2026-11-30 用户读数「重启也不行，还是越来越卡」＝数据量驱动，不是内存泄漏。
    //   自动成本计：任何一拍超过 80ms 就记进 localStorage dshap.slowTicks（滚动留 30 条），
    //   离线可读——不用再让用户跑控制台，哪一拍吃主线程直接看数。纯记录，不改任何行为。
    var SLOW_TICKS = []
    function tickCost(name, ms, extra) {
      try {
        if (!(ms >= 80)) return
        var rowsN = 0
        try { rowsN = document.querySelectorAll('[data-chat-flow-kind]').length } catch (_) { /* ignore */ }
        SLOW_TICKS.push({ n: String(name), ms: Math.round(ms), rows: rowsN, x: String(extra || ''), t: Date.now() })
        if (SLOW_TICKS.length > 30) SLOW_TICKS.shift()
        localStorage.setItem('dshap.slowTicks', JSON.stringify(SLOW_TICKS))
      } catch (_) { /* ignore */ }
    }
    try { window.__dshTickCost = tickCost } catch (_) { /* ignore */ }
    function locateQuote(quote, saved) {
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
        if ((now - hit.at) < 120) return null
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
      // 2026-11-30 预算闸：本次真定位里所有贵扫描共用 25ms；到点就停扫（返回"没找到"，
      // 下一轮重建还会再试）。普通会话跑不超预算＝行为零变化。
      LOCATE_BUDGET.until = Date.now() + 25
      var fresh = locateQuoteImpl(quote, saved)
      LOCATE_BUDGET.until = 0
      if (fresh !== null) {
        LOCATE_MEMO[key] = { range: fresh, at: now }
      } else {
        LOCATE_MEMO[key] = { range: null, at: now }
      }
      return fresh
    }
    function locateQuoteImpl(quote, saved) {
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
          // 文件变化后只接受唯一匹配，避免标记重复代码中的另一处。
          var text = bodies[d].textContent || ''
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
            var uniq = null
            var uniqN = 0
            var uniqAborted = false
            for (var ur = 0; ur < rows.length; ur++) {
              // 预算闸：超时就放弃「唯一命中」判定（判不准就不接受，保持 v1.3.6 纪律）
              if (LOCATE_BUDGET.until !== 0 && Date.now() > LOCATE_BUDGET.until) { uniqAborted = true; break }
              var uSpans = allNormSpans(rows[ur].textContent || '', quote, rows[ur])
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
      // 锚作废时，它带的 rowHead / ctx 也一起弃用（那些都是从用户行抄来的，对助手原文无意义）。
      if (!anchorDead && saved !== undefined && saved !== null && saved.rowHead !== '') {
        for (var r = 0; r < rows.length; r++) {
          // 2026-11-30 预算闸：行多了扫不完就中途收手（少画一块 ≠ 冻结整页）
          if (LOCATE_BUDGET.until !== 0 && Date.now() > LOCATE_BUDGET.until) break
          var rowText = rows[r].textContent || ''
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
      var ctx = saved !== undefined && saved !== null && !anchorDead
        && ((saved.ctxBefore || '') !== '' || (saved.ctxAfter || '') !== '')
        ? { before: saved.ctxBefore || '', after: saved.ctxAfter || '' }
        : null
      var best = null
      var bestScore = -1
      for (var i = 0; i < rows.length; i++) {
        // 2026-11-30 预算闸：长会话主凶（条数×行数×行长），到点收手
        if (LOCATE_BUDGET.until !== 0 && Date.now() > LOCATE_BUDGET.until) break
        var full = rows[i].textContent || ''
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
      var sessions = ctx.sessions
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
          + 'box-sizing:border-box;width:340px;max-height:55vh;overflow:auto;padding:10px;border-radius:12px;'   // 2026-11-29 P0-6（用户「按 P0 改…面板 max-height 55vh」）：60vh→55vh，条目多时面板内部滚动，不再顶满屏挡字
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
        function hideKey() { return HIDE_KEY_LEGACY + '.' + currentSidOrAnon() }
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
        var NOTE_KEY = 'dshap.notes'
        function readMap(key) {
          try {
            var o = JSON.parse(localStorage.getItem(key))
            return (o !== null && typeof o === 'object') ? o : {}
          } catch (_) { return {} }
        }
        function writeMap(key, o) { try { localStorage.setItem(key, JSON.stringify(o)) } catch (_) { /* ignore */ } }
        function keyOf(item) { return item.pending ? ('P|' + String(item.id)) : ('S|' + String(item.text)) }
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
          var notes = readMap(NOTE_KEY)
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
            seen[key] = 1
            out[j].idx = (out[j].visIdx > 0) ? out[j].visIdx : ((idxMap[out[j].text] !== undefined) ? idxMap[out[j].text] : (j + 1))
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
            var notes = readMap(NOTE_KEY)
            notes[keyOf(it)] = next
            writeMap(NOTE_KEY, notes)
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
          }
          listSig = ''
          renderList()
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
          try {
            localStorage.setItem(restoredStoreKey(), '[]')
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
        function progBar(msg) {
          try {
            var el = document.getElementById('dshap-prog')
            if (msg === null) { if (el !== null) el.remove(); return }
            if (el === null) {
              el = document.createElement('div')
              el.id = 'dshap-prog'
              el.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;' +
                'padding:8px 16px;border-radius:20px;font-size:13px;font-weight:600;' +
                'background:#0b57d0;color:#fff !important;box-shadow:0 4px 16px rgba(0,0,0,.45);pointer-events:none;'
              document.body.appendChild(el)
            }
            el.textContent = msg
          } catch (_) { /* ignore */ }
        }
        function jumpTo(text, color) {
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
                    var _alls = document.querySelectorAll('[data-chat-anchor-key]')
                    var _candKey = '', _candLen = 0, _candInp = -1
                    for (var _si = 0; _si < _alls.length; _si++) {
                      var _ak = String(_alls[_si].getAttribute('data-chat-anchor-key') || '')
                      if (_ak.indexOf(_sqm[1] + ':') !== 0) continue
                      var _atc = String(_alls[_si].textContent || '')
                      var _ahit = _atc.indexOf(raw) !== -1 || _atc.replace(/\s+/g, ' ').indexOf(needle) !== -1 ||
                        (compact.length >= 4 && _atc.replace(/\s+/g, '').indexOf(compact) !== -1)
                      if (!_ahit) continue
                      var _ainp = _ak.indexOf(':input-message') !== -1 ? 0 : 1
                      var _al = _atc.replace(/\s+/g, '').length
                      if (_candKey === '' || _ainp < _candInp || (_ainp === _candInp && _al < _candLen)) {
                        _candKey = _ak; _candLen = _al; _candInp = _ainp; hit0 = _alls[_si]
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
                try { markersSig = null; renderMarkers(true) } catch (_) { /* ignore */ }
                var _jtNow2 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
                window.__dshAnnJumpMs.scroll = Math.round(_jtNow2 - _jtNow)
                window.__dshAnnJumpMs.total = Math.round(_jtNow2 - _jt0)
                console.log('[跳转计时] 定位=' + window.__dshAnnJumpMs.find + 'ms 滚动+钉位=即时 绘制=' + window.__dshAnnJumpMs.scroll + 'ms 合计=' + window.__dshAnnJumpMs.total + 'ms')
              } catch (_tm) {
                try { markersSig = null; renderMarkers(true) } catch (_) { /* ignore */ }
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
                try { markersSig = null; renderMarkers(true) } catch (_) { /* ignore */ }
                var _jtNow2 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()
                window.__dshAnnJumpMs.scroll = Math.round(_jtNow2 - _jtNow)
                window.__dshAnnJumpMs.total = Math.round(_jtNow2 - _jt0)
                console.log('[跳转计时] 定位=' + window.__dshAnnJumpMs.find + 'ms 滚动+钉位=即时 绘制=' + window.__dshAnnJumpMs.scroll + 'ms 合计=' + window.__dshAnnJumpMs.total + 'ms')
              } catch (_tm) {
                try { markersSig = null; renderMarkers(true) } catch (_) { /* ignore */ }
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
            if (tries < 40 && clickLoadOlder()) {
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
                  var afterN = 0
                  try { afterN = document.querySelectorAll('[data-chat-flow-kind]').length } catch (e2) { afterN = 0 }
                  // 第二把尺子：最老锚键变了＝真翻了页（行数尺子会被虚拟化卸载抵消）
                  var _fk = ''
                  try { var _fe2 = document.querySelector('[data-chat-anchor-key]'); if (_fe2 !== null) _fk = String(_fe2.getAttribute('data-chat-anchor-key')) } catch (e5) { _fk = '' }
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
            try {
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
          if (want !== '') {
            for (var r = 0; r < rows.length; r++) {
              if (rows[r].key !== '' && rows[r].key === want) return { turn: rows[r].turn, seq: fixSeq(rows[r].turn, rows[r].seq) }
            }
          }
          // 键里通常带 seq：取键里数字与各轮 seq 最近的那一轮（容差 12，避免误跳太远）
          var nums = want.match(/\d+/g)
          if (nums !== null) {
            var bestI = -1
            var bestD = 1e9
            for (var n2 = 0; n2 < nums.length; n2++) {
              var v = parseInt(nums[n2], 10)
              if (!(v > 0)) continue
              for (var q2 = 0; q2 < rows.length; q2++) {
                if (!(rows[q2].seq > 0)) continue
                var d = rows[q2].seq > v ? rows[q2].seq - v : v - rows[q2].seq
                if (d < bestD) { bestD = d; bestI = q2 }
              }
            }
            if (bestI >= 0 && bestD <= 12) return { turn: rows[bestI].turn, seq: fixSeq(rows[bestI].turn, rows[bestI].seq) }
          }
          return null
        }
        function findHostNavigator() {
          try { if (window.__dshAnnNav && typeof window.__dshAnnNav.navigateToTurn === 'function') return window.__dshAnnNav } catch (_) { /* ignore */ }
          var el = null
          try { el = document.querySelector('[data-chat-following-tail]') || document.querySelector('[data-chat-flow-kind]') } catch (_) { el = null }
          if (el === null) return null
          var fk = null
          try { for (var k in el) { if (k.indexOf('__reactFiber$') === 0) { fk = k; break } } } catch (_) { fk = null }
          if (fk === null) return null
          var node = el[fk]
          var hops = 0
          while (node !== null && hops < 80) {
            var hk = node.memoizedState
            var nh = 0
            while (hk !== null && nh < 40) {
              var ms = hk.memoizedState
              if (ms !== null && typeof ms === 'object' && typeof ms.navigateToTurn === 'function') {
                try { window.__dshAnnNav = ms } catch (_) { /* ignore */ }
                console.log('[annotation跳转] 官方翻页把手已拿到（fiber 第 ' + hops + ' 层）')
                return ms
              }
              hk = hk.next
              nh++
            }
            node = node.return
            hops++
          }
          console.log('[annotation跳转] 没摸到官方把手（宿主内部结构变了）→ 走快速翻页链')
          return null
        }
        /** A方案主开关：调一次官方 loadThrough，让宿主自己连翻页把目标 seq 挂出来；
         *  挂出后重入 jumpTo（直达分支 querySelector 命中即滚到位）。8 秒没挂出＝退回翻页链。 */
        function hostNavJump(sk, text, color) {
          // seqKey 形如 `<seq>:assistant-step<seq>:0`（宿主 NodeKey）→ 首个数字段就是 seq。
          var m = String(sk).match(/\d+/g)
          if (m === null) return false
          var seq = parseInt(m[0], 10) || 0
          // 2026-11-30 刀6（用户「我的意思是秒到」）：摸得到轮次表就用它的真实 seq，
          // 猜大了会多翻一大段历史＝多等几秒；猜不到才退回锚键里的首个数字段。
          try {
            var rj0 = annResolveAnchor(sk)
            if (rj0 !== null && rj0.seq > 0) seq = rj0.seq
          } catch (_rj0) { /* 摸不到轮次表：用锚键首个数字段 */ }
          if (!(seq > 0)) return false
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
            return (row !== null && row.isConnected) ? row : null
          }
          // 2026-11-30 刀7（用户「还是慢呀」）：锚键对不上时（旧标注键格式不同 / 宿主换了 key）
          //   光按 sk 找永远找不到 → 15 秒等待 + 几十次翻页，用户看到的才是「数半天」。
          //   这里按条目里存着的原文再找一遍，找到就落地。
          function ltRowByText(txt) {
            var t = String(txt || '').replace(/\s+/g, '')
            if (t.length < 3) return null
            var probe = t.slice(0, Math.min(24, t.length))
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
          function ltLand(row, byText) {
            try { window.__dshAnnJumpHint = { row: row, text: String(text || ''), ts: Date.now() } } catch (_) { /* ignore */ }
            var ok = false
            try { ok = jumpTo(text, color) } catch (_) { ok = false }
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
            if (hostNavJump._ltStamp === stamp) return false
            // 退链后 jumpTo 会重入本函数且带新 stamp —— 同一个标注 6 秒内只许试一次，
            // 否则 L4「加载完没挂出」会变成无限重试（实测 8 秒里打了 20 轮 loadThrough）。
            if (hostNavJump._ltDeadSk === sk && Date.now() - (hostNavJump._ltDeadAt || 0) < 6000) return false
            // 目标行已经在页面上（同一会话内跳、或上次已加载到）→ 一次加载都不烧，直接交给直达路径。
            if (ltRowOf(sk) !== null) {
              console.log('[annotation跳转] 目标行已在页面上 → 不调 loadThrough，直接落地')
              return false
            }
            hostNavJump._ltStamp = stamp
            var tLT = Date.now()
            hostNavJump._ltT0 = tLT
            function stage(n) {
              // n=0 先按锚键猜的 seq（快）；n=1 传 0 全量（保证覆盖到会话开头）
              // 2026-11-30 刀8：只按锚键 seq 发一次，永不传 0（传 0 ＝ 让宿主一路走到会话开头）。
              var target = seqGuess > 0 ? seqGuess : 1
              console.log('[annotation跳转] 走宿主官方 loadThrough(seq=' + target + ')' + (n === 0 ? '' : '（全量兜底）'))
              var settled = false
              function after() { settled = true }
              try {
                var pr = face.loadThrough(target)
                if (pr !== null && typeof pr === 'object' && typeof pr.then === 'function') pr.then(after, after)
                else after()
              } catch (_lt1) {
                console.log('[annotation跳转] loadThrough 抛错 →', _lt1 && _lt1.message)
                return false
              }
              progShow('官方历史加载：正在把上下文加载到目标位置…')
              function poll() {
                if (window.__dshAnnPagingAt !== stamp) return   // 已被新的跳转接管
                var row = ltRowOf(sk)
                if (row !== null) { jumpStatSet({ ok: true, how: 'loadThrough', ms: Date.now() - tLT }); ltLand(row, false); return }
                if (settled === true) {
                  // 锚键对不上（旧标注键格式不同 / 宿主换了 key）→ 按存的原文再找一遍，
                  // 别因为找不到 key 就白等 15 秒再翻几十页。
                  var rowB = ltRowByText(text)
                  if (rowB !== null) {
                    console.log('[annotation跳转] 锚键没对上，按原文文本命中目标行 → 直接落地')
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
                if (mountedNow !== hostNavJump._ltMounted) {
                  hostNavJump._ltMounted = mountedNow
                  hostNavJump._ltMovedAt = Date.now()
                }
                var stalled = Date.now() - (hostNavJump._ltMovedAt || tLT)
                if (settled === true || waited > 4200 || stalled > 1600) {
                  console.log('[annotation跳转] 官方加载没把目标行挂出来（' + (waited / 1000).toFixed(1) + 's，'
                    + (settled === true ? '加载结束' : '页面不再增长') + '）→ 交回翻页链')
                  hostNavJump._ltDeadSk = sk
                  hostNavJump._ltDeadAt = Date.now()
                  try { jumpTo(text, color) } catch (_lt2) { /* ignore */ }
                  return
                }
                if (waited > 400) progShow('官方历史加载中… ' + (waited / 1000).toFixed(1) + 's')
                setTimeout(poll, 60)
              }
              setTimeout(poll, 60)
              return true
            }
            try { hostNavJump._ltMounted = document.querySelectorAll('[data-chat-anchor-key]').length } catch (_m3) { hostNavJump._ltMounted = 0 }
            hostNavJump._ltMovedAt = Date.now()
            return stage(0)
          }
          function fireNav(nav) {
            // 2026-11-30 刀3：旧版传 anchor.kind='stale' + turn=null，宿主两条判定全不认
            //   （kind 只认 'loaded'|'unloaded'；landJump 靠 scrollToTurn(turn)，null 永远落不了地
            //   → 整段历史翻完再静默失败＝用户看到的「开了半天说找不到」）。现在按真契约传。
            var turnUse = null
            var seqUse = seq
            // 方案A（m01089）：建标注时存下的轮次优先——重启后不必再从纤维里推断。
            try {
              var tm0 = JSON.parse(localStorage.getItem('dshap.turns') || '{}') || {}
              var tHit = tm0[sk]
              if (typeof tHit === 'number' && isFinite(tHit) && tHit >= 0) {
                turnUse = tHit
                console.log('[annotation跳转] 快照命中：这条标注建标时记的是第 ' + tHit + ' 轮')
              }
            } catch (_tm2) { /* 表坏了就当没有 */ }
            try {
              var rj = annResolveAnchor(sk)
              if (rj !== null) { if (turnUse === null) turnUse = rj.turn; if (rj.seq > 0) seqUse = rj.seq }
            } catch (_rj) { /* 摸不到梯子就走下面翻页链，不拿 turn=null 去空翻 */ }
            if (turnUse === null) {
              // 宿主 landJump 靠 scrollToTurn(turn)：turn 为空＝必然落不了地（旧版就是这样白翻完历史再报找不到）。
              // 摸不到轮次表就直接交回翻页链，让它一页一页验，别烧一次全量加载。
              console.log('[annotation跳转] 摸不到轮次表（turn 必填）→ 直接走翻页链')
              return false
            }
            console.log('[annotation跳转] 走官方翻页 loadThrough（turn=' + turnUse + ' seq≈' + seqUse + '）')
            try { nav.navigateToTurn({ turn: turnUse, prompt: '', response: '', anchor: { kind: 'unloaded', seq: seqUse } }) } catch (e) {
              console.log('[annotation跳转] 官方把手调用失败 →', e && e.message)
              return false
            }
            var t0 = Date.now()
          function pollNav() {
            var row = null
            try { row = document.querySelector('[data-chat-anchor-key="' + sk + '"]') } catch (_) { row = null }
            if (row === null) { try { row = document.querySelector('[data-focus-anchor-key="' + sk + '"]') } catch (_2) { row = null } }
            if (row !== null && row.isConnected) {
              try { window.__dshAnnJumpHint = { row: row, text: String(text || ''), ts: Date.now() } } catch (_) { /* ignore */ }
              var ok = false
              try { ok = jumpTo(text, color) } catch (_) { ok = false }
              if (ok === true && window.__dshAnnPagingAt === stamp) {
                try { window.__dshAnnLoadMoreTries = 0 } catch (_) { /* ignore */ }
                try { repaintMarkers() } catch (_) { /* ignore */ }
                return
              }
            }
            if (Date.now() - t0 < 8000) { setTimeout(pollNav, 150); return }
            console.log('[annotation跳转] 官方翻页 8 秒没挂出目标 → 退回快速翻页链')
            try { if (jumpTo(text, color) === true && window.__dshAnnPagingAt === stamp) { try { window.__dshAnnLoadMoreTries = 0 } catch (_) { /* ignore */ }; try { repaintMarkers() } catch (_) { /* ignore */ } } } catch (_3) { /* ignore */ }
          }
          setTimeout(pollNav, 150)
          return true
          }
          // 刀1 优先：官方 loadThrough 不需要轮次号，重启后照样成立；旧的两条只当兜底。
          if (hostLoadThroughJump(seq) === true) return true
          var nav0 = findHostNavigator()
          if (nav0 !== null) return fireNav(nav0)
          // 2026-11-30 重启病根治（用户原话「开了半天，最后你告诉我找不到」）：刚重启那会儿
          //   React fiber 还没挂出 navigateToTurn 把手，旧版当场 return false → 掉进 B 链
          //   慢翻页/按钮缺失即放弃。现在每 250ms 重摸把手，最多 2.5 秒；期间进度条给反馈。
          //   超时置 _gaveUp：本次交回 B 链（jumpTo 重入时直接 return false，不重复重试、无循环）。
          if (hostNavJump._gaveUp === true) return false
          progShow('官方翻页：正在唤起宿主加载…')
          var rt0 = Date.now()
          function retryNav() {
            var navR = null
            try { navR = findHostNavigator() } catch (_) { navR = null }
            if (navR !== null) { if (fireNav(navR) === true) return }
            if (Date.now() - rt0 < 2500) { setTimeout(retryNav, 250); return }
            hostNavJump._gaveUp = true
            console.log('[annotation跳转] 官方把手 2.5 秒没就绪 → 退回快速翻页链')
            try { if (jumpTo(text, color) === true && window.__dshAnnPagingAt === stamp) { try { window.__dshAnnLoadMoreTries = 0 } catch (_) { /* ignore */ }; try { repaintMarkers() } catch (_) { /* ignore */ } } } catch (_9) { /* ignore */ }
          }
          setTimeout(retryNav, 250)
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
        function progShow(label) {
          try {
            var el = progNode()
            if (el === null) {
              el = document.createElement('div')
              el.id = 'dshap-prog'
              // 纯反馈、不可点：pointer-events:none，绝不挡用户任何操作
              el.style.cssText = 'position:fixed;right:26px;bottom:96px;z-index:2147483000;min-width:200px;padding:9px 13px;border-radius:10px;font-size:13px;font-weight:600;color:#fff;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.45);background-size:200% 100%;background-image:linear-gradient(90deg,#2f6fd0,#5aa2ff 45%,#2f6fd0);animation:dshap-prog-slide 1.1s linear infinite;'
              document.body.appendChild(el)
            }
            el.removeAttribute('data-final')
            el.style.animation = 'dshap-prog-slide 1.1s linear infinite'
            el.style.backgroundImage = 'linear-gradient(90deg,#2f6fd0,#5aa2ff 45%,#2f6fd0)'
            el.textContent = label || '正在定位批注…'
          } catch (_) { /* 进度条画不出来不影响跳转 */ }
        }
        function progTick(pages, ms) {
          try {
            var el = progNode()
            if (el === null || el.hasAttribute('data-final')) return
            el.textContent = '正在定位批注… 已翻 ' + pages + ' 页 · ' + ms + ' ms'
          } catch (_) { /* ignore */ }
        }
        function progEnd(finalMsg) {
          try {
            var el = progNode()
            if (el === null) return
            if (!finalMsg) { if (el.parentNode) el.parentNode.removeChild(el); return }
            el.setAttribute('data-final', '1')
            el.style.animation = 'none'
            el.style.backgroundImage = 'none'
            el.style.backgroundColor = String(finalMsg).charAt(0) === '到' ? '#2e7d32' : '#8a6d1f'
            el.textContent = String(finalMsg)
            setTimeout(function () {
              try {
                var e2 = progNode()
                if (e2 !== null && e2.getAttribute('data-final') === '1' && e2.parentNode) e2.parentNode.removeChild(e2)
              } catch (_) { /* ignore */ }
            }, 1400)
          } catch (_) { /* ignore */ }
        }
        // keyframes 只注入一次（不塞进插件启动样式，免得动到既有 CSS 锚点）
        function progCss() {
          try {
            if (document.getElementById('dshap-prog-css') !== null) return
            var st = document.createElement('style')
            st.id = 'dshap-prog-css'
            st.textContent = '@keyframes dshap-prog-slide { from { background-position: 200% 0; } to { background-position: 0 0; } }'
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
              // 2026-11-29 目标#6：从点击同步段挪下来的装饰重扫（rAF ≈16ms，与 :2582 已确立的
              //   「下一帧只画一次」同源；失败不影响重画）。
              try { decorateAll() } catch (_) { /* 装饰失败不影响重画 */ }
              try {
                markersSig = null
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
              try { requestAnimationFrame(paintOnce); setTimeout(paintOnce, 250); return } catch (_) { /* ignore */ }
            }
            setTimeout(paintOnce, 16)
            if (typeof scheduleMarkerRedraw === 'function') scheduleMarkerRedraw(250)
          }
          // 2026-12-01 刀1（用户「瞬间落到原文」）：目标常在未加载区，markerListFor() 里没有它 →
          //   jumpTo 里 annSk='' → 直达从不触发 → 掉进旧翻页链干等宿主挂行（实测 ~10s）。
          //   盘上 persistRestored 那份全量清单带 seqKey 且与挂载无关，直接按文本取 sk 喂官方 hostNavJump
          //   （内部 loadThrough 翻页到目标 seq）。命中即落地；取不到 sk/不可达一律静默退回下面的 jumpTo 链。
          try {
            if (typeof hostNavJump === 'function' && typeof restoredStoreKey === 'function') {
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
          setTimeout(function () { done = true; progEnd('没找到这条批注（14 秒内没翻到）') }, 14000)
          var tick = function () {
            // 令牌不是自己的 = 用户已经点了别的条目 → 当场停手，不再抢滚动条
            if (done) return
            try { if (jumpToScrolling._token !== myJump) return } catch (_) { /* ignore */ }
            // 2026-11-28 用户读数「大纲里非当前激活的那几条点不动，要人去找到激活的方法」：
            //   旧版只滑一趟（顶→底）就收手，且 total 是开跑那一刻算死的——宿主挂了更早的
            //   那批之后内容变长，它就再也没往新长出来的那段找过。现在：
            //   ① total 每拍重算；② 爬到顶就原地停一会儿、连着点「加载更早」，等内容真长出来
            //   再继续爬；③ 预算 9s → 14s。每一拍照旧试 jumpTo，命中当场停 + 同帧画标记。
            total = Math.max(1, sc.scrollHeight - sc.clientHeight)
            var atTop = sc.scrollTop <= 1
            if (Date.now() - progLast > 120) { progLast = Date.now(); progTick(pagesLoaded, Date.now() - tRun) }
            if (atTop && sto === 0 && Date.now() - t0 < 1600) {
              if ((olderBeat++ % 2) === 0 && clickLoadOlder()) pagesLoaded++
              requestAnimationFrame(tick); return
            }
            var span = Math.abs(sto - sfrom)
            var dur = Math.min(300, 70 + span * 0.08)
            var k = Math.min(1, (Date.now() - t0) / dur)
            sc.scrollTop = sfrom + (sto - sfrom) * k
            if (Date.now() - last > 60) {
              last = Date.now()
              // 每 3 拍（≈180ms）点一次宿主的「加载更早」，让它把更早那段挂上来；
              // 没这按钮时 clickLoadOlder 直接返回 false，不影响原来的纯滚动查找。
              if ((olderBeat++ % 3) === 0 && clickLoadOlder()) pagesLoaded++
              if (jumpTo(text, color)) {
                done = true; repaintMarkers(); progEnd('到了')
                try {
                  if (window.__dshapClickCost) { window.__dshapClickCost.roll = Date.now() - t0; window.__dshapClickCost.res = 'found(滚动)' }
                } catch (_) { /* ignore */ }
                return
              }
            }
            if (k < 1) { requestAnimationFrame(tick); return }
            if (++leg >= 4) { done = true; progEnd('没找到这条批注'); return }
            sfrom = sc.scrollTop; sto = (leg % 2 === 1) ? total : 0; t0 = Date.now()
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
          progCss(); progShow('正在定位批注… 已翻 0 页 · 0 ms')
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
            for (var i = 0; i < marks.length; i++) {
              var el = marks[i]
              if (el.style.display === 'none') continue
              if (el.className === 'dsh-ann-num') { if (!el.style.background) return true } else if (!el.style.getPropertyValue('--ann-hl')) return true
            }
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
        var ITEM_COLOR_KEY = 'dshap.itemColors'
        function colorForItem(text, idx) {
          var m = readMap(ITEM_COLOR_KEY)
          // 2026-11-30 用户原话「小标的色彩和本身标的文字色彩没有对应上」：页面徽标/大纲徽标/色块
          //   三处调用有的传裸原文、有的传带「批注：…」尾巴的全文 → 查表键与哈希键劈叉，同一条两种色。
          //   入口统一去尾巴＝所有调用方共用同一个键（旧手记色仍按原键兜底一次）。
          var t0 = String(text || '')
          var tk = t0.replace(/\s*批注[:：][\s\S]*$/, '').trim()
          if (tk === '') tk = t0
          var v = m['S|' + tk] !== undefined ? m['S|' + tk] : m['S|' + t0]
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
        function rememberItemColor(text, hex) {
          if (typeof text !== 'string' || text === '') return
          if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return
          var m = readMap(ITEM_COLOR_KEY)
          m['S|' + text] = hex
          writeMap(ITEM_COLOR_KEY, m)
        }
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

        function applyMarkerState() {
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
            var itemMap = readMap(ITEM_COLOR_KEY)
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
              var _bc = document.querySelectorAll('.dsh-ann-hl[data-ann-index]')
              var _idxCol = {}
              for (var _bi = 0; _bi < _bc.length; _bi++) {
                var _bk = _bc[_bi].getAttribute('data-ann-index')
                if (_bk === null || _idxCol[_bk] !== undefined) continue
                _idxCol[_bk] = colorForItem(String(_bc[_bi].getAttribute('data-ann-text') || ''), parseInt(_bk, 10) || 0)
              }
              var _bn = document.querySelectorAll('.dsh-ann-num[data-ann-index]')
              for (var _ni = 0; _ni < _bn.length; _ni++) {
                var _nk = _bn[_ni].getAttribute('data-ann-index')
                var _nc = _idxCol[_nk]
                if (_nc === undefined) continue
                if (/^#[0-9a-fA-F]{6}$/.test(_nc)) {
                  _bn[_ni].style.background = _nc
                  var _nks = inkSafe(_nc); _bn[_ni].style.color = _nks.c
                  if (_nks.s !== '') { _bn[_ni].style.textShadow = _nks.s } else { _bn[_ni].style.textShadow = '' }
                }
              }
            } catch (_) { /* ignore */ }
            if (itemDirty) writeMap(ITEM_COLOR_KEY, itemMap)
          } catch (_) { /* ignore */ }
        }
        var listOpen = false
        var listTimer = null
        var listSig = ''
        function listSignature() {
          var items = collectAnnotations()
          var s = String(items.length)
          for (var i = 0; i < items.length; i++) s += '|' + items[i].text + ':' + items[i].note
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
                applyMarkerState()
                var sig = listSignature()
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
          allWrap.title = '不勾＝只显示已激活（对话里已加载出来）的标注；勾上＝显示整个对话里的全部标注（更早、还没滚动到/未渲染的也列出，标成「不在屏上」）'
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
            var done = 0
            var fire = function (e) {
              e.stopPropagation(); e.preventDefault()
              if (done) return
              done = 1; fn(); setTimeout(function () { done = 0 }, 400)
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
          cb.style.cssText = 'cursor:pointer;padding:0 6px;font-size:18px;line-height:1;color:var(--dsw-alias-label-secondary,#aaa);'
          cb.addEventListener('click', function (e) { e.stopPropagation(); setListOpen(false) })
          hb.appendChild(cb)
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
              var rowEl = document.createElement('div')
              rowEl.style.cssText = 'display:flex;gap:8px;align-items:flex-start;padding:6px;border-radius:8px;cursor:pointer;'
              rowEl.addEventListener('mouseenter', function () { rowEl.style.background = 'rgba(127,127,127,.18)' })
              rowEl.addEventListener('mouseleave', function () { rowEl.style.background = 'transparent' })
              var badgeNum = (it.idx !== undefined && it.idx > 0) ? it.idx : (idx + 1)
              var badge = document.createElement('span')
              var badgeBg = (function () {
                // 2026-12-01 刀C2（用户「小标颜色和标记色彩一样」）：大纲圆点直接借用同号正文高亮的实色，物理同源必一致；借不到才回退算法。
                try {
                  var _hb = document.querySelector('.dsh-ann-hl[data-ann-index="' + String(badgeNum) + '"]')
                  if (_hb) { var _hc = String(_hb.style.background || _hb.style.backgroundColor || '').trim(); if (/^(#[0-9a-fA-F]{3,8}|rgba?\()/.test(_hc)) return _hc }
                } catch (_) { /* ignore */ }
                return colorForItem(it.text, badgeNum) || '#e8e8e8'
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
              if (it.offscreen) {
                // 「全部标注」列出来的早期条目：宿主还没渲染这一行，跳不过去，但条数与原文看得见
                var ot = document.createElement('span')
                ot.textContent = '不在屏上'
                ot.title = '这条批注在更早的消息里，宿主还没把那一段渲染出来；往上滚到它之后这条就能点着跳'
                ot.style.cssText = 'flex:0 0 auto;font-size:12px;color:#9a9a9a;border:1px dashed currentColor;border-radius:6px;padding:0 6px;'
                rowEl.appendChild(ot)
              }
              var acts = document.createElement('div')
              acts.style.cssText = 'flex:0 0 auto;display:flex;gap:8px;align-items:center;'
              // 宿主 0.2.2-rc.3 起 click 可能不上来：pointerdown 也认，400ms 内去重防双触发
              var bindAct = function (btn, fn) {
                var done = 0
                var fire = function (e) {
                  e.stopPropagation(); e.preventDefault()
                  if (done) return
                  done = 1; fn(); setTimeout(function () { done = 0 }, 400)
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
              var goBtn = document.createElement('span')
              goBtn.textContent = '↦ 跳正文'; goBtn.title = '滚动到页面上那条原文（长会话可能要等宿主加载）'
              goBtn.style.cssText = 'cursor:pointer;font-size:12px;padding:2px 8px;border-radius:6px;'
                + 'border:1px solid var(--dsw-alias-border-inverted,#555);color:#9ecbff;'
              bindAct(goBtn, function () {
                var old = listPanel.querySelector('.dshap-miss')
                if (old !== null) old.remove()
                var res = 'error'
                try { res = jumpToScrolling(it.text, colorForItem(it.text, badgeNum)) } catch (_) { /* ignore */ }
                if (res === 'missing') {
                  var miss = document.createElement('div')
                  miss.className = 'dshap-miss'
                  miss.textContent = '未找到该句（可能已滚出或被重排）'
                  miss.style.cssText = 'color:#ff8a8a;font-size:12px;margin-top:6px;'
                  listPanel.appendChild(miss)
                  setTimeout(function () { if (miss.parentNode !== null) miss.remove() }, 2500)
                }
              })
              acts.insertBefore(goBtn, eb)
              var detail = document.createElement('div')
              detail.style.cssText = 'display:none;flex:1 1 100%;margin:6px 0 2px;padding:8px 10px;border-radius:8px;'
                + 'background:rgba(127,127,127,.10);font-size:13px;line-height:1.7;white-space:pre-wrap;'
                + 'word-break:break-word;color:#e8e8e8;border-left:3px solid ' + (colorForItem(it.text, badgeNum) || '#e8e8e8') + ';'
              var statusEl = document.createElement('div')
              statusEl.style.cssText = 'display:none;flex:1 1 100%;font-size:12px;line-height:1.6;color:#9ecbff;margin:-2px 0 6px;'
              // 2026-12-01 用户 m（截图 pic-1201-0133-228f7cf0.png）：「我没要后面这个展开来的大面板，
              //   包括里面这个小的面板，展开这么多文字也不需要呀，我想的是在原文里面去看快速定位呀」
              //   → 点行＝直接发起宿主跳转落到原文，并关闭大纲面板；不再开本地文字块浮层、不再展开全文。
              bindAct(rowEl, function () {
                var oldMiss = listPanel.querySelector('.dshap-miss')
                if (oldMiss !== null) oldMiss.remove()
                var resRow = 'error'
                try { resRow = jumpToScrolling(it.text, colorForItem(it.text, badgeNum)) } catch (_) { /* ignore */ }
                if (resRow === 'missing') {
                  var toastRow = document.createElement('div')
                  toastRow.textContent = '未找到该句（可能已滚出或被重排），面板留着再试一次'
                  toastRow.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:2147483000;'
                    + 'background:#2b1d1f;color:#ff8a8a;font-size:13px;padding:8px 14px;border-radius:10px;border:1px solid rgba(255,138,138,.4);'
                  document.body.appendChild(toastRow)
                  setTimeout(function () { if (toastRow.parentNode !== null) toastRow.remove() }, 2500)
                } else {
                  try { setListOpen(false) } catch (_) { /* ignore */ }
                }
              })
              listPanel.appendChild(rowEl)
              listPanel.appendChild(detail)
              listPanel.appendChild(statusEl)
            })(i, items[i])
          }
          var lf = document.createElement('div')
          lf.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px solid rgba(127,127,127,.25);font-size:12px;line-height:1.7;color:var(--dsw-alias-label-tertiary,#999);'
          // 2026-11-30 刀7：跳转耗时直接显示在页脚——用户点一次就知道慢在哪一段，
          //   不用开控制台、不用我猜。
          var stRaw = null
          try { stRaw = JSON.parse(localStorage.getItem('dshap.jumpStat') || 'null') } catch (_st) { stRaw = null }
          var stLine = ''
          if (stRaw !== null && typeof stRaw.ms === 'number') {
            var stHow = stRaw.how === '原文命中' ? '原文命中' : (stRaw.ok === true ? '官方加载命中' : '退回翻页链（慢）')
            stLine = '上次跳转 <b>' + (stRaw.ms / 1000).toFixed(2) + 's</b> · ' + stHow + '<br>'
          }
          // 2026-12-01 刀B（版本串三处打架）：这一行才是**真被渲染**的页脚；
          //   L8529 的 ANN_FOOT_TEXT 常量从没上屏，改版本号只改这里。
          //   数值以已发布的 git tag / package.json 为准（v1.7.15），不再手写高于发布的号。
          lf.innerHTML = 'dsh-xwide-annotation <b>v1.7.15</b> · 2026-12-01<br>'
             + stLine
             + '适配 DeepSeek Harness <b>0.2.x</b>（实测 0.2.21 / Electron）<br>'
            + '原作者 <a href="https://github.com/omdsh-dev/dsh-annotation" target="_blank" rel="noreferrer">omdsh-dev（MIT）</a>'
            + ' · 发布页：<a href="https://github.com/XWIDE/dsh-xwide-annotation" target="_blank" rel="noreferrer">github.com/XWIDE/dsh-xwide-annotation</a><br>'
            + '升级 <a href="https://github.com/XWIDE" target="_blank" rel="noreferrer"><b>X-WIDE</b></a> · '
            + '<a href="https://space.bilibili.com/374064919" target="_blank" rel="noreferrer">B 站 374064919</a> · '
            + '<a href="mailto:xiupk@sina.com.cn">xiupk@sina.com.cn</a>'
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
            if (document.querySelectorAll('.dsh-ann-hl, .dsh-ann-num').length === 0 && markerListFor().length > 0) {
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
            rep.domHl = document.querySelectorAll('.dsh-ann-hl').length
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
            s.hl = document.querySelectorAll('.dsh-ann-hl').length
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
          mentionPanel.style.left = Math.round(Math.max(8, r.left)) + 'px'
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

      var host = document.createElement('div')
      host.setAttribute('data-annotation-for-dsh', '')
      document.body.appendChild(host)
      var overlay = document.createElement('div')
      overlay.setAttribute('data-annotation-overlay', '')
      overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:900;'
      document.body.appendChild(overlay)

      // 编号单独成层：overlay 是 z-index 900 的 stacking context，编号挂在里面
      // 只能跟着它走——既会被宿主里层级更高的内容压住，也会被输入框/头部的
      // 裁剪一起切掉（表现为「滚到输入框上就不显示」）。分层之后编号有自己
      // 统一的层级（1100，仍低于胶囊/菜单层），不随宿主文档结构变化，也不再
      // 参与标记层的裁剪。
      var numLayer = document.createElement('div')
      numLayer.setAttribute('data-annotation-num-layer', '')
      numLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1100;'
      document.body.appendChild(numLayer)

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
        // 2026-11-28 病根修复（用户原话「重启或者说过一会儿它就好了」）：
        //   旧版 sessionId 拿不到就直接不写 / 读空 —— 宿主服务晚一步绑上，批注就凭空消失。
        //   现在：拿不到 id 也照写（兜底键），等 id 出现了再把兜底那份搬回真会话名下。
        if (sessionId === undefined || sessionId === null || sessionId === '') {
          try { return parsePendingQuotes(localStorage.getItem(PENDING_FALLBACK_KEY)) } catch (_) { return [] }
        }
        try {
          var own = parsePendingQuotes(localStorage.getItem(pendingStorageKey(sessionId)))
          if (own.length === 0) {
            var fb = parsePendingQuotes(localStorage.getItem(PENDING_FALLBACK_KEY))
            if (fb.length > 0) {
              localStorage.setItem(pendingStorageKey(sessionId), JSON.stringify(fb))
              localStorage.removeItem(PENDING_FALLBACK_KEY)
              console.log('[annotation] 兜底批注已并入当前会话：', fb.length, '条')
              return fb
            }
          }
          return own
        } catch (err) {
          console.warn('[annotation] 读取待发送批注失败：', err)
          return []
        }
      }

      function writePendingQuotes(sessionId) {
        try {
          var key = (sessionId === undefined || sessionId === null || sessionId === '')
            ? PENDING_FALLBACK_KEY : pendingStorageKey(sessionId)
          if (ui.quotes.length === 0) {
            localStorage.removeItem(key)
            // 列表清空时把兜底键一并清掉，避免下次拿到真 id 又"复活"一批已删的
            if (key !== PENDING_FALLBACK_KEY) localStorage.removeItem(PENDING_FALLBACK_KEY)
          } else {
            localStorage.setItem(key, stringifyPendingQuotes(ui.quotes))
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
          el.style.cssText = 'position:fixed;z-index:1300;left:50%;bottom:88px;transform:translateX(-50%);max-width:min(420px,calc(100vw - 24px));padding:8px 14px;border-radius:10px;background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));border:1px solid var(--dsw-alias-border-inverted);box-shadow:var(--dsw-shadow-lv3);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family,system-ui);font-size:12px;pointer-events:none;'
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
      function onLayoutChange() {
        if (!__dshapOwner()) return   // 旧实例不再随滚动/缩放重绘（2026-11-27）
        if (anchorRaf) return
        anchorRaf = true
        requestAnimationFrame(function () {
          anchorRaf = false
          // 滚动进行中（followSettleTimer 还在）就跳过这次全量重画 —— 标记此刻由 translateY 跟手，
          // 等滚动停下 140ms 再由 followSettleTimer 重画一次。这是「半天才挪过来」的根治点。
          if (ui.quotes.length > 0) {
            if (followSettleTimer === null) renderMarkers()
          } else if (followSettleTimer === null && markerListFor().length > 0) {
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
      window.addEventListener('scroll', onLayoutChange, true)
      window.addEventListener('resize', onLayoutChange)
      // 把内层的 onLayoutChange 交给外层的 ResizeObserver（内容长高/重排 → 标记当场归位，不等下一次重画）
      LAYOUT_NOTIFY = onLayoutChange

      // ==== 2026-10-16 滚动「跟手」优化（只改插件内部，不动标记层的挂载方式）====
      // 改前：每滚一帧 onLayoutChange 都跑 renderMarkers()，而它要 locateQuote() 在 DOM 里
      //      重新找每条批注的原文、再 getClientRects() 量位置、再重建节点 —— 主线程跟不上滚动帧，
      //      标记就成了「半天才挪过来」。
      // 改后：滚动期间**只**给现成的两层做 translateY（合成层操作，一帧两次赋值，零查找零布局），
      //      标记贴着文字一起走；滚停 ~140ms 才真正重画一次（那时画面是静止的，慢也看不见）。
      // 安全：全程 try/catch —— 任何异常立即 followEnabled = false，行为退回改前。
      var FOLLOW_SETTLE_MS = 140
      var followEnabled = true
      var followBaseTop = null      // 上一次真画标记时，滚动容器的 scrollTop
      var followY = 0               // 当前生效的平移量
      var followSettleTimer = null
      function followScroller() {
        try {
          var sc = document.querySelector('[data-conversation-scroll]')
          if (sc === null || typeof sc.scrollTop !== 'number') return null
          return sc
        } catch (_) { return null }
      }
      function applyFollow() {
        try {
          if (!followEnabled) return
          var sc = followScroller()
          if (sc === null || followBaseTop === null) return
          var want = followBaseTop - sc.scrollTop
          if (Math.abs(want - followY) < 0.5) return
          followY = want
          var tr = want === 0 ? '' : 'translateY(' + want + 'px)'
          if (overlay.style.transform !== tr) overlay.style.transform = tr
          if (numLayer.style.transform !== tr) numLayer.style.transform = tr
        } catch (_) { followEnabled = false }
      }
      function noteFollowBaseline() {
        try {
          if (!followEnabled) return
          var sc = followScroller()
          if (sc === null) return
          followBaseTop = sc.scrollTop
          followY = 0
          overlay.style.transform = ''
          numLayer.style.transform = ''
        } catch (_) { followEnabled = false }
      }
      function onScrollFollow() {
        try {
          if (!followEnabled) return
          var sc = followScroller()
          if (sc === null) return
          if (followBaseTop === null) { noteFollowBaseline(); return }
          applyFollow()
          if (followSettleTimer !== null) clearTimeout(followSettleTimer)
          followSettleTimer = setTimeout(function () {
            followSettleTimer = null
            try {
              if (markerListFor().length > 0) { markersSig = null; renderMarkers() }
            } catch (_) { /* ignore */ }
          }, FOLLOW_SETTLE_MS)
        } catch (_) { followEnabled = false }
      }
      window.addEventListener('scroll', onScrollFollow, true)

      function mutationRelevant(mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var t = mutations[i].target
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
      var observer = new MutationObserver(function (mutations) {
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
        var hasRowInsert = false
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].type === 'childList') { hasRowInsert = true; break }
        }
        if (hasRowInsert) {
          scheduleDecorateAll()
          return
        }
        // 流式批次: 只做助手回复芯片的限流装饰(行内 data-streaming 守卫已保证
        // 流式中不做替换, 结束后的首拍芯片滞后 ≤500ms), 不再逐批全文档扫描。
        scheduleAssistantDecorate()
      })
      observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true })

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
        for (var i = 0; i < sigList.length; i++) {
          var q = sigList[i]
          var range = locateQuote(q.text, q)
          if (range === null) { parts.push(q.id + ':gone'); continue }
          var rects = quoteRects(range, q)
          for (var c = 0; c < rects.length; c++) {
            var r = rects[c]
            if (r.width === 0 || r.height === 0) continue
            parts.push(q.id + ':' + Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height))
          }
          if (rects.length > 0) parts.push(q.id + ':chip')
        }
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
      // 2026-11-28 治「多点几轮就卡」：滚动/裁剪每变一次就把整层标记清空重建，
      //   连点 5 行＝5 次全量重建叠在一起。这里把重建合并成"这一波改动结束后只建一次"。
      var buildQueued = false
      function queueBuildMarkers() {
        if (buildQueued) return
        buildQueued = true
        setTimeout(function () {
          buildQueued = false
          if (!__dshapOwner()) return
          overlay.textContent = ''
          numLayer.textContent = ''
          buildMarkers()
          // 诊断：条目>0 而色块=0 → 匹配不到原文。
          // 2026-11-28 升级（用户读数「重启好了显示 v1.7.4 但核心问题没解决」+ 截图里
          // 反复出现「条目=4 色块节点=0」却看不出卡在哪一层）：这行现在自曝 DOM 形状——
          // 用的哪个选择器命中、扫到几行、每条原文分别「在整页里吗 / 在消息行里吗」。
          try {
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
          var rects = quoteRects(range, item)
          var col = colorForItem(txt, num)
          var rgba = hexToRgba(hlVisibleColor(col), 0.32)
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

      function renderMarkers(sync) {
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
        noteFollowBaseline()   // 记下「这批标记对应的滚动位置」，跟手平移量归零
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
           if (sid !== '') return 'dshap.items.' + sid
         } catch (_) { /* ignore */ }
         // 2026-11-29 与 hideKey() 同步：拿不到 sid 不再写共享的 .unknown（在 A 对话清空会连累 B 对话），
         // 改用本标签页匿名桶，且与隐藏键取同一把 sessionStorage 值 -> 隔离与回灌认出同一个身份。
         try {
           var an = window.sessionStorage.getItem('dshap.anonSid')
           if (an === null || an === '') {
             an = 'anon-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36)
             window.sessionStorage.setItem('dshap.anonSid', an)
           }
           return 'dshap.items.' + an
         } catch (_) { return 'dshap.items.unknown' }
       }
      function persistRestored() {
        try {
          // 2026-11-27 第四刀（用户读数「重启后只有一条有效；清空后重加、不重启好用」）：
          // 根因＝这里以前只写 restoredItems。它仅由「扫正文标签 __annotationItems」或「回灌落盘」
          // 两条路填充，而**新加的批注进的是 ui.quotes**，一条不进这个数组 → 落盘的清单永远极少，
          // 盘上实测零把 .items 键（_probe_ls_keys.txt: items_hits=0），重启自然无东西可回灌。
          // 改成吃 markerListFor() ＝ restoredItems ∪ ui.quotes，正是页面上真实存在的那份清单。
          // 不叫 markerListFor()，直接拼两份内存态：那个函数在清单为空时会回头扫标签并
          // 触发 registerRestoredItems→renderMarkers，从落盘里再叫它等于给自己埋重入口。
          var src = (restoredItems || []).concat(ui.quotes || [])
          var out = []
          var seenTxt = {}
          for (var pi = 0; pi < src.length && out.length < 200; pi++) {
            var it0 = src[pi]
            if (!it0 || !it0.text) continue
            if (seenTxt[it0.text]) continue
            seenTxt[it0.text] = 1
            out.push({ id: String(it0.id || ('R|' + it0.text)), text: String(it0.text), note: String(it0.note || ''), seqKey: String(it0.seqKey || ''), rowHead: String(it0.rowHead || ''), turn: (typeof it0.turn === 'number' && it0.turn >= 0) ? it0.turn : -1, snap: String(it0.snap || ''), textOffset: typeof it0.textOffset === 'number' ? it0.textOffset : -1 })
          }
          var payload = JSON.stringify(out)
          if (persistRestored._sig === payload) return
          persistRestored._sig = payload
          localStorage.setItem(restoredStoreKey(), payload)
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
              HIDE_KEY + '.' + sid + '.cleared'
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
          if (loadRestored._loadedKey === rk) return 0
          loadRestored._loadedKey = rk
          var rawR = localStorage.getItem(rk) || '[]'
          // 2026-11-28：写入时若还没有会话 id，那份落在 .unknown 名下；等 id 出现了搬过来，
          // 否则就是用户说的「重启后标注没了」。
          if (rawR === '[]' && /\.unknown\.items$/.test(rk)) { /* 本来就在 unknown，无需搬 */ }
          else if (rawR === '[]') {
            var legacy = rk.replace(/\.[^.]*\.items$/, '.unknown.items')
            var rawL = localStorage.getItem(legacy)
            if (rawL && rawL !== '[]') { localStorage.setItem(rk, rawL); localStorage.removeItem(legacy); rawR = rawL }
          }
          var arr = JSON.parse(rawR || '[]')
          if (!arr || !arr.length) return 0
          var n = 0
          for (var li = 0; li < arr.length; li++) {
            var q0 = arr[li]
            if (!q0 || !q0.text) continue
            var seen = false
            for (var lj = 0; lj < restoredItems.length; lj++) { if (restoredItems[lj].text === q0.text) { seen = true; break } }
            if (seen) continue
            restoredItems.push({ id: String(q0.id || ('R|' + q0.text)), text: String(q0.text), note: String(q0.note || ''), pending: false, seqKey: String(q0.seqKey || ''), rowHead: String(q0.rowHead || ''), turn: (typeof q0.turn === 'number' && q0.turn >= 0) ? q0.turn : -1, snap: String(q0.snap || ''), textOffset: typeof q0.textOffset === 'number' ? q0.textOffset : -1 })
            n++
          }
          return n
        } catch (_) { return 0 }
      }
      function buildMarkers() {
        var _bm0 = Date.now()
        try { buildMarkersCore() } finally {
          try { if (window.__dshTickCost) window.__dshTickCost('buildMarkers', Date.now() - _bm0) } catch (_) { /* ignore */ }
        }
      }
      function buildMarkersCore() {
        var markerList = markerListFor()
        if (markerList.length === 0) return
        var placed = []
        for (var i = 0; i < markerList.length; i++) {
          var q = markerList[i]
          // 2026-11-27 决定性读数「条目= 4 色块节点= 0」：四条全定位不到 → 一个色块都不画。
          //   病根同「点了跳不过去」：大纲/恢复出来的条目文字带着「批注： xxx」这段尾巴，
          //   正文里根本没有这段，整串永远匹配不到。这里**先用原文试，失败再用剥掉尾巴的裸文试**
          //   （不替换原路径，保证原本能匹配的绝不变坏）。
          var range = locateQuote(q.text, q)
          if (range === null) {
            try {
              var bareQ = String(q.text || '').replace(/\s*批注[:：][\s\S]*$/, '').trim()
              if (bareQ.length >= 2 && bareQ !== String(q.text)) range = locateQuote(bareQ, q)
            } catch (_) { /* ignore */ }
          }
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
          if (range === null) continue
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
          var rects = quoteRects(range, q)
          for (var c = 0; c < rects.length; c++) {
            var rect = rects[c]
            if (rect.width === 0 || rect.height === 0) continue
            var hl = document.createElement('div')
            hl.className = 'dsh-ann-hl'
            hl.setAttribute('data-ann-index', String(i + 1))
            hl.setAttribute('data-ann-text', String(q.text || ''))   // 隐藏判定按文字，不按会错位的下标（2026-10-16）
            // 2026-11-27 用户读数「色彩一闪一闪，一会儿蓝色一会儿黄色」：旧版建块时**不上色**，
            //   要等 1.5 秒一次的补色看门狗回填 → 每次重建都先露出 CSS 默认蓝、再被刷成本色
            //   = 蓝黄交替。现在建的时候就一次性上色（与 applyMarkerState 同一套取色/算法）。
            try {
              var hlCol = colorForItem(String(q.text || ''), i + 1)
              var hlRgba = hexToRgba(hlVisibleColor(hlCol), 0.32)
              hl.style.setProperty('--ann-hl', hlRgba)
              hl.style.background = hlRgba
            } catch (_) { /* ignore */ }
            hl.style.left = rect.left + 'px'
            hl.style.top = rect.top + 'px'
            hl.style.width = rect.width + 'px'
            hl.style.height = rect.height + 'px'
            overlay.appendChild(hl)
          }
          var anchor = null
          for (var k = 0; k < rects.length; k++) {
            var r = rects[k]
            if (r.width === 0 || r.height === 0) continue
            if (r.top > -8 && r.top < window.innerHeight) { anchor = r; break }
          }
          if (anchor === null && rects.length > 0 && rects[0].width > 0) anchor = rects[0]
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
            var skipChip = false
            var views = hostLocalRects('scrollBody')
            for (var vc = 0; vc < views.length; vc++) {
              var vr = views[vc]
              if (chipLeft + 26 <= vr.left || chipLeft >= vr.right) continue
              if (chipTop < vr.top || chipTop + 18 > vr.bottom) skipChip = true
              break
            }
            // 同上：只避让输入区，不再因为"落在会话头部"就整条不渲染编号。
            var blockers = hostComposerRects()
            for (var bc = 0; bc < blockers.length && !skipChip; bc++) {
              var bk = blockers[bc]
              if (chipLeft + 34 <= bk.left || chipLeft >= bk.right) continue
              if (chipTop + 34 > bk.top && chipTop < bk.bottom) skipChip = true
            }
            if (!skipChip) {
              var chip = document.createElement('div')
              chip.className = 'dsh-ann-num'
              chip.setAttribute('data-ann-index', String((q.visIdx > 0) ? q.visIdx : (i + 1)))
              chip.setAttribute('data-ann-text', String(q.text || ''))   // 隐藏判定按文字，不按会错位的下标（2026-10-16）
              chip.textContent = String((q.visIdx > 0) ? q.visIdx : (i + 1))
              // 同上（2026-11-27「闪蓝色」）：编号徽标也在建的同一刻上色，不留补色空窗。
              try {
                chip.style.background = colorForItem(String(q.text || ''), i + 1)
                // 2026-11-30 用户读数「文内标的色彩还是没统一」（#2 绿徽标/黄色块）：代码上两处
                //   已同源，屏幕上仍劈叉 → 加同刻对质：徽标色 vs 上面刚画的色块色，不一致就打出来。
                try {
                  var _ccN = chip.style.background
                  var _ccH = (typeof hlCol !== 'undefined' && hlCol) ? String(hlCol) : 'n/a'
                  if (_ccH !== 'n/a' && _ccN.indexOf(_ccH.slice(0, 7)) === -1 && _ccN.toLowerCase() !== _ccH.toLowerCase()) {
                    console.log('[annotation色对质] idx=' + (i + 1) + ' 徽标=' + _ccN + ' 色块源色=' + _ccH + ' 文本=' + String(q.text || '').slice(0, 18))
                  }
                } catch (_) { /* ignore */ }
                var _ks = inkSafe(chip.style.background); chip.style.color = _ks.c; if (_ks.s !== '') chip.style.textShadow = _ks.s
                // 2026-11-29 目标#10 补扫：这里原来有一行 chip.style.color = '#fff' 把上面 inkOn() 算好的
                // 黑/白字硬覆盖回白字（黄底 #ffc300 + 白字只有 1.9:1，就是你说的「颜色变浅字看不清」）。已删。
              } catch (_) { /* ignore */ }
              var tries = 0
              while (tries < 12) {
                var clash = false
                for (var p = 0; p < placed.length; p++) {
                  var bp = placed[p]
                  if (Math.abs(bp.left - chipLeft) < 28 && Math.abs(bp.top - chipTop) < 28) {
                    clash = true
                    break
                  }
                }
                if (!clash) break
                chipLeft += 28
                if (chipLeft > window.innerWidth - 40) { chipLeft = 4; chipTop += 28 }
                tries++
              }
              placed.push({ left: chipLeft, top: chipTop })
              chip.style.left = chipLeft + 'px'
              chip.style.top = chipTop + 'px'
              ;(function (q) {
                chip.addEventListener('click', function (ev) {
                  ev.stopPropagation()
                  openEditorFor(q)
                })
              })(q)
              numLayer.appendChild(chip)
            }
          }
        }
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
        ui.noteDraft = q.note !== undefined ? q.note : ''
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
          // 方案A：把「锚键 → 轮次」单独落一张表，重启后不依赖纤维推断也能按轮次直达。
          try {
            if (a.seqKey && typeof a.turn === 'number' && a.turn >= 0) {
              var tm = {}
              try { tm = JSON.parse(localStorage.getItem('dshap.turns') || '{}') || {} } catch (_tm0) { tm = {} }
              tm[a.seqKey] = a.turn
              var tks = Object.keys(tm)
              if (tks.length > 400) { for (var ti = 0; ti < tks.length - 400; ti++) delete tm[tks[ti]] }
              localStorage.setItem('dshap.turns', JSON.stringify(tm))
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
        ui.quotes = ui.quotes.filter(function (q) { return q.id !== id })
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
      chipLayer.style.cssText = 'position:fixed;z-index:1150;display:none;align-items:center;gap:4px;height:24px;padding:0 10px;border-radius:12px;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-alias-bg-layer-2, var(--dsw-alias-bg-base, #2c2c2e));box-shadow:var(--dsw-shadow-lv3);font-family:var(--dsw-font-family,system-ui);font-size:12px;color:var(--dsw-alias-label-primary);cursor:default;animation:dsh-ann-pop .12s var(--ds-ease-in-out, ease);'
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
        chipLayer.style.left = Math.max(8, r.right - w - 56) + 'px'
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
              textOf: function (it) { return truncate(it.text, 50) },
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
          quote.textContent = truncate(item.text, 140)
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
      function decorateAll() {
         var _da0 = Date.now()
        var work = 0   // 2026-11-27 性能刀：本轮真改动了 DOM 的行数（0＝页面没新东西，兜底可退避）
        try {
          var rows = allMessageRows()
          for (var i = rows.length - 1; i >= 0; i--) {
            var el = rows[i]
            if (el.hasAttribute('data-pending-steering')) continue
            if (el.querySelector('[data-annotation-bubble-tag]') !== null) continue
            var b = el.querySelector('[class*="bubble"]')
            if (b === null || !hasAnnotationBlock(b.textContent || '')) continue
            // 最新一条优先消费发送时暂存的数据；其余从气泡文本反解析（须在隐藏前）。
            var items = null
            var fromSend = false
            if (i === rows.length - 1 && pendingDeco.length > 0) { items = pendingDeco[0].items; fromSend = true }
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
          // 助手回复：把「Annotation N：」变为可悬浮的批注芯片（内容取自最近一条带批注的用户消息）。
          work += decorateAssistantAnnotations()
        } catch (err) {
          console.warn('[annotation] 装饰扫描失败：', err)
        }
        try { if (window.__dshTickCost) window.__dshTickCost('decorateAll', Date.now() - _da0, 'work=' + work) } catch (_) { /* ignore */ }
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
      function decoTick() {
        var work = 0
        try { work = decorateAll() || 0 } catch (_) { /* ignore */ }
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
        writePendingQuotes(lastSessionId)
        lastSessionId = cur
        if (ui.mode !== 'closed') closeToolbar()
        ui.quotes = readPendingQuotes(cur)
        // 2026-10-16 ③：恢复清单按会话隔离 —— 切会话必须丢掉，否则编号会串会话；
        // 新会话的 DOM 装饰完成后会由 decorateAll 重新登记。
        try { restoredItems = [] } catch (_) { /* ignore */ }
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

    exports.name = 'dsh-xwide-annotation'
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
      try { var o = JSON.parse(localStorage.getItem(k) || '{}'); return (o && typeof o === 'object') ? o : null } catch (e) { return null }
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
      try { ret = jumpTo(txt, it.color || '') } catch (e) { ret = 'throw:' + (e && e.message) }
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
  var ANN_FOOT_TEXT = 'dsh-xwide-annotation v1.7.15 · 2026-11-30 / 适配 DeepSeek Harness 0.2.x（实测 0.2.21 / Electron）/ 原作者 omdsh-dev · dsh-annotation v1.4.11（MIT）· 发布页 github.com/XWIDE/dsh-xwide-annotation / X-WIDE · B 站 374064919 · xiupk@sina.com.cn'
  function detail(r) {
    var c = r.checks || {}, m = c.mount || {}, s = c.state || {}, l = c.style_leak || {}, k = c.contrast || {}, h = c.hit_area || {}
    var pr = r.problems || [], leak = l.unnamespaced_selectors || [], cv = k.violations || [], hv = h.violations || []
    var out = [], i
    out.push('自检时间 ' + v(r.at) + '   ' + v(r.url))
    out.push('阈值：对比度 ≥4.5:1 · 命中区 ≥32px · 色块 ≥28px')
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

  try { window.__dshapBadgeOpen = function () { expanded = true; setCollapsed(false); applyVisible(); run() } } catch (eOp) { /* ignore */ }   // 2026-11-27：配色窗口的「重跑自检」把气泡展开并刷新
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
    } catch (_) { /* ignore */ }
    return ''
  }
  function build() {
    var sid = findSessionId()
    if (!sid) { console.log('[方案A索引] 没找到 sessionId（URL/DOM/LS 都空）→ 30 秒后重试'); setTimeout(build, 30000); return }
    if (idx && idx.sessionId === sid) return
    idx = { sessionId: sid, map: {}, done: false, at: Date.now() }
    try { window.__dshapTextIndex = idx } catch (_) { /* ignore */ }
    console.log('[方案A索引] 开拉 sid=' + sid.slice(0, 18) + '… 每页 ' + PAGE)
    var before = undefined, rounds = 0, t0 = Date.now(), gotFirstShape = false
    function step() {
      if (rounds++ >= MAX_ROUNDS) { finish('到达轮数上限') ; return }
      var body = { address: { kind: 'session', sessionId: sid }, maxMessages: PAGE }
      if (typeof before === 'number') body.beforeSeq = before
      fetch('/api/session/page', {
        method: 'POST', credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status)
        return r.json()
      }).then(function (j) {
        var arr = (j && (j.messages || j.rows || j.items)) || []
        if (!gotFirstShape) { gotFirstShape = true; try { console.log('[方案A索引] 首页形状 keys=' + Object.keys(j || {}).join(',') + ' 条数=' + arr.length) } catch (_) {} }
        var minSeq = before
        for (var i = 0; i < arr.length; i++) {
          var msg = arr[i]; var sq = msg && (typeof msg.seq === 'number' ? msg.seq : msg.seqNo)
          if (typeof sq !== 'number') continue
          if (typeof minSeq !== 'number' || sq < minSeq) minSeq = sq
          var tx = msgText(msg)
          if (tx) idx.map[sq] = tx.slice(0, 4000)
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
        if (blob.length < 4000000) localStorage.setItem('dshap.textIdx.' + sid, blob)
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
  var blocks = {}       // seq -> { body, tools[] }（1.7.14 数据层：正文与工具片段分开存）
  var count = 0
  var db = null
  var sid = ''
  var lastHarvest = 0

  function log() {
    try { console.log.apply(console, ['[全文缓存]'].concat(Array.prototype.slice.call(arguments))) } catch (_) {}
  }

  function curSid() {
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

  function dbPut(seq, text) {
    if (!db) return
    try {
      var tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(text, sid + '|' + seq)
    } catch (_) {}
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

  function harvest() {
    var now = Date.now()
    if (now - lastHarvest < 120) return 0
    lastHarvest = now
    var rows = []
    try { rows = document.querySelectorAll('[data-chat-anchor-key]') } catch (_) { return 0 }
    var added = 0
    for (var i = 0; i < rows.length; i++) {
      var sq = seqOf(rows[i])
      if (sq === null) continue
      var tx = String(rows[i].textContent || '').replace(/\s+/g, ' ').trim()
      if (tx.length < 2) continue
      var old = mem[sq]
      if (old && old.length >= tx.length) continue
      mem[sq] = tx
      count++
      added++
      dbPut(sq, tx)
      try { blocks[sq] = splitRow(rows[i]) } catch (_) {}
    }
    if (added > 0) log('攒到 ' + count + ' 条（本次 +' + added + '）')
    return added
  }

  // 找某段原文落在哪一条：先用原文，退化到前 40 字
  function find(text) {
    var q = String(text || '').replace(/\s+/g, ' ').trim()
    if (q.length < 4) return null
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
  function harvestAll(cb) {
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
        st.added += harvest()
        var nl = minMounted()
        st.pages++
        if (nl !== null && nl < low) { st.low = nl; noProg = 0 } else { noProg++ }
        log('采集第 ' + st.pages + ' 页 · 最小 seq=' + (nl === null ? '-' : nl) + ' · 已缓存 ' + count + ' 条')
        if (noProg >= 2) { st.stop = 'no-progress'; finish(); return }
        if (st.pages >= 80) { st.stop = 'page-cap'; finish(); return }
        if (st.stopNow === true) { st.stop = 'aborted'; finish(); return }
        setTimeout(step, 350)
      }, 1200)
    }
    step()
    return st
  }

  function boot() {
    sid = curSid()
    openDb(function (d) { db = d })
    harvest()
    try {
      if (typeof MutationObserver !== 'undefined') {
        var mo = new MutationObserver(function () { harvest() })
        var root = document.querySelector('[data-chat-flow]') || document.body
        if (root) mo.observe(root, { childList: true, subtree: true })
      }
    } catch (_) {}
    // 用户滚动/宿主翻页时行会换一批，定时空扫一遍，把新出现的行补进索引
    try { setInterval(harvest, 2000) } catch (_) {}
    // 空闲自动采集：页面稳定 8 秒后开始一次（只在当前会话、只读 DOM）。
    // 手动触发：控制台 __dshapTextCache.harvestAll()；想关掉：localStorage dshap.noHarvest=1
    try {
      setTimeout(function () {
        try { if (String(localStorage.getItem('dshap.noHarvest') || '') === '1') return } catch (_) {}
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
