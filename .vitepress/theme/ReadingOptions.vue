<script lang="ts" setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData } from 'vitepress'
import { useNamespace, useStorage } from 'vitepress-theme-teek'
import { saveLine } from './reflow'
import BookSpotlight from './BookSpotlight.vue'

import settings from '../book-settings.json'
const fontKey=settings.slug+':font'
const { isDark } = useData()
// SSR has no storage or OS color preference. Mount the controls with
// their real values instead of hydrating the server's default selection.
const ready = ref(false)
const ns = useNamespace('theme-enhance')
// Share the same sources of truth as Teek's book menu.
const layout = useStorage(ns.storageKey('layoutMode'), 'original')
const enabled = useStorage(ns.storageKey('spotlight'), true)
const style = useStorage(ns.storageKey('spotlightStyle'), 'aside')
const light = computed(() => enabled.value ? style.value : 'off')
const size = ref(0)
const base = ref(17)
// Teek unmounts the toolbar at 768px. A narrow desktop window can still
// have a precise mouse and a wheel, unlike an ordinary touch phone.
const smallPointer = ref(false)
let media: MediaQueryList | undefined
function checkPointer() { smallPointer.value = !!media?.matches }
const serif = ref(false)
const leading = ref(1.86)
const width = ref('standard')
const cream = ref(false)
const paper = computed(() => isDark.value ? 'dark' : cream.value ? 'cream' : 'day')

function spotlight(choice: string) {
  if (choice !== 'off') style.value = choice
  enabled.value = choice !== 'off'
}
function usePaper(value: string) {
  // The binary switch should return to the last light sheet after a night.
  if (value !== 'dark') cream.value = value === 'cream'
  isDark.value = value === 'dark'
  apply()
}
function measure() {
  base.value = Math.round(parseFloat(getComputedStyle(document.querySelector('.reading-text') || document.body).fontSize)) - size.value
  if (![16,17].includes(base.value)) base.value = innerWidth < 768 ? 16 : 17
}
function apply(persist = true) {
  const restore=persist?saveLine():undefined
  size.value = Math.max(-2, Math.min(6, size.value))
  const doc = document.documentElement
  doc.style.setProperty('--book-adjust', size.value + 'px')
  doc.dataset.bookFace = serif.value ? 'serif' : 'sans'
  doc.dataset.bookWidth = width.value
  doc.toggleAttribute('data-book-cream', paper.value === 'cream')
  if (leading.value === 1.86) doc.style.removeProperty('--book-leading')
  else doc.style.setProperty('--book-leading', String(leading.value))
  restore?.()
  if (!persist) return
  // The original three entries remain readable by earlier builds.
  const values = [size.value, serif.value, leading.value === 2.12, leading.value, width.value, cream.value]
  try { localStorage.setItem(fontKey, JSON.stringify(values)) } catch {}
}
function reset() {
  size.value = 0
  serif.value = false
  leading.value = 1.86
  layout.value = 'original'
  width.value = 'standard'
  spotlight('aside')
  usePaper('day')
}
function syncSheet() {
  document.documentElement.toggleAttribute('data-book-cream', paper.value === 'cream')
  // VitePress SSR always renders the day switch, even for a saved dark
  // preference. Keep the accessible state aligned on the initial render.
  for (const el of document.querySelectorAll('.VPSwitchAppearance')) {
    el.setAttribute('aria-checked', String(isDark.value))
  }
}
watch(isDark, syncSheet, { flush: 'post' })
function restore() {
  try {
    const [adjust, face, loose, line, measure, warm] = JSON.parse(localStorage.getItem(fontKey) || '[]')
    size.value = Number.isInteger(adjust) ? adjust : 0
    serif.value = !!face
    leading.value = [1.58,1.75,1.86,2.12].includes(line) ? line : loose ? 2.12 : 1.86
    width.value = ['compact','standard','wide'].includes(measure) ? measure : 'standard'
    cream.value = !!warm
  } catch {}
  apply(false)
  syncSheet()
}
function onStorage(event: StorageEvent) {
  if (event.key === fontKey || event.key === null) restore()
}
onMounted(() => {
  restore()
  media = window.matchMedia('(max-width: 768px) and (pointer: fine)')
  checkPointer()
  media.addEventListener('change', checkPointer)
  window.addEventListener('storage', onStorage)
  measure()
  ready.value = true
  window.addEventListener('resize', measure, { passive: true })
})
onBeforeUnmount(() => {
  media?.removeEventListener('change', checkPointer)
  window.removeEventListener('resize', measure)
  window.removeEventListener('storage', onStorage)
})
const spacing = [1.58,1.75,1.86,2.12]
const widths = ['compact','standard','wide']
const tones = ['day','cream','dark']
const modes = ['off','aside','under']
</script>

<template>
  <BookSpotlight v-if="ready && smallPointer" :enabled="enabled" />
  <template v-if="ready">
    <div class="book-row">
      <span>正文字号</span>
      <div class="size-step" role="group" aria-label="正文字号">
        <button :disabled="size <= -2" aria-label="减小字号" @click="size--; apply()">−</button>
        <button aria-label="默认字号" title="恢复默认字号" @click="size=0; apply()">{{ base + size }}</button>
        <button :disabled="size >= 6" aria-label="增大字号" @click="size++; apply()">+</button>
      </div>
    </div>
    <slot name="language" />
    <div class="book-row">
      <span>字体</span>
      <div role="group" aria-label="字体">
        <button :aria-pressed="serif" @click="serif=true; apply()">衬线</button>
        <button :aria-pressed="!serif" @click="serif=false; apply()">无衬线</button>
      </div>
    </div>
    <div class="book-row">
      <span>行距</span>
      <div role="group" aria-label="行距">
        <button v-for="(name,i) in ['紧凑','适中','标准','宽松']" :key="name"
          :aria-pressed="leading === spacing[i]" @click="leading=spacing[i]; apply()">{{ name }}</button>
      </div>
    </div>
    <div class="book-row option-width">
      <span>栏宽</span>
      <div role="group" aria-label="栏宽">
        <button v-for="(name,i) in ['窄','标准','宽']" :key="name"
          :aria-pressed="layout === 'original' && width === widths[i]"
          @click="layout='original'; width=widths[i]; apply()">{{ name }}</button>
      </div>
      <p v-if="layout !== 'original'">正在使用自定布局，选择栏宽可切回正文布局。</p>
    </div>
    <div class="book-row">
      <span>纸色</span>
      <div role="group" aria-label="纸色">
        <button v-for="(name,i) in ['白昼','暖纸','深色']" :key="name"
          :aria-pressed="paper === tones[i]" @click="usePaper(tones[i])">{{ name }}</button>
      </div>
    </div>
    <div class="book-row option-spotlight">
      <span>聚光灯</span>
      <div role="group" aria-label="聚光灯">
        <button v-for="(name,i) in ['关闭','侧边','底色']" :key="name"
          :aria-pressed="light === modes[i]" @click="spotlight(modes[i])">{{ name }}</button>
      </div>
    </div>
    <div class="reader-links"><slot name="shortcuts" /></div>
    <div class="book-actions"><button @click="reset">恢复默认</button><slot /></div>
  </template>
</template>

<style>
.book-type .book-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 0;
}
.book-type .book-row + .book-row { border-top: 1px solid var(--vp-c-divider) }
.book-type .book-row p { flex: 1 0 100%; font-size: 12px; color: var(--vp-c-text-2) }
.book-type .book-row > div { display: flex; align-items: center; gap: 2px; padding: 3px; border-radius: 8px; background: var(--vp-c-bg-mute, #f1f1f2) }
html.dark .book-type .book-row > div:not(.size-step) { background: var(--vp-c-bg-mute, #282a31) }
.book-type .book-row button {
  padding: 5px 12px;
  font-size: 13px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--vp-c-text-2);
  border-radius: 6px;
}
.book-type .book-row button[aria-pressed=true] { color: var(--vp-c-brand-1); background: var(--vp-c-bg); box-shadow: 0 1px 4px #18292812 }
.book-type .book-row button:disabled { opacity: .35 }
.book-type .book-row > .size-step { gap: 14px; padding: 0; background: transparent }
.book-type .size-step button { padding: 0; width: 31px; height: 31px; border: 1px solid var(--vp-c-divider); font-size: 18px }
.book-type .size-step button:nth-child(2) { color: var(--vp-c-text-1); font-size: 14px; font-variant-numeric: tabular-nums; width: 24px; border: 0 }
.book-type .book-row button:hover:not(:disabled) { color: var(--vp-c-brand-1) }
@media (max-width:767px) { .book-type .option-width { display: none } }
@media (pointer: coarse), (pointer: none) { .book-type .option-spotlight { display: none } }
@media (max-width:420px) {
  .book-type .book-row { padding: 9px 0; gap: 5px }
  .book-type .book-row button { padding-inline: clamp(5px, 3.8vw - 7px, 10px); min-height: 31px }
}
/* The reading width is a cap; the outer VitePress column can be narrower.
   In that case let the wide preset reclaim some inner padding, and size
   the narrow preset relative to the space actually available. */
@media (min-width:768px) {
  html[layout-mode=original][data-book-width=compact] .Layout .VPDoc.has-sidebar .content-container {
    max-width: min(86%, 644px)
  }
  html[layout-mode=original][data-book-width=wide] .Layout .VPDoc.has-sidebar {
    padding-inline: 12px
  }
}
@media (min-width:960px) {
  html[layout-mode=original][data-book-width=wide] .Layout .VPDoc.has-sidebar {
    padding-inline: 8px
  }
  html[layout-mode=original][data-book-width=wide] .Layout .VPDoc > .container > .content {
    padding-inline: 4px
  }
}
@media (min-width:1280px) {
  html[layout-mode=original][data-book-width=wide] .Layout .VPDoc.has-sidebar {
    padding-inline: 12px
  }
  html[layout-mode=original][data-book-width=wide] .Layout .VPDoc > .container > .content {
    padding-inline: 8px
  }
}
</style>
