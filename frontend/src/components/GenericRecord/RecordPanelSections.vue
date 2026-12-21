<!-- Some of a record's side panel sections, in order. Sections that draw people-panel rows (`rows`: People and SLA) and follow each other share one block, as the panel always drew them; the others go through SidePanelLayout. A line parts each block from the next. -->
<template>
  <div
    v-for="(run, index) in runs"
    :key="run.sections[0].name"
    :class="index > 0 && 'border-t'"
  >
    <div v-if="run.rows" class="flex flex-col gap-2 px-4 py-3">
      <component
        :is="section.component"
        v-for="section in run.sections"
        :key="section.name"
        v-bind="getScriptProps(section, 'section')"
      />
    </div>
    <SidePanelLayout
      v-else
      :sections="run.sections"
      :doctype="doctype"
      :docname="name"
      :editButton="editButton && index === firstFieldRun"
      :part="part"
      detailsTab="details"
      @reload="emit('reload')"
    >
      <template #default="{ section }">
        <component
          :is="section.component"
          v-if="section.component"
          v-bind="getScriptProps(section, 'section')"
        />
      </template>
    </SidePanelLayout>
  </div>
</template>

<script setup>
import SidePanelLayout from '@/components/SidePanelLayout.vue'
import { isFieldSection } from '@/utils/pageExtensions'
import { computed } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  sections: { type: Array, required: true },
  /** The props a script's panel section component gets. */
  getScriptProps: { type: Function, required: true },
  /** Whether the first field section here has the Edit Fields Layout pencil. */
  editButton: { type: Boolean, default: true },
  /** The Customize dialog's part the field sections are: the Inbox's details panel draws its `Inbox Panel`. */
  part: { type: String, default: 'Side Panel' },
})

const emit = defineEmits(['reload'])

const runs = computed(() =>
  props.sections.reduce((runs, section) => {
    const rows = Boolean(section.rows)
    const last = runs.at(-1)
    if (last?.rows === rows) last.sections.push(section)
    else runs.push({ rows, sections: [section] })
    return runs
  }, []),
)

const firstFieldRun = computed(() =>
  runs.value.findIndex((run) => !run.rows && run.sections.some(isFieldSection)),
)
</script>
