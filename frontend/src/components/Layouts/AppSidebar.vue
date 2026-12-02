<template>
  <!-- The notifications panel is absolutely positioned at `left: 100%`, so it
       needs a positioning context that is not the Sidebar itself (Sidebar sets
       overflow-x-hidden, which would clip the panel away).

       It also paints the sidebar surface: Sidebar's own `bg-surface-sidebar` is
       transparent in dark mode, and nothing behind it sets a background, so the
       column falls through to the white page canvas. The token cannot be
       overridden on the Sidebar element itself — `bg-surface-sidebar` is emitted
       after `bg-surface-gray-1` in the utilities layer and would win. -->
  <div class="relative flex h-full bg-surface-gray-1">
    <Sidebar
      v-model:collapsed="isSidebarCollapsed"
      :collapsible="!mobile"
      :width="mobile ? '260px' : undefined"
      class="border-r border-outline-gray-1"
    >
      <div class="flex h-full flex-col p-2">
        <UserDropdown :isCollapsed="isCollapsed" />

        <!-- overflow-y-auto forces overflow-x to clip too, which would slice the
             active row's shadow. Widen the scroll box to the sidebar edges and
             pad the content back in so the shadow has room. -->
        <div class="-mx-2 mt-2 flex flex-1 flex-col gap-1 overflow-y-auto px-2">
          <SidebarItem :label="__('Search')" @click="onSearchClick">
            <template #prefix>
              <LucideSearch class="size-4 text-ink-gray-7" />
            </template>
            <span class="flex-1 truncate text-sm leading-tighter">
              {{ __('Search') }}
            </span>
            <KeyboardShortcut v-if="!mobile" class="mr-2" meta bg>
              K
            </KeyboardShortcut>
          </SidebarItem>

          <SidebarItem
            v-if="!mobile"
            :label="__('Dashboard')"
            :route="{ name: 'Dashboard' }"
            :active="activeItem === 'Dashboard'"
            @click="selectItem($event, 'Dashboard')"
          >
            <template #prefix>
              <Icon
                :icon="LucideLayoutDashboard"
                class="size-4 text-ink-gray-7"
              />
            </template>
            <Tooltip
              :text="__('Dashboard')"
              side="right"
              :hoverDelay="1500"
              :disabled="isCollapsed"
            >
              <span class="truncate text-sm">{{ __('Dashboard') }}</span>
            </Tooltip>
          </SidebarItem>

          <SidebarItem
            id="notifications-btn"
            :label="__('Notifications')"
            :route="mobile ? { name: 'Notifications' } : undefined"
            :active="mobile && activeItem === 'Notifications'"
            @click="onNotificationsClick"
          >
            <template #prefix>
              <span class="relative grid size-4 place-items-center">
                <NotificationsIcon class="size-4 text-ink-gray-7" />
                <span
                  v-if="isCollapsed && unreadNotificationsCount"
                  class="absolute -right-1 -top-1 size-1.5 rounded-full bg-surface-gray-9 ring-1 ring-[var(--surface-gray-1)]"
                />
              </span>
            </template>
            <!-- Not in #suffix: that slot sits outside the button, so a click on
                 the count would not toggle the panel. -->
            <span class="flex-1 truncate text-sm leading-tighter">
              {{ __('Notifications') }}
            </span>
            <Badge
              v-if="unreadNotificationsCount"
              class="mr-2"
              :label="unreadNotificationsCount"
              variant="subtle"
            />
          </SidebarItem>

          <!-- Grouped Collapsible Sections: Data, Outreach, Sales Pipeline -->
          <div
            v-for="section in groupedSections"
            :key="section.name"
            class="flex flex-col"
          >
            <SidebarLabel
              divider
              class="mb-1 mt-4 select-none"
              :class="!isCollapsed && 'cursor-pointer'"
              @click="toggleSection(section.name)"
            >
              <span class="flex items-center gap-1.5">
                <span
                  class="lucide-chevron-down -ml-0.5 size-4 shrink-0 text-ink-gray-9 transition-transform duration-300 ease-in-out"
                  :class="{ 'rotate-180': isSectionOpened(section.name) }"
                  aria-hidden="true"
                />
                <span class="truncate">{{ __(section.name) }}</span>
              </span>
            </SidebarLabel>
            <transition
              enter-active-class="duration-300 ease-in"
              leave-active-class="duration-300 ease-[cubic-bezier(0, 1, 0.5, 1)]"
              enter-to-class="max-h-[300px] overflow-hidden"
              leave-from-class="max-h-[300px] overflow-hidden"
              enter-from-class="max-h-0 overflow-hidden"
              leave-to-class="max-h-0 overflow-hidden"
            >
              <nav
                v-show="isSectionOpened(section.name)"
                class="flex flex-col gap-1"
              >
                <template v-for="link in section.views" :key="link.key">
                  <!-- Submenu Item (e.g. Calling with Dial Pad & Call Logs) -->
                  <template v-if="link.children">
                    <SidebarItem
                      :label="__(link.label)"
                      class="cursor-pointer select-none"
                      @click="toggleCallingSubmenu"
                    >
                      <template #prefix>
                        <Icon
                          :icon="link.icon"
                          class="size-4 text-ink-gray-7"
                        />
                      </template>
                      <span class="flex-1 truncate text-sm leading-tighter">
                        {{ __(link.label) }}
                      </span>
                      <template #suffix>
                        <span
                          v-if="!isCollapsed"
                          class="lucide-chevron-down mr-1 size-3.5 shrink-0 text-ink-gray-6 transition-transform duration-200"
                          :class="{ 'rotate-180': isCallingOpened }"
                          aria-hidden="true"
                        />
                      </template>
                    </SidebarItem>
                    <!-- Submenu Children: Dial Pad and Call Logs -->
                    <transition
                      enter-active-class="duration-200 ease-in"
                      leave-active-class="duration-200 ease-out"
                      enter-to-class="max-h-[150px] opacity-100"
                      leave-from-class="max-h-[150px] opacity-100"
                      enter-from-class="max-h-0 opacity-0 overflow-hidden"
                      leave-to-class="max-h-0 opacity-0 overflow-hidden"
                    >
                      <div
                        v-show="isCallingOpened || isCollapsed"
                        class="flex flex-col gap-1 overflow-hidden"
                        :class="!isCollapsed && 'pl-3'"
                      >
                        <SidebarItem
                          v-for="sublink in link.children"
                          :key="sublink.key"
                          :route="sublink.to"
                          :label="__(sublink.label)"
                          :active="activeItem === sublink.key"
                          @click="selectItem($event, sublink.key)"
                        >
                          <template #prefix>
                            <Icon
                              :icon="sublink.icon"
                              class="size-4 text-ink-gray-7"
                            />
                          </template>
                          <Tooltip
                            :text="__(sublink.label)"
                            side="right"
                            :hoverDelay="1500"
                            :disabled="isCollapsed"
                          >
                            <span class="truncate text-sm">{{
                              __(sublink.label)
                            }}</span>
                          </Tooltip>
                        </SidebarItem>
                      </div>
                    </transition>
                  </template>
                  <!-- Normal Sidebar Item -->
                  <template v-else>
                    <SidebarItem
                      :route="link.to"
                      :label="__(link.label)"
                      :active="activeItem === link.key"
                      @click="selectItem($event, link.key)"
                    >
                      <template #prefix>
                        <Icon
                          :icon="link.icon"
                          class="size-4 text-ink-gray-7"
                        />
                      </template>
                      <Tooltip
                        :text="__(link.label)"
                        side="right"
                        :hoverDelay="1500"
                        :disabled="isCollapsed"
                      >
                        <span class="truncate text-sm">{{
                          __(link.label)
                        }}</span>
                      </Tooltip>
                    </SidebarItem>
                  </template>
                </template>
              </nav>
            </transition>
          </div>

          <!-- Custom / Public / Pinned Views -->
          <CollapsibleSection
            v-for="section in customViews"
            :key="section.name"
            :label="section.name"
            :hideLabel="section.hideLabel"
            :opened="section.opened"
          >
            <template #header="{ opened, hide, toggle }">
              <SidebarLabel
                v-if="!hide"
                divider
                class="mb-1 mt-4 select-none"
                :class="!isCollapsed && 'cursor-pointer'"
                @click="toggle()"
              >
                <span class="flex items-center gap-1.5">
                  <span
                    class="lucide-chevron-down -ml-0.5 size-4 shrink-0 text-ink-gray-9 transition-transform duration-300 ease-in-out"
                    :class="{ 'rotate-180': opened }"
                    aria-hidden="true"
                  />
                  <span class="truncate">{{ __(section.name) }}</span>
                </span>
              </SidebarLabel>
            </template>
            <nav class="flex flex-col gap-1">
              <SidebarItem
                v-for="link in section.views"
                :key="link.key"
                :route="link.to"
                :label="__(link.label)"
                :active="activeItem === link.key"
                @click="selectItem($event, link.key)"
              >
                <template #prefix>
                  <Icon :icon="link.icon" class="size-4 text-ink-gray-7" />
                </template>
                <Tooltip
                  :text="__(link.label)"
                  side="right"
                  :hoverDelay="1500"
                  :disabled="isCollapsed"
                >
                  <span class="truncate text-sm">{{ __(link.label) }}</span>
                </Tooltip>
              </SidebarItem>
            </nav>
          </CollapsibleSection>
        </div>

        <div v-if="!mobile" class="mt-auto flex flex-col gap-1 pt-2">
          <div class="mb-1 flex flex-col gap-2">
            <SignupBanner
              v-if="isDemoSite"
              :isSidebarCollapsed="isCollapsed"
              :afterSignup="() => capture('signup_from_demo_site')"
            />
            <TrialBanner
              v-if="isFCSite"
              :isSidebarCollapsed="isCollapsed"
              :afterUpgrade="() => capture('upgrade_plan_from_trial_banner')"
            />
            <GettingStartedBanner
              v-if="!isOnboardingStepsCompleted"
              :isSidebarCollapsed="isCollapsed"
            />
          </div>
          <SidebarItem
            v-if="isManager() && isDemoDataCreated"
            :label="__('Clear Demo Data')"
            class="!text-ink-red-5 hover:!bg-surface-red-2"
            @click="() => clearDemoData()"
          >
            <template #prefix>
              <BrushCleaningIcon class="size-4" />
            </template>
          </SidebarItem>
          <SidebarItem
            v-if="isOnboardingStepsCompleted"
            :label="__('Help')"
            @click="toggleHelpModal"
          >
            <template #prefix>
              <HelpIcon class="size-4 text-ink-gray-7" />
            </template>
          </SidebarItem>
          <SidebarItem
            :label="isCollapsed ? __('Expand') : __('Collapse')"
            @click="isSidebarCollapsed = !isSidebarCollapsed"
          >
            <template #prefix>
              <CollapseSidebar
                class="size-4 text-ink-gray-7 duration-300 ease-in-out"
                :class="{ '[transform:rotateY(180deg)]': isCollapsed }"
              />
            </template>
          </SidebarItem>
        </div>
      </div>
    </Sidebar>
    <Notifications v-if="!mobile" :isSidebarCollapsed="isSidebarCollapsed" />
  </div>

  <template v-if="!mobile">
    <Settings />
    <HelpModal
      v-if="showHelpModal"
      v-model="showHelpModal"
      v-model:articles="articles"
      :logo="CRMLogo"
      :afterSkip="(step) => capture('onboarding_step_skipped_' + step)"
      :afterSkipAll="() => capture('onboarding_steps_skipped')"
      :afterReset="(step) => capture('onboarding_step_reset_' + step)"
      :afterResetAll="() => capture('onboarding_steps_reset')"
      docsLink="https://docs.frappe.io/crm"
    />
    <IntermediateStepModal
      v-model="showIntermediateModal"
      :currentStep="currentStep"
    />
  </template>
</template>

<script setup>
import BrushCleaningIcon from '~icons/lucide/brush-cleaning'
import CRMLogo from '@/components/Icons/CRMLogo.vue'
import InviteIcon from '@/components/Icons/InviteIcon.vue'
import ConvertIcon from '@/components/Icons/ConvertIcon.vue'
import EmailIcon from '@/components/Icons/EmailIcon.vue'
import CollapsibleSection from '@/components/CollapsibleSection.vue'
import Icon from '@/components/Icon.vue'
import PinIcon from '@/components/Icons/PinIcon.vue'
import UserDropdown from '@/components/UserDropdown.vue'
import { getNavigationItems } from '@/utils/navigation'
import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import OrganizationsIcon from '@/components/Icons/OrganizationsIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import DialpadIcon from '@/components/Icons/DialpadIcon.vue'
import FileSpreadsheetIcon from '@/components/Icons/FileSpreadsheetIcon.vue'
import CalendarIcon from '@/components/Icons/CalendarIcon.vue'
import LucideLayoutDashboard from '~icons/lucide/layout-dashboard'
import CollapseSidebar from '@/components/Icons/CollapseSidebar.vue'
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import HelpIcon from '@/components/Icons/HelpIcon.vue'
import Notifications from '@/components/Notifications.vue'
import KeyboardShortcut from '@/components/KeyboardShortcut.vue'
import LucideSearch from '~icons/lucide/search'
import { openCommandPalette } from '@/composables/useCommandPalette'
import Settings from '@/components/Settings/Settings.vue'
import { viewsStore } from '@/stores/views'
import {
  unreadNotificationsCount,
  notificationsStore,
} from '@/stores/notifications'
import { usersStore } from '@/stores/users'
import { sessionStore } from '@/stores/session'
import {
  showSettings,
  activeSettingsPage,
  mobileSidebarOpened,
  closeMobileSidebar,
} from '@/composables/settings'
import { useBroadcast } from '@/composables/useBroadcast.js'
import { call, Sidebar, SidebarItem, SidebarLabel, Tooltip } from 'frappe-ui'
import { SignupBanner } from '@framework/ui/components/SignupBanner'
import { TrialBanner } from '@framework/ui/components/TrialBanner'
import {
  HelpModal,
  GettingStartedBanner,
  useOnboarding,
  showHelpModal,
  minimize,
  IntermediateStepModal,
} from '@framework/ui/components/Onboarding'
import { useTelemetry } from '@framework/ui/telemetry'
import router from '@/router'
import { useStorage } from '@vueuse/core'
import { useDemoData } from '@/composables/demoData'
import { useCrmOnboarding } from '@/composables/onboarding'
import { ref, reactive, computed, markRaw, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps({
  mobile: { type: Boolean, default: false },
})

const route = useRoute()

const { getPinnedViews, getPublicViews } = viewsStore()
const { toggle: toggleNotificationPanel } = notificationsStore()
const { capture } = useTelemetry()
const { clearDemoData, isDemoDataCreated } = useDemoData()
const { send } = useBroadcast()

const isSidebarCollapsed = useStorage('isSidebarCollapsed', false)

// The mobile drawer pins the sidebar open, so it is never visually collapsed
// even when the stored rail state says otherwise.
const isCollapsed = computed(() => isSidebarCollapsed.value && !props.mobile)

const isFCSite = ref(window.is_fc_site)
const isDemoSite = ref(window.is_demo_site)

const defaultSectionStates = {
  Data: false,
  Outreach: false,
  'Sales Pipeline': true,
}

const sectionStates = useStorage(
  'crm_sidebar_sections_state',
  defaultSectionStates,
  sessionStorage,
)

const isCallingOpened = useStorage(
  'crm_sidebar_calling_opened',
  true,
  sessionStorage,
)

function toggleCallingSubmenu() {
  if (isCollapsed.value) return
  isCallingOpened.value = !isCallingOpened.value
}

function isSectionOpened(name) {
  if (sectionStates.value && typeof sectionStates.value[name] === 'boolean') {
    return sectionStates.value[name]
  }
  return name === 'Sales Pipeline'
}

function toggleSection(name) {
  if (isCollapsed.value) return
  const current = isSectionOpened(name)
  sectionStates.value = {
    ...sectionStates.value,
    [name]: !current,
  }
}

const groupedSections = computed(() => [
  {
    name: 'Data',
    views: [
      {
        label: 'Contacts',
        icon: ContactsIcon,
        key: 'Contacts',
        to: { name: 'Contacts' },
      },
      {
        label: 'Organizations',
        icon: OrganizationsIcon,
        key: 'Organizations',
        to: { name: 'Organizations' },
      },
      {
        label: 'Import',
        icon: FileSpreadsheetIcon,
        key: 'Data Imports',
        to: { name: 'Data Imports' },
      },
      {
        label: 'Daily Allocation',
        icon: CalendarIcon,
        key: 'Daily Allocation',
        to: { name: 'Daily Allocation' },
      },
    ],
  },
  {
    name: 'Outreach',
    views: [
      {
        label: 'My Task',
        icon: TaskIcon,
        key: 'Tasks',
        to: { name: 'Tasks' },
      },
      {
        label: 'Booking Hub',
        icon: CalendarIcon,
        key: 'Booking Hub',
        to: { name: 'Booking Hub' },
      },
      {
        label: 'Calling',
        icon: PhoneIcon,
        key: 'Calling',
        children: [
          {
            label: 'Dial Pad',
            icon: DialpadIcon,
            key: 'DialPad',
            to: { name: 'DialPad' },
          },
          {
            label: 'Call Logs',
            icon: PhoneIcon,
            key: 'Call Logs',
            to: { name: 'Call Logs' },
          },
        ],
      },
    ],
  },
  {
    name: 'Sales Pipeline',
    views: [
      {
        label: 'Leads',
        icon: LeadsIcon,
        key: 'Leads',
        to: { name: 'Leads' },
      },
      {
        label: 'Deals',
        icon: DealsIcon,
        key: 'Deals',
        to: { name: 'Deals' },
      },
    ],
  },
])

const customViews = computed(() => {
  let _views = []
  if (getPublicViews().length) {
    _views.push({
      name: 'Public Views',
      opened: true,
      views: parseView(getPublicViews()),
    })
  }

  if (getPinnedViews().length) {
    _views.push({
      name: 'Pinned Views',
      opened: true,
      views: parseView(getPinnedViews()),
    })
  }
  return _views
})

function parseView(views) {
  return views.map((view) => {
    return {
      label: view.label,
      icon: getIcon(view.route_name, view.icon),
      key: view.name,
      to: {
        name: view.route_name,
        params: { viewType: view.type || 'list' },
        query: { view: view.name },
      },
    }
  })
}

function getIcon(routeName, icon) {
  if (icon) return icon

  switch (routeName) {
    case 'Leads':
      return LeadsIcon
    case 'Deals':
      return DealsIcon
    case 'Contacts':
      return ContactsIcon
    case 'Organizations':
      return OrganizationsIcon
    case 'Notes':
      return NoteIcon
    case 'Call Logs':
      return PhoneIcon
    case 'Booking Hub':
      return CalendarIcon
    case 'DialPad':
    case 'Dial Pad':
      return DialpadIcon
    case 'Tasks':
    case 'My Task':
      return TaskIcon
    case 'Data Imports':
    case 'Import':
      return FileSpreadsheetIcon
    case 'Daily Allocation':
      return CalendarIcon
    default:
      return PinIcon
  }
}

// A saved view's key is its name; a plain nav item's key is its route name.
function currentRouteKey() {
  if (route.query?.view) return route.query.view
  const routeMap = {
    Lead: 'Leads',
    Deal: 'Deals',
    Contact: 'Contacts',
    Organization: 'Organizations',
    BookingDetail: 'Booking Hub',
    BookingHubSource: 'Booking Hub',
    CandidateApplicationDetail: 'Booking Hub',
    DataImport: 'Data Imports',
    NewDataImport: 'Data Imports',
  }
  return routeMap[route.name] || route.name
}

function ensureActiveSectionOpened() {
  const currentKey = currentRouteKey()
  const name = route.name

  const dataKeys = [
    'Contacts',
    'Contact',
    'Organizations',
    'Organization',
    'Data Imports',
    'DataImport',
    'NewDataImport',
    'Daily Allocation',
  ]
  if (dataKeys.includes(name) || dataKeys.includes(currentKey)) {
    sectionStates.value = {
      ...sectionStates.value,
      Data: true,
    }
  }

  const outreachKeys = [
    'Tasks',
    'Call Logs',
    'Booking Hub',
    'BookingHubSource',
    'BookingDetail',
    'CandidateApplicationDetail',
    'DialPad',
    'Calling',
  ]
  if (outreachKeys.includes(name) || outreachKeys.includes(currentKey)) {
    sectionStates.value = {
      ...sectionStates.value,
      Outreach: true,
    }
  }

  if (
    ['DialPad', 'Call Logs'].includes(name) ||
    ['DialPad', 'Call Logs'].includes(currentKey)
  ) {
    isCallingOpened.value = true
  }

  const salesKeys = ['Leads', 'Lead', 'Deals', 'Deal']
  if (salesKeys.includes(name) || salesKeys.includes(currentKey)) {
    sectionStates.value = {
      ...sectionStates.value,
      'Sales Pipeline': true,
    }
  }
}

// Set the highlight on click rather than waiting for the route, since route
// components are lazily imported and the first visit waits on a chunk fetch.
// Modified clicks open a new tab without navigating this one, so they must not
// move the highlight here.
const activeItem = ref(currentRouteKey())

function selectItem(event, key) {
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button === 1
  ) {
    return
  }
  activeItem.value = key
  // Selecting the row for the route already open leaves the URL unchanged, so
  // the drawer's navigation watcher never fires. Close it here too.
  if (props.mobile) {
    mobileSidebarOpened.value = false
  }
}

watch(
  () => [route.name, route.query?.view],
  () => {
    activeItem.value = currentRouteKey()
    ensureActiveSectionOpened()
  },
  { immediate: true },
)

function onSearchClick() {
  if (props.mobile) closeMobileSidebar(openCommandPalette)
  else openCommandPalette()
}

function onNotificationsClick(event) {
  if (props.mobile) {
    selectItem(event, 'Notifications')
  } else {
    toggleNotificationPanel()
  }
}

function toggleHelpModal() {
  showHelpModal.value = minimize.value ? true : !showHelpModal.value
  minimize.value = !showHelpModal.value
}

// onboarding
const { user } = sessionStore()
const { users, isManager } = usersStore()
const { isOnboardingStepsCompleted, setUp } = useOnboarding('frappecrm')
const { flushPendingSteps } = useCrmOnboarding()

// The onboarding composable persists the checklist as a positional
// [{name, completed}] list, seeds it from the current steps ONLY when empty,
// and never adds newly introduced steps to an existing list. So once a step is
// added (e.g. connect_your_email), a saved list is missing it — skip / reset
// / complete become no-ops (findIndex returns -1) and the total is wrong.
//
// Reconcile the saved list to the current steps while never losing progress:
//   - operate on localStorage, the copy the composable actually reads on load
//     (checking the server instead would let a reconciled browser and a stale
//     browser keep overwriting each other);
//   - order the currently-visible steps to match the UI and preserve their
//     completion by name; new steps start incomplete;
//   - keep steps that are saved but not currently visible (e.g. role-only steps
//     when the role is temporarily absent) so a role change can't erase them;
//   - skip entirely once onboarding is finished, so a completed checklist is
//     never rewritten or reopened.
// It is idempotent: an already-reconciled list produces no change.
const ONBOARDING_KEY = 'frappecrm_onboarding_status'

async function reconcileOnboarding(currentSteps) {
  // `user` is the unwrapped session user id string (Pinia unwraps the ref on
  // destructure) — the same key the composable uses. Not user.value.
  let store
  try {
    store = JSON.parse(localStorage.getItem('onboardingStatus') || '{}')
  } catch {
    return
  }
  const persisted = store?.[user]?.[ONBOARDING_KEY]
  if (!persisted?.length) return // composable seeds an empty list itself
  if (persisted.every((s) => s.completed)) return // finished: leave untouched

  const doneByName = new Map(persisted.map((s) => [s.name, s.completed]))
  const currentNames = new Set(currentSteps.map((s) => s.name))
  const visible = currentSteps.map((s) => ({
    name: s.name,
    completed: doneByName.get(s.name) ?? false,
  }))
  // Preserve saved-but-not-visible steps (e.g. manager-only steps for a user
  // whose role was removed) so their completion survives role changes.
  // Drop steps that no longer exist so they can't block completion.
  const knownNames = new Set(steps.map((s) => s.name))
  const hidden = persisted.filter(
    (s) => !currentNames.has(s.name) && knownNames.has(s.name),
  )
  const merged = [...visible, ...hidden]

  const unchanged =
    merged.length === persisted.length &&
    merged.every(
      (m, i) =>
        persisted[i]?.name === m.name &&
        persisted[i]?.completed === m.completed,
    )
  if (unchanged) return

  store[user][ONBOARDING_KEY] = merged
  try {
    localStorage.setItem('onboardingStatus', JSON.stringify(store))
    await call('frappe.onboarding.update_user_onboarding_status', {
      steps: JSON.stringify(merged),
      appName: 'frappecrm',
    })
  } catch {
    return
  }
  // Reload once so the composable re-reads the reconciled list. Only reached
  // while onboarding is unfinished (completed users returned above), so a
  // finished checklist is never reopened.
  window.location.reload()
}

async function getFirstLead() {
  return await getFirstRecord('firstLead', 'crm.api.onboarding.get_first_lead')
}

async function getFirstDeal() {
  return await getFirstRecord('firstDeal', 'crm.api.onboarding.get_first_deal')
}

// the cached id may point to a record that was deleted (or a lead that was
// converted) since it was stored, so let the server validate it and fall back
async function getFirstRecord(key, method) {
  let storageKey = key + user
  let cached = localStorage.getItem(storageKey)
  let name = await call(method, { name: cached })
  if (name) {
    localStorage.setItem(storageKey, name)
  } else {
    localStorage.removeItem(storageKey)
  }
  return name
}

const showIntermediateModal = ref(false)
const currentStep = ref({})

const steps = reactive([
  {
    name: 'create_first_lead',
    title: __('Add your first lead'),
    icon: markRaw(LeadsIcon),
    completed: false,
    onClick: () => {
      minimize.value = true
      router.push({ name: 'Leads' })
      send('trigger_lead_create', true)
      capture('onboarding_step_clicked_create_first_lead')
    },
  },
  {
    name: 'connect_your_email',
    title: __('Connect your email'),
    icon: markRaw(EmailIcon),
    completed: false,
    onClick: () => {
      minimize.value = true
      showSettings.value = true
      activeSettingsPage.value = __('Accounts')
      capture('onboarding_step_clicked_connect_your_email')
    },
    condition: () => isManager(),
  },
  {
    name: 'invite_your_team',
    title: __('Invite your team'),
    icon: markRaw(InviteIcon),
    completed: false,
    onClick: () => {
      minimize.value = true
      showSettings.value = true
      activeSettingsPage.value = 'Invite User'
      capture('onboarding_step_clicked_invite_your_team')
    },
    condition: () => isManager(),
  },
  {
    name: 'convert_lead_to_deal',
    title: __('Convert lead to deal'),
    icon: markRaw(ConvertIcon),
    completed: false,
    dependsOn: 'create_first_lead',
    onClick: async () => {
      minimize.value = true
      capture('onboarding_step_clicked_convert_lead_to_deal')
      currentStep.value = {
        title: __('Convert lead to deal'),
        buttonLabel: __('Convert'),
        videoURL: '/assets/crm/videos/convertToDeal.mov',
        onClick: async () => {
          showIntermediateModal.value = false
          currentStep.value = {}

          let lead = await getFirstLead()
          if (lead) {
            router.push({ name: 'Lead', params: { leadId: lead } })
          } else {
            router.push({ name: 'Leads' })
          }
        },
      }
      showIntermediateModal.value = true
    },
  },
  {
    name: 'create_first_task',
    title: __('Schedule a follow-up task'),
    icon: markRaw(TaskIcon),
    completed: false,
    onClick: async () => {
      minimize.value = true
      let deal = await getFirstDeal()
      capture('onboarding_step_clicked_create_first_task')

      if (deal) {
        router.push({
          name: 'Deal',
          params: { dealId: deal },
          hash: '#tasks',
        })
      } else {
        router.push({ name: 'Tasks' })
      }
    },
  },
])

onMounted(async () => {
  if (props.mobile) return

  await users.promise

  const filteredSteps = steps.filter((step) => {
    if (step.condition) {
      return step.condition()
    }
    return true
  })

  // Bring an existing saved checklist in line with the current steps (adds
  // newly introduced steps, preserves completion). No-op when already aligned.
  await reconcileOnboarding(filteredSteps)
  setUp(filteredSteps)
  flushPendingSteps()
})

// help center
const articles = ref([
  {
    title: __('Introduction'),
    opened: false,
    subArticles: [
      { name: 'introduction', title: __('Introduction') },
      { name: 'setting-up', title: __('Setting Up') },
    ],
  },
  {
    title: __('Settings'),
    opened: false,
    subArticles: [
      { name: 'profile', title: __('Profile') },
      { name: 'custom-branding', title: __('Custom Branding') },
      { name: 'home-actions', title: __('Home Actions') },
      { name: 'invite-users', title: __('Invite Users') },
    ],
  },
  {
    title: __('Masters'),
    opened: false,
    subArticles: [
      { name: 'lead', title: __('Lead') },
      { name: 'deal', title: __('Deal') },
      { name: 'contact', title: __('Contact') },
      { name: 'organization', title: __('Organization') },
      { name: 'note', title: __('Note') },
      { name: 'task', title: __('Task') },
      { name: 'call-log', title: __('Call Log') },
      { name: 'email-template', title: __('Email Template') },
    ],
  },
  {
    title: __('Capturing Leads'),
    opened: false,
    subArticles: [{ name: 'web-form', title: __('Web Form') }],
  },
  {
    title: __('Views'),
    opened: false,
    subArticles: [
      { name: 'view', title: __('Saved View') },
      { name: 'public-view', title: __('Public View') },
      { name: 'pinned-view', title: __('Pinned View') },
    ],
  },
  {
    title: __('Other Features'),
    opened: false,
    subArticles: [
      { name: 'email-communication', title: __('Email Communication') },
      { name: 'comment', title: __('Comment') },
      { name: 'data', title: __('Data') },
      { name: 'service-level-agreement', title: __('Service Level Agreement') },
      { name: 'assignment-rule', title: __('Assignment Rule') },
      { name: 'notification', title: __('Notification') },
    ],
  },
  {
    title: __('Customization'),
    opened: false,
    subArticles: [
      { name: 'custom-fields', title: __('Custom Fields') },
      { name: 'custom-actions', title: __('Custom Actions') },
      { name: 'custom-statuses', title: __('Custom Statuses') },
      { name: 'custom-list-actions', title: __('Custom List Actions') },
      { name: 'quick-entry-layout', title: __('Quick Entry Layout') },
    ],
  },
  {
    title: __('Integration'),
    opened: false,
    subArticles: [
      { name: 'twilio', title: __('Twilio') },
      { name: 'exotel', title: __('Exotel') },
      { name: 'whatsapp', title: __('WhatsApp') },
      { name: 'erpnext', title: __('ERPNext') },
    ],
  },
  {
    title: __('Frappe CRM mobile'),
    opened: false,
    subArticles: [
      { name: 'mobile-app-installation', title: __('Mobile App Installation') },
    ],
  },
])
</script>
