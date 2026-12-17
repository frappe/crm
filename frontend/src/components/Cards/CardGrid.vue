<!-- The Cards view's cards: an even grid of columns at least 16rem wide at a
     computer, one column of bordered cards on a phone. Each card's ⋯ holds
     Open, Open full page, Copy link, the list script's row actions and Delete;
     a right-click asks the page (`contextmenu`). On a phone a long-press turns
     Select on with that card picked. -->
<template>
  <div
    v-if="loading"
    :class="gridClass"
    :style="gridStyle"
    :aria-label="__('Loading')"
    aria-busy="true"
  >
    <CardSkeleton v-for="i in isPhone ? 4 : 8" :key="i" :index="i" />
  </div>
  <div v-else ref="grid" :class="gridClass" :style="gridStyle">
    <CardItem
      v-for="card in cards"
      :key="card.row.name"
      v-bind="card"
      :doctype="doctype"
      :bodyLines="layout.bodyLines"
      :footer="footer"
      :cellOptions="cellOptions"
      :selected="selection.includes(card.row.name)"
      :selecting="selecting || selection.length > 0"
      @toggle="toggle(card.row.name)"
      @open="seedRecordBody(doctype, card.row)"
      @contextmenu="(event) => emit('contextmenu', { row: card.row, event })"
    />
  </div>
</template>

<script setup>
import CardItem from '@/components/Cards/CardItem.vue'
import CardSkeleton from '@/components/Cards/CardSkeleton.vue'
import { confirmRecordDelete } from '@/composables/recordActions'
import { isPhone } from '@/composables/phone'
import { useLongPress } from '@/composables/useLongPress'
import { seedRecordBody } from '@/data/recordBodyData'
import { getStandardRecordOpener } from '@/pageFiles/standardPage'
import { isDialogRecord } from '@/pageFiles/views'
import { copyToClipboard } from '@/utils'
import {
  getCardBody,
  getCardMenu,
  getCardSubtitle,
  getCardTitle,
} from '@/utils/cards'
import { getDoctypeNoun, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { useRecordRoute } from '@/composables/listRecordRoute'
import { toggleName } from '@/utils/genericListKeys'
import { getCrmColumns } from '@/utils/genericListView'
import { getDoctypeIcon } from '@/utils/navigation'
import { getColumnOverride, getRowActionOptions } from '@/utils/pageExtensions'
import { pickOnLongPress } from '@/utils/phoneSelection'
import { openFullPage } from '@/utils/recordDialog'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  doctype: { type: String, required: true },
  rows: { type: Array, default: () => [] },
  // what a card shows (utils/cards getCardLayout)
  layout: { type: Object, required: true },
  // linkTitles, meta and formatters, as GenericCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // cards.js's columns ({fieldname, format, icon, badge}) and the list script's rowActions
  scriptColumns: { type: Array, default: () => [] },
  rowActions: { type: Array, default: () => [] },
  // the list's permissions: Delete shows with delete
  permissions: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['contextmenu'])

const selection = defineModel('selection', { type: Array, default: () => [] })
// a phone's Select is on: a tap picks a card
const selecting = defineModel('selecting', { type: Boolean, default: false })

const router = useRouter()
const getRecordRoute = useRecordRoute()

const gridClass = computed(() =>
  isPhone.value ? 'flex flex-col gap-3' : 'grid gap-4',
)
const gridStyle = computed(() =>
  isPhone.value
    ? {}
    : { gridTemplateColumns: 'repeat(auto-fill, minmax(16rem, 1fr))' },
)

const meta = computed(() => props.cellOptions.meta)
const footer = computed(() =>
  getCrmColumns(
    props.layout.footer.map((key) => ({ key })),
    meta.value?.fields || [],
  ).map((column) => ({
    fieldname: column.key,
    column,
    override: getColumnOverride(props.scriptColumns, column.key),
  })),
)

const cards = computed(() =>
  props.rows.map((row) => ({
    row,
    link: getRecordRoute(props.doctype, row.name),
    title: getCardTitle(row, props.layout, props.scriptColumns),
    subtitle: getSubtitle(row),
    body: getCardBody(row, props.layout, meta.value),
    menu: getMenu(row),
  })),
)

function getSubtitle(row) {
  const subtitle = getCardSubtitle(row, props.layout, {
    meta: meta.value,
    linkTitles: props.cellOptions.linkTitles,
    scriptColumns: props.scriptColumns,
  })
  if (!subtitle?.doctype) return subtitle
  return {
    ...subtitle,
    route: getDoctypeRoute(subtitle.doctype, subtitle.name),
    icon: getDoctypeIcon(subtitle.doctype),
  }
}

/** A card's menu, as its ⋯ and its right-click show it. */
function getMenu(row) {
  const href = () => router.resolve(getRecordRoute(props.doctype, row.name))
  return getCardMenu({
    open: () => {
      seedRecordBody(props.doctype, row)
      router.push(getRecordRoute(props.doctype, row.name))
    },
    openFullPage: isDialogRecord(props.doctype)
      ? (event) => openFullPage(router, props.doctype, row.name, event)
      : null,
    openStandard: getStandardRecordOpener(
      router,
      props.doctype,
      getRecordRoute(props.doctype, row.name),
    ),
    copyLink: () =>
      copyToClipboard(new URL(href().href, window.location.origin).href),
    rowOptions: getRowActionOptions(props.rowActions, row),
    remove: props.permissions.delete ? () => remove(row) : null,
  })
}

function remove(row) {
  confirmRecordDelete({
    doctype: props.doctype,
    name: row.name,
    label: getDoctypeNoun(props.doctype),
    onDeleted: () =>
      (selection.value = selection.value.filter((name) => name !== row.name)),
  })
}

function toggle(name) {
  selection.value = toggleName(selection.value, name)
}

// on a phone; a card's ⋯ and checkbox keep their pointerdown (CardItem)
const grid = ref(null)
useLongPress(
  () => (isPhone.value ? grid.value : null),
  (event) => {
    const name = event.target.closest('[data-row-name]')?.dataset.rowName
    const row = props.rows.find((r) => String(r.name) === name)
    if (row) pick(row.name)
  },
)

function pick(name) {
  const next = pickOnLongPress(
    { selecting: selecting.value, selection: selection.value },
    name,
  )
  selection.value = next.selection
  selecting.value = next.selecting
}

defineExpose({ getMenu })
</script>
