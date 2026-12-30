<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { withBase } from 'vitepress'

const emit = defineEmits(['opening', 'choose'])
const dev = import.meta.env.DEV
const open = ref(false)
const dialog = ref(null)
const input = ref(null)
const list = ref(null)
const text = ref('')
const group = ref('')
const scopes = shallowRef(null)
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

watch([text, group], schedule)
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
  <button type="button" class="book-search-trigger" aria-label="搜索全书" aria-haspopup="dialog"
    aria-keyshortcuts="Control+K Meta+K /" :title="'搜索全书 (' + shortcut + ')'" @click="show">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="7.5" /><path d="m16 16 5 5" />
    </svg>
    <span>搜索全书</span><kbd>{{ shortcut }}</kbd>
  </button>
  <Teleport v-if="open" to="body">
    <dialog ref="dialog" class="book-search" aria-label="搜索全书" @cancel.prevent="close" @click.self="close">
      <div class="bs-panel">
        <div class="bs-bar">
          <label class="bs-scope">
            <span aria-hidden="true">{{ group || '全书' }}</span>
            <select v-model="group" aria-label="搜索范围">
              <option value="">全书</option>
              <option v-for="name in scopes?.groups" :key="name" :value="name">{{ name }}</option>
            </select>
          </label>
          <input ref="input" v-model="text" type="text" role="combobox" autocomplete="off" maxlength="100"
            spellcheck="false" autofocus aria-label="搜索全书" aria-autocomplete="list" aria-controls="bs-list"
            :aria-expanded="!!hits.length" :aria-activedescendant="hits.length ? 'bs-hit-' + active : undefined"
            placeholder="搜索标题、正文或题号" @keydown="keyboard">
          <button v-if="text" type="button" class="bs-clear" aria-label="清空搜索" @click="fill('')">×</button>
          <button class="bs-close" type="button" @click="close">关闭</button>
        </div>
        <div v-if="!text.trim()" class="bs-examples">
          <template v-if="!group && scopes?.examples.length">
            <span>试试</span>
            <button v-for="term in scopes.examples" :key="term" type="button"
              @click="fill(term)">{{ term }}</button>
          </template>
          <span v-else>输入中文或英文关键词，搜索标题和正文。</span>
        </div>
        <div v-else class="bs-status" role="status">
          <template v-if="failed">搜索数据加载失败。<span v-if="dev">本地预览请先运行 npm run build 生成索引。</span><button type="button" @click="schedule">重试</button></template>
          <template v-else-if="busy">{{ hits.length ? '正在加载更多结果…' : '正在搜索…' }}</template>
          <template v-else-if="hits.length">已显示 {{ hits.length }} 条结果</template>
          <template v-else-if="more">暂未找到完全匹配的内容</template>
          <template v-else>未找到相关内容，请尝试其他关键词或搜索范围。</template>
        </div>
        <div class="bs-scroll">
          <div id="bs-list" ref="list" role="listbox" aria-label="搜索结果" :aria-busy="busy">
            <a v-for="(hit, i) in hits" :id="'bs-hit-' + i" :key="hit.url" class="bs-hit"
              :href="withBase(hit.url)" role="option" :aria-selected="active === i" tabindex="-1"
              @mousemove="active = i" @click="choose($event, hit)">
              <span class="bs-context">{{ hit.group }} · {{ hit.lang === 'en' ? '英文' : '中文' }}<template v-if="hit.context && hit.context !== hit.group"> · {{ hit.context }}</template></span>
              <strong><span v-for="(part, j) in split(hit.title)" :key="j" :class="{ 'bs-mark': j % 2 }">{{ part }}</span></strong>
              <span v-if="hit.snippet" class="bs-snippet"><span v-for="(part, j) in split(hit.snippet)" :key="j"
                :class="{ 'bs-mark': j % 2 }">{{ part }}</span></span>
            </a>
          </div>
          <button v-if="more && !failed" type="button" class="bs-more" :disabled="busy" @click="nextPage">
            {{ busy ? '加载中…' : (hits.length ? '显示更多结果' : '继续查找') }}
          </button>
        </div>
        <div class="bs-help" aria-hidden="true">↑ ↓ 切换　 Enter 打开　 Esc 关闭</div>
      </div>
    </dialog>
  </Teleport>
</template>

<style src="./style.css"></style>
