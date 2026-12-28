<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getScrollOffset, useData, useRoute, useRouter, withBase } from 'vitepress'
import { TkArticleCodeBlock } from 'vitepress-theme-teek'
import ReaderLayout from './reader/ReaderLayout.vue'
import bilingualMapRaw from '../bilingual-map.json'
import settings from '../book-settings.json'
import {
  articleAnchors, hashFor, initBilingualSync, isolatePeerIds, position, readingTarget,
  type NamedLandmark,
} from './syncScroll'

interface BilingualMap {
  zhToEn?: Record<string, string>
  enToZh?: Record<string, string>
  zh_to_en?: Record<string, string>
  en_to_zh?: Record<string, string>
  landmarks?: Record<string, NamedLandmark[]>
  fragments?: Record<string, Record<string, string>>
}

const bilingualMap = bilingualMapRaw as BilingualMap
const bookSettings = settings as { split?: boolean; sidenotes?: boolean }
const route = useRoute()
const router = useRouter()
const { site, frontmatter } = useData()
const storageKey = site.value.base + ':bilingual-split'
const sidenoteKey = site.value.base + ':book-sidenotes'

function remember(key: string, value?: string) {
  try {
    if (value === undefined) return localStorage.getItem(key)
    localStorage.setItem(key, value)
  } catch { /* Private browsing can disable storage. */ }
  return null
}

const splitEnabled = ref(false)
const sidenotesEnabled = ref(true)
const pageHasMarginNotes = ref(false)
const showSidenoteToggle = computed(
  () =>
    frontmatter.value?.layout !== 'home' &&
    (bookSettings.sidenotes === true || (bookSettings.sidenotes !== false && pageHasMarginNotes.value)) &&
    pageHasMarginNotes.value,
)
const peerHtml = ref('')
const peerLoading = ref(false)
const peerError = ref('')
const peerPaneRef = ref<HTMLElement | null>(null)
const wideEnough = ref(false)

let sync: ReturnType<typeof initBilingualSync> | null = null
let peerRequest: AbortController | null = null
let media: MediaQueryList | null = null
let restoreRouteHook: (() => void) | null = null

function encodeRoute(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

const currentArticle = computed(() =>
  '/' + route.data.relativePath.replace(/(?:(^|\/)index)?\.md$/, '$1'),
)
const isEnglish = computed(() => currentArticle.value.startsWith('/en/'))

function reverseRoutes(routes: Record<string, string>) {
  const reverse: Record<string, string | null> = {}
  for (const [from, to] of Object.entries(routes)) reverse[to] = to in reverse ? null : from
  return reverse
}
const forward = bilingualMap.zhToEn ?? bilingualMap.zh_to_en
const backward = bilingualMap.enToZh ?? bilingualMap.en_to_zh
const zhToEn = forward ?? reverseRoutes(backward ?? {})
const enToZh = backward ?? reverseRoutes(forward ?? {})
const pairedRoute = computed<string | null>(() => {
  const cur = currentArticle.value
  const peers = isEnglish.value ? enToZh : zhToEn
  const peer = peers[cur] ?? peers[cur.replace(/\/$/, '')]
  if (peer === '/en' || peer === '/zh') return peer + '/'
  return peer ?? null
})

const alignment = computed(() => {
  const zh = isEnglish.value ? pairedRoute.value ?? '' : currentArticle.value
  const short = zh.replace(/\/$/, '')
  return {
    landmarks: bilingualMap.landmarks?.[zh] ?? bilingualMap.landmarks?.[short] ?? [],
    fragments: bilingualMap.fragments?.[zh] ?? bilingualMap.fragments?.[short] ?? {},
  }
})

const canPair = computed(() => Boolean(pairedRoute.value))
const canSplit = computed(() => Boolean(bookSettings.split) && canPair.value &&
  frontmatter.value?.layout !== 'home' && wideEnough.value)
const activeSplit = computed(() => splitEnabled.value && canSplit.value)

function mainArticle() {
  return document.querySelector<HTMLElement>('.VPDoc .content-container .main .vp-doc')
}

function restoreSingle(target: HTMLElement) {
  const top = window.scrollY + target.getBoundingClientRect().top - getScrollOffset()
  window.scrollTo({ top, behavior: 'instant' })
}

async function goToLocale(target: 'zh' | 'en') {
  const dest = pairedRoute.value
  const lang = isEnglish.value ? 'en' : 'zh'
  if (!dest || target === lang) {
    splitEnabled.value = false
    return
  }
  const source = mainArticle()
  const point = source && readingTarget(source, activeSplit.value, getScrollOffset())
  const map = alignment.value
  const key = source && point && [...articleAnchors(source, lang, map)].find(([, el]) => el === point)?.[0]
  splitEnabled.value = false
  await router.go(withBase(encodeRoute(dest)))
  await nextTick()
  if (!key || currentArticle.value !== dest || location.hash) return
  const article = mainArticle()
  const match = article && articleAnchors(article, target, map).get(key)
  if (!match) return
  if (match.id) history.replaceState(history.state, '', hashFor(match.id))
  restoreSingle(match)
}

function toggleSplit() {
  if (!canSplit.value) return
  splitEnabled.value = !splitEnabled.value
}

function applySidenoteClass() {
  if (typeof document === 'undefined') return
  pageHasMarginNotes.value = Boolean(document.querySelector('.book-margin-note'))
  document.documentElement.classList.toggle('book-sidenotes', sidenotesEnabled.value && pageHasMarginNotes.value && frontmatter.value?.layout !== 'home')
}

function toggleSidenotes() {
  sidenotesEnabled.value = !sidenotesEnabled.value
}

function rewriteRelativeUrls(container: HTMLElement, articleUrl: string) {
  const baseUrl = new URL(articleUrl, window.location.origin)
  for (const img of container.querySelectorAll<HTMLImageElement>('img[src]')) {
    const src = img.getAttribute('src')
    if (!src || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(src)) continue
    const resolved = new URL(src, baseUrl)
    img.setAttribute('src', resolved.pathname + resolved.search + resolved.hash)
  }
  for (const a of container.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const href = a.getAttribute('href')
    if (!href || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(href)) continue
    const resolved = new URL(href, baseUrl)
    a.setAttribute('href', resolved.pathname + resolved.search + resolved.hash)
  }
}

async function loadPeerAndBind(samePage: boolean) {
  peerRequest?.abort()
  peerRequest = null
  sync?.dispose()
  sync = null
  peerHtml.value = ''
  peerError.value = ''
  peerLoading.value = false

  const peerRoute = pairedRoute.value
  const active = activeSplit.value
  const primaryPane = mainArticle()
  const oldSplit = document.documentElement.classList.contains('bilingual-split')
  const point = primaryPane && samePage && active !== oldSplit
    ? readingTarget(primaryPane, oldSplit, getScrollOffset())
    : null
  document.documentElement.classList.toggle('bilingual-split', active)
  document.documentElement.classList.toggle('bilingual-en-primary', active && isEnglish.value)

  if (!active || !peerRoute || !primaryPane) {
    if (point) restoreSingle(point)
    return
  }
  window.scrollTo({ top: 0, behavior: 'instant' })
  primaryPane.scrollTop = point ? position(primaryPane, point) : 0

  const request = new AbortController()
  peerRequest = request
  peerLoading.value = true
  try {
    const htmlPath = peerRoute.endsWith('/') ? peerRoute + 'index.html' : peerRoute + '.html'
    const targetUrl = withBase(encodeRoute(htmlPath))
    const res = await fetch(targetUrl, { signal: request.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const html = await res.text()
    if (request.signal.aborted) return
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const vpDoc = doc.querySelector<HTMLElement>('.VPDoc .main .vp-doc')
    if (!vpDoc) throw new Error('Paired .vp-doc not found')
    const peerArticleUrl = res.url || targetUrl
    rewriteRelativeUrls(vpDoc, peerArticleUrl)
    isolatePeerIds(vpDoc)
    peerHtml.value = vpDoc.innerHTML
    peerLoading.value = false
    await nextTick()
    applySidenoteClass()
    if (request.signal.aborted) return
    const peerPane = peerPaneRef.value
    if (peerPane) {
      const primaryUrl = withBase(encodeRoute(currentArticle.value))
      const initial = readingTarget(primaryPane, true, 0)
      sync = isEnglish.value
        ? initBilingualSync(peerPane, primaryPane, peerArticleUrl, primaryUrl, alignment.value, primaryPane, initial)
        : initBilingualSync(primaryPane, peerPane, primaryUrl, peerArticleUrl, alignment.value, primaryPane, initial)
    }
  } catch (err) {
    if (!request.signal.aborted) peerError.value = err instanceof Error ? err.message : String(err)
  } finally {
    if (peerRequest === request) {
      peerRequest = null
      peerLoading.value = false
    }
  }
}

watch([() => route.path, activeSplit, splitEnabled], ([path], [previous]) => {
  if (typeof window === 'undefined') return
  remember(storageKey, splitEnabled.value ? '1' : '0')
  applySidenoteClass()
  loadPeerAndBind(path === previous)
}, { flush: 'post' })

watch([sidenotesEnabled], () => {
  if (typeof window === 'undefined') return
  remember(sidenoteKey, sidenotesEnabled.value ? '1' : '0')
  applySidenoteClass()
  nextTick(() => window.dispatchEvent(new Event('resize')))
}, { flush: 'post' })

function refreshViewport() {
  wideEnough.value = Boolean(media?.matches)
}

onMounted(() => {
  const previous = router.onAfterRouteChange
  const after = async (href: string) => {
    await previous?.(href)
    sync?.followHash()
  }
  router.onAfterRouteChange = after
  restoreRouteHook = () => {
    if (router.onAfterRouteChange === after) router.onAfterRouteChange = previous
  }
  media = window.matchMedia('(min-width: 1280px)')
  refreshViewport()
  media.addEventListener('change', refreshViewport)
  if (remember(storageKey) === '1' && bookSettings.split) splitEnabled.value = true
  const savedSn = remember(sidenoteKey)
  if (savedSn !== null) sidenotesEnabled.value = savedSn === '1'
  applySidenoteClass()
})

onBeforeUnmount(() => {
  peerRequest?.abort()
  sync?.dispose()
  restoreRouteHook?.()
  media?.removeEventListener('change', refreshViewport)
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('bilingual-split', 'bilingual-en-primary', 'book-sidenotes')
  }
})
</script>

<template>
  <ReaderLayout :split="activeSplit">
    <template #nav-bar-content-after>
      <div v-if="canPair" class="bilingual-switcher" role="group" aria-label="Language mode">
        <button
          type="button"
          class="bilingual-btn"
          :class="{ active: !activeSplit && !isEnglish }"
          @click="goToLocale('zh')"
        >
          中文
        </button>
        <button
          type="button"
          class="bilingual-btn"
          :class="{ active: !activeSplit && isEnglish }"
          @click="goToLocale('en')"
        >
          English
        </button>
        <button
          v-if="canSplit"
          type="button"
          class="bilingual-btn bilingual-btn-split"
          :class="{ active: activeSplit }"
          @click="toggleSplit"
        >
          中英对照
        </button>
      </div>
      <div v-if="showSidenoteToggle" class="bilingual-switcher sidenote-switcher" role="group" aria-label="Margin notes position">
        <button
          type="button"
          class="bilingual-btn bilingual-btn-sidenote"
          :class="{ active: sidenotesEnabled }"
          :aria-pressed="sidenotesEnabled"
          :title="isEnglish ? 'Place notes in the margin when the column has room' : '栏宽足够时将边注放到正文旁侧'"
          @click="toggleSidenotes"
        >
          {{ isEnglish ? 'Sidenotes' : '边注旁置' }}
        </button>
      </div>
    </template>

    <template #doc-after>
      <div
        v-if="activeSplit"
        ref="peerPaneRef"
        class="bilingual-peer-pane vp-doc"
        :lang="isEnglish ? 'zh-CN' : 'en-US'"
        :aria-label="isEnglish ? 'Chinese Edition' : 'English Edition'"
      >
        <div v-if="peerLoading" class="bilingual-peer-status">Loading paired edition…</div>
        <div v-else-if="peerError" class="bilingual-peer-status">
          {{ isEnglish ? 'The paired page is unavailable. Try opening it separately.' : '暂时无法加载对照页，可切换语言单独打开。' }}
        </div>
        <div v-else v-html="peerHtml" />
        <TkArticleCodeBlock v-if="peerHtml && !peerLoading" />
      </div>
    </template>
  </ReaderLayout>
</template>
