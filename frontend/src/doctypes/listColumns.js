import WebsiteCell from '@/components/ListViews/cells/WebsiteCell.vue'
import { website } from '@/utils'
import { markRaw } from 'vue'

// List and kanban script columns CRM's doctypes share.

/** A website as its host, with an icon that opens the site; a phone row shows the host. */
export const WEBSITE_COLUMN = {
  fieldname: 'website',
  format: (value) => website(value) || '',
  component: markRaw(WebsiteCell),
}
