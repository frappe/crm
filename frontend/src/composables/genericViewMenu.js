import Icon from '@/components/Icon.vue'
import CheckIcon from '@/components/Icons/CheckIcon.vue'
import DuplicateIcon from '@/components/Icons/DuplicateIcon.vue'
import EditIcon from '@/components/Icons/EditIcon.vue'
import GroupByIcon from '@/components/Icons/GroupByIcon.vue'
import KanbanIcon from '@/components/Icons/KanbanIcon.vue'
import ListIcon from '@/components/Icons/ListIcon.vue'
import PinIcon from '@/components/Icons/PinIcon.vue'
import UnpinIcon from '@/components/Icons/UnpinIcon.vue'
import { getDefaultViewType } from '@/pageFiles/views'
import { globalStore } from '@/stores/global'
import { usersStore } from '@/stores/users'
import { viewsStore } from '@/stores/views'
import { isEmoji } from '@/utils'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { INBOX_VIEW_DOCTYPE, getInboxViewRoute } from '@/utils/inbox'
import { call } from 'frappe-ui'
import { computed, h, markRaw, reactive, toValue } from 'vue'
import { useRouter } from 'vue-router'

const VIEW_TYPES = {
  list: { label: 'List', icon: markRaw(ListIcon) },
  group_by: { label: 'Group By', icon: markRaw(GroupByIcon) },
  kanban: { label: 'Kanban', icon: markRaw(KanbanIcon) },
  cards: {
    label: 'Cards',
    icon: () => h(Icon, { icon: 'lucide-layout-grid', class: 'h-4 w-4' }),
  },
}

/**
 * The view crumb's dropdown for a generic doctype: the view types, the saved
 * views, and each view's acts, which call the crm.api.lists view methods.
 * `viewName`, the open view, may be a getter (the sidebar's menus follow the route).
 */
export function useGenericViewMenu({
  doctype,
  viewType,
  viewName,
  view,
  allowedViews,
}) {
  const router = useRouter()
  const { isManager } = usersStore()
  const { $dialog } = globalStore()
  const store = viewsStore()
  const viewModal = reactive({ show: false, view: {} })

  const savedViews = computed(() =>
    (store.views.data || []).filter((v) => v.dt === doctype && !v.is_standard),
  )

  const currentView = computed(() => {
    const saved = toValue(viewName) ? view.savedView.value : null
    const type = VIEW_TYPES[viewType]
    return {
      name: saved?.name || viewType,
      label: __(saved?.label || type.label),
      icon: saved?.icon || type.icon,
    }
  })

  const viewsDropdownOptions = computed(() => [
    {
      group: __('Standard Views'),
      hideLabel: true,
      options: standardOptions(),
    },
    ...savedGroups(),
    {
      group: __('Actions'),
      hideLabel: true,
      options: [
        { label: __('Create View'), icon: 'lucide-plus', onClick: createView },
      ],
    },
  ])

  function standardOptions() {
    return allowedViews.value.map((type) => ({
      name: type,
      label: __(VIEW_TYPES[type].label),
      icon: VIEW_TYPES[type].icon,
      selected: !toValue(viewName) && type === viewType,
      isDefault: isDefault(store.getView(null, type, doctype), type),
      onClick: () => open(type),
    }))
  }

  function savedGroups() {
    const option = (v) => ({
      name: v.name,
      label: __(v.label),
      icon: getIcon(v),
      selected: v.name == toValue(viewName),
      isDefault: isDefault(v),
      onClick: () => open(v.type || 'list', v.name),
    })
    const groups = [
      [__('Saved Views'), (v) => !v.pinned && !v.public],
      [__('Public Views'), (v) => v.public],
      [__('Pinned Views'), (v) => v.pinned],
    ]
    return groups
      .map(([group, test]) => ({
        group,
        options: savedViews.value.filter(test).map(option),
      }))
      .filter((group) => group.options.length)
  }

  // with no default of the user's, the doctype's own (views.json), else List
  function isDefault(v, type) {
    const doctypeDefault = store.getDoctypeDefaultView(doctype)
    if (v?.is_default) return true
    return (
      type === getDefaultViewType(doctype) &&
      !doctypeDefault &&
      !standardDefault()
    )
  }

  function standardDefault() {
    return allowedViews.value.some(
      (type) => store.getView(null, type, doctype)?.is_default,
    )
  }

  function open(type, name) {
    // the Inbox's views open the Inbox page, not a list of its items
    if (doctype === INBOX_VIEW_DOCTYPE)
      return router.push(getInboxViewRoute(name && store.getView(name)))
    router.push(getDoctypeRoute(doctype, null, { viewType: type, view: name }))
  }

  function viewActions(item, close) {
    const saved =
      typeof item.name === 'string' && VIEW_TYPES[item.name]
        ? store.getView(null, item.name, doctype) || {
            type: item.name,
            dt: doctype,
            label: item.label,
          }
        : store.getView(item.name)
    const isStandard = !saved?.name || saved.is_standard
    const act = (label, icon, onClick) => ({ label: __(label), icon, onClick })
    const options = [
      act(
        'Duplicate',
        () => h(DuplicateIcon, { class: 'h-4 w-4' }),
        () => {
          close()
          openModal(
            { ...saved, label: __('{0} (New)', [saved.label]) },
            'duplicate',
          )
        },
      ),
    ]
    if (!item.isDefault) {
      options.unshift(
        act(
          'Set As Default',
          () => h(CheckIcon, { class: 'h-4 w-4' }),
          () => {
            close()
            run('set_default_view', {
              name: isStandard ? null : saved.name,
              view_type: saved.type,
              doctype,
            })
          },
        ),
      )
    }
    if (isStandard || (saved.public && !isManager()))
      return [{ group: __('Actions'), hideLabel: true, options }]

    options.push(
      act(
        'Edit',
        () => h(EditIcon, { class: 'h-4 w-4' }),
        () => {
          close()
          openModal({ ...saved }, 'edit')
        },
      ),
    )
    if (!saved.public) {
      const PinOrUnpin = saved.pinned ? UnpinIcon : PinIcon
      options.push(
        act(
          saved.pinned ? 'Unpin View' : 'Pin View',
          () => h(PinOrUnpin, { class: 'h-4 w-4' }),
          () =>
            run('save_view', {
              doctype,
              name: saved.name,
              is_pinned: !saved.pinned,
            }),
        ),
      )
    }
    if (isManager()) {
      options.push(
        act(
          saved.public ? 'Make Private' : 'Make Public',
          saved.public ? 'lucide-lock' : 'lucide-unlock',
          // a view made public or private is unpinned
          () =>
            run('save_view', {
              doctype,
              name: saved.name,
              is_public: !saved.public,
              is_pinned: false,
            }),
        ),
      )
    }
    return [
      { group: __('Actions'), hideLabel: true, options },
      {
        group: __('Delete View'),
        hideLabel: true,
        options: [act('Delete', 'lucide-trash-2', () => confirmDelete(saved))],
      },
    ]
  }

  /** A saved view's acts, as its row in the dropdown offers them. */
  function savedViewActions(name, close) {
    return viewActions(
      { name, isDefault: isDefault(store.getView(name)) },
      close,
    )
  }

  async function run(method, args) {
    await call(`crm.api.lists.${method}`, args)
    await store.reload()
  }

  function confirmDelete(saved) {
    $dialog({
      title: __('Delete View'),
      message: __('Are you sure you want to delete "{0}" view?', [saved.label]),
      variant: 'danger',
      actions: [
        {
          label: __('Delete'),
          variant: 'solid',
          theme: 'red',
          onClick: async ({ close }) => {
            close()
            await run('delete_view', { name: saved.name })
            if (saved.name == toValue(viewName)) open('list')
          },
        },
      ],
    })
  }

  function createView() {
    openModal(
      { ...view.getViewPayload(), name: '', label: '', icon: '' },
      'create',
    )
  }

  function openModal(values, mode) {
    viewModal.view = { ...values, mode }
    viewModal.show = true
  }

  const modalOptions = {
    afterCreate: async (created) => {
      await store.reload()
      open(created.type || 'list', created.name)
    },
    afterUpdate: () => store.reload(),
  }

  const menu = reactive({
    viewsDropdownOptions,
    currentView,
    viewActions,
    savedViewActions,
    modified: view.isModified,
  })

  return { menu, viewModal, modalOptions, createView }
}

/**
 * The crumb of a list view a record was opened from, labelled as the list's
 * own crumb is; null for a view of another doctype or one the user cannot see.
 */
export function getViewCrumb(doctype, { viewType, view }) {
  const saved = view ? viewsStore().getView(view) : null
  if ((view && saved?.dt !== doctype) || !VIEW_TYPES[viewType]) return null
  return {
    label: __(saved?.label || VIEW_TYPES[viewType].label),
    icon: saved ? getIcon(saved) : VIEW_TYPES[viewType].icon,
    route: getDoctypeRoute(doctype, null, { viewType, view }),
  }
}

function getIcon(v) {
  if (isEmoji(v.icon)) return () => h('div', v.icon)
  if (v.icon) return () => h(Icon, { icon: v.icon, class: 'h-4 w-4' })
  return VIEW_TYPES[v.type || 'list'].icon
}
