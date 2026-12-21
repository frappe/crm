<template>
  <PieceChoices
    :choices="stage === 'ask' ? askChoices : ownChoices"
    :disabled="state.busy"
    @pick="pick"
  />
  <PieceActions v-if="stage === 'ask' || isChange" class="mt-3">
    <Button
      v-if="isChange"
      variant="ghost"
      :label="__('Keep it as it was')"
      :disabled="state.busy"
      @click="setup.cancelChange()"
    />
    <Button
      v-else
      variant="ghost"
      :label="__('Skip the form')"
      :disabled="state.busy"
      @click="skip"
    />
  </PieceActions>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import PieceChoices from '../PieceChoices.vue'
import { forgetLinkLater, rememberLinkLater } from './savedForm'
import { Button } from 'frappe-ui'
import { inject, ref } from 'vue'

/*
 * "Do you already have a contact form on your website?" No makes a fresh
 * form; Yes asks what to do with the site's own form. `fresh` and `copy` go to
 * the form piece; "link it later" puts the step off here.
 */
const props = defineProps({
  // own: back from the copy stage, at the three rows for the site's own form
  start: { type: String, default: 'ask' },
})
const emit = defineEmits(['fresh', 'copy'])

const setup = inject('flowSetup')
const { state } = setup
const isChange = Boolean(state.open?.change)
const stage = ref(props.start)

const askChoices = [
  { key: 'no', icon: 'lucide-file-plus', label: __('No, make one here') },
  { key: 'yes', icon: 'lucide-globe', label: __('Yes, my site has one') },
]
const ownChoices = [
  { key: 'copy', icon: 'lucide-copy', label: __('Copy my form into the CRM') },
  { key: 'make', icon: 'lucide-file-plus', label: __('Make a fresh form') },
  {
    key: 'later',
    icon: 'lucide-link',
    label: __('Keep my form, link it later'),
  },
]

if (stage.value === 'ask')
  setup.say('flow', __('Do you already have a contact form on your website?'))

function pick({ key, label }) {
  if (state.busy) return
  setup.say('me', label)
  if (key === 'yes') return askOwn()
  if (key === 'later') return linkLater()
  emit(key === 'copy' ? 'copy' : 'fresh')
}

function askOwn() {
  setup.say(
    'flow',
    __(
      "Entries from your own form stay in your form tool and don't reach the CRM. I can copy your form into the CRM, so each entry comes in as a lead. Or start a fresh one, or keep yours for now.",
    ),
  )
  stage.value = 'own'
}

/* Put off: Ready's Still to do brings the question back; the form's past entries can come in from a sheet now. */
async function linkLater() {
  const isImportOpen = [undefined, 'off'].includes(state.steps.import)
  const next = isImportOpen
    ? {
        key: 'import',
        offer: 'past_entries',
        lines: [
          __(
            "Your form keeps working as it is. Linking it to the CRM is a later step: it waits in Still to do on the Ready page. Want its past entries in the CRM now? Export them from your form tool as a spreadsheet and I'll import them.",
          ),
        ],
      }
    : {
        lines: [
          __(
            'Your form keeps working as it is. Linking it to the CRM is a later step: it waits in Still to do on the Ready page.',
          ),
        ],
      }
  rememberLinkLater()
  const done = await setup.finishPiece('form', {
    line: __('Using your own form · link it later'),
    status: 'skipped',
    next,
  })
  if (!done) forgetLinkLater()
}

function skip() {
  forgetLinkLater()
  setup.skipPiece('form', __('Web form skipped for now'))
}
</script>
