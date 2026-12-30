import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { syncListingLanguage } from './code-listings.mjs'
import { syncSharedPlates } from './theme/shared-plates-runtime.mjs'
import { localizeIndexes } from './indexes-print.mjs'

const escape = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const literal = value => JSON.stringify(value).replaceAll('<','\\u003c')
const route = path => '/' + path.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
const pair = (zh, en) => '<span lang="zh-CN" class="paper-zh">' + escape(zh) +
  '</span><span lang="en" class="paper-en">' + escape(en) + '</span>'

// Embedded in the document head. Without scripts, keep the complete bilingual
// text, working links and the primary title. Never require storage or a fetch.
function mountPaper(key, initial, titles, syncCode, syncPlates) {
  const root = document.documentElement
  const valid = value => ['zh','en','bi'].includes(value)
  const requested = new URLSearchParams(location.search).get('lang')
  let saved
  try { saved = localStorage.getItem(key) } catch {}
  function apply(lang) {
    root.dataset.bookLanguage = lang
    root.lang = lang === 'en' ? 'en' : 'zh-CN'
    document.title = titles[lang === 'en' ? 'en' : 'zh']
  }
  apply(valid(requested) ? requested : valid(saved) ? saved : initial)
  document.addEventListener('DOMContentLoaded', () => {
    const controls = document.querySelector('.book-print > header .edition-language')
    const content = document.querySelector('.reading-text')
    function refresh() {
      const lang = root.dataset.bookLanguage
      const english = lang === 'en'
      controls.setAttribute('aria-label', english ? 'Language' : '语言')
      for (const button of controls.querySelectorAll('button'))
        button.setAttribute('aria-pressed', String(lang === button.value))
      for (const image of content.querySelectorAll('img[data-alt-zh][data-alt-en]')) {
        const {altZh, altEn} = image.dataset
        image.alt = english ? altEn : lang === 'zh' || altZh === altEn ? altZh : [altZh,altEn].filter(Boolean).join(' / ')
        image.lang = root.lang
      }
      for (const link of content.querySelectorAll('a.header-anchor'))
        link.setAttribute('aria-label', english ? 'Link to this section' : '本段链接')
      // Carry the choice through the standalone indexes even when storage
      // is unavailable. Leave the reader's routes and all fragments intact.
      if (!content.hasAttribute('data-reading')) {
        for (const link of document.querySelectorAll('a[href*="/proof/"],a[href*="/print/"]')) {
          const url = new URL(link.href)
          if (url.origin !== location.origin) continue
          url.searchParams.set('lang',lang)
          link.href = url.href
        }
      }
      syncCode?.(content, lang)
      syncPlates?.(content, lang)
    }
    refresh()
    controls.hidden = false
    controls.addEventListener('click', event => {
      const lang = event.target.closest('button')?.value
      if (!valid(lang)) return
      apply(lang)
      refresh()
      try { localStorage.setItem(key,lang) } catch {}
      try {
        const url = new URL(location.href)
        url.searchParams.set('lang',lang)
        history.replaceState(history.state,'',url)
      } catch {}
    })
    // A bookmark may point to an anchor in the hidden translation.
    function locate() {
      if (!location.hash) return
      let id
      try { id = decodeURIComponent(location.hash.slice(1)) } catch { return }
      const target = document.getElementById(id)
      if (target && !target.getClientRects().length) target.closest('.book-row')?.scrollIntoView()
    }
    locate()
    addEventListener('hashchange',locate)
  })
}

const style = '<style>' +
  'html[lang="en"] .paper-zh,html:not([lang="en"]) .paper-en,.book-print .edition-language[hidden]{display:none}' +
  '.book-print>header{align-items:center;gap:10px 16px;flex-wrap:wrap}' +
  '@media screen{html[data-book-language="bi"] .book-print:has([data-parallel="1"])>:is(header,main){max-width:var(--parallel-measure,1180px)}}' +
  '@media print{html[data-book-language="bi"] .book-print .vp-doc .reading-text .book-twin{display:block}}' +
  '</style>'
const controls = '<div hidden class="edition-language" role="group" aria-label="语言">' +
  '<button type="button" value="zh">' + pair('中文','Chinese') + '</button>' +
  '<button type="button" value="en" lang="en">English</button>' +
  '<button type="button" value="bi">' + pair('中英对照','Bilingual') + '</button></div>'

export function printEdition(root, catalog, settings, base) {
  const uiFile = join(root,'.vitepress/book-ui.json')
  const {titles = {}, zhTitles = {}, labels = {}} = existsSync(uiFile) ? JSON.parse(readFileSync(uiFile,'utf8')) : {}
  const pages = new Map(catalog.pages.map(page => [page.path,page]))
  const bookEn = labels[catalog.title] || labels[settings.title] || catalog.subtitle || catalog.title
  function titleEn(page) {
    const other = pages.get(page.pair)
    return titles[route(page.path)] || page.enTitle || (page.lang === 'en' ? page.title :
      other?.title || labels[page.title] || page.title)
  }
  function head(zh, en, first = 'zh', withCode = false, withPlates = false) {
    const args = [literal(settings.slug + ':language'),literal(first),literal({zh,en})]
    if (withCode) args.push(syncListingLanguage.toString())
    if (withPlates) {
      if (!withCode) args.push('null')
      args.push(syncSharedPlates.toString())
    }
    return '<title>' + escape(first === 'en' ? en : zh) + '</title>' + style +
      '<script>(' + mountPaper.toString() + ')(' + args.join(',') + ')</script>'
  }
  function chapter(file, canonical, content) {
    const page = pages.get(file.replace(/\.html$/,'.md'))
    if (!page) throw Error('Missing print metadata for ' + file)
    const enFirst = page.lang === 'en'
    const zh = zhTitles[route(page.path)] || (enFirst ? pages.get(page.pair)?.title : null) || page.title
    return {
      language: enFirst ? 'en' : 'zh-CN',
      head: head(zh + ' | ' + catalog.title, titleEn(page) + ' | ' + bookEn,
        enFirst ? 'en' : 'zh', content.includes('data-listing-alt'), content.includes('data-shared-plate=')),
      header: '<header><a href="' + escape(canonical) + '">' + pair('返回阅读版','Back to reader') + '</a>' +
        controls + '<a href="' + escape(base) + '">' + pair('全书目录','Contents') + '</a></header>'
    }
  }
  function indexes(dist) {
    localizeIndexes(dist, catalog, {head, controls, pair, escape, titleEn, bookEn, labels})
  }
  return {chapter, indexes}
}
