<template>
  <!-- with `menu`, a right-click opens its actions -->
  <component :is="menu ? ActionContextMenu : Bare" :groups="menuGroups">
    <!-- `inline` sits in the page flow (a tab, a card); otherwise it floats over a full-height page -->
    <div
      :class="
        inline
          ? [
              'flex w-full flex-1 flex-col items-center px-4',
              { 'justify-center': centered },
            ]
          : 'relative flex h-full w-full justify-center'
      "
    >
      <!-- a third of the way down the space the parent gives, at least 3rem -->
      <div v-if="inline && !centered" class="min-h-12 grow" />
      <div
        class="flex w-full flex-col items-center gap-3 px-4"
        :class="[
          widthClass,
          inline ? 'shrink-0' : 'absolute left-1/2 -translate-x-1/2',
        ]"
        :style="inline ? null : { top }"
      >
        <Icon :icon="icon" class="size-7.5 text-ink-gray-5" />
        <div class="flex flex-col items-center gap-1 text-balance text-center">
          <span v-if="computedTitle" class="text-lg-medium text-ink-gray-8">
            {{ computedTitle }}
          </span>
          <span
            v-if="computedDescription || $slots.description"
            class="text-p-base text-ink-gray-6"
          >
            <slot name="description">{{ computedDescription }}</slot>
          </span>
        </div>
        <div
          v-if="buttonActions.length || docsLink || $slots.actions"
          class="mt-2 flex flex-wrap items-center justify-center gap-2"
        >
          <slot name="actions" />
          <!-- the page header holds the one solid Create -->
          <Button
            v-for="action in buttonActions"
            :key="action.label"
            :label="action.label"
            :iconLeft="action.icon"
            @click="action.onClick"
          />
          <Button
            v-if="docsLink"
            variant="outline"
            :label="__('Documentation')"
            iconLeft="lucide-external-link"
            :href="docsLink"
          />
        </div>
      </div>
      <div v-if="inline && !centered" class="min-h-12 grow-[2]" />
    </div>
  </component>
</template>
<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { menuShortcut } from '@/components/ContextMenu/recordMenu'
import Icon from '@/components/Icon.vue'
import { openDataImport } from '@/composables/dataImportDialog'
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, default: '' },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  icon: {
    type: [String, Object],
    default: 'file-text',
  },
  top: { type: String, default: '35%' },
  inline: { type: Boolean, default: false },
  // with `inline`: in the middle of the space instead of a third of the way down
  centered: { type: Boolean, default: false },
  width: { type: String, default: 'md' },
  // true when the list is empty only because of the applied filters
  filtered: { type: Boolean, default: false },
  docsLink: { type: String, default: '' },
  importDoctype: { type: String, default: '' },
  // declared as a prop so the Create button only shows when a page listens to @create
  onCreate: { type: Function, default: null },
  // buttons before Create, such as Clear filters: [{ label, icon, onClick }]
  actions: { type: Array, default: () => [] },
  // a right-click opens the buttons' actions, as a list page's empty state does
  menu: { type: Boolean, default: false },
  // Create's key hint in that menu (a SHORTCUTS entry)
  createShortcut: { type: Object, default: null },
})

const Bare = (_, { slots }) => slots.default?.()

const buttonActions = computed(() =>
  [
    ...props.actions,
    props.onCreate && {
      label: __('Create'),
      icon: 'lucide-plus',
      shortcut: props.createShortcut,
      onClick: props.onCreate,
    },
    props.importDoctype && {
      label: __('Import'),
      icon: 'lucide-upload',
      onClick: () => openDataImport(props.importDoctype),
    },
  ].filter(Boolean),
)

const menuGroups = computed(() => [
  {
    items: buttonActions.value.map((action) => ({
      ...action,
      shortcut: menuShortcut(action.shortcut),
    })),
  },
])

const computedTitle = computed(() => {
  if (props.filtered) return __('No {0} Found', [__(props.name)])
  if (props.title || !props.name) return props.title
  return __('No {0} Found', [__(props.name)])
})

const computedDescription = computed(() => {
  if (props.filtered) return __('Clear the filters to see all records.')
  return props.description
})

// a cap, not a share of the screen, so a phone gets its full width
const widthClass = computed(() => {
  switch (props.width) {
    case 'sm':
      return 'max-w-80'
    case 'lg':
      return 'max-w-3xl'
    default:
      return 'max-w-md'
  }
})
</script>
