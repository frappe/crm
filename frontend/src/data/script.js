import { isPhone } from '@/composables/phone'
import { openSettings } from '@/composables/settings'
import { globalStore } from '@/stores/global'
import { getMeta } from '@/stores/meta'
import { defineSettings, getSettingStores } from '@/data/scriptSettings'
import { getClassNames, createDocProxy } from '@/utils/scriptHelpers'
import { renderFieldLayoutDialog } from '@/utils/renderFieldLayoutDialog'
import { scriptToast } from '@/utils/scriptToast'
import { getUserLayout, hasUserLayout, USER_LAYOUT } from '@/data/userLayout'
import { byLayerOrder } from '@/data/scriptOrder'
import { getAppFileLoader } from '@/pageFiles/apps'
import { getDoctypeFolder, getLayerApps } from '@/pageFiles/layers'
import { isSetupListScript } from '@/utils'
import {
  isPageScriptModule,
  isPageScriptSource,
  setupPageScripts,
} from '@/pageScripts'
import {
  isSiteScriptRow,
  reporterFor,
  warnOldFormat,
} from '@/pageScripts/problems'
import { call, createListResource, toast } from 'frappe-ui'
import { getListControls, loadListControls } from '@/data/listControls'
import { computed, h, reactive, readonly, shallowReactive } from 'vue'
import router from '@/router'

const doctypeScripts = reactive({})
// the helpers a v16 script got as names; a newer one is left out of a script
// that declares that name itself, as `const h = ...` would not compile
const V16_HELPERS = new Set([
  'createDialog',
  'toast',
  'socket',
  'router',
  'call',
  'formDialog',
  'throwError',
])
const fileScriptModules = import.meta.glob(
  '../../../crm/crm_pages/doctypes/*/*.{js,ts}',
)
const fileScriptCache = shallowReactive({})
// the bundled file each script view runs, as desk v2 names them
const FILE_NAMES = {
  Form: 'record',
  List: 'list',
  Kanban: 'kanban',
  Cards: 'cards',
}
// the views a CRM Form Script row can name; a Cards script is CRM's own cards.js only
const ROW_VIEWS = ['Form', 'List', 'Kanban']
// the views whose rows come with get_list_controls
const LIST_CONTROL_VIEWS = ['List', 'Kanban']

const fileScriptLoads = {}

function loadFileScript(doctype, view) {
  const key = `${doctype}:${view}`
  if (key in fileScriptCache) return Promise.resolve(fileScriptCache[key])
  fileScriptLoads[key] ||= importFileScript(doctype, view).then(
    (module) => (fileScriptCache[key] = module),
  )
  return fileScriptLoads[key]
}

async function importFileScript(doctype, view) {
  const loader = getFileScriptLoader(fileScriptModules, doctype, view)
  if (!loader) return null
  try {
    return await loader()
  } catch (error) {
    console.error(`CRM Script: could not load ${doctype} ${view}`, error)
    return null
  }
}

// the views another app's folder may layer: its record.js and list.js
const LAYER_VIEWS = ['Form', 'List']

/** The loader of `app`'s `record` or `list` file for the doctype, `.js` or `.ts`, or null. */
export function getAppLayerLoader(app, doctype, view, loaders) {
  if (!LAYER_VIEWS.includes(view)) return null
  const base = `doctypes/${getDoctypeFolder(doctype)}/${FILE_NAMES[view]}`
  return (
    getAppFileLoader(app, `${base}.js`, loaders) ||
    getAppFileLoader(app, `${base}.ts`, loaders)
  )
}

/** The apps other than CRM with a page file for the doctype and view, in layer order. */
export function getOtherLayerApps(doctype, view, loaders) {
  return getLayerApps(doctype).filter(
    (app) => app !== 'crm' && getAppLayerLoader(app, doctype, view, loaders),
  )
}

/**
 * The page files of the doctype and view, `{ app, module }`, in layer order:
 * the app that owns the doctype, then the others in installed order. CRM's is
 * `crmModule`; another app's that fails to load is reported and left out.
 */
async function loadLayerFiles(doctype, view, crmModule) {
  const others = getOtherLayerApps(doctype, view)
  if (!others.length) return [{ app: 'crm', module: crmModule }]
  const apps = getLayerApps(doctype).filter(
    (app) => app === 'crm' || others.includes(app),
  )
  return Promise.all(
    apps.map(async (app) => {
      if (app === 'crm') return { app, module: crmModule }
      try {
        return { app, module: await getAppLayerLoader(app, doctype, view)() }
      } catch (error) {
        console.error(
          `CRM Script: could not load ${app}'s ${doctype} ${view}`,
          error,
        )
        return { app, module: null }
      }
    }),
  )
}

/** Load a doctype's bundled record.js ahead of its record, such as when its list opens. */
export function preloadRecordScript(doctype) {
  return loadFileScript(doctype, 'Form')
}

/**
 * The `body` (`{ component, skeleton, props }`) of a doctype's bundled
 * record.js, null when it has none, or undefined while record.js loads (this
 * starts the load). Reactive, so a dialog knows before the record's scripts
 * run whether a body, not the form, will draw.
 */
export function getRecordFileBody(doctype) {
  const key = `${doctype}:Form`
  if (!(key in fileScriptCache)) {
    loadFileScript(doctype, 'Form')
    return undefined
  }
  const module = fileScriptCache[key]
  return (isPageScriptModule(module) && module.default.body) || null
}

/** The bundled `<dt_slug>/record`, `list`, `kanban` or `cards` file of a doctype, `.js` or `.ts`. */
export function getFileScriptLoader(modules, doctype, view) {
  const slug = doctype.toLowerCase().replaceAll(' ', '_')
  const base = `../../../crm/crm_pages/doctypes/${slug}/${FILE_NAMES[view]}`
  return modules[`${base}.js`] || modules[`${base}.ts`] || null
}

/**
 * Warn once for each setupList script in `sources` (a list's `list_script`:
 * one source or a list), unless its row is loaded and is not the site's own.
 * The rows are the doctype's List rows from its loaded controls; this makes no
 * request.
 */
export function warnOldListScripts(doctype, sources) {
  const rows = getControlRows(doctype, 'List') || []
  for (const source of [].concat(sources || []).filter(isSetupListScript)) {
    const row = rows.find((item) => item.script === source)
    if (!row) warnOldFormat(source.slice(0, 40), 'setupList')
    else if (isSiteScriptRow(row)) warnOldFormat(row.name, 'setupList')
  }
}

// a Form view's rows, read once a session
function getRowsResource(doctype, view, scriptsKey) {
  const scripts = createListResource({
    doctype: 'CRM Form Script',
    cache: ['Form Scripts', doctype, view],
    fields: [
      'name',
      'dt',
      'view',
      'script',
      'is_standard',
      'priority',
      'creation',
    ],
    filters: { view, dt: doctype, enabled: 1 },
    onSuccess: (_scripts) => {
      // an empty answer is kept too, so it is not asked again on each visit
      doctypeScripts[scriptsKey] ||= {}
      for (let script of _scripts) {
        doctypeScripts[scriptsKey][script.name] = script || {}
      }
    },
    onError: (err) => {
      console.error(
        `Error loading CRM Form Scripts for ${doctype} (view: ${view}):`,
        err,
      )
    },
  })
  // a list resource's request is its `list`: a second caller while it runs waits for it
  if (
    ROW_VIEWS.includes(view) &&
    !doctypeScripts[scriptsKey] &&
    !scripts.list.loading
  ) {
    scripts.fetch()
  }
  return {
    scripts,
    loadRows: () => scripts.list.promise,
    getRowDefs: () => doctypeScripts[scriptsKey],
  }
}

// a List or Kanban view's rows come with the list's controls, in the request
// the list page makes as it opens
function getListRows(doctype, view) {
  const rows = computed(() => getControlRows(doctype, view))
  const load = loadListControls(doctype)
  return {
    scripts: reactive({ data: rows }),
    loadRows: () => load,
    getRowDefs: () =>
      Object.fromEntries((rows.value || []).map((row) => [row.name, row])),
  }
}

// a view's script rows from the doctype's loaded controls; makes no request
function getControlRows(doctype, view) {
  const rows = getListControls(doctype).data?.list_scripts
  return rows?.filter((row) => row.view === view)
}

/** The helpers a class script gets as names (see V16_HELPERS). */
export function getHelperNames(script, helpers) {
  return Object.keys(helpers).filter(
    (name) => V16_HELPERS.has(name) || !declaresName(script, name),
  )
}

// `const name`, `let name`, `class name`, or `name` in a destructuring
function declaresName(script, name) {
  const pattern = String.raw`\b(?:const|let|class)\s+(?:[{[][^}\]]*)?\b${name}\b`
  return new RegExp(pattern).test(script)
}

// the user's own layout once loaded; a layout that fails to load is left out
async function loadUserLayout(resource) {
  try {
    await resource.promise
  } catch (error) {
    console.error('CRM: could not load your page layout', error)
  }
  return resource.data
}

export function getScript(doctype, view = 'Form') {
  // Form and List rows of one doctype are separate scripts
  const scriptsKey = `${doctype}:${view}`
  const hasRows = ROW_VIEWS.includes(view)
  const { scripts, loadRows, getRowDefs } = LIST_CONTROL_VIEWS.includes(view)
    ? getListRows(doctype, view)
    : getRowsResource(doctype, view, scriptsKey)
  // the user's own layout of a record page is its last layer
  const userLayout = view === 'Form' ? getUserLayout(doctype) : null

  // known as soon as the list is read from IndexedDB, before it refreshes
  const hasNoScripts = computed(
    () =>
      !getFileScriptLoader(fileScriptModules, doctype, view) &&
      !getOtherLayerApps(doctype, view).length &&
      (!hasRows || (Array.isArray(scripts.data) && !scripts.data.length)) &&
      (!userLayout || (userLayout.data && !hasUserLayout(userLayout.data))),
  )

  async function setupScript(document, helpers = {}) {
    const [layerFiles, layout] = await Promise.all([
      loadFileScript(doctype, view).then((module) =>
        loadLayerFiles(doctype, view, module),
      ),
      userLayout && loadUserLayout(userLayout),
      hasRows && loadRows(),
    ])

    const { $dialog, $socket, makeCall } = globalStore()

    // takes a page key or, as before, a page label
    helpers.crm = { makePhoneCall: makeCall, openSettings }
    // one script at every width; `this.isPhone.value` is true below 640px
    helpers.isPhone = readonly(isPhone)
    helpers.createDialog = $dialog
    helpers.toast = scriptToast
    helpers.socket = $socket
    helpers.router = router
    helpers.call = call
    helpers.formDialog = renderFieldLayoutDialog
    helpers.h = h

    helpers.throwError = (message) => {
      toast.error(message || __('An error occurred'))
      throw new Error(message || __('An error occurred'))
    }

    const fileModule = layerFiles.find(({ app }) => app === 'crm')?.module
    let scriptDefs = getRowDefs()
    const hasFileScript = layerFiles.some(({ module }) => module != null)
    const hasDbScripts = scriptDefs && Object.keys(scriptDefs).length > 0

    if (!hasFileScript && !hasDbScripts && !hasUserLayout(layout)) return null

    // a page script never runs as a class, nor a class as a page script
    const { classScripts, pageScripts } = splitScripts(layerFiles, scriptDefs)
    if (hasUserLayout(layout))
      pageScripts.push({ name: USER_LAYOUT, definition: layout })
    const controllers = setupMultipleFormControllers(
      fileModule,
      classScripts,
      document,
      helpers,
    )
    const pageControllers = await setupPageScripts(
      doctype,
      view,
      document,
      pageScripts,
    )
    // the bundled files' hooks run first, as they did when CRM's was a class
    const fileNames = new Set(
      layerFiles.map(({ app }) => getFileScriptName(app)),
    )
    const isFile = (controller) => fileNames.has(controller._scriptName)
    return [
      ...pageControllers.filter(isFile),
      ...controllers,
      ...pageControllers.filter((controller) => !isFile(controller)),
    ]
  }

  // CRM's file keeps the name it had before other apps' folders: `doctypes/<folder>/record`
  function getFileScriptName(app = 'crm') {
    const name = `doctypes/${getDoctypeFolder(doctype)}/${FILE_NAMES[view]}`
    return app === 'crm' ? name : `${app}/${name}`
  }

  function splitScripts(layerFiles, scriptDefs = {}) {
    const classScripts = {}
    const pageScripts = []
    for (const { app, module } of layerFiles) {
      if (!isPageScriptModule(module)) continue
      pageScripts.push({
        name: getFileScriptName(app),
        definition: module.default,
      })
    }
    const rows = Object.entries(scriptDefs).sort(([, a], [, b]) =>
      byLayerOrder(a, b),
    )
    for (const [name, row] of rows) {
      if (isPageScriptSource(row?.script)) {
        pageScripts.push({ name, source: row.script })
      } else if (view === 'Kanban') {
        // a Kanban row is a page script only; validate refuses a class
        reporterFor(name)({
          path: '',
          code: 'wrong_shape',
          message:
            'A Kanban script must be a page script; the script was skipped',
        })
      } else {
        classScripts[name] = row
      }
    }
    return { classScripts, pageScripts }
  }

  function setupMultipleFormControllers(
    fileModule,
    scriptStrings,
    document,
    helpers,
  ) {
    const controllers = []
    let parentInstanceIdx = null
    const doctypeName = doctype.replace(/\s+/g, '')
    const { doctypesMeta } = getMeta(doctype)

    function addController(FormClass, className) {
      setupHelperMethods(FormClass)

      let parentInstance = null
      let isChildDoctype = className !== doctypeName

      if (isChildDoctype) {
        if (!controllers.length) {
          console.error(
            __(
              '⚠️ No class found for doctype: {0}, it is mandatory to have a class for the parent doctype. it can be empty, but it should be present.',
              [doctype],
            ),
          )
          return
        }
        parentInstance = controllers[parentInstanceIdx]
      } else {
        parentInstanceIdx = controllers.length || 0
      }

      const instance = setupFormController(
        FormClass,
        doctypesMeta,
        document,
        helpers,
        parentInstance,
        isChildDoctype,
      )
      instance._className = className

      controllers.push(instance)
    }

    if (fileModule) {
      try {
        for (const [name, exported] of Object.entries(fileModule)) {
          if (typeof exported === 'function') {
            addController(exported, name)
          }
        }
      } catch (err) {
        console.error(
          __('Failed to load file-based form controller: {0}', [err]),
        )
      }
    }

    for (let scriptName in scriptStrings) {
      let script = scriptStrings[scriptName]?.script
      if (!script) continue
      try {
        const classNames = getClassNames(script)
        if (!classNames.length) continue
        // CRM's own standard rows are not the site's to rewrite
        if (isSiteScriptRow(scriptStrings[scriptName]))
          warnOldFormat(scriptName)

        classNames.forEach((className) => {
          const FormClass = evaluateFormClass(script, className, helpers)
          if (!FormClass) return
          addController(FormClass, className)
        })
      } catch (err) {
        console.error(__('Failed to load form controller: {0}', [err]))
      }
    }

    return controllers
  }

  function setupFormController(
    FormClass,
    meta,
    document,
    helpers,
    parentInstance = null,
    isChildDoctype = false,
  ) {
    const stores = getSettingStores(view)
    for (const [store, initial] of Object.entries(stores)) {
      document[store] = document[store] ?? initial()
    }

    let instance = new FormClass()

    // the page context the settings (header, tabs, ...) read and write
    instance._originalDocumentContext = document
    instance._isChildDoctype = isChildDoctype

    for (const key in helpers) {
      instance[key] = helpers[key]
    }

    for (const key in document) {
      if (Object.hasOwn(document, key) && !(key in stores)) {
        instance[key] = document[key]
      }
    }

    instance.getMeta = async (doctype) => {
      if (!meta[doctype]) {
        await getMeta(doctype)
        return meta[doctype]
      }
      return meta[doctype]
    }

    const getDoc = () => document.doc

    if (isChildDoctype) {
      instance.doc = createDocProxy(getDoc, parentInstance, instance)

      if (!parentInstance._childInstances) {
        parentInstance._childInstances = []
      }

      parentInstance._childInstances.push(instance)
    } else {
      instance.doc = createDocProxy(getDoc, instance)
    }

    return instance
  }

  function setupHelperMethods(FormClass) {
    if (typeof FormClass.prototype.getRow !== 'function') {
      FormClass.prototype.getRow = function (parentField, idx) {
        idx = idx || this.currentRowIdx

        let dt = null

        if (this instanceof Array) {
          const { getFields } = getMeta(this.doc.doctype)
          let fields = getFields()
          let field = fields.find((f) => f.fieldname === parentField)
          dt = field?.options?.replace(/\s+/g, '')

          if (!idx && dt) {
            idx = this.find(
              (r) => (r._className || r.constructor.name) === dt,
            )?.currentRowIdx
          }
        }

        if (!this.doc[parentField]) {
          console.warn(
            __('⚠️ No data found for parent field: {0}', [parentField]),
          )
          return null
        }
        const row = this.doc[parentField].find((r) => r.idx === idx)

        if (!row) {
          console.warn(
            __('⚠️ No row found for idx: {0} in parent field: {1}', [
              idx,
              parentField,
            ]),
          )
          return null
        }

        row.parent = row.parent || this.doc.name

        if (this instanceof Array && dt) {
          return createDocProxy(
            row,
            this.find((r) => (r._className || r.constructor.name) === dt),
          )
        }

        return createDocProxy(row, this)
      }
    }

    defineSettings(FormClass, view)

    if (typeof FormClass.prototype.setFieldHtml !== 'function') {
      FormClass.prototype.setFieldHtml = function (fieldname, html) {
        if (!this._originalDocumentContext) {
          console.warn(
            'CRM Script: _originalDocumentContext not found on instance for setFieldHtml.',
          )
          return
        }
        if (!this._originalDocumentContext.fieldHtmlMap) {
          this._originalDocumentContext.fieldHtmlMap = {}
        }
        this._originalDocumentContext.fieldHtmlMap[fieldname] = html
      }
    }

    if (typeof FormClass.prototype.setFieldProperty !== 'function') {
      FormClass.prototype.setFieldProperty = function (
        target,
        property,
        value,
        rowName,
      ) {
        const ctx = this._originalDocumentContext
        if (!ctx) {
          console.warn(
            'CRM Script: _originalDocumentContext not found on instance for setFieldProperty.',
          )
          return
        }
        if (!ctx.fieldPropertyOverrides) ctx.fieldPropertyOverrides = {}
        const key = rowName ? `${target}:${rowName}` : target
        if (!ctx.fieldPropertyOverrides[key])
          ctx.fieldPropertyOverrides[key] = {}
        ctx.fieldPropertyOverrides[key][property] = value
      }
    }

    if (typeof FormClass.prototype.setFieldProperties !== 'function') {
      FormClass.prototype.setFieldProperties = function (
        target,
        properties,
        rowName,
      ) {
        if (!properties || typeof properties !== 'object') return
        for (const [key, value] of Object.entries(properties)) {
          this.setFieldProperty(target, key, value, rowName)
        }
      }
    }

    if (typeof FormClass.prototype.removeFieldProperty !== 'function') {
      FormClass.prototype.removeFieldProperty = function (
        target,
        property,
        rowName,
      ) {
        const ctx = this._originalDocumentContext
        const key = rowName ? `${target}:${rowName}` : target
        if (!ctx?.fieldPropertyOverrides?.[key]) return
        delete ctx.fieldPropertyOverrides[key][property]
        if (Object.keys(ctx.fieldPropertyOverrides[key]).length === 0) {
          delete ctx.fieldPropertyOverrides[key]
        }
      }
    }

    if (typeof FormClass.prototype.getField !== 'function') {
      FormClass.prototype.getField = function (fieldname) {
        const ctx = this._originalDocumentContext
        const dt = ctx?.doc?.doctype || ''
        if (!dt) return null

        const { doctypesMeta: allMeta } = getMeta(dt)
        const raw = allMeta[dt]?.fields?.find((f) => f.fieldname === fieldname)
        if (!raw) return null

        // Return a clone merged with any overrides
        const overrides = ctx?.fieldPropertyOverrides?.[fieldname] || {}
        return { ...raw, ...overrides }
      }
    }
  }

  // getClassNames and createDocProxy are imported from '@/utils/scriptHelpers'

  function evaluateFormClass(script, className, helpers = {}) {
    const helperKeys = getHelperNames(script, helpers)
    const helperValues = helperKeys.map((key) => helpers[key])

    const wrappedScript = `
		${script}
		return ${className};
	`

    const FormClass = new Function(...helperKeys, wrappedScript)(
      ...helperValues,
    )

    return FormClass
  }

  return {
    scripts,
    hasNoScripts,
    setupScript,
    setupFormController,
  }
}
