import AttachmentIcon from '@/components/Icons/AttachmentIcon.vue'
import Email2Icon from '@/components/Icons/Email2Icon.vue'
import LinkIcon from '@/components/Icons/LinkIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import { addScriptQuickActions } from '@/utils/pageExtensions'

/**
 * The Lead and Deal side panel's quick actions in row order, as
 * RecordQuickActions takes them, each with its `run`. A script's quick actions
 * come after Attach; their keys get a `script:` prefix, so a script key never
 * runs a built-in action. `handlers` holds the built-in actions' runs: call,
 * email, website, attach, followUp and delete.
 */
export function getSidePanelQuickActions({
  canCall,
  canEmail,
  canDelete,
  scriptActions,
  handlers,
}) {
  const builtIn = (key, label, icon, extra) => ({
    key,
    label,
    icon,
    iconOnly: true,
    run: handlers[key],
    ...extra,
  })
  return [
    canCall && builtIn('call', 'Make a Call', PhoneIcon),
    builtIn('email', 'Send an Email', Email2Icon, { disabled: !canEmail }),
    builtIn('website', 'Go to Website', LinkIcon),
    builtIn('attach', 'Attach a File', AttachmentIcon),
    ...addScriptQuickActions([], scriptActions).map((action) => ({
      key: `script:${action.key}`,
      label: action.label,
      icon: action.icon,
      iconOnly: true,
      run: () => action.run?.(),
    })),
    builtIn('followUp', 'Follow up', 'lucide-calendar-clock'),
    canDelete &&
      builtIn('delete', 'Delete', 'lucide-trash-2', { theme: 'red' }),
  ].filter(Boolean)
}
