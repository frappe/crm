<template>
  <CustomizeDialogHost />
  <ChangePasswordModal
    v-if="showChangePasswordModal"
    v-model="showChangePasswordModal"
  />
  <AboutModal v-model="showAboutModal" />
  <TrialFeedbackModal
    v-if="showTrialFeedbackModal"
    v-model="showTrialFeedbackModal"
  />
  <ExploreDialog />
  <MentionHoverCard />
  <FieldLayoutDialogContainer />
  <ActionFormDialogs />
  <ComponentDialogs />
  <CommandPalette />
  <FloatingEmailWriter />
  <!-- a call's windows and its pill float over every page -->
  <CallUI />
</template>
<script setup>
import CommandPalette from '@/components/CommandPalette/CommandPalette.vue'
import CustomizeDialogHost from '@/components/CustomizeDialog/CustomizeDialogHost.vue'
import FloatingEmailWriter from '@/components/FloatingEmailWriter.vue'
import CallUI from '@/components/Telephony/CallUI.vue'
import FieldLayoutDialogContainer from '@/components/Modals/FieldLayoutDialogContainer.vue'
import ActionFormDialogs from '@/components/Modals/ActionFormDialogs.vue'
import ComponentDialogs from '@/components/Modals/ComponentDialogs.vue'
import ChangePasswordModal from '@/components/Modals/ChangePasswordModal.vue'
import AboutModal from '@/components/Modals/AboutModal.vue'
import ExploreDialog from '@/components/Explore/ExploreDialog.vue'
import TrialFeedbackModal from '@/components/Modals/TrialFeedbackModal.vue'
import MentionHoverCard from '@/components/MentionHoverCard.vue'
import {
  showAboutModal,
  showChangePasswordModal,
  showTrialFeedbackModal,
} from '@/composables/modals'
</script>
