import { computed, ref } from 'vue'
import * as tabMoves from './tabMoves'

/**
 * The tabs of a form part in the Customize dialog: which one is open (the
 * editing area shows its sections), which one is named in place, and the tab
 * moves (tabMoves.js). `state` and `selection` are useLayoutEditor's; the
 * Side panel has no tabs, so its open tab is null and every section shows.
 * `newSection` is what a new tab's first section is made of.
 */
export function useLayoutTabs(state, selection, newSection) {
  const openName = ref(null)
  const openTab = computed(
    () =>
      state.tabs.find((tab) => tab.name === openName.value) ||
      state.tabs[0] ||
      null,
  )
  /** The open tab's sections: what the editing area draws. */
  const shown = computed(() =>
    openTab.value
      ? tabMoves.sectionsOf(state.sections, openTab.value.name)
      : state.sections,
  )
  const hasRow = computed(() => tabMoves.hasTabRow(state.tabs))
  const selectedTab = computed(() =>
    selection.value?.kind === 'tab'
      ? state.tabs.find((tab) => tab.name === selection.value.name)
      : null,
  )
  /** The name of the tab whose label is edited in place. */
  const renaming = ref(null)

  const indexOf = (tab) => state.tabs.indexOf(tab)
  const open = (tab) => (openName.value = tab?.name ?? null)

  /** A click: opens the tab; a click on the open tab selects it. */
  function click(tab) {
    if (openTab.value === tab) select(tab)
    else {
      if (selection.value?.kind === 'tab') selection.value = null
      open(tab)
    }
  }

  function select(tab) {
    open(tab)
    selection.value = { kind: 'tab', name: tab.name }
  }

  /** Opens the tab a section is on, so what is selected there is in view. */
  function reveal(section) {
    if (section && openTab.value && section.tab !== openTab.value.name)
      openName.value = section.tab
  }

  const rename = {
    start: (tab) => {
      open(tab)
      renaming.value = tab.name
    },
    save: (tab, label) => {
      tab.label = label
      renaming.value = null
    },
    cancel: () => (renaming.value = null),
  }

  /** A new tab after `afterTab` (last without one): open, its name ready to type over. */
  function add(afterTab) {
    const { name } = tabMoves.addTab(
      state.tabs,
      state.sections,
      afterTab ? indexOf(afterTab) : null,
      { label: __('New tab'), section: newSection() },
    )
    const tab = state.tabs.find((item) => item.name === name)
    selection.value = null
    rename.start(tab)
    return tab
  }

  function remove(tab) {
    const index = indexOf(tab)
    tabMoves.removeTab(state.tabs, state.sections, tab.name)
    selection.value = null
    if (openName.value === tab.name) open(state.tabs[Math.max(index - 1, 0)])
  }

  function move(tab, by) {
    tabMoves.moveTab(state.tabs, indexOf(tab), by)
  }

  function canMove(tab, by) {
    const to = indexOf(tab) + by
    return to >= 0 && to < state.tabs.length
  }

  /** Moves a section to the end of `tab`; the editing area stays on the open tab. */
  function moveSection(section, tab) {
    tabMoves.moveSectionToTab(state.sections, section, tab.name)
    selection.value = null
  }

  /** What leaves the layout with a tab: its section and field counts. */
  function getContents(tab) {
    const sections = tabMoves.sectionsOf(state.sections, tab.name)
    const fields = sections.flatMap((section) =>
      section.columns.flatMap((column) => column.fields),
    )
    return { sections: sections.length, fields: fields.length }
  }

  /** Moves a field to the end of `tab`; the editing area stays on the open tab. */
  function moveField(fieldname, tab) {
    tabMoves.moveFieldToTab(state.sections, fieldname, tab.name, newSection())
    selection.value = null
  }

  return {
    openTab,
    shown,
    hasRow,
    selectedTab,
    renaming,
    rename,
    open,
    click,
    select,
    reveal,
    add,
    remove,
    move,
    canMove,
    moveSection,
    moveField,
    getContents,
    order: (names) => tabMoves.orderTabs(state.tabs, names),
    siblingsOf: (section) => tabMoves.sectionsOf(state.sections, section.tab),
  }
}
