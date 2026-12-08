<template>
  <Popover side="bottom" align="end" bare>
    <template #trigger="{ close }">
      <div class="flex items-center">
        <Button
          :variant="variant"
          :label="__('Filter')"
          :class="filters?.size ? 'rounded-r-none' : ''"
          :iconLeft="FilterIcon"
        >
          <template v-if="filters?.size" #suffix>
            <div
              class="flex h-5 w-5 items-center justify-center rounded-[5px] bg-surface-base pt-px text-xs-medium text-ink-gray-8 shadow-sm"
            >
              {{ filters.size }}
            </div>
          </template>
        </Button>
        <Button
          v-if="filters?.size"
          :variant="variant"
          :tooltip="__('Clear All Filters')"
          class="rounded-l-none border-l"
          icon="lucide-x"
          @click.stop="clearfilter(close)"
        />
      </div>
    </template>
    <template #default="{ close }">
      <div
        class="my-2 min-w-40 rounded-6 bg-surface-elevation-2 shadow-2xl ring-1 ring-black ring-opacity-5 focus:outline-none"
      >
        <div class="min-w-72 p-2 sm:min-w-[400px]">
          <slot name="header" />
          <template v-if="filters?.size">
            <div
              v-for="(f, i) in filters"
              id="filter-list"
              :key="i"
              class="mb-4 sm:mb-3"
            >
              <div v-if="isMobileView" class="flex flex-col gap-2">
                <div class="-mb-2 flex w-full items-center justify-between">
                  <div class="text-base text-ink-gray-5">
                    {{ i == 0 ? __('Where') : __('And') }}
                  </div>
                  <Button
                    class="flex"
                    variant="ghost"
                    icon="lucide-x"
                    @click="removeFilter(i)"
                  />
                </div>
                <div id="fieldname" class="w-full">
                  <Combobox
                    trigger="button"
                    :model-value="f.field.fieldname"
                    :options="filterFieldOptions"
                    :placeholder="__('First Name')"
                    @update:selected-option="(e) => updateFilter(e, i)"
                  />
                </div>
                <div id="operator">
                  <Combobox
                    v-model="f.operator"
                    trigger="button"
                    :options="getOperators(f.field)"
                    :placeholder="__('Equals')"
                    @update:modelValue="() => updateOperator(f)"
                  />
                </div>
                <div id="value" class="w-full">
                  <component
                    :is="getValueControl(f)"
                    v-model="f.value"
                    :placeholder="placeholder(f)"
                    @change="(v) => updateValue(v, f)"
                  />
                </div>
              </div>
              <div v-else class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <div class="w-13 pl-2 text-end text-base text-ink-gray-5">
                    {{ i == 0 ? __('Where') : __('And') }}
                  </div>
                  <div id="fieldname" class="!min-w-[140px]">
                    <Combobox
                      trigger="button"
                      :model-value="f.field.fieldname"
                      :options="filterFieldOptions"
                      :placeholder="__('First Name')"
                      @update:selected-option="(e) => updateFilter(e, i)"
                    />
                  </div>
                  <div id="operator">
                    <Combobox
                      v-model="f.operator"
                      trigger="button"
                      :options="getOperators(f.field)"
                      :placeholder="__('Equals')"
                      @update:modelValue="() => updateOperator(f)"
                    />
                  </div>
                  <div id="value" class="!min-w-[140px]">
                    <component
                      :is="getValueControl(f)"
                      v-model="f.value"
                      :placeholder="placeholder(f)"
                      @change="(v) => updateValue(v, f)"
                    />
                  </div>
                </div>
                <Button
                  class="flex"
                  variant="ghost"
                  icon="lucide-x"
                  @click="removeFilter(i)"
                />
              </div>
            </div>
          </template>
          <div
            v-else
            class="mb-3 flex h-7 items-center px-3 text-sm text-ink-gray-5"
          >
            {{ __('Empty - Choose a field to filter by') }}
          </div>
          <div class="flex items-center justify-between gap-2">
            <Combobox
              :model-value="null"
              :options="availableFilters"
              :placeholder="__('First Name')"
              @update:selected-option="(e) => setfilter(e)"
            >
              <template #trigger="{ open, setOpen }">
                <Button
                  class="!text-ink-gray-5"
                  variant="ghost"
                  :label="__('Add Filter')"
                  iconLeft="lucide-plus"
                  @click="setOpen(!open)"
                />
              </template>
            </Combobox>
            <Button
              v-if="filters?.size"
              class="!text-ink-gray-5"
              variant="ghost"
              :label="__('Clear All Filters')"
              @click="clearfilter(close)"
            />
          </div>
        </div>
      </div>
    </template>
  </Popover>
</template>
<script setup>
import FilterIcon from '@/components/Icons/FilterIcon.vue'
import Link from '@/components/Controls/Link.vue'
import LinkMultiSelect from '@/components/Controls/LinkMultiSelect.vue'
import DurationInput from '@/components/Controls/DurationInput.vue'
import RatingInput from '@/components/Controls/RatingInput.vue'
import {
  Combobox,
  FormControl,
  MultiSelect,
  createResource,
  Popover,
  DatePicker,
  DateTimePicker,
  DateRangePicker,
} from 'frappe-ui'
import { h, computed, onMounted, watch } from 'vue'
import { getRecordTitle } from '@/data/linkTitles'
import { isMobileView } from '@/composables/settings'
import { getFormat } from '@/utils'
import {
  isMultiValueFilter,
  supportsTreeFilter,
  toFilterValueArray,
} from '@/utils/fieldTransforms'

const typeCheck = ['Check']
const typeLink = ['Link', 'Dynamic Link']
const typeNumber = ['Float', 'Int', 'Currency', 'Percent']
const typeSelect = ['Select']
const typeString = ['Data', 'Long Text', 'Small Text', 'Text Editor', 'Text']
const typeDate = ['Date', 'Datetime']
const typeDuration = ['Duration']
const typeRating = ['Rating']

const props = defineProps({
  doctype: { type: String, required: true },
  default_filters: { type: Object, default: () => {} },
  // Fields to offer in place of the doctype's own, such as those two doctypes share
  fields: { type: Array, default: null },
  variant: { type: String, default: 'subtle' },
})

const emit = defineEmits(['update'])

const list = defineModel({ type: Object, default: () => ({}) })

const filterableFields = createResource({
  url: 'crm.api.list_view.get_filter_fields',
  method: 'GET',
  cache: ['filterableFields', props.doctype],
  params: { doctype: props.doctype },
})

const fieldList = computed(() => props.fields || filterableFields.data)

onMounted(() => {
  if (props.fields || filterableFields.data?.length) return
  filterableFields.fetch()
})

const filters = computed(() => {
  if (!list.value?.data) return new Set()
  let allFilters =
    list.value?.params?.filters || list.value.data?.params?.filters
  if (!allFilters || Object.keys(allFilters).length === 0 || !fieldList.value)
    return new Set()
  // remove default filters
  if (props.default_filters) {
    allFilters = removeCommonFilters(props.default_filters, allFilters)
  }
  return convertFilters(fieldList.value, allFilters)
})

// fetch the titles of saved Link values as the view loads, so they show as the filters open
watch(
  filters,
  (all) => {
    for (const { field, value } of all) {
      if (field.fieldtype !== 'Link' || !field.options) continue
      for (const v of [value].flat()) {
        if (typeof v === 'string' && v && v !== '@me')
          getRecordTitle(field.options, v)
      }
    }
  },
  { immediate: true },
)

// `name` is labelled "Name" but holds the document ID, which reads as the
// record's full name on these doctypes. Mark it with an ID icon.
const idFieldDoctypes = ['CRM Lead', 'CRM Deal']

const filterFieldOptions = computed(() => {
  const fields = fieldList.value || []
  const markIdField = idFieldDoctypes.includes(props.doctype)

  return fields.map((field) => {
    // Drop the description: it renders as a second line in the dropdown, and
    // the popover has no max width, so one long description (CRM Deal's
    // exchange rate) stretches the whole list.
    const { description, ...option } = field

    if (markIdField && option.fieldname === 'name') {
      option.slots = {
        suffix: () =>
          h('span', {
            class: 'lucide-id-card size-4 shrink-0 text-ink-gray-5',
            title: __('Document ID, not the full name'),
          }),
      }
    }
    return option
  })
})

const availableFilters = computed(() => {
  if (!fieldList.value) return []

  const selectedFieldNames = new Set()
  for (const filter of filters.value) {
    selectedFieldNames.add(filter.fieldname)
  }

  return filterFieldOptions.value.filter(
    (field) => !selectedFieldNames.has(field.fieldname),
  )
})

function removeCommonFilters(commonFilters, allFilters) {
  for (const key in commonFilters) {
    if (Object.hasOwn(commonFilters, key) && Object.hasOwn(allFilters, key)) {
      if (commonFilters[key] === allFilters[key]) {
        delete allFilters[key]
      }
    }
  }
  return allFilters
}

function convertFilters(data, allFilters) {
  let f = []
  for (let [key, value] of Object.entries(allFilters)) {
    let field = data.find((f) => f.fieldname === key)
    if (typeof value !== 'object' || !value) {
      value = ['=', value]
      if (field?.fieldtype === 'Check') {
        value = ['equals', value[1] ? 'Yes' : 'No']
      }
    }

    if (field) {
      const operator = oppositeOperatorMap[value[0]]
      f.push({
        field,
        fieldname: key,
        operator,
        value: isMultiValueFilter(field, operator)
          ? toFilterValueArray(value[1])
          : value[1],
      })
    }
  }
  return new Set(f)
}

function getOperators(field) {
  const { fieldtype, fieldname } = field
  let options = []
  if (typeString.includes(fieldtype)) {
    options.push(
      ...[
        { label: __('Equals'), value: 'equals' },
        { label: __('Not equals'), value: 'not equals' },
        { label: __('Like'), value: 'like' },
        { label: __('Not like'), value: 'not like' },
        { label: __('In'), value: 'in' },
        { label: __('Not in'), value: 'not in' },
        { label: __('Is'), value: 'is' },
      ],
    )
  }
  if (fieldname === '_assign') {
    // TODO: make equals and not equals work
    options = [
      { label: __('Like'), value: 'like' },
      { label: __('Not like'), value: 'not like' },
      { label: __('Is'), value: 'is' },
    ]
  }
  if (typeNumber.includes(fieldtype)) {
    options.push(
      ...[
        { label: __('Equals'), value: 'equals' },
        { label: __('Not equals'), value: 'not equals' },
        { label: __('Like'), value: 'like' },
        { label: __('Not like'), value: 'not like' },
        { label: __('In'), value: 'in' },
        { label: __('Not in'), value: 'not in' },
        { label: __('Is'), value: 'is' },
        { label: __('<'), value: '<' },
        { label: __('>'), value: '>' },
        { label: __('<='), value: '<=' },
        { label: __('>='), value: '>=' },
      ],
    )
  }
  if (typeSelect.includes(fieldtype)) {
    options.push(
      ...[
        { label: __('Equals'), value: 'equals' },
        { label: __('Not equals'), value: 'not equals' },
        { label: __('In'), value: 'in' },
        { label: __('Not in'), value: 'not in' },
        { label: __('Is'), value: 'is' },
      ],
    )
  }
  if (typeLink.includes(fieldtype)) {
    options.push(
      ...[
        { label: __('Equals'), value: 'equals' },
        { label: __('Not equals'), value: 'not equals' },
        { label: __('Like'), value: 'like' },
        { label: __('Not like'), value: 'not like' },
        { label: __('In'), value: 'in' },
        { label: __('Not in'), value: 'not in' },
        { label: __('Is'), value: 'is' },
      ],
    )
    if (supportsTreeFilter(field)) {
      options.push({
        label: __('Descendants of (inclusive)'),
        value: 'descendants of (inclusive)',
      })
    }
  }
  if (typeCheck.includes(fieldtype)) {
    options.push(...[{ label: __('Equals'), value: 'equals' }])
  }
  if (typeDuration.includes(fieldtype)) {
    options.push(
      ...[
        { label: __('Like'), value: 'like' },
        { label: __('Not like'), value: 'not like' },
        { label: __('In'), value: 'in' },
        { label: __('Not in'), value: 'not in' },
        { label: __('Is'), value: 'is' },
      ],
    )
  }
  if (typeDate.includes(fieldtype)) {
    options.push(
      ...[
        { label: __('Equals'), value: 'equals' },
        { label: __('Not equals'), value: 'not equals' },
        { label: __('Is'), value: 'is' },
        { label: __('>'), value: '>' },
        { label: __('<'), value: '<' },
        { label: __('>='), value: '>=' },
        { label: __('<='), value: '<=' },
        { label: __('Between'), value: 'between' },
        { label: __('Timespan'), value: 'timespan' },
      ],
    )
  }
  if (typeRating.includes(fieldtype)) {
    options.push(
      ...[
        { label: __('Equals'), value: 'equals' },
        { label: __('Not equals'), value: 'not equals' },
        { label: __('Greater than'), value: '>' },
        { label: __('Less than'), value: '<' },
        { label: __('Greater than or equal to'), value: '>=' },
        { label: __('Less than or equal to'), value: '<=' },
        { label: __('Is'), value: 'is' },
      ],
    )
  }
  return options
}

function getValueControl(f) {
  const { field, operator } = f
  const { fieldtype, options } = field
  if (operator == 'is') {
    return h(Combobox, {
      trigger: 'button',
      options: [
        {
          label: __('Set'),
          value: 'set',
        },
        {
          label: __('Not Set'),
          value: 'not set',
        },
      ],
      modelValue: f.value,
      'onUpdate:modelValue': (v) => updateValue(v, f),
    })
  } else if (operator == 'timespan') {
    return h(Combobox, {
      trigger: 'button',
      options: timespanOptions,
      modelValue: f.value,
      'onUpdate:modelValue': (v) => updateValue(v, f),
    })
  } else if (isMultiValueFilter(field, operator)) {
    if (typeLink.includes(fieldtype)) {
      return h(LinkMultiSelect, {
        doctype: options,
        modelValue: f.value,
        'onUpdate:modelValue': (v) => updateValue(v, f),
      })
    }
    const _options =
      fieldtype == 'Check' ? ['Yes', 'No'] : getSelectOptions(options)
    return h(MultiSelect, {
      options: _options.map((o) => ({ label: o, value: o })),
      modelValue: f.value,
      'onUpdate:modelValue': (v) => updateValue(v, f),
    })
  } else if (['like', 'not like', 'in', 'not in'].includes(operator)) {
    return h(FormControl, { type: 'text' })
  } else if (typeSelect.includes(fieldtype) || typeCheck.includes(fieldtype)) {
    const _options =
      fieldtype == 'Check' ? ['Yes', 'No'] : getSelectOptions(options)
    return h(Combobox, {
      trigger: 'button',
      options: _options.map((o) => ({
        label: o,
        value: o,
      })),
      modelValue: f.value,
      'onUpdate:modelValue': (v) => updateValue(v, f),
    })
  } else if (typeLink.includes(fieldtype)) {
    if (fieldtype == 'Dynamic Link') {
      return h(FormControl, { type: 'text' })
    }
    return h(Link, { class: 'form-control', doctype: options, value: f.value })
  } else if (typeNumber.includes(fieldtype)) {
    return h(FormControl, { type: 'number' })
  } else if (typeDate.includes(fieldtype) && operator == 'between') {
    return h(DateRangePicker, {
      value: f.value,
      iconLeft: '',
      format: getFormat('', '', true, false, false),
    })
  } else if (typeDuration.includes(fieldtype)) {
    return h(DurationInput, { value: f.value })
  } else if (typeRating.includes(fieldtype)) {
    return h(RatingInput, {
      value: f.value,
      max: options || 5,
      class: '!flex',
    })
  } else if (typeDate.includes(fieldtype)) {
    return h(fieldtype == 'Date' ? DatePicker : DateTimePicker, {
      value: f.value,
      iconLeft: '',
      format:
        fieldtype == 'Date'
          ? getFormat('', '', true, false, false)
          : getFormat('', '', true, true, false),
    })
  } else {
    return h(FormControl, { type: 'text' })
  }
}

function getDefaultValue(field, operator) {
  if (isMultiValueFilter(field, operator)) {
    return []
  }
  if (typeSelect.includes(field.fieldtype)) {
    return getSelectOptions(field.options)[0]
  }
  if (typeCheck.includes(field.fieldtype)) {
    return 'Yes'
  }
  if (typeDate.includes(field.fieldtype)) {
    return null
  }
  return ''
}

function getDefaultOperator(fieldtype) {
  if (typeSelect.includes(fieldtype)) {
    return 'equals'
  }
  if (typeCheck.includes(fieldtype) || typeNumber.includes(fieldtype)) {
    return 'equals'
  }
  if (typeDate.includes(fieldtype)) {
    return 'between'
  }
  return 'like'
}

function getSelectOptions(options) {
  return options.split('\n')
}

function setfilter(data) {
  if (!data) return
  const operator = getDefaultOperator(data.fieldtype)
  filters.value.add({
    field: {
      label: data.label,
      fieldname: data.fieldname,
      fieldtype: data.fieldtype,
      options: data.options,
      is_tree: data.is_tree,
    },
    fieldname: data.fieldname,
    operator,
    value: getDefaultValue(data, operator),
  })
  apply()
}

function updateFilter(data, index) {
  if (!data?.fieldname) return

  filters.value.delete(Array.from(filters.value)[index])
  const operator = getDefaultOperator(data.fieldtype)
  filters.value.add({
    fieldname: data.fieldname,
    operator,
    value: getDefaultValue(data, operator),
    field: {
      label: data.label,
      fieldname: data.fieldname,
      fieldtype: data.fieldtype,
      options: data.options,
      is_tree: data.is_tree,
    },
  })
  apply()
}

function removeFilter(index) {
  filters.value.delete(Array.from(filters.value)[index])
  apply()
}

function clearfilter(close) {
  filters.value.clear()
  apply()
  close()
}

function updateValue(value, filter) {
  value = value.target ? value.target.value : value
  if (filter.operator === 'between') {
    // DateRangePicker emits a [from, to] array; tolerate a legacy "from,to" string too
    if (typeof value === 'string') {
      value = value.split(',').map((v) => v.trim())
    }
    filter.value = value
  } else {
    filter.value = value
  }
  apply()
}

function updateOperator(filter) {
  filter.value = getDefaultValue(filter.field, filter.operator)

  if (filter.operator === 'is' || filter.operator === 'is not') {
    filter.value = 'set'
  }
  apply()
}

function apply() {
  let _filters = []
  filters.value.forEach((f) => {
    _filters.push({
      fieldname: f.fieldname,
      operator: f.operator,
      value: f.value,
    })
  })
  emit('update', parseFilters(_filters))
}

function parseFilters(filters) {
  const filtersArray = Array.from(filters)
  const obj = filtersArray.map(transformIn).reduce((p, c) => {
    if (['equals', '='].includes(c.operator)) {
      p[c.fieldname] =
        c.value == 'Yes' ? true : c.value == 'No' ? false : c.value
    } else {
      p[c.fieldname] = [operatorMap[c.operator.toLowerCase()], c.value]
    }
    return p
  }, {})
  const merged = { ...obj }
  return merged
}

function transformIn(f) {
  if (f.operator.includes('like') && !f.value.includes('%')) {
    f.value = `%${f.value}%`
  }
  if (['in', 'not in'].includes(f.operator) && typeof f.value === 'string') {
    f.value = f.value.split(',').map((v) => v.trim())
  }
  return f
}

function placeholder(f) {
  if (f.operator === 'between') {
    return __('01/01/2022 to 01/31/2022')
  } else if (f.operator === 'in' || f.operator === 'not in') {
    if (isMultiValueFilter(f.field, f.operator)) {
      return __('Select values')
    }
    if (typeNumber.includes(f.field.fieldtype)) {
      return __('100, 200, 300')
    }
    return __('John, Jane, Doe')
  } else if (f.operator === 'like' || f.operator === 'not like') {
    if (typeNumber.includes(f.field.fieldtype)) {
      return __('%100%')
    }
    return __('%John%')
  } else if (f.operator === 'is' || f.operator === 'is not') {
    return __('Set')
  } else if (f.operator === 'timespan') {
    return __('Last Week')
  } else if (typeNumber.includes(f.field.fieldtype)) {
    return __('1000')
  } else if (typeDate.includes(f.field.fieldtype)) {
    return __('01/01/2022')
  } else if (typeCheck.includes(f.field.fieldtype)) {
    return __('Yes')
  } else if (typeLink.includes(f.field.fieldtype)) {
    return __('Select a Value')
  } else if (typeSelect.includes(f.field.fieldtype)) {
    return __('Select an Option')
  } else if (typeString.includes(f.field.fieldtype)) {
    return __('John Doe')
  }
  return __('Enter Value')
}

const operatorMap = {
  is: 'is',
  'is not': 'is not',
  in: 'in',
  'not in': 'not in',
  equals: '=',
  'not equals': '!=',
  yes: true,
  no: false,
  like: 'LIKE',
  'not like': 'NOT LIKE',
  '>': '>',
  '<': '<',
  '>=': '>=',
  '<=': '<=',
  between: 'between',
  timespan: 'timespan',
  'descendants of (inclusive)': 'descendants of (inclusive)',
}

const oppositeOperatorMap = {
  is: 'is',
  '=': 'equals',
  '!=': 'not equals',
  equals: 'equals',
  'is not': 'is not',
  true: 'yes',
  false: 'no',
  LIKE: 'like',
  'NOT LIKE': 'not like',
  in: 'in',
  'not in': 'not in',
  '>': '>',
  '<': '<',
  '>=': '>=',
  '<=': '<=',
  between: 'between',
  timespan: 'timespan',
  'descendants of (inclusive)': 'descendants of (inclusive)',
}

const timespanOptions = [
  {
    label: __('Last Week'),
    value: 'last week',
  },
  {
    label: __('Last Month'),
    value: 'last month',
  },
  {
    label: __('Last Quarter'),
    value: 'last quarter',
  },
  {
    label: __('Last 6 Months'),
    value: 'last 6 months',
  },
  {
    label: __('Last Year'),
    value: 'last year',
  },
  {
    label: __('Yesterday'),
    value: 'yesterday',
  },
  {
    label: __('Today'),
    value: 'today',
  },
  {
    label: __('Tomorrow'),
    value: 'tomorrow',
  },
  {
    label: __('This Week'),
    value: 'this week',
  },
  {
    label: __('This Month'),
    value: 'this month',
  },
  {
    label: __('This Quarter'),
    value: 'this quarter',
  },
  {
    label: __('This Year'),
    value: 'this year',
  },
  {
    label: __('Next Week'),
    value: 'next week',
  },
  {
    label: __('Next Month'),
    value: 'next month',
  },
  {
    label: __('Next Quarter'),
    value: 'next quarter',
  },
  {
    label: __('Next 6 Months'),
    value: 'next 6 months',
  },
  {
    label: __('Next Year'),
    value: 'next year',
  },
]
</script>
