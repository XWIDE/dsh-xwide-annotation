# dsh-xwide-annotation
> **X-WIDE fork** — `dsh-xwide-annotation` is a derivative of [@changfenhuang/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation) v1.4.11 (by **omdsh-dev**, MIT), adding the **color studio** and the **annotation outline**. Upstream notice and MIT terms are retained verbatim in [LICENSE](./LICENSE).
>
> 📖 **Usage guide (with screenshots)**: **[docs/USAGE.md](./docs/USAGE.md)** · 简体中文：**[docs/USAGE.zh-CN.md](./docs/USAGE.zh-CN.md)** — quick start, outline panel, color studio, self-check pill, FAQ.

<div align="center">

**English** · [简体中文](./README.zh-CN.md)

</div>

<p align="center">Selection-annotation plugin for DSH Web: select text → annotate → press Enter to send it along with your message; the model replies to each annotation by number.</p>

<p align="center"><strong>🌐 <a href="https://omdsh-dev.github.io/dsh-annotation/">Live Product Site — Explore dsh-annotation in DSH</a></strong></p>

<div align="center">

**Current UI (v1.5.6)**

![Two floating pills: color studio 🎨 and annotation outline 📋](./docs/img/10-floating-pills.png)

![Annotation outline strip — numbered entries per chat](./docs/img/11-outline-strip.png)

![Color studio panel: swatches, custom colors, self-test switch](./docs/img/12-color-studio-panel.png)

![Self-test badge: pill with live event counter](./docs/img/13-badge-pill-live.png)

![Self-test details: mount / style / contrast / hit-area numbers](./docs/img/14-selftest-detail.png)

</div>

<p align="center">
  <a href="https://github.com/the-shop/mitnc/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MITNC--1.0-red.svg" alt="license: MITNC-1.0"></a>
</p>
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/c3186efc-44d3-4e7f-9523-1902d9d037e9" />
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/0b48ac02-4648-4b94-8d8f-344f8b7c25b4" />
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/8b2610d0-3d00-41be-b314-bac2fe616787" />
<img width="2940" height="1770" alt="image" src="https://github.com/user-attachments/assets/9b66deea-3786-4296-9b0d-52873a15f5e1" />

Select any text in an assistant reply to annotate it (the annotation body may be left empty = just mark the passage). Annotations accumulate across messages and turns. An **Annotations ×N** chip appears next to the input box — hover to view all annotations, remove them one by one. Press Enter and the annotation block goes to the model together with whatever question is in the input box. **The annotation block never shows up as text in your own message bubble** — only the question plus the chip (content visible on hover; hidden before paint, zero flicker). The model replies with `Annotation 1: …` … `Annotation N: …`, one per annotation, and every Annotation label in the reply is a hoverable chip showing the annotated passage and your note.

Form: official **bundle plugin** (`dsh.bundle` + a `dsh.client` declaration in package.json, injected into the browser via client-modules; the Node half is an empty implementation). **Zero core changes** — no DSH files are touched; `cordis.patch.yml` only inserts its own id once, and the profile patch stays `[]`.

## What's new in 1.8.91 (2026-12-23)

- **Clean artifact only** — same code as 1.8.90, republished because the 1.8.90 tarball accidentally shipped six `.bak-*` backup files (the `files` whitelist overrides `.npmignore`). Those backups now live outside the repo, and a pre-publish assertion rejects any pack list containing `.bak`. The published `1.8.90` cannot be deleted or overwritten from npm (`403 … granular tokens that bypass 2FA may not perform this action`), so it is deprecated in favour of this version.

## What's new in 1.8.90 (2026-12-23)

- **Jumps use the host's official `navigateToTurn` first.** The hand-rolled loader needed ~11 s to page a 5000-row session and then moved the viewport a second time; with the official navigator the host lands the row itself. Off switch: `localStorage.dshap.officialnav='off'`.
- **「It arrived, then jumped away」 fixed.** A row's `data-chat-anchor-key` exists both bare (`14:assistant-step391:6`) and as a JSON group key (`["14:...","reasoning"]`); substring matching hit the reasoning wrapper first, so after official navigation had reached the right turn the plugin scrolled off to the wrapper. Exact match now wins, group keys are skipped in the fallback.
- **No second full-table scan after landing** — measured: the old path burned ~8 s scanning 5497 rows.
- **relock telemetry**: `dshap.relock` records `{top,h,vh,act,key}` at 140–7000 ms, so "did it re-scroll / where did it end up" is answerable from disk. P1 profiler (`dshap.prof.*`) covers the whole click-to-arrival chain.
- Status (honest): syntax gate green; the jump behaviour still awaits an in-app retest — criteria: stop on the answer row, `dshap.jumpStat.how='official-direct'`, final `top` inside the viewport.

## What's new in 1.8.77 (2026-12-12)

- **Every conversation now caches itself.** Switch sessions, leave the window idle ~8 s and the plugin quietly pulls that session's text into IndexedDB — no button to press. This cache is exactly what separates a smooth session from a laggy one: with it a jump resolves locally in milliseconds; without it the jump forces the host to page rows in on the spot (measured: mounted rows 131 -> 2360 inside 10 s, UI frozen). Off switch: `localStorage.dshap.autoCache='off'`.
- **「Activate all」 was renamed to 「Cache all」** - the button never paged your visible window and never drew markers; it always fetched text into the local cache, so the label now says that. Done state reads ✓ Cached.
- **Colours can no longer leak between conversations.** The read fallback consulted a legacy global table with no ownership check, so a colour you set in chat A could permanently override the same sentence in chat B (and B could not clear it). The fallback now keeps only entries belonging to the current conversation, and when the conversation id is unknown it keeps nothing - the numbered default colour is preferable to a wrong one. Off switch: `localStorage.dshap.colorLeak='off'`.
- **Markers stopped disappearing.** The repaint loop reused cached Range objects and only checked `isConnected`; the host keeps collapsed (zero-height) history rows mounted, so stale ranges passed the check yet measured zero rects and got reported as "anchor not found". Ranges must now return a real rect. Off switch: `localStorage.dshap.locVisGate='off'`.
- **Diagnostics without dev tools.** A zero-coupling beacon POSTs live state (marker rects, colour buckets, jump breadcrumbs) to `127.0.0.1:18899` every 3 s. Off: `localStorage.dshap.beacon='off'`.

中文说明见 [README.zh-CN.md](./README.zh-CN.md)；逐刀记账见 [CHANGELOG.md](./CHANGELOG.md)。

## What's new in 1.7.87 (vs **1.7.14** on npm, historical)

> npm's latest was **1.7.14** (2026-12-02, an accidental staging publish). The build shipped here is **1.7.87** — this section covers everything between the two, grouped by what you can actually feel. Full per-cut detail: [CHANGELOG.md](./CHANGELOG.md).

### 1. Highlights no longer drift — now drawn with the native CSS Highlight API
Old builds painted highlights as **block overlays positioned by viewport coordinates**: scroll once, reflow once, and they slid off the text and stacked on each other. An intermediate build inserted inline `<mark>` elements into the message body — it tracked well but **fought the host's React DOM**, which splits/removes our nodes and re-triggers repaints. This build registers the Range instead: `new Highlight()` + `CSS.highlights.set()` + `::highlight(name){ … }`, so **the browser paints the colour directly onto the text without adding or splitting a single host node**. Markers now follow the text through scrolling, collapsing and reflow.

### 2. Two paint modes, chosen per annotation on the card
<div align="center">

![Annotation card with the two paint modes: ink (font colour) and glow (highlighter)](./docs/img/21-mark-two-modes.png)

</div>

| Mode | Effect |
|---|---|
| **Ink (font colour)** | Dyes the **glyphs** in your colour (`color:`) |
| **Glow (highlighter)** | Pads a translucent colour **under the glyphs** (`background:`) |

Both go through the same Highlight API, and one annotation keeps exactly one rule — switching ink→glow replaces the old rule instead of stacking. Fixed: picking Ink used to render like Glow (the old code painted a `background`), and Glow silently falling back to Ink. Failures are now surfaced on `window.__dshapModeErr` / `__dshapHlErr` instead of being swallowed.

### 3. Outline: show-all vs current-area only, plus colour filter
<div align="center">

![Outline list with colour filter row and off-screen badges](./docs/img/20-outline-color-filter.png)

</div>

- **Unchecked** = only annotations whose messages are mounted on screen. **Checked** = every annotation in the whole conversation; entries the host hasn't rendered yet are listed and badged **"off-screen"**.
- **Colour filter**: a row of swatches for every colour in use, each carrying its count — tap one to see only that colour, "All" to reset.
- **Marker numerals adapt to their background**: light fill → black digit, dark fill → white digit (computed by `inkSafe()`, never hardcoded).

### 4. Long context: jump far back to find what you marked
A local full-text cache answers the lookup first (**11 ms** measured, zero round-trips); only a miss goes through the host's official `loadThrough` paging chain. If the target row isn't mounted, we stop and badge it honestly instead of paging 40 screens and freezing the UI. Honest cost: **the first click on very old history has latency** — that stretch of chat has to load; afterwards it is served from cache.

### 5. The "N annotations" pill and the self-check badge
<div align="center">

![The N-annotations pill next to Summarize now](./docs/img/23-count-pill.png)

![Color studio with the badge switches and Check occlusion button](./docs/img/22-color-studio-badges.png)

</div>

- The **N annotations** pill beside the input box can be turned off on its own if you don't want the counter.
- **Self-check badge** (diagnostic): when a highlight won't paint in the body, tick it and it shows mount / style / contrast / hit-area / `CSS.highlights` counts — no more guessing whether "it didn't save" or "it didn't paint". New **Check occlusion** button names whatever is covering an unclickable badge.

### 6. Performance work (with on-disk readings)
| Cut | Symptom (measured) | Fix |
|---|---|---|
| Index self-invalidation | `worst entry #17=3705ms / #18=3756 / #14=4023ms` — **one annotation monopolised the main thread for 3.7–4 s**, because inserting our own markers kept invalidating the session text index | Observer only reacts to host mutations (`__dshapRevSkip`); stale safety still covered by Range text re-verification |
| Self-exciting repaint loop | `renderMarkers → buildMarkers → insertNode` spun forever; both existing guards were empty | A mutation whose added/removed nodes are all ours is irrelevant (`__dshapMutSkip`); host rebuilds still self-heal |
| Batched persistence | Re-warming 883 cached rows = **883 queued IndexedDB transactions** = "a very long wait" | 200 rows or 1.2 s per transaction (883 → ~5), flush on `pagehide`, failed batches requeued not dropped |
| Warm loop starvation | Idle preheater yanked the virtual scroll window out of the active area every 2 s; "reset" never actually stopped it | Warm loop off by default (`localStorage dshap.warm='1'` to re-enable); manual jump and on-demand prefetch untouched |
| Main-loop dilution | Every 250 ms, costing 240–304 ms each time | Throttled (the `content-visibility` experiment was reverted in 1.7.37 as a reverse optimisation) |

### 7. Interaction fixes
- **The ✕ on the progress bar was unclickable**: it sat at `top:12px`, inside the native titlebar drag zone (fixed elements with `top<64px` have their mouse events eaten). Now clamped to `top ≥ 64px`.
- **The pill row above the input stays centred**: layout used to be chained (each pill parked left of the previous), so turning one off snapped the rest back. The whole row now centres on screen and absent pills take no width — toggle any of them and the rest re-centre.
- Marker display gating, idle budget, dwell threshold (≥1.8 s) and an ETA floor that always reads "about N seconds" instead of an alarming unknown.

## Features

Sidebar file annotations (DSH 0.1.6-alpha.1): select plain text, Markdown, or code in a workspace file preview and use the same annotate, save, and Enter-to-send flow. The editor and model-facing quote include the file path. After reloading and reopening the original file, its markers are restored; identical passages in different files remain separate. PDF, images, and HTML inside iframes are not covered.

| Feature | Description |
|---|---|
| Select-to-annotate | Select assistant text → toolbar "Annotate" → write your note (may be empty); dismiss by clicking elsewhere or pressing Esc |
| Numbered marker + highlight | A blue numbered marker + highlight anchored to the passage, viewport-anchored with collision avoidance, never lost when scrolled out of view |
| Cross-turn collection | Any number of annotations accumulate across messages/turns, numbered from 1 |
| "Annotations ×N" chip | Small chip beside the input box; hover shows every annotation, deletable individually |
| Enter sends with your message | Annotation block + the question in the input box are sent to the model together (the model receives the full content) |
| Hidden in your bubble | The annotation block is removed from your bubble's DOM the moment you send (before the browser paints), leaving only the question + the chip (hover to view); historical messages self-heal after a refresh |
| Numbered reply correspondence | A format instruction is injected into the message so the model replies `Annotation 1: …` … `Annotation N: …` one by one |
| Reply annotation chips | `Annotation N:` in the reply renders as hoverable chips showing the passage + your note |

## Interaction flow

```
Select assistant text ──▶ Toolbar "Annotate" ──▶ Write note / save empty ──▶ Blue numbered marker + highlight
        ▲                                                        │
        └────────────── any number, accumulate across turns ◀────┘
                                │
                                ▼
              "Annotations ×N" chip beside the input (hover to view / delete)
                                │
                            Press Enter
                                ▼
    Model receives: annotation block (number + passage + note) + your question
    Your bubble: question only + "Annotations ×N" chip (zero flicker)
    Model reply: Annotation 1: … Annotation 2: … (hoverable chips)
```

## Install (official bundle path · the only one)

```sh
# Public npm package (works without an npm account)
dsh plugin --profile web add dsh-xwide-annotation
# Or install directly from the public GitHub source
dsh plugin --profile web add git+https://github.com/XWIDE/dsh-xwide-annotation.git
# local path install (development / debugging)
cd /path/to/dsh-annotation
dsh plugin --profile web add .
# restart the web service — see "Restarting the web service" below
```

To add it only as a Node dependency in an existing project:

```sh
npm install dsh-xwide-annotation
```

> `npm install` only adds the dependency; it does not register the plugin with DSH. Use `dsh plugin add` above when installing it into DSH.

### Migrating from the old `@omdsh-dev` package name

If you installed the plugin before v1.4.2, remove the old dependency before installing the renamed package:

```sh
dsh plugin --profile web remove @omdsh-dev/dsh-annotation
dsh plugin --profile web add dsh-xwide-annotation
```

If `dsh web` still fails and mentions `@omdsh-dev/dsh-annotation`, remove only the stale `dsh-annotation` entry that uses that old name from `~/.dsh/profiles/web/cordis.patch.yml`. The plugin now supplies the `dsh-xwide-annotation` entry itself.

| Do | Don't |
|----|------|
| Only `dsh plugin add` / only write `bundles` | **Never** insert the same id again in the profile/home `cordis.patch.yml` |

Self-check:

```sh
dsh --profile web --dump-config | rg "id: dsh-xwide-annotation"   # must be exactly 1 line
dsh web --no-open   # open the printed one-time token URL in a browser
```

In the browser console, `window.__DSH_BOOT__.entries.find(({ id }) => id === 'dsh-xwide-annotation')` must return an entry with a `url`. dsh 0.1.2 no longer exposes the old bare per-plugin URL.

## Restarting the web service

Pick the command for your platform:

```sh
# macOS (launchd)
launchctl kickstart -k "gui/$(id -u)/com.dsh.web"

# WSL / Linux with systemd user services
# The unit name may differ by install method; check with:
#   systemctl --user list-units | rg dsh
systemctl --user restart dsh-web
```

Environments without a service manager (e.g. some containers) often need **no restart at all**: `client.js` is served per request with no caching, so a hard refresh (Cmd/Ctrl+Shift+R) picks up plugin changes. The self-check commands above are platform-neutral.

## Architecture notes

- **Pure browser-side**: everything lives in `client.js` (a hand-written CJS bundle, no build step, served no-cache per request)
- **Message format** (the literal protocol block sent to the model; follows the DSH `locale` preference — zh or en):

  ```
  zh: 我批注了以下 N 处内容…\n\n1. 原文\n   批注：…\n\n请用「Annotation 1：…」…\n\n提问：
  en: I annotated the following N passage(s)…\n\n1. quote\n   Note: …\n\nPlease respond… "Annotation 1: …"…\n\nAsk:
  ```

  The zh delimiter is 「提问：」(ask:) rather than 「问题：」(question:) — the heading line "回答我的问题：" also contains the latter, and the bubble-hiding surgery would misfire on it; the en delimiter is `Ask:`. Hiding and reverse-parsing accept both languages plus the legacy 「问题：」 marker.
- **Bubble hiding**: user bubbles are plain-text rendered (a single MessageText node, not markdown); a MutationObserver in the microtask phase (before paint) splits at the last `\n提问：`, cuts the annotation block, and attaches the chip; a 1 s polling fallback plus historical-message repair after refresh
- **Reply chips**: after streaming settles (`data-streaming` removed), each `Annotation N:` is replaced with a hoverable chip; item data is stored on the most recent user message carrying the annotation tag (`tag.__annotationItems`) and rebuilt after refresh; **snapshot the text nodes collected by the TreeWalker before touching the DOM, then replace one by one** — replacing a child mid-walk invalidates the walker pointer and only the first node gets processed
- **Locale-aware**: UI copy and the protocol block follow DSH's `locale` service (`zh`/`en`, live switch); historical bubbles stay parseable across languages; missing locale service falls back to zh
- **IME-safe**: the Enter interception carries `isComposing` / keyCode 229 guards; never hard-edits the composer textarea's DOM; `setDraft` only assembles the annotation block at the last moment before submit and never clobbers the user's draft
- **No reliance on send-completion event chains**: bubble decoration uses MutationObserver + polling (`watchInputDraft` can be ineffective before the session is loaded at init; it is only a staging entry)
- **Focus-chat compatible**: works inside the focus conversation view of [dsh-focus-chat](https://github.com/dingyi222666/dsh-focus-chat) — assistant rows there are `[data-focus-flow]` containers with a `*_assistant` CSS-Modules class (plus `data-streaming` while running); selection, annotation, reply chips, and re-anchoring all work in the focus tab alongside the main chat view

## Developer testing

[CI and DSH host testing](./docs/testing.md#english)

## Version history

| Version | Highlights |
|---|---|
| **v1.6.0** — this fork, current release (2026-10-30) | 📋 outline button **and** the outline card are now draggable (position remembered, with a "lock position" checkbox on the card); the panel's "show self-check badge" tick now really shows the badge (quiet mode no longer hides it, details expand at once); the panel's "memory auto-inject" row was removed — that write never read back, so the toggle showed a fake state |
| **v1.5.x** — this fork | Color studio + annotation outline; `@` quote picker; self-check badge interactions; high-contrast dialog text; markers drawn on the assistant source row |
| v1.4.x | Locale-aware: zh/en UI copy and annotation protocol block, live switch via DSH `locale` service |
| v1.3.x | Numbered reply correspondence: format-instruction injection + hoverable `Annotation N:` chips (TreeWalker snapshot fix) |
| v1.2.x | Hidden annotation block in bubble: MutationObserver microtask zero-flicker + polling fallback + historical-message repair |
| v1.x | Self-contained annotation flow (replaces the v0.9 chip design): capture-Enter assembles the block and sends it with the message |
| v0.9.x | Early chip design (insertReference + slash codec), superseded by v1.x |

## Friendly links

- [Linux.do](https://linux.do)

## License

**MIT + NO CLAUDE License ([MITNC-1.0](https://github.com/the-shop/mitnc/blob/main/LICENSE))** — `SPDX-License-Identifier: LicenseRef-MITNC-1.0`.

MIT-style permissions for everyone, **except Anthropic, PBC** and its affiliates, personnel acting on its behalf, and Anthropic-operated crawlers / training / evaluation pipelines (see Section 2 of [LICENSE](./LICENSE)); all text-and-data-mining rights are reserved.

The upstream work (**omdsh-dev**, MIT) keeps its original copyright notice and MIT terms verbatim at the end of the same file, under `UPSTREAM NOTICE`.

---

## Local upgrade (derivative work)

**dsh-xwide-annotation v1.5.0** (2026-10-16; current release **v1.6.0**, 2026-10-30) — a derivative work based on
[@changfenhuang/dsh-annotation](https://github.com/omdsh-dev/dsh-annotation) **v1.4.11**
(by **omdsh-dev**, MIT). The upstream notice and MIT terms are retained verbatim
(see [LICENSE](./LICENSE)). This upgrade adds:

- **Color studio**: pick a color from a floating button, 4 neon presets, a custom
  color picker, `Alt+Shift+C` cycling, draggable button with a remembered position.
- **Annotation outline**: lists every annotation of the current conversation, colour-codes
  the index (1 yellow / 2 red / 3 green …), and jumps to the original sentence on click.
- **`@` quote reference**: press `@` in the composer and a panel opens above it listing every
  annotation of the current conversation (`N. quote (note: …)`); `↑`/`↓` moves the selection,
  Enter or a click inserts it, `Esc` closes the panel. The inserted text reads
  `引文：「quote」（批注：…）` and goes through the official draft channel, so it ships with
  your question. With no annotations the panel shows 「暂无批注可引用」.

---

**X-WIDE** — GitHub [@XWIDE](https://github.com/XWIDE) · bilibili [374064919](https://space.bilibili.com/374064919) · xiupk@sina.com.cn
