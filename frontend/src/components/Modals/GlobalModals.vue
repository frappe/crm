<template>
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
  <MentionHoverCard />
  <FieldLayoutDialogContainer />
  <ActionFormDialogs />
  <ComponentDialogs />
  <CommandPalette />
  <FloatingEmailWriter />
</template>
<script setup>
import CommandPalette from '@/components/CommandPalette/CommandPalette.vue'
import FloatingEmailWriter from '@/components/FloatingEmailWriter.vue'
import FieldLayoutDialogContainer from '@/components/Modals/FieldLayoutDialogContainer.vue'
import ActionFormDialogs from '@/components/Modals/ActionFormDialogs.vue'
import ComponentDialogs from '@/components/Modals/ComponentDialogs.vue'
import ChangePasswordModal from '@/components/Modals/ChangePasswordModal.vue'
import QuickEntryModal from '@/components/Modals/QuickEntryModal.vue'
import AboutModal from '@/components/Modals/AboutModal.vue'
import TrialFeedbackModal from '@/components/Modals/TrialFeedbackModal.vue'
import MentionHoverCard from '@/components/MentionHoverCard.vue'
import {
  showQuickEntryModal,
  quickEntryProps,
  showAboutModal,
  showChangePasswordModal,
  showTrialFeedbackModal,
} from '@/composables/modals'
</script>
