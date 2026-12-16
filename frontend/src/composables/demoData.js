import { createResource } from 'frappe-ui'
import { ref } from 'vue'
import { globalStore } from '@/stores/global'
import { refreshHome } from '@/composables/homeWidget'

const isDemoDataCreated = ref(window.demo_data_created || false)

const _clearDemoData = createResource({
  url: 'crm.api.settings.ui.clear_demo_data',
  onSuccess() {
    isDemoDataCreated.value = false
    window.location.reload()
  },
})

let listening = false

// demo data is created in the background while guided setup runs
function listenForDemoData($socket) {
  if (listening || !$socket) return
  listening = true
  $socket.on('crm_demo_data_ready', () => {
    isDemoDataCreated.value = true
    refreshHome()
  })
}

export function useDemoData() {
  const { $dialog, $socket } = globalStore()
  listenForDemoData($socket)

  const clearDemoData = () => {
    $dialog({
      title: __('Clear Demo Data'),
      message: __(
        'Are you sure you want to clear demo data? This action cannot be undone.',
      ),
      actions: [
        {
          label: __('Confirm'),
          theme: 'red',
          variant: 'solid',
          onClick: ({ close }) => {
            _clearDemoData.submit()
            close()
          },
        },
      ],
    })
  }

  return {
    isDemoDataCreated,
    clearDemoData,
  }
}
