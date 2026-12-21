<template>
  <div class="pt-0.5">
    <div class="flex min-h-10 items-center gap-3">
      <span class="w-24 shrink-0 text-base text-ink-gray-5">
        {{ __('Allowed on') }}
      </span>
      <TextInput
        v-model="domains"
        variant="ghost"
        class="-ms-2 min-w-0 flex-1"
        placeholder="yourcompany.com"
        :disabled="disabled"
        :aria-label="__('Allowed on')"
      />
    </div>
    <Transition :enter-active-class="RISE_IN" :enter-from-class="RISE_FROM">
      <div v-if="kind" class="flex min-h-10 items-center gap-3">
        <span class="w-24 shrink-0 text-base text-ink-gray-5">
          {{ kind === 'code' ? __('Embed code') : __('Link') }}
        </span>
        <code
          class="min-w-0 flex-1 truncate font-mono text-sm text-ink-gray-7"
          :title="snippet"
        >
          {{ snippet }}
        </code>
        <Button
          variant="ghost"
          :icon-left="copied ? 'lucide-check' : 'lucide-copy'"
          :label="copied ? __('Copied') : __('Copy')"
          @click="copy"
        />
      </div>
    </Transition>
    <PieceActions class="mt-5">
      <!-- edits from the editor wait for Update form, or Undo edits -->
      <template v-if="isEdited">
        <Button
          variant="solid"
          :label="__('Update form')"
          :loading="publishing"
          :disabled="disabled || !canUpdate"
          @click="emit('update')"
        />
        <Button
          variant="ghost"
          :label="__('Undo edits')"
          :disabled="disabled"
          @click="emit('undo')"
        />
      </template>
      <template v-else-if="!kind">
        <Button
          variant="solid"
          :label="__('Get embed code')"
          @click="pick('code')"
        />
        <Button
          variant="ghost"
          :label="__('Just the link')"
          @click="pick('link')"
        />
      </template>
      <template v-else>
        <Button
          variant="solid"
          :label="__('Continue')"
          :loading="disabled"
          :disabled="Boolean(invalid.length)"
          @click="emit('continue', { kind, domains })"
        />
        <Button
          variant="ghost"
          :label="kind === 'code' ? __('Just the link') : __('Get embed code')"
          :disabled="disabled"
          @click="pick(kind === 'code' ? 'link' : 'code')"
        />
      </template>
      <Button
        variant="ghost"
        :label="__('Edit form')"
        :disabled="disabled"
        @click="emit('edit')"
      />
      <span class="ms-auto text-base text-ink-gray-5">{{ hint }}</span>
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import { parseDomains } from './formDraft'
import { Button, TextInput, toast } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const RISE_IN =
  'transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none'
const RISE_FROM = 'translate-y-2 opacity-0'

/* After publishing: where the form goes, its embed code or link, and Continue. Edit form opens the editor. */
const props = defineProps({
  publicUrl: { type: String, required: true },
  embedCode: { type: String, required: true },
  initialDomains: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  // the draft has edits the live form lacks
  isEdited: { type: Boolean, default: false },
  publishing: { type: Boolean, default: false },
  // nothing blocks a save (a field, labels, the title, hidden values)
  canUpdate: { type: Boolean, default: true },
})
// `site` is the allowed domain while the embed code shows, for the live preview
const emit = defineEmits(['continue', 'edit', 'update', 'undo', 'update:site'])

const domains = ref(parseDomains(props.initialDomains).domains.join(' '))
const kind = ref('')
const copied = ref(false)

const parsed = computed(() => parseDomains(domains.value))
const invalid = computed(() => parsed.value.invalid)
const snippet = computed(() =>
  kind.value === 'link' ? props.publicUrl : props.embedCode,
)
const hint = computed(() => {
  if (props.isEdited) return __('Your edits go live when you update the form')
  return invalid.value.length
    ? __('Not a website address: {0}', [invalid.value.join(', ')])
    : __('Embeds only work on sites you allow')
})

watch(
  [kind, parsed],
  () =>
    emit(
      'update:site',
      kind.value === 'code' ? parsed.value.domains[0] ?? '' : '',
    ),
  { immediate: true },
)

function pick(next) {
  kind.value = next
  copied.value = false
}

async function copy() {
  try {
    await navigator.clipboard.writeText(snippet.value)
    copied.value = true
  } catch (error) {
    console.error('Could not copy the form snippet', error)
    toast.error(__('Could not copy. Select the text and copy it.'))
  }
}
</script>
