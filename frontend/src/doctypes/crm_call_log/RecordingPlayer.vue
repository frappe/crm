<!-- A call recording's player. Its length comes from the call, so nothing moves
     when the audio loads; a recording that fails to load says so. -->
<template>
  <div
    class="flex h-9 items-center gap-2 rounded-4 bg-surface-gray-2 pl-1 pr-3"
  >
    <Button
      variant="ghost"
      :icon="playing ? 'lucide-pause' : 'lucide-play'"
      :tooltip="failed ? __('Recording not available') : ''"
      :aria-label="playing ? __('Pause') : __('Play recording')"
      :disabled="failed"
      @click="toggle"
    />
    <span v-if="failed" class="flex-1 truncate text-base text-ink-gray-5">
      {{ __('Recording not available') }}
    </span>
    <template v-else>
      <Slider
        v-model="position"
        :aria-label="__('Seek recording')"
        class="min-w-0 flex-1"
        :max="length"
        :step="1"
        @value-commit="seek"
      />
      <span class="shrink-0 text-right text-p-sm tabular-nums text-ink-gray-6">
        {{ clock(position[0]) }} / {{ clock(length) }}
      </span>
    </template>
    <audio
      ref="audio"
      :src="src"
      preload="none"
      @timeupdate="tick"
      @loadedmetadata="measured = Math.round(audio.duration) || 0"
      @ended="playing = false"
      @error="onError"
    />
  </div>
</template>

<script setup>
import { clock } from '@/utils/callLog'
import { Button, Slider } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  src: { type: String, required: true },
  // seconds, the call's own length
  duration: { type: Number, default: 0 },
})

const audio = ref(null)
const playing = ref(false)
const failed = ref(false)
const position = ref([0])
// a call with no length of its own (a voicemail) takes it from the audio once that loads
const measured = ref(0)
const length = computed(() =>
  Math.max(1, Math.round(props.duration) || measured.value),
)

// a reload can bring a recording that was missing
watch(
  () => props.src,
  () => (failed.value = false),
)

function toggle() {
  if (playing.value) audio.value.pause()
  else audio.value.play().catch(onError)
  playing.value = !playing.value
}

function tick() {
  position.value = [Math.round(audio.value.currentTime)]
}

function seek([seconds]) {
  if (audio.value) audio.value.currentTime = seconds
}

function onError() {
  playing.value = false
  failed.value = true
}
</script>
