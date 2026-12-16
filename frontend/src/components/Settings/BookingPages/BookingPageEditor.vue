<template>
  <div class="flex h-full flex-col text-ink-gray-8">
    <div
      class="flex items-center justify-between px-4 pt-3 pb-1 sm:px-6 sm:pt-8 sm:pb-4"
    >
      <div class="flex min-w-0 items-center gap-2 max-sm:hidden">
        <Button
          variant="ghost"
          icon-left="lucide-chevron-left"
          :label="doc?.title || __('Booking Pages')"
          size="md"
          class="-ml-4 !max-w-96 !justify-start !pr-0 text-lg-semibold text-ink-gray-7 hover:bg-transparent hover:opacity-70 focus:bg-transparent focus:ring-0"
          @click="goBack"
        />
        <Badge
          v-if="unsaved"
          variant="subtle"
          theme="amber"
          size="sm"
          :label="__('Not Saved')"
        />
      </div>
      <div
        v-if="doc"
        class="flex items-center gap-4 max-sm:w-full max-sm:justify-between"
      >
        <div v-if="canEdit" class="flex h-7 items-center gap-2">
          <Switch
            size="sm"
            :model-value="Boolean(doc.enabled)"
            @update:model-value="(v: boolean) => set('enabled', v ? 1 : 0)"
          />
          <span class="text-sm text-ink-gray-7">{{ __('Live') }}</span>
        </div>
        <Button :label="__('Preview')" @click="openPage">
          <template #prefix><LucideEye class="h-4 w-4" /></template>
        </Button>
        <Button
          v-if="canEdit && !isPhone"
          variant="solid"
          :label="__('Save')"
          :disabled="!unsaved || hoursErrors.size > 0"
          :loading="saving"
          @click="save"
        />
      </div>
    </div>

    <div v-if="!doc" class="mt-12 flex justify-center">
      <ErrorMessage v-if="loadError" :message="loadError" />
      <LoadingIndicator v-else class="w-4" />
    </div>
    <div v-else class="bp-tabs flex-1 overflow-y-auto px-4 pb-8 sm:px-6">
      <ErrorMessage v-if="error" class="mt-2 mb-2" :message="error" />
      <p v-if="!canEdit" class="mt-2 mb-2 text-p-sm text-ink-gray-5">
        {{ __("Only this page's hosts and Sales Managers can change it.") }}
      </p>
      <Tabs v-model="activeTab" as="div" :tabs="tabs">
        <template #tab-panel="{ tab }">
          <!-- a disabled fieldset makes every control inside read-only; sharing stays usable -->
          <fieldset
            :disabled="!canEdit && tab.value !== 'share'"
            class="contents"
          >
            <div v-if="tab.value === 'details'" class="pt-5">
              <!-- Details -->
              <section class="flex flex-col gap-4">
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormControl
                    :model-value="doc.title"
                    type="text"
                    :label="__('Title')"
                    @update:model-value="(v: string) => set('title', v)"
                  />
                  <div>
                    <div class="mb-1.5 text-sm text-ink-gray-5">
                      {{ __('Route') }}
                    </div>
                    <div
                      class="flex h-7 items-center rounded-4 border border-transparent bg-surface-gray-2 px-2.5 text-base focus-within:border-outline-gray-4 focus-within:bg-surface-base"
                    >
                      <span class="shrink-0 text-ink-gray-4">{{
                        ROUTE_PREFIX
                      }}</span>
                      <input
                        :value="doc.route"
                        class="min-w-0 flex-1 border-0 bg-transparent p-0 text-base text-ink-gray-8 focus:outline-none focus:ring-0"
                        @input="
                          set(
                            'route',
                            ($event.target as HTMLInputElement).value,
                          )
                        "
                        @blur="
                          slugify(doc.route) !== doc.route &&
                            set('route', slugify(doc.route))
                        "
                      />
                    </div>
                  </div>
                  <Select
                    :model-value="String(doc.duration)"
                    :disabled="!canEdit"
                    :label="__('Duration')"
                    :options="durationOptions"
                    @update:model-value="
                      (v: string) => set('duration', Number(v))
                    "
                  />
                  <Select
                    :model-value="doc.location_type"
                    :disabled="!canEdit"
                    :label="__('Location')"
                    :options="locationOptions"
                    @update:model-value="(v: string) => set('location_type', v)"
                  />
                  <FormControl
                    v-if="doc.location_type === 'In person'"
                    class="sm:col-span-2"
                    :model-value="doc.location"
                    type="text"
                    :label="__('Address')"
                    @update:model-value="(v: string) => set('location', v)"
                  />
                  <FormControl
                    :model-value="
                      doc.document_type === 'CRM Deal' ? __('Deal') : __('Lead')
                    "
                    type="text"
                    :label="__('Each booking creates a')"
                    :description="__('Set when the page was created')"
                    disabled
                  />
                  <div
                    v-if="doc.location_type === 'Google Meet'"
                    class="text-p-sm text-ink-gray-5 sm:col-span-2"
                  >
                    {{
                      __(
                        "Meet links come from each host's Google Calendar. A host without one is asked to send the guest a link.",
                      )
                    }}
                  </div>
                </div>
                <FormControl
                  :model-value="doc.description"
                  type="textarea"
                  :label="__('Description')"
                  :placeholder="
                    __('What the meeting is for, shown on the page')
                  "
                  @update:model-value="(v: string) => set('description', v)"
                />
              </section>

              <section class="mt-8">
                <SectionTitle
                  :title="__('Hosts')"
                  :description="
                    showHostLinks && doc.hosts.length > 1
                      ? __(
                          'Each booking goes to a free host in turn, using their own meeting link.',
                        )
                      : __(
                          'With more than one host, each booking goes to a free host in turn.',
                        )
                  "
                />
                <div
                  class="rounded-5 border border-outline-gray-2 px-2 text-sm"
                >
                  <template v-if="doc.hosts.length">
                    <div
                      class="grid items-center p-3 px-4 text-ink-gray-5"
                      :class="hostGrid"
                    >
                      <div>{{ __('Host') }}</div>
                      <div v-if="showHostLinks">{{ __('Meeting link') }}</div>
                    </div>
                    <hr class="border-outline-gray-2" />
                  </template>
                  <div v-for="(host, i) in doc.hosts" :key="String(host.user)">
                    <div
                      class="grid items-center gap-2 px-4 py-3.5"
                      :class="hostGrid"
                    >
                      <div class="flex min-w-0 items-center gap-2">
                        <Avatar
                          size="sm"
                          :image="getUser(String(host.user)).user_image"
                          :label="getUser(String(host.user)).full_name"
                        />
                        <span class="truncate text-base text-ink-gray-8">
                          {{ getUser(String(host.user)).full_name }}
                        </span>
                      </div>
                      <input
                        v-if="showHostLinks"
                        type="url"
                        class="-ml-2 h-7 w-full truncate rounded-5 border-0 bg-transparent px-2 text-base text-ink-gray-8 placeholder-ink-gray-4 hover:bg-surface-gray-3 focus:bg-surface-gray-3 focus:ring-0 focus-visible:!ring-0"
                        :value="host.meeting_link"
                        :data-host-link="host.user"
                        :placeholder="__('Add link')"
                        @input="
                          (e) =>
                            setHostLink(
                              host,
                              (e.target as HTMLInputElement).value,
                            )
                        "
                      />
                      <div class="flex justify-end">
                        <DropdownSheet
                          align="end"
                          :title="getUser(String(host.user)).full_name"
                          :options="[
                            {
                              label: __('Remove'),
                              icon: 'lucide-trash-2',
                              onClick: () => removeHost(String(host.user)),
                            },
                          ]"
                        >
                          <Button
                            icon="lucide-more-horizontal"
                            variant="ghost"
                          />
                        </DropdownSheet>
                      </div>
                    </div>
                    <hr
                      v-if="i !== doc.hosts.length - 1"
                      class="border-outline-gray-2"
                    />
                  </div>
                  <div
                    v-if="!doc.hosts.length"
                    class="p-4 text-center text-ink-gray-5"
                  >
                    {{ __('No hosts yet') }}
                  </div>
                </div>
                <div class="mt-2.5 flex items-center justify-between">
                  <Combobox
                    v-if="hostOptions.length"
                    :model-value="null"
                    :options="hostOptions"
                    trigger="button"
                    @update:model-value="addHost"
                  >
                    <template #trigger>
                      <Button
                        variant="subtle"
                        icon-left="lucide-plus"
                        :label="__('Add Row')"
                      />
                    </template>
                    <template #item-prefix="{ item }">
                      <Avatar
                        size="sm"
                        :image="item.image"
                        :label="item.label"
                      />
                    </template>
                  </Combobox>
                  <ErrorMessage
                    :message="
                      doc.hosts.length
                        ? hostErrors[0]
                        : __('Add at least one host')
                    "
                  />
                </div>
                <!-- Google Calendar: the CRM has no connect screen yet, so point to the desk -->
                <div
                  v-if="googleNote"
                  class="mt-4 flex items-start justify-between gap-4 rounded-6 border border-outline-gray-2 p-3 max-sm:flex-col"
                >
                  <div class="flex gap-2.5">
                    <LucideCalendarSync
                      class="mt-0.5 size-4 shrink-0 text-ink-gray-5"
                    />
                    <div class="flex flex-col gap-1 text-p-sm text-ink-gray-6">
                      <span>{{ googleNote }}</span>
                      <span v-if="othersUnconnected.length">
                        {{
                          __(
                            'Not connected yet: {0}. They each connect their own calendar by opening this page.',
                            [othersUnconnected.join(', ')],
                          )
                        }}
                      </span>
                    </div>
                  </div>
                  <Button
                    v-if="googleAction"
                    class="shrink-0"
                    :label="googleAction.label"
                    :href="googleAction.href"
                    iconRight="lucide-external-link"
                  />
                </div>
              </section>
            </div>
            <div v-else-if="tab.value === 'availability'" class="pt-5">
              <!-- Weekly hours -->
              <section>
                <SectionTitle
                  :title="__('Weekly hours')"
                  :description="
                    __(
                      'When people can book. Busy times on the host\'s calendar are left out.',
                    )
                  "
                />
                <div class="flex flex-col">
                  <div
                    v-for="day in WEEKDAYS"
                    :key="day"
                    class="group flex flex-col gap-2 border-b border-outline-gray-1 py-2.5 last:border-0 sm:flex-row sm:items-start sm:gap-4"
                  >
                    <div class="flex h-7 w-36 shrink-0 items-center gap-2.5">
                      <Switch
                        size="sm"
                        :model-value="hoursFor(day).length > 0"
                        @update:model-value="
                          (on: boolean) => toggleDay(day, on)
                        "
                      />
                      <span
                        class="text-base"
                        :class="
                          hoursFor(day).length
                            ? 'text-ink-gray-8'
                            : 'text-ink-gray-5'
                        "
                      >
                        {{ __(day) }}
                      </span>
                    </div>
                    <div
                      v-if="!hoursFor(day).length"
                      class="flex h-7 items-center text-base text-ink-gray-4"
                    >
                      {{ __('Unavailable') }}
                    </div>
                    <div v-else class="flex flex-col gap-2 max-sm:w-full">
                      <template
                        v-for="(row, i) in hoursFor(day)"
                        :key="row.name || row._key"
                      >
                        <div class="flex items-center gap-2">
                          <TimePicker
                            class="w-28 max-sm:min-w-0 max-sm:flex-1"
                            :disabled="!canEdit"
                            :interval="15"
                            format="h:mm a"
                            :model-value="hhmm(row.start_time)"
                            @update:model-value="
                              (v: string) => setTime(row, 'start_time', v)
                            "
                          />
                          <span class="text-ink-gray-4">–</span>
                          <TimePicker
                            class="w-28 max-sm:min-w-0 max-sm:flex-1"
                            :disabled="!canEdit"
                            :interval="15"
                            format="h:mm a"
                            :options="endTimeOptions(row)"
                            :model-value="hhmm(row.end_time)"
                            @update:model-value="
                              (v: string) => setTime(row, 'end_time', v)
                            "
                          />
                          <!-- a day's only range goes with the switch, not here -->
                          <Button
                            v-if="hoursFor(day).length > 1"
                            variant="ghost"
                            icon="lucide-x"
                            :tooltip="__('Remove')"
                            :class="hoverAction"
                            @click="removeHoursRow(row)"
                          />
                          <template v-if="i === 0">
                            <Button
                              variant="ghost"
                              icon="lucide-plus"
                              :tooltip="__('Add hours')"
                              :class="hoverAction"
                              @click="addHours(day)"
                            />
                            <Popover side="bottom" align="end" bare>
                              <template #trigger="{ open }">
                                <Button
                                  variant="ghost"
                                  icon="lucide-copy"
                                  :tooltip="__('Copy to other days')"
                                  :class="open ? '' : hoverAction"
                                  @click="copyTargets = []"
                                />
                              </template>
                              <template #default="{ close }">
                                <div
                                  class="mt-1 w-52 rounded-6 bg-surface-base p-1.5 shadow-2xl"
                                >
                                  <div
                                    class="px-2 pb-1.5 pt-1 text-sm text-ink-gray-5"
                                  >
                                    {{ __('Copy times to') }}
                                  </div>
                                  <Checkbox
                                    v-for="target in WEEKDAYS"
                                    :key="target"
                                    padded
                                    :label="__(target)"
                                    :disabled="target === day"
                                    :model-value="
                                      target === day ||
                                      copyTargets.includes(target)
                                    "
                                    @update:model-value="
                                      (on: boolean) =>
                                        toggleCopyTarget(target, on)
                                    "
                                  />
                                  <Button
                                    class="mt-1.5 w-full"
                                    variant="solid"
                                    :label="__('Apply')"
                                    :disabled="!copyTargets.length"
                                    @click="copyTimes(day), close()"
                                  />
                                </div>
                              </template>
                            </Popover>
                          </template>
                        </div>
                        <ErrorMessage
                          v-if="hoursErrors.get(row)"
                          class="-mt-1"
                          :message="hoursErrors.get(row)"
                        />
                      </template>
                    </div>
                  </div>
                </div>
                <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Select
                    :model-value="doc.timezone"
                    :disabled="!canEdit"
                    :label="__('Timezone')"
                    :options="timezoneOptions"
                    @update:model-value="(v: string) => set('timezone', v)"
                  />
                  <div>
                    <div class="mb-1.5 text-sm text-ink-gray-5">
                      {{ __('Holidays') }}
                    </div>
                    <Link
                      :sheet-title="__('Holidays')"
                      doctype="CRM Holiday List"
                      :disabled="!canEdit"
                      :model-value="doc.holiday_list"
                      :placeholder="__('None')"
                      @update:model-value="
                        (v: string) => set('holiday_list', v)
                      "
                    />
                  </div>
                </div>
              </section>

              <!-- Limits -->
              <section class="mt-8">
                <SectionTitle :title="__('Limits')" />
                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormControl
                    :model-value="doc.min_notice"
                    type="number"
                    min="0"
                    :label="__('Minimum notice (hours)')"
                    @update:model-value="
                      (v: string) => set('min_notice', Number(v))
                    "
                  />
                  <FormControl
                    :model-value="doc.max_days_ahead"
                    type="number"
                    min="1"
                    :label="__('Bookable days ahead')"
                    @update:model-value="
                      (v: string) => set('max_days_ahead', Number(v))
                    "
                  />
                  <FormControl
                    :model-value="doc.buffer"
                    type="number"
                    min="0"
                    :label="__('Buffer between meetings (minutes)')"
                    @update:model-value="
                      (v: string) => set('buffer', Number(v))
                    "
                  />
                  <Select
                    :model-value="intervalValue"
                    :disabled="!canEdit"
                    :label="__('Offer a time every')"
                    :description="startTimesHint"
                    :options="intervalOptions"
                    @update:model-value="setSlotStep"
                  />
                </div>
              </section>
            </div>
            <!-- The form tab is rendered below, outside the panel -->
            <div v-else-if="tab.value === 'form'" />
            <div v-else class="flex flex-col pt-5">
              <p
                v-if="!doc.enabled && canEdit"
                class="mb-5 text-p-sm text-ink-gray-5"
              >
                {{
                  __(
                    'This page isn’t live yet. Turn on Live to make the link and embeds work.',
                  )
                }}
              </p>

              <div>
                <div class="flex flex-col gap-1">
                  <span class="text-lg-semibold text-ink-gray-8">{{
                    __('Link')
                  }}</span>
                  <span class="text-p-sm text-ink-gray-6">{{
                    __('Send people straight to the booking page.')
                  }}</span>
                </div>
                <div class="mt-3.5 flex items-center gap-2">
                  <TextInput
                    class="flex-1"
                    size="sm"
                    readonly
                    :model-value="publicUrl"
                  >
                    <template #suffix>
                      <button
                        class="flex text-ink-gray-5 transition-colors hover:text-ink-gray-8"
                        :title="__('Copy link')"
                        @click="copyToClipboard(publicUrl)"
                      >
                        <LucideCopy class="h-4 w-4" />
                      </button>
                    </template>
                  </TextInput>
                  <a :href="publicUrl" target="_blank">
                    <Button :label="__('Open')">
                      <template #prefix
                        ><LucideExternalLink class="h-4 w-4"
                      /></template>
                    </Button>
                  </a>
                </div>
              </div>

              <hr class="my-8 border-outline-gray-2" />

              <div>
                <div class="flex flex-col gap-1">
                  <span class="text-lg-semibold text-ink-gray-8">{{
                    __('Embed')
                  }}</span>
                  <span class="text-p-sm text-ink-gray-6">{{
                    __('Put the booking calendar on your own website.')
                  }}</span>
                </div>
                <div class="relative mt-3.5">
                  <textarea
                    readonly
                    rows="8"
                    class="w-full resize-none rounded-5 border border-outline-gray-2 bg-surface-gray-1 py-2 pl-3 pr-10 font-mono text-xs text-ink-gray-7 focus:border-outline-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none"
                    :value="iframeSnippet"
                  />
                  <button
                    class="absolute right-2 top-2 flex text-ink-gray-5 transition-colors hover:text-ink-gray-8"
                    :title="__('Copy')"
                    @click="copyToClipboard(iframeSnippet)"
                  >
                    <LucideCopy class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <hr class="my-8 border-outline-gray-2" />

              <div>
                <div class="flex flex-col gap-1">
                  <span class="text-lg-semibold text-ink-gray-8">{{
                    __('Allowed domains')
                  }}</span>
                  <span class="text-p-sm text-ink-gray-6">
                    {{
                      __(
                        'Sites where this page may be embedded, one per line. Browsers block the iframe on any site not listed here.',
                      )
                    }}
                  </span>
                </div>
                <textarea
                  :value="doc.allowed_embedding_domains"
                  :readonly="!canEdit"
                  rows="3"
                  spellcheck="false"
                  placeholder="https://www.example.com"
                  class="mt-3.5 w-full resize-none rounded-5 border border-outline-gray-2 px-3 py-2 font-mono text-xs text-ink-gray-8 focus:border-outline-gray-4 focus:outline-none focus:ring-0 focus-visible:outline-none"
                  @input="
                    set(
                      'allowed_embedding_domains',
                      ($event.target as HTMLTextAreaElement).value,
                    )
                  "
                />
                <p
                  v-if="invalidDomains.length"
                  class="mt-1.5 text-xs text-ink-red-5"
                >
                  {{
                    __('Not a valid domain and will be ignored: {0}', [
                      invalidDomains.join(', '),
                    ])
                  }}
                </p>
                <p
                  v-else-if="!embeddingDomains.length"
                  class="mt-1.5 text-xs text-ink-gray-5"
                >
                  {{
                    __(
                      'No domains added. The embed will only work on this site until you add one.',
                    )
                  }}
                </p>
              </div>
            </div>
          </fieldset>
        </template>
      </Tabs>
      <!-- Kept mounted so unsaved form edits survive switching tabs -->
      <!-- min-w-0: a fieldset is otherwise as wide as its widest field label -->
      <fieldset
        v-show="activeTab === 'form'"
        :disabled="!canEdit"
        class="min-w-0 pt-5"
      >
        <!-- Form: the page's own web form, in the Forms field editor -->
        <section>
          <SectionTitle
            :title="__('Form')"
            :description="
              __(
                'What people fill in after picking a time. Answers go to the {0}.',
                [recordLabel],
              )
            "
          />
          <FormBuilderPanel
            v-if="doc.web_form && canEdit"
            :key="formKey"
            ref="formBuilder"
            :name="doc.web_form"
            embedded
            :locked-fields="['email']"
          />
        </section>

        <!-- After booking -->
        <section class="mt-8">
          <SectionTitle :title="__('After booking')" />
          <div class="flex flex-col gap-4">
            <div class="flex items-center justify-between gap-4">
              <div>
                <div class="text-p-base-medium text-ink-gray-7">
                  {{ __('Create a {0} for new people', [recordLabel]) }}
                </div>
                <div class="text-p-sm text-ink-gray-5">
                  {{
                    __(
                      'Bookings from someone already in the CRM link to their lead or deal. Otherwise a {0} is created and assigned to the host.',
                      [recordLabel],
                    )
                  }}
                </div>
              </div>
              <Switch
                size="sm"
                :model-value="Boolean(doc.create_lead)"
                @update:model-value="
                  (v: boolean) => set('create_lead', v ? 1 : 0)
                "
              />
            </div>
            <div v-if="doc.create_lead" class="w-full sm:w-1/2">
              <div class="mb-1.5 text-sm text-ink-gray-5">
                {{ __('Source') }}
              </div>
              <Link
                :sheet-title="__('Source')"
                doctype="CRM Lead Source"
                :model-value="doc.lead_source"
                :placeholder="__('None')"
                @update:model-value="(v: string) => set('lead_source', v)"
              />
            </div>
            <FormControl
              :model-value="doc.event_title"
              type="text"
              :label="__('Meeting title')"
              :placeholder="__('{page} ({guest})')"
              :description="
                __(
                  'How the meeting is named on the calendar. Use {guest}, {host}, {page} or a form field like {organization_name}.',
                )
              "
              @update:model-value="(v: string) => set('event_title', v)"
            />
            <FormControl
              :model-value="doc.confirmation_message"
              type="textarea"
              :label="__('Confirmation message')"
              :placeholder="
                __(
                  'Shown after someone books, and added to their confirmation email',
                )
              "
              @update:model-value="
                (v: string) => set('confirmation_message', v)
              "
            />
            <Select
              :model-value="doc.guest_reminder || 'No reminder'"
              :disabled="!canEdit"
              :label="__('Remind guest')"
              :options="reminderOptions"
              :description="reminderHint"
              @update:model-value="(v: string) => set('guest_reminder', v)"
            />
          </div>
        </section>
      </fieldset>
    </div>
  </div>
</template>

<script setup lang="ts">
import Link from '@/components/Controls/Link.vue'
import Select from '@/components/Controls/Select.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import {
  useSettingsSaveBar,
  useSettingsSubpage,
} from '@/components/Settings/settingsPhone'
import { isPhone } from '@/composables/phone'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import { createDialog } from '@/utils/dialogs'
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  Combobox,
  ErrorMessage,
  FormControl,
  LoadingIndicator,
  Popover,
  Switch,
  Tabs,
  TextInput,
  TimePicker,
  call,
  toast,
} from 'frappe-ui'
import {
  computed,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import FormBuilderPanel from '@/components/Settings/Forms/FormBuilderPanel.vue'
import LucideCalendarSync from '~icons/lucide/calendar-sync'
import LucideCopy from '~icons/lucide/copy'
import LucideExternalLink from '~icons/lucide/external-link'
import LucideEye from '~icons/lucide/eye'
import LucideSettings from '~icons/lucide/settings'
import LucideClock from '~icons/lucide/clock'
import LucideFileText from '~icons/lucide/file-text'
import LucideShare2 from '~icons/lucide/share-2'
import { ROUTE_PREFIX, pageUrl, slugify } from './bookingPages'
import {
  copyHours,
  embedSnippet,
  endTimeOptions as endTimes,
  googleConnectHref,
  hhmm,
  hostLinkErrors,
  hoursErrors as rowErrors,
  hoursFor as dayHours,
  invalidEmbeddingDomains,
  moveStart,
  nextRange,
} from './bookingPageRules'

type RowValue = string | number | undefined

interface Row {
  name?: string
  _key?: number
  [field: string]: RowValue
}

type DialogContext = { close: () => void }

interface BookingPageDoc {
  doctype: 'CRM Booking Page'
  name: string
  title: string
  route: string
  enabled: 0 | 1
  duration: number
  location_type: string
  location?: string
  description?: string
  timezone?: string
  holiday_list?: string
  min_notice: number
  max_days_ahead: number
  buffer: number
  slot_interval: number
  slot_includes_buffer: 0 | 1
  create_lead: 0 | 1
  lead_source?: string
  confirmation_message?: string
  guest_reminder?: string
  event_title?: string
  allowed_embedding_domains?: string
  hosts: Row[]
  availability: Row[]
  web_form?: string
  document_type?: 'CRM Lead' | 'CRM Deal'
}

const props = defineProps<{ name: string }>()

const activeTab = ref('details')
const tabs = [
  { value: 'details', label: __('Details'), iconLeft: LucideSettings },
  { value: 'availability', label: __('Availability'), iconLeft: LucideClock },
  { value: 'form', label: __('Booking form'), iconLeft: LucideFileText },
  { value: 'share', label: __('Share'), iconLeft: LucideShare2 },
]
const emit = defineEmits<{ back: [] }>()

const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const SectionTitle = defineComponent({
  props: {
    title: { type: String, default: '' },
    description: { type: String, default: '' },
  },
  setup: (p) => () =>
    h('div', { class: 'mb-3' }, [
      h('div', { class: 'text-base-semibold text-ink-gray-8' }, p.title),
      p.description &&
        h('div', { class: 'mt-0.5 text-p-sm text-ink-gray-5' }, p.description),
    ]),
})

const { getUser, users, isManager } = usersStore()

const doc = ref<BookingPageDoc | null>(null)

// CRM users who aren't hosts yet
const hostOptions = computed(() => {
  const hosts = new Set((doc.value?.hosts || []).map((h) => String(h.user)))
  return (users.data?.crmUsers || [])
    .filter((u) => u.name !== 'Administrator' && !hosts.has(u.name))
    .map((u) => ({
      label: u.full_name || u.email || u.name,
      value: u.name,
      description: u.email || u.name,
      image: u.user_image,
    }))
})

const hostName = (host: Row) =>
  getUser(String(host.user)).full_name || String(host.user)

// a shared custom link would put meetings at the same time in one room, so each host row has one
const showHostLinks = computed(() => doc.value?.location_type === 'Custom link')
// empty links are flagged once Save is clicked, not while hosts are being added
const triedSave = ref(false)
// pages saved before host links existed only need them once hosts or location change
const savedHostLinks = ref('')
const hostLinksKey = () =>
  JSON.stringify([
    doc.value?.location_type,
    doc.value?.location || '',
    (doc.value?.hosts || []).map((h) => [h.user, h.meeting_link || '']),
  ])
const hostLinkProblems = (missing: boolean) =>
  showHostLinks.value && doc.value && hostLinksKey() !== savedHostLinks.value
    ? hostLinkErrors(doc.value.hosts, hostName, { missing })
    : []
const hostErrors = computed(() => hostLinkProblems(triedSave.value))
const hostGrid = computed(() =>
  showHostLinks.value ? 'grid-cols-[2fr_3fr_22px]' : 'grid-cols-[1fr_22px]',
)

function addHost(user: string | number | null) {
  if (!doc.value || !canEdit.value || !user) return
  doc.value.hosts.push({ user: String(user) })
  dirty.value = true
  if (showHostLinks.value)
    nextTick(() =>
      document
        .querySelector<HTMLInputElement>(
          `[data-host-link="${CSS.escape(String(user))}"]`,
        )
        ?.focus(),
    )
}

function removeHost(user: string) {
  if (!doc.value || !canEdit.value) return
  doc.value.hosts = doc.value.hosts.filter((h) => h.user !== user)
  dirty.value = true
}

function setHostLink(host: Row, link: string) {
  if (!canEdit.value) return
  host.meeting_link = link
  dirty.value = true
}

const reminderHint = __(
  'An email before the meeting, with links to reschedule or cancel.',
)
const reminderOptions = [
  { label: __('No reminder'), value: 'No reminder' },
  { label: __('1 hour before'), value: '1 hour before' },
  { label: __('1 day before'), value: '1 day before' },
]

// Google Calendar for this page's hosts: who hasn't connected, and where to do it
interface GoogleStatus {
  configured: boolean
  can_set_up: boolean
  unconnected: string[]
  my_calendar: string | null
}
const google = ref<GoogleStatus | null>(null)
const me = getUser().name

async function loadGoogleStatus() {
  const users = (doc.value?.hosts || []).map((h) => String(h.user))
  google.value = users.length
    ? await call('crm.api.settings.ui.google_status', { users }).catch(
        () => null,
      )
    : null
}
watch(() => doc.value?.hosts?.map((h) => h.user).join(), loadGoogleStatus, {
  immediate: true,
})
// back from connecting in the desk tab
onMounted(() => window.addEventListener('focus', loadGoogleStatus))
onBeforeUnmount(() => window.removeEventListener('focus', loadGoogleStatus))

const iNeedGoogle = computed(
  () => !!google.value?.configured && google.value.unconnected.includes(me),
)
const othersUnconnected = computed(() =>
  google.value?.configured
    ? google.value.unconnected
        .filter((u) => u !== me)
        .map((u) => getUser(u)?.full_name || u)
    : [],
)
// only Meet links need each host's Google Calendar
const googleNote = computed(() => {
  if (!google.value || doc.value?.location_type !== 'Google Meet') return ''
  if (!google.value.configured) {
    return google.value.can_set_up
      ? __(
          "Google isn't set up on this site. Set it up so hosts can connect Google Calendar: their Google meetings then block booked times, and bookings get Meet links.",
        )
      : ''
  }
  if (iNeedGoogle.value) {
    return __(
      'Connect Google Calendar to avoid double bookings and automatically generate Google Meet links for meetings.',
    )
  }
  return othersUnconnected.value.length
    ? __(
        'Hosts who connect Google Calendar avoid double bookings and automatically get Google Meet links for meetings.',
      )
    : ''
})
const googleAction = computed(() => {
  if (!google.value) return null
  if (!google.value.configured) {
    return google.value.can_set_up
      ? { label: __('Set up Google'), href: '/app/google-settings' }
      : null
  }
  if (!iNeedGoogle.value) return null
  return {
    label: __('Connect Google Calendar'),
    href: googleConnectHref(
      google.value.my_calendar,
      me,
      getUser().full_name || me,
    ),
  }
})

const dirty = ref(false)
const saving = ref(false)
const error = ref('')
const loadError = ref('')
const savedRoute = ref('')
// who may change the page is decided by the hosts as saved (validate_editor)
const savedHosts = ref<string[]>([])
const canEdit = computed(
  () => isManager() || savedHosts.value.includes(getUser().name),
)
let nextKey = 1

const durationOptions = [15, 20, 30, 45, 60, 90, 120].map((m) => ({
  label: __('{0} minutes', [m]),
  value: String(m),
}))
// 0 steps by the meeting's length and 'buffer' by meeting + buffer, so neither is listed twice
const intervalOptions = computed(() => {
  const duration = doc.value?.duration || 30
  const buffer = doc.value?.buffer || 0
  return [
    { label: __('{0} minutes (meeting length)', [duration]), value: '0' },
    ...(buffer > 0
      ? [
          {
            label: __('{0} minutes (meeting + buffer)', [duration + buffer]),
            value: 'buffer',
          },
        ]
      : []),
    ...[15, 30, 60]
      .filter((m) => m !== duration)
      .map((m) => ({ label: __('{0} minutes', [m]), value: String(m) })),
  ]
})
const intervalValue = computed(() => {
  if (
    !doc.value?.slot_interval &&
    doc.value?.slot_includes_buffer &&
    doc.value?.buffer
  )
    return 'buffer'
  return String(doc.value?.slot_interval || 0)
})
function setSlotStep(value: string) {
  set('slot_includes_buffer', value === 'buffer' ? 1 : 0)
  set('slot_interval', value === 'buffer' ? 0 : Number(value))
}
// Spells out the setting with sample times, e.g. "9:00, 9:30, 10:00"
const startTimesHint = computed(() => {
  const duration = doc.value?.duration || 30
  const step =
    doc.value?.slot_interval ||
    duration + (doc.value?.slot_includes_buffer ? doc.value?.buffer || 0 : 0)
  const times = [0, 1, 2].map((i) => {
    const m = 9 * 60 + i * step
    return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
  })
  return __(
    'Guests pick from {0}, {1}, {2} and so on. Each meeting is {3} minutes.',
    [...times, duration],
  )
})
const locationOptions = [
  'Google Meet',
  'Phone call',
  'In person',
  'Custom link',
].map((v) => ({ label: __(v), value: v }))
const timezoneOptions = computed(() => {
  let zones: string[]
  try {
    zones = Intl.supportedValuesOf('timeZone')
  } catch {
    zones = []
  }
  if (doc.value?.timezone && !zones.includes(doc.value.timezone)) {
    zones.unshift(doc.value.timezone)
  }
  return zones.map((z) => ({ label: z.replace(/_/g, ' '), value: z }))
})
onMounted(load)

async function load() {
  loadError.value = ''
  try {
    doc.value = await call('frappe.client.get', {
      doctype: 'CRM Booking Page',
      name: props.name,
    })
  } catch (e) {
    loadError.value =
      (e as { messages?: string[] })?.messages?.[0] ||
      __('Could not open this page')
    return
  }
  savedRoute.value = doc.value?.route || ''
  savedHosts.value = (doc.value?.hosts || []).map((h) => String(h.user))
  savedHostLinks.value = hostLinksKey()
  triedSave.value = false
  dirty.value = false
}

function set<K extends keyof BookingPageDoc>(
  field: K,
  value: BookingPageDoc[K],
) {
  if (!doc.value || !canEdit.value) return
  doc.value[field] = value
  dirty.value = true
}

function setRow(row: Row, field: string, value: RowValue) {
  if (!canEdit.value) return
  row[field] = value
  dirty.value = true
}

// Weekly hours

// A day can have more than one row, for split hours like 10–1 and 2–6
function hoursFor(day: string): Row[] {
  return dayHours(doc.value?.availability || [], day)
}

// the same checks the server runs on save, shown under the offending row
const hoursErrors = computed(() =>
  rowErrors(doc.value?.availability || [], WEEKDAYS),
)

function endTimeOptions(row: Row) {
  return endTimes(row.start_time)
}

function setTime(row: Row, field: 'start_time' | 'end_time', value: string) {
  if (!value) return
  if (field === 'start_time') {
    const moved = moveStart(row, value)
    setRow(row, 'start_time', moved.start_time)
    if (moved.end_time) setRow(row, 'end_time', moved.end_time)
    return
  }
  setRow(row, field, `${hhmm(value)}:00`)
}

function newRow(day: string, start: string, end: string): Row {
  return { _key: nextKey++, workday: day, start_time: start, end_time: end }
}

function toggleDay(day: string, on: boolean) {
  if (!doc.value || !canEdit.value) return
  const rows = doc.value.availability.filter((r) => r.workday !== day)
  if (on) rows.push(newRow(day, '09:00:00', '17:00:00'))
  doc.value.availability = rows
  dirty.value = true
}

// row actions show on hover, or on keyboard focus
const hoverAction =
  'opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100'

// the new range starts an hour after the day's last one ends
function addHours(day: string) {
  if (!doc.value || !canEdit.value) return
  const range = nextRange(hoursFor(day).at(-1))
  if (!range) {
    toast.info(__('No room for more hours on this day'))
    return
  }
  doc.value.availability.push(newRow(day, range[0], range[1]))
  dirty.value = true
}

function removeHoursRow(row: Row) {
  if (!doc.value || !canEdit.value) return
  doc.value.availability = doc.value.availability.filter((r) => r !== row)
  dirty.value = true
}

// "Copy times to": the days ticked take this day's hours, like Calendly
const copyTargets = ref<string[]>([])

function toggleCopyTarget(day: string, on: boolean) {
  copyTargets.value = on
    ? [...copyTargets.value, day]
    : copyTargets.value.filter((d) => d !== day)
}

function copyTimes(day: string) {
  if (!doc.value || !canEdit.value) return
  doc.value.availability = copyHours(
    doc.value.availability,
    day,
    copyTargets.value,
    newRow,
  )
  dirty.value = true
}

// Form

const formBuilder = ref<InstanceType<typeof FormBuilderPanel> | null>(null)
// a fresh panel reloads the saved form, which is how the phone's Discard resets it
const formKey = ref(0)
const recordLabel = computed(() =>
  doc.value?.document_type === 'CRM Deal' ? __('deal') : __('lead'),
)
// the page and its form save together from the header
const unsaved = computed(() => dirty.value || Boolean(formBuilder.value?.dirty))

// Saving

async function save() {
  if (!doc.value) return
  error.value = ''
  if (hostLinkProblems(true).length) {
    // the message sits under the hosts table, so bring it into view
    triedSave.value = true
    activeTab.value = 'details'
    return
  }
  saving.value = true
  try {
    // the form toasts its own errors
    if (formBuilder.value?.dirty && !(await formBuilder.value.save())) return
    if (!dirty.value) {
      toast.success(__('Booking page saved'))
      return
    }
    const order = (day: string) => WEEKDAYS.indexOf(day)
    doc.value.availability.sort(
      (a, b) =>
        order(a.workday) - order(b.workday) ||
        hhmm(a.start_time).localeCompare(hhmm(b.start_time)),
    )
    // the server keeps each row's idx, so renumber or the saved order stays the old one
    doc.value.availability.forEach((row, i) => (row.idx = i + 1))
    // once every host has a link, drop a shared link (never an address) so no host gets another's room
    if (
      doc.value.location_type === 'Custom link' &&
      /^https?:\/\//i.test(String(doc.value.location || '').trim()) &&
      doc.value.hosts.every((h) => String(h.meeting_link || '').trim())
    )
      doc.value.location = ''
    doc.value = await call('frappe.client.save', { doc: doc.value })
    savedRoute.value = doc.value?.route || ''
    savedHosts.value = (doc.value?.hosts || []).map((h) => String(h.user))
    savedHostLinks.value = hostLinksKey()
    triedSave.value = false
    dirty.value = false
    toast.success(__('Booking page saved'))
  } catch (e) {
    error.value =
      (e as { messages?: string[] })?.messages?.[0] ||
      __('Could not save the page')
  } finally {
    saving.value = false
  }
}

// the live page is at the saved route, not one still being typed
const publicUrl = computed(() =>
  savedRoute.value ? pageUrl(savedRoute.value) : '',
)
const embeddingDomains = computed(() =>
  (doc.value?.allowed_embedding_domains || '').split(/\s+/).filter(Boolean),
)
const invalidDomains = computed(() =>
  invalidEmbeddingDomains(doc.value?.allowed_embedding_domains),
)
const iframeSnippet = computed(() =>
  doc.value
    ? embedSnippet(publicUrl.value, savedRoute.value, doc.value.title)
    : '',
)

useSettingsSubpage({
  title: () => doc.value?.title || __('Booking Pages'),
  back: goBack,
})

useSettingsSaveBar({
  isDirty: () => canEdit.value && unsaved.value,
  saving: () => saving.value,
  save: () =>
    hoursErrors.value.size
      ? toast.error(__('Fix the hours marked in red first'))
      : save(),
  discard: () => {
    error.value = ''
    formKey.value++
    load()
  },
})

function openPage() {
  if (savedRoute.value) window.open(pageUrl(savedRoute.value), '_blank')
}

function goBack() {
  if (!unsaved.value) return emit('back')
  createDialog({
    title: __('Discard changes?'),
    message: __('Your changes to this page are not saved.'),
    size: 'sm',
    actions: [
      {
        label: __('Keep editing'),
        onClick: ({ close }: DialogContext) => close(),
      },
      {
        label: __('Discard'),
        variant: 'solid',
        theme: 'red',
        onClick: ({ close }: DialogContext) => {
          close()
          emit('back')
        },
      },
    ],
  })
}
</script>

<style scoped>
.bp-tabs :deep(> div) {
  overflow: visible;
}

/* same pinned tab bar as the web form builder */
.bp-tabs :deep([role='tablist']) {
  position: sticky;
  top: 0;
  z-index: 10;
  padding-left: 0;
  padding-right: 0;
  background-color: var(--surface-elevation-2);
}

@media (max-width: 639.98px) {
  .bp-tabs :deep([role='tablist']) {
    overflow-x: auto;
    scrollbar-width: none;
  }

  .bp-tabs :deep([role='tab']) {
    flex-shrink: 0;
  }
}
</style>
