import { computed, inject, provide, ref, watchPostEffect, type InjectionKey, type Ref } from 'vue'
import { dataSymbol, useData } from 'vitepress'
import settings from '../book-settings.json'
import words from '../book-ui.json'

type Index = Record<string, string>
const text = words as { titles?:Index, labels?:Index, groups?:Index, zhTitles?:Index, zhGroups?:Index, author?:string, shortTitle?:string }
const key: InjectionKey<Ref<string>> = Symbol('book language')
export const firstLanguage = /^en\b/i.test(settings.lang) ? 'en' : 'zh'
export const languageKey = settings.slug + ':language'
export const spoken = (zh:string,en:string) => typeof document !== 'undefined' && document.documentElement.lang.startsWith('en') ? en : zh
const escape = (s:string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
function route(path:string) {
  return ('/' + path.replace(/^\/+/, '')).replace(/\/index\.(?:md|html)$/, '/').replace(/\.(?:md|html)$/, '')
}

export function useBookUI(local?:Ref<string>) {
  const language = local || inject(key, () => ref(firstLanguage), true)
  const english = computed(() => language.value === 'en')
  const tr = (zh:string,en:string) => english.value ? en : zh
  const label = (s:string) => (english.value && Object.hasOwn(text.labels || {},s)) ? text.labels![s] : s
  const titleFor = (path:string, fallback:string) =>
    (english.value ? text.titles : text.zhTitles)?.[route(path)] || fallback
  const groupFor = (path:string,fallback:string) =>
    (english.value ? text.groups : text.zhGroups)?.[route(path)] || label(fallback)
  const book = computed(() => label(settings.fullTitle))
  const author = computed(() => english.value && text.author || settings.author)
  function choose(value:string) {
    if (['zh','en','bi'].includes(value)) window.dispatchEvent(new CustomEvent('book-language',{detail:value}))
  }
  return { english, tr, label, titleFor, groupFor, language, book, author, choose }
}

// Use the same Vue state for native VitePress controls and reader components.
// Keep the original links, page IDs and content pairings intact across a change.
export function provideBookUI(language:Ref<string>) {
  const data = useData()
  provide(key, language)
  const english = computed(() => language.value === 'en')
  const short = computed(()=>english.value && text.shortTitle || settings.title)
  type Menu = { text:string, link?:string, items?:Menu[] }
  function entries(rows:Menu[], nav=false):Menu[] {
    return rows.map(item => {
      const k = item.link || item.items?.[0]?.link || ''
      const en = english.value
      const trans = (item.items && (en ? text.groups : text.zhGroups)?.[k]) || (en ? text.titles : text.zhTitles)?.[k]
      const label = en && Object.hasOwn(text.labels||{},item.text) && text.labels![item.text]
      const target = (nav ? label : trans || label)
      const compact = nav && ({'Instructor’s Manual':'Manual','Lecture Notes':'Notes','Supplementary Materials':'Extras'} as Index)[target || '']
      const display = compact ? `<span class="series-title">${escape(target as string)}</span><span class="series-short" aria-hidden="true">${compact}</span>` : target ? escape(target) : item.text
      return {...item, text:display, ...(item.items ? {items:entries(item.items,nav)} : {})}
    })
  }
  const theme = computed(()=>{
    const source = data.theme.value
    const original = source.sidebar
    const sidebar = !original ? original : Array.isArray(original) ? entries(original)
      : Object.fromEntries(Object.entries(original).map(([k,list])=>[k, Array.isArray(list) ? entries(list) : list]))
    if (!english.value) return {...source,sidebar}
    return { ...source, sidebar, nav:entries(source.nav || [],true), siteTitle:escape(short.value),
      docFooter:{prev:'Previous page',next:'Next page'},
      sidebarMenuLabel:'Contents', returnToTopLabel:'Top',
      darkModeSwitchLabel:'Appearance', lightModeSwitchTitle:'Switch to light mode', darkModeSwitchTitle:'Switch to dark mode',
      skipToContentLabel:'Skip to content', langMenuLabel:'Language' }
  })
  const lang = computed(()=>english.value ? 'en' : 'zh-CN')
  const site = computed(()=>({...data.site.value,title:short.value,lang:lang.value,themeConfig:theme.value}))
  provide(dataSymbol,{ ...data, site, lang, theme })
  watchPostEffect(()=>{
    const page = data.page.value
    const home = page.relativePath === 'index.md'
    const display = (english.value ? text.titles : text.zhTitles)?.[route(page.relativePath || '')]
    if (typeof document === 'undefined') return
    const full = english.value && text.labels?.[settings.fullTitle] || settings.fullTitle
    const name = page.isNotFound ? '404' : home ? full : display || page.title || full
    document.title = name === short.value || home ? name : name+' | '+short.value
    document.documentElement.lang = lang.value
  })
}
