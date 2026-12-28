<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import { useViewer } from './viewer'

const dialog = ref<HTMLDialogElement>()
const viewport = ref<HTMLDivElement>()
const formula = ref<HTMLDivElement>()
const fallback = ref<HTMLTextAreaElement>()
const tex = ref('')
const notice = ref('')
const manual = ref(false)
const scale = ref(1)
let active: HTMLElement | undefined
let observer: ResizeObserver
let timer: ReturnType<typeof setTimeout>
let bodySize = 17
let fitted = true

const zh = useViewer('math', '.katex-display, .katex:not(.katex-display *)', (el, pane) => {
  if (el.classList.contains('katex-display')) return true
  const block = el.closest<HTMLElement>('p,li,td,th,dd,blockquote,div') || pane
  const width = Math.min(block.clientWidth || Infinity, pane.clientWidth)
  if (!width) return false
  // Only an unbreakable KaTeX base needs its own horizontal scroll area.
  return [...el.querySelectorAll<HTMLElement>(':scope > .katex-html > :is(.katex-base,.base)')]
    .some(base => base.offsetWidth > width + 1)
}, show, leave)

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
  if (!el.isConnected || dialog.value?.open) return
  // Keep both the typeset expression and the accessible MathML intact.
  const copy = el.cloneNode(true) as HTMLElement
  for (const item of [copy, ...copy.querySelectorAll('[id],[tabindex],[aria-haspopup]')]) {
    item.removeAttribute('id')
    item.removeAttribute('tabindex')
    item.removeAttribute('aria-haspopup')
  }
  copy.removeAttribute('data-tex')
  copy.removeAttribute('data-book-viewer')
  active = el
  bodySize = parseFloat(getComputedStyle(el.parentElement!).fontSize) || 17
  tex.value = el.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim() ||
    el.closest<HTMLElement>('[data-tex]')?.dataset.tex || ''
  formula.value!.replaceChildren(copy)
  dialog.value!.showModal()
  fit()
  observer.observe(viewport.value!)
  document.fonts.ready.then(() => { if (active === el && fitted) fit() })
}

async function copyTex() {
  const source = active
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(tex.value)
    if (active !== source) return
    notice.value = zh.value ? '已复制' : 'Copied'
    timer = setTimeout(() => { notice.value = '' }, 1800)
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
  tex.value = notice.value = ''
  manual.value = false
  if (restore && active?.isConnected && active.tabIndex >= 0) active.focus({ preventScroll: true })
  active = undefined
}

function leave() {
  dialog.value?.close()
  reset(false)
}

onMounted(() => {
  observer = new ResizeObserver(() => { if (fitted) fit() })
})
</script>

<template>
  <dialog ref="dialog" class="book-viewer book-math-viewer" :aria-label="zh ? '查看公式' : 'View equation'"
    @close="!dialog?.open && reset()" @keydown.stop="keys">
    <div class="bar">
      <span class="title">{{ zh ? '公式' : 'Equation' }}</span>
      <button type="button" :aria-label="zh ? '缩小' : 'Zoom out'" title="−" :disabled="scale <= .25" @click="zoom(.8)">−</button>
      <output>{{ Math.round(scale * 100) }}%</output>
      <button type="button" :aria-label="zh ? '放大' : 'Zoom in'" title="+" :disabled="scale >= 5" @click="zoom(1.25)">+</button>
      <button type="button" data-action="fit" title="W" @click="fit">{{ zh ? '适宽' : 'Fit width' }}</button>
      <button v-if="tex" type="button" class="copy" aria-live="polite" @click="copyTex">{{ notice || (zh ? '复制 LaTeX' : 'Copy LaTeX') }}</button>
      <button type="button" title="Esc" @click="dialog?.close()">{{ zh ? '返回' : 'Close' }}</button>
    </div>
    <div ref="viewport" class="viewport" tabindex="0" autofocus :aria-label="zh ? '公式阅读区' : 'Equation area'">
      <div class="sheet"><div ref="formula" class="formula"></div></div>
    </div>
    <label v-if="manual">
      {{ zh ? '请手动复制下方 LaTeX' : 'Copy the LaTeX below manually' }}
      <textarea ref="fallback" :value="tex" readonly spellcheck="false" />
    </label>
  </dialog>
</template>

<style scoped>
.title { flex: 1; color: var(--vp-c-text-2); }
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
.formula :deep(.katex-html:has(> :is(.katex-tag, .tag))) {
  display: flex;
  align-items: baseline;
}
.formula :deep(.katex-html > :is(.katex-tag, .tag)) { position: static; padding-left: 1.25em; }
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
}
</style>
