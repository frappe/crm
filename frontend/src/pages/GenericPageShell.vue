<template>
  <InvalidPage v-if="state === 'invalid'" />
  <template v-else>
    <LayoutHeader>
      <template #left-header>
        <Breadcrumbs :items="breadcrumbs" />
      </template>
    </LayoutHeader>
    <ErrorPage
      v-if="state === 'not-permitted'"
      :errorTitle="__('Not permitted')"
      :errorMessage="
        __('You do not have permission to read {0}', [__(doctype)])
      "
    />
    <ErrorPage
      v-else-if="state === 'not-found'"
      :errorTitle="__('Document not found')"
      :errorMessage="__('{0} {1} does not exist', [__(doctype), name])"
    />
    <ErrorPage
      v-else-if="state === 'error'"
      :errorTitle="__('Error occurred')"
      :errorMessage="records.error?.messages?.[0] || __('An error occurred')"
    />
    <div
      v-else-if="state === 'loaded'"
      class="grid h-full place-items-center px-4 py-20 text-center"
    >
      <div class="flex flex-col items-center gap-2">
        <div class="text-3xl-semibold text-ink-gray-8">
          {{ name ?? __(doctype) }}
        </div>
        <div class="text-p-base text-ink-gray-5">
          {{
            name != null ? __(doctype) : __('{0} records', [records.data.total])
          }}
        </div>
      </div>
    </div>
  </template>
</template>

<script setup>
// Until the generic list and record pages are built, both generic routes
// render this shell: the doctype, its count or the record, and the error states.
import ErrorPage from '@/components/ErrorPage.vue'
import LayoutHeader from '@/components/LayoutHeader.vue'
import InvalidPage from '@/pages/InvalidPage.vue'
import { getDoctypeFromSlug, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { Breadcrumbs, createResource } from 'frappe-ui'
import { computed, watch } from 'vue'

const props = defineProps({
  slug: { type: String, required: true },
  name: { type: String, default: null },
})

const doctype = computed(() => getDoctypeFromSlug(props.slug))

const records = createResource({
  url: 'crm.api.list_view.get_list_view',
  makeParams: () => ({
    doctype: doctype.value,
    filters: props.name != null ? { name: props.name } : {},
    page_length: 1,
  }),
})

watch(
  () => [doctype.value, props.name],
  () => {
    records.reset()
    if (doctype.value) records.reload()
  },
  { immediate: true },
)

const state = computed(() => {
  const error = records.error?.exc_type
  if (!doctype.value || error === 'DoesNotExistError') return 'invalid'
  if (error === 'PermissionError') return 'not-permitted'
  if (records.error) return 'error'
  if (!records.data) return 'loading'
  if (props.name != null && !records.data.records.length) return 'not-found'
  return 'loaded'
})

const breadcrumbs = computed(() => {
  const items = [
    { label: __(doctype.value), route: getDoctypeRoute(doctype.value) },
  ]
  if (props.name != null) {
    items.push({
      label: props.name,
      route: getDoctypeRoute(doctype.value, props.name),
    })
  }
  return items
})
</script>
