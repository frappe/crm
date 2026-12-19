<template>
  <Combobox v-model="selectedValue" nullable>
    <Popover
      v-model:open="showOptions"
      trigger="manual"
      :side="side"
      :align="align"
      bare
    >
      <template #trigger>
        <slot
          name="target"
          v-bind="{
            open: openPopover,
            togglePopover,
            isOpen: showOptions,
            selectedValue,
            displayValue,
          }"
        >
          <div class="w-full">
            <button
              :id="buttonId"
              class="relative flex h-7 w-full items-center justify-between gap-2 rounded-4 px-2 py-1 transition-colors pr-7"
              :class="inputClasses"
              data-slot="trigger"
              :data-state="showOptions ? 'open' : 'closed'"
              @click="() => !disabled && togglePopover()"
            >
              <div
                v-if="selectedValue"
                class="flex text-base leading-5 items-center truncate"
              >
                <slot name="prefix" />
                <span class="truncate">
                  {{ displayValue(selectedValue) }}
                </span>
              </div>
              <div
                v-else
                class="absolute text-ink-gray-4 text-left truncate w-full pr-7"
              >
                {{ placeholder || '' }}
              </div>
              <span
                v-if="!disabled"
                class="lucide-chevron-down absolute h-4 w-4 text-ink-gray-5 right-2"
                data-slot="chevron"
                aria-hidden="true"
              />
            </button>
          </div>
        </slot>
      </template>
      <template #default>
        <div>
          <div
            class="relative mt-1 rounded-6 bg-surface-elevation-2 text-base shadow-2xl max-w-[350px]"
          >
            <div class="relative px-1.5 pt-1.5">
              <ComboboxInput
                ref="search"
                class="form-input w-full focus:bg-surface-gray-3 hover:bg-surface-gray-4 text-ink-gray-8"
                type="text"
                :value="query"
                autocomplete="off"
                :placeholder="__('Search')"
                @change="
                  (e) => {
                    query = e.target.value
                  }
                "
              />
              <button
                class="absolute right-1.5 inline-flex h-7 w-7 items-center justify-center"
                @click="selectedValue = null"
              >
                <span class="lucide-x w-4 text-ink-gray-8" aria-hidden="true" />
              </button>
            </div>
            <ComboboxOptions
              class="my-1 max-h-[12rem] overflow-y-auto p-1.5 pt-0"
              static
            >
              <div
                v-for="group in groups"
                v-show="group.items.length > 0"
                :key="group.key"
                class="mt-1.5"
              >
                <div
                  v-if="group.group && !group.hideLabel"
                  class="truncate bg-surface-elevation-2 px-2.5 py-1.5 text-sm-medium text-ink-gray-5"
                >
                  {{ group.group }}
                </div>
                <ComboboxOption
                  v-for="option in group.items.slice(0, props.maxOptions)"
                  :key="option.value"
                  v-slot="{ active, selected }"
                  as="template"
                  :value="option"
                >
                  <li
                    :class="[
                      'flex cursor-pointer items-center rounded-4 px-2.5 py-1.5 text-base',
                      { 'bg-surface-gray-3': active },
                    ]"
                  >
                    <slot
                      name="item-prefix"
                      v-bind="{ active, selected, option }"
                    />
                    <slot
                      name="item-label"
                      v-bind="{ active, selected, option }"
                    >
                      <div class="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          class="max-w-full shrink-0 truncate text-ink-gray-7"
                        >
                          {{ option.label }}
                        </span>
                        <span
                          v-if="
                            option.description &&
                            option.description !== option.label
                          "
                          class="min-w-0 truncate text-ink-gray-5"
                        >
                          {{ option.description }}
                        </span>
                      </div>
                    </slot>
                  </li>
                </ComboboxOption>
              </div>
              <li
                v-if="groups.length == 0"
                class="my-1.5 rounded-5 px-2.5 py-1.5 text-base text-ink-gray-5"
              >
                {{ loading ? __('Loading...') : __('No results found') }}
              </li>
            </ComboboxOptions>
            <div
              v-if="slots.footer"
              class="border-t border-outline-elevation-2 p-1.5"
            >
              <slot
                name="footer"
                v-bind="{ value: search?.el._value, close }"
              ></slot>
            </div>
          </div>
        </div>
      </template>
    </Popover>
  </Combobox>
</template>

<script setup>
import {
  Combobox,
  ComboboxInput,
  ComboboxOptions,
  ComboboxOption,
} from '@headlessui/vue'
import { Popover } from 'frappe-ui'
import { ref, computed, useAttrs, useSlots, watch, nextTick } from 'vue'

const props = defineProps({
  modelValue: {
    type: String,
    default: '',
  },
  options: {
    type: Array,
    default: () => [],
  },
  size: {
    type: String,
    default: 'sm',
  },
  variant: {
    type: String,
    default: 'subtle',
  },
  placeholder: {
    type: String,
    default: '',
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  filterable: {
    type: Boolean,
    default: true,
  },
  placement: {
    type: String,
    default: 'bottom-start',
  },
  maxOptions: {
    type: Number,
    default: 20,
  },
  buttonId: {
    type: String,
    default: undefined,
  },
  loading: {
    type: Boolean,
    default: false,
  },
})
const emit = defineEmits(['update:modelValue', 'update:query', 'change'])

const query = ref('')
const showOptions = ref(false)
const search = ref(null)

const attrs = useAttrs()
const slots = useSlots()

const valuePropPassed = computed(() => 'value' in attrs)

const selectedValue = computed({
  get() {
    return valuePropPassed.value ? attrs.value : props.modelValue
  },
  set(val) {
    query.value = ''
    if (val) {
      showOptions.value = false
    }
    emit(valuePropPassed.value ? 'change' : 'update:modelValue', val)
  },
})

function openPopover() {
  showOptions.value = true
}

function togglePopover() {
  showOptions.value = !showOptions.value
}

function close() {
  showOptions.value = false
}

const side = computed(() => props.placement.split('-')[0])
const align = computed(() => props.placement.split('-')[1] || 'center')

const groups = computed(() => {
  if (!props.options || props.options.length == 0) return []

  let groups = props.options[0]?.group
    ? props.options
    : [{ group: '', items: props.options }]

  return groups
    .map((group, i) => {
      return {
        key: i,
        group: group.group,
        hideLabel: group.hideLabel || false,
        items: props.filterable ? filterOptions(group.items) : group.items,
      }
    })
    .filter((group) => group.items.length > 0)
})

function filterOptions(options) {
  if (!query.value) {
    return options
  }
  return options.filter((option) => {
    let searchTexts = [option.label, option.value, option.description]
    return searchTexts.some((text) =>
      (text || '').toString().toLowerCase().includes(query.value.toLowerCase()),
    )
  })
}

function displayValue(option) {
  if (typeof option === 'string') {
    let allOptions = groups.value.flatMap((group) => group.items)
    let selectedOption = allOptions.find((o) => o.value === option)
    return selectedOption?.label || option
  }
  return option?.label
}

watch(query, (q) => {
  emit('update:query', q)
})

watch(showOptions, (val) => {
  if (val) {
    nextTick(() => {
      search.value.el.focus()
    })
  }
})

const textColor = computed(() => {
  return props.disabled ? 'text-ink-gray-5' : 'text-ink-gray-8'
})

const inputClasses = computed(() => {
  let sizeClasses = {
    sm: 'text-base rounded-4 h-7',
    md: 'text-base rounded-4 h-8',
    lg: 'text-lg rounded-5 h-10',
    xl: 'text-2xl rounded-5 h-10',
  }[props.size]

  let paddingClasses = {
    sm: 'py-1.5 px-2',
    md: 'py-1.5 px-2.5',
    lg: 'py-1.5 px-3',
    xl: 'py-1.5 px-3',
  }[props.size]

  let variant = props.disabled ? 'disabled' : props.variant
  let variantClasses = {
    subtle:
      'border border-[--surface-gray-2] bg-surface-gray-2 placeholder-ink-gray-4 hover:border-outline-elevation-2 hover:bg-surface-gray-3 focus:bg-surface-base focus:border-outline-gray-4 focus:ring-0 focus-visible:ring-2 focus-visible:ring-outline-gray-3',
    outline:
      'border border-outline-gray-2 bg-surface-base placeholder-ink-gray-4 hover:border-outline-gray-3 hover:shadow-sm focus:bg-surface-base focus:border-outline-gray-4 focus:ring-0 focus-visible:ring-2 focus-visible:ring-outline-gray-3',
    disabled: [
      'border bg-surface-sidebar placeholder-ink-gray-3',
      props.variant === 'outline'
        ? 'border-outline-gray-2'
        : 'border-transparent',
    ],
  }[variant]

  return [
    sizeClasses,
    paddingClasses,
    variantClasses,
    textColor.value,
    'transition-colors w-full',
  ]
})

defineExpose({ query })
</script>
