<template>
  <div class="pt-1.5">
    <div class="-mx-2 flex flex-wrap gap-x-1 gap-y-0.5">
      <Checkbox
        v-for="branch in BRANCHES"
        :key="branch.key"
        v-model="picked[branch.key]"
        class="fill-part"
        padded
        size="md"
        :label="branch.label()"
        @update:model-value="fromSite = false"
      />
      <Tooltip
        v-for="channel in LATER"
        :key="channel.key"
        :text="__('Set this up in Settings once setup is done')"
      >
        <!-- a disabled control takes no hover: the wrapper shows the tooltip -->
        <div>
          <Checkbox padded size="md" disabled :model-value="false">
            <template #label>
              {{ __('{0} · later', [channel.label()]) }}
            </template>
          </Checkbox>
        </div>
      </Tooltip>
    </div>
    <p v-if="showElsewhere" class="mt-3 text-p-base text-ink-gray-5">
      {{
        __(
          'Leads from other places, such as ad forms and marketplaces, come in a later update. Pick what fits for now.',
        )
      }}
    </p>
    <div class="mt-5 flex flex-wrap items-center gap-2">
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
    </div>
  </div>
</template>

<script setup>
import { BRANCHES } from '../steps'
import { isTickedFromSite } from '../website'
import { Button, Checkbox, Tooltip } from 'frappe-ui'
import { computed, inject, reactive, ref, watch } from 'vue'

// shown so people know they are coming; follow-up tickets build them
const LATER = [
  { key: 'whatsapp', label: () => __('WhatsApp') },
  { key: 'calls', label: () => __('Calls') },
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

/* Branches not picked are off (not a to-do) unless already set up; picked ones open next, and
   one that was off stays a to-do (put off) until it is answered. */
function save() {
  const queue = setupPreview.channels
  const steps = Object.fromEntries(
    BRANCHES.flatMap((branch) => {
      const status = state.steps[branch.key]
      if (picked[branch.key])
        return status === 'off' ? [[branch.key, 'skipped']] : []
      return ['done', 'off'].includes(status) ? [] : [[branch.key, 'off']]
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
