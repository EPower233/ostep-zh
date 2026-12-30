<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue'
import { useBookUI } from './book-ui'
const { english, tr } = useBookUI()
type GuideEntry=[number,string,string]
type Quiz=[string,string,string,string?]
const props = defineProps<{ entries: GuideEntry[], current: string, mobile?: boolean, quiz:Quiz[], question:string }>()
const emit = defineEmits<{ choose: [] }>()
const headings=computed(()=>props.entries)
const raw=computed(()=>props.quiz.map(([id,number,section,label])=>({id,number,section,label:label||'习题'})))
const sections=computed(()=>[...new Set(raw.value.map(q=>q.section))])
const group=ref('')
const questions=computed(()=>sections.value.length>1 ? raw.value.filter(q=>q.section===(group.value||sections.value[0])) : raw.value)
const lookup = computed(() => tr(questions.value[0]?.label + '速查', questions.value[0]?.label === '答案' ? 'Answers' : 'Exercises'))
const itemName = (label:string) => tr(label, label === '答案' ? 'Answer' : 'Exercise')
const sectionsEn: Record<string, string> = {
  '复习题': 'Review Questions', '补充练习': 'Supplementary Exercises', '上机项目': 'Computer Projects',
  '计算与探索': 'Computations and Explorations', '写作项目': 'Writing Projects', '练习': 'Exercises',
  '自我检测答案': 'Answers to Check Yourself', '自测题': 'Check Yourself', '自学': 'Self-Study',
  '热身题': 'Warmups', '作业题': 'Homework Exercises', '考试题': 'Exam Problems',
  '附加题': 'Bonus Problems', '研究题': 'Research Problems', '基础题': 'Basics',
  '作业': 'Homework', '作业（编码）': 'Homework (Code)', '作业（模拟）': 'Homework (Simulation)', '作业（测量）': 'Homework (Measurement)'
}
function sectionName(name:string) {
  if (!name) return tr('开篇', 'Opening')
  return tr(name, sectionsEn[name] || name.replace(/^第\s*([\d.]+)\s*节$/, 'Section $1').replace(/^附录\s*/, 'Appendix '))
}
function linkInfo(link: HTMLAnchorElement) {
  const label = link.querySelector(english.value ? '.book-local-en' : '.book-local-zh') || link
  let text = label.textContent?.trim() || tr('查看', 'View')
  // Handwritten manuscript links are single-language, even on paired pages.
  if (english.value) {
    text = text.replace(/^(?:查看(?:练习题|自测)?答案|答案)$/, 'View answer')
      .replace(/^(?:返回原题|返回习题)/, 'Back to exercise')
      .replace(/^练习题/, 'Practice problem')
    if (text === 'Answer') text = 'View answer'
  } else if (text === '答案') text = '查看答案'
  return { href: link.href, text }
}
const range=computed(()=>{
  const a=questions.value
  return a.length>1?a[0].number+'–'+a[a.length-1].number:a[0]?.number
})
const selected=computed(()=>{
  const i=questions.value.findIndex(q=>q.id===props.question)
  return i>=0 ? i : -1
})
const active=computed(()=>questions.value[selected.value])
const example=computed(()=>{
  const key=questions.value[0]?.number
  return key ? tr('如 ', 'e.g. ') + key : tr('输入题号', 'Enter a number')
})
const links=computed(()=>{
  if(!active.value||typeof document==='undefined')return []
  const key=CSS.escape(active.value.id)
  const linked=document.querySelectorAll<HTMLAnchorElement>('.reading-text .book-links[data-question="'+key+'"] a[href], .reading-text a.book-ref[data-question="'+key+'"]')
  if (linked.length) return Array.from(linked,linkInfo)
  const row=document.getElementById(active.value.id)?.closest('.book-row')
  return Array.from(row?.querySelectorAll<HTMLAnchorElement>('.book-links a[href]')||[],linkInfo)
})
const switchable = computed(() => props.mobile && !!questions.value.length && headings.value.length > 3)
const showNumbers = ref(false)
const long=computed(()=>questions.value.some(q=>q.number.length>=4))
const size=computed(()=>long.value?15:25)
const page = ref(0)
const start = computed(() => page.value * size.value)
const visible = computed(() => questions.value.slice(start.value, start.value + size.value))
const area = ref<HTMLElement>()
const number = ref('')
const error = ref('')
const errorText = computed(() => error.value === 'empty' ? tr('请输入题号', 'Enter a number.')
  : error.value === 'ambiguous' ? tr('请填写完整题号', 'Enter the full number.')
  : tr('本组没有这个编号（'+range.value+'）', 'No match in this group ('+range.value+').'))
const grid = ref<HTMLElement>()

function prepare() {
  const focus=raw.value.find(q=>q.id===props.question)
  group.value=focus?.section||sections.value[0]||''
  showNumbers.value = selected.value >= 0
  page.value = Math.max(0, Math.floor(selected.value / size.value))
  error.value = ''
}
defineExpose({ prepare })

watch(()=>[props.quiz,props.question] as const,([items,at],[prev])=>{
  if(items!==prev) { group.value=sections.value[0]??''; page.value=0;showNumbers.value=false;number.value=error.value='' }
  const q=raw.value.find(q=>q.id===at)
  if(q) group.value=q.section
})
watch(group,()=>{page.value=Math.max(0,Math.floor(selected.value/size.value));number.value=error.value=''})
watch(() => props.entries, () => {
  number.value = error.value = ''
  page.value = Math.max(0,Math.floor(selected.value/size.value))
})
watch([selected, () => props.current], async ([idx]) => {
  if (+idx >= 0) page.value = Math.floor(+idx / size.value)
  await nextTick()
  const list = area.value
  const selectedLink = list?.querySelector('a[aria-current="location"]') as HTMLElement | null
  if (!list || !selectedLink || props.mobile) return
  const y = selectedLink.getBoundingClientRect().top - list.getBoundingClientRect().top
  if (y < 0 || y + selectedLink.offsetHeight > list.clientHeight) {
    list.scrollTop += y - list.clientHeight * .42
  }
}, { immediate: true })

function normal(input:string){
  return input.normalize('NFKC').toLowerCase().trim().replace(/^(?:ex(?:ercise)?|problem|answer|习题|练习题?|思考题|答案|第|#)\s*/,'')
           .replace(/\s*题$/,'').replace(/[–—−]/g,'-').replace(/\s+/g,'').replace(/^0+(?=\d)/,'')
}
async function jump() {
  const key=normal(number.value)
  let list=questions.value.map((q,i)=>[normal(q.number),i] as const)
  const exact=list.filter(([n])=>n===key)
  const hits=exact.length?exact:list.filter(([n])=>/^\d+[a-z]?$/.test(key) && n.split(/[.-]/).at(-1)===key)
  if (!key || hits.length!==1) {
    error.value = !key ? 'empty' : hits.length>1 ? 'ambiguous' : 'missing'
    return
  }
  const idx=hits[0][1]
  page.value=Math.floor(idx/size.value)
  number.value=error.value=''
  await nextTick()
  grid.value?.querySelectorAll('a')[idx % size.value]?.click()
}
</script>

<template>
  <nav class="book-guide" :class="{ 'guide-sheet': mobile }" :aria-label="tr('本节目录', 'On this page')">
    <div v-if="switchable" class="guide-choice" role="group" :aria-label="tr('导航内容', 'Navigation')">
      <button type="button" :aria-pressed="!showNumbers" @click="showNumbers=false">{{ tr('小节标题', 'Headings') }}</button>
      <button type="button" :aria-pressed="showNumbers" @click="showNumbers=true">{{ lookup }}</button>
    </div>
    <template v-if="headings.length">
      <h2 v-if="!mobile">{{ tr('本节目录', 'On this page') }}</h2>
      <div v-show="!switchable || !showNumbers" ref="area" class="guide-list" :class="{ 'has-grid': questions.length }">
        <a v-for="[level,id,label] in headings" :key="id" :href="'#'+encodeURIComponent(id)"
           :aria-current="current === id ? 'location' : undefined"
           :class="{nested:level>2}" @click="emit('choose')">{{ label }}</a>
      </div>
    </template>
    <div v-if="questions.length" v-show="!switchable || showNumbers" class="guide-questions">
      <div class="guide-head">
        <h2>{{ lookup }}</h2>
        <span>{{ range }} · {{ tr(questions.length + ' 题', questions.length + ' total') }}</span>
      </div>
      <select v-if="sections.length>1" v-model="group" class="guide-group" :aria-label="tr('选择题组', 'Choose a group')">
        <option v-for="(name,i) in sections" :key="i" :value="name">{{sectionName(name)}}</option>
      </select>
      <form class="guide-jump" @submit.prevent="jump">
        <input v-model="number" type="text" maxlength="40" :placeholder="example" enterkeyhint="go"
              :aria-label="tr('输入题号', 'Enter a number')" :aria-invalid="!!error" autocomplete="off" @input="error = ''">
        <button type="submit">{{ tr('跳转', 'Go') }}</button>
      </form>
      <div v-if="error" role="status" class="guide-error">{{errorText}}</div>
      <div v-if="active" class="guide-current">
        <span>{{ tr('当前', '') + itemName(active.label) }} {{ active.number }}</span>
        <a v-for="link in links" :key="link.href" :href="link.href" @click="emit('choose')">
          {{ link.text }}
        </a>
      </div>
      <div ref="grid" class="guide-grid" :class="{long}">
        <a v-for="q in visible" :key="q.id+'-'+q.number" :href="'#'+encodeURIComponent(q.id)"
          :aria-label="itemName(q.label)+' '+q.number" :aria-current="active === q ? 'location' : undefined"
          @click="emit('choose')">{{q.number}}</a>
      </div>
      <div class="guide-page" v-if="questions.length > size">
        <button :disabled="page === 0" :aria-label="tr('前一组', 'Previous group')" @click="page--">←</button>
        <span aria-live="polite">{{ visible[0]?.number }} – {{ visible[visible.length-1]?.number }}</span>
        <button :disabled="start+size >= questions.length" :aria-label="tr('后一组', 'Next group')" @click="page++">→</button>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.book-guide {
  margin-right: 5px;
  font: 13px/1.65 var(--vp-font-family-base);
  color: var(--vp-c-text-2);
  font-variant-numeric: tabular-nums;
}
h2 { font-size: 14px; line-height: 1.6; color: var(--vp-c-text-1); font-weight: 620 }
.guide-list {
  overflow-y: auto;
  max-height: calc(100dvh - 215px);
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--vp-c-divider) transparent;
  margin-top: 10px;
  padding-right: 4px;
}
.guide-list.has-grid { max-height: clamp(132px,calc(100dvh - 542px),55dvh) }
.guide-list a {
  display: block;
  border-left: 1px solid var(--vp-c-divider);
  padding: 5px 6px 5px 13px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.guide-list .nested { padding-left: 23px }
.guide-list a:hover, .guide-page button:hover:enabled { color: var(--vp-c-brand-1) }
.guide-list [aria-current] {
  box-shadow: inset 1px 0 var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  font-weight: 560;
}
.guide-list + .guide-questions {
  margin-top: 21px;
  border-top: 1px solid var(--vp-c-divider);
  padding-top: 17px;
}
.guide-head, .guide-page, .guide-jump { display: flex; align-items: center; justify-content: space-between; gap: 8px }
.guide-head { margin-bottom: 11px }
.guide-head span, .guide-page span { font-size: 12px }
.guide-jump {
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  margin-bottom: 12px;
}
.guide-jump:focus-within { border-color: var(--vp-c-brand-1) }
.guide-jump input { min-width: 0; width: 100%; padding: 4px 0 4px 10px; line-height: 24px; color: var(--vp-c-text-1) }
.guide-jump button { padding: 5px 10px; color: var(--vp-c-brand-1); white-space: nowrap }
.guide-current {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 2px 6px;
  margin: -4px 0 8px;
}
.guide-current a { color: var(--vp-c-brand-1); font-weight: 550; padding-block: 2px }
.guide-current a:hover { text-decoration: underline; text-underline-offset: .2em }
.guide-sheet .guide-current a { padding-block: 8px }
.guide-error { color: var(--vp-c-danger-1); margin-bottom: 10px }
.guide-grid { display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 5px }
.guide-grid a {
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  text-align: center;
  border-radius: 5px;
  line-height: 30px;
  font-size: 13px;
}
.guide-grid a:hover { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1) }
.guide-grid a[aria-current] { color: var(--vp-c-bg); background: var(--vp-c-brand-1); font-weight: 650 }
.guide-page { margin-top: 6px }
.guide-page button { width: 36px; height: 32px; font-size: 17px }
.guide-page button:disabled { opacity: .3; cursor: default }
.guide-sheet { font-size: 15px; margin: 0 }
.guide-choice {
  display: flex;
  position: sticky;
  top: 55px;
  padding-block: 8px 12px;
  margin-top: -10px;
  background: var(--vp-c-bg);
}
.guide-choice button { flex: 1; padding: .48em; border-radius: 6px; }
.guide-choice button[aria-pressed="true"] {
  color: var(--vp-c-brand-1);
  font-weight: 600;
  background: var(--vp-c-brand-soft);
}
.guide-choice ~ .guide-questions { margin-top: 0; padding-top: 0; border-top: 0 }
.guide-sheet .guide-list { margin: 0; max-height: none; overflow: visible }
.guide-sheet .guide-list a { padding-block: 8px; scroll-margin-block-start: 126px }
.guide-sheet .guide-jump input { font-size: 16px; line-height: 31px }
.guide-sheet .guide-grid a { line-height: 42px; font-size: 15px }
.guide-sheet .guide-page button { height: 40px; width: 48px }
.guide-grid.long { grid-template-columns:repeat(3,minmax(0,1fr)) }
.guide-grid.long a { font-size:12px; white-space:normal; overflow-wrap:anywhere; line-height:1.35; padding:7px 2px }
.guide-group { appearance:auto; width:100%; padding:5px; margin-bottom:7px; color:var(--vp-c-text-1); background:var(--vp-c-bg-soft);border-radius:5px }
</style>
