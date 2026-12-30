<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import settings from '../book-settings.json'
import type { ReadingMark } from './reading-marks'
import { packMarks, planMerge, unpackMarks } from './mark-backup'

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
const notice = ref('')
const error = ref(false)
let generation = 0
let dialog: HTMLDialogElement | null = null

function reset() {
  generation++
  pending.value = undefined
  busy.value = error.value = false
  notice.value = ''
}
function fail(message: string) {
  reset()
  error.value = true
  notice.value = message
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
    notice.value = '已请求导出本书的 ' + props.marks.length + ' 条书签及笔记。' +
      (editing() ? '未保存的草稿不在文件中。' : '')
  } catch (e) {
    fail(e instanceof Error ? e.message : '未能导出书签，请检查浏览器下载设置。')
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
    if (!incoming.length) return fail('文件中没有书签。')
    const plan = planMerge(props.marks, incoming)
    if (!plan.added && !plan.filled && !plan.conflicts.length) {
      notice.value = '这 ' + plan.repeated + ' 条书签均已存在，未作更改。'
    } else {
      pending.value = plan
    }
  } catch (e) {
    if (ticket === generation) fail(e instanceof Error ? e.message : '读取失败，未作更改。')
  } finally {
    if (ticket === generation) busy.value = false
  }
}

function confirmMerge() {
  const plan = pending.value
  if (!plan || (!plan.added && !plan.filled)) return
  if (editing()) return fail('请先保存或取消正在编辑的笔记，再重新选择文件。')
  if (!props.apply(plan.current, plan.next))
    return fail('未能合并。请检查其他标签页的更改及浏览器存储空间，再重新选择文件。')
  reset()
  notice.value = '已新增 ' + plan.added + ' 条书签，补入 ' + plan.filled + ' 条笔记。' +
    (plan.conflicts.length ? '有 ' + plan.conflicts.length + ' 条冲突笔记未导入，请保留原文件。' : '')
}

watch(pending, plan => {
  if (!dialog?.open) return
  const action = plan ? (accept.value || dismiss.value) : choose.value
  action?.focus({ preventScroll: true })
}, { flush: 'post' })
watch(() => props.marks, () => {
  if (pending.value) fail('本地书签已更改，请重新选择文件。')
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
    <input ref="input" type="file" accept=".json,application/json" hidden aria-label="选择本书的书签文件" @change="read">
    <div v-if="!pending" class="backup-actions">
      <button type="button" :disabled="busy || !marks.length" title="导出本书的书签与笔记" @click="download">导出 JSON</button>
      <button ref="choose" type="button" :disabled="busy" title="从文件合并本书的书签与笔记" @click="input?.click()">导入 JSON</button>
    </div>
    <template v-if="pending">
      <p role="status">将新增 {{ pending.added }} 条书签，补入 {{ pending.filled }} 条笔记，跳过 {{ pending.repeated }} 条重复记录。</p>
      <details v-if="pending.conflicts.length">
        <summary>{{ pending.conflicts.length }} 条笔记冲突，保留已有内容</summary>
        <p>以下笔记不会导入，请保留原文件。{{ pending.conflicts.length > 5 ? '仅显示前 5 条。' : '' }}</p>
        <div v-for="(mark, i) in pending.conflicts.slice(0, 5)" :key="i" class="backup-conflict">
          <strong>{{ mark.title }}</strong> · {{ mark.label }}
          <p>{{ mark.note }}</p>
        </div>
      </details>
      <div class="backup-actions">
        <button v-if="pending.added || pending.filled" ref="accept" type="button" @click="confirmMerge">确认合并</button>
        <button ref="dismiss" type="button" @click="reset">{{ pending.added || pending.filled ? '取消' : '关闭' }}</button>
      </div>
    </template>
    <p v-if="busy" role="status">正在检查文件…</p>
    <p v-if="notice" :role="error ? 'alert' : 'status'">{{ notice }}</p>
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
