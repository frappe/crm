<!-- The quiet mark of a field (or section) that has a condition: one gray icon for all its kinds, its Tooltip saying each as a sentence. A switch that is on (Always, a section's Never) hides its kind's saved text. -->
<template>
  <Tooltip v-if="lines.length">
    <template #content>
      <div class="max-w-[20rem] space-y-1 whitespace-normal break-words">
        <p v-for="line in lines" :key="line">{{ line }}</p>
      </div>
    </template>
    <span
      class="lucide-split size-4 shrink-0 text-ink-gray-5"
      role="img"
      :aria-label="lines.join('. ')"
    />
  </Tooltip>
</template>

<script setup>
import { Tooltip } from 'frappe-ui'
import { computed } from 'vue'
import { getConditionKinds } from './conditionPresets'
import { sayCondition } from './conditionText'
import { getValueTitle } from './conditionValues'

const props = defineProps({
  field: { type: Object, required: true },
  /** The doctype's fields by fieldname, to say each condition in words. */
  fields: { type: Object, required: true },
  /** The kinds to say; a field's three by default. */
  kinds: { type: Array, default: () => getConditionKinds() },
})

const lines = computed(() =>
  props.kinds.flatMap((kind) => {
    if (kind.switchKey && props.field[kind.switchKey]) return []
    const said = sayCondition(
      props.field[kind.textKey],
      props.fields,
      getValueTitle,
    )
    if (said.kind === 'empty') return []
    return [__('{0} if {1}', [kind.title, said.text])]
  }),
)
</script>
