<template>
  <LayoutHeader>
    <template #left-header>
      <Breadcrumbs :items="breadcrumbs" />
    </template>
  </LayoutHeader>
  <div class="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col p-5">
    <DataImportWizard
      :dataImport="dataImport"
      :frameless="frameless"
      @open-list="openList"
      @open-record="openRecord"
      @open-imports="openImports"
      @new-import="newImport"
    />
  </div>
</template>

<script setup lang="ts">
import LayoutHeader from '@/components/LayoutHeader.vue'
import {
  getImportListRoute,
  getPendingImportsRoute,
} from '@/utils/dataImportRoutes'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import {
  DataImportWizard,
  useDataImport,
} from '@framework/ui/components/DataImport'
import { getSettings } from '@/stores/settings'
import { Breadcrumbs, usePageMeta, type BreadcrumbsProps } from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const { brand } = getSettings()

usePageMeta(() => {
  return {
    title: __('Data Import'),
    icon: (brand as { favicon?: string }).favicon,
  }
})

const name = ref<string | null>((route.params.importName as string) || null)
const dataImport = useDataImport(name, {
  doctype: () => (route.params.doctype as string) || undefined,
})

// the first save names a new import; keep the URL on it so a reload reopens it
watch(name, (importName) => {
  if (importName && importName !== route.params.importName) {
    router.replace({ name: 'DataImport', params: { importName } })
  }
})
watch(
  () => route.params.importName,
  (importName) => (name.value = (importName as string) || null),
)

// older Frappe has no frameless wizard and keeps its card
const frameless = 'frameless' in (DataImportWizard.props || {})

const breadcrumbs = computed(() => {
  const doc = dataImport.doc.value
  const title =
    doc.import_file?.split('/').pop() ||
    doc.google_sheets_url ||
    __('New import')
  return [
    { label: __('Data Imports'), route: { name: 'Data Imports' } },
    { label: title },
  ] as BreadcrumbsProps['items']
})

function openList() {
  const listRoute = getImportListRoute(dataImport.doc.value)
  if (listRoute) router.push(listRoute)
}

function openRecord(doctype: string, docname: string) {
  const recordRoute = getDoctypeRoute(doctype, docname)
  if (recordRoute) router.push(recordRoute)
}

function openImports(doctype: string) {
  router.push(getPendingImportsRoute(doctype))
}

function newImport(doctype: string) {
  router.push({ name: 'NewDataImport', params: { doctype } })
}
</script>
