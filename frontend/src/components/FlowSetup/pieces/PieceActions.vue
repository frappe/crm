<template>
  <!-- a piece's bottom row: its only solid button, Undo, how to leave, its other actions, a hint.
       The buttons' boxes line up with the content's edge. -->
  <div class="flex flex-wrap items-center gap-2">
    <Button
      v-if="primary"
      data-piece-primary
      variant="solid"
      :label="step?.isReview ? __('Done') : primary.label"
      :loading="primary.loading"
      :disabled="primary.disabled"
      :type="primary.type"
      :icon-left="primary.iconLeft"
      :icon-right="primary.iconRight"
      @click="primary.onClick?.()"
    />
    <Button
      v-if="step?.isEdited.value"
      variant="ghost"
      :label="__('Undo my changes')"
      :disabled="disabled"
      @click="step.undo()"
    />
    <Button
      v-if="leave"
      variant="ghost"
      :label="leave.label"
      :disabled="disabled"
      @click="leave.run()"
    />
    <slot />
    <span v-if="$slots.hint" class="ms-auto text-base text-ink-gray-5">
      <slot name="hint" />
    </span>
  </div>
</template>

<script setup>
import { Button } from 'frappe-ui'
import { computed, inject } from 'vue'

/*
 * The open step (useStep) gives the row its Undo while the draft is edited,
 * and its way out: Keep it as it was on a Change or a review row (whose solid
 * button reads Done: it saves only the draft), Not now on an extra not
 * applied yet, else `skip` (its label; `onSkip`, or the step's skip with its
 * put-off line). Without a step (a piece that failed to load) it is only the
 * buttons given.
 */
const props = defineProps({
  // { label, loading, disabled, onClick, type, iconLeft, iconRight }: the row's one solid button
  primary: { type: Object, default: null },
  skip: { type: String, default: '' },
  onSkip: { type: Function, default: null },
  // a stage with no way out but its own buttons
  noLeave: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})

const step = inject('flowStep', null)

const leave = computed(() => {
  if (!step || props.noLeave) return null
  if (step.isReview)
    return { label: __('Keep it as it was'), run: () => step.review.close() }
  if (step.isChange) {
    const isNotNow = step.entry.kind === 'extra' && !step.isApplied
    const label = isNotNow ? __('Not now') : __('Keep it as it was')
    return { label, run: () => step.cancel(isNotNow ? label : undefined) }
  }
  if (!props.skip) return null
  return { label: props.skip, run: () => (props.onSkip ?? step.skip)() }
})
</script>
