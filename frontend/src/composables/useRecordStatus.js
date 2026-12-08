import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { getMeta } from '@/stores/meta'
import { isTranslatable, parseColor } from '@/utils'
import { getStatusKind } from '@/utils/recordPage'
import {
  getStatusLinkDoctype,
  getStatusOptions,
  getStatusQuery,
  hasStatusColors,
} from '@/utils/recordStatus'
import { createListResource } from 'frappe-ui'
import { computed, h, ref, shallowRef, watch } from 'vue'

const HEX_COLOR = /^#[0-9a-f]{3,8}$/i

/** IndicatorIcon props for a status colour: a CRM colour name or a hex code. Null for none. */
export function getStatusDotProps(color) {
  if (!color) return null
  if (HEX_COLOR.test(color)) return { style: { color } }
  return { class: parseColor(color) }
}

/** A status colour's dot as an icon for Dropdown, DropdownSheet and palette rows. */
export function getStatusIcon(color) {
  const props = getStatusDotProps(color)
  return props ? () => h(IndicatorIcon, props) : undefined
}

/**
 * The record page's status: its kind (see getStatusKind), the status
 * doctype's meta for a Link status, and the picker's options as
 * `{ value, label, color }`. `statuses` is a script's list, which limits them.
 */
export function useRecordStatus(meta, statuses) {
  const linkDoctype = computed(() => getStatusLinkDoctype(meta.value))
  const linkMeta = shallowRef(null)
  watch(
    linkDoctype,
    (doctype) =>
      (linkMeta.value = doctype ? getMeta(doctype).doctypeMeta : null),
    { immediate: true },
  )
  const statusMeta = computed(() => linkMeta.value?.value || null)

  // cached, so a record seen before draws its picker at once
  const records = shallowRef(null)
  watch(
    statusMeta,
    (statusMeta) => {
      if (!hasStatusColors(statusMeta)) return
      records.value = createListResource({
        ...getStatusQuery(statusMeta),
        cache: ['RecordStatuses', statusMeta.name],
        auto: true,
      })
    },
    { immediate: true },
  )

  const kind = computed(() => getStatusKind(meta.value, statusMeta.value))
  const options = computed(() => {
    if (kind.value !== 'status') return []
    const isLink = Boolean(linkDoctype.value)
    const translated = !isLink || isTranslatable(linkDoctype.value)
    return getStatusOptions(meta.value, {
      records: records.value?.data,
      statuses: statuses.value,
      translate: (status) => (translated ? __(status) : status),
    })
  })

  return { kind, statusMeta, options }
}

/**
 * A list's status colours, `{ status: colour }`, when the doctype's status is a
 * Link to a doctype that gives each status a colour, as the record page draws
 * it; else null. `meta` is a ref to the listed doctype's meta.
 */
export function useStatusColors(meta) {
  const { kind, options } = useRecordStatus(meta, ref([]))
  return computed(() => {
    if (kind.value !== 'status' || !getStatusLinkDoctype(meta.value)) {
      return null
    }
    return Object.fromEntries(
      options.value.map((option) => [option.value, option.color]),
    )
  })
}
