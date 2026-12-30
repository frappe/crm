import { createFlowChat } from '@/components/FlowChat/askFlow'
import { computed, shallowRef, triggerRef } from 'vue'

const SKILL = 'crm/automations'
const CAPABILITIES = 'frappe.automation_engine.api.get_automation_capabilities'
const VALIDATE = 'frappe.automation_engine.api.validate_action_params'
const INSERT = 'frappe.client.insert'
const SAVE = 'frappe.client.save'
const ENDED = { done: 'answered', aborted: 'stopped', error: 'error' }

export function getAutomationFlowMessage(request, automationName = '') {
  const task = automationName
    ? `Edit the existing Automation Flow named "${automationName}". Read it first with frappe.client.get, preserve everything I do not ask to change, and save the whole document with frappe.client.save.`
    : 'Create a new workflow automation. Create the flow disabled.'
  return [
    `From CRM's Workflow Automations page: ${task} Follow the ${SKILL} skill if it is available (load it once per chat). Discover the site's capabilities, validate every action, and let me approve the write.`,
    request.trim(),
  ].join('\n\n')
}

export function readAutomationFlowTurn(rows) {
  const start = rows.findLastIndex((row) => row.type === 'user_message')
  const entries = start < 0 ? rows : rows.slice(start)
  const turn = { steps: [], saved: null, status: 'working' }
  const results = {}

  for (const entry of entries) {
    if (entry.subagent_id) continue
    if (entry.type === 'tool_result') results[entry.tool_call_id] = entry
  }
  for (const entry of entries) {
    if (entry.subagent_id) continue
    readEntry(turn, entry, results)
  }
  return turn
}

function readEntry(turn, entry, results) {
  if (entry.type === 'assistant_message') {
    for (const block of entry.content || []) {
      if (block.type !== 'tool_call') continue
      turn.steps.push(readStep(turn, block, results[block.id]))
    }
  } else if (entry.type === 'run_started') {
    turn.status = 'working'
  } else if (entry.type === 'run_error') {
    turn.status = 'error'
  } else if (entry.type === 'run_ended' && turn.status !== 'error') {
    turn.status = ENDED[entry.reason] || 'needs_you'
  }
}

function readStep(turn, block, result) {
  const { method, action, args = {} } = block.arguments || {}
  const path = method || action || ''
  const output = result ? parseResult(result) : null
  if (
    [INSERT, SAVE].includes(path) &&
    args.doc?.doctype === 'Automation Flow' &&
    output?.name
  ) {
    turn.saved = {
      name: output.name,
      title: output.title || args.doc.title || output.name,
      document_type: output.document_type || args.doc.document_type || '',
      enabled: Boolean(output.enabled),
      created: path === INSERT,
    }
  }
  return {
    id: block.id,
    tool: block.name,
    method: path.split('.').pop(),
    done: Boolean(result),
    failed: Boolean(result?.is_error),
  }
}

function parseResult(result) {
  try {
    return JSON.parse(result.content).result || null
  } catch {
    return null
  }
}

const AUTOMATION_STEPS = [
  CAPABILITIES.split('.').pop(),
  VALIDATE.split('.').pop(),
]

export function getShownAutomationSteps(steps) {
  const shown = new Map()
  for (const step of steps) {
    if (step.done && !step.failed && AUTOMATION_STEPS.includes(step.method))
      shown.set(step.method, step)
  }
  const current = steps.at(-1)
  const now = current && !current.done ? current : { id: 'working' }
  shown.delete(now.method)
  return [...shown.values(), now]
}

export function useAutomationFlow() {
  const rows = shallowRef([])
  const chat = createFlowChat({
    onRow: (row) => {
      rows.value.push(row)
      triggerRef(rows)
    },
  })
  const turn = computed(() => readAutomationFlowTurn(rows.value))
  const status = computed(() => {
    const shown = chat.state.status
    if (shown === 'loading') return 'working'
    if (shown === 'answered' && turn.value.status === 'stopped')
      return 'stopped'
    return shown
  })

  function ask(request, automationName = '') {
    rows.value = []
    return chat.ask(request, {
      followUp: Boolean(chat.state.session),
      message: getAutomationFlowMessage(request, automationName),
    })
  }

  return { chat, state: chat.state, turn, status, ask }
}
