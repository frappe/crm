import { isPhone } from '@/composables/phoneLayout'
import { usersStore } from '@/stores/users'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'

/** Whether this user reaches the DocType page from here: a System Manager on a computer. */
export function canOpenDoctypePage() {
  return usersStore().isAdmin() && !isPhone.value
}

/** The DocType page of `doctype`: its DocType record's page. */
export function getDoctypePageRoute(doctype) {
  return getDoctypeRoute('DocType', doctype)
}

/** The ⋯ Customize group's "DocType" item on `doctype`'s record and list pages, or null for those who cannot open it; it opens the page with `router`. */
export function getDoctypePageItem(doctype, router) {
  if (!canOpenDoctypePage()) return null
  return {
    label: __('DocType'),
    icon: 'lucide-file-cog',
    onClick: () => router.push(getDoctypePageRoute(doctype)),
  }
}
