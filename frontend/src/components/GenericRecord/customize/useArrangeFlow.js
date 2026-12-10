import { useFlowDraft } from '@/components/PageScripts/flowDraft'
import { useEventListener } from '@vueuse/core'
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'
import * as layoutSource from '@/pageScripts/layoutSource'
import {
  applyChanges,
  getArrangeMessage,
  getChangeLines,
  readDraft,
} from './arrangeFlow'

const LISTS = ['tabs', 'panelSections', 'quickActions']
const LIGHT_MS = 2000

/**
 * Ask Flow in Arrange page: Flow drafts the page script with
 * get_script_context and check_script; the layout keys its last check
 * changes land on the edit mode as unsaved changes, one undo step per ask,
 * and the items they touch light up. While Flow works the page is locked. A
 * save Flow asks for waits on the approval card, then ends the mode as Save
 * does. `customize` is useCustomizePage's.
 */
export function useArrangeFlow({ doctype, customize }) {
  const flow = useFlowDraft(doctype, { getMessage: getArrangeMessage })
  // the latest ask's outcome: { kind, lines, step }, kind one of
  // applied | undone | same | not_layout | unknown | has_errors
  const outcome = shallowRef(null)
  const undoSteps = []
  const redoSteps = []
  let sent = null
  let isRead = false
  let lightTimer = null

  const lists = computed(() =>
    Object.fromEntries(LISTS.map((list) => [list, customize.state[list]])),
  )

  function ask(request) {
    sent = customize.getScript(layoutSource)
    isRead = false
    outcome.value = null
    return flow.ask(request, {
      scriptName: customize.state.script?.name || '',
      script: sent,
    })
  }

  watch(flow.status, (status) => {
    customize.setLocked(status === 'working')
    if (status !== 'answered' && status !== 'needs_you') return
    const turn = flow.turn.value
    if (turn.saved)
      return customize.takeSave(turn.saved.rowName, turn.saved.script)
    if (!isRead) takeDraft(turn.draft)
  })

  // the last check's draft lands once per ask, also when Flow then asks to save it
  function takeDraft(draft) {
    if (!draft || !sent) return
    isRead = true
    if (draft.problems.some((problem) => problem.level === 'error')) {
      outcome.value = { kind: 'has_errors', lines: [] }
      return
    }
    const read = readDraft(lists.value, sent, draft.script)
    if (read.status !== 'changed') {
      outcome.value = { kind: read.status, lines: [] }
      return
    }
    const step = { changes: read.changes }
    applyChanges(lists.value, step.changes)
    undoSteps.push(step)
    redoSteps.length = 0
    outcome.value = {
      kind: 'applied',
      lines: getChangeLines(lists.value, step.changes),
      step,
    }
    light(step.changes)
  }

  /** Takes back the latest ask still on the page; the box's Undo and Ctrl+Z. */
  function undo() {
    const step = undoSteps.pop()
    if (!step || customize.state.isLocked) return
    applyChanges(lists.value, step.changes, 'before')
    redoSteps.push(step)
    if (outcome.value?.step === step)
      outcome.value = { ...outcome.value, kind: 'undone' }
    light(step.changes)
  }

  function redo() {
    const step = redoSteps.pop()
    if (!step || customize.state.isLocked) return
    applyChanges(lists.value, step.changes)
    undoSteps.push(step)
    if (outcome.value?.step === step)
      outcome.value = { ...outcome.value, kind: 'applied' }
    light(step.changes)
  }

  /** Lights the items the changes touch for two seconds. */
  function light(changes) {
    const names = {}
    for (const line of getChangeLines(lists.value, changes))
      names[line.list] = [...(names[line.list] || []), line.name]
    setLit(names)
    clearTimeout(lightTimer)
    lightTimer = setTimeout(() => setLit({}), LIGHT_MS)
  }

  /** Lights one line's item while the pointer is on the line. */
  function lightLine(line) {
    clearTimeout(lightTimer)
    setLit(line ? { [line.list]: [line.name] } : {})
  }

  function setLit(names) {
    for (const list of LISTS)
      if (customize.state[list]) customize.state[list].lit = names[list] || []
  }

  // Ctrl+Z and Ctrl+Shift+Z (or Ctrl+Y) step through the asks, outside a text field
  useEventListener(window, 'keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || isTyping(event.target)) return
    const key = event.key.toLowerCase()
    const isRedo = key === 'y' || (key === 'z' && event.shiftKey)
    if (key !== 'z' && !isRedo) return
    if (!(isRedo ? redoSteps : undoSteps).length) return
    event.preventDefault()
    if (isRedo) redo()
    else undo()
  })

  onBeforeUnmount(() => {
    clearTimeout(lightTimer)
    flow.chat.dispose()
  })

  return {
    flow,
    outcome,
    ask,
    undo,
    redo,
    lightLine,
    canUndo: () => undoSteps.length > 0,
  }
}

function isTyping(target) {
  return Boolean(
    target?.closest?.('input, textarea, [contenteditable="true"], .cm-editor'),
  )
}
