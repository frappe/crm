<template>
  <CreateDocumentModal
    v-if="showCreateDocumentModal"
    v-model="showCreateDocumentModal"
    :doctype="createDocumentDoctype"
    :data="createDocumentData"
    @callback="(data) => createDocumentCallback(data)"
  />
  <QuickEntryModal
    v-if="showQuickEntryModal"
    v-model="showQuickEntryModal"
    v-bind="quickEntryProps"
  />
  <ChangePasswordModal
    v-if="showChangePasswordModal"
    v-model="showChangePasswordModal"
  />
  <AboutModal v-model="showAboutModal" />
  <TrialFeedbackModal
    v-if="showTrialFeedbackModal"
    v-model="showTrialFeedbackModal"
  />
<<<<<<< HEAD
  <NoteViewModal v-if="showNoteView" />
=======
  <ExploreDialog />
>>>>>>> caab28b (fix: avoid a conflict in global modals)
  <MentionHoverCard />
  <FieldLayoutDialogContainer />
  <CommandPalette />
  <FloatingEmailWriter />
</template>
<script setup>
import CommandPalette from '@/components/CommandPalette/CommandPalette.vue'
import FloatingEmailWriter from '@/components/FloatingEmailWriter.vue'
import FieldLayoutDialogContainer from '@/components/Modals/FieldLayoutDialogContainer.vue'
import ChangePasswordModal from '@/components/Modals/ChangePasswordModal.vue'
import CreateDocumentModal from '@/components/Modals/CreateDocumentModal.vue'
import QuickEntryModal from '@/components/Modals/QuickEntryModal.vue'
import AboutModal from '@/components/Modals/AboutModal.vue'
import ExploreDialog from '@/components/Explore/ExploreDialog.vue'
import TrialFeedbackModal from '@/components/Modals/TrialFeedbackModal.vue'
import NoteViewModal from '@/components/Modals/NoteViewModal.vue'
import MentionHoverCard from '@/components/MentionHoverCard.vue'
import { useNoteView } from '@/composables/noteView'
import {
  showCreateDocumentModal,
  createDocumentDoctype,
  createDocumentData,
  createDocumentCallback,
} from '@/composables/document'
import {
  showQuickEntryModal,
  quickEntryProps,
  showAboutModal,
  showChangePasswordModal,
  showTrialFeedbackModal,
} from '@/composables/modals'

const { show: showNoteView } = useNoteView()
</script>
