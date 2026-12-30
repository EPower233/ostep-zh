<script lang="ts" setup>
import { provideBookUI, useBookUI, firstLanguage, languageKey as langKey } from './book-ui'
import Teek from 'vitepress-theme-teek'
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef } from 'vue'
import { onContentUpdated, useData, withBase } from 'vitepress'
import BookSearch from '../search/BookSearch.vue'
import LanguageSwitch from './LanguageSwitch.vue'
import { syncSharedPlates } from './shared-plates'
import { syncFigureAlt } from './paired-figure'
import { bindListings } from './listings'
import { saveLine } from './reflow'
import NoteField from './NoteField.vue'
import settings from '../book-settings.json'
import BookGuide from './BookGuide.vue'
import ReadingOptions from './ReadingOptions.vue'
import AnswerPreview from './AnswerPreview.vue'
import MarkBackup from './MarkBackup.vue'
import PlateViewer from './PlateViewer.vue'
import MathViewer from './MathViewer.vue'
import { mountReader } from './stream'
import { markId, shelfTools, useReadingMarks, type ReadingMark } from './reading-marks'

type Entry = [number,string,string]
const Layout = Teek.Layout
const { page } = useData()
const inBook = computed(() => !page.value.isNotFound && !!page.value.relativePath && page.value.relativePath!=='index.md')
const entries = shallowRef<Entry[]>([])
const current = ref('')
const quiz = shallowRef<Array<[string,string,string,string?]>>([])
const question = ref('')
const hasGuide = computed(()=>!!(entries.value.length || quiz.value.length))
let visibleQuiz: HTMLElement[] = []
const answerPreview=ref<InstanceType<typeof AnswerPreview>>()
const panel = ref<HTMLDialogElement>()
const guide = ref<InstanceType<typeof BookGuide>>()
const textPanel = ref<HTMLDialogElement>()
const marksPanel = ref<HTMLDialogElement>()
const { last, marks, temporary, visit, clear, attach, snapshot, toggle, saveNote, importMarks } = useReadingMarks(() => marksPanel.value?.close())
const paragraph = shallowRef<ReadingMark>()
const section = shallowRef<ReadingMark>()
const marked = (mark: ReadingMark) => marks.value.some(m => markId(m) === markId(mark))
function closeReadingPanels() {
  panel.value?.close()
  textPanel.value?.close()
  marksPanel.value?.close()
}
function openPanel(bookmarks = false, event?: Event) {
  if (!textPanel.value?.open) {
    paragraph.value = snapshot(false)
    section.value = snapshot(true)
  }
  if (bookmarks) textPanel.value?.close()
  const active = bookmarks ? marksPanel.value : textPanel.value
  if (!active) return
  // mousedown.prevent preserves a text selection until snapshot() reads it.
  // Then give the native dialog an actual trigger to restore on dismissal.
  if (event?.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  active.showModal()
  active.scrollTop = 0
  active.querySelector<HTMLElement>('.panel-body')?.scrollTo(0, 0)
}
provide(shelfTools, { last, marks, visit, clear, open: (event?: Event) => openPanel(true, event) })
const localNav = shallowRef<HTMLElement | null>(null)
const narrow = ref(false)
const offline = ref(false)
const remaining = ref(0)
const loading = ref(false)
const failed = ref(false)
const printLink = computed(() => inBook.value && import.meta.env.PROD
  ? withBase('/print/' + page.value.relativePath.replace(/\.md$/, '.html')) : '')
function readAll() {
  window.dispatchEvent(new Event('book:all'))
}
function windowSize() {
  narrow.value = window.matchMedia('(max-width: 959px)').matches
  track()
}
function reload() {
  window.location.reload()
}
function network() {
  const retry = offline.value && navigator.onLine && page.value.isNotFound
  offline.value = !navigator.onLine
  if (retry) reload()
}
let root: HTMLElement | null = null
let headings: HTMLElement[] = []
let cleanup: (() => void) | undefined
let frame = 0

const parallel=ref(false)
const downloads=shallowRef<{lang:string,url:string}[]>([])
const language=ref<string>(firstLanguage)
provideBookUI(language)
const { tr, titleFor, english }=useBookUI(language)
const languageFromShelf = (e:Event) => setLanguage((e as CustomEvent).detail)
const downloadLanguage = (v:string) => v==='原文' ? tr(v,'Original') : v==='英文' ? tr(v,'English') : tr(v,'Chinese')
let mountedPath:string|undefined
function setLanguage(value:string, keep=true) {
  if (!['zh','en','bi'].includes(value)) return
  const restore=keep && root ? saveLine() : undefined
  language.value=value
  document.documentElement.dataset.bookLanguage=value
  document.documentElement.lang=english.value ? 'en' : 'zh-CN'
  if (keep) try { localStorage.setItem(langKey,value) } catch {}
  const raw:Entry[]=JSON.parse(root?.dataset.outline||'[]')
  const alt=!!root && ((root.dataset.lang==='en') !== (value==='en'))
  entries.value=raw.filter(([,id])=>root?.dataset.lang==='bi'
    ? id.startsWith('en-')===(value==='en') : id.startsWith('pair-')===alt)
  if (!entries.value.length && raw.length) entries.value=raw.filter(([,id])=>!id.startsWith('pair-'))
  window.dispatchEvent(new Event('book-ui-change'))
  restore?.()
  refreshHeadings()
  if (keep) window.dispatchEvent(new Event('resize'))
}
function selectedLanguage(lang:'zh'|'en') {
  if (language.value!=='bi') setLanguage(lang)
}
function refreshHeadings() {
  const anchorText=tr('本段链接','Link to this section')
  for(const a of root?.querySelectorAll('a.header-anchor') || []) {
    if (a.getAttribute('aria-label')!==anchorText) a.setAttribute('aria-label',anchorText)
  }
  syncFigureAlt(root,language.value)
  syncSharedPlates(root,language.value)
  answerPreview.value?.refresh(root)
  visibleQuiz=quiz.value.map(q=>document.getElementById(q[0])).filter((el):el is HTMLElement=>!!el&&!!root?.contains(el))
  headings = Array.from(root?.querySelectorAll<HTMLElement>('h2[id],h3[id]') || []).filter(h=>h.getClientRects().length>0)
  track()
}
function track() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    // When the final destination cannot reach the reading line, honour the
    // visible target. Otherwise a shortcut for the previous exercise can win.
    const atEnd = (window.scrollY > 0 || !!location.hash) &&
      window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3
    let anchor: HTMLElement | null = null
    if (location.hash && (atEnd || visibleQuiz.length)) {
      try { anchor = document.getElementById(decodeURIComponent(location.hash.slice(1))) } catch {}
    }
    const spot = (n:HTMLElement) => (n.getClientRects().length ? n : n.closest('.book-row') || n).getBoundingClientRect()
    // The last heading above the reading line. No per-equation scroll handlers.
    if (visibleQuiz.length) {
      let lo=0, hi=visibleQuiz.length
      while(lo<hi){
        const mid=(lo+hi)>>>1
        const candidate=visibleQuiz[mid]
        if(spot(candidate).top<178) lo=mid+1
        else hi=mid
      }
      let nearest=visibleQuiz[lo-1]
      const linked=anchor && visibleQuiz.includes(anchor) ? anchor : null
      const near=linked && spot(linked)
      if (linked && near && near.top >= 44 && near.top < (atEnd ? window.innerHeight : 178)) {
        nearest=linked
      } else if (atEnd) {
        const tail=visibleQuiz.at(-1)!
        if (spot(tail).top < window.innerHeight) nearest=tail
      }
      question.value=nearest?.id||''
    }
    const items = headings
    if (!root || !items.length || !root.isConnected) return
    // The last answer may be shorter than the viewport. A link to it can
    // reach the end of the page before its heading reaches the reading line.
    if (atEnd) {
      const heading = anchor?.matches('h2,h3') ? anchor : anchor?.closest('.book-anchor')?.nextElementSibling
      if (heading?.matches('h2[id],h3[id]') && heading.getBoundingClientRect().top > 60) {
        current.value = heading.id
      } else {
        current.value = items[items.length - 1].id
      }
      return
    }
    let left = 0, right = items.length
    while (left < right) {
      const mid = (left + right) >> 1
      const el = items[mid]
      if (el.getBoundingClientRect().top < 152) left = mid + 1
      else right = mid
    }
    current.value = items[Math.max(0, left - 1)].id
  })
}
async function mount() {
  await nextTick()
  localNav.value = document.querySelector<HTMLElement>('.VPLocalNav .container')
  const article = document.querySelector<HTMLElement>('.vp-doc .reading-text')
  if (article === root && mountedPath === page.value.relativePath) return
  mountedPath=page.value.relativePath
  closeReadingPanels()
  cleanup?.()
  root = article
  downloads.value=[]
  if (root && settings.downloads) {
    const path=page.value.relativePath
    const mainLang=root.dataset.lang==='und'?'原文':root.dataset.lang==='en'?'英文':'中文'
    const doc=(file:string)=>({lang:file===path?mainLang:(mainLang==='英文'?'中文':'英文'),url:withBase('/manuscript/'+file)})
    if (settings.type==='blocks') {
      const name=path.split('/').pop()
      downloads.value=[{lang:'中文',url:withBase('/书库/文稿/zh/'+name)},{lang:'英文',url:withBase('/书库/文稿/en/'+name)}]
    } else {
      const pair=root.dataset.pair
      const approved=(settings as {markdownDownloads?:string[]}).markdownDownloads
      const files=[path,...(pair?[pair]:[])].filter(file=>Array.isArray(approved) && approved.includes(file))
      downloads.value=files.map(doc).sort((a,b)=>a.lang==='中文'?-1:1)
    }
  }
  question.value=''
  quiz.value=JSON.parse(root?.dataset.quiz||'[]')
  parallel.value=root?.dataset.parallel==='1'
  let value = root?.dataset.lang === 'en' ? 'en' : firstLanguage
  // Keep the preferred UI on original-only pages too. Their text remains visible.
  try {
    const saved=localStorage.getItem(langKey)
    if (saved && ['en','zh','bi'].includes(saved)) value=saved
  } catch {
    if (language.value!==firstLanguage) value=language.value
  }
  setLanguage(value,false)
  current.value = ''
  headings = []
  remaining.value = 0
  loading.value = failed.value = false
  if (!root) return
  const stream = mountReader(root, refreshHeadings, (count, busy, error) => {
    remaining.value = count
    loading.value = busy
    failed.value = error
  })
  const detachMarks = attach(root, stream, page.value.title, JSON.parse(root.dataset.outline||'[]'))
  const detachCode = bindListings(root)
  cleanup = ()=>{detachMarks();detachCode()}
  refreshHeadings()
}
function openGuide(event: Event) {
  guide.value?.prepare()
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true })
  panel.value?.showModal()
  nextTick(() => {
    if (panel.value) panel.value.scrollTop = 0
    const selected = panel.value?.querySelector<HTMLElement>('[aria-current="location"]')
    selected?.scrollIntoView({ block: 'nearest' })
  })
}
onContentUpdated(mount)
onMounted(() => {
  windowSize()
  network()
  mount()
  window.addEventListener('book-language', languageFromShelf)
  window.addEventListener('scroll', track, { passive: true })
  window.addEventListener('resize', windowSize)
  window.addEventListener('offline', network)
  window.addEventListener('online', network)
  window.addEventListener('hashchange', track)
})
onBeforeUnmount(() => {
  cleanup?.()
  cancelAnimationFrame(frame)
  window.removeEventListener('book-language', languageFromShelf)
  window.removeEventListener('scroll', track)
  window.removeEventListener('resize', windowSize)
  window.removeEventListener('offline', network)
  window.removeEventListener('online', network)
  window.removeEventListener('hashchange', track)
})
</script>

<template>
  <Layout>
    <template #teek-footer-info></template>
    <template #not-found>
      <main class="book-unavailable">
        <h1>{{ offline ? tr('网络已断开','You are offline') : tr('暂时无法打开这一页','Page unavailable') }}</h1>
        <p>{{ offline ? tr('网络恢复后会重新载入当前页面。','This page will reload when you reconnect.') : tr('请检查链接，或从全书目录重新进入。','Check the link or open the table of contents.') }}</p>
        <button type="button" @click="reload">{{ tr('重新载入','Reload') }}</button>
        <a :href="withBase('/')">{{ tr('全书目录','Contents') }}</a>
      </main>
    </template>
    <template #nav-bar-content-before><BookSearch @opening="closeReadingPanels" @choose="selectedLanguage" /></template>
    <template #nav-bar-content-after>
      <LanguageSwitch v-if="(inBook ? parallel : !page.isNotFound && settings.type==='blocks') && !narrow" :active="language" @choose="setLanguage"/>
      <Teleport v-if="inBook" :to="localNav || 'body'" :disabled="!narrow || !localNav">
        <button type="button" class="book-mark-toggle" :title="tr('书签','Bookmarks')" :aria-label="tr('书签','Bookmarks')" aria-haspopup="dialog"
          @mousedown.prevent @click="openPanel(true, $event)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round">
            <path d="M6 3.8a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V21l-6-4.5L6 21z" />
          </svg>
        </button>
        <button type="button" class="book-type-toggle" :title="tr('阅读设置','Reading settings')" :aria-label="tr('阅读设置','Reading settings')" aria-haspopup="dialog"
          @mousedown.prevent @click="openPanel(false, $event)">Aa</button>
      </Teleport>
    </template>
    <template #aside-top>
      <BookGuide v-if="hasGuide" :entries="entries" :current="current" :quiz="quiz" :question="question" />
    </template>
    <template #layout-bottom>
      <AnswerPreview ref="answerPreview" />
      <PlateViewer />
      <MathViewer />
      <Teleport v-if="localNav && hasGuide" :to="localNav">
        <button class="local-guide-toggle" aria-haspopup="dialog" @click="openGuide">
          {{ tr('本节目录','Outline') }}
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="m3 6 5 5 5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </Teleport>
      <dialog ref="panel" class="reading-panel" :aria-label="tr('本节目录','On this page')" @click.self="panel?.close()">
        <div class="panel-top">
          <strong>{{ tr('本节目录','On this page') }}</strong>
          <button :aria-label="tr('关闭','Close')" @click="panel?.close()" autofocus>×</button>
        </div>
        <div class="panel-body">
          <BookGuide v-if="hasGuide" ref="guide" :entries="entries" :current="current" :quiz="quiz" :question="question" mobile @choose="panel?.close()" />
        </div>
      </dialog>
      <dialog ref="marksPanel" class="reading-panel book-marks" :aria-label="tr('书签','Bookmarks')" @click.self="marksPanel?.close()">
        <div class="panel-top">
          <strong>{{ tr('书签与笔记','Bookmarks and notes') }}</strong>
          <button :aria-label="tr('关闭','Close')" @click="marksPanel?.close()" autofocus>×</button>
        </div>
        <div class="panel-body reader-marks">
          <template v-if="inBook">
            <div v-if="paragraph && section" class="mark-choices">
              <p>{{ paragraph.label }}</p>
              <button :aria-pressed="marked(paragraph)" @click="toggle(paragraph)">
                {{ marked(paragraph) ? tr('移除段落书签','Remove paragraph bookmark') : tr('标记此段','Bookmark paragraph') }}
              </button>
              <button :aria-pressed="marked(section)" :title="section.label" @click="toggle(section)">
                {{ marked(section) ? tr('移除小节书签','Remove section bookmark') : tr('标记小节','Bookmark section') }}
              </button>
            </div>
            <p v-else>{{ tr('本段还未载入，请稍后重试。','This paragraph is still loading. Please try again.') }}</p>
          </template>
          <MarkBackup :marks="marks" :apply="importMarks" />
          <ul v-if="marks.length">
            <li v-for="mark in marks" :key="markId(mark)">
              <button class="mark-target" @click="visit(mark)">
                <strong>{{ titleFor(mark.page,mark.title) }}</strong>
                <span>{{ mark.label }}</span>
              </button>
              <button class="remove-mark" :aria-label="tr('移除书签 ','Remove bookmark ') + mark.label" @click="toggle(mark)">×</button>
              <NoteField :mark="mark" :save="saveNote" />
            </li>
          </ul>
          <p v-else>{{ tr('暂无书签。可以先选中文字，再打开书签。没有选中文字时，会标记屏幕上方的段落。','No bookmarks yet. Select text before opening this panel, or bookmark the paragraph near the top of the screen.') }}</p>
          <div class="mark-privacy">
            <span role="status">{{ temporary ? tr('浏览器无法保存更改，仅本次有效。','Changes will only last for this session.') : tr('进度和书签仅保存在此浏览器。','Progress and bookmarks stay in this browser.') }}</span>
            <button v-if="last" @click="clear">{{ tr('清除进度','Clear progress') }}</button>
          </div>
        </div>
      </dialog>
      <dialog ref="textPanel" class="reading-panel book-type" :aria-label="tr('阅读设置','Reading settings')" @click.self="textPanel?.close()">
        <div class="panel-top">
          <strong>{{ tr('阅读设置','Reading settings') }}</strong>
          <button :aria-label="tr('关闭','Close')" @click="textPanel?.close()" autofocus>×</button>
        </div>
        <div class="panel-body">
          <ReadingOptions>
            <template #language v-if="parallel">
              <div class="book-row">
                <span>{{ tr('正文语言','Language') }}</span>
                <LanguageSwitch compact :active="language" @choose="setLanguage" />
              </div>
            </template>
            <template #shortcuts>
              <button @click="openPanel(true)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
                  <path d="M6 3.8a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V21l-6-4.5L6 21z" />
                </svg>{{ tr('书签与笔记','Bookmarks and notes') }}
              </button>
              <button v-if="paragraph" :aria-pressed="marked(paragraph)" @click="toggle(paragraph)">
                {{ marked(paragraph) ? tr('移除段落书签','Remove paragraph bookmark') : tr('标记当前段落','Bookmark this paragraph') }}
              </button>
            </template>
            <button v-if="printLink && remaining" :disabled="loading" @click="readAll">
              {{ loading ? tr('正在载入…','Loading…') : failed ? tr('重试载入全文','Retry loading section') : tr('载入本节全文','Load entire section') }}
            </button>
            <a v-if="printLink" :href="printLink+'?lang='+language" target="_blank" rel="noopener">{{ tr('单页与打印版 ↗','Print view ↗') }}</a>
            <a v-if="settings.type==='blocks'" :href="withBase('/proof/index.html')+'?lang='+language" target="_blank" rel="noopener">{{ tr('版本与校对说明 ↗','Edition notes ↗') }}</a>
          </ReadingOptions>
          <div class="edition-download" v-if="downloads.length"><span>{{ tr('导出本节 Markdown','Download Markdown') }}</span>
            <a v-for="item in downloads" :key="item.lang" :href="item.url" download>{{ downloadLanguage(item.lang) }}</a>
          </div>
        </div>
      </dialog>
    </template>
  </Layout>
</template>

<style>
.book-unavailable { padding: max(15vh,120px) 20px; text-align: center }
.book-unavailable h1 { font-size: 24px; font-weight: 600; line-height: 1.5 }
.book-unavailable p { color: var(--vp-c-text-2); margin: 1em auto }
.book-unavailable :is(button,a) { display: inline-block; margin: 0 .5em; color: var(--vp-c-brand-1) }
.book-type-toggle, .book-mark-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font: 600 19px/1.2 Georgia, serif;
  color: var(--vp-c-text-2);
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 6px;
}
:is(.book-type-toggle,.book-mark-toggle):hover { background: var(--vp-c-bg-soft); color: var(--vp-c-brand-1) }
:is(.book-type-toggle,.book-mark-toggle):focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: -2px }
@media (min-width:768px) {
  .VPNav .VPNavBar :is(.VPNavBarExtra,.VPNavBarSocialLinks) { margin-right: 0 }
}
.local-guide-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  order: 1;
  gap: 4px;
  height: 46px;
  padding: 0 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--vp-c-text-2);
}
.VPLocalNav .VPLocalNavOutlineDropdown { order: 3 }
@media (min-width:960px) {
  /* The title knows about the sidebar on the server. The navbar gets
     has-sidebar only on mount, when its 32px wrapper padding goes away. */
  .VPNavBar:not(.has-sidebar) .container > .title:has(> .VPNavBarTitle.has-sidebar) {
    flex: 0 0 calc(var(--vp-sidebar-width) - 32px);
  }
}
@media (min-width:960px) and (max-width:1279px) {
  /* Reserve the outline row before its client-side button is teleported.
     Sections without headings keep their single-row header. */
  .Layout:has(.reading-text[data-outline^="[["]) .VPLocalNav.empty { display: block }
  .Layout .VPLocalNav.empty:not(:has(.local-guide-toggle)) { visibility: hidden }
  .Layout .VPLocalNav .local-guide-toggle { padding-left: 40px }
  html:has(.reading-text[data-outline^="[["]) { --book-offset: calc(var(--vp-nav-height) + 66px) }
}
@media (max-width:959px) {
  /* Until hydration the two buttons are still in the top bar. Don't let
     them occupy the future target of a volume link or the hamburger. */
  .Layout:has(.VPLocalNav .container) .VPNavBar :is(.book-type-toggle,.book-mark-toggle) { display: none }
  .book-type-toggle,.book-mark-toggle { order: 2; height: 44px; width: 38px }
  .VPLocalNav .local-guide-toggle { padding-inline: 6px }
}
html:has(.reading-panel[open]) { overflow: hidden }
.reading-panel {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
  padding: 0;
  border: 1px solid var(--vp-c-divider);
  width: min(390px, calc(100vw - 28px));
  max-height: min(84dvh, 760px);
  position: fixed;
  inset: 0;
  margin: auto;
  border-radius: 14px;
  box-shadow: var(--vp-shadow-4);
  overscroll-behavior-y: contain;
}
.reading-panel::backdrop { background: rgba(8,11,23,.48) }
.reading-panel .panel-top {
  position: sticky;
  inset-block-start: 0;
  background: var(--vp-c-bg);
  border-bottom: 1px solid var(--vp-c-divider);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px 8px 20px;
  font-size: 16px;
  z-index: 1;
}
.reading-panel .panel-top button { font-size: 25px; width: 38px; height: 38px }
.reading-panel:is(.book-marks,.book-type) {
  width: min(440px, calc(100vw - 28px));
  max-height: min(92dvh, 880px);
}
.reading-panel:is(.book-marks,.book-type)::backdrop { background: rgba(8,11,23,.42); backdrop-filter: blur(3px) }
.reading-panel:is(.book-marks,.book-type) .panel-top { font-size: 15px; padding: 12px 14px 12px 20px }
@media (max-width:359px) {
  .VPLocalNav :is(.book-type-toggle,.book-mark-toggle) { width: 34px }
  .VPLocalNav .container .local-guide-toggle { padding-inline: 3px }
}
.reading-panel .panel-top button { color: var(--vp-c-text-2); border-radius: 6px }
.reading-panel .panel-top button:hover { color: var(--vp-c-text-1); background: var(--vp-c-bg-soft) }
.reading-panel :is(a,button):focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 1px }
.reader-marks { font-size: 14px; color: var(--vp-c-text-2); line-height: 1.65; overflow-wrap: anywhere }
.reader-marks button { min-height: 40px; color: var(--vp-c-brand-1) }
.reader-marks button:hover { text-decoration: underline; text-underline-offset: .2em }
.reader-marks .mark-choices { margin-bottom: 12px }
.reader-marks .mark-choices p { margin-bottom: 8px; color: var(--vp-c-text-1) }
.reader-marks .mark-choices button { padding-inline: 9px; border-radius: 6px; border: 1px solid var(--vp-c-divider) }
.reader-marks .mark-choices button + button { margin-left: 8px }
.reader-marks li, .mark-privacy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  border-top: 1px solid var(--vp-c-divider);
}
.reader-marks .mark-target { text-align: left; padding-block: 10px; min-width: 0; flex: 1 1 0 }
.reader-marks .note-field { min-width: 0; overflow-wrap: anywhere }
.reader-marks .mark-target span { display: block; font-size: 13px; color: var(--vp-c-text-2) }
.reader-marks .remove-mark { flex: none; width: 40px; font-size: 20px; color: var(--vp-c-text-2) }
.reader-marks .mark-privacy { margin-top: 10px; font-size: 12px; padding-top: 10px; flex-wrap: wrap }
.reader-marks .mark-privacy button { font-size: 13px }
.reading-panel .panel-body { padding: 18px 20px 22px }
.book-type .panel-body { padding: 18px 22px 20px; font-size: 14px; line-height: 1.57 }
.book-type :is(.book-actions,.reader-links) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--vp-c-divider);
  margin-top: 14px;
  padding-top: 17px;
  color: var(--vp-c-brand-1);
  gap: 10px;
  line-height: 1.6;
}
.book-type .reader-links button { display: inline-flex; align-items: center; gap: 6px; min-height: 24px }
.book-type .reader-links button:hover { text-decoration: underline; text-underline-offset: .2em }
.book-type .book-actions a:only-child { margin-inline-start: auto }
@media (max-width:420px) {
  .book-type .panel-body { padding-inline: 16px; font-size: 13px }
  .book-type :is(.reader-links,.book-actions) { margin-top: 10px; padding-top: 10px }
}
.book-actions button:disabled { color: var(--vp-c-text-2); cursor: progress }
.book-actions button:hover, .book-actions a:hover { text-decoration: underline; text-underline-offset: .24em }
</style>
