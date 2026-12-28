import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import type { DefaultTheme, UserConfig } from 'vitepress'
import { katex } from '@mdit/plugin-katex'
import footnote from 'markdown-it-footnote'
import htmlTableInline from './html-table-inline.mts'
import readableTables from './readable-tables.mts'
import alertTitleInline from './alert-title-inline.mts'
import headingLinks from './heading-links.mts'
import settings from './book-settings.json'
import { tokenizeBook } from './search-tokenizer'

const base = process.env.PAGES_BASE_PATH || '/'
const root = fileURLToPath(new URL('..', import.meta.url))

const zhSearch = {
  translations: {
    button: { buttonText: '搜索', buttonAriaLabel: '搜索本书' },
    modal: {
      displayDetails: '显示详情',
      resetButtonTitle: '清空',
      backButtonTitle: '关闭搜索',
      noResultsText: '没有找到',
      footer: { selectText: '选择', navigateText: '切换', closeText: '关闭' },
    },
  },
}

export const common: UserConfig = {
  base,
  buildConcurrency: 4,
  lang: 'zh-CN',
  srcExclude: ['README.md'],
  outDir: process.env.BOOK_OUT_DIR,
  title: settings.title,
  vue: { template: { compilerOptions: {
    isPreTag: tag => tag === 'pre' || tag === 'code',
    // MathML bypasses isPreTag. Keep line breaks and spacing for Copy LaTeX.
    nodeTransforms: [node => {
      if (node.type !== 1 || node.tag !== 'annotation' ||
          !node.props.some(p => p.type === 6 && p.name === 'encoding' && p.value?.content === 'application/x-tex')) return
      const text = node.children[0]
      if (text?.type === 2) text.content = text.loc.source
        .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
        .replaceAll('&#x27;', "'").replaceAll('&amp;', '&')
    }],
  } } },
  markdown: {
    math: false,
    lineNumbers: true,
    config(md) {
      md.use(katex, {
        output: 'htmlAndMathml',
        throwOnError: true,
        transformer: content => content.replace(/^<([a-z]+)/i, '<$1 v-pre'),
      })
      // Exclude only parsed formulas from search. Keep prices and shell commands.
      for (const name of ['math_inline', 'math_block']) {
        const render = md.renderer.rules[name]!
        md.renderer.rules[name] = (tokens, idx, options, env, self) =>
          env?.bookSearch ? ' ' : render(tokens, idx, options, env, self)
      }

      md.use(footnote)
      md.use(htmlTableInline)
      md.use(readableTables)
      md.use(alertTitleInline)
      md.use(headingLinks, root)

      const origImage = md.renderer.rules.image
      md.renderer.rules.image = (tokens, idx, options, env, self) => {
        const token = tokens[idx]
        const cls = token.attrGet('class') || ''
        if (!/\b(?:inline-glyph|inline-diagram|tree-glyph|no-preview)\b/.test(cls)) {
          token.attrSet('data-plate', '')
        }
        return origImage
          ? origImage(tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options)
      }

      const defaultCodeInline = md.renderer.rules.code_inline
      md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
        const rendered = defaultCodeInline
          ? defaultCodeInline(tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options)
        return rendered.includes('{{') || rendered.includes('}}')
          ? rendered.replace('<code', '<code v-pre')
          : rendered
      }
    },
  },
  postRender({ teleports }) {
    if (teleports?.['#tk-popover-container']) {
      teleports.body = (teleports.body ?? '') + '<div id="tk-popover-container" data-allow-mismatch="children"></div>'
    }
  },
  vite: {
    optimizeDeps: { exclude: ['vitepress-theme-teek'] },
    plugins: [{
      name: 'book-local-search',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'virtual:book-search') return fileURLToPath(new URL('./search-tokenizer.ts', import.meta.url))
      },
      transform(code, id) {
        if (!id.replaceAll('\\', '/').endsWith('/vitepress/dist/client/theme-default/components/VPLocalSearchBox.vue')) return
        const load = /MiniSearch\.loadJSON<Result>\(\s*\(await searchIndexData\.value\[localeIndex\.value\]\?\.\(\)\)\?\.default,/
        const query = /results\.value = index\s*\.search\(filterTextValue\)\s*\.slice\(0, 16\)/
        if (!load.test(code) || !query.test(code) || !code.includes('const vitePressData = useData()') ||
            !code.includes("import localSearchIndex from '@localSearchIndex'")) {
          this.warn('Unknown VitePress local search dialog. Using native locale search.')
          return
        }
        return code
          .replace('import localSearchIndex from', "import { createBookSearch } from 'virtual:book-search'\nimport localSearchIndex from")
          .replace(load, "createBookSearch(searchIndexData.value, localeIndex.value, vitePressData.page.value.relativePath === 'index.md', MiniSearch,")
          .replace(query, 'const hits = await index.search(filterTextValue)\n    if (canceled) return\n    results.value = hits.slice(0, 16)')
      },
    }, {
      name: 'book-spotlight',
      enforce: 'pre',
      async resolveId(id, importer) {
        if (id !== './components/spotlight-hover.vue2.mjs' || !importer) return
        const file = importer.split(/[?#]/, 1)[0].replaceAll('\\', '/')
        const entry = 'es/components/theme/theme-enhance/src/spotlight.vue2.mjs'
        if (!file.endsWith('/vitepress-theme-teek/' + entry)) return
        try {
          const pkg = JSON.parse(await readFile(file.slice(0, -entry.length) + 'package.json', 'utf8'))
          if (pkg.name === 'vitepress-theme-teek' && pkg.version === '1.6.3') {
            return fileURLToPath(new URL('./theme/BookSpotlight.vue', import.meta.url))
          }
        } catch {
          // A different package layout should continue using Teek's own component.
        }
      },
    }],
    ssr: { noExternal: ['vitepress-theme-teek'] },
    build: { assetsInlineLimit: 0, rollupOptions: { treeshake: false } },
  },
  themeConfig: {
    teekHome: false,
    articleAnalyze: { enabled: false, showInfo: false, showCreateDate: false, imageViewer: { enabled: false } },
    articleUpdate: { enabled: false },
    breadcrumb: { enabled: false },
    backTop: { enabled: false },
    image: { enabled: false },
    codeBlock: { enabled: true, collapseHeight: 700 },
    anchorScroll: false,
    themeEnhance: { enabled: true, themeColor: { disabledInMobile: true } },
    i18nRouting: false,
    socialLinks: settings.github ? [{ icon: 'github', link: settings.github }] : [],
    search: {
      provider: 'local',
      options: {
        miniSearch: { options: { tokenize: tokenizeBook } },
        locales: { root: zhSearch, zh: zhSearch },
        _render(source, env, md) {
          const searchEnv = { ...env, bookSearch: true }
          const html = md.render(source, searchEnv)
          if (searchEnv.frontmatter?.search === false) return ''
          return html
            .replace(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/g, heading =>
              heading.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/g, (link, attrs, label) =>
                /\bclass="header-anchor"/.test(attrs) ? link : label,
              ),
            )
        },
      },
    },
  },
}

export function readingTheme(sidebar: DefaultTheme.Sidebar, zh: boolean) {
  return {
    sidebar,
    ...(zh ? {
      sidebarMenuLabel: '目录',
      returnToTopLabel: '回到顶部',
      langMenuLabel: '切换语言',
      lightModeSwitchTitle: '切换到浅色',
      darkModeSwitchTitle: '切换到深色',
    } : {}),
    outline: { level: [2, 3] as [number, number], label: zh ? '页面导航' : 'On this page' },
    docFooter: zh ? { prev: '上一页', next: '下一页' } : { prev: 'Previous page', next: 'Next page' },
  }
}
