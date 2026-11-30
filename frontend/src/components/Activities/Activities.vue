<template>
  <ActivityHeader
    v-model="activeTab"
    v-model:showFilesUploader="showFilesUploader"
    v-model:emailBox="emailBox"
    :title="title"
    :doc="doc"
    :modalRef="modalRef"
  />
  <FadedScrollableDiv class="flex flex-col h-full overflow-y-auto">
    <QuotationsList v-if="title == 'Quotations'" :deal="docname" />
    <div
      v-else-if="all_activities?.loading"
      class="flex flex-1 flex-col items-center justify-center gap-3 text-2xl-medium text-ink-gray-4"
    >
      <LoadingIndicator class="h-6 w-6" />
      <span>{{ __('Loading...') }}</span>
    </div>
    <div
      v-else-if="
        activities?.length || (messages.messages.length && title == 'WhatsApp')
      "
      class="activities"
    >
      <div v-if="title == 'WhatsApp' && messages.messages.length">
        <!-- `['{0}']` keeps the placeholder for MessageList: `__` throws on a placeholder without values -->
        <MessageList
          class="px-3 pb-4 sm:px-10"
          :messages="messages.messages"
          :loading="messages.loading"
          :sender-name="senderName"
          row-class="activity"
          :you-label="__('You')"
          :reacted-by-label="__('Reacted by')"
          :reply-label="__('Reply')"
          :replying-to-label="__('Replying to')"
          :react-label="__('React')"
          :failed-message-label="__('Failed to send message')"
          :today-label="__('Today')"
          :yesterday-label="__('Yesterday')"
          :flow-submitted-label="__('Form submitted')"
          :flow-sensitive-label="
            __('Hidden: the form marks this answer as sensitive')
          "
          :flow-yes-label="__('Yes')"
          :flow-no-label="__('No')"
          :flow-one-file-label="__('1 file')"
          :flow-files-label="__('{0} files', ['{0}'])"
          @reply="messages.setReplyTo"
          @react="
            ({ messageName, emoji }) => messages.react(messageName, emoji)
          "
        >
          <!--
            Incoming only. WhatsApp sends from one shared business number and the message
            carries no owner, so an outgoing avatar could only be a guess at which agent
            sent it.
          -->
          <template #avatar="{ message }">
            <Avatar
              v-if="message.direction === 'Incoming'"
              size="lg"
              :label="senderName"
              :image="doc.image"
            />
          </template>
        </MessageList>
      </div>
      <div
        v-else-if="title == 'Notes'"
        class="grid grid-cols-1 gap-4 px-3 pb-3 sm:px-10 sm:pb-5 lg:grid-cols-2 xl:grid-cols-3"
      >
        <div
          v-for="note in activities"
          :key="note.name"
          :id="note.name"
          @click="openNote(note, { edit: () => modalRef.showNote(note) })"
        >
          <NoteArea v-model="all_activities" :note="note" />
        </div>
      </div>
      <div v-else-if="title == 'Comments'" class="pb-5">
        <div v-for="(comment, i) in activities" :key="comment.name">
          <div
            class="activity grid grid-cols-[30px_minmax(auto,_1fr)] gap-2 px-3 sm:gap-4 sm:px-10"
          >
            <div
              class="z-0 relative flex justify-center before:absolute before:left-[50%] before:-z-[1] before:top-0 before:border-l before:border-outline-elevation-2"
              :class="
                i != activities.length - 1 ? 'before:h-full' : 'before:h-4'
              "
            >
              <div
                class="flex h-8 w-7 items-center justify-center bg-surface-base"
              >
                <CommentIcon class="text-ink-gray-8" />
              </div>
            </div>
            <CommentArea
              class="mb-4"
              :activity="comment"
              @reload="all_activities.reload()"
            />
          </div>
        </div>
      </div>
      <div v-else-if="title == 'Tasks'" class="px-3 pb-3 sm:px-10 sm:pb-5">
        <TaskArea :modalRef="modalRef" :tasks="activities" :doctype="doctype" />
      </div>
      <div v-else-if="title == 'Calls'" class="activity">
        <div v-for="(call, i) in activities" :key="call.name">
          <div
            class="activity grid grid-cols-[30px_minmax(auto,_1fr)] gap-4 px-3 sm:px-10"
          >
            <div
              class="z-0 relative flex justify-center before:absolute before:left-[50%] before:-z-[1] before:top-0 before:border-l before:border-outline-elevation-2"
              :class="
                i != activities.length - 1 ? 'before:h-full' : 'before:h-4'
              "
            >
              <div
                class="flex h-8 w-7 items-center justify-center bg-surface-base text-ink-gray-8"
              >
                <MissedCallIcon
                  v-if="call.status == 'No Answer'"
                  class="text-ink-red-7"
                />
                <DeclinedCallIcon v-else-if="call.status == 'Busy'" />
                <component
                  :is="
                    call.type == 'Incoming' ? InboundCallIcon : OutboundCallIcon
                  "
                  v-else
                />
              </div>
            </div>
            <CallArea class="mb-4" :activity="call" />
          </div>
        </div>
      </div>
      <div
        v-else-if="title == 'Attachments'"
        class="px-3 pb-3 sm:px-10 sm:pb-5"
      >
        <AttachmentArea
          :attachments="activities"
          @reload="all_activities.reload() && scroll()"
        />
      </div>
      <template v-else>
        <div
          v-for="(activity, i) in activities"
          :key="activity.name"
          class="activity px-3 sm:px-10"
          :class="
            ['Activity', 'Emails'].includes(title)
              ? 'grid grid-cols-[30px_minmax(auto,_1fr)] gap-2 sm:gap-4'
              : ''
          "
        >
          <div
            v-if="['Activity', 'Emails'].includes(title)"
            class="z-0 relative flex justify-center before:absolute before:left-[50%] before:-z-[1] before:top-0 before:border-l before:border-outline-elevation-2"
            :class="[
              i != activities.length - 1 ? 'before:h-full' : 'before:h-4',
            ]"
          >
            <div
              class="flex h-7 w-7 items-center justify-center bg-surface-base"
              :class="{
                'mt-2.5': ['communication'].includes(activity.activity_type),
                'bg-surface-base': ['added', 'removed', 'changed'].includes(
                  activity.activity_type,
                ),
                'h-8': [
                  'comment',
                  'communication',
                  'incoming_call',
                  'outgoing_call',
                ].includes(activity.activity_type),
              }"
            >
              <UserAvatar
                v-if="activity.activity_type == 'communication'"
                :user="activity.data.sender"
                size="md"
              />
              <MissedCallIcon
                v-else-if="
                  ['incoming_call', 'outgoing_call'].includes(
                    activity.activity_type,
                  ) && activity.status == 'No Answer'
                "
                class="text-ink-red-7"
              />
              <DeclinedCallIcon
                v-else-if="
                  ['incoming_call', 'outgoing_call'].includes(
                    activity.activity_type,
                  ) && activity.status == 'Busy'
                "
              />
              <component
                :is="activity.icon"
                v-else
                :class="
                  ['added', 'removed', 'changed'].includes(
                    activity.activity_type,
                  )
                    ? 'text-ink-gray-4'
                    : 'text-ink-gray-8'
                "
              />
            </div>
          </div>
          <div
            v-if="activity.activity_type == 'communication'"
            :id="activity.name"
            class="pb-5 mt-px"
          >
            <EmailArea
              :activity="activity"
              :emailBox="emailBox"
              :doctype="doctype"
              :docname="docname"
              @reload="all_activities.reload()"
            />
          </div>
          <div
            v-else-if="activity.activity_type == 'comment'"
            :id="activity.name"
            class="mb-4"
          >
            <CommentArea
              :activity="activity"
              @reload="all_activities.reload()"
            />
          </div>
          <div
            v-else-if="activity.activity_type == 'note'"
            class="mb-4 flex flex-col gap-0.5"
          >
            <div
              class="flex items-center justify-stretch gap-2 py-1.5 text-base"
            >
              <div
                v-if="activity.other_notes"
                class="inline-flex items-center flex-wrap gap-1.5 text-ink-gray-8 font-medium"
              >
                <span>{{
                  activity.show_others ? __('Hide') : __('Show')
                }}</span>
                <span>+{{ activity.other_notes.length + 1 }}</span>
                <span>{{ __('note updates from') }}</span>
                <span>{{ activity.owner_name }}</span>
                <Button
                  class="!size-4"
                  variant="ghost"
                  :icon="SelectIcon"
                  @click="activity.show_others = !activity.show_others"
                />
              </div>
              <div
                v-else
                class="inline-flex items-center flex-wrap gap-1.5 text-ink-gray-8"
              >
                <span class="font-medium">{{ activity.owner_name }}</span>
                <span class="text-ink-gray-5">{{
                  noteActionText[activity.data.action]
                }}</span>
                <button
                  class="font-medium hover:underline"
                  @click="viewNote(activity.data.note)"
                >
                  {{ activity.data.title }}
                </button>
              </div>
              <div class="ml-auto whitespace-nowrap">
                <TimelineTimestamp :date="activity.creation" />
              </div>
            </div>
            <template v-if="activity.other_notes && activity.show_others">
              <div
                v-for="a in sortByCreation([activity, ...activity.other_notes])"
                :key="a.name + a.data.action"
                class="flex items-center justify-stretch gap-2 py-1.5 text-base"
              >
                <div class="inline-flex items-center flex-wrap gap-1.5">
                  <span class="text-ink-gray-5">{{
                    noteActionText[a.data.action]
                  }}</span>
                  <button
                    class="font-medium text-ink-gray-8 hover:underline"
                    @click="viewNote(a.data.note)"
                  >
                    {{ a.data.title }}
                  </button>
                </div>
                <div class="ml-auto whitespace-nowrap">
                  <TimelineTimestamp :date="a.creation" />
                </div>
              </div>
            </template>
          </div>
          <div
            v-else-if="activity.activity_type == 'attachment_log'"
            :id="activity.name"
            class="mb-4 flex flex-col gap-2 py-1.5"
          >
            <div class="flex items-center justify-stretch gap-2 text-base">
              <div
                class="inline-flex items-center flex-wrap gap-1.5 text-ink-gray-8 font-medium"
              >
                <span class="font-medium">{{ activity.owner_name }}</span>
                <span class="text-ink-gray-5">{{
                  __(activity.data.type)
                }}</span>
                <a
                  v-if="activity.data.file_url"
                  :href="activity.data.file_url"
                  target="_blank"
                >
                  <span>{{ activity.data.file_name }}</span>
                </a>
                <span v-else>{{ activity.data.file_name }}</span>
                <span
                  v-if="activity.data.is_private"
                  class="lucide-lock size-3"
                  aria-hidden="true"
                />
              </div>
              <div class="ml-auto whitespace-nowrap">
                <TimelineTimestamp :date="activity.creation" />
              </div>
            </div>
          </div>
          <div
            v-else-if="
              activity.activity_type == 'incoming_call' ||
              activity.activity_type == 'outgoing_call'
            "
            class="mb-4"
          >
            <CallArea :activity="activity" />
          </div>
          <div v-else class="mb-4 flex flex-col gap-2 py-1.5">
            <div class="flex items-center justify-stretch gap-2 text-base">
              <div
                v-if="activity.other_versions"
                class="inline-flex flex-wrap gap-1.5 text-ink-gray-8 font-medium"
              >
                <span>{{
                  activity.show_others ? __('Hide') : __('Show')
                }}</span>
                <span> +{{ activity.other_versions.length + 1 }} </span>
                <span>{{ __('changes from') }}</span>
                <span>{{ activity.owner_name }}</span>
                <Button
                  class="!size-4"
                  variant="ghost"
                  :icon="SelectIcon"
                  @click="activity.show_others = !activity.show_others"
                />
              </div>
              <div
                v-else
                class="inline-flex items-center flex-wrap gap-1 text-ink-gray-5"
              >
                <span class="font-medium text-ink-gray-8">
                  {{ activity.owner_name }}
                </span>
                <span v-if="activity.type">{{ __(activity.type) }}</span>
                <span
                  v-if="activity.data?.field_label"
                  class="max-w-xs truncate font-medium text-ink-gray-8"
                >
                  {{ __(activity.data.field_label) }}
                </span>
                <span v-if="activity.value">{{ __(activity.value) }}</span>
                <span
                  v-if="activity.data?.old_value"
                  class="max-w-xs font-medium text-ink-gray-8"
                >
                  <div
                    v-if="activity.options == 'User'"
                    class="flex items-center gap-1"
                  >
                    <UserAvatar :user="activity.data.old_value" size="xs" />
                    {{ getUser(activity.data.old_value).full_name }}
                  </div>
                  <div v-else class="truncate">
                    {{ activity.data.old_value }}
                  </div>
                </span>
                <span v-if="activity.to">{{ __('to') }}</span>
                <span
                  v-if="activity.data?.value"
                  class="max-w-xs font-medium text-ink-gray-8"
                >
                  <div
                    v-if="activity.options == 'User'"
                    class="flex items-center gap-1"
                  >
                    <UserAvatar :user="activity.data.value" size="xs" />
                    {{ getUser(activity.data.value).full_name }}
                  </div>
                  <div v-else class="truncate">
                    {{ activity.data.value }}
                  </div>
                </span>
              </div>

              <div class="ml-auto whitespace-nowrap">
                <TimelineTimestamp :date="activity.creation" />
              </div>
            </div>
            <div
              v-if="activity.other_versions && activity.show_others"
              class="flex flex-col gap-0.5"
            >
              <div
                v-for="a in sortByCreation([
                  activity,
                  ...activity.other_versions,
                ])"
                :key="a.creation"
                class="flex items-start justify-stretch gap-2 py-1.5 text-base"
              >
                <div class="inline-flex flex-wrap gap-1 text-ink-gray-5">
                  <span
                    v-if="a.data?.field_label"
                    class="max-w-xs truncate text-ink-gray-5"
                  >
                    {{ __(a.data.field_label) }}
                  </span>
                  <span
                    class="lucide-arrow-right mx-1 h-4 w-4 text-ink-gray-5"
                    aria-hidden="true"
                  />
                  <span v-if="a.type">
                    {{ startCase(__(a.type)) }}
                  </span>
                  <span
                    v-if="a.data?.old_value"
                    class="max-w-xs font-medium text-ink-gray-8"
                  >
                    <div
                      v-if="a.options == 'User'"
                      class="flex items-center gap-1"
                    >
                      <UserAvatar :user="a.data.old_value" size="xs" />
                      {{ getUser(a.data.old_value).full_name }}
                    </div>
                    <div v-else class="truncate">
                      {{ a.data.old_value }}
                    </div>
                  </span>
                  <span v-if="a.to">{{ __('to') }}</span>
                  <span
                    v-if="a.data?.value"
                    class="max-w-xs font-medium text-ink-gray-8"
                  >
                    <div
                      v-if="a.options == 'User'"
                      class="flex items-center gap-1"
                    >
                      <UserAvatar :user="a.data.value" size="xs" />
                      {{ getUser(a.data.value).full_name }}
                    </div>
                    <div v-else class="truncate">
                      {{ a.data.value }}
                    </div>
                  </span>
                </div>

                <div class="ml-auto whitespace-nowrap">
                  <TimelineTimestamp :date="a.creation" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
    <div
      v-else-if="title == 'Data'"
      class="flex h-full min-h-0 flex-col overflow-hidden px-3 sm:px-10"
    >
      <DataFields
        v-model:fieldLayoutTabIndex="fieldLayoutTabIndex"
        v-model:fieldLayoutTabName="fieldLayoutTabName"
        :doctype="doctype"
        :docname="docname"
        @beforeSave="(data) => emit('beforeSave', data)"
        @afterSave="(data) => emit('afterSave', data)"
      />
    </div>
    <div
      v-else-if="title == 'WhatsApp' && messages.needsAccount && !holder"
      class="flex flex-1 flex-col px-3 sm:px-10"
    >
      <div class="min-h-12 grow" />
      <AccountChooser
        v-bind="accountChooserProps"
        v-on="accountChooserEvents"
      />
      <div class="min-h-12 grow-[2]" />
    </div>
    <EmptyState
      v-else-if="title == 'WhatsApp' && holder && !messages.loading"
      :name="__('WhatsApp')"
      :title="
        holder.readable
          ? __('Conversation continued on another {0}', [holderKind])
          : __('Conversation continued on another record')
      "
      :description="
        holder.readable
          ? ''
          : __('Replies to this number arrive on a record you cannot open.')
      "
      :icon="WhatsAppIcon"
      :top="top"
    >
      <template v-if="holder.readable" #description>
        {{ chatEmptyText[0]
        }}<router-link
          :to="holderRoute"
          class="text-p-base-medium text-ink-gray-8 hover:underline"
          >{{ holder.title }}</router-link
        >{{ chatEmptyText[1] }}
      </template>
      <template v-if="holder.readable" #actions>
        <Button
          v-if="doctype === 'CRM Lead'"
          :label="__('Change mobile number')"
          @click="showChangeMobileNumber = true"
        />
        <Button
          variant="solid"
          :label="__('Move chat to this {0}', [recordKind])"
          @click="moveHere"
        />
      </template>
    </EmptyState>
    <EmptyState
      v-else
      :title="emptyText"
      :description="emptyTextDescription"
      :icon="emptyTextIcon"
      :top="top"
    >
      <template v-if="title == 'WhatsApp'" #actions>
        <Button
          v-if="!hasMobileNumber && canAddMobileNumber"
          variant="solid"
          icon-left="lucide-plus"
          :label="__('Add mobile number')"
          @click="showAddMobileNumber = true"
        />
        <!-- a conversation can only start with a template, so an empty one has no composer -->
        <template v-else-if="hasMobileNumber && messages.account">
          <Button
            v-if="messages.chosenAccount"
            :label="__('Change number')"
            @click="messages.clearAccount"
          />
          <Button variant="solid" @click="showWhatsAppTemplates = true">
            <template #prefix>
              <EmailTemplateIcon class="h-4 w-4" />
            </template>
            <span>{{ __('Send Template') }}</span>
          </Button>
        </template>
      </template>
    </EmptyState>
  </FadedScrollableDiv>
  <div>
    <CommunicationArea
      v-if="['Emails', 'Comments', 'Activity'].includes(title)"
      ref="emailBox"
      v-model="doc"
      v-model:reload="reload_email"
      :doctype="doctype"
      @scroll="scroll"
    />
    <div
      v-if="title == 'WhatsApp' && !hasMobileNumber && messages.messages.length"
      class="mx-3 mb-2.5 flex items-center gap-2 rounded-6 bg-surface-gray-2 px-3 py-2 text-sm text-ink-gray-7 sm:mx-10"
    >
      <span
        class="lucide-info size-4 shrink-0 text-ink-amber-5"
        aria-hidden="true"
      />
      {{ __('Add a mobile number to send WhatsApp messages.') }}
    </div>
    <div
      v-else-if="title == 'WhatsApp' && holder && messages.messages.length"
      class="mx-3 mb-2.5 flex items-center gap-2 rounded-6 bg-surface-gray-2 px-3 py-2 text-sm text-ink-gray-7 sm:mx-10"
    >
      <span
        class="lucide-info size-4 shrink-0 text-ink-amber-5"
        aria-hidden="true"
      />
      <p v-if="holder.readable" class="min-w-0 flex-1 text-p-sm">
        {{ holderText[0]
        }}<router-link
          :to="holderRoute"
          class="text-p-sm-medium text-ink-gray-8 hover:underline"
          >{{ holder.title }}</router-link
        >{{ holderText[1] }}
      </p>
      <p v-else class="min-w-0 flex-1 text-p-sm">
        {{
          __(
            'This number is already in a chat on a record you cannot open, so its replies arrive there.',
          )
        }}
      </p>
      <Button
        v-if="holder.readable"
        size="sm"
        :label="__('Move chat to this {0}', [recordKind])"
        @click="moveHere"
      />
    </div>
    <MessageInput
      v-else-if="
        title == 'WhatsApp' &&
        chatChecked &&
        messages.messages.length &&
        !messages.needsAccount
      "
      v-bind="messages"
      class="mx-3 mb-2.5 sm:mx-10"
      :sender-name="senderName"
      :placeholder="__('Type your message here...')"
      :you-label="__('You')"
      :upload-document-label="__('Upload Document')"
      :upload-image-label="__('Upload Image')"
      :upload-video-label="__('Upload Video')"
      :caption-placeholder="__('Add a caption...')"
      :send-label="__('Send')"
      :replying-to-label="__('Replying to')"
      :dismiss-reply-label="__('Dismiss reply')"
      @send="onWhatsAppSent"
    >
      <template #leading-actions>
        <Button
          variant="ghost"
          :tooltip="__('Send Template')"
          :icon="EmailTemplateIcon"
          @click="showWhatsAppTemplates = true"
        />
      </template>
    </MessageInput>
    <AccountChooser
      v-else-if="title == 'WhatsApp' && messages.messages.length"
      class="mx-3 mb-2.5 border-t border-outline-gray-1 sm:mx-10"
      v-bind="accountChooserProps"
      v-on="accountChooserEvents"
    />
  </div>
  <WhatsAppTemplateSelectorModal
    v-if="whatsappEnabled"
    v-model="showWhatsAppTemplates"
    :doctype="doctype"
    :docname="docname"
    :doc="doc"
    :to="doc.mobile_no"
    :account="messages.account"
    @sent="onTemplateSent"
  />
  <AddMobileNumberModal
    v-if="whatsappEnabled && doctype === 'CRM Lead'"
    v-model="showChangeMobileNumber"
    :document="_document"
    :title="__('Change mobile number')"
  />
  <AddMobileNumberModal
    v-if="whatsappEnabled"
    v-model="showAddMobileNumber"
    :document="_document"
    :contact="primaryContact"
    @saved="onMobileNumberAdded"
  />
  <AllModals
    ref="modalRef"
    v-model="all_activities"
    :doctype="doctype"
    :doc="doc"
  />
  <FilesUploader
    v-model="showFilesUploader"
    :doctype="doctype"
    :docname="docname"
    @after="
      () => {
        all_activities.reload()
        changeTabTo('attachments')
      }
    "
  />
</template>
<script setup>
import ActivityHeader from '@/components/Activities/ActivityHeader.vue'
import EmailArea from '@/components/Activities/EmailArea.vue'
import CommentArea from '@/components/Activities/CommentArea.vue'
import CallArea from '@/components/Activities/CallArea.vue'
import NoteArea from '@/components/Activities/NoteArea.vue'
import { useNoteView } from '@/composables/noteView'
import TaskArea from '@/components/Activities/TaskArea.vue'
import AttachmentArea from '@/components/Activities/AttachmentArea.vue'
import QuotationsList from '@/components/Activities/QuotationsList.vue'
import DataFields from '@/components/Activities/DataFields.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import ActivityIcon from '@/components/Icons/ActivityIcon.vue'
import EmailIcon from '@/components/Icons/EmailIcon.vue'
import DetailsIcon from '@/components/Icons/DetailsIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import AttachmentIcon from '@/components/Icons/AttachmentIcon.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import EmailTemplateIcon from '@/components/Icons/EmailTemplateIcon.vue'
import LoadingIndicator from '@/components/Icons/LoadingIndicator.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import DotIcon from '@/components/Icons/DotIcon.vue'
import CommentIcon from '@/components/Icons/CommentIcon.vue'
import SelectIcon from '@/components/Icons/SelectIcon.vue'
import MissedCallIcon from '@/components/Icons/MissedCallIcon.vue'
import DeclinedCallIcon from '@/components/Icons/DeclinedCallIcon.vue'
import InboundCallIcon from '@/components/Icons/InboundCallIcon.vue'
import OutboundCallIcon from '@/components/Icons/OutboundCallIcon.vue'
import FadedScrollableDiv from '@/components/FadedScrollableDiv.vue'
import CommunicationArea from '@/components/CommunicationArea.vue'
import AddMobileNumberModal from '@/components/Modals/AddMobileNumberModal.vue'
import WhatsAppTemplateSelectorModal from '@/components/Modals/WhatsAppTemplateSelectorModal.vue'
import AllModals from '@/components/Activities/AllModals.vue'
import FilesUploader from '@/components/FilesUploader/FilesUploader.vue'
import TimelineTimestamp from '@/components/Activities/TimelineTimestamp.vue'
import { startCase } from '@/utils'
import { parseActivityHash } from '@/utils/activityHash'
import { globalStore } from '@/stores/global'
import { usersStore } from '@/stores/users'
import { useTimelinePreferences } from '@/composables/useTimelinePreferences'
import { whatsappEnabled } from '@/composables/whatsapp'
import { useChatElsewhere } from '@/composables/whatsappChatElsewhere'
import { useDocument } from '@/data/document'
import {
  AccountChooser,
  MessageInput,
  MessageList,
  useMessages,
} from '@whatsapp/ui'
import { subscribeToDoc } from '@framework/ui/socket'
import { useTelemetry } from '@framework/ui/telemetry'
import { Avatar, Button, createResource, toast } from 'frappe-ui'
import { useElementVisibility } from '@vueuse/core'
import {
  ref,
  computed,
  h,
  markRaw,
  watch,
  nextTick,
  onMounted,
  onBeforeUnmount,
} from 'vue'
import { useRoute } from 'vue-router'

const { $socket } = globalStore()
const { getUser } = usersStore()
const { capture } = useTelemetry()
const { isNewestFirst } = useTimelinePreferences()
const { openNote } = useNoteView()

function viewNote(name) {
  openNote({ name }, { edit: () => modalRef.value.showNote({ name }) })
}

const noteActionText = {
  added: __('added a note'),
  pinned: __('pinned the note'),
  unpinned: __('unpinned the note'),
}

const props = defineProps({
  doctype: { type: String, default: 'CRM Lead' },
  docname: { type: String, default: '' },
  tabs: { type: Array, default: () => [] },
})

const emit = defineEmits(['beforeSave', 'afterSave'])

const route = useRoute()

const reload = defineModel('reload', { type: Boolean, default: false })
const activeTab = defineModel('activeTab', {
  type: String,
  default: 'activity',
})

const { document: _document } = useDocument(props.doctype, props.docname)

const doc = computed(() => _document.doc || {})

const reload_email = ref(false)
const modalRef = ref(null)
const showFilesUploader = ref(false)
const fieldLayoutTabIndex = ref(0)
const fieldLayoutTabName = ref('')

const title = computed(
  () =>
    props.tabs?.find((tab) => tab.value === activeTab.value)?.name ||
    'Activity',
)

const changeTabTo = (tabName) => {
  if (!props.tabs?.some((tab) => tab.value === tabName)) return
  activeTab.value = tabName
}

// Data loads after mount, so the first load is what lands on a linked row.
let linkedRowOnLoad = linkedRow(route.hash)

const all_activities = createResource({
  url: 'crm.api.activities.get_activities',
  params: { name: props.docname },
  cache: ['activity', props.docname],
  auto: true,
  transform: ([versions, calls, notes, tasks, attachments]) => {
    return { versions, calls, notes, tasks, attachments }
  },
  onSuccess: () =>
    nextTick(() => {
      scroll(linkedRowOnLoad)
      linkedRowOnLoad = null
    }),
  onError: (error) => {
    toast.error(error.messages?.[0] || __('Failed to load activities'))
  },
})

const showWhatsAppTemplates = ref(false)
const showAddMobileNumber = ref(false)
const showChangeMobileNumber = ref(false)
const hasMobileNumber = computed(() => Boolean(doc.value?.mobile_no))

// shares Deal.vue's cache, so it is the list the deal's side panel shows
const dealContacts =
  props.doctype === 'CRM Deal'
    ? createResource({
        url: 'crm.fcrm.doctype.crm_deal.api.get_deal_contacts',
        params: { name: props.docname },
        cache: ['deal_contacts', props.docname],
        auto: true,
      })
    : null
// a deal copies its number from the primary contact, so the number is added there
const primaryContact = computed(
  () => dealContacts?.data?.find((contact) => contact.is_primary)?.name || '',
)
const canAddMobileNumber = computed(
  () => props.doctype === 'CRM Lead' || Boolean(primaryContact.value),
)

function onMobileNumberAdded() {
  if (!dealContacts) return
  dealContacts.reload()
  if (!_document.isDirty) _document.reload()
}

const references = computed(() => {
  const list = [[props.doctype, props.docname]]
  // a Deal also shows the messages logged against the Lead it was converted from
  if (props.doctype === 'CRM Deal' && doc.value?.lead)
    list.push(['CRM Lead', doc.value.lead])
  return list
})

const senderName = computed(
  () =>
    [doc.value?.first_name, doc.value?.last_name].filter(Boolean).join(' ') ||
    doc.value?.lead_name ||
    doc.value?.mobile_no ||
    __('Contact'),
)

const messages = useMessages({
  references,
  to: () => doc.value?.mobile_no,
  enabled: whatsappEnabled,
})

// the server looks up the chat of the saved number, not the one being edited
const savedNumber = computed(() =>
  whatsappEnabled.value
    ? (_document.originalDoc ?? _document.doc)?.mobile_no || ''
    : '',
)
const {
  holder,
  holderKind,
  holderRoute,
  holderText,
  emptyText: chatEmptyText,
  recordKind,
  checked: chatChecked,
  moveHere,
} = useChatElsewhere({
  doctype: props.doctype,
  docname: props.docname,
  number: savedNumber,
  onMoved: () => messages.reload(),
})

const accountChooserProps = computed(() => ({
  accounts: messages.accounts,
  recipientName: senderName.value,
  titleLabel: __('Message {0} on WhatsApp', ['{0}']),
  descriptionLabel: __(
    'Choose the number to send from. Replies come back to the same number.',
  ),
  defaultAccount: messages.defaultAccount,
  canSetDefault: messages.canSetDefault,
  defaultLabel: __('Default'),
  setDefaultLabel: __('Use this number by default'),
}))
const accountChooserEvents = {
  setDefault: (name) => messages.setDefaultAccount(name),
  choose: (name) => messages.chooseAccount(name),
}

watch(
  () => messages.error,
  (error) => {
    if (error) toast.error(error.messages?.[0] || error.message || __('Error'))
  },
)

watch(
  () => messages.messages.length,
  () => nextTick(() => scroll()),
)

// counted, so leaving here does not drop the WhatsApp thread sharing this room out of it
let leaveRoom = () => {}

onBeforeUnmount(() => {
  $socket.off('docinfo_update', handleDocinfoUpdate)
  leaveRoom()
})

onMounted(() => {
  leaveRoom = subscribeToDoc($socket, props.doctype, props.docname)
  $socket.on('docinfo_update', handleDocinfoUpdate)

  nextTick(() => {
    const hash = route.hash.slice(1) || null
    let tabNames = props.tabs?.map((tab) => tab.name)
    if (!tabNames?.includes(hash)) {
      scroll(hash)
    }
  })
})

// A hash change no longer remounts the page, so links that point at an
// activity on the page already open (like a mention notification) scroll here.
watch(
  () => route.hash,
  (hash) => parseActivityHash(hash).anchor && scrollToHash(hash),
)

function linkedRow(hash) {
  const { anchor } = parseActivityHash(hash)
  if (!anchor || props.tabs?.some((tab) => tab.value === anchor)) return null
  return anchor
}

function scrollToHash(hash) {
  const id = parseActivityHash(hash).anchor || null
  let tabNames = props.tabs?.map((tab) => tab.name)
  if (!tabNames?.includes(id)) {
    scroll(id)
  }
}

function handleDocinfoUpdate({ doc, key }) {
  // 'comments' covers comment activity; 'communications' covers new/updated
  // emails (e.g. a reply arriving, or a read-receipt coming in) so the
  // timeline reflects them live instead of only after a manual reload.
  if (key !== 'comments' && key !== 'communications') return
  if (doc.reference_doctype !== props.doctype) return
  if (doc.reference_name !== props.docname) return

  all_activities.reload()
  _document.reload()
}

function onTemplateSent() {
  capture('send_whatsapp_template', { doctype: props.doctype })
  messages.reload()
}

function onWhatsAppSent(payload) {
  capture(payload.attach ? 'whatsapp_upload_file' : 'whatsapp_send_message')
  scroll()
}

function get_activities() {
  if (!all_activities.data?.versions) return []
  if (!all_activities.data?.calls.length)
    return all_activities.data.versions || []
  return [...all_activities.data.versions, ...all_activities.data.calls]
}

const activities = computed(() => {
  let _activities = []
  if (title.value == 'Activity') {
    _activities = get_activities()
  } else if (title.value == 'Emails') {
    if (!all_activities.data?.versions) return []
    _activities = all_activities.data.versions.filter(
      (activity) => activity.activity_type === 'communication',
    )
  } else if (title.value == 'Comments') {
    if (!all_activities.data?.versions) return []
    _activities = all_activities.data.versions.filter(
      (activity) => activity.activity_type === 'comment',
    )
  } else if (title.value == 'Calls') {
    if (!all_activities.data?.calls) return []
    return sortByCreation(all_activities.data.calls, isNewestFirst.value)
  } else if (title.value == 'Tasks') {
    if (!all_activities.data?.tasks) return []
    return sortByModified(all_activities.data.tasks)
  } else if (title.value == 'Notes') {
    if (!all_activities.data?.notes) return []
    // pinned notes first, then newest; sort a copy so the source list isn't reordered
    return [...all_activities.data.notes].sort(
      (a, b) =>
        (b.pinned || 0) - (a.pinned || 0) ||
        new Date(b.modified) - new Date(a.modified),
    )
  } else if (title.value == 'Attachments') {
    if (!all_activities.data?.attachments) return []
    return sortByModified(all_activities.data.attachments)
  }

  _activities.forEach((activity) => {
    activity.icon = timelineIcon(activity.activity_type, activity.is_lead)

    if (
      activity.activity_type == 'incoming_call' ||
      activity.activity_type == 'outgoing_call' ||
      activity.activity_type == 'communication'
    )
      return

    update_activities_details(activity)

    if (activity.other_versions) {
      activity.show_others = false
      activity.other_versions.forEach((other_version) => {
        update_activities_details(other_version)
      })
    }
  })
  return sortByCreation(_activities, isNewestFirst.value)
})

function sortByCreation(list, newestFirst = false) {
  // Direction comes from the comparator operand order (like sortByModified),
  // not .reverse(). A consistent comparator keeps .sort() idempotent, so
  // sorting the reactive array in place doesn't re-trigger this computed.
  return list.sort((a, b) =>
    newestFirst
      ? new Date(b.creation) - new Date(a.creation)
      : new Date(a.creation) - new Date(b.creation),
  )
}
function sortByModified(list) {
  return list.sort((b, a) => new Date(a.modified) - new Date(b.modified))
}

function update_activities_details(activity) {
  activity.owner_name = getUser(activity.owner).full_name
  activity.type = ''
  activity.value = ''
  activity.to = ''

  if (activity.activity_type == 'creation') {
    activity.type = activity.data
  } else if (activity.activity_type == 'added') {
    activity.type = 'added'
    activity.value = 'as'
  } else if (activity.activity_type == 'removed') {
    activity.type = 'removed'
    activity.value = 'value'
  } else if (activity.activity_type == 'changed') {
    activity.type = 'changed'
    activity.value = 'from'
    activity.to = 'to'
  }
}

const top = computed(() => {
  if (['Activity', 'Emails', 'Comments'].includes(title.value)) {
    return '32.3%'
  }
  return '30%'
})

const emptyText = computed(() => {
  let text = __('No Activities Found')
  if (title.value == 'Emails') {
    text = __('No Emails Found')
  } else if (title.value == 'Comments') {
    text = __('No Comments Found')
  } else if (title.value == 'Data') {
    text = __('No Data Fields Added Yet')
  } else if (title.value == 'Calls') {
    text = __('No Call History')
  } else if (title.value == 'Notes') {
    text = __('No Notes Found')
  } else if (title.value == 'Tasks') {
    text = __('No Tasks Found')
  } else if (title.value == 'Attachments') {
    text = __('No Attachments Found')
  } else if (title.value == 'WhatsApp') {
    text = hasMobileNumber.value
      ? __('No WhatsApp messages yet')
      : __('No mobile number')
  }
  return text
})

const emptyTextDescription = computed(() => {
  let description = __(
    'There are no activities to display here. Go ahead and make some changes.',
  )
  if (title.value == 'Emails') {
    description = __(
      'No emails found in your inbox. New messages will appear here soon.',
    )
  } else if (title.value == 'Comments') {
    description = __('Be the first to add one.')
  } else if (title.value == 'Data') {
    description = __('No data fields have been added yet.')
  } else if (title.value == 'Calls') {
    description = __(
      'No recent calls to display. Log a call or call someone now!',
    )
  } else if (title.value == 'Notes') {
    description = __(
      'Nothing here for now. Add a note to keep track of things.',
    )
  } else if (title.value == 'Tasks') {
    description = __(
      'Nothing to do at the moment. Start organizing by adding one here.',
    )
  } else if (title.value == 'Attachments') {
    description = __(
      'No files have been attached yet. Upload files to see them here.',
    )
  } else if (title.value == 'WhatsApp') {
    if (hasMobileNumber.value) {
      description = __('Send a template to start the conversation.')
    } else if (canAddMobileNumber.value) {
      description = __('Add a mobile number to start a WhatsApp conversation.')
    } else {
      description = __(
        'Add a primary contact to this deal to message them on WhatsApp.',
      )
    }
  }
  return description
})

const emptyTextIcon = computed(() => {
  let icon = ActivityIcon
  if (title.value == 'Emails') {
    icon = EmailIcon
  } else if (title.value == 'Comments') {
    icon = CommentIcon
  } else if (title.value == 'Data') {
    icon = DetailsIcon
  } else if (title.value == 'Calls') {
    icon = PhoneIcon
  } else if (title.value == 'Notes') {
    icon = NoteIcon
  } else if (title.value == 'Tasks') {
    icon = TaskIcon
  } else if (title.value == 'Attachments') {
    icon = AttachmentIcon
  } else if (title.value == 'WhatsApp') {
    icon = WhatsAppIcon
  }
  return h(icon, { class: 'text-ink-gray-4' })
})

function timelineIcon(activity_type, is_lead) {
  let icon
  switch (activity_type) {
    case 'creation':
      icon = is_lead ? LeadsIcon : DealsIcon
      break
    case 'deal':
      icon = DealsIcon
      break
    case 'comment':
      icon = CommentIcon
      break
    case 'incoming_call':
      icon = InboundCallIcon
      break
    case 'outgoing_call':
      icon = OutboundCallIcon
      break
    case 'attachment_log':
      icon = AttachmentIcon
      break
    case 'note':
      icon = NoteIcon
      break
    default:
      icon = DotIcon
  }

  return markRaw(icon)
}

const emailBox = ref(null)

watch([reload, reload_email], ([reload_value, reload_email_value]) => {
  if (reload_value || reload_email_value) {
    all_activities.reload()
    _document.reload()
    reload.value = false
    reload_email.value = false
  }
})

function scroll(hash) {
  if (['tasks', 'notes'].includes(route.hash?.slice(1))) return
  setTimeout(() => {
    let el
    if (!hash) {
      let e = document.getElementsByClassName('activity')
      el = isNewestFirst.value ? e[0] : e[e.length - 1]
    } else {
      el = document.getElementById(hash)
    }
    if (el && !useElementVisibility(el).value) {
      el.scrollIntoView({ behavior: 'smooth' })
      el.focus()
    }
  }, 500)
}

defineExpose({ emailBox, all_activities, changeTabTo, modalRef })
</script>
