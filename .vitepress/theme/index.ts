import Teek from 'vitepress-theme-teek'
import 'vitepress-theme-teek/theme-chalk/index.css'
import 'katex/dist/katex.min.css'
import './custom.css'
import './paper.css'
import './plates.css'
import './math-reader.css'
import './aligned-math.css'
import './display-flow.css'
import './branch-flow.css'
import './tables.css'
import './table-fit.css'
import './printouts.css'
import './stream.css'
import './content.css'
import './manuscript.css'
import './edition.css'
import './listings.css'
import './paired-figure.css'
import './shared-plates.css'
import ReaderLayout from './ReaderLayout.vue'

export default {
  extends: Teek,
  Layout: ReaderLayout,
  enhanceApp() {
    if (typeof window === 'undefined') return
    const { pathname, search, hash } = window.location
    // VitePress uses the article pathname to produce the SSR class name.
    const path = pathname.replace(/%2b/gi, '+')
    if (path !== pathname) window.history.replaceState(window.history.state, '', path + search + hash)
  },
}
