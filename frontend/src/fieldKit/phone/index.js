import { isPhone } from '@/composables/phone'
import { getFieldComponent, registerFieldType } from '@framework/ui/FormLayout'
import {
  computed,
  defineAsyncComponent,
  defineComponent,
  h,
  ref,
  watch,
} from 'vue'

// loaded as a phone starts, so a desktop page carries none of them
const PhoneDateField = defineAsyncComponent(
  () => import('./PhoneDateField.vue'),
)
const PhoneLinkField = defineAsyncComponent(
  () => import('./PhoneLinkField.vue'),
)
const PhoneSelectField = defineAsyncComponent(
  () => import('./PhoneSelectField.vue'),
)
const PhoneTableMultiSelectField = defineAsyncComponent(
  () => import('./PhoneTableMultiSelectField.vue'),
)

// a form that drew a picker before its chunk came would grow as it came
const isLoaded = ref(false)
watch(
  isPhone,
  (phone) => {
    if (!phone || isLoaded.value) return
    const pickers = [
      PhoneDateField,
      PhoneLinkField,
      PhoneSelectField,
      PhoneTableMultiSelectField,
    ]
    // the wrapper's own loader, so the picker draws in the form's first frame
    Promise.all(pickers.map((picker) => picker.__asyncLoader())).then(
      () => (isLoaded.value = true),
    )
  },
  { immediate: true },
)

/** Whether a form draws its final fields: on a phone, once its pickers load. */
export const isFormKitReady = computed(() => !isPhone.value || isLoaded.value)

/**
 * CRM's phone pickers in the kit's forms, a shim until frappe-ui's pickers have phone modes:
 * below 640px a form's picker opens CRM's bottom sheet. A side panel row (`panel`), a grid
 * cell (`row`) and a read-only field keep the kit's control. When frappe-ui ships a phone mode,
 * raise frappe-ui, drop that line here and delete the CRM sheet it used.
 */

// swap after frappe-ui release: Link search sheet, with the Combobox phone mode
phoneSheet('Link', PhoneLinkField)
// swap after frappe-ui release: as Link
phoneSheet('Dynamic Link', PhoneLinkField)
// swap after frappe-ui release: Select phone mode
phoneSheet('Select', PhoneSelectField)
// swap after frappe-ui release: Combobox phone mode
phoneSheet('Autocomplete', PhoneSelectField)
// swap after frappe-ui release: DatePicker phone sheet (frappe/frappe-ui#1401)
phoneSheet('Date', PhoneDateField)
// swap after frappe-ui release: DateTimePicker phone mode
phoneSheet('Datetime', PhoneDateField)
// swap after frappe-ui release: MultiSelect phone mode
phoneSheet('Table MultiSelect', PhoneTableMultiSelectField)

/** Whether a kit control with these props draws CRM's phone sheet instead. */
export function usesPhoneSheet({ panel, row, field } = {}) {
  return isPhone.value && !panel && !row && !field?.readOnly
}

// the kit's control stays registered behind the switch, which picks by width as it draws
function phoneSheet(fieldtype, PhoneControl) {
  const KitControl = getFieldComponent(fieldtype)
  registerFieldType(
    fieldtype,
    defineComponent({
      name: `PhoneSheet${fieldtype.replace(/ /g, '')}`,
      inheritAttrs: false,
      setup(_, { attrs, slots }) {
        return () =>
          h(usesPhoneSheet(attrs) ? PhoneControl : KitControl, attrs, slots)
      },
    }),
  )
}
