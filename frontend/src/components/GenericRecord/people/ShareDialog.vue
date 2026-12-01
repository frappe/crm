<!-- Who can open a record: add people at the top, change or remove each person's rights below, and
     the share with everyone as its own setting. A Dialog on a computer, a sheet on a phone. -->
<template>
  <SheetDialog v-model:open="open" :title="__('Share {0}', [title])">
    <div class="flex flex-col gap-5">
      <div class="flex flex-col gap-3">
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <UserPickerSheet
              v-if="isPhone"
              :title="__('Add people')"
              :picked="picked"
              :exclude="taken"
              @pick="(user) => picked.push(user)"
              @unpick="(user) => (picked = picked.filter((u) => u !== user))"
            >
              <ShareAddField :picked="picked" />
            </UserPickerSheet>
            <MultiSelect
              v-else
              v-model="picked"
              :options="addOptions"
              :query="query"
              :loading="loading"
              :filterable="false"
              :emptyText="__('No users found')"
              :placeholder="__('Search people')"
              @update:query="(text) => (query = text)"
              @update:open="(isOpen) => isOpen && reset()"
            >
              <template #trigger>
                <ShareAddField :picked="picked" />
              </template>
              <template #footer />
              <template #item-prefix="{ item }">
                <UserAvatar
                  :user="item.value"
                  :label="item.avatarLabel"
                  :image="item.image"
                  size="sm"
                />
              </template>
            </MultiSelect>
          </div>
          <DropdownSheet
            v-if="picked.length"
            :options="newLevelOptions"
            :title="__('Access')"
          >
            <Button
              :label="getLevelLabel(newLevel)"
              iconRight="lucide-chevron-down"
            />
          </DropdownSheet>
        </div>
        <Checkbox
          v-if="picked.length"
          v-model="notify"
          :label="__('Notify people')"
        />
      </div>

      <section
        v-if="people.length"
        class="flex flex-col"
        :class="{ 'opacity-60': picked.length }"
      >
        <h3 class="pb-1 text-sm font-medium text-ink-gray-5">
          {{ __('People with access') }}
        </h3>
        <SharePersonRow
          v-for="person in people"
          :key="person.user"
          :person="person"
          :levels="levels"
          :grantable="grantable"
          @setLevel="
            (level) => actions.setLevel(person.user, person.level, level)
          "
          @setCanShare="(value) => actions.setCanShare(person.user, value)"
          @remove="actions.unshare(person.user)"
        />
      </section>

      <section class="flex flex-col">
        <h3 class="pb-1 text-sm font-medium text-ink-gray-5">
          {{ __('General access') }}
        </h3>
        <div class="flex min-h-11 items-center gap-2.5">
          <span
            class="grid size-7 shrink-0 place-items-center rounded-4 bg-surface-gray-2 text-ink-gray-7"
          >
            <span
              class="size-4"
              :class="everyoneLevel ? 'lucide-globe' : 'lucide-lock'"
              aria-hidden="true"
            />
          </span>
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-base text-ink-gray-8">
              {{ everyoneLabel }}
            </span>
            <span class="truncate text-sm text-ink-gray-5">
              {{ everyoneDescription }}
            </span>
          </span>
          <DropdownSheet
            :options="everyoneOptions"
            :title="__('General access')"
          >
            <Button
              variant="ghost"
              :label="__('Change')"
              iconRight="lucide-chevron-down"
            />
          </DropdownSheet>
        </div>
      </section>
    </div>

    <template #actions>
      <div v-if="picked.length" class="flex justify-end gap-2">
        <Button :label="__('Cancel')" @click="picked = []" />
        <Button
          variant="solid"
          :label="
            picked.length === 1
              ? __('Share')
              : __('Share with {0} people', [picked.length])
          "
          :loading="sharing"
          @click="share"
        />
      </div>
      <div v-else class="flex justify-between gap-2">
        <Button
          iconLeft="lucide-link"
          :label="__('Copy link')"
          @click="emit('copyLink')"
        />
        <Button variant="solid" :label="__('Done')" @click="open = false" />
      </div>
    </template>
  </SheetDialog>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import SharePersonRow from '@/components/GenericRecord/people/SharePersonRow.vue'
import ShareAddField from '@/components/GenericRecord/people/ShareAddField.vue'
import UserPickerSheet from '@/components/GenericRecord/people/UserPickerSheet.vue'
import SheetDialog from '@/components/SheetDialog.vue'
import { isPhone } from '@/composables/phone'
import { useUserSearch } from '@/composables/recordPeople'
import { sessionStore } from '@/stores/session'
import {
  getGrantableLevels,
  getLevelLabel,
  SHARE_LEVELS,
} from '@/utils/recordPeople'
import { Button, Checkbox, MultiSelect } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  name: { type: String, required: true },
  title: { type: String, required: true },
  isSubmittable: { type: Boolean, default: false },
  /** The current user's rights on the record (frappe.client.get_doc_permissions). */
  permissions: { type: Object, required: true },
  /** useRecordPeople's. */
  actions: { type: Object, required: true },
})

const emit = defineEmits(['copyLink'])

const open = defineModel('open', { type: Boolean, default: false })

const { user: me } = sessionStore()

const picked = ref([])
const newLevel = ref('read')
const notify = ref(true)
const sharing = ref(false)

const people = computed(() => props.actions.sharedPeople.value)
const everyoneLevel = computed(() => props.actions.everyoneLevel.value)
const levels = computed(() =>
  props.isSubmittable ? SHARE_LEVELS : SHARE_LEVELS.slice(0, 2),
)
const grantable = computed(() =>
  getGrantableLevels(props.permissions, props.isSubmittable),
)

const { query, options, loading, reset } = useUserSearch(() => picked.value)
// people who already have access are changed in their own row
const taken = computed(() => [me, ...people.value.map((person) => person.user)])
const addOptions = computed(() =>
  options.value.filter((option) => !taken.value.includes(option.value)),
)

const newLevelOptions = computed(() =>
  levels.value.map((level) => ({
    label: getLevelLabel(level),
    selected: level === newLevel.value,
    disabled: !grantable.value.includes(level),
    onClick: () => (newLevel.value = level),
  })),
)

const everyoneLabel = computed(() =>
  everyoneLevel.value === 'read'
    ? __('Everyone can view')
    : everyoneLevel.value
      ? __('Everyone can edit')
      : __('Only people with access'),
)
const everyoneDescription = computed(() =>
  everyoneLevel.value
    ? __('Every user on this site can open it')
    : __('Others need a role that can read {0}', [__(props.doctype)]),
)
const everyoneOptions = computed(() =>
  [
    [null, __('Only people with access'), 'lucide-lock'],
    ['read', __('Everyone can view'), 'lucide-globe'],
    ['write', __('Everyone can edit'), 'lucide-globe'],
  ].map(([level, label, icon]) => ({
    label,
    icon,
    selected: level === everyoneLevel.value,
    disabled: Boolean(level) && !grantable.value.includes(level),
    onClick: () =>
      level !== everyoneLevel.value &&
      props.actions.setEveryoneLevel(everyoneLevel.value, level),
  })),
)

watch(open, (isOpen) => {
  if (isOpen) return props.actions.shares.reload()
  picked.value = []
  newLevel.value = 'read'
  notify.value = true
})

async function share() {
  sharing.value = true
  try {
    // anyone who gained access meanwhile is changed in their own row
    const users = picked.value.filter((user) => !taken.value.includes(user))
    picked.value = await props.actions.share(
      users,
      newLevel.value,
      notify.value,
    )
  } finally {
    sharing.value = false
  }
}
</script>
