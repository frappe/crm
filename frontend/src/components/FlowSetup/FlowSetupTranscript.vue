<template>
  <div ref="scroller" class="overflow-y-auto">
    <div ref="content" class="mx-auto w-full max-w-[672px] px-4 pt-1">
      <div class="flex h-7 items-center gap-1.5 text-sm text-ink-gray-5">
        <FlowIcon class="size-3.5" />Flow
      </div>
      <div v-for="(row, index) in rows" :key="row.id">
        <!-- a finished step: one line, with Change -->
        <div
          class="grid"
          :class="[FOLD, row.isOpen ? CLOSED : OPENED]"
          :inert="row.isOpen"
        >
          <div class="min-h-0 overflow-hidden">
            <!-- the whole row opens its exchange, or reopens the step when it has none -->
            <div
              class="group -ms-2 flex h-9 items-center gap-1 text-base"
              :class="{
                'cursor-pointer': row.messages.length || row.canChange,
              }"
              @click="openRow(row)"
            >
              <Button
                v-if="row.messages.length"
                variant="ghost"
                :icon="
                  expanded[row.id]
                    ? 'lucide-chevron-down'
                    : 'lucide-chevron-right'
                "
                :label="row.label"
                :aria-expanded="Boolean(expanded[row.id])"
                @click.stop="toggle(row)"
              />
              <!-- after a reload a step has no exchange to show: keep its lane -->
              <span v-else class="size-7 shrink-0" />
              <span class="w-20 shrink-0 truncate text-ink-gray-5">
                {{ row.label }}
              </span>
              <span
                class="min-w-0 flex-1 truncate text-ink-gray-8"
                :title="row.detail"
              >
                {{ row.summary }}
              </span>
              <Button
                v-if="row.canChange"
                variant="ghost"
                :label="__('Change')"
                :aria-label="__('Change {0}', [row.label])"
                :class="QUIET"
                @click.stop="setup.startChange(row.piece)"
              />
            </div>
          </div>
        </div>
        <!-- the step's exchange: open while it runs, or shown from its line -->
        <div
          class="grid"
          :class="[FOLD, row.isOpen || expanded[row.id] ? OPENED : CLOSED]"
          :inert="!row.isOpen && !expanded[row.id]"
        >
          <div class="min-h-0 overflow-hidden">
            <TransitionGroup
              tag="div"
              :class="row.isOpen ? (index ? 'pt-3' : '') : 'pb-3 ps-7'"
              :enter-active-class="RISE_IN"
              :enter-from-class="RISE_FROM"
            >
              <FlowSetupMessage
                v-for="(message, at) in row.messages"
                :key="message.id"
                :message="message"
                :first="at === 0"
              />
            </TransitionGroup>
          </div>
        </div>
      </div>

      <Transition :enter-active-class="RISE_IN" :enter-from-class="RISE_FROM">
        <div
          v-if="state.typing"
          class="mt-5 flex h-6 items-center gap-1"
          role="status"
          :aria-label="__('Flow is typing')"
        >
          <FlowIcon class="me-1 size-4 text-ink-gray-5" />
          <span
            v-for="dot in 3"
            :key="dot"
            class="size-1.5 animate-pulse rounded-full bg-surface-gray-6 motion-reduce:animate-none"
            :style="{ animationDelay: dot * 160 + 'ms' }"
          />
        </div>
      </Transition>

      <FlowSetupDown v-if="(state.down || state.retryFirst) && !state.typing" />

      <!-- the open piece, at the bottom; it still saves while Flow is away.
           It folds away while Flow applies its save in the preview, and stays
           mounted: a piece with a next stage (the form's embed) opens again. -->
      <Transition :enter-active-class="RISE_IN" :enter-from-class="RISE_FROM">
        <div
          v-if="state.open"
          :key="pieceKey"
          class="grid"
          :class="[FOLD, state.working ? CLOSED : OPENED]"
          :inert="Boolean(state.working)"
        >
          <div class="-mx-3 min-h-0 overflow-hidden px-3 pb-1">
            <component :is="getPiece(state.open.key).component" />
          </div>
        </div>
      </Transition>

      <div class="h-10" />
    </div>
  </div>
</template>

<script setup>
import FlowIcon from '@/components/Icons/FlowIcon.vue'
import FlowSetupDown from './FlowSetupDown.vue'
import FlowSetupMessage from './FlowSetupMessage.vue'
import { getPiece, getSection } from './steps'
import { useResizeObserver } from '@vueuse/core'
import { Button } from 'frappe-ui'
import {
  computed,
  inject,
  nextTick,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue'

const RISE_IN =
  'transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none'
const RISE_FROM = 'translate-y-2 opacity-0'
const FOLD =
  'transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none'
const OPENED = 'grid-rows-[1fr]'
const CLOSED = 'grid-rows-[0fr] opacity-0'
// Change shows on its row's hover or keyboard focus only
const QUIET =
  'opacity-0 transition-opacity duration-150 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none'

const setup = inject('flowSetup')
const { state } = setup
const expanded = reactive({})

const pieceKey = computed(
  () => `${state.open.key}:${state.open.change ? state.open.resume : ''}`,
)

/*
 * One row per step, in the order steps first ran. A step's later visits join
 * its row; the open step's row moves to the end, under its piece.
 */
const rows = computed(() => {
  const rows = []
  for (const message of state.messages) {
    const row = rows.find((entry) => entry.section === message.section)
    if (row) row.messages.push(message)
    else
      rows.push({
        id: message.id,
        section: message.section,
        messages: [message],
      })
  }
  const open = rows.findIndex((row) => row.section === setup.openSection.value)
  if (open > -1) rows.push({ ...rows.splice(open, 1)[0], isOpen: true })
  // Ready has no folded row: its lines show only while it is open
  return rows
    .filter((row) => row.isOpen || getSection(row.section).piece)
    .map(describe)
})

function describe(row) {
  const section = getSection(row.section)
  // after a Change, the latest result is what the step holds now
  const detail =
    row.messages.findLast((message) => message.kind === 'ok' && message.text)
      ?.text ?? ''
  return {
    ...row,
    messages: row.messages.filter((message) => message.text),
    label: section.label(),
    piece: section.piece,
    canChange:
      Boolean(getPiece(section.piece)?.change) && setup.isDone(row.section),
    detail,
    summary: getSummary(section, detail),
  }
}

function getSummary(section, detail) {
  if (!setup.isDone(section.key)) return __('In progress')
  const summary = section.summary?.(setup.status.data ?? {}, state.steps, {
    leadCount: state.leadCount,
  })
  if (summary || detail) return summary || detail
  return state.steps[section.piece] === 'skipped' ? __('Skipped') : __('Done')
}

function toggle(row) {
  if (row.messages.length) expanded[row.id] = !expanded[row.id]
}

function openRow(row) {
  if (row.messages.length) return toggle(row)
  if (row.canChange) setup.startChange(row.piece)
}

/* The chat follows its own growth for a moment after each change, so a piece unfolds in view. */
const scroller = ref(null)
const content = ref(null)
let followUntil = 0
function toEnd() {
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight
}
useResizeObserver(content, () => {
  if (Date.now() < followUntil) toEnd()
})
watch(
  () => [
    state.messages.length,
    state.open,
    state.typing,
    state.down,
    state.retryFirst,
  ],
  async () => {
    followUntil = Date.now() + 1500
    await nextTick()
    toEnd()
  },
)
onMounted(() => nextTick(toEnd))
</script>
