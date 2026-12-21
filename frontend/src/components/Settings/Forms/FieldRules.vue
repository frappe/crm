<template>
  <TextInput
    v-model="saved.placeholder"
    :size
    :label="__('Placeholder')"
    :placeholder="__('Shown in the empty field')"
  />
  <!-- conditions: show, require or lock this field from other answers -->
  <div v-if="!alwaysAsked" class="flex flex-col gap-4">
    <div class="flex min-h-8 items-center gap-1.5">
      <span class="text-base text-ink-gray-7">{{ __('Conditions') }}</span>
      <Tooltip :text="ruleHint">
        <span
          class="lucide-info size-4 text-ink-gray-5"
          :aria-label="ruleHint"
        />
      </Tooltip>
    </div>
    <TextInput
      v-model="saved.depends_on"
      :size
      :label="__('Visible if')"
      :placeholder="rulePlaceholder"
    />
    <TextInput
      v-model="saved.mandatory_depends_on"
      :size
      :label="__('Mandatory if')"
      :placeholder="rulePlaceholder"
    />
    <TextInput
      v-model="saved.read_only_depends_on"
      :size
      :label="__('Read-only if')"
      :placeholder="rulePlaceholder"
    />
  </div>
  <!-- a Link field whose records guests can't see shows an empty dropdown on the public page -->
  <div v-if="guestSelectMissing" class="flex flex-col items-start gap-2">
    <span class="text-base text-ink-amber-5">
      {{ __("Guests can't see {0} records yet", [row.options]) }}
    </span>
    <Button
      variant="ghost"
      :loading="granting"
      :label="__('Let guests pick them')"
      @click="emit('grant-guest')"
    />
  </div>
</template>

<script setup>
import { usersStore } from '@/stores/users'
import { Button, TextInput, Tooltip } from 'frappe-ui'
import { computed } from 'vue'

/*
 * The field settings only Settings → Forms has, in the form editor's field
 * view: placeholder, the conditions, and guest access for a Link field.
 */
const props = defineProps({
  // the editor row; its `saved` is the web form row these settings live on
  row: { type: Object, required: true },
  size: { type: String, default: 'md' },
  // asked on every submission (a booking's email), so no condition may hide it
  alwaysAsked: { type: Boolean, default: false },
  guestSelectMissing: { type: Boolean, default: false },
  granting: { type: Boolean, default: false },
})
const emit = defineEmits(['grant-guest'])

const saved = computed(() => props.row.saved)

// only a Sales Manager or System Manager can save an eval: condition
const { isManager } = usersStore()
const rulePlaceholder = computed(() =>
  isManager() ? 'eval:doc.fieldname == "value"' : 'fieldname',
)
const ruleHint = computed(() =>
  isManager()
    ? __(
        'A field name, true while that field has a value, or an expression such as eval:doc.country == "India". Leave blank for no condition.',
      )
    : __(
        'A field name, true while that field has a value. Leave blank for no condition.',
      ),
)
</script>
