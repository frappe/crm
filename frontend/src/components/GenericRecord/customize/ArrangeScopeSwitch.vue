<!-- The System Manager's switch after the Arrange page title: "For me" edits their own layout, "For everyone" the team's; a tooltip on For everyone says what it does. -->
<template>
  <Tooltip
    :text="
      hovered === 'everyone'
        ? __('Everyone gets this layout. Their own changes stay.')
        : ''
    "
    side="bottom"
  >
    <div
      class="shrink-0"
      @pointerover="onPointerOver"
      @pointerleave="hovered = null"
    >
      <TabButtons
        :modelValue="scope"
        :options="options"
        @update:modelValue="(value) => emit('update:scope', value)"
      />
    </div>
  </Tooltip>
</template>

<script setup>
import { TabButtons, Tooltip } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  /** 'me' or 'everyone'. */
  scope: { type: String, required: true },
  disabled: { type: Boolean, default: false },
})

const emit = defineEmits(['update:scope'])

const options = computed(() => [
  { label: __('For me'), value: 'me', disabled: props.disabled },
  { label: __('For everyone'), value: 'everyone', disabled: props.disabled },
])

// the button under the pointer, so the tooltip shows for For everyone only
const hovered = ref(null)

function onPointerOver(event) {
  hovered.value = event.target.closest('[data-value]')?.dataset.value || null
}
</script>
