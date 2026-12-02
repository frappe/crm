import { callEnabled } from '@/composables/telephony'
import { hasPermission } from '@/data/permission'
import { globalStore } from '@/stores/global'
import { openEmailAway } from '@framework/ui/components/Composer'
import { isEmailField, isPhoneField } from '@framework/ui/components/Fields'

/**
 * CRM's buttons on a list row's Email and Phone values: Email opens the floating
 * writer on the row's record, Call goes through CRM's calling integration.
 * The record page keeps its own composer, so it gets none yet.
 */
export function useFieldActions() {
  const { makeCall } = globalStore()
  return {
    for(field, value, record) {
      if (record?.surface !== 'list' || !value) return []
      if (isPhoneField(field)) return [callAction(String(value), makeCall)]
      if (isEmailField(field)) return [emailAction(record, String(value))]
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
