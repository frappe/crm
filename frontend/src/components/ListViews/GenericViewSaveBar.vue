<template>
  <div class="relative h-0 shrink-0">
    <!-- a fade over the last rows, so the bar reads over them -->
    <div
      v-if="open"
      class="pointer-events-none absolute inset-x-0 z-10 h-24 bg-[linear-gradient(to_top,var(--surface-base)_30%,transparent)]"
      :style="{ bottom }"
    />
    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="transition duration-100 ease-in"
      leave-to-class="translate-y-2 opacity-0"
    >
      <div
        v-if="open"
        class="absolute inset-x-0 z-20 mx-auto w-max max-w-[calc(100%-2rem)]"
        :style="{ bottom: `calc(${bottom} + 1rem)` }"
      >
        <div
          class="flex h-11 w-max max-w-full items-center rounded-6 bg-surface-base py-2 pe-2 ps-3 text-base shadow-[0_1px_2px_rgb(0_0_0/.06),0_8px_24px_rgb(0_0_0/.12),0_24px_48px_rgb(0_0_0/.1)] ring-1 ring-outline-gray-3"
          role="group"
          :aria-label="__('Unsaved view changes')"
        >
          <span
            class="me-2 size-1.5 shrink-0 rounded-full bg-surface-gray-7"
            aria-hidden="true"
          />
          <span class="truncate text-ink-gray-7" :title="label">
            {{ sentence[0]
            }}<span class="font-medium text-ink-gray-9">{{ label }}</span
            >{{ sentence[1] }}
          </span>
          <div
            class="me-1 ms-3 h-4 shrink-0 border-s border-outline-gray-2"
            aria-hidden="true"
          />
          <div class="flex shrink-0 items-center gap-0.5">
            <Button
              variant="ghost"
              :label="__('Discard')"
              @click="emit('discard')"
            />
            <Button
              :variant="canSave ? 'ghost' : 'subtle'"
              :label="__('Save as new')"
              @click="emit('saveAsNew')"
            />
            <Button
              v-if="canSave"
              variant="subtle"
              :label="__('Save')"
              :loading="saving"
              @click="save"
            />
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { toast } from 'frappe-ui'
import { computed, ref } from 'vue'

// The bar over the last rows while a saved view has unsaved changes, as desk v2 shows it.
const props = defineProps({
  open: { type: Boolean, default: false },
  label: { type: String, default: '' },
  canSave: { type: Boolean, default: false },
  onSave: { type: Function, required: true },
  // how far above the page's bottom the rows end, such as over a list footer
  bottom: { type: String, default: '0px' },
})

const emit = defineEmits(['discard', 'saveAsNew'])

// the whole sentence is translated; the view's name goes where it puts it
const NAME_MARK = '\u0000'
const sentence = computed(() =>
  __('Unsaved changes to {0}', [NAME_MARK]).split(NAME_MARK),
)
const saving = ref(false)

async function save() {
  saving.value = true
  try {
    await props.onSave()
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Could not save the view'))
  } finally {
    saving.value = false
  }
}
</script>
