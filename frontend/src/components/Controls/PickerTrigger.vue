<!-- The trigger of a phone picker sheet: the value and a chevron, rounded like TextInput (as SheetPicker's). -->
<template>
  <button
    type="button"
    class="flex min-h-7 w-full items-center gap-2 rounded-4 bg-surface-gray-2 px-2 py-1 text-left text-base hover:bg-surface-gray-3 disabled:cursor-not-allowed disabled:opacity-50"
    aria-haspopup="dialog"
  >
    <slot name="prefix" />
    <span
      class="min-w-0 flex-1 truncate"
      :class="display ? 'text-ink-gray-8' : 'text-ink-gray-4'"
    >
      {{ display || placeholder || __('Select') }}
    </span>
    <span
      class="lucide-chevron-down size-4 shrink-0 text-ink-gray-5"
      aria-hidden="true"
    />
  </button>
</template>

<script setup>
defineProps({
  display: { type: String, default: '' },
  placeholder: { type: String, default: '' },
})
</script>
