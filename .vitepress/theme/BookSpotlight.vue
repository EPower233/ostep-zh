<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { useRoute } from 'vitepress'
import { useNamespace, useStorage } from 'vitepress-theme-teek'
import { spotlightAt } from './spotlight'

const props = defineProps<{ enabled: boolean }>()
const ns = useNamespace('theme-enhance')
const mode = useStorage<'aside' | 'under'>(ns.storageKey('spotlightStyle'), 'aside')
const route = useRoute()
const style = shallowRef<Record<string, string>>()
let point: { x: number; y: number } | undefined
let frame = 0
let pane: Element | undefined
let resize: ResizeObserver | undefined
let cleanup: AbortController | undefined

function clear() {
  point = undefined
  style.value = undefined
  cancelAnimationFrame(frame)
  frame = 0
  resize?.disconnect()
  pane = undefined
}

function update() {
  if (!point || frame || !props.enabled) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const box = point && spotlightAt(point.x, point.y)
    // The translated pane is mounted asynchronously and can be removed
    // without a route change. Follow whichever pane the pointer is in.
    if (pane !== box?.pane) {
      resize?.disconnect()
      pane = box?.pane
      if (pane) resize?.observe(pane)
    }
    if (!box) {
      style.value = undefined
      return
    }
    const left = mode.value === 'under' ? box.left : Math.max(0, box.left - 12)
    style.value = {
      top: box.top + 'px', left: left + 'px',
      height: (box.bottom - box.top) + 'px', width: (box.right - left) + 'px',
    }
  })
}

onMounted(() => {
  cleanup = new AbortController()
  const opts = { signal: cleanup.signal, passive: true }
  resize = new ResizeObserver(update)
  document.addEventListener('mousemove', event => {
    point = { x: event.clientX, y: event.clientY }
    update()
  }, opts)
  document.addEventListener('scroll', update, { ...opts, capture: true })
  document.addEventListener('mouseleave', clear, opts)
  document.addEventListener('visibilitychange', clear, opts)
  document.addEventListener('keydown', clear, opts)
  document.addEventListener('focusin', update, opts)
  window.addEventListener('blur', clear, opts)
  window.addEventListener('resize', update, opts)
})
watch(() => route.path, clear)
watch(() => props.enabled, clear)
watch(mode, update)
onBeforeUnmount(() => {
  cleanup?.abort()
  clear()
})
</script>

<template>
  <Teleport v-if="style" to="body">
    <div aria-hidden="true" data-reader-spotlight :style="style"
         :class="[ns.join('spotlight-hover'), ns.join(mode === 'under' ? 'spotlight-hover__under' : 'spotlight-hover__aside')]" />
  </Teleport>
</template>

<style>
[data-reader-spotlight] {
  pointer-events: none;
  position: fixed;
  border-radius: 5px;
  z-index: 3;
}
[data-reader-spotlight].tk-spotlight-hover__aside::before { left: 0; width: 3px }
[data-reader-spotlight].tk-spotlight-hover__under { background-color: var(--tk-spotlight-under-bg-color, var(--vp-c-brand-soft)); z-index: 3 }
@media print { [data-reader-spotlight] { display: none } }
</style>
