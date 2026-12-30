import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { DefaultTheme, UserConfig } from 'vitepress'
import footnote from 'markdown-it-footnote'
import { katex } from '@mdit/plugin-katex'
import htmlTableInline from './html-table-inline.mts'
import readableTables from './readable-tables.mts'
import alertTitleInline from './alert-title-inline.mts'
import headingLinks from './heading-links.mts'
import figureLayout from './figure-layout.mts'
import mathReader from './math-reader.mts'
import { normalizeFloorPaths } from './math-svg.mjs'
import { alignedMath } from './display-flow.mjs'
import bookProse from './book-prose.mts'
import { bookRendering } from './reading-build.mjs'
import { safeTeekStorage } from './teek-storage.mjs'
import { readerPalette } from './teek-palette.mjs'
import settings from './book-settings.json'

const appearanceKey='epower:'+settings.slug+':appearance'
const base = process.env.PAGES_BASE_PATH || '/'
const root = fileURLToPath(new URL('..', import.meta.url))

export const common: UserConfig = {
  // Large solution volumes must not repeat the full route hash map and
  // several thousand sidebar records inside the HTML of every exercise.
  metaChunk: true,
  base,
  appearance: { storageKey: appearanceKey },
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: base + 'bookmark.svg' }]],
  lang: settings.lang || 'zh-CN',
  srcExclude: ['public/**', 'README.md', 'LICENSE.md', 'CONTRIBUTING.md', '**/node_modules/**'],
  router: { prefetchLinks: false },
  outDir: process.env.BOOK_OUT_DIR,
  title: settings.title,
  description: settings.fullTitle + ' · ' + settings.author,
  markdown: {
    math: false,
    lineNumbers: true,

    languageAlias: {
      fortran: 'fortran-fixed-form', hcl: 'verilog', riscv: 'asm',
    },
    config(md) {
      const macros = {
        '\\lcm': '\\operatorname{lcm}',
        '\\textasciicircum': '\\text{\\^{}}',
      }
      md.use(katex, {
        output: 'html',
        throwOnError: true,
        logger: () => 'ignore',
        transformer: mathReader,
        macros,
      })
      for (const name of ['math_inline', 'math_block']) {
        const renderMath = md.renderer.rules[name]
        if (!renderMath) continue
        md.renderer.rules[name] = (tokens, idx, opts, env, renderer) => {
          const raw = md.utils.escapeHtml(tokens[idx].content.trim())
          const original = renderMath(tokens, idx, opts, env, renderer)
          const html = name === 'math_block' ? alignedMath(tokens[idx].content.trim(), original, macros) : original
          return normalizeFloorPaths(html).replace(/^<([a-z]+) v-pre/i, (_, tag) => '<' + tag + ' v-pre data-tex="' + raw + '"')
        }
      }
      md.use(footnote)
      md.use(htmlTableInline)
      md.use(readableTables)
      md.use(alertTitleInline)
      md.use(figureLayout)
      md.use(bookProse)
      if (settings.readerTitleLinks) md.use(headingLinks, root)

      bookRendering(md, root, base)
      const origCodeInline = md.renderer.rules.code_inline
      md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
        const content = tokens[idx].content
        if (content.includes('{{') || content.includes('}}')) {
          tokens[idx].attrSet('v-pre', '')
        }
        if (/ {2}/.test(content)) {
          const existing = tokens[idx].attrGet('style')
          tokens[idx].attrSet('style', existing ? `${existing};white-space:pre-wrap` : 'white-space:pre-wrap')
          tokens[idx].attrSet('v-pre', '')
        }
        return origCodeInline
          ? origCodeInline(tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options)
      }
    },
  },
  // VitePress reads localStorage in the initial inline color check, before
  // Vue or the reader is running. A blocked origin must still render.
  transformHtml(html, _id, ctx) {
    const key = settings.slug + ':language'
    const earlySheet = `const d=document.documentElement;
      const saved=localStorage.getItem('${key}'),first=d.dataset.bookLanguage||'zh';
      d.dataset.bookLanguage=['zh','en','bi'].includes(saved)?saved:first;d.lang=d.dataset.bookLanguage==='en'?'en':'zh-CN';
      const k='${appearanceKey}',f=localStorage.getItem('${settings.slug}:font');
      if(f && !localStorage.getItem(k)){
        const old=localStorage.getItem('vitepress-theme-appearance');
        if(['light','dark','auto'].includes(old))localStorage.setItem(k,old)
      }`
    const restoreSheet = `if(f && !d.classList.contains('dark')){
      try{if(JSON.parse(f)?.[5]) d.setAttribute('data-book-cream','')}catch{}
    }`
    const primary = ctx?.pageData?.relativePath?.startsWith('en/') || /^en(-|$)/i.test(settings.lang) ? 'en' : 'zh'
    // Early navigation preserves links shared by readers of the earlier
    // edition, before Vue or the contents list has to be downloaded.
    if (settings.type==='blocks' && ctx?.pageData?.relativePath==='index.md') {
      const redirect = String.raw`(function(){
        const go=()=>{
          const r=location.hash.match(/^#read\/([\w-]+)(?:\/(\d+)(?:\/([\d-]+))?)?$/);
          if(r) location.replace('${base}read/'+r[1]+'.html'+(r[3]?'#gap-'+r[3]:r[2]?'#b'+r[2]:''));
        };
        go();addEventListener('hashchange',go);
      })()`
      html=html.replace('</head>','<script>'+redirect+'</script></head>')
    }
    return html.replace('<html ', '<html data-book-language="' + primary + '" ').replace(/<script id="check-dark-mode">([\s\S]*?)<\/script>/, (_, body) =>
      '<script id="check-dark-mode">try{' + earlySheet + ';' +
      body.replace('vitepress-theme-appearance', appearanceKey) + ';' + restoreSheet +
      '}catch{document.documentElement.classList.toggle("dark",matchMedia("(prefers-color-scheme: dark)").matches)}</script>')
  },
  postRender({ teleports }) {
    if (teleports?.['#tk-popover-container']) {
      teleports.body = (teleports.body ?? '') + '<div id="tk-popover-container" data-allow-mismatch="children"></div>'
    }
  },
  vite: {
    // Keep Teek's controls, saved preferences and coarse-pointer handling.
    // Its hover component assumes every direct child is a paragraph. The
    // reader puts a whole chapter (and lazy placeholders) in one child.
    optimizeDeps: { exclude: ['vitepress-theme-teek'] },
    plugins: [{
      name: 'book-spotlight',
      enforce: 'pre',
      // Teek 1.6.3 keeps closed popovers mounted with v-show. Repositioning
      // every hidden panel on each scroll forces repeated document layouts.
      // Opening, resizing and scrolling a visible panel still call update().
      transform(source, id) {
        const file = id.split(/[?#]/, 1)[0].replaceAll('\\', '/')
        if (file.endsWith('/vitepress/dist/client/theme-default/components/VPSidebarItem.vue') && !id.includes('?')) {
          // Keep the original VitePress control and active path; only emit
          // descendants for chapters readers have opened.
          const group = '<div v-if="item.items && item.items.length" class="items">'
          if (!source.includes(group)) throw Error('Check VitePress sidebar API after upgrade')
          return source.replace(group, '<div v-if="!collapsed && item.items && item.items.length" class="items">')
            .replace('<script setup lang="ts">','<script setup lang="ts">\nimport { useData as useReaderData } from "vitepress"\nconst {lang:readerLang}=useReaderData()')
            .replace('aria-label="toggle section"', `:aria-label="readerLang === 'en' ? 'Toggle section' : '展开或收起目录'" :aria-expanded="!collapsed"`)
        }
        if (file.endsWith('/vitepress-theme-teek/es/composables/use-storage.mjs')) return safeTeekStorage(source)
        if (file.endsWith('/vitepress-theme-teek/es/components/theme/theme-enhance/src/theme-color.vue2.mjs')) return readerPalette(source)
        if (!file.endsWith('/vitepress-theme-teek/es/composables/use-popover-size.mjs')) return
        const binding = 'useEventListener(() => window, "scroll", update);'
        if (!source.includes(binding) || !source.includes('const popoverEl = computed(')) return
        return source.replace(binding, 'useEventListener(() => window, "scroll", () => { if (popoverEl.value?.style?.display !== "none") update() });')
      },
      resolveId(id, importer) {
        // Only the book button. Keep the nested question marks on hover.
        if (id === '../../../common/popover/src/index.vue2.mjs' &&
            importer?.split(/[?#]/, 1)[0].replaceAll('\\', '/').endsWith('/theme-enhance/src/index.vue2.mjs')) {
          return resolve(root, '.vitepress/theme/ThemePanel.vue')
        }
        if (id === './components/spotlight-hover.vue2.mjs' &&
            importer?.split(/[?#]/, 1)[0].replaceAll('\\', '/').endsWith('/theme-enhance/src/spotlight.vue2.mjs')) {
          return resolve(root, '.vitepress/theme/BookSpotlight.vue')
        }
      },
    }, {
      // Local previews reuse the last search index while editing Markdown.
      name: 'book-search-preview',
      apply: 'serve',
      configureServer(server) {
        const prefix = base + 'book-search/'
        const directory = resolve(root, process.env.BOOK_OUT_DIR || '.vitepress/dist', 'book-search')
        server.middlewares.use(async (req, res, next) => {
          const url = req.url?.split('?', 1)[0]
          if (!url?.startsWith(prefix)) return next()
          const file = url.slice(prefix.length)
          if (!/^(?:index|scopes|(?:text|keys)\/\d+)\.json$/.test(file)) return next()
          try {
            const data = await readFile(resolve(directory, file))
            res.setHeader('Content-Type', 'application/json; charset=utf-8')
            res.setHeader('Cache-Control', 'no-store')
            res.end(data)
          } catch {
            res.statusCode = 404
            res.end('Build the search index with npm run build first.')
          }
        })
      },
    }],
    ssr: { noExternal: ['vitepress-theme-teek'] },
    build: { assetsInlineLimit: 0, rollupOptions: { treeshake: false } },
    resolve: { alias: [{ find: /^vitepress\/theme$/, replacement: 'vitepress/theme-without-fonts' }] },
  },
  themeConfig: {
    teekHome: false,
    articleAnalyze: { enabled: false, showInfo: false, showCreateDate: false, imageViewer: { enabled: false } },
    articleUpdate: { enabled: false },
    breadcrumb: { enabled: false },
    toComment: { enabled: false },
    backTop: { enabled: false },
    image: { enabled: false },
    themeEnhance: { enabled: true, themeColor: { disabledInMobile: true } },
    codeBlock: { enabled: false },
    anchorScroll: false,
    i18nRouting: false,
    socialLinks: settings.github ? [{ icon: 'github', link: settings.github }] : [],

  },
}

export function readingTheme(sidebar: DefaultTheme.Sidebar, zh: boolean) {
  return {
    sidebar,
    outline: false as const,
    docFooter: zh ? { prev: '上一页', next: '下一页' } : { prev: 'Previous page', next: 'Next page' },
    ...(zh
      ? {
          sidebarMenuLabel: '目录',
          returnToTopLabel: '返回顶部',
          darkModeSwitchLabel: '主题',
          lightModeSwitchTitle: '切换到浅色模式',
          darkModeSwitchTitle: '切换到暗色模式',
        }
      : {}),
  }
}
