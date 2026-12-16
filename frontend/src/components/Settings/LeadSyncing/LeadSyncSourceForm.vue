<template>
  <div class="flex h-full flex-col text-ink-gray-8 max-sm:p-4">
    <!-- Header -->
    <div class="flex justify-between px-2 pt-2 max-sm:p-0">
      <div class="flex gap-1 -ml-4 w-9/12 max-sm:hidden">
        <Button
          variant="ghost"
          icon-left="lucide-chevron-left"
          :label="isLocal ? __('New Lead Sync Source') : savedName"
          size="md"
          class="cursor-pointer hover:bg-transparent focus:bg-transparent focus:outline-none focus:ring-0 focus:ring-offset-0 focus-visible:none active:bg-transparent active:outline-none active:ring-0 active:ring-offset-0 active:text-ink-gray-5 text-2xl-semibold hover:opacity-70 !pr-0 !max-w-96 !justify-start"
          @click="() => emit('updateStep', 'source-list')"
        />
      </div>
      <div
        class="flex item-center space-x-4 w-3/12 justify-end max-sm:w-full max-sm:justify-between"
      >
        <div class="flex items-center space-x-2">
          <Switch v-model="syncSource.enabled" size="sm" />
          <span class="text-sm text-ink-gray-7">{{ __('Enabled') }}</span>
        </div>

        <Button
          v-if="!isLocal && docResource?.document?.syncLeads"
          :label="__('Sync Now')"
          variant="outline"
          :loading="docResource?.document?.syncLeads.loading"
          @click="docResource?.document?.syncLeads.submit()"
        />

        <Teleport defer to="#settings-phone-actions" :disabled="!isPhone">
          <Button
            :label="isLocal ? __('Create') : __('Update')"
            icon-left="lucide-plus"
            variant="solid"
            :loading="
              sources.setValue.loading ||
              sources.insert.loading ||
              renaming ||
              docResource?.loading
            "
            @click="createOrUpdateSource"
          />
        </Teleport>
      </div>
    </div>

    <Tabs
      v-model="activeTab"
      as="div"
      :tabs="tabs"
      class="mt-2 flex-1 overflow-hidden [&>[data-slot=tab-panel]]:flex [&>[data-slot=tab-panel]]:min-h-0 [&>[data-slot=tab-panel]]:flex-col [&>[data-slot=tab-panel]]:overflow-auto"
    >
      <template #tab-panel="{ tab }">
        <div
          v-if="tab.label == 'Details'"
          class="overflow-hidden flex h-full flex-col gap-6 mt-4"
        >
          <!-- Form -->
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormControl
              v-model="syncSource.type"
              type="combobox"
              required="true"
              :options="supportedSourceTypes"
              :label="__('Source Type')"
              :placeholder="__('Select Source Type')"
            >
              <template v-if="selectedSourceType" #prefix>
                <component :is="selectedSourceType.icon" class="mr-2 size-4" />
              </template>

              <template #item-prefix="{ item }">
                <component :is="item.icon" class="size-4" />
              </template>
            </FormControl>

            <FormControl
              v-model="syncSource.name"
              type="text"
              required="true"
              :label="__('Source Name')"
              :placeholder="__('Enter Source Name')"
            />

            <Select
              v-if="fieldsMap.background_sync_frequency"
              v-model="syncSource.background_sync_frequency"
              class="w-full"
              required
              :options="fieldsMap.background_sync_frequency.options"
              :label="__('Background Sync Frequency')"
            />

            <FormControl
              v-model="syncSource.access_token"
              type="password"
              required="true"
              :label="__('Access Token')"
              :placeholder="__('Enter Access Token')"
            >
              <template #suffix>
                <a
                  target="_blank"
                  href="https://developers.facebook.com/docs/facebook-login/guides/access-tokens/"
                >
                  <LucideCircleQuestionMark class="w-4" />
                </a>
              </template>
            </FormControl>

            <FormControl
              v-if="!isLocal && sourceDoc && sourceDoc.last_synced_at"
              :modelValue="formatDate(sourceDoc.last_synced_at)"
              disabled
              type="datetime"
              :label="__('Last Synced At')"
            />

            <Link
              v-if="!isLocal"
              v-model="syncSource.facebook_page"
              label="Facebook Page"
              doctype="Facebook Page"
            />

            <Link
              v-if="!isLocal && syncSource.facebook_page"
              v-model="syncSource.facebook_lead_form"
              label="Lead Form"
              doctype="Facebook Lead Form"
              :filters="{
                page: syncSource.facebook_page,
              }"
            />
          </div>

          <!-- Mapping Grid -->
          <div
            v-if="
              syncSource.facebook_lead_form &&
              mappingFormDocResource &&
              mappingFormDocResource.document?.doc
            "
          >
            <FieldLayout
              :tabs="mappingTabs"
              :data="mappingFormDocResource.document.doc"
              doctype="Facebook Lead Form"
              :context="mappingContext"
            />
          </div>
        </div>

        <div v-if="tab.label == 'Failure Logs'" class="mt-4">
          <FailureLogs :key="savedName" :source="savedName" />
        </div>
      </template>
    </Tabs>

    <ErrorMessage :message="docResource?.document?.syncLeads.error" />
  </div>
</template>

<script setup>
import { useDocument } from '@/data/document'
import { onMounted, inject, ref, computed, watch } from 'vue'
import { supportedSourceTypes } from './leadSyncSourceConfig'
import {
  Button,
  FormControl,
  Switch,
  toast,
  ErrorMessage,
  Tabs,
  call,
} from 'frappe-ui'

import { getMeta } from '@/stores/meta'
import Link from '@/components/Controls/Link.vue'
import Select from '@/components/Controls/Select.vue'
import { useSettingsSubpage } from '@/components/Settings/settingsPhone'
import { isPhone } from '@/composables/phone'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import LucideCircleQuestionMark from '~icons/lucide/circle-question-mark'
import FailureLogs from './FailureLogs.vue'
import DetailsIcon from '@/components/Icons/DetailsIcon.vue'
import RefreshIcon from '@/components/Icons/RefreshIcon.vue'
import { formatDate } from '@/utils'

const props = defineProps({
  sourceData: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['updateStep'])

useSettingsSubpage({
  title: () => (isLocal.value ? __('New Lead Sync Source') : savedName.value),
  back: () => emit('updateStep', 'source-list'),
})

const tabs = computed(() => {
  const tabList = [
    {
      value: 'details',
      label: __('Details'),
      iconLeft: DetailsIcon,
    },
  ]

  if (!isLocal.value) {
    tabList.push({
      value: 'failure_logs',
      label: __('Failure Logs'),
      iconLeft: RefreshIcon,
    })
  }

  return tabList
})

const activeTab = ref('details')

const docResource = ref(null)
const mappingFormDocResource = ref(null)

const sourceDoc = computed(() => {
  if (!docResource.value) return
  return docResource.value?.document?.doc
})

const { meta, getFields } = getMeta('Lead Sync Source')
const fields = ref(getFields())

watch(
  () => meta.data,
  () => {
    fields.value = getFields()
  },
)

const fieldsMap = computed(() => {
  if (!fields.value) return {}

  const map = {}
  for (const field of fields.value) {
    map[field.fieldname] = field
  }
  return map
})

const sources = inject('sources')
const syncSource = ref({
  name: '',
  type: '',
  access_token: '',
  facebook_page: '',
  facebook_lead_form: '',
  enabled: true,
  background_sync_frequency:
    fieldsMap.value.background_sync_frequency?.default || 'Hourly',
})

const isLocal = ref(true)
// the name the source has on the server; syncSource.name is what the user typed
const savedName = ref('')
const renaming = ref(false)

const selectedSourceType = computed(() =>
  supportedSourceTypes.find((type) => type.value === syncSource.value.type),
)

// returns the new name, or null if the rename failed
async function renameSource(newName) {
  renaming.value = true
  let name
  try {
    name = await call('frappe.client.rename_doc', {
      doctype: 'Lead Sync Source',
      old_name: savedName.value,
      new_name: newName,
    })
  } catch (e) {
    toast.error(e?.messages?.[0] || __('Error renaming lead sync source'))
    return null
  } finally {
    renaming.value = false
  }

  savedName.value = name || newName
  docResource.value = getSourceDocResource(savedName.value)
  sources.reload()
  return savedName.value
}

async function updateSource(data) {
  let name = data.name?.trim()
  if (!name) {
    toast.error(__('Source Name is required'))
    return
  }

  if (name !== savedName.value) {
    name = await renameSource(name)
    if (!name) return
  }

  sources.setValue.submit(
    {
      ...data,
      name,
    },
    {
      onSuccess: () => {
        if (docResource.value) {
          docResource.value.document.reload()
        }

        mappingFormDocResource.value.document.save.submit()
      },
      onError(e) {
        toast.error(e.messages[0] || __('Error updating lead sync source'))
      },
    },
  )
}

function createSource() {
  sources.insert.submit(
    {
      ...syncSource.value,
      type: syncSource.value.type,
    },
    {
      onSuccess: (newDoc) => {
        toast.success(__('Lead sync source created successfully'))
        isLocal.value = false
        savedName.value = newDoc.name
        docResource.value = getSourceDocResource(newDoc.name)
      },
      onError(error) {
        toast.error(error.messages[0] || __('Error creating lead sync source'))
      },
    },
  )
}

function createOrUpdateSource() {
  if (isLocal.value) {
    createSource()
  } else {
    updateSource({
      ...syncSource.value,
      type: syncSource.value.type,
    })
  }
}

onMounted(() => {
  if (props.sourceData?.name) {
    Object.assign(syncSource.value, props.sourceData)
    isLocal.value = false // edit form
    savedName.value = props.sourceData.name
    docResource.value = getSourceDocResource(props.sourceData.name)
  }

  if (syncSource.value.facebook_lead_form) {
    mappingFormDocResource.value = useDocument(
      'Facebook Lead Form',
      syncSource.value.facebook_lead_form,
    )
  }
})

watch(
  () => sourceDoc.value,
  (newDoc) => {
    if (newDoc) {
      Object.assign(syncSource.value, {
        ...newDoc,
        type: newDoc.type,
      })

      mappingFormDocResource.value = useDocument(
        'Facebook Lead Form',
        syncSource.value.facebook_lead_form,
      )
    }
  },
)

watch(
  () => syncSource.value.facebook_page,
  (_, oldValue) => {
    if (!oldValue) return // on mount, the value changes from empty
    syncSource.value.facebook_lead_form = ''
  },
)

watch(
  () => syncSource.value.facebook_lead_form,
  (newVal) => {
    if (newVal) {
      mappingFormDocResource.value = useDocument('Facebook Lead Form', newVal)
    } else {
      mappingFormDocResource.value = null
    }
  },
)

const { getFields: getCRMLeadFields } = getMeta('CRM Lead')

const leadFields = computed(() => {
  const _fields = getCRMLeadFields() || []
  if (!_fields.length) return []

  return _fields.map((field) => {
    return {
      label: field.label,
      value: field.fieldname,
    }
  })
})

// the form's questions as a grid, each mapped to a lead field; saved with the source
const mappingTabs = [
  {
    name: 'mapping',
    sections: [
      {
        name: 'questions',
        hideBorder: true,
        columns: [
          {
            name: 'questions',
            fields: [
              {
                fieldname: 'questions',
                fieldtype: 'Table',
                label: __('Questions'),
                options: 'Facebook Lead Form Question',
              },
            ],
          },
        ],
      },
    ],
  },
]

const mappingContext = computed(() => ({
  fieldPropertyOverrides: {
    'questions.mapped_to_crm_field': {
      options: leadFields.value,
      placeholder: __('Not Synced'),
    },
  },
}))

function getSourceDocResource(name) {
  return useDocument('Lead Sync Source', name, {
    whitelistedMethods: {
      syncLeads: {
        method: 'sync_leads',
        onSuccess() {
          toast.success(__('Syncing started in background'))
        },
        onError(e) {
          toast.error(
            (e.messages ?? e.messages[0]) || __('Error syncing leads'),
          )
        },
      },
    },
  })
}
</script>
