<!-- A form part that a Create dialog draws (Quick entry, a Record dialog) inside a picture of that dialog, as desk v2's Quick Entry editor does: frappe-ui Dialog's panel at the create form's width (size xl, 36rem), its title line with ×, the part's sections (the default slot) and its Create button. Nothing in the frame acts. With `isShown` false it draws its slot alone. -->
<template>
  <div
    v-if="isShown"
    class="mx-auto mb-10 mt-8 flex w-[36rem] max-w-full flex-col rounded-7 bg-surface-elevation-1 shadow-xl"
  >
    <div
      class="flex items-center justify-between gap-2 px-6 pt-5"
      aria-hidden="true"
    >
      <span class="truncate text-3xl-semibold leading-7 text-ink-gray-9">
        {{ __('Create {0}', [noun]) }}
      </span>
      <Button
        variant="ghost"
        icon="lucide-x"
        tabindex="-1"
        class="pointer-events-none w-7"
      />
    </div>
    <slot />
    <div class="flex justify-end px-6 pb-7 pt-4" aria-hidden="true">
      <Button
        variant="solid"
        :label="__('Create')"
        tabindex="-1"
        class="pointer-events-none"
      />
    </div>
  </div>
  <slot v-else />
</template>

<script setup>
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** False draws only the default slot. */
  isShown: { type: Boolean, default: true },
})

const noun = computed(() => getDoctypeNoun(props.doctype))
</script>
