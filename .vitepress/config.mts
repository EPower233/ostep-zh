import { defineConfig } from 'vitepress'
import sidebar from './book-sidebar.json'
import nav from './book-nav.json'
import settings from './book-settings.json'
import { common, readingTheme } from './site-shared.mts'

export default defineConfig({
  ...common,
  lang: settings.lang,
  themeConfig: {
    ...common.themeConfig,
    nav,
    ...readingTheme(sidebar, true),
  },
})
