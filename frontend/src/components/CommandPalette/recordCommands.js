import { call, toast } from 'frappe-ui'
import { nextTick } from 'vue'
import { copyToClipboard } from '@/utils'
import { usersStore } from '@/stores/users'
import { showActivitiesTab } from '@/utils/activitiesTab'
import { composerTab } from '@/utils/formTabs'
import { getFullName, personIcon } from './peopleCommands'

export function recordCommands(context) {
  return [
    assignCommand(context),
    ...assignToMeCommand(context),
    commentCommand(context),
    ...templateCommand(context),
    ...createCommands(context),
    attachCommand(context),
    tabCommand(context),
    ...tabFlatCommands(context),
    ...copyCommands(context),
  ]
}

function id(context, suffix) {
  return `${context.group.toLowerCase()}-${suffix}`
}

/**
 * Assign to: the CRM's people, the assigned ones checked; a pick adds or
 * removes one. `assignee` lets another row (a person's "Assign this deal")
 * do the same for one person on this record.
 */
export function assignCommand(context) {
  return {
    id: id(context, 'assign'),
    title: 'Assign to',
    group: context.group,
    icon: 'user-plus',
    keywords: 'assignee owner delegate',
    placeholder: 'Search people',
    children: async () => assigneeChildren(context),
    assignee: {
      doctype: context.doctype,
      isAssigned: (user) => isAssigned(context, user),
      toggle: (user) => toggleAssignee(context, user),
    },
  }
}

function assigneeChildren(context) {
  const { users } = usersStore()
  // the name, the role in gray and the avatar; the email still finds them
  return (users.data?.crmUsers || []).map((user) => ({
    id: `assign-${user.name}`,
    title: getFullName(user) || user.email,
    translate: false,
    icon: personIcon(user),
    value: user.role && __(user.role),
    aliases: [user.email],
    checked: isAssigned(context, user.name),
    perform: () => toggleAssignee(context, user.name),
  }))
}

export function assignToMeCommand(context) {
  const { getUser } = usersStore()
  const me = getUser('')
  if (!me?.name || isAssigned(context, me.name)) return []
  return [
    {
      id: id(context, 'assign-me'),
      title: 'Assign to me',
      group: context.group,
      icon: 'user-check',
      keywords: 'assign myself mine',
      perform: () => toggleAssignee(context, me.name),
    },
  ]
}

function isAssigned(context, user) {
  return Boolean(context.assignees.data?.some((a) => a.name === user))
}

// `onAssigneesChanged(user, assigned)` tells a caller that shows no assignees, as the palette
async function toggleAssignee(context, user) {
  const assigned = isAssigned(context, user)
  try {
    await (assigned ? removeAssignee : addAssignee)(context, user)
    context.assignees.reload()
    context.onAssigneesChanged?.(user, !assigned)
  } catch (error) {
    toast.error(error?.messages?.[0] || __('Unable to update assignment'))
  }
}

function addAssignee(context, user) {
  return call('frappe.desk.form.assign_to.add', {
    doctype: context.doctype,
    name: context.docname,
    assign_to: [user],
  })
}

function removeAssignee(context, user) {
  return call('crm.api.record.remove_assignees', {
    doctype: context.doctype,
    name: context.docname,
    assignees: [user],
  })
}

function commentCommand(context) {
  return {
    id: id(context, 'comment'),
    title: 'Add comment',
    group: context.group,
    icon: 'message-square',
    keywords: 'note remark discuss',
    perform: () => openCommentBox(context),
  }
}

// on Comments, else on a tab whose composer takes comments too
async function openCommentBox(context) {
  const tabs = context.tabs.value || []
  const tab =
    composerTab(tabs, 'comments') === 'comments'
      ? 'comments'
      : composerTab(tabs, context.activeTab.value)
  if (!tab) return
  const shown = await showActivitiesTab(
    context.activities,
    context.activeTab,
    tab,
  )
  shown?.emailBox?.openCommentBox()
}

function templateCommand(context) {
  if (!context.hasEmail()) return []
  return [
    {
      id: id(context, 'email-template'),
      title: 'Insert email template',
      group: context.group,
      icon: 'notepad-text',
      keywords: 'saved reply canned response',
      perform: () => openEmailTemplates(context),
    },
  ]
}

async function openEmailTemplates(context) {
  await context.openEmailBox()
  await nextTick()
  context.activities()?.emailBox?.editor?.openTemplateSelector?.()
}

function createCommands(context) {
  return [
    ['task', 'Create task', 'circle-check-big', (m) => m.showTask()],
    ['note', 'Create note', 'notebook-pen', (m) => m.showNote()],
    ['call-log', 'Log a call', 'phone', (m) => m.createCallLog()],
  ].map(([key, title, icon, run]) => ({
    id: id(context, key),
    title,
    group: context.group,
    icon,
    keywords: `new add ${key} on this ${context.group}`,
    perform: () => withModals(context, run),
  }))
}

function withModals(context, run) {
  const modals = context.activities()?.modalRef
  if (modals) run(modals)
}

function attachCommand(context) {
  return {
    id: id(context, 'attach'),
    title: 'Attach a file',
    group: context.group,
    icon: 'paperclip',
    keywords: 'upload document image',
    perform: context.openFileUploader,
  }
}

export function tabCommand(context) {
  return {
    id: id(context, 'tabs'),
    title: 'Go to tab',
    group: context.group,
    icon: 'panels-top-left',
    keywords: 'switch section view',
    children: async () => tabChildren(context, false),
  }
}

// Flat rows so "emails" jumps straight to the tab without drilling in.
export function tabFlatCommands(context) {
  return tabChildren(context, true)
}

function tabChildren(context, flat) {
  return (context.tabs.value || []).map((tab) => ({
    id: `${id(context, 'tab')}-${tab.name}${flat ? '-flat' : ''}`,
    title: flat ? __('Go to {0}', [tab.label]) : tab.label,
    translate: false,
    group: flat ? context.group : undefined,
    icon: tab.iconLeft,
    hideWhenEmpty: flat,
    keywords: tab.name,
    perform: () => context.changeTabTo(tab.value),
  }))
}

function copyCommands(context) {
  return [
    {
      id: id(context, 'copy-id'),
      title: 'Copy ID',
      group: context.group,
      icon: 'hash',
      keywords: 'clipboard name reference',
      perform: () => copyToClipboard(context.docname),
    },
    {
      id: id(context, 'copy-link'),
      title: 'Copy link',
      group: context.group,
      icon: 'link',
      keywords: 'clipboard url share',
      perform: () => copyToClipboard(window.location.href),
    },
  ]
}
