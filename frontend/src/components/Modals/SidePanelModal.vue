<template>
  <Dialog v-model:open="show" :size="'3xl'">
    <template #title>
      <h3
        class="flex items-center gap-2 text-3xl-semibold leading-6 text-ink-gray-9"
      >
        <div>{{ __('Edit Field Layout') }}</div>
        <Badge
          v-if="dirty"
          :label="__('Not Saved')"
          variant="subtle"
          theme="amber"
        />
      </h3>
    </template>
    <template #default>
      <div class="flex flex-col gap-5.5">
        <div class="flex justify-between gap-2">
          <Button
            :label="preview ? __('Hide Preview') : __('Show Preview')"
            @click="preview = !preview"
          />
          <div class="flex flex-row-reverse gap-2">
            <Button
              :loading="loading"
              :label="__('Save')"
              variant="solid"
              @click="saveChanges"
            />
            <Button :label="__('Reset')" @click="reload" />
          </div>
        </div>
        <div v-if="tabs.data?.[0]?.sections" class="flex gap-4">
          <SidePanelLayoutEditor
            v-model="tabs.data[0].sections"
            class="flex flex-1 flex-col pr-2"
            :doctype="_doctype"
          />
          <div v-if="preview" class="flex flex-1 flex-col border rounded-4">
            <SidePanelLayout
              v-slot="{ section }"
              :sections="tabs.data[0].sections"
              :doctype="_doctype"
              docname=""
              :preview="true"
            >
              <div
                v-if="section.name == 'contacts_section'"
                class="flex h-16 items-center justify-center text-base text-ink-gray-5"
              >
                {{ __('No contacts yet') }}
              </div>
            </SidePanelLayout>
          </div>
          <div
            v-else
            class="flex flex-1 justify-center items-center text-ink-gray-5 bg-surface-gray-2 rounded-4"
          >
            {{ __('Toggle on for Preview') }}
          </div>
        </div>
      </div>
    </template>
  </Dialog>
</template>
<script setup>
import SidePanelLayout from '@/components/SidePanelLayout.vue'
import SidePanelLayoutEditor from '@/components/SidePanelLayoutEditor.vue'
import { useDebounceFn } from '@vueuse/core'
import { useTelemetry } from '@framework/ui/telemetry'
import { Dialog, Badge, call, createResource } from 'frappe-ui'
import { ref, watch, onMounted, nextTick } from 'vue'

const props = defineProps({
  doctype: { type: String, default: 'CRM Lead' },
  /** The section to scroll to when the layout loads, by its name. */
  openSection: { type: String, default: null },
})

const emit = defineEmits(['reload'])

const { capture } = useTelemetry()

const show = defineModel({ type: Boolean })
const _doctype = ref(props.doctype)
const loading = ref(false)
const dirty = ref(false)
const preview = ref(false)

function getParams() {
  return { doctype: _doctype.value, type: 'Side Panel' }
}

const tabs = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  method: 'GET',
  cache: ['SidePanel', _doctype.value],
  params: getParams(),
  onSuccess(data) {
    tabs.originalData = JSON.parse(JSON.stringify(data))
  },
})

watch(
  () => tabs?.data,
  () => {
    dirty.value =
      JSON.stringify(tabs?.data) !== JSON.stringify(tabs?.originalData)
  },
  { deep: true },
)

onMounted(() => useDebounceFn(reload, 100)())

// Arrange page opens the editor on the section it was asked from
let isScrolled = false
watch(
  () => tabs.data?.[0]?.sections,
  async (sections) => {
    if (isScrolled || !props.openSection || !sections) return
    isScrolled = true
    await nextTick()
    document
      .querySelector(`[data-layout-section="${CSS.escape(props.openSection)}"]`)
      ?.scrollIntoView({ block: 'start' })
  },
  { immediate: true },
)

function reload() {
  nextTick(() => {
    tabs.params = getParams()
    tabs.reload()
  })
}

function saveChanges() {
  let _tabs = JSON.parse(JSON.stringify(tabs.data))
  _tabs.forEach((tab) => {
    tab.sections.forEach((section) => {
      if (!section.columns) return
      section.columns.forEach((column) => {
        if (!column.fields) return
        column.fields = column.fields
          .map((field) => field.fieldname)
          .filter(Boolean)
      })
    })
  })
  loading.value = true
  call(
    'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.save_fields_layout',
    {
      doctype: _doctype.value,
      type: 'Side Panel',
      layout: JSON.stringify(_tabs[0].sections),
    },
  ).then(() => {
    loading.value = false
    show.value = false
    capture('side_panel_layout_builder', { doctype: _doctype.value })
    emit('reload')
  })
}
</script>
