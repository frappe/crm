<template>
  <div ref="scroller" class="overflow-y-auto">
    <div ref="content" class="relative mx-auto w-full max-w-[672px] px-4 pt-1">
      <div class="flex h-7 items-center gap-1.5 text-sm text-ink-gray-5">
        <FlowIcon class="size-3.5" />Flow
      </div>
      <div v-for="(row, index) in rows" :key="row.key">
        <!-- a finished step: one line, with Change -->
        <div
          class="grid"
          :class="[FOLD, row.isOpen ? CLOSED : OPENED]"
          :inert="row.isOpen"
        >
          <div class="min-h-0 overflow-hidden">
            <!-- the whole row opens its exchange, or reopens the step when it has none;
                 the step a Change set aside switches back to it.
                 The chevron trails the summary, so every label starts at Flow's text
                 edge whether or not its row has an exchange to show. -->
            <div
              class="group flex h-9 items-center gap-1 text-base"
              :class="{
                'cursor-pointer':
                  !row.changing && (row.messages.length || row.canChange),
              }"
              @click="openRow(row)"
            >
              <span class="w-20 shrink-0 truncate text-ink-gray-5">
                {{ row.label }}
              </span>
              <span
                class="min-w-0 truncate text-ink-gray-8"
                :title="row.detail"
              >
                {{ row.summary }}
              </span>
              <LoadingIndicator
                v-if="row.isBusy"
                class="ms-1 size-4 shrink-0 text-ink-gray-5"
              />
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
              <Badge
                v-if="row.changing"
                class="ms-auto"
                theme="amber"
                :label="__('Changing')"
              />
              <Button
                v-else-if="row.canRetry"
                variant="subtle"
                class="ms-auto"
                :label="__('Try again')"
                :disabled="state.busy"
                @click.stop="getSection(row.section).retry.run(setup)"
              />
              <Button
                v-else-if="row.canChange"
                variant="ghost"
                :label="__('Change')"
                :aria-label="__('Change {0}', [row.label])"
                :class="['ms-auto', QUIET]"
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
              <template v-for="(item, at) in row.items" :key="item.key">
                <!-- the sub-step a Change in this step set aside: its line goes back to it -->
                <div
                  v-if="item.aside"
                  class="group mt-4 flex min-h-8 cursor-pointer items-center gap-2 text-base"
                  @click="setup.cancelChange()"
                >
                  <span
                    class="lucide-circle-dashed size-4 shrink-0 text-ink-gray-5"
                    aria-hidden="true"
                  />
                  <span class="min-w-0 truncate text-ink-gray-8">
                    {{ item.label }}
                  </span>
                  <span class="shrink-0 text-ink-gray-5">
                    {{ __('In progress') }}
                  </span>
                  <Button
                    variant="ghost"
                    :label="__('Go back')"
                    :aria-label="__('Go back to {0}', [item.label])"
                    :class="['ms-auto', QUIET]"
                    @click.stop="setup.cancelChange()"
                  />
                </div>
                <!-- a done sub-step's result line reopens it, as a step's line does -->
                <FlowSetupMessage
                  v-else
                  :data-message="item.message.id"
                  :message="item.message"
                  :first="at === 0"
                  :class="item.action === 'change' && 'group cursor-pointer'"
                  @click="
                    item.action === 'change' &&
                      setup.startChange(item.message.piece)
                  "
                >
                  <template v-if="item.action" #end>
                    <Badge
                      v-if="item.action === 'changing'"
                      class="ms-auto"
                      theme="amber"
                      :label="__('Changing')"
                    />
                    <Button
                      v-else
                      variant="ghost"
                      :label="__('Change')"
                      :aria-label="__('Change {0}', [item.message.text])"
                      :class="['ms-auto', QUIET]"
                      @click.stop="setup.startChange(item.message.piece)"
                    />
                  </template>
                </FlowSetupMessage>
              </template>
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

      <!-- the open piece, under Flow's newest line; it still saves while Flow is away.
           A question and Flow's reply come in above it and it slides down under
           them, keeping its edits. It folds away while Flow applies its save in
           the preview, and stays mounted: a piece with a next stage (the form's
           embed) opens again. The piece it switches from goes at once: Vue would keep it
           until its own fold transition ends, with the new piece rising in under it, which
           then jumped up into its place. -->
      <Transition
        :enter-active-class="RISE_IN"
        :enter-from-class="RISE_FROM"
        @leave="(element, done) => done()"
      >
        <div
          v-if="state.open"
          ref="piece"
          :key="pieceKey"
          class="grid"
          :class="[FOLD, state.working ? CLOSED : OPENED]"
          :inert="Boolean(state.working)"
        >
          <div class="-mx-3 min-h-0 overflow-hidden px-3 pb-1">
            <!-- a thin outline sets the piece apart from Flow's lines. Each piece pads its own
                 top, so its first row's boxes (buttons, inputs, a line of text) sit 16px in, as
                 at the sides and bottom. Buttons line up by their box, never by their text, so
                 none is pulled into the padding. Ready is the end page, not a piece to fill. -->
            <div
              :class="
                state.open.key !== 'ready' &&
                'mt-4 rounded-7 border border-outline-gray-2 px-4 pb-4'
              "
            >
              <component :is="getPiece(state.open.key).component" />
            </div>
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
import {
  getFilledParts,
  getFillSnapshot,
  getScrollTop,
  glow,
  slide,
} from './transcriptMotion'
import { usePreferredReducedMotion, useResizeObserver } from '@vueuse/core'
import { Badge, Button, LoadingIndicator } from 'frappe-ui'
import {
  computed,
  inject,
  nextTick,
  onBeforeUpdate,
  onMounted,
  onUpdated,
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
 * its row; the open step's exchange moves to the end, above its piece. A done
 * step being changed keeps its line in place, marked Changing.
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
  if (open > -1) {
    const row = rows[open]
    rows.push({ ...row, key: `${row.id}:open`, isOpen: true })
    // an extra opened from Ready also opens like a Change, but has no line to keep yet
    if (state.open?.change && setup.isDone(row.section))
      rows[open] = { ...row, messages: [], changing: true }
    else rows.splice(open, 1)
  }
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
  const messages = row.messages.filter((message) => message.text)
  const done = setup.isDone(row.section)
  const status = setup.status.data ?? {}
  return {
    key: row.id,
    ...row,
    messages,
    items: getItems(messages, row.isOpen),
    label: section.label(),
    piece: section.piece,
    canChange:
      Boolean(getPiece(section.piece)?.change) && setup.isDone(row.section),
    detail,
    summary: getSummary(section, detail),
    isBusy: Boolean(done && section.isBusy?.(status)),
    canRetry: Boolean(done && section.retry?.when(status)),
  }
}

/*
 * The step's lines. Each sub-step's newest result line gets Change, or Changing
 * while it is open again. In the open step, the sub-step a Change set aside gets
 * a line after its own, to go back to it.
 */
function getItems(messages, isOpen) {
  const newest = new Map()
  for (const message of messages)
    if (message.kind === 'ok') newest.set(message.piece, message.id)
  const items = messages.map((message) => ({
    key: message.id,
    message,
    action:
      newest.get(message.piece) === message.id
        ? setup.getSubStepAction(message.piece)
        : null,
  }))
  const aside = isOpen && setup.setAsideSubStep.value
  const at = aside
    ? messages.findLastIndex((message) => message.piece === aside)
    : -1
  if (at > -1) {
    const piece = getPiece(aside)
    const label = piece.label?.() ?? getSection(piece.section).label()
    items.splice(at + 1, 0, { key: `aside:${aside}`, aside, label })
  }
  return items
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

/* The step a Change set aside switches back to it, as its header step does. */
function openRow(row) {
  if (row.changing) return
  if (setup.isSetAside(row.section)) return setup.cancelChange()
  if (row.messages.length) return toggle(row)
  if (row.canChange) setup.startChange(row.piece)
}

/*
 * The chat follows its own growth for a moment after each change, so a piece
 * unfolds in view. After a question under the open piece it keeps the
 * exchange and the piece's top in view instead of its end.
 */
const scroller = ref(null)
const content = ref(null)
const piece = ref(null)
let followUntil = 0
// the newest message when the open piece opened: later ones are its exchange
let openedAt = 0
watch(
  () => state.open,
  () => (openedAt = state.messages.at(-1)?.id ?? 0),
  { flush: 'sync', immediate: true },
)

function follow() {
  const element = scroller.value
  if (!element) return
  element.scrollTop = getScrollTop({
    end: element.scrollHeight - element.clientHeight,
    view: element.clientHeight,
    ...getExchangeOffsets(),
  })
}

function getExchangeOffsets() {
  const exchange = state.messages.filter(
    (message) => message.id > openedAt && message.text,
  )
  const question = exchange.findLast((message) => message.kind === 'me')
  if (!question || !piece.value) return {}
  return {
    question: getMessageOffset(question),
    newest: getMessageOffset(exchange.at(-1)),
    piece: getLayoutOffset(piece.value),
  }
}

function getMessageOffset(message) {
  const element = content.value?.querySelector(`[data-message="${message.id}"]`)
  return element ? getLayoutOffset(element) : null
}

/* Where the element sits in the content, without the slide or a message's rise in. */
function getLayoutOffset(element) {
  let top = 0
  for (let at = element; at && at !== content.value; at = at.offsetParent)
    top += at.offsetTop
  return top
}

/* Where the element shows now, mid-slide or not. */
function getOffset(element) {
  return (
    element.getBoundingClientRect().top -
    content.value.getBoundingClientRect().top
  )
}

useResizeObserver(content, () => {
  if (Date.now() < followUntil) follow()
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
    follow()
  },
)
onMounted(() => nextTick(follow))

/* Lines that come in above the open piece push it down: it slides there from where it was. */
const motion = usePreferredReducedMotion()
let pieceWas = null
let sliding = null
onBeforeUpdate(() => {
  pieceWas = piece.value && {
    element: piece.value,
    top: getOffset(piece.value),
  }
})
onUpdated(() => {
  const element = piece.value
  if (!pieceWas || pieceWas.element !== element || state.working) return
  if (motion.value === 'reduce') return
  // from where it shows now, mid-slide or not
  sliding?.cancel()
  sliding = slide(element, getOffset(element) - pieceWas.top)
})

/*
 * The values Flow filled in the open piece glow a moment, as its saves do in
 * the preview. A fill that opens a new piece does not glow (the piece rises in
 * whole), nor one a piece applies later, once its data loads (Form, Website).
 */
let beforeFill = null
watch(
  () => state.open?.prefill,
  (prefill) => {
    beforeFill = prefill && {
      element: piece.value,
      snapshot: getFillSnapshot(piece.value),
    }
  },
  { flush: 'sync' },
)
watch(
  () => state.open?.prefill,
  () => {
    if (beforeFill?.element && beforeFill.element === piece.value)
      glow(getFilledParts(piece.value, beforeFill.snapshot))
    beforeFill = null
  },
  { flush: 'post' },
)
</script>
