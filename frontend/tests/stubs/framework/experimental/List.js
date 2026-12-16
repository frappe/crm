// @framework/ui links to frappe/ui, absent in CI; the generic list page imports these.
import { defineComponent, h } from 'vue'

const stub = (name) => defineComponent({ name, render: () => h('div') })

export const List = stub('List')
export const ListFooter = stub('ListFooter')
export const ListBulkBar = stub('ListBulkBar')
export const columnTracks = () => []
export const directionFor = () => null
export const nextSort = (sort) => sort
// frappe#49238's header menu
export const headerMenuGroups = () => []
export const ListColumnPicker = stub('ListColumnPicker')
export const ListColumnDragLayer = stub('ListColumnDragLayer')
export const useColumnDrag = () => ({
  drag: { value: null },
  startDrag: () => {},
})
