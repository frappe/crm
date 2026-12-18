import { io } from 'socket.io-client'
import { getCachedListResource, getCachedResource, toast } from 'frappe-ui'

export function initSocket() {
  let socketio_port = window.socketio_port || 9000
  let host = window.location.hostname
  let siteName = window.site_name
  let port = window.location.port ? `:${socketio_port}` : ''
  let protocol = port ? 'http' : 'https'
  let url = `${protocol}://${host}${port}/${siteName}`

  let socket = io(url, {
    withCredentials: true,
    // Retry for good, with growing random gaps, so open tabs don't all
    // reconnect at the same moment while the server is slow.
    reconnectionDelay: 2000,
    reconnectionDelayMax: 30000,
    randomizationFactor: 0.5,
  })
  socket.on('refetch_resource', (data) => {
    if (data.cache_key) {
      let resource =
        getCachedResource(data.cache_key) ||
        getCachedListResource(data.cache_key)
      if (resource) {
        resource.reload()
      }
    }
  })
  // a page script was saved or deleted: the next page this tab opens runs the new one
  socket.on('crm_form_script_updated', () =>
    import('@/router').then(({ reloadOnNextPage }) => reloadOnNextPage()),
  )
  // ERPNext made a customer from a deal this user changed, on any page
  socket.on('crm_customer_created', () => {
    toast.success(__('Customer Created Successfully'))
  })
  return socket
}
