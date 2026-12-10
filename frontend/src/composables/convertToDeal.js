import { useCrmOnboarding } from '@/composables/onboarding'
import { useDocument } from '@/data/document'
import { getMeta } from '@/stores/meta'
import { sessionStore } from '@/stores/session'
import { statusesStore } from '@/stores/statuses'
import { useTelemetry } from '@framework/ui/telemetry'
import { call, createResource } from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const leadDealFieldMap = { deal_owner: 'lead_owner' }
const skipPrefillFields = ['organization', 'status']

/**
 * Convert `lead` to a deal, as ConvertToDealModal and ConvertToDealSheet ask:
 * an existing or new organization and contact, and the deal's required fields
 * (`dealTabs`, filled from the lead). `close` runs once the deal is made, and
 * the page opens it.
 */
export function useConvertToDeal(lead, close) {
  const router = useRouter()
  const { user } = sessionStore()
  const { completeStep } = useCrmOnboarding()
  const { capture } = useTelemetry()

  const existingContactChecked = ref(false)
  const existingOrganizationChecked = ref(false)
  const existingContact = ref('')
  const existingOrganization = ref('')
  const error = ref('')

  const { triggerConvertToDeal } = useDocument('CRM Lead', lead.name)
  const { document: deal } = useDocument('CRM Deal')
  const dealTabs = useDealTabs(lead, deal)

  async function convertToDeal() {
    error.value = getChoiceError()
    if (error.value) return
    if (!existingContactChecked.value) existingContact.value = ''
    if (!existingOrganizationChecked.value) existingOrganization.value = ''

    await triggerConvertToDeal?.(lead, deal.doc, close)

    const dealName = await call(
      'crm.fcrm.doctype.crm_lead.crm_lead.convert_to_deal',
      {
        lead: lead.name,
        deal: deal.doc,
        existing_contact: existingContact.value,
        existing_organization: existingOrganization.value,
      },
    ).catch((err) => {
      error.value = getConvertError(err)
    })
    if (dealName) openDeal(dealName)
  }

  function getChoiceError() {
    if (existingContactChecked.value && !existingContact.value) {
      return __('Please select an existing contact')
    }
    if (existingOrganizationChecked.value && !existingOrganization.value) {
      return __('Please select an existing organization')
    }
    return ''
  }

  function openDeal(dealName) {
    close()
    existingContactChecked.value = false
    existingOrganizationChecked.value = false
    existingContact.value = ''
    existingOrganization.value = ''
    error.value = ''
    completeStep('convert_lead_to_deal', () => {
      localStorage.setItem('firstDeal' + user, dealName)
    })
    capture('convert_lead_to_deal')
    router.push({ name: 'Deal', params: { dealId: dealName } })
  }

  return {
    existingContactChecked,
    existingOrganizationChecked,
    existingContact,
    existingOrganization,
    error,
    deal,
    dealTabs,
    convertToDeal,
  }
}

function getConvertError(err) {
  if (err.exc_type != 'MandatoryError') {
    return __('Error converting to deal: {0}', [err.messages?.[0]])
  }
  const errorMessage = err.messages
    .map((msg) => {
      let arr = msg.split(': ')
      return arr[arr.length - 1].trim()
    })
    .join(', ')
  if (errorMessage.toLowerCase().includes('required')) {
    return __(errorMessage)
  }
  return __('{0} is required', [errorMessage])
}

// the deal's Required Fields layout, with its fields filled from the lead
function useDealTabs(lead, deal) {
  const { statusOptions, getDealStatus } = statusesStore()
  const { doctypeMeta: leadMeta } = getMeta('CRM Lead')
  const dealStatuses = computed(() => statusOptions('deal'))
  const leadFields = computed(() => leadMeta.value?.fields || [])

  const dealTabs = createResource({
    url: 'crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout',
    method: 'GET',
    cache: ['RequiredFields', 'CRM Deal'],
    params: { doctype: 'CRM Deal', type: 'Required Fields' },
    auto: true,
    transform: (_tabs) => {
      let hasFields = false
      eachField(_tabs, (field) => {
        hasFields = true
        if (field.fieldname == 'status') {
          field.fieldtype = 'Select'
          field.options = dealStatuses.value
          field.prefix = getDealStatus(deal.doc.status).color
        }
      })
      return hasFields ? _tabs : []
    },
  })

  watch(
    () => dealTabs.data,
    (tabs) => {
      deal.doc = { __newDocument: true, doctype: 'CRM Deal' }
      prefillFields(tabs)
    },
    { immediate: true },
  )

  watch(leadFields, () => prefillFields(dealTabs.data))

  function prefillFields(tabs) {
    eachField(tabs, (field) => {
      if (field.fieldtype === 'Table') deal.doc[field.fieldname] = []
      else prefillFromLead(field)
    })
  }

  function prefillFromLead(field) {
    if (skipPrefillFields.includes(field.fieldname)) return
    if (hasValue(deal.doc[field.fieldname])) return

    const leadFieldname = getLeadFieldname(field)
    if (!leadFieldname) return

    const value = lead[leadFieldname]
    if (hasValue(value)) deal.doc[field.fieldname] = value
  }

  function getLeadFieldname(field) {
    const mappedFieldname = leadDealFieldMap[field.fieldname]
    if (mappedFieldname) return mappedFieldname
    if (Object.hasOwn(lead, field.fieldname)) return field.fieldname

    return getMatchingCustomLeadField(field)?.fieldname
  }

  function getMatchingCustomLeadField(field) {
    if (!isCustomField(field)) return

    const matches = leadFields.value.filter((leadField) =>
      isMatchingCustomField(leadField, field),
    )
    return matches.length === 1 ? matches[0] : null
  }

  return dealTabs
}

function eachField(tabs, callback) {
  tabs?.forEach((tab) =>
    tab.sections?.forEach((section) =>
      section.columns?.forEach((column) => column.fields?.forEach(callback)),
    ),
  )
}

function isMatchingCustomField(leadField, dealField) {
  return (
    isCustomField(leadField) &&
    leadField.label === dealField.label &&
    leadField.fieldtype === dealField.fieldtype
  )
}

function isCustomField(field) {
  return Boolean(
    field?.is_custom_field ||
      field?.custom ||
      field?.fieldname?.startsWith('custom_') ||
      field?.name === `${field?.parent}-${field?.fieldname}`,
  )
}

function hasValue(value) {
  return value != null && value !== ''
}
