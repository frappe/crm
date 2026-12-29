<!-- One field of CRM's side panel, drawn through the field kit: a Button or HTML field across
     the panel, any other field in the kit's row. A User row rests on the user's avatar with
     its availability dot, a Dropdown row on its primary value. -->
<template>
  <div v-if="field.fieldtype === 'Button'" class="field">
    <ButtonControl
      :label="field.label"
      :icon="field.icon"
      :theme="getButtonTheme(field.button_color)"
      :variant="getButtonVariant(field.button_color)"
      :disabled="Boolean(field.read_only)"
      @click="emit('button', field)"
    />
  </div>
  <div v-else-if="field.fieldtype === 'HTML'" class="field">
    <component
      :is="getFieldComponent('HTML')"
      v-bind="node.ui?.props"
      :field="node"
    />
  </div>
  <SidePanelFieldRow
    v-else
    class="side-panel-row"
    :field="node"
    :record="record"
    :summaryOpensDetails="summaryOpensDetails"
    suppressMailto
    @expand="emit('expand', field)"
  >
    <template v-if="node.fieldtype === 'User'" #rest="{ value, placeholder }">
      <span
        class="flex min-w-0 flex-1 items-center gap-1.5 text-base leading-7"
      >
        <template v-if="value">
          <UserAvatar class="shrink-0" :user="value" size="xs" />
          <span class="truncate text-ink-gray-8">
            {{ getUser(value).full_name }}
          </span>
        </template>
        <span v-else class="truncate text-ink-gray-4">{{ placeholder }}</span>
      </span>
    </template>
    <template
      v-else-if="node.fieldtype === 'Dropdown'"
      #rest="{ value, placeholder }"
    >
      <span
        class="flex min-w-0 flex-1 items-center gap-1.5 text-base leading-7"
      >
        <span
          class="truncate"
          :class="value ? 'text-ink-gray-8' : 'text-ink-gray-4'"
        >
          {{ value || placeholder }}
        </span>
        <span
          class="lucide-chevron-down ms-auto size-4 shrink-0 text-ink-gray-5 opacity-0 group-hover/field:opacity-100"
          aria-hidden="true"
        />
      </span>
    </template>
  </SidePanelFieldRow>
</template>

<script setup>
import ButtonControl, {
  getButtonTheme,
  getButtonVariant,
} from '@/components/Controls/ButtonControl.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import { SidePanelFieldRow } from '@framework/ui'
import { provideScriptLinks } from '@/fieldKit/scriptLinks'
import { getFieldComponent } from '@framework/ui/FormLayout'

const props = defineProps({
  /** The field as the panel decided it (see `shownField`), with a script's own `create`, `edit` or `link`. */
  field: { type: Object, required: true },
  /** The same field as the kit's node. */
  node: { type: Object, required: true },
  record: { type: Object, default: undefined },
  summaryOpensDetails: { type: Function, default: undefined },
})

const emit = defineEmits(['expand', 'button'])

const { getUser } = usersStore()

provideScriptLinks(() => props.field)
</script>
