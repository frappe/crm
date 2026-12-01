<!-- One line of a contact card: the primary email or mobile no, with copy, send or call and edit on hover, and a +N chip for the other values. Edit or the chip opens every value under the line, to make one primary, edit, delete or add one. -->
<template>
  <div class="flex flex-col">
    <div
      class="group/line relative flex h-9 items-center gap-2.5 rounded-4 pl-2.5 pr-1.5 text-base text-ink-gray-5 hover:bg-surface-gray-2"
    >
      <span :class="[icon, 'size-[15px] shrink-0']" aria-hidden="true" />
      <template v-if="line.primary">
        <span class="min-w-0 flex-1 truncate text-ink-gray-9">
          {{ line.primary.value }}
        </span>
        <!-- the chip keeps its place; the actions float over the value to its left -->
        <div class="relative flex shrink-0 items-center">
          <div
            class="pointer-events-none absolute right-full top-1/2 flex -translate-y-1/2 items-center gap-1 bg-surface-gray-2 opacity-0 transition-opacity before:absolute before:inset-y-0 before:right-full before:w-3.5 before:bg-[linear-gradient(to_right,transparent,var(--surface-gray-2))] focus-within:pointer-events-auto focus-within:opacity-100 group-hover/line:pointer-events-auto group-hover/line:opacity-100"
            :class="line.moreCount ? 'pr-1' : ''"
          >
            <Button
              v-for="action in lineActions"
              :key="action.label"
              class="!size-6.5"
              variant="ghost"
              :icon="action.icon"
              :label="action.label"
              :tooltip="action.label"
              @click="action.onClick"
            />
          </div>
          <button
            v-if="line.moreCount"
            type="button"
            class="h-6 min-w-6.5 rounded-3 bg-surface-gray-3 px-1.5 text-xs text-ink-gray-7 hover:bg-surface-gray-4"
            :aria-label="allLabel"
            :aria-expanded="expanded"
            @click="toggleList"
          >
            +{{ line.moreCount }}
          </button>
        </div>
      </template>
      <button
        v-else-if="canWrite"
        type="button"
        class="min-w-0 flex-1 truncate text-left text-ink-gray-4"
        @click="startAdd"
      >
        {{ addLabel }}…
      </button>
      <span v-else class="min-w-0 flex-1 truncate text-ink-gray-4">
        {{ emptyLabel }}
      </span>
    </div>
    <div v-if="expanded" class="flex flex-col pb-1.5 pl-[35px] pr-2.5">
      <template v-for="option in line.options" :key="option.name">
        <ValueInput
          v-if="editing === option.name"
          v-model="draft"
          :label="__('Edit {0}', [option.value])"
          :submitLabel="__('Save')"
          :loading="saving"
          @submit="saveEdit(option)"
          @cancel="editing = null"
        />
        <div
          v-else
          class="group/value relative -mx-1.5 flex h-7.5 items-center gap-2 rounded-3 px-1.5 text-sm hover:bg-surface-gray-2"
        >
          <span
            class="min-w-0 flex-1 truncate"
            :class="option.selected ? 'text-ink-gray-9' : 'text-ink-gray-6'"
          >
            {{ option.value }}
          </span>
          <span v-if="option.selected" class="text-xs text-ink-green-6">
            {{ __('Primary') }}
          </span>
          <div
            v-if="canWrite"
            class="pointer-events-none absolute inset-y-0.5 right-0.5 flex items-center gap-0.5 rounded-3 bg-surface-gray-2 pl-3 opacity-0 focus-within:pointer-events-auto focus-within:opacity-100 group-hover/value:pointer-events-auto group-hover/value:opacity-100"
          >
            <button
              v-if="!option.selected"
              type="button"
              class="px-1.5 text-xs text-ink-gray-6 hover:text-ink-gray-9"
              @click="option.onClick()"
            >
              {{ __('Make primary') }}
            </button>
            <Button
              class="!size-6.5"
              variant="ghost"
              icon="lucide-pencil"
              :label="__('Edit {0}', [option.value])"
              @click="startEdit(option)"
            />
            <Button
              class="!size-6.5"
              variant="ghost"
              icon="lucide-trash-2"
              :label="__('Delete {0}', [option.value])"
              @click="option.onDelete(option)"
            />
          </div>
        </div>
      </template>
      <ValueInput
        v-if="adding"
        v-model="draft"
        class="pt-1"
        :label="addLabel"
        :placeholder="field.itemPlaceholder"
        :submitLabel="__('Add')"
        :loading="saving"
        @submit="saveNew"
        @cancel="cancelAdd"
      />
      <button
        v-else-if="canWrite"
        type="button"
        class="-mx-1.5 flex h-7.5 items-center gap-1.5 rounded-3 px-1.5 text-sm text-ink-gray-5 hover:bg-surface-gray-2 hover:text-ink-gray-9"
        @click="startAdd"
      >
        <span class="lucide-plus size-3.5" aria-hidden="true" />
        {{ addLabel }}
      </button>
    </div>
  </div>
</template>

<script setup>
import ValueInput from '@/components/Contacts/ValueInput.vue'
import { copyToClipboard } from '@/utils'
import { getCardLine } from '@/utils/contactList'
import { Button, toast } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  /** 'email' or 'mobile' */
  kind: { type: String, required: true },
  /** The field useContactFields made for email_id or mobile_no. */
  field: { type: Object, required: true },
  canWrite: { type: Boolean, default: false },
  /** Offer to send to (email) or call (mobile) the primary value. */
  canAct: { type: Boolean, default: false },
})

const emit = defineEmits(['act'])

/** Every value shows under the line. */
const expanded = defineModel('expanded', { type: Boolean, default: false })

const isEmail = computed(() => props.kind === 'email')
const line = computed(() => getCardLine(props.field))
const icon = computed(() =>
  isEmail.value ? 'lucide-mail' : 'lucide-smartphone',
)
const addLabel = computed(() =>
  isEmail.value ? __('Add email') : __('Add mobile no'),
)
const emptyLabel = computed(() =>
  isEmail.value ? __('No email') : __('No mobile no'),
)
const allLabel = computed(() =>
  isEmail.value ? __('All emails') : __('All mobile numbers'),
)

const lineActions = computed(() => {
  const value = line.value.primary?.value
  const actions = [
    {
      label: isEmail.value ? __('Copy email') : __('Copy mobile no'),
      icon: 'lucide-copy',
      onClick: () => copyToClipboard(value),
    },
  ]
  if (props.canAct) {
    actions.push({
      label: isEmail.value ? __('Send email') : __('Call'),
      icon: isEmail.value ? 'lucide-send' : 'lucide-phone',
      onClick: () => emit('act', value),
    })
  }
  if (props.canWrite) {
    actions.push({
      label: isEmail.value ? __('Edit email') : __('Edit mobile no'),
      icon: 'lucide-pencil',
      onClick: () => startEdit(line.value.primary),
    })
  }
  return actions
})

const editing = ref(null)
const adding = ref(false)
const draft = ref('')
const saving = ref(false)

// a closed list forgets a half-made edit
watch(expanded, (open) => {
  if (open) return
  editing.value = null
  adding.value = false
})

function toggleList() {
  expanded.value = !expanded.value
}

function startEdit(option) {
  adding.value = false
  editing.value = option.name
  draft.value = option.value
  expanded.value = true
}

function startAdd() {
  editing.value = null
  adding.value = true
  draft.value = ''
  expanded.value = true
}

function cancelAdd() {
  adding.value = false
  if (!line.value.options.length) expanded.value = false
}

async function saveEdit(option) {
  const done = await save(() =>
    option.onSave({ ...option, value: draft.value }),
  )
  if (done) editing.value = null
}

async function saveNew() {
  const done = await save(() => props.field.onCreate(draft.value))
  if (done) adding.value = false
}

async function save(write) {
  draft.value = draft.value.trim()
  const error = draft.value ? props.field.validate?.(draft.value) : ''
  if (!draft.value || error) {
    if (error) toast.error(error)
    return false
  }
  saving.value = true
  try {
    return Boolean(await write())
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not save {0}', [draft.value]))
    return false
  } finally {
    saving.value = false
  }
}
</script>
