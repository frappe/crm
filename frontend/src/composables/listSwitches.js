import { getMeta } from '@/stores/meta'
import {
  SWITCHES_SETTING,
  getSwitchFilters,
  getSwitchOptions,
  getSwitchTags,
  getTagFields,
  getValidSwitches,
} from '@/utils/listSwitches'
import { call, toast } from 'frappe-ui'
import { computed, shallowRef } from 'vue'

/**
 * A list page's switches, as its list script sets them (`use(script)`). Each
 * user's choice is kept in their Frappe user settings for the doctype, which
 * load with its meta.
 */
export function useListSwitches(doctype) {
  // an unknown slug's page has no doctype, and no meta to load
  const userSettings = doctype ? getMeta(doctype).userSettings : {}
  const script = shallowRef(null)

  const switches = computed(() =>
    getValidSwitches(script.value?.switches || []),
  )
  const saved = computed(() => userSettings[doctype]?.[SWITCHES_SETTING] || {})
  const filters = computed(() => getSwitchFilters(switches.value, saved.value))
  const tags = computed(() => getSwitchTags(switches.value, saved.value))
  const tagFields = computed(() => getTagFields(tags.value))
  const options = computed(() =>
    getSwitchOptions(switches.value, saved.value, set),
  )

  async function set(name, value) {
    const choices = { ...saved.value, [name]: value }
    userSettings[doctype] = {
      ...userSettings[doctype],
      [SWITCHES_SETTING]: choices,
    }
    try {
      // the server merges this key into the user's other settings
      await call('frappe.model.utils.user_settings.save', {
        doctype,
        user_settings: JSON.stringify({ [SWITCHES_SETTING]: choices }),
      })
    } catch (error) {
      toast.error(error.messages?.[0] || __('Could not save the setting'))
    }
  }

  return {
    use: (context) => (script.value = context),
    filters,
    tags,
    tagFields,
    options,
  }
}
