<!-- ⋯ "Export customizations to <app>" (Customize, developer mode): desk's Export Customizations on Frappe's export_customizations, plus this site's CRM layouts into the app's layouts.json. One line per row: the module (it picks the app and the file), the file, two switches, then a count of what the file will carry and Export. -->
<template>
  <Dialog v-model:open="open" :title="__('Export customizations')" size="lg">
    <div class="flex flex-col gap-3">
      <p class="text-p-base text-ink-gray-7">
        {{
          __(
            "Writes this site's changes to {0} into an app, so every site with the app gets them.",
            [label],
          )
        }}
      </p>
      <div class="flex flex-col">
        <div class="flex h-10 items-center gap-3">
          <Tooltip
            :text="
              __('The module picks the app and the folder the file goes in.')
            "
          >
            <span class="w-40 shrink-0 text-base text-ink-gray-7">
              {{ __('Module') }}
            </span>
          </Tooltip>
          <Combobox
            v-model="module"
            :options="moduleOptions"
            :loading="modules.loading && !modules.data"
            :aria-label="__('Module')"
            size="md"
            class="min-w-0 flex-1"
          />
        </div>
        <div class="flex h-10 items-center gap-3">
          <span class="w-40 shrink-0 text-base text-ink-gray-7">
            {{ __('File') }}
          </span>
          <span
            class="min-w-0 flex-1 truncate font-mono text-base text-ink-gray-7"
          >
            {{ file }}
          </span>
        </div>
        <div class="flex h-10 items-center gap-3">
          <Tooltip :text="__('Each migrate writes them to the site again.')">
            <span class="w-40 shrink-0 text-base text-ink-gray-7">
              {{ __('Apply on migrate') }}
            </span>
          </Tooltip>
          <Switch
            v-model="syncOnMigrate"
            :aria-label="__('Apply on migrate')"
          />
        </div>
        <div class="flex h-10 items-center gap-3">
          <Tooltip :text="__('The roles this site added to {0}.', [label])">
            <span class="w-40 shrink-0 text-base text-ink-gray-7">
              {{ __('Include permissions') }}
            </span>
          </Tooltip>
          <Switch
            v-model="withPermissions"
            :aria-label="__('Include permissions')"
          />
        </div>
      </div>
    </div>
    <template #actions>
      <div class="flex items-center justify-between gap-3">
        <span class="min-w-0 truncate text-base text-ink-gray-6">
          {{ carries }}
        </span>
        <Button
          variant="solid"
          :label="__('Export')"
          :loading="exporting"
          :disabled="!module"
          @click="exportCustomizations"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import {
  Button,
  Combobox,
  Dialog,
  Switch,
  Tooltip,
  call,
  createResource,
  toast,
} from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { getMessage } from './settingsDraft'

const props = defineProps({
  /** get_doctype_page's answer, in Customize with developer mode (it has `export`). */
  page: { type: Object, required: true },
})
const emit = defineEmits(['exported'])
const open = defineModel('open', { type: Boolean, default: false })

const label = computed(() => props.page.label || props.page.doctype)
const module = ref(props.page.module)
const syncOnMigrate = ref(true)
const withPermissions = ref(false)

// the modules of installed apps: a custom module has no app to write into
const modules = createResource({
  url: 'frappe.client.get_list',
  method: 'GET',
  params: {
    doctype: 'Module Def',
    fields: JSON.stringify(['name', 'app_name']),
    filters: JSON.stringify({ custom: 0 }),
    order_by: 'name asc',
    limit_page_length: 0,
  },
  cache: ['doctypePageModules'],
})
// the list loads when the dialog first opens, not with the page
watch(
  open,
  (isOpen) => isOpen && !modules.data && !modules.loading && modules.fetch(),
  { immediate: true },
)
const moduleOptions = computed(() =>
  (modules.data || []).map((each) => ({
    label: each.name,
    value: each.name,
  })),
)
const scrub = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '_')
/** The file Frappe writes, from the app's repository. */
const file = computed(() => {
  const app = modules.data?.find((each) => each.name === module.value)?.app_name
  if (!app || !module.value) return ''
  return `${app}/${scrub(module.value)}/custom/${scrub(props.page.doctype)}.json`
})

const carries = computed(() => {
  const { custom_fields, property_setters, layouts } = props.page.export || {}
  const parts = [
    custom_fields &&
      (custom_fields === 1
        ? __('1 custom field')
        : __('{0} custom fields', [custom_fields])),
    property_setters &&
      (property_setters === 1
        ? __('1 changed property')
        : __('{0} changed properties', [property_setters])),
    layouts && (layouts === 1 ? __('1 layout') : __('{0} layouts', [layouts])),
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : __('Nothing changed on this site')
})

const exporting = ref(false)
async function exportCustomizations() {
  exporting.value = true
  try {
    const result = await call(
      'crm.api.doctype_page.export_doctype_customizations',
      {
        doctype: props.page.doctype,
        module: module.value,
        sync_on_migrate: syncOnMigrate.value ? 1 : 0,
        with_permissions: withPermissions.value ? 1 : 0,
      },
    )
    toast.success(getExportedMessage(result))
    emit('exported', result)
    open.value = false
  } catch (error) {
    toast.error(getMessage(error))
  } finally {
    exporting.value = false
  }
}

function getExportedMessage({ path, layouts }) {
  if (path) return __('Exported. {0} written', [path])
  if (layouts?.length === 1) return __('Exported 1 layout')
  if (layouts?.length) return __('Exported {0} layouts', [layouts.length])
  return __('Nothing to export')
}
</script>
