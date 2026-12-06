<!-- A Details field with what CRM adds around the kit's control: a script's own Link
     handlers (create, link, edit) and the "Enriched from website" mark after the label. -->
<template>
  <div ref="root" class="contents">
    <component
      :is="control ?? getFieldComponent(field.fieldtype)"
      v-bind="$attrs"
      :field="field"
    />
    <Teleport v-if="enriched && label" :to="label">
      <Tooltip :text="__('Enriched from website')">
        <span
          class="lucide-zap ms-1 inline-block size-3 shrink-0 align-middle text-ink-blue-5"
          :aria-label="__('Enriched from website')"
        />
      </Tooltip>
    </Teleport>
  </div>
</template>

<script setup>
import { provideScriptLinks } from '@/fieldKit/scriptLinks'
import { getFieldComponent } from '@framework/ui/FormLayout'
import { Tooltip } from 'frappe-ui'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  field: { type: Object, required: true },
  /** The control to draw; the registry's for the fieldtype when absent. */
  control: { type: [Object, Function], default: null },
  /** A script's `create`, `link` and `edit` for this field. */
  links: { type: Object, default: () => ({}) },
  enriched: { type: Boolean, default: false },
})

provideScriptLinks(() => props.links)

// the control draws its label itself, and a lazy one draws it late
const root = ref(null)
const label = shallowRef(null)
let watcher = null
onMounted(() => {
  if (!props.enriched) return
  const find = () =>
    (label.value = root.value?.querySelector('[data-slot="label"]') ?? null)
  find()
  watcher = new MutationObserver(find)
  watcher.observe(root.value, { childList: true, subtree: true })
})
onBeforeUnmount(() => watcher?.disconnect())
</script>
