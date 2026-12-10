import { hasFlowLauncher } from '@/utils/flowLauncher'
import LucideMessagesSquare from '~icons/lucide/messages-square'
import LucideSquarePen from '~icons/lucide/square-pen'

export const RECENT_CHATS_LIMIT = 5

const SESSION_PATH = /^\/s\/([^/?#]+)(?:[?#]|$)/
const NEW_CHAT_PATH = /^\/(?:[?#]|$)/

// The Chat page is for a desktop for now; a phone keeps Flow's panel.
export function hasChatPage(phone) {
  return hasFlowLauncher() && !phone
}

export function flowPath(session) {
  return session ? `/s/${encodeURIComponent(session)}` : '/'
}

// The CRM route for a path Flow moved to, or null when the route already shows it or
// Flow is on a page CRM does not map, such as /agent/<name>.
export function chatRoute(path, session) {
  const opened = path.match(SESSION_PATH)?.[1]
  if (opened) {
    const id = decodeURIComponent(opened)
    return id === session ? null : { name: 'Chat', params: { session: id } }
  }
  return NEW_CHAT_PATH.test(path) && session ? { name: 'Chat' } : null
}

// Flow's chat, in a chunk of its own: a hover or focus on a chat's row downloads it before
// the Chat page mounts it.
// The build needs a frappe that has it (frappe/frappe#49214): on an older one, such as
// version-16 today, this import does not resolve and the build of CRM fails.
export const loadFlowChat = () =>
  import('@framework/ui/FlowChat').then((flow) => flow.FlowChat)

// A download that fails here is not an error yet: the Chat page shows it, with Try again.
const warmFlowChat = () => loadFlowChat().catch(() => {})

// Prefixed so a chat's id cannot match a route or saved view name in the sidebar.
export function chatKey(session) {
  return session ? `chat:${session}` : 'Chat'
}

export function chatRows(chats) {
  const newChat = {
    label: __('New chat'),
    icon: LucideSquarePen,
    key: chatKey(),
    to: { name: 'Chat' },
    warm: warmFlowChat,
  }
  return [
    newChat,
    ...chats.slice(0, RECENT_CHATS_LIMIT).map((chat) => ({
      label: chat.title || __('Untitled chat'),
      verbatim: true,
      icon: LucideMessagesSquare,
      key: chatKey(chat.name),
      to: { name: 'Chat', params: { session: chat.name } },
      warm: warmFlowChat,
    })),
  ]
}

export function isChatListStale(chats, session) {
  return Boolean(session) && !chats.some((c) => c.name === session)
}

// A null title means the chat has not loaded yet, not that it lost its title.
export function withTitle(chats, session, title) {
  const i = chats.findIndex((c) => c.name === session)
  if (i === -1 || title == null || chats[i].title === title) return chats
  return chats.map((c, j) => (j === i ? { ...c, title } : c))
}
