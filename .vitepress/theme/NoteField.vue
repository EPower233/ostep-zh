<script setup lang="ts">
import { ref } from 'vue'
import type { ReadingMark } from './reading-marks'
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
      <textarea aria-label="书签笔记" maxlength="4000" v-model="draft" rows="4" placeholder="写下笔记" @keydown.ctrl.enter.prevent="write"></textarea>
      <div v-if="error" role="alert">保存未成功，请保留草稿并检查其他标签页的更改。</div>
      <button @click="write">保存笔记</button><button @click="editing=false">取消</button>
    </template>
    <template v-else>
      <p v-if="mark.note">{{ mark.note }}</p>
      <button @click="start">{{mark.note?'编辑笔记':'添加笔记'}}</button>
    </template>
  </div>
</template>
<style scoped>
.note-field { flex:1 0 100%; grid-column:1/-1; font-size:.92em }
.note-field p { white-space:pre-wrap; margin:.3em 0; color:var(--vp-c-text-1) }
.note-field textarea { display:block; width:100%; border:1px solid var(--vp-c-divider); border-radius:6px; background:var(--vp-c-bg-soft); padding:8px 10px; font:inherit; resize:vertical }
.note-field button { margin-right:15px; min-height:28px }
</style>