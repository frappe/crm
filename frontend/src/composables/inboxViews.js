import { useGenericViewMenu } from '@/composables/genericViewMenu'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { viewsStore } from '@/stores/views'
import {
  INBOX_VIEW_DOCTYPE,
  getInboxViewQuery,
  getStoredViewFilters,
  getViewIcon,
  isViewModified,
} from '@/utils/inbox'
import { computed, reactive } from 'vue'
import { useRoute, useRouter } from 'vue-router'

// a short team is listed in the menu; a longer one in a submenu, so the menu fits
const MENU_TEAMMATES = 8

/**
 * The Inbox's view switcher, as the view crumb's menu (ViewBreadcrumbs) takes
 * it: the scopes, the saved views (CRM View Settings rows of CRM Inbox Item)
 * and Create View; each view's ⋯ has a Leads view's actions (useGenericViewMenu).
 */
export function useInboxViews({ filters, toRoute }) {
  const route = useRoute()
  const router = useRouter()
  const store = viewsStore()
  const users = usersStore()
  const { user: sessionUser } = sessionStore()

  const openView = computed(() => {
    const view = route.query.view && store.getView(route.query.view)
    return view?.dt === INBOX_VIEW_DOCTYPE ? view : null
  })
  const isModified = computed(() =>
    isViewModified(filters.value, openView.value),
  )

  const { menu, viewModal, modalOptions, createView } = useGenericViewMenu({
    doctype: INBOX_VIEW_DOCTYPE,
    viewType: 'list',
    viewName: () => route.query.view,
    view: {
      savedView: openView,
      isModified,
      // a new view stores the list's filters, not its folder
      getViewPayload: () => ({
        dt: INBOX_VIEW_DOCTYPE,
        view_type: 'list',
        filters: getStoredViewFilters(filters.value),
      }),
    },
    allowedViews: computed(() => ['list']),
  })

  const go = (query) => router.replace(toRoute({ item: '', ...query }))

  const scopeLabel = computed(() => {
    const { scope, user } = filters.value
    if (scope === 'user') return users.getUser(user).full_name || __('Teammate')
    return {
      me: __('Assigned to me'),
      unassigned: __('Unassigned'),
      all: __('Everyone I can see'),
    }[scope]
  })

  const savedViews = computed(() =>
    (store.views.data || []).filter(
      (view) => view.dt === INBOX_VIEW_DOCTYPE && !view.is_standard,
    ),
  )
  const defaultView = computed(() => store.getDefaultView('Inbox'))
  const isStandardDefault = computed(
    () => !defaultView.value || Boolean(defaultView.value.is_standard),
  )

  // a scope leaves the open view and keeps the channel and Unread only; its icon
  // lines its text up with the saved views
  function scopeOption(label, scope, { user = null, icon } = {}) {
    const { scope: current, user: currentUser } = filters.value
    return {
      label,
      icon,
      selected: !openView.value && scope === current && user === currentUser,
      onClick: () =>
        go({ view: null, scope: scope === 'me' ? '' : scope, user }),
    }
  }

  // Assigned to me has a ⋯ only to become the default again
  const scopeGroup = computed(() => ({
    group: '',
    hideLabel: true,
    options: [
      {
        ...scopeOption(__('Assigned to me'), 'me', { icon: 'lucide-user' }),
        ...(isStandardDefault.value ? {} : { name: 'list' }),
        isDefault: isStandardDefault.value,
      },
      scopeOption(__('Unassigned'), 'unassigned', { icon: 'lucide-user-x' }),
      scopeOption(__('Everyone I can see'), 'all', { icon: 'lucide-eye' }),
    ],
  }))

  const teammatesGroup = computed(() => {
    const options = (users.crmUsers || [])
      .filter((user) => user.name !== sessionUser && user.enabled !== 0)
      .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''))
      .map((user) =>
        scopeOption(user.full_name, 'user', {
          user: user.name,
          icon: 'lucide-user-round',
        }),
      )
    if (!options.length) return null
    const label = __('Teammates')
    if (options.length <= MENU_TEAMMATES) return { group: label, options }
    return {
      group: label,
      hideLabel: true,
      options: [{ label, icon: 'lucide-users', submenu: options }],
    }
  })

  function savedOption(view) {
    return {
      name: view.name,
      label: __(view.label),
      icon: getViewIcon(view),
      selected: view.name == route.query.view,
      isDefault: Boolean(view.is_default),
      onClick: () => go(getInboxViewQuery(view)),
    }
  }

  const savedGroups = computed(() =>
    [
      [__('Saved Views'), (view) => !view.pinned && !view.public],
      [__('Public Views'), (view) => view.public],
      [__('Pinned Views'), (view) => view.pinned],
    ]
      .map(([group, test]) => ({
        group,
        options: savedViews.value.filter(test).map(savedOption),
      }))
      .filter((group) => group.options.length),
  )

  const viewsDropdownOptions = computed(() =>
    [
      scopeGroup.value,
      teammatesGroup.value,
      ...savedGroups.value,
      {
        group: __('Actions'),
        hideLabel: true,
        options: [
          {
            label: __('Create View'),
            icon: 'lucide-plus',
            onClick: createView,
          },
        ],
      },
    ].filter(Boolean),
  )

  const currentView = computed(() =>
    openView.value
      ? {
          name: openView.value.name,
          label: openView.value.label,
          icon: getViewIcon(openView.value),
        }
      : { label: scopeLabel.value },
  )

  // the standard view (Assigned to me) offers only Set As Default
  function viewActions(item, close) {
    const actions = menu.viewActions(item, close)
    if (item.name !== 'list') return actions
    const setDefault = actions[0].options.filter(
      (option) => option.label === __('Set As Default'),
    )
    return [{ ...actions[0], options: setDefault }]
  }

  const controls = reactive({
    viewsDropdownOptions,
    currentView,
    viewActions,
    modified: isModified,
  })

  return { controls, openView, viewModal, modalOptions }
}
