<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useBookUI } from './book-ui'
import { useRoute } from 'vitepress'

const { tr } = useBookUI()
const dialog = ref<HTMLDialogElement>()
const stage = ref<HTMLElement>()
const source = shallowRef<HTMLImageElement>()
// For a cached SVG Chrome's currentSrc can contain the fragment of the
// first request. Retain each named panel's own URL when it is enlarged.
const plateSrc = computed(() => {
  const image = source.value
  if (image?.dataset.enlarge) return image.src.split('#')[0] + '#' + image.dataset.enlarge
  return image?.dataset.plateView ? image.src : image?.currentSrc || image?.src
})
const plateTitle = computed(() => {
  const image = source.value
  const label = image?.dataset.enlarge && image.closest('figure')?.querySelector('figcaption strong')
  return (label && label.textContent?.trim()) || image?.alt || tr('插图', 'Figure')
})
const failed = ref(false)
const route = useRoute()
let events: AbortController
let observer: ResizeObserver
let fitWidth = false

type Point = { x: number, y: number }
const pointers = new Map<number, Point>()
const dragging = ref(false)
const zoom = ref(1)
const offset = ref<Point>({ x: 0, y: 0 })
const area = ref({ w: 0, h: 0 })
const ratio = ref(0)
const fullWidth = computed(() => Math.min(area.value.w, area.value.h * ratio.value))
const widthZoom = computed(() => fullWidth.value ? area.value.w / fullWidth.value : 1)
const maxZoom = computed(() => Math.max(16, widthZoom.value))
const movable = computed(() => fullWidth.value * zoom.value > area.value.w + 1 ||
  fullWidth.value * zoom.value / ratio.value > area.value.h + 1)
const diagram = computed(() => source.value?.matches('.taocp-diagram-raster:not(.taocp-photo):not([src$=".svg"])'))

// Coordinates are relative to the centre of the viewport. At 100% the entire
// plate fits. Resize the image itself so SVG text stays sharp at any zoom.
function place(scale: number, x: number, y: number) {
  if (!ratio.value) return
  fitWidth = false
  const width = fullWidth.value * scale
  const limit = (n: number, extra: number) =>
    Math.sign(n) * Math.min(Math.abs(n), Math.max(0, extra / 2))
  zoom.value = scale
  offset.value = { x: limit(x, width - area.value.w), y: limit(y, width / ratio.value - area.value.h) }
}

function change(factor: number, from: Point = { x: 0, y: 0 }, to = from) {
  const scale = Math.max(0.5, Math.min(maxZoom.value, zoom.value * factor))
  const k = scale / zoom.value
  place(scale, to.x + (offset.value.x - from.x) * k, to.y + (offset.value.y - from.y) * k)
}

function fit(wide = false) {
  place(wide ? widthZoom.value : 1, 0, wide ? Infinity : 0)
  fitWidth = wide
}

// A wide plate already fits the width at 100%. On narrow screens use
// that toolbar slot to reach a legible scale in one tap instead.
function detail(event?: MouseEvent) {
  if (event && zoom.value > 1) return fit()
  const native = Number(source.value?.dataset.enlargeSize || source.value?.getAttribute('width')) || 0
  const scale = Math.max(2, Math.min(4, native / (fullWidth.value || 1)))
  const centre = { x: 0, y: 0 }
  change(scale / zoom.value, event ? point(event) : centre, centre)
}

function measure() {
  if (!dialog.value?.open || !stage.value) return
  const { clientWidth: w, clientHeight: h } = stage.value
  if (!w || !h || (w === area.value.w && h === area.value.h)) return
  const prev = fullWidth.value * zoom.value
  area.value = { w, h }
  if (fitWidth) return fit(true)
  const scale = Math.min(zoom.value, maxZoom.value)
  const k = prev ? fullWidth.value * scale / prev : 1
  place(scale, offset.value.x * k, offset.value.y * k)
}

function loaded(event: Event) {
  const image = event.target as HTMLImageElement
  const meta = source.value?.dataset
  ratio.value = Number(meta?.enlargeRatio || meta?.plateView) || image.naturalWidth / image.naturalHeight
  measure()
  fit()
}

function point(event: MouseEvent) {
  const rect = stage.value!.getBoundingClientRect()
  return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 }
}

function down(event: PointerEvent) {
  if (event.button || pointers.size >= 2) return
  stage.value!.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, point(event))
  dragging.value = true
}

function move(event: PointerEvent) {
  const prev = pointers.get(event.pointerId)
  if (!prev) return
  const next = point(event)
  pointers.set(event.pointerId, next)
  if (pointers.size === 1) return change(1, prev, next)
  const other = [...pointers.values()].find(p => p !== next)!
  const distance = (p: Point) => Math.max(1, Math.hypot(other.x - p.x, other.y - p.y))
  const middle = (p: Point) => ({ x: (other.x + p.x) / 2, y: (other.y + p.y) / 2 })
  change(distance(next) / distance(prev), middle(prev), middle(next))
}

function up(event: PointerEvent) {
  pointers.delete(event.pointerId)
  dragging.value = !!pointers.size
}

function wheel(event: WheelEvent) {
  const delta = event.deltaY * (event.deltaMode ? 16 : 1)
  change(Math.exp(-Math.max(-250, Math.min(250, delta)) / 500), point(event))
}

function keys(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
  const { x, y } = offset.value
  switch (event.key) {
    case '+': case '=': change(1.25); break
    case '-': change(0.8); break
    case '0': fit(); break
    case 'd': case 'D': detail(); break
    case 'w': case 'W': fit(true); break
    case 'ArrowLeft': place(zoom.value, x + 60, y); break
    case 'ArrowRight': place(zoom.value, x - 60, y); break
    case 'ArrowUp': place(zoom.value, x, y + 60); break
    case 'ArrowDown': place(zoom.value, x, y - 60); break
    default: return
  }
  event.preventDefault()
}

function activate(event: MouseEvent | KeyboardEvent) {
  const img = event.target
  if (!(img instanceof HTMLImageElement) || !img.matches('.reading-text img[data-plate]') ||
    img.closest('a[href], dialog') || dialog.value?.open || event.defaultPrevented ||
    event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  if (event instanceof KeyboardEvent) {
    if (!['Enter', ' '].includes(event.key) || event.isComposing) return
    event.preventDefault()
    // A Space keyup over a newly focused dialog button would activate it.
    if (event.repeat || (event.key === ' ') !== (event.type === 'keyup')) return
  } else if (event.button || event.detail > 1) return
  source.value = img
  failed.value = false
  ratio.value = 0
  zoom.value = 1
  dialog.value!.showModal()
  observer.observe(stage.value!)
}

function reset(restore = true) {
  observer?.disconnect()
  pointers.clear()
  dragging.value = false
  if (restore && source.value?.isConnected) source.value.focus({ preventScroll: true })
  source.value = undefined
}

function leave() {
  dialog.value?.close()
  reset(false)
}

watch(() => route.path, leave)
onMounted(() => {
  observer = new ResizeObserver(measure)
  events = new AbortController()
  const { signal } = events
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
  <dialog ref="dialog" class="book-plate-viewer" :aria-label="tr('查看插图', 'Figure viewer')"
    :aria-description="tr('按加减键缩放，方向键移动，0 查看全图，W 适合宽度，D 查看细节，Esc 关闭', 'Use + and − to zoom, arrow keys to pan, 0 to fit the whole figure, W to fit the width, D for details, and Esc to close.')"
    @close="!dialog?.open && reset()" @keydown.stop="keys">
    <div class="bar">
      <span class="caption" :title="plateTitle">{{ plateTitle }}</span>
      <div class="controls">
        <button type="button" :aria-label="tr('缩小', 'Zoom out')" :title="tr('缩小 (−)', 'Zoom out (−)')" :disabled="zoom <= 0.5" @click="change(0.8)">−</button>
        <output :title="tr('相对于全图的缩放比例', 'Zoom relative to the full figure')">{{ Math.round(zoom * 100) }}%</output>
        <button type="button" :aria-label="tr('放大', 'Zoom in')" :title="tr('放大 (+)', 'Zoom in (+)')" :disabled="zoom >= maxZoom" @click="change(1.25)">+</button>
        <button type="button" :title="tr('查看全图 (0)', 'Fit the whole figure (0)')" @click="fit()">{{ tr('全图', 'Fit') }}</button>
        <button v-if="widthZoom > 1.005" type="button" :title="tr('适合宽度 (W)', 'Fit to width (W)')" @click="fit(true)">{{ tr('适合宽度', 'Fit width') }}</button>
        <button v-else type="button" :title="tr('查看细节 (D)，也可在图中双击', 'View details (D or double-click the figure)')" @click="detail()">{{ tr('看细节', 'Details') }}</button>
        <button type="button" autofocus :title="tr('关闭 (Esc)', 'Close (Esc)')" @click="dialog?.close()">{{ tr('关闭', 'Close') }}</button>
      </div>
    </div>
    <div ref="stage" class="stage" :class="{ movable, dragging }"
      @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up"
      @lostpointercapture="up" @wheel.prevent="wheel" @touchmove.prevent
      @dblclick="detail">
      <span v-if="failed" role="alert">{{ tr('插图加载失败', 'Could not load the figure.') }}</span>
      <img v-else-if="source" :src="plateSrc" :alt="plateTitle" draggable="false"
        :class="{ 'taocp-diagram-raster': diagram }"
        :style="{
          width: fullWidth * zoom + 'px',
          aspectRatio: source.dataset.enlargeRatio || source.dataset.plateView,
          transform: 'translate(-50%, -50%) translate(' + offset.x + 'px,' + offset.y + 'px)',
          visibility: ratio ? 'visible' : 'hidden',
        }" @load="loaded" @error="failed = true">
    </div>
  </dialog>
</template>

<style scoped>
:global(html:has(.book-plate-viewer[open])) { overflow: hidden; }
.book-plate-viewer[open] {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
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
.bar, .controls { display: flex; align-items: center; gap: 4px; }
.bar, .caption, .stage { min-width: 0; }
.bar {
  padding: 6px 14px;
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 14px;
  line-height: 1.5;
}
.caption {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--vp-c-text-2);
}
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
button:last-child { color: var(--vp-c-brand-1); }
button:disabled { opacity: 0.4; }
button:focus-visible { outline: 2px solid var(--vp-c-brand-1); }
button:enabled:hover { background: var(--vp-c-default-soft); }
output { min-width: 5ch; font-variant-numeric: tabular-nums; text-align: center; }
.stage {
  position: relative;
  margin: clamp(8px, 2vmin, 24px);
  display: grid;
  place-items: center;
  overflow: clip;
  touch-action: none;
  user-select: none;
  cursor: zoom-in;
  background: var(--vp-c-bg);
  isolation: isolate;
}
.stage.movable { cursor: grab; }
.stage.movable.dragging { cursor: grabbing; }
.stage img {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: none;
  max-height: none;
  height: auto;
  margin: 0;
  pointer-events: none;
}
/* Match the reading surface, including changes while the dialog is open. */
html.dark .stage img.taocp-diagram-raster {
  filter: invert(.89) hue-rotate(180deg);
  mix-blend-mode: lighten;
}
@media (max-width: 640px) {
  .bar { flex-direction: column; padding: 4px; gap: 0; }
  .caption { flex: none; max-width: 95%; font-size: 13px; }
  .controls { width: 100%; justify-content: space-evenly; gap: 0; flex-wrap: wrap; }
  button { padding: 0 6px; }
}
</style>
