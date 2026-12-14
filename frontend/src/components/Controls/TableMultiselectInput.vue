<template>
  <TableMultiSelectSheet
    v-if="usesSheet && linkField"
    v-model="values"
    :linkField="linkField"
    @change="(rows) => emit('change', rows)"
  />
  <div v-else class="min-w-0">
    <div
      class="group flex flex-wrap gap-1 text-base text-ink-gray-8 w-full"
      :class="
        variant === 'ghost'
          ? 'min-h-7 px-1 py-0.5'
          : 'min-h-20 p-1.5 rounded-4 bg-surface-gray-2 hover:bg-surface-gray-3 focus:border-outline-gray-4 focus:ring-0 focus-visible:ring-2 focus-visible:ring-outline-gray-3 transition-colors'
      "
    >
      <Button
        v-for="value in parsedValues"
        ref="valuesRef"
        :key="value"
        :label="value"
        :title="value"
        theme="gray"
        variant="subtle"
        class="!h-auto min-h-7 max-w-full py-1 text-left rounded-4 [&>span]:!whitespace-normal [&>span]:break-words [&>span]:!leading-5 bg-surface-base hover:!bg-surface-gray-1 focus-visible:ring-outline-gray-4"
        :class="
          variant === 'ghost'
            ? 'border border-outline-gray-2'
            : '!bg-surface-base'
        "
        @keydown.delete.capture.stop="removeLastValue"
      >
        <template #suffix>
          <span
            class="lucide-x h-3.5 shrink-0"
            aria-hidden="true"
            @click.stop="removeValue(value)"
          />
        </template>
      </Button>
      <div :class="variant === 'ghost' ? 'min-w-16 flex-1' : 'w-full'">
        <Link
          v-if="linkField"
          class="form-control flex-1 truncate cursor-text"
          :value="query"
          :filters="filters"
          :doctype="linkField.options"
          :onCreate="create"
          :hideMe="true"
          @change="(v) => addValue(v)"
        >
          <template #target="{ togglePopover }">
            <button
              class="w-full h-7 cursor-text truncate px-1 text-left text-ink-gray-4"
              @click.stop="togglePopover"
            >
              {{ parsedValues.length ? '' : placeholder }}
            </button>
          </template>
        </Link>
      </div>
    </div>
    <ErrorMessage v-if="error" class="mt-2 pl-2" :message="error" />
  </div>
</template>

<script setup>
import Link from '@/components/Controls/Link.vue'
import TableMultiSelectSheet from '@/components/Controls/TableMultiSelectSheet.vue'
import { usePhonePickers } from '@/composables/phone'
import { createDocument } from '@/composables/document'
import { getMeta } from '@/stores/meta'
import { ref, computed, nextTick } from 'vue'

const props = defineProps({
  doctype: { type: String, required: true },
  /** `ghost` draws no box of its own, for a side panel row whose box owns hover and focus. */
  variant: { type: String, default: 'subtle' },
  placeholder: { type: String, default: '' },
  errorMessage: {
    type: Function,
    default: (value) => `${value} is an Invalid value`,
  },
})

const emit = defineEmits(['change'])

const usesSheet = usePhonePickers()

const { getFields } = getMeta(props.doctype)

const values = defineModel({ type: Array, default: () => [] })

const valuesRef = ref([])
const error = ref(null)
const query = ref('')

const linkField = ref('')

const filters = computed(() => {
  if (!linkField.value) return []
  return { name: ['not in', parsedValues.value] }
})

const parsedValues = computed(() => {
  getLinkField()
  if (!linkField.value) return []
  return values.value.map((row) => row[linkField.value.fieldname])
})

const getLinkField = () => {
  error.value = ''
  if (!linkField.value) {
    let fields = getFields()
    linkField.value = fields?.find((df) =>
      ['Link', 'User'].includes(df.fieldtype),
    )
    if (!linkField.value) {
      error.value = __(
        'Table MultiSelect requires a Table with at least one Link field',
      )
    }
  }
  return linkField.value
}

const addValue = (value) => {
  error.value = null

  if (values.value.some((row) => row[linkField.value.fieldname] === value)) {
    error.value = __('Value already exists')
    return
  }

  if (value) {
    values.value.push({ [linkField.value.fieldname]: value })
    emit('change', values.value)
    if (!error.value) {
      query.value = ''
    }
  }
}

const removeValue = (value) => {
  let _value = values.value.filter(
    (row) => row[linkField.value.fieldname] !== value,
  )
  emit('change', _value)
}

const removeLastValue = () => {
  if (query.value) return

  let valueRef = valuesRef.value[valuesRef.value.length - 1]?.$el
  if (document.activeElement === valueRef) {
    values.value.pop()
    emit('change', values.value)
    nextTick(() => {
      if (values.value.length) {
        valueRef = valuesRef.value[valuesRef.value.length - 1].$el
        valueRef?.focus()
      }
    })
  } else {
    valueRef?.focus()
  }
}

function create(value, close) {
  const callback = (d) => {
    if (d) addValue(d.name)
  }
  createDocument(linkField.value.options, value, close, callback)
}
</script>
