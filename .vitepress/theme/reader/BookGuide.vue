<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { getScrollOffset, useData, useRoute } from 'vitepress'

defineProps<{ mobile?: boolean }>()
const emit = defineEmits<{ choose: [] }>()
const { lang } = useData()
const route = useRoute()
const zh = computed(() => lang.value.startsWith('zh'))
const labels = computed(() => zh.value
  ? { nav: '本节目录', exercise: '习题速查', answer: '答案速查', input: '输入题号', go: '跳转', missing: '本节没有这个编号', prev: '前一组', next: '后一组' }
  : { nav: 'On this page', exercise: 'Exercises', answer: 'Answers', input: 'Number', go: 'Go', missing: 'Number not found', prev: 'Previous group', next: 'Next group' })

type Heading = { id: string; label: string; level: number }
type Entry = { id: string; number: string }
type Group = { kind: 'exercise' | 'answer'; entries: Entry[]; page: number; input: string; error: boolean }
const headings = shallowRef<Heading[]>([])
const groups = ref<Group[]>([])
const current = ref('')
const size = 25
const visible = (g: Group) => g.entries.slice(g.page * size, (g.page + 1) * size)
const hash = (id: string) => '#' + encodeURIComponent(id).replace(/\*/g, '%2A')
const normalize = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/^0+(?=\d)/, '')
const numbered = /^(习题|练习题?|问题|答案|解答|exercises?|problems?|questions?|answers?|solutions?)\s*(\d+(?:\.\d+)*[a-z]?(?:\s*[,、]\s*\d+(?:\.\d+)*[a-z]?)*)$/i

let article: HTMLElement | null = null
let nodes: HTMLElement[] = []
let frame = 0

function scan() {
  article?.removeEventListener('scroll', schedule)
  article = document.querySelector<HTMLElement>('.VPDoc .main .vp-doc')
  article?.addEventListener('scroll', schedule, { passive: true })
  nodes = Array.from(article?.querySelectorAll<HTMLElement>('h2[id],h3[id],h4[id],h5[id],h6[id]') ?? [])
    .filter(el => el.id && !el.closest('.ignore-header, .bilingual-peer-pane'))
  const outline: Heading[] = []
  const index: Group[] = []
  for (const [i, el] of nodes.entries()) {
    const copy = el.cloneNode(true) as HTMLElement
    copy.querySelectorAll('.header-anchor, .ignore-header, .katex-html, annotation').forEach(n => n.remove())
    const label = copy.textContent?.replace(/\u200b/g, '').trim()
    if (!label) continue
    const match = numbered.exec(label.normalize('NFKC'))
    if (!match) {
      outline.push({ id: el.id, level: Number(el.tagName[1]), label })
      continue
    }
    // Legacy Markdown sometimes puts an empty link before the heading
    // instead of assigning a custom ID directly with {#...}.
    const prev = el.previousElementSibling
    const anchor = prev?.matches('p') && !prev.textContent?.trim()
      ? prev.querySelector<HTMLElement>(':scope > a[id]:only-child:empty')
      : prev instanceof HTMLElement && prev.matches('a[id]:empty') ? prev : null
    if (anchor?.id) nodes[i] = anchor
    const id = nodes[i].id
    // Several numbers can share an answer, and the same page may
    // contain both questions and their solutions.
    const kind = /^(答案|解答|answers?|solutions?)$/i.test(match[1]) ? 'answer' : 'exercise'
    let group = index.find(g => g.kind === kind)
    if (!group) {
      group = { kind, entries: [], page: 0, input: '', error: false }
      index.push(group)
    }
    for (const number of match[2].split(/\s*[,、]\s*/)) group.entries.push({ id, number })
  }
  headings.value = outline
  groups.value = index
  current.value = ''
  update()
}

function update() {
  if (!article || !nodes.length) return
  const split = document.documentElement.classList.contains('bilingual-split')
  const top = split ? article.getBoundingClientRect().top + 12 : getScrollOffset()
  const bottom = split ? article.getBoundingClientRect().bottom : window.innerHeight
  let low = 0, high = nodes.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (nodes[mid].getBoundingClientRect().top <= top + 2) low = mid + 1
    else high = mid
  }
  // A jump near the end of the article may hit the scroll limit.
  let id = nodes[low - 1]?.id ?? ''
  const atEnd = split ? article.scrollTop + article.clientHeight >= article.scrollHeight - 2
    : window.scrollY + bottom >= document.documentElement.scrollHeight - 2
  if (atEnd && location.hash) {
    const target = nodes.find(n => hash(n.id) === location.hash)
    const y = target?.getBoundingClientRect().top
    if (target && y !== undefined && y >= top - 2 && y < bottom) id = target.id
  }
  if (id === current.value) return
  current.value = id
  for (const g of groups.value) {
    if (visible(g).some(e => e.id === id)) continue
    const i = g.entries.findIndex(e => e.id === id)
    if (i >= 0) g.page = Math.floor(i / size)
  }
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; update() })
}
onMounted(() => {
  scan()
  watch(() => route.path, scan, { flush: 'post' })
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('hashchange', schedule)
  window.addEventListener('resize', schedule)
})
onBeforeUnmount(() => {
  article?.removeEventListener('scroll', schedule)
  cancelAnimationFrame(frame)
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('hashchange', schedule)
  window.removeEventListener('resize', schedule)
})

function choose(event: MouseEvent, id: string) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  current.value = id
  emit('choose')
}

async function jump(g: Group, event: Event) {
  const form = event.currentTarget as HTMLFormElement
  const key = normalize(g.input)
  const i = g.entries.findIndex(e => normalize(e.number) === key)
  if (i < 0) {
    g.error = true
    return
  }
  g.page = Math.floor(i / size)
  g.input = ''
  g.error = false
  await nextTick()
  // Use the same anchor event for VitePress and the paired pane's hash sync.
  form.closest('.guide-questions')?.querySelectorAll<HTMLAnchorElement>('.guide-grid a')[i % size]?.click()
}
</script>

<template>
  <nav v-if="groups.length || (mobile && headings.length)" class="book-guide"
    :class="{ 'guide-sheet': mobile }" :aria-label="labels.nav">
    <div v-if="mobile && headings.length" class="guide-list">
      <a v-for="h in headings" :key="h.id" :href="hash(h.id)"
        :style="{ paddingInlineStart: (h.level - 1) * 12 + 'px' }"
        :aria-current="current === h.id ? 'location' : undefined"
        @click="choose($event, h.id)">{{ h.label }}</a>
    </div>
    <section v-for="g in groups" :key="g.kind" class="guide-questions" :aria-label="labels[g.kind]">
      <div class="guide-head">
        <strong>{{ labels[g.kind] }}</strong>
        <span>{{ g.entries.length }}{{ zh ? ' 题' : '' }}</span>
      </div>
      <form class="guide-jump" @submit.prevent="jump(g, $event)">
        <input v-model="g.input" type="text" autocomplete="off" :placeholder="labels.input"
          :aria-label="labels[g.kind] + ' ' + labels.input" :aria-invalid="g.error" @input="g.error = false">
        <button type="submit">{{ labels.go }}</button>
      </form>
      <div role="status" class="guide-error">{{ g.error ? (g.input.trim() ? labels.missing : labels.input) : '' }}</div>
      <div class="guide-grid">
        <a v-for="(e, i) in visible(g)" :key="i" :href="hash(e.id)"
          :aria-label="labels[g.kind] + ' ' + e.number"
          :aria-current="current === e.id ? 'location' : undefined"
          @click="choose($event, e.id)">{{ e.number }}</a>
      </div>
      <div v-if="g.entries.length > size" class="guide-page">
        <button type="button" :aria-label="labels.prev" :disabled="!g.page" @click="g.page--">←</button>
        <span aria-live="polite">{{ visible(g)[0].number }} – {{ visible(g).at(-1)?.number }}</span>
        <button type="button" :aria-label="labels.next" :disabled="(g.page + 1) * size >= g.entries.length" @click="g.page++">→</button>
      </div>
    </section>
  </nav>
</template>

<style scoped>
.book-guide { color: var(--vp-c-text-2); font: 13px/1.6 var(--vp-font-family-base); font-variant-numeric: tabular-nums; margin-block: 16px }
.book-guide :is(a,button,input):focus-visible { outline: 2px solid var(--vp-c-brand-1); outline-offset: 1px }
.guide-sheet { font-size: 15px; margin: 0 }
.guide-list a { display: block; padding-block: 9px; overflow-wrap: anywhere; border-inline-start: 1px solid var(--vp-c-divider) }
.guide-list a[aria-current] { border-color: currentColor; color: var(--vp-c-brand-1); font-weight: 600 }
.guide-questions:not(:first-child) { border-top: 1px solid var(--vp-c-divider); margin-top: 16px; padding-top: 16px }
.guide-head, .guide-jump, .guide-page { display: flex; align-items: center; justify-content: space-between; gap: 6px }
.guide-head strong { color: var(--vp-c-text-1); font-size: 1.08em }
.guide-jump { margin-block: 10px; border: 1px solid var(--vp-c-divider); border-radius: 6px }
.guide-jump input { padding: 5px 8px; min-width: 0; width: 100%; color: var(--vp-c-text-1); background: transparent }
.guide-jump button { padding: 5px 10px; white-space: nowrap; color: var(--vp-c-brand-1) }
.guide-error:not(:empty) { margin-bottom: 8px; color: var(--vp-c-danger-1) }
.guide-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 5px }
.guide-grid a { display: grid; place-items: center; min-height: 31px; border-radius: 5px; background: var(--vp-c-bg-soft); overflow-wrap: anywhere }
.guide-grid a:hover, .guide-list a:hover, .guide-page button:enabled:hover { background: var(--vp-c-brand-soft); color: var(--vp-c-brand-1) }
.guide-grid a[aria-current] { background: var(--vp-c-brand-1); color: var(--vp-c-bg); font-weight: 650 }
.guide-page { margin-top: 6px }
.guide-page button { font-size: 18px; width: 40px; min-height: 32px }
.guide-page button:disabled { opacity: .35; cursor: default }
.guide-sheet .guide-jump input { font-size: 16px }
.guide-sheet :is(.guide-grid a, button, input) { min-height: 44px }
</style>
