<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import settings from '../book-settings.json'
import type { ReadingMark } from './reading-marks'
import { BackupError, packMarks, planMerge, unpackMarks } from './mark-backup'
import { useBookUI } from './book-ui'

const { tr, titleFor } = useBookUI()
const props = defineProps<{
  marks: ReadingMark[]
  apply: (before: ReadingMark[], next: ReadingMark[]) => boolean
}>()
const input = ref<HTMLInputElement>()
const choose = ref<HTMLButtonElement>()
const accept = ref<HTMLButtonElement>()
const dismiss = ref<HTMLButtonElement>()
const pending = shallowRef<ReturnType<typeof planMerge>>()
const busy = ref(false)
const notice = shallowRef<[string, string]>()
const error = ref(false)
let generation = 0
let dialog: HTMLDialogElement | null = null

function reset() {
  generation++
  pending.value = undefined
  busy.value = error.value = false
  notice.value = undefined
}
function count(n: number, noun: string) {
  return n + ' ' + noun + (n === 1 ? '' : 's')
}
function fail(zh: string, en: string) {
  reset()
  error.value = true
  notice.value = [zh, en]
}
function editing() {
  return !!dialog?.querySelector('.note-field textarea')
}
function download() {
  reset()
  try {
    const url = URL.createObjectURL(packMarks(props.marks))
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    const link = document.createElement('a')
    link.href = url
    link.download = settings.slug + '-marks-' + new Date().toISOString().slice(0, 10) + '.json'
    link.click()
    const draft = editing()
    notice.value = [
      '已请求导出本书的 ' + props.marks.length + ' 条书签及笔记。' + (draft ? '未保存的草稿不在文件中。' : ''),
      'Requested a download of ' + count(props.marks.length, 'bookmark') + ' with notes.' + (draft ? ' Unsaved drafts are excluded.' : ''),
    ]
  } catch (e) {
    if (e instanceof BackupError) fail(e.message, e.english)
    else fail('未能导出书签，请检查浏览器下载设置。', 'Could not export bookmarks. Check your browser’s download settings.')
  }
}

async function read() {
  const field = input.value
  const file = field?.files?.[0]
  if (!field || !file) return
  field.value = ''
  reset()
  const ticket = generation
  busy.value = true
  try {
    const incoming = await unpackMarks(file)
    if (ticket !== generation) return
    if (!incoming.length) return fail('文件中没有书签。', 'This file contains no bookmarks.')
    const plan = planMerge(props.marks, incoming)
    if (!plan.added && !plan.filled && !plan.conflicts.length) {
      notice.value = [
        '这 ' + plan.repeated + ' 条书签均已存在，未作更改。',
        'Skipped ' + count(plan.repeated, 'duplicate bookmark') + '. No changes were made.',
      ]
    } else {
      pending.value = plan
    }
  } catch (e) {
    if (ticket !== generation) return
    if (e instanceof BackupError) fail(e.message, e.english)
    else fail('读取失败，未作更改。', 'Could not read the file. No changes were made.')
  } finally {
    if (ticket === generation) busy.value = false
  }
}

function confirmMerge() {
  const plan = pending.value
  if (!plan || (!plan.added && !plan.filled)) return
  if (editing()) return fail('请先保存或取消正在编辑的笔记，再重新选择文件。', 'Save or cancel your note edit, then choose the file again.')
  if (!props.apply(plan.current, plan.next))
    return fail('未能合并。请检查其他标签页的更改及浏览器存储空间，再重新选择文件。', 'Could not merge bookmarks. Check for changes in other tabs and available browser storage, then choose the file again.')
  reset()
  notice.value = [
    '已新增 ' + plan.added + ' 条书签，补入 ' + plan.filled + ' 条笔记。' +
      (plan.conflicts.length ? '有 ' + plan.conflicts.length + ' 条冲突笔记未导入，请保留原文件。' : ''),
    'Added ' + count(plan.added, 'bookmark') + ' and filled in ' + count(plan.filled, 'missing note') + '.' +
      (plan.conflicts.length ? ' Skipped ' + count(plan.conflicts.length, 'conflicting note') + '. Keep the original file.' : ''),
  ]
}

watch(pending, plan => {
  if (!dialog?.open) return
  const action = plan ? (accept.value || dismiss.value) : choose.value
  action?.focus({ preventScroll: true })
}, { flush: 'post' })
watch(() => props.marks, () => {
  if (pending.value) fail('本地书签已更改，请重新选择文件。', 'Local bookmarks changed. Choose the file again.')
})
onMounted(() => {
  dialog = input.value?.closest('dialog') || null
  dialog?.addEventListener('close', reset)
})
onBeforeUnmount(() => {
  dialog?.removeEventListener('close', reset)
  reset()
})
</script>

<template>
  <div class="mark-backup">
    <input ref="input" type="file" accept=".json,application/json" hidden :aria-label="tr('选择本书的书签文件', 'Choose a bookmark file for this book')" @change="read">
    <div v-if="!pending" class="backup-actions">
      <button type="button" :disabled="busy || !marks.length" :title="tr('导出本书的书签与笔记', 'Export bookmarks and notes for this book')" @click="download">{{ tr('导出 JSON', 'Export JSON') }}</button>
      <button ref="choose" type="button" :disabled="busy" :title="tr('从文件合并本书的书签与笔记', 'Merge bookmarks and notes from a file for this book')" @click="input?.click()">{{ tr('导入 JSON', 'Import JSON') }}</button>
    </div>
    <template v-if="pending">
      <p role="status">{{ tr(
        '将新增 ' + pending.added + ' 条书签，补入 ' + pending.filled + ' 条笔记，跳过 ' + pending.repeated + ' 条重复记录。',
        'This will add ' + count(pending.added, 'bookmark') + ', fill in ' + count(pending.filled, 'missing note') + ', and skip ' + count(pending.repeated, 'duplicate') + '.'
      ) }}</p>
      <details v-if="pending.conflicts.length">
        <summary>{{ tr(pending.conflicts.length + ' 条笔记冲突，保留已有内容', count(pending.conflicts.length, 'note conflict') + '. Existing notes will be kept.') }}</summary>
        <p>{{ tr('以下笔记不会导入，请保留原文件。', 'These notes will be skipped. Keep the original file.') }}{{ pending.conflicts.length > 5 ? tr('仅显示前 5 条。', ' Only the first 5 are shown.') : '' }}</p>
        <div v-for="(mark, i) in pending.conflicts.slice(0, 5)" :key="i" class="backup-conflict">
          <strong>{{ titleFor(mark.page, mark.title) }}</strong> · {{ mark.label }}
          <p>{{ mark.note }}</p>
        </div>
      </details>
      <div class="backup-actions">
        <button v-if="pending.added || pending.filled" ref="accept" type="button" @click="confirmMerge">{{ tr('确认合并', 'Confirm merge') }}</button>
        <button ref="dismiss" type="button" @click="reset">{{ pending.added || pending.filled ? tr('取消', 'Cancel') : tr('关闭', 'Close') }}</button>
      </div>
    </template>
    <p v-if="busy" role="status">{{ tr('正在检查文件…', 'Checking file…') }}</p>
    <p v-if="notice" :role="error ? 'alert' : 'status'">{{ tr(notice[0], notice[1]) }}</p>
  </div>
</template>

<style scoped>
.mark-backup { margin-block: .15em .55em; font-size: 13px; overflow-wrap: anywhere }
.backup-actions { display: flex; gap: 1.4em; flex-wrap: wrap }
.backup-actions button:disabled { color: var(--vp-c-text-3); cursor: default; text-decoration: none }
.mark-backup summary { cursor: pointer; color: var(--vp-c-text-1) }
.mark-backup p { margin-block: .35em }
.mark-backup [role="alert"] { color: var(--vp-c-danger-1) }
.backup-conflict { padding: .6em .8em; margin-block: .4em; background: var(--vp-c-bg-soft); border-radius: 6px }
.backup-conflict p { white-space: pre-wrap; max-height: 9em; overflow: auto; color: var(--vp-c-text-1) }
</style>
