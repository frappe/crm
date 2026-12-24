import { useEvent } from '@/composables/event'
import { globalStore } from '@/stores/global'
import { computed, onBeforeUnmount, onMounted } from 'vue'

const UPDATE = 'crm_booking_invite_update'

/** A record's events, refetched when a guest books or cancels from one of its links. */
export function useRecordEvents({ doctype, docname }) {
  const { events, eventsResource, startEndTime, startDate } = useEvent({
    doctype,
    docname,
  })
  const loaded = computed(() => Boolean(eventsResource.data))

  // the server tells a converted lead's deal under the deal's own name
  function onUpdate(data) {
    if (data?.doctype === doctype && data.name === docname)
      eventsResource.reload()
  }
  const { $socket } = globalStore()
  onMounted(() => $socket?.on(UPDATE, onUpdate))
  onBeforeUnmount(() => $socket?.off(UPDATE, onUpdate))

  return { events, loaded, startEndTime, startDate }
}
