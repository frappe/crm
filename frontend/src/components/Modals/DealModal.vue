<template>
  <DefineBody>
    <div
      v-if="hasOrganizationSections || hasContactSections"
      class="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-3"
    >
      <div
        v-if="hasOrganizationSections"
        class="flex items-center gap-3 text-sm text-ink-gray-5"
      >
        <div>{{ __('Choose Existing Organization') }}</div>
        <Switch v-model="chooseExistingOrganization" />
      </div>
      <div
        v-if="hasContactSections"
        class="flex items-center gap-3 text-sm text-ink-gray-5"
      >
        <div>{{ __('Choose Existing Contact') }}</div>
        <Switch v-model="chooseExistingContact" />
      </div>
    </div>
    <div
      v-if="hasOrganizationSections || hasContactSections"
      class="h-px w-full border-t my-5"
    />
    <FieldLayout
      v-if="tabs.data?.length"
      :tabs="tabs.data"
      :data="deal.doc"
      doctype="CRM Deal"
    />
    <ErrorMessage v-if="error" class="mt-4" :message="__(error)" />
  </DefineBody>
  <FormSheet
    v-if="isPhone"
    v-model:open="show"
    :title="__('Create Deal')"
    :loading="isDealCreating"
    @submit="createDeal"
  >
    <div><ReuseBody /></div>
  </FormSheet>
  <Dialog v-else v-model:open="show" :size="'3xl'" bare>
    <template #default>
      <div class="flex max-h-[calc(100dvh-6rem)] flex-col">
        <div class="flex min-h-0 flex-1 flex-col bg-surface-elevation-2 pt-5">
          <div class="mb-5 flex items-center justify-between px-4 sm:px-6">
            <div>
              <Dialog.Title as-child>
                <h3 class="text-3xl-semibold leading-6 text-ink-gray-9">
                  {{ __('Create Deal') }}
                </h3>
              </Dialog.Title>
            </div>
            <div class="flex items-center gap-1">
              <Button
                v-if="isManager() && !isMobileView"
                variant="ghost"
                class="w-7"
                :tooltip="__('Edit Fields Layout')"
                :icon="EditIcon"
                @click="openQuickEntryModal"
              />
              <Dialog.Close as-child>
                <Button
                  :aria-label="__('Close')"
                  variant="ghost"
                  class="w-7"
                  icon="lucide-x"
                />
              </Dialog.Close>
            </div>
          </div>
          <!-- the modal only has a max height, so the viewport's h-full would not
               resolve: the root lays it out as a flex item instead -->
          <ScrollArea
            class="flex min-h-0 flex-1 flex-col"
            viewportClass="min-h-0 flex-1 px-4 pb-6 sm:px-6"
          >
            <ReuseBody />
          </ScrollArea>
        </div>
        <div class="px-4 pb-7 pt-4 sm:px-6">
          <div class="flex flex-row-reverse gap-2">
            <Button
              variant="solid"
              :label="__('Create')"
              :loading="isDealCreating"
              @click="createDeal"
            />
          </div>
        </div>
      </div>
    </template>
  </Dialog>
</template>

<script setup>
import EditIcon from '@/components/Icons/EditIcon.vue'
import FieldLayout from '@/components/FieldLayout/FieldLayout.vue'
import { usersStore } from '@/stores/users'
import { statusesStore } from '@/stores/statuses'
import { isMobileView } from '@/composables/settings'
import { showQuickEntryModal, quickEntryProps } from '@/composables/modals'
import { useDocument } from '@/data/document'
import { useTelemetry } from '@framework/ui/telemetry'
import FormSheet from '@/components/FormSheet.vue'
import { isPhone } from '@/composables/phone'
import { createReusableTemplate } from '@vueuse/core'
import { Dialog, Switch, createResource, ScrollArea } from 'frappe-ui'
import { computed, ref, onMounted, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  defaults: { type: Object, default: () => ({}) },
})

const { getUser, isManager } = usersStore()
const { getDealStatus, statusOptions } = statusesStore()

const show = defineModel({ type: Boolean })
// the form, in a phone's sheet or a computer's dialog
const [DefineBody, ReuseBody] = createReusableTemplate()
const router = useRouter()
const error = ref(null)

const { document: deal, triggerOnBeforeCreate } = useDocument('CRM Deal')

const hasOrganizationSections = ref(true)
const hasContactSections = ref(true)

const isDealCreating = ref(false)
const chooseExistingContact = ref(false)
const chooseExistingOrganization = ref(false)
const { capture } = useTelemetry()

const tabs = createResource({
  url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
  method: 'GET',
  cache: ['QuickEntry', 'CRM Deal'],
  params: { doctype: 'CRM Deal', type: 'Quick Entry' },
  auto: true,
  transform: (_tabs) => {
    hasOrganizationSections.value = false
    return _tabs.forEach((tab) => {
      tab.sections.forEach((section) => {
        section.columns.forEach((column) => {
          if (
            ['organization_section', 'organization_details_section'].includes(
              section.name,
            )
          ) {
            hasOrganizationSections.value = true
          } else if (
            ['contact_section', 'contact_details_section'].includes(
              section.name,
            )
          ) {
            hasContactSections.value = true
          }
          column.fields.forEach((field) => {
            if (field.fieldname == 'status') {
              field.fieldtype = 'Select'
              field.options = dealStatuses.value
              field.prefix = getDealStatus(deal.doc.status).color
            }

            if (field.fieldtype === 'Table') {
              deal.doc[field.fieldname] = []
            }
          })
        })
      })
    })
  },
})

watch(
  [chooseExistingOrganization, chooseExistingContact, () => tabs.data],
  ([organization, contact]) => {
    tabs.data?.forEach((tab) => {
      tab.sections.forEach((section) => {
        if (section.name === 'organization_section') {
          section.hidden = !organization
        } else if (section.name === 'organization_details_section') {
          section.hidden = organization
        } else if (section.name === 'contact_section') {
          section.hidden = !contact
        } else if (section.name === 'contact_details_section') {
          section.hidden = contact
        }
      })
    })
  },
  { immediate: true },
)

const dealStatuses = computed(() => statusOptions('deal'))

async function createDeal() {
  if (deal.doc.website && !deal.doc.website.startsWith('http')) {
    deal.doc.website = 'https://' + deal.doc.website
  }
  if (chooseExistingContact.value) {
    deal.doc['first_name'] = null
    deal.doc['last_name'] = null
    deal.doc['email'] = null
    deal.doc['mobile_no'] = null
  } else deal.doc['contact'] = null

  await triggerOnBeforeCreate?.()

  createResource({
    url: 'crm.fcrm.doctype.crm_deal.crm_deal.create_deal',
    params: { doc: deal.doc },
    auto: true,
    validate() {
      error.value = null
      if (deal.doc.annual_revenue) {
        if (typeof deal.doc.annual_revenue === 'string') {
          deal.doc.annual_revenue = deal.doc.annual_revenue.replace(/,/g, '')
        } else if (isNaN(deal.doc.annual_revenue)) {
          error.value = __('Annual Revenue should be a number')
          return error.value
        }
      }
      if (
        deal.doc.mobile_no &&
        isNaN(deal.doc.mobile_no.replace(/[-+() ]/g, ''))
      ) {
        error.value = __('Mobile number should be a number')
        return error.value
      }
      if (deal.doc.email && !deal.doc.email.includes('@')) {
        error.value = __('Invalid email address')
        return error.value
      }
      if (!deal.doc.status) {
        error.value = __('Status is required')
        return error.value
      }
      isDealCreating.value = true
    },
    onSuccess(name) {
      capture('deal_created')
      isDealCreating.value = false
      show.value = false
      router.push({ name: 'Deal', params: { dealId: name } })
    },
    onError(err) {
      isDealCreating.value = false
      if (!err.messages) {
        error.value = err.message
        return
      }
      error.value = err.messages.join('\n')
    },
  })
}

function openQuickEntryModal() {
  showQuickEntryModal.value = true
  quickEntryProps.value = { doctype: 'CRM Deal' }
  nextTick(() => (show.value = false))
}

onMounted(() => {
  deal.doc.no_of_employees = '1-10'
  Object.assign(deal.doc, props.defaults)
  chooseExistingOrganization.value = Boolean(props.defaults.organization)
  chooseExistingContact.value = Boolean(props.defaults.contact)

  if (!deal.doc.deal_owner) {
    deal.doc.deal_owner = getUser().name
  }
})

// the deal statuses may still be loading when the dialog opens
watch(
  dealStatuses,
  (statuses) => {
    if (!deal.doc.status && statuses[0]?.value) {
      deal.doc.status = statuses[0].value
    }
  },
  { immediate: true },
)
</script>
