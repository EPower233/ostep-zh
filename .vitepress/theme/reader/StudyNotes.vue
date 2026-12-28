<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { getScrollOffset, useData, useRouter, withBase } from 'vitepress'
import settings from '../../book-settings.json'
import { markKey, MAX_BYTES, mergeMarks, pack, pagePath, unpack, type StudyMark } from './studyNotes'

const { site, page, lang } = useData()
const router = useRouter()
const book = JSON.stringify([site.value.base, settings.title])
const key = 'reading-notes:v1:' + book
const t = (zh: string, en: string) => lang.value.startsWith('zh') ? zh : en
const box = ref<HTMLDialogElement>()
const file = ref<HTMLInputElement>()
const marks = ref<StudyMark[]>([])
const quotes = ref<string[]>([])
const selected = ref(0)
const memo = ref('')
const status = ref('')
const blocked = ref(false)
const source = ref('')
let snapshot: string | null = null

function paragraphs() {
  const root = document.querySelector<HTMLElement>('.VPDoc .content-container .main .vp-doc')
  if (!root) return []
  return Array.from(root.querySelectorAll('p'))
    .filter(p => !p.closest('.bilingual-peer-pane,.footnotes,.book-margin-note,.custom-block-title'))
    .map(el => ({ el, quote: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180) }))
    .filter(row => row.quote)
}

const draft = computed<StudyMark>(() => ({
  page: source.value, title: (page.value.title || source.value).slice(0, 512),
  index: selected.value, quote: quotes.value[selected.value], memo: memo.value.trim(),
}))
const previous = computed(() => marks.value.find(item => markKey(item) === markKey(draft.value)))

function choose() {
  status.value = ''
  memo.value = previous.value?.memo || ''
}

function open() {
  if (!box.value || box.value.open) return
  source.value = page.value.relativePath
  const rows = paragraphs()
  const split = document.documentElement.classList.contains('bilingual-split')
  const top = split ? rows[0]?.el.closest('.vp-doc')?.getBoundingClientRect().top ?? 0 : getScrollOffset()
  const anchor = window.getSelection()
  const highlight = anchor && !anchor.isCollapsed ? anchor.anchorNode : null
  const picked = rows.findIndex(({ el }) => el.contains(highlight))
  const visible = rows.findIndex(({ el }) => el.getClientRects().length && el.getBoundingClientRect().bottom > top + 8)
  quotes.value = rows.map(row => row.quote)
  selected.value = picked >= 0 ? picked : visible >= 0 ? visible : Math.max(0, rows.length - 1)
  blocked.value = false
  marks.value = []
  try {
    snapshot = localStorage.getItem(key)
    if (snapshot !== null) marks.value = unpack(book, snapshot)
  } catch {
    blocked.value = true
  }
  choose()
  box.value.showModal()
  box.value.scrollTop = 0
}

defineExpose({ open })

function commit(next: StudyMark[], message: string) {
  if (blocked.value) return
  try {
    if (localStorage.getItem(key) !== snapshot) {
      blocked.value = true
      return
    }
    const data = pack(book, next)
    localStorage.setItem(key, data)
    snapshot = data
    marks.value = next
    status.value = message
  } catch {
    status.value = t('保存失败，请检查存储权限和剩余空间。', 'Save failed. Check storage permissions and available space.')
  }
}

function save() {
  if (!draft.value.quote || source.value !== page.value.relativePath) return
  try {
    pagePath(source.value)
    commit(mergeMarks([draft.value], marks.value), t('已保存', 'Saved'))
  } catch {
    status.value = t('无法标记该页。', 'This page cannot be bookmarked.')
  }
}

function remove(item: StudyMark) {
  if (!window.confirm(t('删除这条书签及笔记？', 'Delete this bookmark and its note?'))) return
  const current = previous.value === item
  commit(marks.value.filter(m => m !== item), t('已删除', 'Deleted'))
  if (current && !previous.value) memo.value = ''
}

function download() {
  const url = URL.createObjectURL(new Blob([pack(book, marks.value)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'reading-notes.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

async function restore() {
  const input = file.value
  const backup = input?.files?.[0]
  if (!backup || !input) return
  input.value = ''
  try {
    if (backup.size > MAX_BYTES) throw new Error()
    const incoming = unpack(book, await backup.text())
    const merged = mergeMarks(marks.value, incoming)
    const count = merged.length - marks.value.length
    const before = previous.value
    commit(merged, t('已新增 ' + count + ' 条，重复项保留本地记录。', 'Added ' + count + '. Existing entries were kept.'))
    if (!before && !memo.value) memo.value = previous.value?.memo || ''
  } catch {
    status.value = t('请使用本书、同一路径导出的有效 JSON（最多 2 MiB）。', 'Use valid JSON exported from this book at the same base path (up to 2 MiB).')
  }
}

async function jump(item: StudyMark) {
  box.value?.close()
  try {
    if (page.value.relativePath !== item.page) await router.go(withBase(pagePath(item.page)))
    await nextTick()
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    if (page.value.relativePath !== item.page) throw new Error()
    const rows = paragraphs()
    const matches = rows.filter(r => r.quote === item.quote)
    const target = rows[item.index]?.quote === item.quote ? rows[item.index].el :
      matches.length === 1 ? matches[0].el : null
    if (!target) throw new Error()
    for (let parent = target.parentElement; parent; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true
    }
    const pane = target.closest<HTMLElement>('.vp-doc')
    const y = target.getBoundingClientRect().top
    if (pane && document.documentElement.classList.contains('bilingual-split')) {
      pane.scrollTop += y - pane.getBoundingClientRect().top - 24
    } else {
      window.scrollTo({ top: window.scrollY + y - getScrollOffset() - 12, behavior: 'instant' })
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      target.animate?.([{ backgroundColor: 'var(--vp-c-brand-soft)' }, { backgroundColor: 'transparent' }], 2000)
    }
  } catch {
    open()
    status.value = t('原段落可能已变更，请按摘录查找。', 'The passage may have changed. Search for the excerpt.')
  }
}
</script>

<template>
  <dialog ref="box" class="study-notes" aria-labelledby="study-title">
    <header>
      <h2 id="study-title">{{ t('书签与笔记', 'Bookmarks & notes') }}</h2>
      <button type="button" data-study="close" autofocus @click="box?.close()">{{ t('关闭', 'Close') }}</button>
    </header>
    <p>{{ t('仅保存在当前浏览器，清除网站数据会丢失。请导出 JSON 备份。',
      'Stored only in this browser. Export a JSON backup before clearing site data.') }}</p>
    <p v-if="blocked" role="alert">{{ t('本地数据已更改或无法读取。请检查存储权限并重新打开。',
      'Storage changed or is unavailable. Check permissions and reopen.') }}</p>
    <form v-if="quotes.length" @submit.prevent="save">
      <label for="study-paragraph">{{ t('主栏段落', 'Main column paragraph') }}</label>
      <select id="study-paragraph" v-model="selected" @change="choose">
        <option v-for="(quote, i) in quotes" :key="i" :value="i">{{ i + 1 }} · {{ quote.slice(0, 60) }}</option>
      </select>
      <p>{{ quotes[selected] }}</p>
      <label for="study-memo">{{ t('笔记（留空只存书签）', 'Note (leave blank for a bookmark)') }}</label>
      <textarea id="study-memo" v-model="memo" maxlength="4000" rows="3" />
      <button type="submit" data-study="save" :disabled="blocked">
        {{ previous ? t('更新书签', 'Update bookmark') : t('保存书签', 'Save bookmark') }}
      </button>
    </form>
    <p v-else>{{ t('打开正文页即可添加书签。', 'Open a chapter to add a bookmark.') }}</p>
    <div class="study-tools">
      <strong>{{ t('本书', 'This book') }} · {{ marks.length }}</strong>
      <button data-study="export" :disabled="!marks.length" @click="download">{{ t('导出 JSON', 'Export JSON') }}</button>
      <button data-study="import" :disabled="blocked" @click="file?.click()">{{ t('导入 JSON', 'Import JSON') }}</button>
      <input ref="file" type="file" accept=".json,application/json" hidden @change="restore">
    </div>
    <p role="status">{{ status }}</p>
    <ul>
      <li v-for="item in marks" :key="markKey(item)">
        <button data-study="jump" @click="jump(item)">
          <strong>{{ item.title }} · ¶ {{ item.index + 1 }}</strong>
          <span>{{ item.quote }}</span>
          <span v-if="item.memo" class="study-text">{{ item.memo }}</span>
        </button>
        <button data-study="delete" :disabled="blocked" @click="remove(item)">{{ t('删除', 'Delete') }}</button>
      </li>
    </ul>
  </dialog>
</template>

<style scoped>
.study-notes {
  position: fixed;
  inset: 0;
  margin: auto;
  width: min(34rem, calc(100vw - 24px));
  max-height: 88vh;
  max-height: 88dvh;
  padding: 0 clamp(14px, 4vw, 24px) 20px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 16px;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
  font: 15px/1.55 var(--vp-font-family-base);
  text-align: start;
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
  box-shadow: 0 16px 64px #0003;
}
.study-notes::backdrop { background: #10192670; }
header, .study-tools, li { display: flex; align-items: center; gap: 8px; }
header { position: sticky; top: 0; padding: 14px 0 10px; background: var(--vp-c-bg); }
h2 { margin: 0 auto 0 0; font-size: 19px; font-weight: 650; }
p { color: var(--vp-c-text-2); margin: 0 0 12px; font-size: 14px; }
p:empty { margin: 0; }
[role="alert"] { color: var(--vp-c-danger-1); }
select, textarea, button {
  color: inherit;
  border: 1px solid var(--vp-c-divider);
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--vp-c-bg-soft);
  font: inherit;
}
select, textarea { display: block; width: 100%; margin: 6px 0 10px; font-size: 16px; }
select { appearance: auto; text-overflow: ellipsis; }
textarea { resize: vertical; }
button { cursor: pointer; font-size: 14px; min-height: 40px; }
button:disabled { opacity: .5; cursor: default; }
button:enabled:hover { border-color: var(--vp-c-brand-1); }
:focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 1px; }
[data-study="save"] { color: var(--vp-button-brand-text); background: var(--vp-button-brand-bg); width: 100%; }
.study-tools { flex-wrap: wrap; margin: 18px 0 10px; }
.study-tools strong { margin-inline-end: auto; }
ul { list-style: none; padding: 0; margin: 0; }
li { border-top: 1px solid var(--vp-c-divider); padding: 8px 0; }
[data-study="jump"] { flex: 1; min-width: 0; text-align: start; background: transparent; border-color: transparent; }
[data-study="jump"] strong { color: var(--vp-c-brand-1); }
span { display: block; color: var(--vp-c-text-2); }
.study-text { margin-top: 6px; white-space: pre-wrap; color: var(--vp-c-text-1); }
</style>
