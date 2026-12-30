<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vitepress'
import { passage, target, type Target } from './answer-passage'
import { useBookUI } from './book-ui'

const panel = ref<HTMLDialogElement>()
const article = ref<HTMLElement>()
const active = shallowRef<Target>()
const status = ref<'loading' | 'failed' | 'excerpt' | ''>('')
const { english, tr } = useBookUI()
const names = {
  question: ['原题', 'Question'], answer: ['答案', 'Answer'],
  solution: ['题解', 'Solution'], manual: ['手册', 'Manual']
}
let current: HTMLElement | null = null
let task: AbortController | undefined
let origin: HTMLButtonElement | undefined
let placed = new WeakMap<Element, HTMLButtonElement>()

function clear() {
  if (panel.value?.open) return
  task?.abort()
  task = undefined
  active.value = undefined
  article.value?.replaceChildren()
  if (origin?.isConnected) origin.focus({ preventScroll: true })
  origin = undefined
}

function reset() {
  origin = undefined
  panel.value?.close()
  clear()
  current?.querySelectorAll('.answer-peek').forEach(el => el.remove())
  current = null
  placed = new WeakMap()
}

async function open(item: Target, trigger: HTMLButtonElement) {
  if (!panel.value || !article.value || panel.value.open) return
  task?.abort()
  const request = task = new AbortController()
  origin = trigger
  trigger.focus({ preventScroll: true })
  active.value = item
  status.value = 'loading'
  article.value.replaceChildren()
  panel.value.showModal()
  panel.value.scrollTop = 0
  const timeout = window.setTimeout(() => request.abort(), 15000)
  try {
    const result = await passage(item, request.signal)
    if (task !== request || !panel.value?.open) return
    article.value.replaceChildren(result.content)
    status.value = result.truncated ? 'excerpt' : ''
  } catch {
    if (task === request) status.value = 'failed'
  } finally { clearTimeout(timeout) }
}

// An inline manuscript link can sit inside the hidden partner of a twin.
// Reuse its single button beside the translated link when languages change.
function beside(link: HTMLAnchorElement, button: HTMLButtonElement) {
  const lang = document.documentElement.dataset.bookLanguage
  const twin = link.closest('.book-twin')
  let next = link
  if (twin && (lang === 'zh' || lang === 'en')) {
    const normalize = (a: HTMLAnchorElement) => {
      try { return decodeURIComponent(a.hash).replace('#答案-', '#solution-').replace('#练习题-', '#practice-problem-') }
      catch { return '' }
    }
    const hash = normalize(link)
    if (hash) next = Array.from(twin.querySelectorAll<HTMLAnchorElement>(':scope > [lang|="' + lang + '"] a[href]'))
      .find(a => normalize(a) === hash) || link
  }
  if (next.nextElementSibling !== button) next.after(button)
}

function refresh(root: HTMLElement | null) {
  if (current !== root) reset()
  if (!root || !panel.value?.showModal || !import.meta.env.PROD) return
  current = root
  for (const link of root.querySelectorAll<HTMLAnchorElement>('.book-links a[href], a.book-ref[data-question][href]')) {
    const group = link.closest('.book-links') || link
    let button = placed.get(group)
    if (button?.isConnected) {
      button.setAttribute('aria-label', english.value ? button.dataset.en! : button.dataset.zh!)
      if (group === link) beside(link, button)
      continue
    }
    const item = target(link, root)
    if (!item) continue
    button = document.createElement('button')
    button.type = 'button'
    button.className = 'answer-peek'
    button.dataset.zh = '预览' + names[item.kind][0]
    button.dataset.en = 'Preview ' + names[item.kind][1].toLowerCase()
    button.setAttribute('aria-label', english.value ? button.dataset.en : button.dataset.zh)
    button.setAttribute('aria-haspopup', 'dialog')
    button.addEventListener('click', () => open(item, button!))
    // Only enhance the link group. Original anchors keep all native mouse,
    // keyboard, link-copying and new-tab behaviour. No document listeners.
    if (group === link) beside(link, button)
    else group.append(button)
    placed.set(group, button)
  }
}
const route = useRoute()
watch(english, () => refresh(current))
watch(() => route.path, reset)
onBeforeUnmount(reset)
defineExpose({ refresh })
</script>

<template>
  <dialog ref="panel" class="reading-panel answer-preview"
    :aria-label="tr('原位预览', 'Preview')" @close="clear" @click.self="panel?.close()">
    <div class="panel-top">
      <strong v-if="active">{{ names[active.kind][english ? 1 : 0] }}</strong>
      <a v-if="active" :href="active.href" @click.exact="panel?.close()">{{ tr('打开全文', 'Open full text') }}</a>
      <button type="button" autofocus :aria-label="tr('关闭并返回', 'Close and return')" @click="panel?.close()">×</button>
    </div>
    <div class="panel-body vp-doc">
      <p v-if="status === 'loading'" role="status">{{ tr('正在载入…', 'Loading…') }}</p>
      <p v-if="status === 'failed'" role="status">{{ tr('暂时无法预览，请使用上方的“打开全文”。', 'Preview unavailable. Open the full text above.') }}</p>
      <div ref="article" :class="{ 'reading-text': active }" />
      <p v-if="status === 'excerpt'" class="answer-excerpt">{{ tr('此处为节选，完整内容见上方“打开全文”。', 'Excerpt only. Open the full text above to read more.') }}</p>
    </div>
  </dialog>
</template>

<style>
.vp-doc .reading-text button.answer-peek {
  display: inline-block;
  padding: 0 .4em;
  margin-inline-start: .48em;
  color: var(--vp-c-text-2);
  border-radius: 4px;
  font: .92em/1.55 var(--vp-font-family-base);
  vertical-align: baseline;
  white-space: nowrap;
  cursor: pointer;
}
.vp-doc .reading-text div.book-links button.answer-peek { margin-inline-start: 0 }
.answer-peek::before { content: "预览" }
html[lang|="en"] .answer-peek::before { content: "Preview" }
html[lang|="en"] p.book-links .book-local-zh,
html:not([lang|="en"]) p.book-links .book-local-en { display: none }
.vp-doc .reading-text button.answer-peek:is(:hover,:focus-visible) {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-bg-soft);
}
button.answer-peek:focus-visible { outline: 2px solid var(--vp-c-brand-1) }
dialog.reading-panel.answer-preview { width: min(730px, calc(100vw - 28px)); overflow: auto }
.answer-preview .panel-top a {
  margin-inline: auto .75em;
  font-size: 14px;
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: .2em;
}
.answer-preview .panel-body { container: book-sheet / inline-size }
.answer-preview .panel-body .reading-text :is(h2,h3,h4) {
  margin: 0 0 .7em;
  padding: 0;
  border: 0;
  font-size: 1.16em;
}
.answer-preview .panel-body .reading-text :is(img,.katex-display) { cursor: auto }
.answer-preview .panel-body .reading-text :is(pre,table,.book-table,.katex-display) { max-width: 100%; overflow: auto }
.answer-preview .panel-body .reading-text > .book-row:first-child > div > :first-child { margin-block-start: 0 }
.answer-preview .panel-body .reading-text > .book-row:last-child > div > :last-child { margin-block-end: 0 }
.answer-preview .panel-body :is(.answer-excerpt,[role="status"]) { color: var(--vp-c-text-2); font-size: 14px }
@media print { .answer-peek,dialog.answer-preview { display:none !important } }
</style>
