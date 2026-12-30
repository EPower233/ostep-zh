<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBookUI } from './book-ui'
import { useRoute } from 'vitepress'

const { tr } = useBookUI()
const route = useRoute()
const dialog = ref<HTMLDialogElement>()
const viewport = ref<HTMLDivElement>()
const formula = ref<HTMLDivElement>()
const fallback = ref<HTMLTextAreaElement>()
const tex = ref('')
const copied = ref(false)
const manual = ref(false)
const scale = ref(1)
let active: HTMLElement | undefined
let hover: HTMLElement | undefined
let observer: ResizeObserver
let events: AbortController
let delay: ReturnType<typeof setTimeout>
let timer: ReturnType<typeof setTimeout>
let bodySize = 17
let fitted = true

const inline = '.math-unit > .katex-base'
const ignored = 'a[href],button,input,textarea,select,dialog,[contenteditable="true"]'
function candidate(target: EventTarget | null) {
  if (!(target instanceof Element) || target.closest(ignored)) return
  const el = target.closest<HTMLElement>('.katex-display, ' + inline)
  if (!el?.closest('.reading-text')) return
  if (el.classList.contains('katex-display')) return el
  if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return el
}

// Only the currently hovered inline base needs a width check. A chapter
// can have thousands of short expressions and may gain more while reading.
function point(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  const next = event.target instanceof Element && event.target.closest(inline)
    ? candidate(event.target) : undefined
  if (next === hover) return
  hover?.classList.remove('book-math-hover')
  hover = next
  hover?.classList.add('book-math-hover')
}

// Font sizing (instead of a transform) keeps the scroll extent real. The
// formula always starts within reach, even when it is wider than the screen.
function size(value: number) {
  scale.value = value
  formula.value!.style.fontSize = value * bodySize + 'px'
}

function fit() {
  if (!active || !dialog.value?.open) return
  const frame = viewport.value!
  const box = formula.value!
  fitted = true
  size(1)
  const available = Math.max(1, frame.clientWidth - 32)
  size(Math.min(1.75, available / Math.max(1, box.getBoundingClientRect().width)))
  // Rounding, font hinting and vertical scrollbars can change the last pixels.
  if (frame.scrollWidth > frame.clientWidth) {
    size(scale.value * (frame.clientWidth - 34) / box.getBoundingClientRect().width)
  }
  frame.scrollTo(0, 0)
}

function zoom(factor: number) {
  const frame = viewport.value!
  const x = (frame.scrollLeft + frame.clientWidth / 2) / frame.scrollWidth
  const y = (frame.scrollTop + frame.clientHeight / 2) / frame.scrollHeight
  fitted = false
  size(Math.min(5, Math.max(0.25, scale.value * factor)))
  frame.scrollTo(x * frame.scrollWidth - frame.clientWidth / 2, y * frame.scrollHeight - frame.clientHeight / 2)
}

function show(el: HTMLElement) {
  if (!el.isConnected || dialog.value?.open || !window.getSelection()?.isCollapsed) return
  // The clicked fragment can be only one of several bases. Bring the whole
  // expression into the viewer without moving or re-typesetting the original.
  const root = el.closest<HTMLElement>('.katex-display') || el.closest<HTMLElement>('.katex')
  if (!root) return
  const copy = root.cloneNode(true) as HTMLElement
  for (const item of [copy, ...copy.querySelectorAll('[id],[tabindex],[aria-haspopup]')]) {
    item.removeAttribute('id')
    item.removeAttribute('tabindex')
    item.removeAttribute('aria-haspopup')
  }
  copy.removeAttribute('data-tex')
  copy.querySelector('.book-math-hover')?.classList.remove('book-math-hover')
  active = el
  bodySize = parseFloat(getComputedStyle(el.closest('.reading-text')!).fontSize) || 17
  tex.value = el.closest<HTMLElement>('[data-tex]')?.dataset.tex || ''
  formula.value!.replaceChildren(copy)
  dialog.value!.showModal()
  fit()
  observer.observe(viewport.value!)
  document.fonts.ready.then(() => { if (active === el && fitted) fit() })
}

let selecting = false
function activate(event: MouseEvent | KeyboardEvent) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const el = candidate(event.target)
  if (!el || !window.getSelection()?.isCollapsed) return
  if (event instanceof KeyboardEvent) {
    if (event.target !== el || event.isComposing || !['Enter', ' '].includes(event.key)) return
    event.preventDefault()
    if (!event.repeat && (event.key === ' ') === (event.type === 'keyup')) show(el)
    return
  }
  clearTimeout(delay)
  if (event.button || event.detail > 1 || (event.detail && selecting)) return
  // A second pointerdown cancels a pending single click, so double-click
  // selection and dragging to copy text remain native browser gestures.
  if (event.detail && (event as PointerEvent).pointerType !== 'touch') {
    const { clientX, clientY } = event
    delay = setTimeout(() => {
      if (el.contains(document.elementFromPoint(clientX, clientY))) show(el)
    }, 250)
  } else show(el)
}

async function copyTex() {
  const source = active
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(tex.value)
    if (active !== source) return
    copied.value = true
    timer = setTimeout(() => { copied.value = false }, 1800)
  } catch {
    if (active !== source) return
    manual.value = true
    await nextTick()
    fallback.value?.focus()
    fallback.value?.select()
  }
}

function keys(event: KeyboardEvent) {
  if (event.target === fallback.value || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
  if (['+', '='].includes(event.key)) zoom(1.25)
  else if (event.key === '-' && scale.value > 0.25) zoom(0.8)
  else if (['0', 'w', 'W'].includes(event.key)) fit()
  else if (event.key === 'ArrowLeft') viewport.value?.scrollBy(-80, 0)
  else if (event.key === 'ArrowRight') viewport.value?.scrollBy(80, 0)
  else if (event.key === 'ArrowUp') viewport.value?.scrollBy(0, -80)
  else if (event.key === 'ArrowDown') viewport.value?.scrollBy(0, 80)
  else return
  event.preventDefault()
}

function reset(restore = true) {
  clearTimeout(timer)
  observer?.disconnect()
  formula.value?.replaceChildren()
  tex.value = ''
  copied.value = false
  manual.value = false
  if (restore && active?.isConnected && active.tabIndex >= 0) active.focus({ preventScroll: true })
  active = undefined
}

function leave() {
  clearTimeout(delay)
  hover?.classList.remove('book-math-hover')
  hover = undefined
  dialog.value?.close()
  reset(false)
}

watch(() => route.path, leave)
onMounted(() => {
  observer = new ResizeObserver(() => { if (fitted) fit() })
  events = new AbortController()
  const { signal } = events
  document.addEventListener('pointerover', point, { signal })
  document.addEventListener('pointerdown', () => {
    clearTimeout(delay)
    selecting = !window.getSelection()?.isCollapsed
  }, { signal })
  document.addEventListener('click', activate, { signal })
  document.addEventListener('keydown', activate, { signal })
  document.addEventListener('keyup', activate, { signal })
  window.addEventListener('pagehide', leave, { signal })
  window.addEventListener('hashchange', leave, { signal })
})
onBeforeUnmount(() => {
  events?.abort()
  leave()
})
</script>

<template>
  <dialog ref="dialog" class="book-math-viewer" :aria-label="tr('查看公式', 'Formula viewer')"
    @close="!dialog?.open && reset()" @keydown.stop="keys">
    <div class="bar">
      <span class="title">{{ tr('公式', 'Formula') }}</span>
      <button type="button" :aria-label="tr('缩小', 'Zoom out')" :title="tr('缩小 (−)', 'Zoom out (−)')" :disabled="scale <= .25" @click="zoom(.8)">−</button>
      <output>{{ Math.round(scale * 100) }}%</output>
      <button type="button" :aria-label="tr('放大', 'Zoom in')" :title="tr('放大 (+)', 'Zoom in (+)')" :disabled="scale >= 5" @click="zoom(1.25)">+</button>
      <button type="button" :title="tr('适合宽度 (W)', 'Fit to width (W)')" @click="fit">{{ tr('适宽', 'Fit width') }}</button>
      <button v-if="tex" type="button" class="copy" aria-live="polite" @click="copyTex">{{ copied ? tr('已复制', 'Copied') : tr('复制 LaTeX', 'Copy LaTeX') }}</button>
      <button type="button" :title="tr('返回正文 (Esc)', 'Back to text (Esc)')" @click="dialog?.close()">{{ tr('返回', 'Back') }}</button>
    </div>
    <div ref="viewport" class="viewport" tabindex="0" autofocus :aria-label="tr('公式阅读区', 'Formula display')">
      <div class="sheet"><div ref="formula" class="formula"></div></div>
    </div>
    <label v-if="manual">
      {{ tr('请手动复制下方 LaTeX', 'Copy the LaTeX below manually.') }}
      <textarea ref="fallback" :value="tex" readonly spellcheck="false" />
    </label>
  </dialog>
</template>

<style scoped>
:global(html:has(.book-math-viewer[open])) { overflow: hidden; }
:global(.reading-text .katex-display:not(dialog *, a[href] *)),
:global(.reading-text .book-math-hover) { cursor: zoom-in; }
.book-math-viewer[open] {
  display: grid;
  grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr);
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  margin: 0;
  width: 100%;
  height: 100dvh;
  max-width: none;
  max-height: none;
  overflow: hidden;
  overscroll-behavior: contain;
  border: none;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font: inherit;
}
.bar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 14px;
  line-height: 1.5;
}
.title { flex: 1; color: var(--vp-c-text-2); }
button {
  min-width: 40px;
  min-height: 40px;
  padding: 0 10px;
  border-radius: 6px;
  color: inherit;
  font: inherit;
  touch-action: manipulation;
}
button[aria-label] { font-size: 22px; }
button.copy { min-width: 92px; }
button:last-child { color: var(--vp-c-brand-1); }
button:disabled { opacity: 0.4; }
button:focus-visible { outline: 2px solid var(--vp-c-brand-1); }
button:enabled:hover { background: var(--vp-c-default-soft); }
output { min-width: 5ch; font-variant-numeric: tabular-nums; text-align: center; }
.viewport { overflow: auto; overscroll-behavior: contain; }
.viewport:focus-visible { outline: 2px solid var(--vp-c-divider); outline-offset: -2px; }
.sheet {
  display: flex;
  min-width: 100%;
  min-height: 100%;
  width: max-content;
  padding: 16px;
}
.formula {
  margin: auto;
  flex: none;
  width: max-content;
  letter-spacing: normal;
  word-spacing: normal;
  white-space: nowrap;
}
.formula :deep(.katex-display) { margin: 0; }
.formula :deep(.math-gap-1), .formula :deep(.math-gap-2) { display: inline-block; width: 1em; }
.formula :deep(.math-gap-2) { width: 2em; }
.formula :deep(.katex-html:has(> .book-equation)) {
  display: flex;
  align-items: center;
  gap: 1.25em;
}
.formula :deep(.katex-html > .katex-tag) { position: static; flex: none; }
.formula :deep(.katex-tag > .katex-strut) { display: none; }
label { padding: 10px 16px; font-size: 14px; }
textarea {
  display: block;
  width: 100%;
  height: min(20dvh, 8em);
  padding: 8px;
  background: var(--vp-c-bg-soft);
  color: inherit;
  font-family: var(--vp-font-family-mono);
}
@media (max-width: 640px) {
  .title { display: none; }
  .bar { justify-content: space-evenly; padding: 4px; gap: 0; }
  button { padding: 0 5px; }
}
</style>
