<script setup lang="ts">
import { ref } from 'vue'
import { useBookUI } from './book-ui'
import type { ReadingMark } from './reading-marks'
const { tr } = useBookUI()
const props = defineProps<{ mark: ReadingMark, save: (mark:ReadingMark, note:string)=>boolean }>()
const editing=ref(false)
const draft=ref('')
const error=ref(false)
function start() { error.value=false; draft.value=props.mark.note||''; editing.value=true }
function write() {
  error.value=!props.save(props.mark,draft.value)
  if (!error.value) editing.value=false
}
</script>
<template>
  <div class="note-field">
    <template v-if="editing">
      <textarea :aria-label="tr('书签笔记', 'Bookmark note')" maxlength="4000" v-model="draft" rows="4" :placeholder="tr('写下笔记', 'Write a note')" @keydown.ctrl.enter.prevent="write"></textarea>
      <div v-if="error" role="alert">{{ tr('保存未成功，请保留草稿并检查其他标签页的更改。', 'Could not save your note. Keep a copy of your draft and check for changes in other tabs.') }}</div>
      <button @click="write">{{ tr('保存笔记', 'Save note') }}</button><button @click="editing=false">{{ tr('取消', 'Cancel') }}</button>
    </template>
    <template v-else>
      <p v-if="mark.note">{{ mark.note }}</p>
      <button @click="start">{{ mark.note ? tr('编辑笔记', 'Edit note') : tr('添加笔记', 'Add note') }}</button>
    </template>
  </div>
</template>
<style scoped>
.note-field { flex:1 0 100%; grid-column:1/-1; font-size:.92em }
.note-field p { white-space:pre-wrap; margin:.3em 0; color:var(--vp-c-text-1) }
.note-field textarea { display:block; width:100%; border:1px solid var(--vp-c-divider); border-radius:6px; background:var(--vp-c-bg-soft); padding:8px 10px; font:inherit; resize:vertical }
.note-field button { margin-right:15px; min-height:28px }
</style>