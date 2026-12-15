import {
  canOpenDoctypePage,
  getDoctypePageRoute,
} from '@/components/DoctypePage/doctypePageEntry'
import { getPageDoctype } from './paletteScope'

/**
 * "Edit DocType: <doctype>" on a record or list page, for a System Manager on
 * a computer: it opens the doctype's DocType page. None on the DocType page.
 */
export function doctypePageCommands(route) {
  const doctype = getPageDoctype(route)
  if (!doctype || doctype === 'DocType' || !canOpenDoctypePage()) return []
  return [
    {
      id: 'page-edit-doctype',
      group: 'Customize',
      title: __('Edit DocType: {0}', [doctype]),
      translate: false,
      icon: 'file-cog',
      keywords: 'doctype customize form fields layout settings',
      to: getDoctypePageRoute(doctype),
    },
  ]
}
