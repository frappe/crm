import { callEnabled } from '@/composables/telephony'
import { hasPermission } from '@/data/permission'
import { globalStore } from '@/stores/global'
import { openEmailAway } from '@framework/ui/components/Composer'
import { isEmailField, isPhoneField } from '@framework/ui/components/Fields'

/**
 * CRM's buttons on Email and Phone values: Call goes through CRM's calling
 * integration, in a list row and on a record page. Email opens the floating
 * writer on a list row's record; the record page keeps its own composer.
 */
export function useFieldActions() {
  const { makeCall } = globalStore()
  return {
    for(field, value, record) {
      if (!record || !value) return []
      if (isPhoneField(field)) return [callAction(String(value), makeCall)]
      if (isEmailField(field) && record.surface === 'list')
        return [emailAction(record, String(value))]
      return []
    },
  }
}

function callAction(number, makeCall) {
  return {
    label: __('Call'),
    icon: 'lucide-phone',
    unavailable: callEnabled.value ? undefined : __('Calling is not set up'),
    run: () => makeCall(number),
  }
}

// An Email field means the doctype takes email (recordPage's hasEmail), so only the permission is left to check.
function emailAction({ doctype, name }, email) {
  return {
    label: __('Email'),
    icon: 'lucide-mail',
    unavailable: hasPermission(doctype, 'email')
      ? undefined
      : __('You cannot send email from {0}', [__(doctype)]),
    run: () => openEmailAway(doctype, name, email),
  }
}
