<script setup lang="ts">
import { useBookUI } from './book-ui'
const {tr} = useBookUI()
const props=defineProps<{ active: string, compact?: boolean }>()
defineEmits<{ choose:[lang:string] }>()
</script>
<template>
  <div class="edition-language" role="group" :aria-label="tr('正文语言','Language')" :class="{compact}">
    <button type="button" v-for="(label,key) in {zh:'中文',en:'English',bi:tr(compact?'对照':'中英对照',compact?'Both':'Bilingual')}" :key="key"
       :aria-pressed="props.active===key" @click="$emit('choose',key)">{{label}}</button>
  </div>
</template>
<style>
.edition-language { display:inline-flex; align-items:center; gap:2px; padding:3px; border-radius:8px; background:var(--vp-c-bg-mute,var(--vp-c-bg-soft)); font-size:13px; white-space:nowrap; flex:none }
.edition-language button { padding:1px 9px; line-height:26px; border-radius:6px; font-weight:500; color:var(--vp-c-text-2) }
.edition-language button:hover { color:var(--vp-c-brand-1) }
.edition-language button:focus-visible { outline:2px solid var(--vp-c-brand-1) }
.edition-language button[aria-pressed=true] { color:var(--vp-c-brand-1); background:var(--vp-c-bg); box-shadow:0 1px 3px rgba(0,0,0,.1) }
.VPNavBar .edition-language { margin:0 10px; order:0 }
@media(max-width:1063px) { .VPNavBar .edition-language button { padding-inline:6px } }
</style>