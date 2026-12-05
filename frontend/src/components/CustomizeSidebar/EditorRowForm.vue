<!-- Adds a DocType, a saved view, a link or a section to the layer being edited. -->
<template>
  <form
    class="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pt-5"
    novalidate
    @submit.prevent="submit"
  >
    <EditorPaneHeading
      icon="plus"
      :title="TITLES[type]"
      :origin="
        editor.layer === 'site'
          ? __('A new row for everyone')
          : __('A new row for you')
      "
    />
    <div class="flex flex-col gap-3">
      <template v-if="type === 'DocType'">
        <DoctypePicker
          v-model="doctype"
          :label="__('DocType')"
          :error="gap"
          @update:model-value="clearErrors"
        />
        <p class="text-p-sm text-ink-gray-5">
          {{
            __(
              "The row takes the DocType's name as its label. Change it after you add it.",
            )
          }}
        </p>
      </template>
      <template v-else-if="type === 'View'">
        <ViewPicker
          v-model="view"
          :label="__('Saved view')"
          :error="gap"
          @update:model-value="clearErrors"
        />
        <p class="text-p-sm text-ink-gray-5">
          {{
            editor.layer === 'site'
              ? __(
                  'Everyone can add public views. The row opens the view with its own filters, columns and sort.',
                )
              : __(
                  'Add your own views or public ones. The row opens the view with its own filters, columns and sort.',
                )
          }}
        </p>
      </template>
      <template v-else-if="type === 'URL'">
        <FormControl
          v-model="label"
          type="text"
          :label="__('Label')"
          :placeholder="__('Team report')"
          :error="gap || undefined"
          @update:model-value="clearErrors"
        />
        <FormControl
          v-model="url"
          type="text"
          :label="__('Opens')"
          placeholder="/team-report"
          @update:model-value="clearErrors"
        />
        <Checkbox v-model="openInNewTab" :label="__('Open in a new tab')" />
        <p class="text-p-sm text-ink-gray-5">
          {{
            __(
              'A web address (https://…) or a path on this site (/…), such as a page another app serves. It opens as a plain link.',
            )
          }}
        </p>
      </template>
      <template v-else>
        <FormControl
          v-model="label"
          type="text"
          :label="__('Label')"
          :placeholder="__('Partners')"
          :error="gap || undefined"
          @update:model-value="clearErrors"
        />
        <Checkbox v-model="collapsible" :label="__('Can collapse')" />
        <Checkbox
          v-model="keepClosed"
          :disabled="!collapsible"
          :label="__('Starts closed')"
        />
      </template>
      <p v-if="editor.refusal" class="text-p-sm text-ink-red-5" role="alert">
        {{ editor.refusal }}
      </p>
    </div>
    <div
      class="mt-auto flex h-[49px] shrink-0 items-center justify-end border-t border-outline-gray-1"
    >
      <Button variant="subtle" type="submit" :label="__('Add row')" />
    </div>
  </form>
</template>

<script setup>
import DoctypePicker from './DoctypePicker.vue'
import EditorPaneHeading from './EditorPaneHeading.vue'
import ViewPicker from './ViewPicker.vue'
import { addDoctype, addSection, addUrl, addView, editor } from './editor'
import { viewsStore } from '@/stores/views'
import { Checkbox, FormControl } from 'frappe-ui'
import { ref } from 'vue'

const props = defineProps({
  type: { type: String, required: true },
})

const TITLES = {
  DocType: __('Add a DocType'),
  View: __('Add a saved view'),
  URL: __('Add a link'),
  Section: __('Add a section'),
}

const { getView } = viewsStore()

const doctype = ref(null)
const view = ref(null)
const label = ref('')
const url = ref('')
const openInNewTab = ref(false)
const collapsible = ref(true)
const keepClosed = ref(false)
const gap = ref(null)

function clearErrors() {
  gap.value = null
  editor.refusal = null
}

function submit() {
  editor.refusal = null
  if (props.type === 'DocType') {
    if (!doctype.value) return (gap.value = __('Pick a DocType.'))
    return addDoctype(doctype.value)
  }
  if (props.type === 'View') {
    if (!view.value) return (gap.value = __('Pick a saved view.'))
    return addView(getView(view.value))
  }
  if (props.type === 'URL') {
    if (!label.value.trim()) return (gap.value = __('Give the link a label.'))
    return addUrl(label.value, url.value.trim(), openInNewTab.value)
  }
  if (!label.value.trim()) {
    return (gap.value = __('Give the section a label.'))
  }
  addSection(label.value, collapsible.value, keepClosed.value)
}
</script>
