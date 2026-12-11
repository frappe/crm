// CRM's commands: page.crm.<name>(args) in a page script. Each app's crm_pages/commands.js
// declares its own the same way: args (the signature), one doc line, the views it works on
// (every view when left out), run(page, args) and, for a palette row on every page, palette
// (frontend/src/data/SCRIPTING.md, Commands from other apps).
import { openSettings } from '@/composables/settings'

export default {
  openSettings: {
    args: '({page?})',
    doc: 'Open CRM settings, at a page.',
    run: (page, { page: target } = {}) => openSettings(target),
  },
}
