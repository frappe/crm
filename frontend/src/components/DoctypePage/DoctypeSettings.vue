<!-- The DocType page's Settings tab: the sections at the left, the open one alone at the right, as desk v2 draws them. Each row is one line: its label (help in the tooltip), a mark lane (a lock with its reason, or a dot for a value this site changed that turns into Reset on hover), and its control. A locked row shows its value as text. A refused save puts Frappe's reason as the one second line under its row. Changes go into the page's draft; the header's Save stores them. -->
<template>
  <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto">
    <div class="mx-auto flex w-full max-w-[1048px] gap-10 px-10 pb-24 pt-8">
      <nav
        :aria-label="__('Settings sections')"
        class="sticky top-8 flex w-[200px] shrink-0 flex-col gap-0.5 self-start"
      >
        <Button
          v-for="one in SETTINGS_SECTIONS"
          :key="one.key"
          :variant="one.key === current.key ? 'subtle' : 'ghost'"
          :iconLeft="one.icon"
          :label="__(one.label)"
          class="!justify-start"
          @click="emit('update:section', one.key)"
        />
      </nav>
      <div class="min-w-0 max-w-[728px] flex-1">
        <h2 class="mb-1 flex h-7 items-center text-lg-semibold text-ink-gray-9">
          {{ __(current.label) }}
        </h2>
        <template v-if="!page">
          <div
            v-for="index in 7"
            :key="index"
            class="flex h-10 items-center justify-between"
          >
            <Skeleton class="h-4 w-40 rounded" />
            <Skeleton class="h-7 w-24 rounded" />
          </div>
        </template>
        <div
          v-for="(group, index) in groups"
          v-else
          :key="group.label"
          class="flex flex-col pb-1"
          :class="index && 'border-t border-outline-gray-1 pt-3'"
        >
          <h3
            v-if="groups.length > 1"
            class="flex h-8 items-center text-base-medium text-ink-gray-9"
          >
            {{ __(group.label) }}
          </h3>
          <template v-for="one in group.rows" :key="one.key">
            <div
              class="group/row flex h-10 items-center gap-1"
              :data-setting="one.key"
            >
              <Tooltip :text="__(one.help)">
                <span
                  class="truncate text-base"
                  :class="
                    refusedRow === one.key
                      ? 'text-ink-red-5'
                      : 'text-ink-gray-8'
                  "
                >
                  {{ __(one.label) }}
                </span>
              </Tooltip>
              <span class="grid size-7 shrink-0 place-items-center">
                <Tooltip v-if="getLock(one)" :text="getLock(one)">
                  <span
                    class="lucide-lock size-3.5 text-ink-gray-4"
                    :aria-label="__('Locked')"
                  />
                </Tooltip>
                <template v-else-if="getChanged(one).length">
                  <span
                    class="size-1.5 rounded-full bg-surface-gray-7 group-focus-within/row:hidden group-hover/row:hidden"
                    :aria-label="__('Changed on this site')"
                  />
                  <Tooltip
                    :text="__('Reset to the value {0} sets', [page.app_title])"
                  >
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="lucide-rotate-ccw"
                      :aria-label="__('Reset {0}', [__(one.label)])"
                      :loading="resetting === one.key"
                      class="!hidden group-focus-within/row:!flex group-hover/row:!flex"
                      @click="reset(one)"
                    />
                  </Tooltip>
                </template>
              </span>
              <span class="flex-1" />
              <div
                class="flex shrink-0 items-center justify-end"
                :class="one.show === 'naming' ? 'w-[26rem]' : 'w-80'"
              >
                <span
                  v-if="isReadOnly(one)"
                  class="truncate text-base text-ink-gray-7"
                >
                  {{ formatSetting(one, shownPage, getFieldLabel) }}
                </span>
                <SettingControl
                  v-else
                  :row="one"
                  :draft="draft"
                  :page="page"
                  :fields="fields"
                />
              </div>
            </div>
            <p
              v-if="refusedRow === one.key"
              role="alert"
              class="pb-2 text-p-base text-ink-red-5"
            >
              {{ draft.refusal.value.message }}
            </p>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { getMeta } from '@/stores/meta'
import { noValueFieldTypes } from '@/utils/model'
import { Button, Skeleton, Tooltip, toast } from 'frappe-ui'
import { computed, nextTick, ref, watch } from 'vue'
import SettingControl from './SettingControl.vue'
import { getMessage } from './settingsDraft'
import {
  SETTINGS_SECTIONS,
  findSection,
  formatSetting,
  getRefusedRowKey,
  getRowProperties,
  getSectionGroups,
} from './settingsCatalogue'

const props = defineProps({
  /** The doctype whose settings these are. */
  doctype: { type: String, required: true },
  /** get_doctype_page's answer, or null while it loads. */
  page: { type: Object, default: null },
  /** The page's settings draft (settingsDraft.js). */
  draft: { type: Object, required: true },
  /** The open section's key. */
  section: { type: String, default: '' },
  /** A row the finder picked, `{ key }`: it scrolls into view and takes focus. */
  focus: { type: Object, default: null },
})
const emit = defineEmits(['update:section'])

const current = computed(() => findSection(props.section))
const groups = computed(() =>
  getSectionGroups(current.value.key, props.page?.kind),
)
const { doctypeMeta } = getMeta(props.doctype)

/** The doctype's fields that hold a value, for the field pickers. */
const fields = computed(() =>
  (doctypeMeta.value?.fields || [])
    .filter((field) => !noValueFieldTypes.includes(field.fieldtype))
    .map((field) => ({
      label: field.label ? __(field.label) : field.fieldname,
      value: field.fieldname,
      fieldtype: field.fieldtype,
    })),
)

function getFieldLabel(fieldname) {
  return fields.value.find((field) => field.value === fieldname)?.label || ''
}

// a locked row reads its value from the draft too, so undo shows in it
const shownPage = computed(() => ({
  ...props.page,
  settings: { ...props.page.settings, ...props.draft.changes.value },
}))

// a core doctype's header says once that nothing here changes
function getLock(one) {
  if (props.page.standing === 'core') return ''
  if (one.fixed) return __('Set when the DocType is made')
  if (one.key === 'naming' && isAutoincrement.value)
    return __('Autoincrement names cannot change')
  const locked = getRowProperties(one).find((key) => props.page.locked?.[key])
  return locked ? props.page.locked[locked] : ''
}

const isAutoincrement = computed(
  () =>
    props.page.standing === 'standard' &&
    props.page.settings.autoname === 'autoincrement',
)

function isReadOnly(one) {
  return (
    props.page.standing === 'core' ||
    !props.page.can_change_settings ||
    Boolean(getLock(one))
  )
}

/** The row's properties a Property Setter of this site sets. */
function getChanged(one) {
  return getRowProperties(one).filter((key) =>
    props.page.changed?.includes(key),
  )
}

const resetting = ref(null)
async function reset(one) {
  resetting.value = one.key
  try {
    await props.draft.reset(getChanged(one))
  } catch (error) {
    toast.error(getMessage(error))
  } finally {
    resetting.value = null
  }
}

const refusedRow = computed(() =>
  props.draft.refusal.value ? getRefusedRowKey(props.draft.refusal.value) : '',
)

const scroller = ref(null)
watch(
  () => props.focus,
  async (focus) => {
    if (!focus) return
    await nextTick()
    const row = scroller.value?.querySelector(`[data-setting="${focus.key}"]`)
    row?.scrollIntoView({ block: 'center' })
    row?.querySelector('input, button[role="switch"], button')?.focus()
  },
)
</script>
