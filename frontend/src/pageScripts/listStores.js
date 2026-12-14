import { runHandler } from './core/controller'
import { isShown, own, toAction, toHeaderItem, withoutEmpty } from './items'
import { h, markRaw } from 'vue'

/**
 * A List page script's description as the stores the list page reads (the
 * class settings' stores, `data/scriptSettings.js`): `actions` (header),
 * `rowActions` (`condition(row)`, `onClick(row)`), `bulkActions`
 * (`onClick({ selections })`), `columns`, `switches`, `fetch`, and the single
 * values `create`, `emptyState`, `rowTitle`, `bulkEdit`, `import`,
 * `pageFilterLabel` and `autoReload`. A single value stays undefined when the
 * script leaves it out, so another script's value stays.
 */
export function toListStores(description, { page, report, doctype }) {
  const context = { page, report, doctype }
  return {
    actions: (description.header || [])
      .filter(isShown)
      .map((item) =>
        own(
          toHeaderItem(item, (action, path) =>
            toAction(action, path, context, () => ({})),
          ),
        ),
      ),
    rowActions: (description.rowActions || [])
      .filter((item) => item.hidden !== true)
      .map((item) => own(toRowAction(item, context))),
    bulkActions: (description.bulkActions || [])
      .filter(isShown)
      .map((item) => own(toBulkAction(item, context))),
    columns: toColumns(description.columns, report),
    switches: (description.switches || []).map((item) => own(toSwitch(item))),
    fetch: description.fetch || [],
    create: toCreate(description.create, page, report),
    emptyState: toEmptyState(description.emptyState),
    rowTitle: toRowTitle(description.rowTitle, report),
    bulkEdit: description.bulkEdit,
    import: description.import,
    pageFilterLabel: toPageFilterLabel(description.pageFilterLabel, report),
    autoReload: toAutoReload(description.autoReload, report),
  }
}

/** A Kanban page script's description as the board's stores: `columns`, `counts` and `cardActions`. */
export function toKanbanStores(description, { schema, report }) {
  const known = (key) => {
    const names = schema.getKey(key).names
    return description[key]?.filter((name) => names.includes(name))
  }
  return {
    columns: toColumns(description.columns, report),
    counts: known('counts'),
    cardActions: known('cardActions'),
  }
}

/**
 * A Cards page script's description (cards.js) as the Cards view's stores:
 * `columns`, and `title`, `subtitle`, `body`, `bodyLines` and `footer`, which
 * stay undefined when the script leaves them out.
 */
export function toCardsStores(description, { report }) {
  const { title, subtitle, body, bodyLines, footer } = description
  return {
    columns: toColumns(description.columns, report),
    title,
    subtitle,
    body,
    bodyLines,
    footer,
  }
}

function toRowAction(item, context) {
  const path = `rowActions.${item.name}`
  // a patch of an earlier script's action (CRM's list.js) keeps what it leaves out
  return withoutEmpty({
    name: item.name,
    label: item.label,
    icon: item.icon,
    condition: getRowCondition(item.hidden, context, `${path}.hidden`),
    onClick: toAction(item, `${path}.run`, context, (row) => ({
      args: [row],
      callArgs: { name: row?.name },
    })),
  })
}

// a row's `hidden(page, row)` as the list's `condition(row)`; a throw hides the action
function getRowCondition(hidden, { page, report }, path) {
  if (typeof hidden !== 'function') return undefined
  return (row) =>
    runReported(() => !hidden(page, row), { report, path, fallback: false })
}

function toBulkAction(item, context) {
  return {
    name: item.name,
    label: item.label,
    onClick: toAction(
      item,
      `bulkActions.${item.name}.run`,
      context,
      ({ selections } = {}) => {
        const names = [...(selections || [])]
        return { args: [names], callArgs: { names } }
      },
    ),
  }
}

function toColumns(items = [], report) {
  return items.map((item) =>
    own(
      withoutEmpty({
        fieldname: item.name,
        format: item.format,
        badge: item.badge,
        icon: item.icon,
        tooltip: item.tooltip,
        fieldActions: item.fieldActions,
        component:
          item.component ||
          getColumnRenderComponent(item.render, report, item.name),
      }),
    ),
  )
}

// one component per render function, so a re-evaluation never remounts a cell
const columnComponents = new WeakMap()

function getColumnRenderComponent(render, report, fieldname) {
  if (typeof render !== 'function') return undefined
  if (!columnComponents.has(render)) {
    columnComponents.set(
      render,
      markRaw({
        name: 'PageScriptCell',
        inheritAttrs: false,
        props: ['row', 'value', 'column'],
        setup: (props) => () =>
          runReported(() => render(h, { row: props.row, value: props.value }), {
            report,
            path: `columns.${fieldname}.render`,
          }),
      }),
    )
  }
  return columnComponents.get(render)
}

function toEmptyState(description) {
  if (!description) return undefined
  const { name: _, ...emptyState } = description
  return withoutEmpty(emptyState)
}

function toSwitch(item) {
  return withoutEmpty({
    name: item.name,
    label: item.label,
    icon: item.icon,
    filters: item.filters,
    default: item.default,
  })
}

// a row title that throws is reported, and the row keeps its own title
function toRowTitle(rowTitle, report) {
  if (typeof rowTitle !== 'function') return undefined
  return (row) =>
    runReported(() => rowTitle(row), { report, path: 'rowTitle' }) ?? undefined
}

// a label that throws is reported, and the chip keeps its own text
function toPageFilterLabel(label, report) {
  if (typeof label !== 'function') return undefined
  return (filters) =>
    runReported(() => label(filters), { report, path: 'pageFilterLabel' }) ||
    undefined
}

// a `when` that throws is reported and counts as false
function toAutoReload(autoReload, report) {
  if (!autoReload) return undefined
  const { seconds, when } = autoReload
  if (typeof seconds !== 'number' || typeof when !== 'function')
    return undefined
  const path = 'autoReload.when'
  return {
    seconds,
    when: (row) =>
      Boolean(runReported(() => when(row), { report, path, fallback: false })),
  }
}

// a function gets `page` first; a `{ component }` dialog stays as it is; an
// action (`form`, `run`, hooks) keeps its layer, which merge.js joins with
// the other scripts' (mergeCreate)
function toCreate(create, page, report) {
  if (typeof create === 'function')
    return (values = {}) => runHandler(create, 'create', [page, values], report)
  if (!create || create.component) return create
  return { actionLayers: [{ item: create, page, report, path: 'create' }] }
}

// a script function's result; a throw is reported and gives `fallback`
function runReported(run, { report, path, fallback = null }) {
  try {
    return run()
  } catch (error) {
    report({
      path,
      code: 'handler_failed',
      message: `failed: ${error?.message || error}`,
      error,
    })
    return fallback
  }
}
