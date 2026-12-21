<!-- The Inbox details panel's person row on a lead: the lead's picture, name, and job title at its organization. -->
<template>
  <div class="flex min-w-0 items-center gap-2.5">
    <Avatar
      class="shrink-0"
      size="xl"
      :image="doc.image"
      :label="name"
      shape="circle"
    />
    <div class="flex min-w-0 flex-col">
      <span class="truncate text-base font-medium text-ink-gray-8">
        {{ name }}
      </span>
      <span v-if="role" class="truncate text-sm text-ink-gray-5">
        {{ role }}
      </span>
    </div>
  </div>
</template>

<script setup>
import { Avatar } from 'frappe-ui'
import { computed } from 'vue'

// the panel also passes doctype, docname and section
defineOptions({ inheritAttrs: false })

const props = defineProps({
  doc: { type: Object, required: true },
})

const name = computed(
  () =>
    props.doc.lead_name ||
    [props.doc.first_name, props.doc.last_name].filter(Boolean).join(' ') ||
    props.doc.email ||
    '',
)
const role = computed(() =>
  [props.doc.job_title, props.doc.organization].filter(Boolean).join(' · '),
)
</script>
