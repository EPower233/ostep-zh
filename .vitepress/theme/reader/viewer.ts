import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useData, useRoute } from 'vitepress'
import './viewer.css'

const pane = ':is(.vp-doc,.bilingual-peer-pane)'
const excluded = 'a,button,input,textarea,select,summary,dialog,[role="button"],[role="link"],[contenteditable="true"],[data-no-preview],.no-preview,.VPLocalSearchBox'

export function useViewer(
  kind: 'math' | 'plate',
  selector: string,
  eligible: (element: HTMLElement, pane: HTMLElement) => boolean,
  open: (element: HTMLElement) => void,
  leave: () => void,
) {
  const { lang } = useData()
  const route = useRoute()
  const zh = computed(() => lang.value.startsWith('zh'))
  const targets = new Map<HTMLElement, () => void>()
  let resize: ResizeObserver
  let mutations: MutationObserver
  let events: AbortController
  let frame = 0
  let delay: ReturnType<typeof setTimeout>
  let selecting = false

  function mark(el: HTMLElement) {
    const attrs: Record<string, string> = { 'data-book-viewer': kind, 'aria-haspopup': 'dialog', tabindex: '0' }
    const previous = Object.keys(attrs).map(name => [name, el.getAttribute(name)] as const)
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value)
    targets.set(el, () => {
      for (const [name, value] of previous) {
        if (value === null) el.removeAttribute(name)
        else el.setAttribute(name, value)
      }
      targets.delete(el)
    })
  }

  // Batch DOM reads before changing any inline layout. Peer HTML may arrive
  // after navigation and both columns can resize independently.
  function refresh() {
    frame = 0
    const next = new Set<HTMLElement>()
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const root = el.closest<HTMLElement>(pane)
      if (root && !el.closest(excluded) && !el.querySelector('a,button') && eligible(el, root)) next.add(el)
    }
    for (const [el, undo] of targets) if (!next.has(el)) undo()
    for (const el of next) if (!targets.has(el)) mark(el)
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(refresh)
  }
  function observe() {
    resize.disconnect()
    document.querySelectorAll(pane).forEach(el => resize.observe(el))
    schedule()
  }

  function activate(event: MouseEvent | KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (!(event.target instanceof Element) || event.target.closest(excluded)) return
    const el = event.target.closest<HTMLElement>('[data-book-viewer="' + kind + '"]')
    if (!el || !targets.has(el)) return
    if (event instanceof KeyboardEvent) {
      if (event.target !== el || event.isComposing || !['Enter', ' '].includes(event.key)) return
      event.preventDefault()
      if (!event.repeat && (event.key === ' ') === (event.type === 'keyup')) open(el)
      return
    }
    if (event.button || event.detail > 1 || (kind === 'math' && event.detail && selecting)) return
    // Leave double-click and drag selection available for typeset text.
    if (kind === 'math' && event.detail && (event as PointerEvent).pointerType !== 'touch') {
      const { clientX, clientY } = event
      delay = setTimeout(() => {
        if (el.contains(document.elementFromPoint(clientX, clientY)) && window.getSelection()?.isCollapsed) open(el)
      }, 240)
    } else open(el)
  }
  function close() {
    clearTimeout(delay)
    leave()
  }

  watch(() => route.path, close)
  onMounted(() => {
    events = new AbortController()
    const { signal } = events
    resize = new ResizeObserver(schedule)
    mutations = new MutationObserver(records => {
      for (const { target, addedNodes, removedNodes } of records) {
        if (target instanceof Element && target.closest('dialog')) continue
        const inside = target instanceof Element && target.closest(pane)
        for (const node of [...addedNodes, ...removedNodes]) {
          if (!(node instanceof Element)) continue
          if (node.matches(pane) || node.querySelector(pane)) return observe()
          if (inside && (node.matches(selector) || node.querySelector(selector))) schedule()
        }
      }
    })
    mutations.observe(document.body, { childList: true, subtree: true })
    observe()
    document.fonts.addEventListener('loadingdone', schedule, { signal })
    if (kind === 'plate') document.addEventListener('load', event => {
      if (event.target instanceof HTMLImageElement && event.target.closest(pane)) schedule()
    }, { signal, capture: true })
    document.addEventListener('pointerdown', () => {
      clearTimeout(delay)
      selecting = !window.getSelection()?.isCollapsed
    }, { signal })
    document.addEventListener('click', activate, { signal })
    document.addEventListener('keydown', activate, { signal })
    document.addEventListener('keyup', activate, { signal })
    window.addEventListener('pagehide', close, { signal })
    window.addEventListener('hashchange', close, { signal })
  })
  onBeforeUnmount(() => {
    events?.abort()
    mutations?.disconnect()
    resize?.disconnect()
    cancelAnimationFrame(frame)
    for (const undo of targets.values()) undo()
    close()
  })
  return zh
}
