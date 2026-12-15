// A Customize dialog over a record dialog has no address of its own: the
// record dialog under it keeps its URL, so Back closes the Customize dialog
// (asking first with changes), the page stays and the record dialog shows.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

const host = vi.hoisted(() => ({ leaves: 0, close: null }))

// the dialog closes when it is left, as one without changes does
vi.mock('@/components/CustomizeDialog/CustomizeDialog.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    __esModule: true,
    default: defineComponent({
      emits: ['update:modelValue', 'part'],
      setup(_, { emit, expose }) {
        // its close button, Esc, or a close after Save
        host.close = () => emit('update:modelValue', false)
        expose({
          leave: () => {
            host.leaves++
            emit('update:modelValue', false)
          },
        })
        return () => h('div', { class: 'customize' })
      },
    }),
  }
})
vi.mock('@/components/CustomizeDialog/customizeAddress', async () => {
  const { closeCustomizeDialog } = await import(
    '@/components/CustomizeDialog/customizeDialog'
  )
  return {
    closeAddressedDialog: closeCustomizeDialog,
    isCustomizeAddressed: ref(false),
    showCustomizePart: () => {},
  }
})

const { openCustomizeDialog, customizeRequest } = await import(
  '@/components/CustomizeDialog/customizeDialog'
)
const { default: CustomizeDialogHost } = await import(
  '@/components/CustomizeDialog/CustomizeDialogHost.vue'
)

const page = defineComponent({ render: () => h('div') })
let app, router

async function mountHost() {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tasks/:name', component: page },
      { path: '/tasks', component: page },
    ],
  })
  await router.push('/tasks')
  await router.push('/tasks/TASK-1')
  app = createApp({ render: () => h(CustomizeDialogHost) })
  app.use(router)
  app.mount(document.createElement('div'))
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r))
  await nextTick()
}

describe('Back over a Customize dialog from a record dialog', () => {
  beforeEach(async () => {
    host.leaves = 0
    customizeRequest.value = null
    await mountHost()
  })
  afterEach(() => app.unmount())

  it('closes it, the record dialog’s address stays', async () => {
    const afterClose = vi.fn()
    openCustomizeDialog({ doctype: 'CRM Task', afterClose })
    await settle()
    router.back()
    await settle()
    expect(host.leaves).toBe(1)
    expect(afterClose).toHaveBeenCalledOnce()
    expect(customizeRequest.value).toBe(null)
    expect(router.currentRoute.value.fullPath).toBe('/tasks/TASK-1')
  })

  it('closing it any other way (close, Esc, after Save) runs afterClose too', async () => {
    const afterClose = vi.fn()
    openCustomizeDialog({ doctype: 'CRM Task', afterClose })
    await settle()
    host.close()
    expect(afterClose).toHaveBeenCalledOnce()
  })

  it('leaves Back alone once it is closed, and for other dialogs', async () => {
    openCustomizeDialog({ doctype: 'CRM Deal', initialPart: 'Details' })
    await settle()
    await router.push('/tasks')
    expect(router.currentRoute.value.fullPath).toBe('/tasks')
    expect(host.leaves).toBe(0)
  })
})
