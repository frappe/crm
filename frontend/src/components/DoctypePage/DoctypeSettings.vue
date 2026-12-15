<!-- The DocType page's Settings tab: one centered column. A line of facts (kind, module, app, fields), then groups named by what they do; Design adds the desk-only rows, "On desk only", and Connections, Buttons on a record and Status colors as one-line row lists. Each row is one line in three lanes that sit together: a label that states what happens (tooltip: what it does and desk's name for it), its control, and a note in words: Reset for a value this site changed, "Edit in Design →" for a row only Design changes, or why the row cannot change. A refused save puts Frappe's reason as the one second line under its row. Markup only: the row logic is in settingsRows.js and the edits in settingsDraft.js; the header's Save stores them. -->
<template>
  <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto">
    <div
      class="mx-auto flex w-full max-w-[54rem] flex-col gap-8 px-5 pb-24 pt-6"
    >
      <template v-if="!page">
        <div class="flex flex-col">
          <Skeleton class="mb-4 h-5 w-64 rounded" />
          <div
            v-for="index in 8"
            :key="index"
            class="flex h-10 items-center gap-4"
          >
            <Skeleton class="h-4 w-64 rounded" />
            <Skeleton class="h-7 w-72 rounded" />
          </div>
        </div>
      </template>
      <template v-else>
        <div class="flex flex-col gap-1">
          <p class="text-base text-ink-gray-6">{{ facts }}</p>
          <p v-if="frozen" class="text-base text-ink-gray-6">{{ frozen }}</p>
        </div>
        <section v-for="group in groups" :key="group.key" class="flex flex-col">
          <Tooltip :text="group.help ? __(group.help) : ''">
            <h2
              class="flex h-9 items-center self-start text-lg-semibold text-ink-gray-9"
              :data-setting="group.list"
            >
              {{ __(group.label) }}
            </h2>
          </Tooltip>
          <SettingsRowList
            v-if="group.list"
            :list="group.list"
            :draft="draft"
            :addLabel="group.add"
            :disabled="Boolean(frozen)"
          />
          <template v-for="row in group.rows" :key="row.key">
            <div
              v-if="row.show !== 'next' || nextName"
              class="flex min-h-10 items-center gap-4"
              :data-setting="row.key"
            >
              <Tooltip :text="getRowHelp(row)">
                <span
                  class="w-72 shrink-0 truncate text-base"
                  :class="
                    refusedRow === row.key
                      ? 'text-ink-red-5'
                      : 'text-ink-gray-8'
                  "
                >
                  {{ __(row.label) }}
                </span>
              </Tooltip>
              <div
                class="flex min-w-0 shrink items-center"
                :class="row.show === 'naming' ? 'w-[28rem]' : 'w-80'"
              >
                <span
                  v-if="row.show === 'next'"
                  class="truncate text-base tabular-nums text-ink-gray-8"
                >
                  {{ nextName }}
                </span>
                <SettingControl
                  v-else
                  :row="row"
                  :draft="draft"
                  :page="page"
                  :fields="fields"
                  :disabled="isDisabled(row)"
                />
              </div>
              <div class="flex shrink-0 items-center whitespace-nowrap">
                <Tooltip
                  v-if="getChanged(row).length"
                  :text="
                    __('This site changed it. Reset to the value {0} sets.', [
                      page.app_title,
                    ])
                  "
                >
                  <Button
                    variant="ghost"
                    iconLeft="lucide-rotate-ccw"
                    :label="__('Reset')"
                    :loading="resetting === row.key"
                    @click="reset(row)"
                  />
                </Tooltip>
                <Tooltip
                  v-else-if="getLock(row) && hasDesignLink(row)"
                  :text="
                    __('It lives on the DocType itself: Design changes it.')
                  "
                >
                  <Button
                    variant="ghost"
                    iconRight="lucide-arrow-right"
                    :label="__('Edit in Design')"
                    @click="emit('design')"
                  />
                </Tooltip>
                <Tooltip v-else-if="getLock(row)" :text="getLock(row)">
                  <span class="truncate text-base text-ink-gray-5">
                    {{ getLockNote(row) }}
                  </span>
                </Tooltip>
              </div>
            </div>
            <p
              v-if="refusedRow === row.key"
              role="alert"
              class="pb-2 pl-[19rem] text-p-base text-ink-red-5"
            >
              {{ draft.refusal.value.message }}
            </p>
          </template>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
import { Button, Skeleton, Tooltip } from 'frappe-ui'
import { nextTick, ref, toRef, watch } from 'vue'
import SettingControl from './SettingControl.vue'
import SettingsRowList from './SettingsRowList.vue'
import { useSettingsRows } from './settingsRows'
import { getRowHelp } from './settingsCatalogue'

const props = defineProps({
  /** The doctype whose settings these are. */
  doctype: { type: String, required: true },
  /** get_doctype_page's answer, or null while it loads. */
  page: { type: Object, default: null },
  /** The page's settings draft (settingsDraft.js). */
  draft: { type: Object, required: true },
  /** A row the finder picked, `{ key }`: it scrolls into view and takes focus. */
  focus: { type: Object, default: null },
})
// "Edit in Design →" on a row only Design changes: the page switches mode
const emit = defineEmits(['design'])

const {
  groups,
  facts,
  frozen,
  fields,
  getLock,
  getLockNote,
  hasDesignLink,
  isDisabled,
  getChanged,
  reset,
  resetting,
  refusedRow,
  nextName,
} = useSettingsRows(props.doctype, toRef(props, 'page'), props.draft)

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
  { immediate: true },
)
</script>
