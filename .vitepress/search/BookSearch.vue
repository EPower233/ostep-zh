<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { withBase } from 'vitepress'
import { useBookUI } from '../theme/book-ui'

const { english, tr } = useBookUI()
const searchLabel = computed(() => tr('搜索全书', 'Search this book'))
const emit = defineEmits(['opening', 'choose'])
const dev = import.meta.env.DEV
const open = ref(false)
const dialog = ref(null)
const input = ref(null)
const list = ref(null)
const text = ref('')
const group = ref('')
const scopes = shallowRef(null)
const examples = computed(() => (english.value ? scopes.value?.examplesEn : scopes.value?.examples) || [])
function groupName(name) {
  return english.value ? scopes.value?.groupsEn?.[name] || name : name
}
const scopeLabels = computed(() => {
  const groups = scopes.value?.groups || []
  const translated = new Set(Object.values(scopes.value?.groupsEn || {}))
  return new Map(groups.map(key => {
    const name = groupName(key)
    if (!english.value || !translated.has(name) || !groups.includes(name)) return [key, name]
    return [key, name + (key === name ? ' (English)' : ' (Chinese)')]
  }))
})
let loadingScopes = false
const hits = shallowRef([])
const active = ref(0)
const busy = ref(false)
const failed = ref(false)
const more = ref(false)
const shortcut = ref('Ctrl K')
let worker, timer, request = 0, appending = false

const pattern = computed(() => {
  const parts = text.value.normalize('NFKC').match(/c\+\+|\p{Script=Han}+|\d+(?:\.\d+)+|[\p{L}\p{M}\d_]+/giu)
  return parts && new RegExp('(' + parts.map(p => p.replace(/[.+]/g, '\\$&')).join('|') + ')', 'iu')
})
const split = value => pattern.value ? value.split(pattern.value) : [value]

function stop() {
  clearTimeout(timer)
  request++
  worker?.terminate()
  worker = null
  busy.value = false
}

function close() {
  dialog.value?.close()
  open.value = false
  stop()
  text.value = ''
  hits.value = []
  more.value = failed.value = appending = false
}

function choose(event, hit) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return
  emit('choose', hit.lang, hit.url)
  close()
}

async function loadScopes() {
  if (scopes.value || loadingScopes) return
  loadingScopes = true
  try {
    const response = await fetch(withBase('/book-search/scopes.json'), { cache: 'no-cache' })
    if (response.ok) scopes.value = await response.json()
  } catch {
    // Searching the whole book still works if only this optional file failed.
  } finally {
    loadingScopes = false
  }
}

async function show(event) {
  if (!open.value) {
    // A same-page search result changes only the fragment, so a route
    // remount won't dismiss an underlying reading dialog.
    emit('opening')
    loadScopes()
    event?.currentTarget?.focus({ preventScroll: true })
    open.value = true
    await nextTick()
    dialog.value?.showModal()
  }
  input.value?.focus()
  input.value?.select()
}

function shortcutKey(event) {
  if (event.isComposing || event.defaultPrevented || event.altKey) return
  const typing = event.target?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target?.tagName)
  if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') ||
    (event.key === '/' && !typing && !open.value)) {
    event.preventDefault()
    show()
  }
}

function moveTo(index) {
  if (!hits.value.length) return
  active.value = (index + hits.value.length) % hits.value.length
  list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' })
}

function keyboard(event) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    moveTo(active.value + (event.key === 'ArrowDown' ? 1 : -1))
  } else if (event.key === 'Enter') {
    event.preventDefault()
    list.value?.children[active.value]?.click()
  }
}

function fail() {
  stop()
  failed.value = true
}

function start() {
  try {
    if (!worker) {
      const instance = new Worker(new URL('./worker.mjs', import.meta.url), { type: 'module' })
      worker = instance
      instance.onerror = () => { if (worker === instance) fail() }
      instance.onmessage = ({ data }) => {
        if (request !== data.id || worker !== instance) return
        if (data.error) return fail()
        const previous = hits.value.length
        hits.value = appending ? hits.value.concat(data.hits) : data.hits
        if (appending && data.hits.length) nextTick(() => moveTo(previous))
        busy.value = !!data.preview
        more.value = !!data.more
      }
    }
    worker.postMessage({
      type: 'query', id: request, text: text.value.trim(), group: group.value,
      english: english.value,
      base: new URL(withBase('/book-search/'), location.href).href
    })
  } catch {
    fail()
  }
}

function schedule() {
  if (!open.value) return
  clearTimeout(timer)
  worker?.postMessage({ type: 'cancel' })
  request++
  appending = failed.value = more.value = false
  hits.value = []
  active.value = 0
  busy.value = !!text.value.trim()
  if (busy.value) timer = setTimeout(start, 150)
}

function nextPage() {
  if (!worker || busy.value) return
  appending = busy.value = true
  worker.postMessage({ type: 'more', id: request })
}

function fill(value) {
  text.value = value
  input.value?.focus()
}

watch([text, group, english], schedule)
onMounted(() => {
  if (/Mac|iPad|iPhone/.test(navigator.platform)) shortcut.value = '⌘ K'
  window.addEventListener('keydown', shortcutKey)
})
onBeforeUnmount(() => {
  stop()
  window.removeEventListener('keydown', shortcutKey)
})
</script>

<template>
  <button type="button" class="book-search-trigger" :aria-label="searchLabel" aria-haspopup="dialog"
    aria-keyshortcuts="Control+K Meta+K /" :title="searchLabel + ' (' + shortcut + ')'" @click="show">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5" />
    </svg>
    <span>{{ tr('搜索全书', 'Search') }}</span><kbd>{{ shortcut }}</kbd>
  </button>
  <Teleport v-if="open" to="body">
    <dialog ref="dialog" class="book-search" :aria-label="searchLabel" @cancel.prevent="close" @click.self="close">
      <div class="bs-panel">
        <div class="bs-bar">
          <label class="bs-scope">
            <span aria-hidden="true">{{ scopeLabels.get(group) || tr('全书', 'Entire book') }}</span>
            <select v-model="group" :aria-label="tr('搜索范围', 'Search scope')">
              <option value="">{{ tr('全书', 'Entire book') }}</option>
              <option v-for="name in scopes?.groups" :key="name" :value="name">{{ scopeLabels.get(name) }}</option>
            </select>
          </label>
          <input ref="input" v-model="text" type="text" role="combobox" autocomplete="off" maxlength="100"
            spellcheck="false" autofocus :aria-label="searchLabel" aria-autocomplete="list" aria-controls="bs-list"
            :aria-expanded="!!hits.length" :aria-activedescendant="hits.length ? 'bs-hit-' + active : undefined"
            :placeholder="tr('搜索标题、正文或题号', 'Title, text or exercise number')" @keydown="keyboard">
          <button v-if="text" type="button" class="bs-clear" :aria-label="tr('清空搜索', 'Clear search')" @click="fill('')">×</button>
          <button class="bs-close" type="button" @click="close">{{ tr('关闭', 'Close') }}</button>
        </div>
        <div v-if="!text.trim()" class="bs-examples">
          <template v-if="!group && examples.length">
            <span>{{ tr('试试', 'Try') }}</span>
            <button v-for="term in examples" :key="term" type="button"
              @click="fill(term)">{{ term }}</button>
          </template>
          <span v-else>{{ tr('输入中文或英文关键词，搜索标题和正文。', 'Search titles and text in English or Chinese.') }}</span>
        </div>
        <div v-else class="bs-status" role="status">
          <template v-if="failed">{{ tr('搜索数据加载失败。', 'Could not load the search index. ') }}<span v-if="dev">{{ tr('本地预览请先运行 npm run build 生成索引。', 'Run npm run build to create the local index. ') }}</span><button type="button" @click="schedule">{{ tr('重试', 'Retry') }}</button></template>
          <template v-else-if="busy">{{ hits.length ? tr('正在加载更多结果…', 'Loading more results…') : tr('正在搜索…', 'Searching…') }}</template>
          <template v-else-if="hits.length">{{ tr('已显示 ' + hits.length + ' 条结果', 'Showing ' + hits.length + (hits.length === 1 ? ' result' : ' results')) }}</template>
          <template v-else-if="more">{{ tr('暂未找到完全匹配的内容', 'No exact matches so far.') }}</template>
          <template v-else>{{ tr('未找到相关内容，请尝试其他关键词或搜索范围。', 'No results. Try another keyword or change the search scope.') }}</template>
        </div>
        <div class="bs-scroll">
          <div id="bs-list" ref="list" role="listbox" :aria-label="tr('搜索结果', 'Search results')" :aria-busy="busy">
            <a v-for="(hit, i) in hits" :id="'bs-hit-' + i" :key="hit.url" class="bs-hit"
              :href="withBase(hit.url)" role="option" :aria-selected="active === i" tabindex="-1"
              @mousemove="active = i" @click="choose($event, hit)">
              <span class="bs-context">{{ groupName(hit.group) }} · {{ hit.lang === 'en' ? tr('英文', 'English') : tr('中文', 'Chinese') }}<template v-if="hit.context && hit.context !== groupName(hit.group)"> · {{ hit.context }}</template></span>
              <strong><span v-for="(part, j) in split(hit.title)" :key="j" :class="{ 'bs-mark': j % 2 }">{{ part }}</span></strong>
              <span v-if="hit.snippet" class="bs-snippet"><span v-for="(part, j) in split(hit.snippet)" :key="j"
                :class="{ 'bs-mark': j % 2 }">{{ part }}</span></span>
            </a>
          </div>
          <button v-if="more && !failed" type="button" class="bs-more" :disabled="busy" @click="nextPage">
            {{ busy ? tr('加载中…', 'Loading…') : (hits.length ? tr('显示更多结果', 'Show more results') : tr('继续查找', 'Keep searching')) }}
          </button>
        </div>
        <div class="bs-help" aria-hidden="true">{{ tr('↑ ↓ 切换　 Enter 打开　 Esc 关闭', '↑ ↓ Select　 Enter Open　 Esc Close') }}</div>
      </div>
    </dialog>
  </Teleport>
</template>

<style src="./style.css"></style>
