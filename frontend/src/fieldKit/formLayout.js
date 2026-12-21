import { h, markRaw } from 'vue'
import { isPhoneField } from '@framework/ui/fields'
import Icon from '@/components/Icon.vue'
import {
  getButtonTheme,
  getButtonVariant,
} from '@/components/Controls/ButtonControl.vue'
import { isFetchedFromLink } from '@/utils/fetchFrom'
import { applyStateFieldOptions } from '@/utils/fieldTransforms'
import { toFieldNode } from './fieldNode'
import { hasScriptLinks } from './scriptLinks'
import { shownField } from './shownField'
import ScriptedField from './ScriptedField.vue'
import TableField from './TableField.vue'
import UserField from './UserField.vue'

/* A record page's Details: no card, the tab strip a sticky full-width row, sections split by lines only. */
export const FLAT_FORM_CLASS = [
  '!rounded-none !border-0',
  "[&_[role='tablist']]:sticky [&_[role='tablist']]:top-0 [&_[role='tablist']]:z-10 [&_[role='tablist']]:bg-surface-base [&_[role='tablist']]:min-h-[45px] [&_[role='tablist']]:gap-7.5 [&_[role='tablist']]:px-5 [&_[role='tablist']]:border-b",
  '[&_.sections]:!my-0 [&_.sections]:mx-auto [&_.sections]:w-full [&_.sections]:max-w-3xl [&_.sections]:px-5 [&_.sections]:py-6',
  '[&_.section-header]:!px-0 [&_.section-body]:!px-0 [&_.section-description]:!px-0',
].join(' ')

// the fieldtypes a script's `create`, `link` and `edit` act on
const LINK_FIELDTYPES = ['Link', 'Dynamic Link', 'Table MultiSelect']

/**
 * CRM Fields Layout tabs as the kit's `FormLayout` schema, for Details, a form in
 * a dialog or a grid row. A script's tab and section properties (`hidden`,
 * `label`, `opened`, keyed by the tab's or section's name) apply, a script's
 * `hidden` winning over the section's `depends_on`, which the kit resolves
 * against the doc; each field becomes a node through `formNode` with `context`.
 */
export function toFormLayout(tabs = [], context) {
  const overrides = context.containerOverrides || {}
  return tabs.map((tab) => ({
    name: tab.name,
    label: tab.label,
    override: tabOverride(overrides[tab.name]),
    sections: (tab.sections || []).map((section) =>
      toSection(withScript(section, overrides[section.name]), context),
    ),
  }))
}

function tabOverride(script) {
  if (!script) return undefined
  const { hidden, label } = script
  return { hidden, label }
}

function withScript(section, script) {
  if (script?.hidden === undefined) return { ...section, ...script }
  return { ...section, ...script, depends_on: '' }
}

function toSection(section, context) {
  return {
    name: section.name,
    label: section.label,
    hideLabel: Boolean(section.hideLabel),
    hideBorder: Boolean(section.hideBorder),
    collapsible: section.collapsible,
    opened: section.opened,
    hidden: Boolean(section.hidden),
    // the layout editor's preview draws every section, as it draws every field
    dependsOn: context.preview ? undefined : section.depends_on || undefined,
    columns: (section.columns || []).map((column) => ({
      name: column.name,
      label: column.label,
      hideLabel: Boolean(column.hideLabel),
      fields: (column.fields || [])
        .filter((field) => field?.fieldname)
        .map((field) => formNode(field, context)),
    })),
  }
}

/**
 * One layout field as the kit's node in a form: `shownField` decides it (a
 * script's properties, `depends_on`, locks), and the decision is the node's
 * `override`, so the kit does not decide it again. A field fetched from a set
 * Link reads. CRM's controls stand in where the kit has none.
 */
export function formNode(layoutField, context) {
  const { doc, doctype, preview } = context
  const field = applyStateFieldOptions(
    shownField(layoutField, context),
    doc,
    doctype,
    window.state_options,
  )
  const readOnly =
    field.read_only || (!preview && isFetchedFromLink(field, doc))
  const node = toFieldNode({ ...field, read_only: readOnly }, context)
  node.override = {
    hidden: !field.visible,
    readOnly: node.readOnly,
    reqd: node.reqd,
  }
  const ui = controlOf(field, node, context)
  if (ui) node.ui = { ...ui, props: { ...node.ui?.props, ...ui.props } }
  // the Call action needs the record a number sits on, which FormLayout does not pass
  if (context.record && isPhoneField(node))
    node.ui = {
      ...node.ui,
      props: { ...node.ui?.props, record: context.record },
    }
  return node
}

// CRM's own control for a field, or the kit's with what CRM adds around it
function controlOf(field, node, context) {
  if (field.fieldtype === 'Button') return buttonOf(field, context)
  if (field.fieldtype === 'Table') return tableOf(context)
  if (field.fieldtype === 'HTML') return htmlOf(field, context)
  const control = node.fieldtype === 'User' ? UserField : null
  // a read-only field keeps the kit's read view, which a control of CRM's would replace
  const enriched =
    !node.readOnly && Boolean(context.enriched?.has(field.fieldname))
  const links =
    LINK_FIELDTYPES.includes(field.fieldtype) && hasScriptLinks(field)
  if (!control && !enriched && !links) return null
  const { create, link, edit } = field
  return {
    component: markRaw(ScriptedField),
    props: {
      control: control && markRaw(control),
      links: { create, link, edit },
      enriched,
    },
  }
}

export function buttonOf(field, context) {
  return {
    props: {
      theme: getButtonTheme(field.button_color),
      variant: getButtonVariant(field.button_color),
      iconLeft: field.icon ? () => h(Icon, { icon: field.icon }) : undefined,
    },
    // a grid cell's click passes its row
    on: { click: (_event, row) => context.onButton?.(field, row) },
  }
}

function tableOf(context) {
  return {
    component: markRaw(TableField),
    props: {
      parentDoctype: context.doctype,
      overrides: context.overrides,
      users: context.users,
      runButton: context.onButton,
    },
  }
}

// a script's HTML shows as it is
function htmlOf(field, context) {
  const html = context.fieldHtml?.[field.fieldname]
  return html === undefined ? null : { props: { html } }
}

/** A grid row's script properties by fieldname: its column's (`table.column`), then its own (`table.column:row`). */
export function rowOverrides(overrides = {}, parentfield, rowName) {
  const prefix = `${parentfield}.`
  const byField = {}
  for (const [key, properties] of Object.entries(overrides)) {
    if (!key.startsWith(prefix)) continue
    const [fieldname, row] = key.slice(prefix.length).split(':')
    if (row && row !== rowName) continue
    byField[fieldname] = row
      ? { ...byField[fieldname], ...properties }
      : { ...properties, ...byField[fieldname] }
  }
  return byField
}
