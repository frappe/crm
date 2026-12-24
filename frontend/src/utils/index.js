import TaskStatusIcon from '@/components/Icons/TaskStatusIcon.vue'
import TaskPriorityIcon from '@/components/Icons/TaskPriorityIcon.vue'
import { usersStore } from '@/stores/users'
import { getMeta } from '@/stores/meta'
import { gemoji } from 'gemoji'
import DOMPurify from 'dompurify'
import { createToast, scriptToast } from '@/utils/scriptToast'
import { isPageScriptSource } from '@/pageScripts/core/source'
import { isSiteScriptRow, warnOldFormat } from '@/pageScripts/problems'
import { toast, dayjsLocal, dayjs, getConfig } from 'frappe-ui'
import { h } from 'vue'

export function formatTime(seconds) {
  const days = Math.floor(seconds / (3600 * 24))
  const hours = Math.floor((seconds % (3600 * 24)) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = Math.floor(seconds % 60)

  let formattedTime = ''

  if (days > 0) {
    formattedTime += `${days}d `
  }

  if (hours > 0 || days > 0) {
    formattedTime += `${hours}h `
  }

  if (minutes > 0 || hours > 0 || days > 0) {
    formattedTime += `${minutes}m `
  }

  formattedTime += `${remainingSeconds}s`

  return formattedTime.trim()
}

export function formatDate(date, format, onlyDate = false, onlyTime = false) {
  if (!date) return ''
  format = getFormat(date, format, onlyDate, onlyTime, false)
  return dayjsLocal(date).format(format)
}

export function formatDuration(totalSeconds, longForm = false) {
  if (
    totalSeconds === null ||
    totalSeconds === undefined ||
    totalSeconds === ''
  ) {
    return ''
  }
  const s = parseInt(totalSeconds, 10)
  if (isNaN(s)) return ''
  if (s === 0) return longForm ? '0 seconds' : '0s'

  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60

  if (longForm) {
    const parts = []
    if (h) parts.push(h === 1 ? '1 hour' : `${h} hours`)
    if (m) parts.push(m === 1 ? '1 minute' : `${m} minutes`)
    if (sec) parts.push(sec === 1 ? '1 second' : `${sec} seconds`)
    return parts.join(' ')
  }

  const parts = []
  if (h) parts.push(`${h}h`)
  if (m) parts.push(`${m}m`)
  if (sec) parts.push(`${sec}s`)
  return parts.join(' ')
}

export function getFormat(
  date,
  format,
  onlyDate = false,
  onlyTime = false,
  withDate = true,
) {
  if (!date && withDate) return ''
  let dateFormat =
    window.sysdefaults.date_format
      .replace('mm', 'MM')
      .replace('yyyy', 'YYYY')
      .replace('dd', 'DD') || 'YYYY-MM-DD'
  let timeFormat = window.sysdefaults.time_format || 'HH:mm:ss'
  format = format || 'ddd, MMM D, YYYY h:mm a'

  if (onlyDate) format = dateFormat
  if (onlyTime) format = timeFormat
  if (onlyTime && onlyDate) format = `${dateFormat} ${timeFormat}`

  if (withDate) {
    return dayjs(date).format(format)
  }
  return format
}

export function timeAgo(date) {
  return prettyDate(date)
}

function getBrowserTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function prettyDate(date, mini = false) {
  if (!date) return ''

  let systemTimezone = getConfig('systemTimezone')
  let localTimezone = getConfig('localTimezone') || getBrowserTimezone()

  if (typeof date == 'string') {
    date = dayjsLocal(date)
  }

  let nowDatetime = dayjs().tz(localTimezone || systemTimezone)
  let diff = nowDatetime.diff(date, 'seconds')

  let dayDiff = diff / 86400

  if (isNaN(dayDiff)) return ''

  if (mini) {
    // Return short format of time difference
    if (dayDiff < 0) {
      if (Math.abs(dayDiff) < 1) {
        if (Math.abs(diff) < 60) {
          return __('now')
        } else if (Math.abs(diff) < 3600) {
          return __('in {0} m', [Math.floor(Math.abs(diff) / 60)])
        } else if (Math.abs(diff) < 86400) {
          return __('in {0} h', [Math.floor(Math.abs(diff) / 3600)])
        }
      }
      if (Math.abs(dayDiff) >= 1 && Math.abs(dayDiff) < 1.5) {
        return __('tomorrow')
      } else if (Math.abs(dayDiff) < 7) {
        return __('in {0} d', [Math.floor(Math.abs(dayDiff))])
      } else if (Math.abs(dayDiff) < 31) {
        return __('in {0} w', [Math.floor(Math.abs(dayDiff) / 7)])
      } else if (Math.abs(dayDiff) < 365) {
        return __('in {0} M', [Math.floor(Math.abs(dayDiff) / 30)])
      } else {
        return __('in {0} y', [Math.floor(Math.abs(dayDiff) / 365)])
      }
    } else if (dayDiff >= 0 && dayDiff < 1) {
      if (diff < 60) {
        return __('now')
      } else if (diff < 3600) {
        return __('{0} m', [Math.floor(diff / 60)])
      } else if (diff < 86400) {
        return __('{0} h', [Math.floor(diff / 3600)])
      }
    } else {
      dayDiff = Math.floor(dayDiff)
      if (dayDiff < 7) {
        return __('{0} d', [dayDiff])
      } else if (dayDiff < 31) {
        return __('{0} w', [Math.floor(dayDiff / 7)])
      } else if (dayDiff < 365) {
        return __('{0} M', [Math.floor(dayDiff / 30)])
      } else {
        return __('{0} y', [Math.floor(dayDiff / 365)])
      }
    }
  } else {
    // Return long format of time difference
    if (dayDiff < 0) {
      if (Math.abs(dayDiff) < 1) {
        if (Math.abs(diff) < 60) {
          return __('just now')
        } else if (Math.abs(diff) < 120) {
          return __('in 1 minute')
        } else if (Math.abs(diff) < 3600) {
          return __('in {0} minutes', [Math.floor(Math.abs(diff) / 60)])
        } else if (Math.abs(diff) < 7200) {
          return __('in 1 hour')
        } else if (Math.abs(diff) < 86400) {
          return __('in {0} hours', [Math.floor(Math.abs(diff) / 3600)])
        }
      }
      if (Math.abs(dayDiff) >= 1 && Math.abs(dayDiff) < 1.5) {
        return __('tomorrow')
      } else if (Math.abs(dayDiff) < 7) {
        return __('in {0} days', [Math.floor(Math.abs(dayDiff))])
      } else if (Math.abs(dayDiff) < 31) {
        return __('in {0} weeks', [Math.floor(Math.abs(dayDiff) / 7)])
      } else if (Math.abs(dayDiff) < 365) {
        return __('in {0} months', [Math.floor(Math.abs(dayDiff) / 30)])
      } else if (Math.abs(dayDiff) < 730) {
        return __('in 1 year')
      } else {
        return __('in {0} years', [Math.floor(Math.abs(dayDiff) / 365)])
      }
    } else if (dayDiff >= 0 && dayDiff < 1) {
      if (diff < 60) {
        return __('just now')
      } else if (diff < 120) {
        return __('1 minute ago')
      } else if (diff < 3600) {
        return __('{0} minutes ago', [Math.floor(diff / 60)])
      } else if (diff < 7200) {
        return __('1 hour ago')
      } else if (diff < 86400) {
        return __('{0} hours ago', [Math.floor(diff / 3600)])
      }
    } else {
      dayDiff = Math.floor(dayDiff)
      if (dayDiff == 1) {
        return __('yesterday')
      } else if (dayDiff < 7) {
        return __('{0} days ago', [dayDiff])
      } else if (dayDiff < 14) {
        return __('1 week ago')
      } else if (dayDiff < 31) {
        return __('{0} weeks ago', [Math.floor(dayDiff / 7)])
      } else if (dayDiff < 62) {
        return __('1 month ago')
      } else if (dayDiff < 365) {
        return __('{0} months ago', [Math.floor(dayDiff / 30)])
      } else if (dayDiff < 730) {
        return __('1 year ago')
      } else {
        return __('{0} years ago', [Math.floor(dayDiff / 365)])
      }
    }
  }
}

export function taskStatusOptions(action, data) {
  let options = ['Backlog', 'Todo', 'In Progress', 'Done', 'Canceled']
  let statusMeta = getMeta('CRM Task')
    .getFields()
    ?.find((field) => field.fieldname == 'status')
  if (statusMeta) {
    options = statusMeta.options
      .map((option) => option.value)
      .filter((option) => option)
  }
  return options.map((status) => {
    return {
      icon: () => h(TaskStatusIcon, { status }),
      label: status,
      onClick: () => action && action(status, data),
    }
  })
}

export function taskPriorityOptions(action, data) {
  let options = ['Low', 'Medium', 'High']
  let priorityMeta = getMeta('CRM Task')
    .getFields()
    ?.find((field) => field.fieldname == 'priority')
  if (priorityMeta) {
    options = priorityMeta.options
      .map((option) => option.value)
      .filter((option) => option)
  }

  return options.map((priority) => {
    return {
      label: priority,
      icon: () => h(TaskPriorityIcon, { priority }),
      onClick: () => action && action(priority, data),
    }
  })
}

export function getSafeWebsiteUrl(rawUrl) {
  const allowedProtocols = new Set(['http:', 'https:'])

  if (!rawUrl) {
    return null
  }

  const trimmedUrl = rawUrl.trim()

  if (!trimmedUrl) {
    return null
  }

  const urlToParse = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmedUrl)
    ? trimmedUrl
    : `https://${trimmedUrl}`

  try {
    const parsedUrl = new URL(urlToParse)

    if (!allowedProtocols.has(parsedUrl.protocol)) {
      return null
    }

    return parsedUrl.href
  } catch {
    return null
  }
}

export function openWebsite(url) {
  const safeUrl = getSafeWebsiteUrl(url)

  if (!safeUrl) {
    toast.error(__('Invalid Website URL'))
    return false
  }

  window.open(safeUrl, '_blank', 'noopener')
  return true
}

export function website(url) {
  return (
    url && url.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '').replace(/\/$/, '')
  )
}

export function htmlToText(html) {
  const div = document.createElement('div')
  div.innerHTML = html
  return div.textContent || div.innerText || ''
}

export function isContentEmpty(html) {
  if (!html) return true
  // Media/embeds are content even without text, so they post fine.
  if (/<(img|video|iframe|table|hr)\b/i.test(html)) return false
  // .trim() also strips U+00A0 (nbsp), so whitespace-only content reads empty.
  return htmlToText(html).trim() === ''
}

export function startCase(str) {
  return str.charAt(0).toUpperCase() + str.slice(1)
}

export function validateEmail(email) {
  let regExp =
    /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/
  return regExp.test(email)
}

export function validatePhone(phone) {
  let value = String(phone).trim()
  return /^\+?[\d\s()-]+$/.test(value) && /\d/.test(value)
}

export const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iPod|iPhone|iPad/i.test(
    navigator.userAgentData?.platform || navigator.platform || '',
  )

export const submitShortcutLabel = isMac ? '⌘⏎' : 'Ctrl+⏎'

export function parseAssignees(assignees) {
  let { getUser } = usersStore()
  return assignees.map((user) => ({
    name: user,
    image: getUser(user).user_image,
    label: getUser(user).full_name,
  }))
}

/** An owner or modified_by cell in the older lists: the user's name, filtering on the ID. */
export function getUserCell(user) {
  return { name: user, label: usersStore().getUser(user).full_name }
}

async function getFormScript(row, obj) {
  const { name, script } = row
  if (isPageScriptSource(script) || !script.includes('setupForm(')) return {}
  if (isSiteScriptRow(row))
    warnOldFormat(name || script.slice(0, 40), 'setupForm')
  let scriptFn = new Function(script + '\nreturn setupForm')()
  let formScript = await scriptFn(withScriptToast(obj))
  return formScript || {}
}

function withScriptToast(obj) {
  return { ...obj, toast: scriptToast, createToast }
}

export async function setupCustomizations(scripts, obj) {
  if (!scripts) return []

  let statuses = []
  let actions = []
  if (Array.isArray(scripts)) {
    for (let s of scripts) {
      let _script = await getFormScript(s, obj)
      actions = actions.concat(_script?.actions || [])
      statuses = statuses.concat(_script?.statuses || [])
    }
  }
  return { statuses, actions }
}

/** Whether a List row's source is a setupList script; a class script runs through data/listScript.js. */
export function isSetupListScript(script) {
  return !isPageScriptSource(script) && /\bsetupList\b/.test(script)
}

async function getListScript(script, obj) {
  if (!isSetupListScript(script)) return {}
  let scriptFn = new Function(script + '\nreturn setupList')()
  let listScript = await scriptFn(withScriptToast(obj))
  return listScript || {}
}

export async function setupListCustomizations(data, obj = {}) {
  if (!data.list_script) return []

  let actions = []
  let bulkActions = []

  if (Array.isArray(data.list_script)) {
    for (let script of data.list_script) {
      let _script = await getListScript(script, obj)
      actions = actions.concat(_script?.actions || [])
      bulkActions = bulkActions.concat(getBulkActions(_script))
    }
  } else {
    let _script = await getListScript(data.list_script, obj)
    actions = _script?.actions || []
    bulkActions = getBulkActions(_script)
  }

  data.listActions = actions
  data.bulkActions = bulkActions
  return { actions, bulkActions }
}

// desk v2's name, or the old one
function getBulkActions(listScript) {
  return listScript?.bulkActions || listScript?.bulk_actions || []
}

export function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(showSuccessAlert)
  } else {
    let input = document.createElement('textarea')
    document.body.appendChild(input)
    input.value = text
    input.select()
    document.execCommand('copy')
    showSuccessAlert()
    document.body.removeChild(input)
  }
  function showSuccessAlert() {
    toast.success(__('Copied to Clipboard'))
  }
}

/**
 * Downloads a whitelisted method's file response with a POST, as a POST-only method
 * (like an export) cannot be a link. It fetches the file and saves it, so a page
 * navigation (a sheet's Back) cannot cancel it as it would a form post.
 */
export async function postDownload(method, params) {
  const response = await fetch(`/api/method/${method}`, {
    method: 'POST',
    headers: { 'X-Frappe-CSRF-Token': window.csrf_token },
    body: new URLSearchParams(params),
  })
  if (!response.ok) {
    toast.error(__('Could not download the file'))
    return
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = getAttachmentName(response.headers.get('Content-Disposition'))
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** The file name in a Content-Disposition header: `filename*` (UTF-8) first. */
export function getAttachmentName(disposition = '') {
  const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i)
  if (encoded) return decodeURIComponent(encoded[1])
  return disposition?.match(/filename="?([^";]+)"?/i)?.[1] || 'download'
}

export const colors = [
  'gray',
  'blue',
  'green',
  'red',
  'pink',
  'orange',
  'amber',
  'yellow',
  'cyan',
  'teal',
  'violet',
  'purple',
  'black',
]

export function parseColor(color) {
  let textColor = `!text-${color}-600`
  if (color == 'black') {
    textColor = '!text-ink-gray-9'
  } else if (['gray', 'green'].includes(color)) {
    textColor = `!text-${color}-700`
  }

  return textColor
}

export function isEmoji(str) {
  const emojiList = gemoji.map((emoji) => emoji.emoji)
  return emojiList.includes(str)
}

export function isTouchScreenDevice() {
  return 'ontouchstart' in document.documentElement
}

export function convertArrayToString(array) {
  return array.map((item) => item).join(',')
}

export function interpolateTemplate(template, doc) {
  if (!template) return ''
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => {
    const val = doc?.[key]
    return val !== undefined && val !== null ? val : ''
  })
}

// Re-export from extracted module so existing imports keep working
export {
  _eval,
  evaluateDependsOnValue,
  evaluateExpression,
} from '@/utils/expressions'

export function convertSize(size) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let unitIndex = 0
  while (size > 1024) {
    size /= 1024
    unitIndex++
  }
  return `${size?.toFixed(2)} ${units[unitIndex]}`
}

export function isImage(extension) {
  if (!extension) return false
  return ['png', 'jpg', 'jpeg', 'gif', 'svg', 'bmp', 'webp'].includes(
    extension.toLowerCase(),
  )
}

export function validateIsImageFile(file) {
  const extn = file.name.split('.').pop().toLowerCase()
  if (!isImage(extn)) {
    return __('Only image files are allowed')
  }
}

export function isNull(value) {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    cstr(value).trim() === ''
  )
}

export function cstr(s) {
  return s === null ? '' : s.toString()
}

export function getRandom(len = 4) {
  let text = ''
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

  Array.from({ length: len }).forEach(() => {
    text += possible.charAt(Math.floor(Math.random() * possible.length))
  })

  return text
}

export function runSequentially(functions) {
  return functions.reduce((promise, fn) => {
    return promise.then(() => fn())
  }, Promise.resolve())
}

export function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') {
    return obj
  }

  if (obj instanceof Date) {
    return new Date(obj.getTime())
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => deepClone(item))
  }

  if (typeof obj === 'object') {
    const cloned = {}
    for (const key in obj) {
      if (Object.hasOwn(obj, key)) {
        cloned[key] = deepClone(obj[key])
      }
    }
    return cloned
  }

  return obj
}

export function copy(obj) {
  if (!obj) return obj
  return JSON.parse(JSON.stringify(obj))
}

// The date range picker gives [start, end], older saved rows "start,end".
// Returns null unless both ends are set.
const getRangeBounds = (value) => {
  const bounds = Array.isArray(value) ? value : String(value ?? '').split(',')
  const [start, end] = bounds.map((v) => String(v ?? '').trim())
  return start && end ? [start, end] : null
}

export const convertToConditions = ({ conditions, fieldPrefix }) => {
  if (!conditions || conditions.length === 0) {
    return ''
  }

  const processCondition = (condition) => {
    if (typeof condition === 'string') {
      return condition.toLowerCase()
    }

    if (Array.isArray(condition)) {
      // Nested condition group
      if (Array.isArray(condition[0])) {
        const nestedStr = convertToConditions({
          conditions: condition,
          fieldPrefix,
        })
        return `(${nestedStr})`
      }

      // Simple condition: [fieldname, operator, value]
      const [field, operator, value] = condition
      const fieldAccess = fieldPrefix ? `${fieldPrefix}.${field}` : field

      const operatorMap = {
        equals: '==',
        '=': '==',
        '==': '==',
        '!=': '!=',
        'not equals': '!=',
        '<': '<',
        '<=': '<=',
        '>': '>',
        '>=': '>=',
        in: 'in',
        'not in': 'not in',
        like: 'like',
        'not like': 'not like',
        is: 'is',
        'is not': 'is not',
        between: 'between',
      }

      let op = operatorMap[operator.toLowerCase()] || operator

      if (
        (op === '==' || op === '!=') &&
        (String(value).toLowerCase() === 'yes' ||
          String(value).toLowerCase() === 'no')
      ) {
        let checkVal = String(value).toLowerCase() === 'yes'
        if (op === '!=') {
          checkVal = !checkVal
        }
        return checkVal ? fieldAccess : `not ${fieldAccess}`
      }

      if (op === 'is' && String(value).toLowerCase() === 'set') {
        return fieldAccess
      }
      if (
        (op === 'is' && String(value).toLowerCase() === 'not set') ||
        (op === 'is not' && String(value).toLowerCase() === 'set')
      ) {
        return `not ${fieldAccess}`
      }

      if (op === 'like') {
        return `(${fieldAccess} and "${value}" in ${fieldAccess})`
      }
      if (op === 'not like') {
        return `(${fieldAccess} and "${value}" not in ${fieldAccess})`
      }

      const range = op === 'between' && getRangeBounds(value)
      if (range) {
        const [start, end] = range
        // The server holds a date as text when it was just set and as a date
        // object when loaded, so compare its YYYY-MM-DD text
        return `(${fieldAccess} and "${start}" <= ("%s" % ${fieldAccess})[:10] <= "${end}")`
      }

      let valueStr

      if (op === 'in' || op === 'not in') {
        let items
        if (Array.isArray(value)) {
          items = value.map((v) => `"${String(v).trim()}"`)
        } else if (typeof value === 'string') {
          items = value.split(',').map((v) => `"${v.trim()}"`)
        } else {
          items = [`"${String(value).trim()}"`]
        }
        valueStr = `[${items.join(', ')}]`
        return `(${fieldAccess} and ${fieldAccess} ${op} ${valueStr})`
      }

      if (typeof value === 'string') {
        valueStr = `"${value.replace(/"/g, '\\"')}"`
      } else if (typeof value === 'number' || typeof value === 'boolean') {
        valueStr = String(value)
      } else if (value === null || value === undefined) {
        return op === '==' || op === 'is' ? `not ${fieldAccess}` : fieldAccess
      } else {
        valueStr = `"${String(value).replace(/"/g, '\\"')}"`
      }

      return `${fieldAccess} ${op} ${valueStr}`
    }

    return ''
  }

  const parts = conditions.map(processCondition)
  return parts.join(' ')
}

export function validateConditions(conditions) {
  if (!Array.isArray(conditions)) return false

  // Handle simple condition [field, operator, value]
  if (
    conditions.length === 3 &&
    typeof conditions[0] === 'string' &&
    typeof conditions[1] === 'string'
  ) {
    if (conditions[1].toLowerCase() === 'between') {
      return conditions[0] !== '' && getRangeBounds(conditions[2]) !== null
    }
    return conditions[0] !== '' && conditions[1] !== '' && conditions[2] !== ''
  }

  // Iterate through conditions and logical operators
  for (let i = 0; i < conditions.length; i++) {
    const item = conditions[i]

    // Skip logical operators (they will be validated by their position)
    if (item === 'and' || item === 'or') {
      // Ensure logical operators are not at start/end and not consecutive
      if (
        i === 0 ||
        i === conditions.length - 1 ||
        conditions[i - 1] === 'and' ||
        conditions[i - 1] === 'or'
      ) {
        return false
      }
      continue
    }

    // Handle nested conditions (arrays)
    if (Array.isArray(item)) {
      if (!validateConditions(item)) {
        return false
      }
    } else if (item !== undefined && item !== null) {
      return false
    }
  }

  return conditions.length > 0
}

// sameArrayContents: returns true if both arrays have exactly the same elements
// (including duplicate counts) irrespective of order.
// Non-arrays or arrays of different length return false.
export function sameArrayContents(a, b) {
  if (a === b) return true
  if (!Array.isArray(a) || !Array.isArray(b)) return false
  if (a.length !== b.length) return false
  if (a.length === 0) return true
  const counts = new Map()
  for (const v of a) {
    counts.set(v, (counts.get(v) || 0) + 1)
  }
  for (const v of b) {
    const c = counts.get(v)
    if (!c) return false
    if (c === 1) counts.delete(v)
    else counts.set(v, c - 1)
  }
  return counts.size === 0
}

// orderSensitiveEqual: returns true only if arrays are strictly equal index-wise
export function orderSensitiveEqual(a, b) {
  if (a === b) return true
  if (!Array.isArray(a) || !Array.isArray(b)) return false
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

/**
 * @param {Ref<boolean>} isConfirmingDelete - Ref to track confirmation state
 * @param {Function} onConfirmDelete - Callback when delete is confirmed
 * @param {string} label - Label for the delete option
 * @returns {Array} Array of option objects for use in dropdowns
 */
export function ConfirmDelete({
  isConfirmingDelete,
  onConfirmDelete,
  label = __('Delete'),
}) {
  return [
    {
      label,
      icon: 'lucide-trash-2',
      // preventDefault keeps the menu open so the confirm row can replace this one
      onClick: (event) => {
        event.preventDefault()
        isConfirmingDelete.value = true
      },
      condition: () => !isConfirmingDelete.value,
    },
    {
      label: __('Confirm {0}', [label]),
      icon: 'lucide-trash-2',
      theme: 'red',
      onClick: () => {
        onConfirmDelete()
        isConfirmingDelete.value = false
      },
      condition: () => isConfirmingDelete.value,
    },
  ]
}

export function getGridTemplateColumnsForTable(columns) {
  let columnsWidth = columns
    .map((col) => {
      let width = col.width || 1
      if (typeof width === 'number') {
        return width + 'fr'
      }
      return width
    })
    .join(' ')
  return columnsWidth + ' 22px'
}

export function clearCache() {
  ;[
    '_last_load',
    '_version_number',
    'metadata_version',
    'page_info',
    'last_visited',
  ].forEach((key) => localStorage.removeItem(key))

  for (let key in localStorage) {
    if (
      key.startsWith('_page:') ||
      key.startsWith('_doctype:') ||
      key.startsWith('preferred_breadcrumbs:')
    ) {
      localStorage.removeItem(key)
    }
  }
}

export function isTranslatable(doctype) {
  let translatedDoctypes = window.translated_doctypes || []
  return translatedDoctypes.includes(doctype)
}

export function sanitizeHTML(html = '', options = {}) {
  if (typeof html !== 'string') return html
  return DOMPurify.sanitize(html, options)
}

export function sanitizeText(text = '') {
  if (typeof text !== 'string') return text
  return text.replace(/\p{Cf}/gu, '')
}
