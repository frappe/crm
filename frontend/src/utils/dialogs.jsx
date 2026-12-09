import SheetDialog from '@/components/SheetDialog.vue'
import { isPhone } from '@/composables/phone'
import { Button, Dialog, ErrorMessage } from 'frappe-ui'
import { spriteIcon } from '@/utils/spriteIcon'
import { reactive, ref } from 'vue'

let dialogs = ref([])

export function isDialogOpen() {
  return dialogs.value.some((d) => d.show)
}

// a phone asks in a bottom sheet: the message, then each action full width, and Cancel
export let Dialogs = {
  name: 'Dialogs',
  render() {
    return dialogs.value.map((dialog) =>
      isPhone.value ? renderSheet(dialog) : renderDialog(dialog),
    )
  },
}

function renderDialog(dialog) {
  return (
    <Dialog
      title={dialog.title}
      size={dialog.size}
      icon={dialog.icon}
      theme={dialog.theme}
      position={dialog.position}
      actions={dialog.actions}
      open={dialog.show}
      onUpdate:open={(val) => setShown(dialog, val)}
    >
      {{ default: () => renderBody(dialog) }}
    </Dialog>
  )
}

function renderSheet(dialog) {
  const close = () => setShown(dialog, false)
  return (
    <SheetDialog
      title={dialog.title}
      closeOnBack={dialog.closeOnBack ?? true}
      open={dialog.show}
      onUpdate:open={(val) => setShown(dialog, val)}
    >
      {{
        default: () => renderBody(dialog),
        actions: () => (
          <div class="flex flex-col gap-2">
            {getSheetActions(dialog.actions, dialog.cancelLabel).map((action) => (
              <Button
                size="lg"
                label={action.label}
                variant={action.variant}
                theme={action.theme}
                disabled={action.disabled}
                loading={action.loading}
                onClick={() =>
                  action.onClick ? action.onClick({ close }) : close()
                }
              />
            ))}
          </div>
        ),
      }}
    </SheetDialog>
  )
}

function renderBody(dialog) {
  return [
    dialog.message && (
      <p class="text-p-base text-ink-gray-7">{dialog.message}</p>
    ),
    dialog.html && <div v-html={dialog.html} />,
    <ErrorMessage class="mt-2" message={dialog.error} />,
  ]
}

function setShown(dialog, show) {
  dialog.show = show
  if (!show) dialog.onClose?.()
}

/**
 * A phone sheet's buttons: the dialog's actions, then Cancel (or the dialog's
 * `cancelLabel`) last, which closes it.
 */
export function getSheetActions(actions = [], cancelLabel = '') {
  const shown = (actions || []).filter(Boolean)
  const cancel = cancelLabel || __('Cancel')
  const cancelAction = shown.find((action) => action.label === cancel)
  const others = shown.filter((action) => action !== cancelAction)
  return [...others, cancelAction || { label: cancel }]
}

/** Ask before unsaved changes to a record (`noun`, such as "task") are dropped; true to drop them. */
export function confirmDiscard(noun) {
  return new Promise((resolve) => {
    const keep = __('Keep editing')
    createDialog({
      title: __('Discard changes?'),
      message: __('Your changes to this {0} are not saved.', [noun]),
      size: 'sm',
      cancelLabel: keep,
      // it may ask while Back is moving the page: an entry of its own would undo that
      closeOnBack: false,
      onClose: () => resolve(false),
      actions: [
        { label: keep, onClick: ({ close }) => close() },
        {
          label: __('Discard'),
          variant: 'solid',
          theme: 'red',
          onClick: ({ close }) => {
            resolve(true)
            close()
          },
        },
      ],
    })
  })
}

export function createDialog(dialogOptions) {
  let dialog = reactive(dialogOptions)
  dialog.actions = withLegacyCloseContext(dialog.actions)
  Object.assign(dialog, withLegacyIcon(dialog))
  dialog.key = 'dialog-' + dialogs.value.length
  dialog.show = false
  setTimeout(() => {
    dialog.show = true
  }, 0)
  dialogs.value.push(dialog)
  return dialog
}

const APPEARANCE_THEMES = {
  warning: 'amber',
  info: 'blue',
  danger: 'red',
  success: 'green',
}

// Saved Form Scripts may still use `onClick(close)`; frappe-ui now passes `{ close }`.
function withLegacyCloseContext(actions) {
  return actions?.map((action) => {
    if (!action.onClick) return action
    return {
      ...action,
      onClick: ({ close }) => {
        const context = () => close()
        context.close = close
        return action.onClick(context)
      },
    }
  })
}

// Saved Form Scripts may still pass the old icon object ({ name, appearance }) or a feather name.
function withLegacyIcon({ icon, theme }) {
  const legacy = isLegacyIconObject(icon) ? icon : {}
  const tone = theme ?? legacy.theme ?? APPEARANCE_THEMES[legacy.appearance]
  return {
    icon: spriteIcon(legacy.name ?? icon),
    theme: tone === 'yellow' ? 'amber' : tone,
  }
}

// Icon components such as `~icons/lucide/*` also carry a `name`.
function isLegacyIconObject(icon) {
  return typeof icon?.name === 'string' && !icon.render && !icon.setup
}
