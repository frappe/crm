import { defineStep, toEditedPart } from './defineStep'
import { definePiece } from '../pieceLoader'
import email from './email'
import form from './form'
import importStep from './import'

export default defineStep({
  key: 'channels',
  section: 'leads',
  piece: definePiece(() => import('../pieces/ChannelsPiece.vue')),
  say: {
    ask: () => [
      __(
        'Now, leads. A lead is anyone who might buy from you. The CRM keeps each one with its emails, calls and notes.',
      ),
      __('How do leads reach you today? Pick all that apply.'),
    ],
    back: () => __('Back to how leads reach you.'),
    change: () => __('Changing how leads come in. Leads already added stay.'),
  },
  // a branch Channels did not pick is off; the picked ones may still be waiting
  result: (status, steps) => getChannelsResult(steps),
  preview: { scene: 'rows' },
  toFlow: (preview) => ({ channels: [...preview.channels] }),
  // the piece ticks its channels from setupPreview.channels: the draft is that list of keys
  draft: {
    part: 'lead_channels',
    label: () => __('Lead channels'),
    icon: 'lucide-mail',
    toPiece: ({ values }) => [...(values.channels ?? [])],
    toPart: (channels, part) => toEditedPart(part, { channels: [...channels] }),
    line: ({ values }) => getChannelsLine(values.channels ?? []),
  },
})

export function getChannelsResult(steps) {
  const branches = [email, form, importStep]
  return getChannelsLine(
    branches.map((entry) => entry.key).filter((key) => steps[key] !== 'off'),
  )
}

function getChannelsLine(channels) {
  const labels = [email, form, importStep]
    .filter((entry) => channels.includes(entry.key))
    .map((entry) => entry.label())
  if (!labels.length) return __('No lead channels for now')
  const list = new Intl.ListFormat(undefined, { type: 'conjunction' })
  return __('Leads come from {0}', [list.format(labels)])
}
