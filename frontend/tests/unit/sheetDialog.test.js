import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick } from 'vue'

const host = vi.hoisted(() => ({}))

vi.mock('frappe-ui', async () => {
  const { defineComponent, h } = await import('vue')
  const frame = (kind) =>
    defineComponent({
      props: { open: Boolean, title: String },
      setup:
        (props, { slots }) =>
        () =>
          props.open
            ? h('div', { [`data-${kind}`]: props.title }, [
                slots.title?.(),
                slots.default?.(),
                slots.actions?.(),
              ])
            : null,
    })
  return {
    BottomSheet: frame('sheet'),
    Dialog: frame('dialog'),
    ErrorMessage: () => null,
    Button: defineComponent({
      props: { label: String },
      emits: ['click'],
      setup:
        (props, { emit }) =>
        () =>
          h('button', { onClick: () => emit('click') }, props.label),
    }),
  }
})
vi.mock('@/composables/phone', async () => {
  const { ref } = await import('vue')
  host.isPhone = ref(false)
  return { isPhone: host.isPhone, useBackClose: vi.fn() }
})
vi.mock('@/utils/spriteIcon', () => ({ spriteIcon: () => null }))

const { default: SheetDialog } = await import('@/components/SheetDialog.vue')
const { Dialogs, createDialog, getSheetActions } = await import(
  '@/utils/dialogs'
)

let app, root

function mount(component) {
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(component)
  app.config.globalProperties.__ = (text) => text
  app.mount(root)
}

afterEach(() => {
  app?.unmount()
  root?.remove()
  host.isPhone.value = false
})

describe('SheetDialog', () => {
  const render = () =>
    mount(() =>
      h(
        SheetDialog,
        { open: true, title: 'Schedule' },
        {
          default: () => h('p', 'Body'),
          actions: () => h('button', 'Create'),
        },
      ),
    )

  it('is a Dialog on a computer', () => {
    render()
    expect(root.querySelector('[data-dialog="Schedule"]')).not.toBeNull()
    expect(root.querySelector('[data-sheet]')).toBeNull()
  })

  it('is a bottom sheet on a phone, its actions pinned at the foot', () => {
    host.isPhone.value = true
    render()
    const sheet = root.querySelector('[data-sheet="Schedule"]')
    expect(sheet).not.toBeNull()
    expect(sheet.querySelector('.sticky.bottom-0').textContent).toBe('Create')
  })

  it('keeps room under the body, so the pinned actions never cover its last field', () => {
    host.isPhone.value = true
    render()
    const actions = root.querySelector('[data-sheet] .sticky.bottom-0')
    expect(actions.previousElementSibling.classList).toContain('pb-2')
  })

  it('leaves Back to the URL hash when it holds the sheet open', async () => {
    const { useBackClose } = await import('@/composables/phone')
    host.isPhone.value = true
    useBackClose.mockClear()
    mount(() =>
      h(SheetDialog, { open: true, title: 'Breakdown', closeOnBack: false }),
    )
    const [isOpen] = useBackClose.mock.calls[0]
    expect(root.querySelector('[data-sheet="Breakdown"]')).not.toBeNull()
    expect(isOpen()).toBe(false)
  })
})

describe('createDialog on a phone', () => {
  it('asks in a sheet, with each action and Cancel', async () => {
    host.isPhone.value = true
    globalThis.__ = (text) => text
    const onClick = vi.fn(({ close }) => close())
    mount(Dialogs)
    const dialog = createDialog({
      title: 'Discard unsaved changes?',
      message: 'Your edits are not saved.',
      actions: [{ label: 'Discard', variant: 'solid', onClick }],
    })
    await new Promise((resolve) => setTimeout(resolve))
    await nextTick()

    const sheet = root.querySelector('[data-sheet="Discard unsaved changes?"]')
    const buttons = [...sheet.querySelectorAll('button')]
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Discard',
      'Cancel',
    ])
    buttons[0].click()
    expect(onClick).toHaveBeenCalled()
    expect(dialog.show).toBe(false)
  })

  it("ends with the dialog's own cancel label, as Discard changes? does", () => {
    globalThis.__ = (text) => text
    const actions = [{ label: 'Keep editing' }, { label: 'Discard' }]
    expect(
      getSheetActions(actions, 'Keep editing').map((a) => a.label),
    ).toEqual(['Discard', 'Keep editing'])
  })

  it('keeps a Cancel the dialog already has', () => {
    globalThis.__ = (text) => text
    const actions = [{ label: 'Delete' }, { label: 'Cancel' }]
    expect(getSheetActions(actions)).toEqual(actions)
    expect(getSheetActions([{ label: 'Move' }]).map((a) => a.label)).toEqual([
      'Move',
      'Cancel',
    ])
  })
})
