<template>
  <div class="pt-4">
    <!-- the first chip's box lines up with the content's edge. The later chips have no box:
         their own padding spaces them and the last one's reaches into the outline's padding,
         so all five fit one row. -->
    <div class="-me-2 flex flex-wrap items-center gap-1">
      <Button
        v-for="branch in BRANCHES"
        :key="branch.key"
        :variant="picked[branch.key] ? 'subtle' : 'outline'"
        :class="picked[branch.key] && 'border border-transparent'"
        :aria-pressed="picked[branch.key]"
        :label="branch.label()"
        @click="toggle(branch.key)"
      >
        <template #prefix>
          <img
            v-if="branch.key === 'form' && favicon"
            :src="favicon"
            alt=""
            class="size-4 rounded-sm object-contain"
            @error="faviconFailed = true"
          />
          <component :is="ICONS[branch.key]" v-else class="size-4" />
        </template>
      </Button>
      <div class="flex items-center">
        <Tooltip
          v-for="channel in LATER"
          :key="channel.key"
          :text="__('Set this up in Settings once setup is done')"
        >
          <!-- a disabled control takes no hover: the wrapper shows the tooltip -->
          <div>
            <Button
              variant="ghost"
              disabled
              :label="__('{0} · later', [channel.label()])"
            >
              <template #prefix>
                <component :is="channel.icon" class="size-4" />
              </template>
            </Button>
          </div>
        </Tooltip>
      </div>
    </div>
    <p v-if="showElsewhere" class="mt-3 text-p-base text-ink-gray-5">
      {{
        __(
          'Leads from other places, such as ad forms and marketplaces, come in a later update. Pick what fits for now.',
        )
      }}
    </p>
    <PieceActions class="mt-5">
      <Button
        variant="solid"
        :label="count ? __('Continue') : __('None of these yet')"
        :loading="state.busy"
        @click="save"
      />
      <Button
        v-if="state.open?.change"
        variant="ghost"
        :label="__('Keep it as it was')"
        @click="setup.cancelChange()"
      />
      <Button
        v-if="!showElsewhere"
        variant="ghost"
        :label="__('Somewhere else')"
        @click="showElsewhere = true"
      />
      <span class="ms-auto text-base text-ink-gray-5">{{ hint }}</span>
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import { BRANCHES } from '../steps'
import { isTickedFromSite } from '../website'
import EmailIcon from '@/components/Icons/EmailIcon.vue'
import FileSpreadsheetIcon from '@/components/Icons/FileSpreadsheetIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import { Button, Tooltip } from 'frappe-ui'
import { computed, h, inject, reactive, ref, watch } from 'vue'

const ICONS = {
  email: EmailIcon,
  form: () => h('span', { class: 'lucide-globe' }),
  import: FileSpreadsheetIcon,
}

// shown so people know they are coming; follow-up tickets build them
const LATER = [
  { key: 'whatsapp', label: () => __('WhatsApp'), icon: WhatsAppIcon },
  { key: 'calls', label: () => __('Calls'), icon: PhoneIcon },
]

const setup = inject('flowSetup')
const { state, setupPreview } = setup
const list = new Intl.ListFormat(undefined, { type: 'conjunction' })

/* Ticked from the website piece's draft, what is already set up, or what Flow filled in. */
const picked = reactive(
  Object.fromEntries(
    BRANCHES.map((branch) => [
      branch.key,
      setupPreview.channels.includes(branch.key) ||
        state.steps[branch.key] === 'done',
    ]),
  ),
)
const fromSite = ref(
  !state.open.change && isTickedFromSite(setup, setupPreview.channels),
)
const showElsewhere = ref(false)

// the website piece's favicon, or a globe when there is none or it fails to load
const faviconFailed = ref(false)
const favicon = computed(
  () => !faviconFailed.value && setupPreview.brand.favicon,
)
watch(
  () => setupPreview.brand.favicon,
  () => (faviconFailed.value = false),
)

function toggle(key) {
  picked[key] = !picked[key]
  fromSite.value = false
}

const count = computed(() => BRANCHES.filter((b) => picked[b.key]).length)
const hint = computed(() => {
  if (fromSite.value && count.value) return __('Ticked from your website')
  if (count.value) return __('{0} picked', [count.value])
  return __('Pick any')
})

watch(
  picked,
  () => {
    setupPreview.channels = BRANCHES.map((branch) => branch.key).filter(
      (key) => picked[key],
    )
  },
  { immediate: true },
)

watch(
  () => state.open?.prefill?.channels,
  (channels) => {
    if (!channels) return
    for (const branch of BRANCHES)
      picked[branch.key] = channels.includes(branch.key)
    fromSite.value = false
  },
  { immediate: true },
)

/* Branches not picked are off (not a to-do): one set up before keeps its records but leaves the
   list. Picked ones with no answer yet open next (on a Change, only the ones added); one that
   was off stays a to-do (put off) until it is answered. */
function save() {
  const queue = setupPreview.channels.filter((key) =>
    [undefined, 'off'].includes(state.steps[key]),
  )
  const steps = Object.fromEntries(
    BRANCHES.flatMap((branch) => {
      const status = state.steps[branch.key]
      if (picked[branch.key])
        return status === 'off' ? [[branch.key, 'skipped']] : []
      return status === 'off' ? [] : [[branch.key, 'off']]
    }),
  )
  const labels = BRANCHES.filter((branch) => picked[branch.key]).map((branch) =>
    branch.label(),
  )
  setup.finishPiece('channels', {
    line: labels.length
      ? __('Leads come from {0}', [list.format(labels)])
      : __('No lead channels for now'),
    steps,
    queue,
  })
}
</script>
