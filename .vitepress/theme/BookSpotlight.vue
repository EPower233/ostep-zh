<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { useRoute } from 'vitepress'
import { useNamespace, useStorage } from 'vitepress-theme-teek'
import { canGlide, spotlightAt } from './spotlight'

const props = defineProps<{ enabled: boolean }>()
const ns = useNamespace('theme-enhance')
const mode = useStorage(ns.storageKey('spotlightStyle'), 'aside')
const route = useRoute()
const style = shallowRef<Record<string, string>>()
const glide = shallowRef(false)
let previous: ReturnType<typeof spotlightAt>
let point: { x: number, y: number } | undefined
let frame = 0
let wheelUntil = 0
let resize: ResizeObserver | undefined
let cleanup: AbortController | undefined

function clear() {
  wheelUntil = 0
  previous = undefined
  point = undefined
  style.value = undefined
  cancelAnimationFrame(frame)
  frame = 0
}

// A wheel may be the first pointer event after a keyboard jump. Re-hit-test
// the stationary cursor after each native scroll, including trackpad inertia.
// Layout changes and scripted jumps should still land without a transition.
function realign() {
  previous = undefined
  update()
}

function update() {
  if (!point || frame || !props.enabled) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const box = point && spotlightAt(point.x, point.y)
    glide.value = !!box && canGlide(previous, box)
    previous = box
    if (!box) {
      style.value = undefined
      return
    }
    const pad = mode.value === 'under' ? 3 : 0
    const left = mode.value === 'under' ? box.left - pad : Math.max(3, box.left - 12)
    style.value = {
      left: left + 'px', top: box.top + 'px',
      width: (box.right - left + pad) + 'px', height: (box.bottom - box.top) + 'px',
    }
  })
}

function observe() {
  resize?.disconnect()
  const doc = document.querySelector('.VPDoc main .vp-doc')
  if (doc) resize?.observe(doc)
}

onMounted(() => {
  cleanup = new AbortController()
  const opts = { signal: cleanup.signal, passive: true }
  document.addEventListener('mousemove', e => {
    point = { x: e.clientX, y: e.clientY }
    update()
  }, opts)
  document.addEventListener('wheel', event => {
    if (!props.enabled || event.ctrlKey || !event.deltaY) return
    point = { x: event.clientX, y: event.clientY }
    wheelUntil = performance.now() + 260
    update()
  }, { ...opts, capture: true })
  document.addEventListener('scroll', () => {
    if (performance.now() < wheelUntil) update()
    else realign()
  }, { ...opts, capture: true })
  document.addEventListener('mouseleave', clear, opts)
  document.addEventListener('visibilitychange', clear, opts)
  document.addEventListener('focusin', realign, opts)
  document.addEventListener('keydown', clear, opts)
  window.addEventListener('blur', clear, opts)
  window.addEventListener('resize', realign, opts)
  resize = new ResizeObserver(realign)
  observe()
})
watch(() => route.path, () => { clear(); observe() }, { flush: 'post' })
watch(mode, realign)
watch(() => props.enabled, clear)
onBeforeUnmount(() => {
  cleanup?.abort()
  resize?.disconnect()
  clear()
})
</script>

<template>
  <Teleport v-if="style" to="body">
    <div aria-hidden="true" data-reader-spotlight :style="style" :data-glide="glide || undefined"
         :class="[ns.join('spotlight-hover'), ns.join('spotlight-hover__' + mode)]" />
  </Teleport>
</template>

<style>
[data-reader-spotlight] {
  position: fixed;
  pointer-events: none;
  border-radius: 5px;
  transition: none;
  z-index: 3;
}
@media (prefers-reduced-motion: no-preference) {
  [data-reader-spotlight][data-glide] {
    transition: top 0.2s ease, left 0.2s ease, width 0.2s ease, height 0.2s ease;
  }
}
[data-reader-spotlight].tk-spotlight-hover__aside::before { left: 0; width: 3px }
[data-reader-spotlight].tk-spotlight-hover__under { background-color: var(--vp-c-brand-soft); z-index: 3 }
@media print { [data-reader-spotlight] { display: none } }
</style>
