<script setup lang="ts">
import { withBase } from 'vitepress'
import { computed, inject, watch, ref } from 'vue'
import { shelfTools } from './reading-marks'
import settings from '../book-settings.json'
import { useBookUI } from './book-ui'
import LanguageSwitch from './LanguageSwitch.vue'
import lists from './contents.json'

const { last, marks, open, visit, clear } = inject(shelfTools)!
const { book, author, tr, titleFor, label, groupFor, english, language, choose: switchMode }=useBookUI()
const count = (n:number) => tr(n+' 节', n+(n===1?' section':' sections'))
const chapter = (c:typeof lists[number]['chapters'][number]) => groupFor(c.items[0].link,c.name)
const active = ref(0)
const contents = computed(() => lists[active.value])
const href = (path:string) => withBase(path.endsWith('/') ? path : path+'.html')
const begin = computed(() => {
  const chapters = contents.value.chapters
  const direct = /^(?:第\s*\d+\s*章|Chapter\s+\d+\b|\d+[.\s])/i
  const entry = chapters.find(c=>direct.test(c.name))?.items[0]
    || chapters.flatMap(c=>c.items).find(i=>direct.test(i.text))
    || chapters.find(c=>!/^(?:书前材料|前置材料|书前部分|Front Matter|导读|Introduction|Contents|目录)$/i.test(c.name))?.items[0]
    || chapters.flatMap(c=>c.items).find(i=>!/^\/(?:(?:zh|en)\/|contents)?$/i.test(i.link) && !/^(目录|Contents|Table of Contents)$/i.test(i.text))
    || chapters[0].items[0]
  return href(entry.link)
})
const total = computed(() => contents.value.chapters.reduce((n,c)=>n+c.items.length,0))
function choose(i:number) {
  active.value=i
  if (['zh','en'].includes(contents.value.key)) {
    switchMode(contents.value.key)
  }
}
watch(english, en=>{
  const i=lists.findIndex(l=>l.key===(en?'en':'zh'))
  if (i>=0) active.value=i
},{immediate:true})
</script>

<template>
  <main class="shelf">
    <header>
      <div>
        <h1>{{ book }}</h1>
        <p class="original" v-if="!english && settings.subtitle && settings.subtitle!==settings.fullTitle" lang="en">{{ settings.subtitle }}</p>
      </div>
      <p class="author">{{ author }}</p>
    </header>
    <div class="opening">
      <section class="front" :aria-label="tr('阅读入口','Reading options')">
        <a id="book-cover" class="cover" v-if="settings.cover" :href="begin" :aria-label="tr('开始阅读','Start reading')">
          <img :src="withBase(settings.cover)" :alt="book+tr(' 封面',' cover')" fetchpriority="high" />
        </a>
        <div class="access">
          <a :href="begin" class="begin">{{ tr('开始阅读','Start reading') }} <span aria-hidden="true">→</span></a>
          <button type="button" @click="open($event)">{{ tr('书签与笔记','Bookmarks and notes') }}<span v-if="marks.length"> ({{ marks.length }})</span></button>
        </div>
        <div class="resume" v-if="last">
          <button class="again" @click="visit(last)"><span>{{ tr('继续阅读','Resume reading') }}</span>{{ titleFor(last.page,last.title) }}<small>{{ last.label }}</small></button>
          <button @click="clear" class="clear">{{ tr('清除进度','Clear progress') }}</button>
        </div>
      </section>
      <LanguageSwitch class="shelf-switch" compact v-if="settings.type==='blocks'" :active="language" @choose="switchMode" />
      <nav :aria-label="tr('全书目录','Table of contents')">
        <div class="toc-top">
          <h2>{{ tr('目录','Contents') }} <small>{{ count(total) }}</small></h2>
          <div v-if="lists.length>1" role="group" :aria-label="tr('选择目录','Choose contents')">
            <button v-for="(list,i) in lists" :key="list.key" @click="choose(i)" :aria-pressed="i===active">{{ list.key==='zh' ? '中文' : label(list.title) }}</button>
          </div>
        </div>
        <details v-for="c in contents.chapters" :key="contents.key+c.items[0].link">
          <summary>
            <span><em v-if="/^第\s*\d+\s*章\s*[·、]?\s*\S/.test(chapter(c))">{{chapter(c).match(/^第\s*\d+\s*章/)?.[0]}}</em>{{chapter(c).replace(/^第\s*\d+\s*章\s*[·、]?\s*/,'') || chapter(c)}}</span>
            <small>{{ count(c.items.length) }}</small>
          </summary>
          <ul>
            <li v-for="item in c.items" :key="item.link"><a :href="href(item.link)">{{ titleFor(item.link, item.text) }}</a></li>
          </ul>
        </details>
      </nav>
    </div>
    <footer>
      <a v-if="settings.shelf" :href="settings.shelf">{{ tr('全部书籍','All books') }}</a>
      <a v-if="settings.type==='blocks'" :href="withBase('/proof/index.html')+'?lang='+language">{{ tr('版本与校对说明','Edition notes') }}</a>
      <a v-if="settings.github" :href="settings.github" target="_blank" rel="noopener">GitHub ↗</a>
    </footer>
  </main>
</template>

<style scoped>
.shelf-switch { display:none }
footer { flex-wrap:wrap }
.shelf {
  --serif: Georgia, "Times New Roman", "Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", SimSun, serif;
  --accent: #8d432e;
  --rule: var(--vp-c-divider);
  max-width: 1180px;
  margin: 0 auto;
  padding: clamp(24px, 3vw, 40px) clamp(24px, 4vw, 48px) 0;
  color: var(--vp-c-text-1);
  line-height: 1.65;
}
.dark .shelf { --accent:#e6ae96 }
header,.toc-top,footer,.access,summary { display:flex; align-items:center; justify-content:space-between; gap:12px }
header { align-items:flex-end; padding-bottom:18px; border-bottom:3px double currentColor }
h1 { font:600 clamp(27px,3vw,42px)/1.26 var(--serif); text-wrap:balance }
.original { font:italic 1.26rem/1.45 var(--serif); color:var(--vp-c-text-2); margin-top:5px }
.author { font:1.08rem/1.6 var(--serif); text-align:right; text-wrap:balance; max-width:36% }
.opening { display:grid; grid-template-columns:minmax(212px, 28%) minmax(0,1fr); gap:clamp(36px,6vw,90px); margin:30px 0 38px }
.front { padding: 9px 0; align-self:start }
.cover { display:block; margin:0 auto 25px; max-width:238px }
.cover img { display:block; margin:auto; max-width:100%; max-height:390px; box-shadow:0 8px 24px #121b2c29,0 2px 4px #10142026 }
.access { justify-content:center; flex-wrap:wrap; gap:18px; font-size:14px }
button,a { color:var(--vp-c-brand-1); font-weight:500; text-underline-offset:.22em }
button:hover,a:hover { text-decoration:underline }
.begin { font-size:1.02rem; font-weight:600 }
.resume { margin:20px auto; padding-top:14px; border-top:1px solid var(--rule); max-width:248px; text-align:left }
.again { text-align:left; font-size:.96rem; color:var(--vp-c-text-1) }
.again span,.again small { display:block; font-size:.85rem }
.again span { color:var(--vp-c-brand-1); margin-bottom:.25em }
.clear { font-size:.8rem; margin-top:8px }
.toc-top { flex-wrap:wrap; padding:0 0 11px; border-bottom:1px solid currentColor }
.toc-top div { display:flex; gap:16px; flex-wrap:wrap; font-size:14px }
.toc-top button { color:var(--vp-c-text-2) }
.toc-top button[aria-pressed=true] { color:var(--vp-c-brand-1); font-weight:600; text-decoration:underline; text-underline-offset:6px }
h2 { font:600 1.42rem/1.4 var(--serif) }
small { font: .82rem/1.6 var(--vp-font-family-base); color:var(--vp-c-text-2) }
h2 small { margin-inline-start:.45em }
details { border-bottom:1px solid var(--rule) }
summary { cursor:pointer; padding:14px 0; font:600 1.1rem/1.5 var(--serif); text-wrap:pretty; list-style:none }
summary::-webkit-details-marker { display:none }
summary small { white-space:nowrap; margin-left:auto }
summary::after { content:''; display:block; width:7px; height:7px; border:solid var(--vp-c-text-2); border-width:0 1.4px 1.4px 0; transform:rotate(45deg); margin:-4px 5px 0 0; flex:none }
summary em { font-style:normal; color:var(--accent); padding-right:1.1em; font-size:.94em; white-space:nowrap }
details[open] summary::after { transform:rotate(225deg); margin-top:4px }
summary:hover { color:var(--vp-c-brand-1) }
ul { padding:0 0 15px 1.1em; font-size:.95rem }
li a { display:inline-block; padding:5px 0 }
footer { padding:19px 0 24px; font-size:.89rem; border-top:1px solid currentColor }
@media(max-width:959px) {
  .shelf-switch { display:inline-flex; margin:0 auto 16px; grid-column:1/-1 }
  .opening:has(.shelf-switch) { row-gap:12px }
  .opening .shelf-switch { grid-row:1 }
}
@media(max-width:720px) {
  .shelf { padding-inline:20px }
  header { display:block }
  .author { max-width:100%; text-align:left; margin-top:.6em; font-size:.96rem }
  .original { font-size:1.03rem }
  .opening { display:block; margin-top:18px }
  .front { display:grid; grid-template-columns: minmax(86px,28%) 1fr; column-gap:22px; align-items:center; margin-bottom:18px }
  .cover { grid-row:span 2; margin:0 }
  .access { justify-content:flex-start; gap:9px 14px; text-align:left }
  .resume { margin:8px 0 0; padding-top:6px }
  .again small { display:none }
  summary { font-size:1rem }
  summary em { padding-right:.6em }
}
</style>