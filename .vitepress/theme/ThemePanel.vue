<script setup>
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import TkPopover from 'vitepress-theme-teek/es/components/common/popover/src/index.vue2.mjs'
import { localeContextKey } from 'vitepress-theme-teek/es/composables/use-locale.mjs'
import { en, zhCn } from 'vitepress-theme-teek/es/locale/index.mjs'
import { useBookUI } from './book-ui'

defineOptions({ inheritAttrs: false })
const { english, tr } = useBookUI()
// Use Teek's reactive locale for its controls and teleported help popovers.
// The built-in English copy calls color spread "Speed" and some headings
// are too long for the panel. Keep the package dictionaries immutable.
const defaults = en.tk.themeEnhance
const themeEnhance = {
  ...defaults,
  layoutSwitch: {
    ...defaults.layoutSwitch,
    title: 'Page layout',
    helpDesc: 'Choose how the sidebar and text fit your screen.',
    fullWidthTipTitle: 'Full width',
    fullWidthHelpTipContent: 'Use all available space for the sidebar and text.',
    sidebarWidthAdjustableOnlyTipTitle: 'Adjust page width',
    sidebarWidthAdjustableOnlyHelpTipContent: 'Adjust the overall page width while keeping the text width fixed.',
    bothWidthAdjustableTipTitle: 'Adjust both widths',
    bothWidthAdjustableHelpTipContent: 'Adjust the page width and text width independently.',
    originalWidthTipTitle: 'Reading layout',
    originalWidthHelpTipContent: 'Use the text width selected in Reading settings.',
  },
  pageLayoutMaxWidth: {
    title: 'Maximum page width',
    helpDesc: 'Set how much of the screen the page can use.',
    helpTipTitle: 'Page width', helperTipTitle: 'Maximum page width',
    helpTipContent: 'Drag the slider to adjust the page, including the sidebar.',
  },
  docLayoutMaxWidth: {
    title: 'Maximum text width',
    helpDesc: 'Set how much space the reading column can use.',
    helpTipTitle: 'Text width', helperTipTitle: 'Maximum text width',
    helpTipContent: 'Drag the slider to adjust the reading column.',
  },
  themeColor: {
    ...defaults.themeColor,
    title: 'Accent color', speedLabel: 'Tint', label: 'Colors', tip: 'Choose an accent color',
    helpDesc: 'The accent color highlights links and active controls.',
    helpTipTitle: 'Colors',
    helpTipContent: 'Select a swatch to change the accent color.',
    customizeHelpTipTitle: 'Tint',
    customizeHelpTipContent: 'Turn on Tint to apply the accent color to backgrounds and text too.',
  },
  spotlight: {
    ...defaults.spotlight,
    helpDesc: 'Highlight the passage under the pointer as you read.',
  },
  spotlightStyles: {
    title: 'Spotlight style', helpDesc: 'Choose how to highlight a passage.',
    asideTipTitle: 'Bar', asideHelpTipContent: 'Show a bar beside the passage.',
    underTipTitle: 'Highlight', underHelpTipContent: 'Shade the background of the passage.',
  },
}
const panelEnglish = { ...en, tk: { ...en.tk, themeEnhance } }
provide(localeContextKey, computed(() => english.value ? panelEnglish : zhCn))
const open = ref(false)
const right = ref('auto')

function activate(event) {
  if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey ||
      !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) open.value = !open.value
}

let dispose
onMounted(() => {
  const trigger = document.getElementById('reader-theme-trigger')
  const panel = document.querySelector('#tk-popover-container .tk-theme-enhance__popover')
  if (!trigger || !panel) return
  panel.id = 'reader-theme-panel'
  panel.setAttribute('role', 'dialog')

  // Vue owns visibility. Only watch for dismissal while this panel is open.
  watch(open, (shown, _, onCleanup) => {
    if (!shown) return
    const outside = new AbortController()
    const capture = { capture: true, signal: outside.signal }
    // Teek's debounced viewport width is initially Infinity on remount.
    // Keep the panel aligned even if clicked just after a breakpoint.
    const align = () => {
      const edge = document.documentElement.clientWidth - trigger.getBoundingClientRect().right
      right.value = Math.max(10, edge + 10) + 'px'
    }
    align()
    window.addEventListener('resize', align, capture)
    // The question marks teleport their hints outside the panel. A hint
    // must not take keyboard focus or dismiss its parent just by hovering.
    const keepFocus = e => {
      if (e.target.querySelector(':scope > .tk-theme-enhance__helper__popup')) e.preventDefault()
    }
    document.addEventListener('focus-trap.focus-after-trapped', keepFocus, capture)
    document.addEventListener('focus-trap.focus-after-released', keepFocus, capture)
    const dismiss = e => {
      if (!trigger.contains(e.target) && !panel.contains(e.target)) open.value = false
    }
    document.addEventListener('pointerdown', dismiss, capture)
    document.addEventListener('focusin', dismiss, capture)
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      open.value = false
      trigger.focus({ preventScroll: true })
    }, capture)
    window.addEventListener('hashchange', () => { open.value = false }, capture)
    onCleanup(() => outside.abort())
  })

  // Teek renders hidden radio inputs and non-native switches. Keep its
  // original inputs, storage and Tab loop, including after a layout change.
  const radio = 'input[type=radio]', range = 'input[type=range]'
  const toggle = '.tk-theme-enhance__switch', chip = '.color-list > li'
  const all = (selector, root = panel) => Array.from(root.querySelectorAll(selector))
  const title = el => el.closest('.tk-theme-enhance__content > div')
    ?.querySelector('.tk-theme-enhance__title')?.getAttribute('aria-label')
  const attr = (node, key, value) => {
    if (node.getAttribute(key) !== String(value)) node.setAttribute(key, String(value))
  }
  function percent(el) {
    const value = Math.ceil(el.valueAsNumber / 100) + '%'
    attr(el, 'aria-valuetext', value)
    attr(el, 'aria-description', tr('当前上限 ', 'Current maximum ') + value)
  }
  function refresh() {
    attr(panel, 'aria-label', tr('主题增强', 'Theme settings'))
    for (const icon of all('.tk-theme-enhance__title .tk-icon,.tk-segmented-item__content')) attr(icon, 'aria-hidden', true)
    for (const group of all('fieldset.tk-segmented')) {
      const label = title(group) || tr('阅读设置', 'Reading settings')
      attr(group, 'aria-label', label)
      for (const input of all(radio, group)) {
        attr(input, 'name', 'reader-theme-' + label)
        attr(input, 'aria-label', input.closest('label').title)
        attr(input, 'tabindex', input.checked && !input.disabled ? 0 : -1)
      }
    }
    for (const el of all(range)) {
      const label = title(el)
      if (label) {
        attr(el, 'aria-label', label)
        attr(el.closest('.tk-input-slide'), 'aria-label', label)
      }
      percent(el)
    }
    for (const el of all(toggle)) {
      attr(el, 'role', 'switch')
      attr(el, 'tabindex', 0)
      attr(el, 'aria-label', tr('主题色扩散', 'Tint backgrounds and text'))
      attr(el, 'aria-checked', el.classList.contains('is-checked'))
    }
    for (const list of all('.color-list')) {
      attr(list, 'role', 'radiogroup')
      attr(list, 'aria-label', list.previousElementSibling?.textContent || tr('主题色板', 'Accent colors'))
      const items = all('li', list)
      const chosen = items.find(el => el.querySelector('.color-wrapper.is-active'))
      for (const el of items) {
        attr(el, 'role', 'radio')
        attr(el, 'aria-checked', el === chosen)
        attr(el, 'tabindex', el === (chosen || items[0]) ? 0 : -1)
      }
    }
  }
  const controller = new AbortController()
  const listen = (type, handler) => panel.addEventListener(type, handler, { signal: controller.signal })
  listen('focus-trap.focus-after-trapped', e => {
    e.preventDefault()
    refresh()
    all('input[type=radio]:checked:not(:disabled),.tk-theme-enhance__switch,.color-list [tabindex="0"]')
      .find(el => el.getClientRects().length)?.focus({ preventScroll: true })
  })
  // Escape restores the trigger. An outside click keeps its own focus.
  listen('focus-trap.focus-after-released', e => e.preventDefault())
  listen('focusin', e => {
    // Scrolling a short panel must not scroll the article beneath it.
    const item = (e.target.closest('label') || e.target).getBoundingClientRect()
    const box = panel.getBoundingClientRect()
    if (item.top < box.top + 8) panel.scrollTop += item.top - box.top - 8
    else if (item.bottom > box.bottom - 8) panel.scrollTop += item.bottom - box.bottom + 8
  })
  listen('input', e => { if (e.target.matches(range)) percent(e.target) })
  listen('keydown', e => {
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return
    const el = e.target, key = e.key
    if (key === 'Tab' && !e.defaultPrevented) {
      // A hovered hint pauses Teek's parent trap. Preserve the two Tab
      // boundaries even if the pointer is resting on a question mark.
      const items = all('input,button,a[href],[tabindex]')
        .filter(item => item.tabIndex >= 0 && !item.disabled && item.getClientRects().length)
      const first = items[0], last = items[items.length - 1]
      if (el === (e.shiftKey ? first : last)) {
        e.preventDefault()
        const next = e.shiftKey ? last : first
        next.focus({ preventScroll: true })
      }
    } else if (el.matches(chip) && ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End'].includes(key)) {
      e.preventDefault()
      e.stopPropagation()
      const list = all('li', el.parentElement), n = list.length
      const delta = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
      const next = list[key === 'Home' ? 0 : key === 'End' ? n - 1 : (list.indexOf(el) + delta + n) % n]
      next.focus({ preventScroll: true })
      next.click()
    } else if ((key === 'Enter' && el.matches(radio)) || (['Enter', ' '].includes(key) && el.matches(toggle + ',' + chip))) {
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) el.click()
    }
  })
  const controls = new MutationObserver(refresh)
  watch(english, refresh, { flush: 'post' })
  controls.observe(panel.querySelector('.tk-theme-enhance__content'), {
    subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'checked']
  })
  refresh()
  dispose = () => { controls.disconnect(); controller.abort() }
})
onBeforeUnmount(() => dispose?.())
</script>

<template>
  <!-- Teek 1.6.3 also toggles on touchstart. A completed tap already
       generates a click, and a cancelled swipe must not toggle at all. -->
  <TkPopover v-bind="$attrs" v-model="open" trigger="click" :popper-style="{ right, left: 'auto' }"
    id="reader-theme-trigger" role="button" tabindex="0" :aria-label="tr('主题增强', 'Theme settings')"
    aria-haspopup="dialog" aria-controls="reader-theme-panel" :aria-expanded="open"
    @touchstart.capture="event => event.stopImmediatePropagation()" @keydown="activate">
    <template #reference><slot name="reference" /></template>
    <slot />
  </TkPopover>
</template>

<style>
.VPNav .tk-theme-enhance[role=button] { cursor: pointer }
#reader-theme-panel .tk-segmented-item > input[type=radio] {
  display: block !important;
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: 0;
  padding: 0;
  clip-path: inset(50%);
  pointer-events: none;
}
.VPNav .tk-theme-enhance[role=button]:focus-visible .tk-icon,
#reader-theme-panel :is([role=switch],li[role=radio],input[type=range]):focus-visible,
#reader-theme-panel label.tk-segmented-item:has(> input:focus-visible) {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
  border-radius: 5px;
}
#reader-theme-panel { max-height: calc(100dvh - 78px); overflow-y: auto; overscroll-behavior: contain }
#reader-theme-panel :focus-visible { scroll-margin-block: 8px }
</style>
