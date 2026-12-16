<!-- The import wizard in a large dialog over a list (a full-height sheet on a phone),
     one for the app, as the record dialog is (composables/dataImportDialog).
     Its address is the list's hash: "#data-import", then "#data-import/<import>".
     Each import it showed lives in a DataImportRun, so one that runs on after a
     close keeps its toast and reloads its list when it ends. -->
<template>
  <DataImportRun
    v-for="run in dataImportRuns"
    :key="run.id"
    v-slot="{ dataImport }"
    :name="run.name"
    :doctype="run.doctype"
    @update:name="(name) => (run.name = name)"
    @update:running="(running) => (run.running = running)"
    @update:doctype="(doctype) => (run.doctype = doctype)"
    @end="(doc) => endDataImportRun(run, doc)"
    @missing="onDataImportMissing(run)"
  >
    <SheetDialog
      v-if="run === shownRun"
      v-model:open="dataImportOpen"
      :title="getImportTitle(run.doctype)"
      size="5xl"
      fullHeight
      :closeOnBack="false"
    >
      <template #title>
        <div class="flex items-center justify-between gap-2">
          <h3 class="truncate text-2xl-semibold leading-6 text-ink-gray-8">
            {{ getImportTitle(run.doctype) }}
          </h3>
          <Button
            v-if="run.name"
            variant="ghost"
            :label="__('Open import')"
            iconRight="lucide-arrow-up-right"
            :route="getDataImportPageRoute(run.name)"
          />
        </div>
      </template>
      <!-- always given: the sheet reads its slots once, before the first save names the import -->
      <template #title-end>
        <Button
          v-if="run.name"
          variant="ghost"
          icon="lucide-arrow-up-right"
          :aria-label="__('Open import')"
          :route="getDataImportPageRoute(run.name)"
        />
      </template>
      <div class="flex h-[calc(90dvh-7rem)] flex-col sm:h-[calc(100dvh-16rem)]">
        <DataImportWizard
          :dataImport="dataImport"
          frameless
          :onOpenList="() => leaveFor(getImportListRoute(dataImport.doc.value))"
          :onNewImport="() => showDataImport()"
          @open-record="
            (doctype, name) => leaveFor(getDoctypeRoute(doctype, name))
          "
          @open-imports="(doctype) => leaveFor(getPendingImportsRoute(doctype))"
        />
      </div>
    </SheetDialog>
  </DataImportRun>
</template>

<script setup>
import SheetDialog from '@/components/SheetDialog.vue'
import DataImportRun from '@/components/DataImport/DataImportRun.vue'
import {
  closeDataImport,
  dataImportOpen,
  dataImportRuns,
  endDataImportRun,
  getDataImportPageRoute,
  getImportTitle,
  onDataImportAddress,
  onDataImportMissing,
  showDataImport,
  shownRun,
} from '@/composables/dataImportDialog'
import {
  getImportListRoute,
  getPendingImportsRoute,
} from '@/utils/dataImportRoutes'
import { getDoctypeRoute, getListDoctype } from '@/utils/doctypeRoutes'
import { parseDataImportHash } from '@/utils/layerHash'
import { DataImportWizard } from '@framework/ui/components/DataImport'
import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()

const target = computed(() =>
  parseDataImportHash(router.currentRoute.value.hash),
)

// the list under the dialog names a new import's doctype; the Data Imports list names none
const listDoctype = computed(() => {
  const doctype = getListDoctype(router.currentRoute.value)
  return doctype === 'Data Import' ? null : doctype
})

// frappe/frappe#49415: an older wizard has no frameless mode, so a link opens the page
const hasFrameless = 'frameless' in (DataImportWizard.props ?? {})

watch(
  target,
  (next, previous) => {
    if (next && !hasFrameless) {
      router.replace(getDataImportPageRoute(next.name, listDoctype.value))
      return
    }
    onDataImportAddress(next, previous, listDoctype.value)
  },
  { immediate: true },
)

// the first save names a new import; the address takes the name, replacing the entry
watch(
  () => shownRun.value?.name,
  (name) => {
    if (!name || !target.value || target.value.name === name) return
    showDataImport(name)
  },
)

// a link out of the wizard leaves the dialog first, so Back does not reopen it
async function leaveFor(route) {
  await closeDataImport()
  if (route) router.push(route)
}
</script>
