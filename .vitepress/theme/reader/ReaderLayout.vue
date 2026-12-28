<script setup lang="ts">
import { computed, ref, shallowRef, nextTick, watch, onMounted, onBeforeUnmount } from 'vue'
import { useData, onContentUpdated, withBase } from 'vitepress'
import Teek from 'vitepress-theme-teek'
import BookGuide from './BookGuide.vue'
import StudyNotes from './StudyNotes.vue'
import MathViewer from './MathViewer.vue'
import PlateViewer from './PlateViewer.vue'
import TableReader from './TableReader.vue'
import settings from '../../book-settings.json'
import './reading.css'

defineProps<{ split?: boolean }>()
const { page, frontmatter, lang, site } = useData()
const english = computed(() => lang.value.startsWith('en'))
const t = (zh: string, en: string) => english.value ? en : zh
const isDoc = computed(() => !page.value.isNotFound && (frontmatter.value.layout ?? 'doc') === 'doc')
const key = 'reading:' + site.value.base + ':' + settings.title
const fontSize = ref(0)
const serif = ref(false)
const loose = ref(false)
const textPanel = ref<HTMLDialogElement>()
const guidePanel = ref<HTMLDialogElement>()
const notes = ref<InstanceType<typeof StudyNotes>>()
const guideOpen = ref(false)
const hasGuide = ref(false)
const narrow = ref(false)
const local = shallowRef<HTMLElement | null>(null)
const exportUrl = computed(() => import.meta.env.PROD &&
  (settings as {markdownDownloads?:string[]}).markdownDownloads?.includes(page.value.relativePath)
  ? withBase('/reader-markdown/' + page.value.relativePath.split('/').map(encodeURIComponent).join('/'))
  : '')
function update(delta = 0) {
  fontSize.value = Math.min(6, Math.max(-2, fontSize.value + delta))
  const root = document.documentElement
  root.style.setProperty('--reader-adjust', fontSize.value + 'px')
  root.classList.toggle('reader-serif', serif.value)
  root.classList.toggle('reader-loose', loose.value)
  try { localStorage.setItem(key, JSON.stringify([fontSize.value, serif.value, loose.value])) } catch {}
}
function measure() {
  narrow.value = window.innerWidth < 960
  local.value = document.querySelector('.VPLocalNav .container')
  hasGuide.value = !!document.querySelector('.VPDoc .main .vp-doc :is(h2,h3,h4,h5,h6)[id]')
}
function readTop() {
  window.scrollTo({top: 0, behavior: 'instant'})
}
async function showGuide() {
  guideOpen.value = true
  await nextTick()
  guidePanel.value?.showModal()
}
function showNotes() {
  textPanel.value?.close()
  notes.value?.open()
}
function printChapter() {
  textPanel.value?.close()
  requestAnimationFrame(() => window.print())
}
onMounted(() => {
  try {
    const data = JSON.parse(localStorage.getItem(key) || 'null')
    if (Array.isArray(data) && Number.isInteger(data[0])) {
      fontSize.value = data[0]
      serif.value = data[1] === true
      loose.value = data[2] === true
    }
  } catch {}
  update()
  measure()
  window.addEventListener('resize', measure)
})
onContentUpdated(() => nextTick(measure))
watch(() => page.value.relativePath, () => {
  textPanel.value?.close()
  guidePanel.value?.close()
  nextTick(measure)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  document.documentElement.classList.remove('reader-serif', 'reader-loose')
  document.documentElement.style.removeProperty('--reader-adjust')
})
</script>

<template>
  <Teek.Layout>
    <template #nav-bar-content-after>
      <slot name="nav-bar-content-after" />
      <Teleport v-if="isDoc" :to="local || 'body'" :disabled="!local || !narrow">
        <div class="reader-tools">
          <button v-if="hasGuide && (narrow || split || !local)" class="reader-guide-btn" type="button"
            aria-haspopup="dialog" @click="showGuide">{{ t('本节目录','Sections') }}</button>
          <button class="reader-type" type="button" aria-haspopup="dialog"
            :title="t('文字排版与阅读工具','Text and reading tools')"
            :aria-label="t('文字排版与阅读工具','Text and reading tools')" @click="textPanel?.showModal()">Aa</button>
          <button class="reader-save" type="button" aria-haspopup="dialog"
            :aria-label="t('书签与笔记','Bookmarks and notes')" :title="t('书签与笔记','Bookmarks and notes')" @click="showNotes">
            <svg width="18" height="20" viewBox="0 0 18 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 2h12v16l-6-4-6 4z" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </Teleport>
      <Teleport v-if="isDoc && local" :to="local">
        <button v-if="hasGuide && !narrow" type="button" class="reader-mid-guide" aria-haspopup="dialog"
          @click="showGuide">{{ t('本节目录','Sections') }}</button>
        <button class="reader-top" type="button" @click="readTop">{{ t('回顶部','Top') }} ↑</button>
      </Teleport>
    </template>
    <template #aside-outline-after><BookGuide v-if="isDoc && !split" :mobile="false" /></template>
    <template #doc-after><slot name="doc-after" /></template>
    <template #layout-bottom>
      <template v-if="isDoc">
        <MathViewer />
        <PlateViewer />
        <TableReader />
        <StudyNotes ref="notes" />
        <dialog ref="guidePanel" class="reader-panel" :aria-label="t('本节目录','Sections')"
          @click.self="guidePanel?.close()" @close="guideOpen=false">
          <div class="reader-inner">
            <header>{{ t('本节目录','Sections') }}<button autofocus :aria-label="t('关闭','Close')" @click="guidePanel?.close()">×</button></header>
            <BookGuide v-if="guideOpen" mobile @choose="guidePanel?.close()" />
          </div>
        </dialog>
        <dialog ref="textPanel" class="reader-panel reader-type-panel" :aria-label="t('阅读设置','Reading settings')" @click.self="textPanel?.close()">
          <div class="reader-inner">
            <header>{{ t('阅读设置','Reading settings') }}<button autofocus :aria-label="t('关闭','Close')" @click="textPanel?.close()">×</button></header>
            <p class="reader-sample">{{ page.title || site.title }}</p>
            <div class="reader-row">
              <span>{{ t('字号','Size') }}</span>
              <div>
                <button :aria-label="t('减小字号','Smaller')" :disabled="fontSize <= -2" @click="update(-1)">A−</button>
                <button @click="update(-fontSize)">{{ t('默认','Reset') }}</button>
                <button :aria-label="t('增大字号','Larger')" :disabled="fontSize >= 6" @click="update(1)">A+</button>
              </div>
            </div>
            <div class="reader-row">
              <span>{{ t('字体','Font') }}</span>
              <div>
                <button :aria-pressed="!serif" @click="serif=false;update()">{{ t('黑体','Sans') }}</button>
                <button :aria-pressed="serif" @click="serif=true;update()">{{ t('宋体','Serif') }}</button>
              </div>
            </div>
            <div class="reader-row">
              <span>{{ t('行距','Spacing') }}</span>
              <div>
                <button :aria-pressed="!loose" @click="loose=false;update()">{{ t('标准','Normal') }}</button>
                <button :aria-pressed="loose" @click="loose=true;update()">{{ t('宽松','Loose') }}</button>
              </div>
            </div>
            <div class="reader-links">
              <button v-if="hasGuide" @click="textPanel?.close();showGuide()">{{ t('本节目录','Sections') }}</button>
              <button @click="showNotes">{{ t('书签与笔记','Bookmarks and notes') }}</button>
              <button @click="printChapter">{{ split ? t('打印主栏','Print primary column') : t('打印本页','Print page') }}</button>
              <a v-if="exportUrl" :href="exportUrl" download>{{ t('下载本页 Markdown','Download Markdown') }}</a>
            </div>
          </div>
        </dialog>
      </template>
    </template>
  </Teek.Layout>
</template>
