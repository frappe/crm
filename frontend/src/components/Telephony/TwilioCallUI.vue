<template>
  <div v-show="showCallPopup" v-bind="$attrs">
    <div
      ref="callPopup"
      class="fixed z-20 flex w-60 cursor-move select-none flex-col rounded-6 bg-surface-gray-10 p-4 text-ink-gray-2 shadow-2xl"
      :style="style"
    >
      <div class="flex flex-row-reverse items-center gap-1">
        <MinimizeIcon
          class="h-4 w-4 cursor-pointer"
          @click="toggleCallWindow"
        />
      </div>
      <div class="flex flex-col items-center justify-center gap-3">
        <Avatar
          v-if="contact?.image"
          :image="contact.image"
          :label="contact.full_name"
          class="relative flex !h-24 !w-24 items-center justify-center [&>div]:text-[30px]"
          :class="onCall || calling ? '' : 'pulse'"
        />
        <div class="flex flex-col items-center justify-center gap-1">
          <div class="text-2xl-medium">
            {{ contact?.full_name ?? __('Unknown') }}
          </div>
          <div class="text-sm text-ink-gray-5">{{ contact?.mobile_no }}</div>
        </div>
        <CountUpTimer ref="counterUp">
          <div v-if="onCall" class="my-1 text-base">
            {{ counterUp?.updatedTime }}
          </div>
        </CountUpTimer>
        <div v-if="!onCall" class="my-1 text-base">
          {{
            callStatus == 'initiating'
              ? __('Initiating call...')
              : callStatus == 'ringing'
                ? __('Ringing...')
                : calling
                  ? __('Calling...')
                  : __('Incoming call...')
          }}
        </div>
        <div v-if="onCall" class="flex gap-2">
          <Button
            :icon="muted ? 'lucide-mic-off' : 'lucide-mic'"
            class="rounded-full"
            @click="toggleMute"
          />
          <Button
            class="cursor-pointer rounded-full"
            :tooltip="__('Add a Note')"
            :icon="NoteIcon"
            @click="openNoteModal"
          />
          <Button
            class="rounded-full bg-surface-red-7 hover:bg-surface-red-8 rotate-[135deg] text-ink-base"
            :tooltip="__('Hang Up')"
            :icon="PhoneIcon"
            @click="hangUpCall"
          />
        </div>
        <div v-else-if="calling || callStatus == 'initiating'">
          <Button
            size="md"
            variant="solid"
            theme="red"
            :label="__('Cancel')"
            class="rounded-6 text-ink-base"
            :disabled="callStatus == 'initiating'"
            @click="cancelCall"
          >
            <template #prefix>
              <PhoneIcon class="rotate-[135deg]" />
            </template>
          </Button>
        </div>
        <div v-else class="flex gap-2">
          <Button
            size="md"
            variant="solid"
            theme="green"
            :label="__('Accept')"
            class="rounded-6 text-ink-base"
            :iconLeft="PhoneIcon"
            @click="acceptIncomingCall"
          />
          <Button
            size="md"
            variant="solid"
            theme="red"
            :label="__('Reject')"
            class="rounded-6 text-ink-base"
            @click="rejectIncomingCall"
          >
            <template #prefix>
              <PhoneIcon class="rotate-[135deg]" />
            </template>
          </Button>
        </div>
      </div>
    </div>
  </div>
  <CallPill
    :visible="showSmallCallWindow"
    :contact="contact"
    :status="pillStatus"
    :tone="finished == 'no-answer' ? 'red' : null"
    :ringing="isRinging"
    :actions="pillActions"
    :moreActions="recordActions"
    :openable="!isFinished"
    @open="openFromPill"
  />
</template>

<script setup>
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import MinimizeIcon from '@/components/Icons/MinimizeIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import CountUpTimer from '@/components/CountUpTimer.vue'
import CallPill from '@/components/Telephony/CallPill.vue'
import { useDoctypeModal } from '@/composables/doctypeModal'
import { createInDialog } from '@/utils/recordDialog'
import { Device } from '@twilio/voice-sdk'
import { useDraggable, useWindowSize } from '@vueuse/core'
import { useTelemetry } from '@framework/ui/telemetry'
import { Avatar, call, createResource, frappeRequest } from 'frappe-ui'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const { capture } = useTelemetry()

let device = ''
let log = ref('Connecting...')
let _call = null

let showCallPopup = ref(false)
let showSmallCallWindow = ref(false)
let onCall = ref(false)
let calling = ref(false)
let muted = ref(false)
let callPopup = ref(null)
let counterUp = ref(null)
let callStatus = ref('')
let callDuration = ref('')
// how the last call ended, kept apart from Twilio's own CallStatus: 'ended' or 'no-answer'
let finished = ref('')
// the call's id outlives the call, for a note added after it ends
let callSid = ''
let cancelled = false
const isOutgoing = ref(false)

const phoneNumber = ref('')

const contact = ref({
  full_name: '',
  image: '',
  mobile_no: '',
})

watch(phoneNumber, (value) => {
  if (!value) return
  getContact.fetch()
})

const getContact = createResource({
  url: 'crm.api.integrations.telephony.get_contact_by_phone_number',
  method: 'GET',
  makeParams() {
    return {
      phone_number: phoneNumber.value,
    }
  },
  cache: ['contact', phoneNumber.value],
  onSuccess(data) {
    contact.value = data
  },
})

const { showModal } = useDoctypeModal()
const note = ref({
  name: '',
  title: '',
  content: '',
})

function openNoteModal() {
  if (!note.value.name)
    return createInDialog('CRM Call Log', {}, (n) => updateNote(n, true))
  showModal({
    name: note.value.name,
    doctype: 'CRM Call Log',
    title: 'Call Log',
    callbacks: { afterUpdate: updateNote },
  })
}

async function updateNote(_note, isInsert = false) {
  note.value = _note
  if (isInsert && _note.name) {
    await call('crm.api.integrations.telephony.add_note_to_call_log', {
      call_sid: callSid,
      note: _note,
    })
    capture('note_created')
  } else {
    capture('note_updated')
  }
}

const { width, height } = useWindowSize()

let { style } = useDraggable(callPopup, {
  initialValue: { x: width.value - 280, y: height.value - 310 },
  preventDefault: true,
})

function getAccessToken() {
  return frappeRequest({
    url: 'crm.api.integrations.ui.generate_access_token',
    method: 'GET',
  })
}

async function startupClient() {
  log.value = 'Requesting Access Token...'

  try {
    const data = await getAccessToken()
    log.value = 'Got a token.'
    intitializeDevice(data.token)
  } catch (err) {
    log.value = 'An error occurred. ' + err.message
  }
}

function intitializeDevice(token) {
  device = new Device(token, {
    codecPreferences: ['opus', 'pcmu'],
    fakeLocalDTMF: true,
    enableRingingState: true,
  })

  addDeviceListeners()

  device.register()
}

function addDeviceListeners() {
  device.on('registered', () => {
    log.value = 'Ready to make and receive calls!'
  })

  device.on('unregistered', () => {
    log.value = 'Logged out'
  })

  device.on('error', (error) => {
    log.value = 'Twilio.Device Error: ' + error.message
  })

  device.on('incoming', handleIncomingCall)

  device.on('tokenWillExpire', async () => {
    const data = await getAccessToken()
    device.updateToken(data.token)
  })
}

function toggleMute() {
  if (_call.isMuted()) {
    _call.mute(false)
    muted.value = false
  } else {
    _call.mute()
    muted.value = true
  }
}

function handleIncomingCall(call) {
  log.value = `Incoming call from ${call.parameters.From}`
  phoneNumber.value = call.parameters.From
  startCall(false)
  callSid = call.parameters.CallSid

  showCallPopup.value = true
  showSmallCallWindow.value = false
  _call = call

  // add event listener to call object
  call.on('cancel', endCall)
  call.on('disconnect', endCall)
  call.on('reject', endCall)
}

async function acceptIncomingCall() {
  log.value = 'Accepted incoming call.'
  onCall.value = true
  await _call.accept()
  counterUp.value.start()
}

function rejectIncomingCall() {
  _call.reject()
  log.value = 'Rejected incoming call'
}

function hangUpCall() {
  _call.disconnect()
  log.value = 'Hanging up call'
}

async function makeOutgoingCall(number) {
  phoneNumber.value = number

  if (device) {
    log.value = `Attempting to call ${number} ...`

    try {
      _call = await device.connect({
        params: { To: number },
      })

      startCall(true)
      // an outgoing call starts as the pill: the rep knows whom they called
      showCallPopup.value = false
      showSmallCallWindow.value = true
      callStatus.value = 'initiating'

      capture('make_outgoing_call')

      _call.on('messageReceived', (message) => {
        let info = message.content
        callStatus.value = info.CallStatus

        log.value = `Call status: ${info.CallStatus}`

        if (info.CallStatus == 'in-progress') {
          log.value = `Call in progress.`
          calling.value = false
          onCall.value = true
          counterUp.value.start()
        }
      })

      _call.on('accept', (call) => {
        log.value = `Initiated call!`
        callSid = call.parameters.CallSid
        calling.value = true
        onCall.value = false
      })
      _call.on('disconnect', endCall)
      _call.on('cancel', endCall)
    } catch (error) {
      log.value = `Could not connect call: ${error.message}`
    }
  } else {
    log.value = 'Unable to make call.'
  }
}

function cancelCall() {
  cancelled = true
  _call.disconnect()
}

// A call that was answered leaves "Call ended" and an outgoing one nobody picked up
// "No answer" in the pill, until closed; a declined, cancelled or missed incoming call goes.
function endCall() {
  if (!_call) return
  const result = onCall.value
    ? 'ended'
    : isOutgoing.value && !cancelled
      ? 'no-answer'
      : ''
  log.value = `Call ended: ${result || 'closed'}`
  _call = null
  calling.value = false
  onCall.value = false
  muted.value = false
  cancelled = false
  callDuration.value = counterUp.value.stop()
  showCallPopup.value = false
  callStatus.value = ''
  if (!result) return closeCall()
  finished.value = result
  showSmallCallWindow.value = true
}

// a new call drops the last one's result and note
function startCall(outgoing) {
  isOutgoing.value = outgoing
  finished.value = ''
  callStatus.value = ''
  callDuration.value = ''
  note.value = { name: '', title: '', content: '' }
}

function closeCall() {
  showCallPopup.value = false
  showSmallCallWindow.value = false
  callStatus.value = ''
  finished.value = ''
  note.value = { name: '', title: '', content: '' }
}

function callAgain() {
  closeCall()
  makeOutgoingCall(phoneNumber.value)
}

function toggleCallWindow() {
  showCallPopup.value = !showCallPopup.value
  showSmallCallWindow.value = !showSmallCallWindow.value
}

// the window draws only a live call: an ended one opens its note
function openFromPill() {
  if (isFinished.value) openNoteModal()
  else toggleCallWindow()
}

const router = useRouter()
const isFinished = computed(() => Boolean(finished.value))
// an incoming call not yet answered
const isRinging = computed(
  () => !isOutgoing.value && !onCall.value && !isFinished.value,
)

const pillStatus = computed(() => {
  if (finished.value == 'ended')
    return __('Call ended · {0}', [callDuration.value])
  if (finished.value == 'no-answer') return __('No answer')
  if (onCall.value) return counterUp.value?.updatedTime
  if (callStatus.value == 'ringing') return __('Ringing...')
  if (isOutgoing.value) return __('Calling...')
  return __('Incoming call')
})

const pillActions = computed(() => {
  const note = {
    label: __('Add a note'),
    icon: 'lucide-file-text',
    onClick: openNoteModal,
  }
  const close = { label: __('Close'), icon: 'lucide-x', onClick: closeCall }
  const end = (label, onClick) => ({
    label,
    icon: 'lucide-phone-off',
    theme: 'red',
    onClick,
  })
  if (finished.value == 'ended') return [note, close]
  if (finished.value == 'no-answer')
    return [
      { label: __('Call again'), icon: 'lucide-phone', onClick: callAgain },
      close,
    ]
  if (onCall.value)
    return [
      {
        label: muted.value ? __('Unmute') : __('Mute'),
        icon: muted.value ? 'lucide-mic-off' : 'lucide-mic',
        active: muted.value,
        onClick: toggleMute,
      },
      note,
      end(__('End call'), hangUpCall),
    ]
  if (isRinging.value)
    return [
      end(__('Decline'), rejectIncomingCall),
      {
        label: __('Accept'),
        icon: 'lucide-phone',
        theme: 'green',
        onClick: acceptIncomingCall,
      },
    ]
  return [end(__('End call'), cancelCall)]
})

const recordActions = computed(() => {
  const { deal, lead } = contact.value
  if (!deal && !lead) return []
  return [
    {
      label: deal ? __('Open deal') : __('Open lead'),
      icon: 'lucide-arrow-up-right',
      onClick: () =>
        router.push(
          deal
            ? { name: 'Deal', params: { dealId: deal } }
            : { name: 'Lead', params: { leadId: lead } },
        ),
    },
  ]
})

watch(
  () => log.value,
  (value) => {
    console.log(value)
  },
  { immediate: true },
)

defineExpose({ makeOutgoingCall, setup: startupClient })
</script>

<style scoped>
.pulse::before {
  content: '';
  position: absolute;
  border: 1px solid green;
  width: calc(100% + 20px);
  height: calc(100% + 20px);
  border-radius: 50%;
  animation: pulse 1s linear infinite;
}

.pulse::after {
  content: '';
  position: absolute;
  border: 1px solid green;
  width: calc(100% + 20px);
  height: calc(100% + 20px);
  border-radius: 50%;
  animation: pulse 1s linear infinite;
  animation-delay: 0.3s;
}

@keyframes pulse {
  0% {
    transform: scale(0.5);
    opacity: 0;
  }

  50% {
    transform: scale(1);
    opacity: 1;
  }

  100% {
    transform: scale(1.3);
    opacity: 0;
  }
}
</style>
