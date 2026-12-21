import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'
import { getInboxAccount } from '../pieces/email/emailPiece'

export default defineStep({
  key: 'email',
  kind: 'branch',
  section: 'leads',
  label: () => __('Email'),
  todo: () => __('Connect your inbox'),
  piece: definePiece(() => import('../pieces/EmailPiece.vue')),
  say: {
    ask: () => [
      __(
        'Email: I file sales mail under the right lead, so nobody digs through inboxes. Connect your inbox below; passwords never go into this chat.',
      ),
    ],
    back: () => __('Back to your inbox.'),
    change: () => __('Changing your inbox.'),
    skipped: () => __('Email skipped for now'),
  },
  result: (status) => {
    const inbox = getInboxAccount(status.email_accounts)
    return inbox ? __('Connected {0}', [inbox.email_id]) : __('Inbox connected')
  },
  preview: { scene: 'rows', settings: () => __('Email accounts') },
})
