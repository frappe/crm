<!-- What a form part says above its sections, on the sections' lane, with no frame: a row part's plain title line ("Row · Products") and, when other record types share its layout, one quiet line that says so; Required fields' one quiet line on the fields the server always asks. Other parts say nothing. -->
<template>
  <div v-if="part.type === 'Grid Row'" class="flex flex-col">
    <span class="flex h-8 items-center text-xl-semibold text-ink-gray-9">
      {{ __('Row · {0}', [part.label]) }}
    </span>
    <span
      v-if="sharedWith"
      class="flex h-7 items-center text-base text-ink-gray-5"
    >
      {{ sharedWith }}
    </span>
  </div>
  <p
    v-else-if="part.type === 'Required Fields'"
    class="flex h-7 items-center text-base text-ink-gray-5"
  >
    {{
      __(
        'A required field with no default is always asked, even when it is not placed here.',
      )
    }}
  </p>
</template>

<script setup>
import { getDoctypeNoun } from '@/utils/doctypeRoutes'
import { computed } from 'vue'

const props = defineProps({
  /** The shown part (parts.js). */
  part: { type: Object, required: true },
})

const sharedWith = computed(() => {
  const nouns = (props.part.usedBy || []).map(getDoctypeNoun)
  if (!nouns.length) return ''
  const names = new Intl.ListFormat(undefined, { type: 'conjunction' }).format(
    nouns,
  )
  return nouns.length === 1
    ? __('{0} uses this row layout too.', [names])
    : __('{0} use this row layout too.', [names])
})
</script>
