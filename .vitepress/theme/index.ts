import Teek from 'vitepress-theme-teek'
import 'vitepress-theme-teek/theme-chalk/index.css'
import 'katex/dist/katex.min.css'
import './custom.css'
import './bilingual.css'
import BilingualLayout from './BilingualLayout.vue'
import type { EnhanceAppContext } from 'vitepress'
import { tokenizeBook } from '../search-tokenizer'

export default {
  extends: Teek,
  Layout: BilingualLayout,
  enhanceApp({ siteData }: EnhanceAppContext) {
    if (typeof window === 'undefined') return
    const site = siteData.value
    const theme = site.themeConfig
    if (theme.search?.provider === 'local') {
      const opts = theme.search.options ?? {}
      const mini = opts.miniSearch ?? {}
      const miniSearch = { ...mini, options: { ...mini.options, tokenize: tokenizeBook } }
      const search = { ...theme.search, options: { ...opts, miniSearch } }
      siteData.value = { ...site, themeConfig: { ...theme, search } }
    }
    const { pathname, search, hash } = window.location
    const canonicalPath = pathname.replace(/%2b/gi, '+')
    if (canonicalPath !== pathname) {
      window.history.replaceState(window.history.state, '', canonicalPath + search + hash)
    }
  },
}
