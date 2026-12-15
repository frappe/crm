<!-- The DocType page's Settings tab: the sections at the left, the open one alone at the right, as desk v2 draws them. Each row is one line: its label (help in the tooltip), a mark lane (a lock with its reason, or a dot for a value this site changed), and the value. Values are read-only for now. -->
<template>
  <div class="min-h-0 flex-1 overflow-y-auto">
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
            <Skeleton class="h-4 w-24 rounded" />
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
          <div
            v-for="one in group.rows"
            :key="one.key"
            class="flex h-10 items-center gap-1"
            :data-setting="one.key"
          >
            <Tooltip :text="__(one.help)">
              <span class="truncate text-base text-ink-gray-8">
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
              <Tooltip
                v-else-if="isChanged(one)"
                :text="__('Changed on this site')"
              >
                <span
                  class="size-1.5 rounded-full bg-surface-gray-7"
                  :aria-label="__('Changed on this site')"
                />
              </Tooltip>
            </span>
            <span class="flex-1" />
            <span
              class="w-80 shrink-0 truncate text-right text-base text-ink-gray-7"
            >
              {{ formatSetting(one, page, getFieldLabel) }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { getMeta } from '@/stores/meta'
import { Button, Skeleton, Tooltip } from 'frappe-ui'
import { computed } from 'vue'
import {
  SETTINGS_SECTIONS,
  findSection,
  formatSetting,
  getRowProperties,
  getSectionGroups,
} from './settingsCatalogue'

const props = defineProps({
  /** The doctype whose settings these are. */
  doctype: { type: String, required: true },
  /** get_doctype_page's answer, or null while it loads. */
  page: { type: Object, default: null },
  /** The open section's key. */
  section: { type: String, default: '' },
})
const emit = defineEmits(['update:section'])

const current = computed(() => findSection(props.section))
const groups = computed(() =>
  getSectionGroups(current.value.key, props.page?.kind),
)
const { doctypeMeta } = getMeta(props.doctype)

function getFieldLabel(fieldname) {
  const field = doctypeMeta.value?.fields?.find(
    (each) => each.fieldname === fieldname,
  )
  return field?.label ? __(field.label) : ''
}

// a core doctype's header says once that nothing here changes
function getLock(one) {
  if (props.page.standing === 'core') return ''
  if (one.fixed) return __('Set when the DocType is made')
  const locked = getRowProperties(one).find((key) => props.page.locked?.[key])
  return locked ? props.page.locked[locked] : ''
}

function isChanged(one) {
  return getRowProperties(one).some((key) => props.page.changed?.includes(key))
}
</script>
