<template>
  <!-- a stage's first 40px row sits 16px in; a row of buttons adds its own 10px -->
  <div class="pt-1.5">
    <EmailConnect v-if="piece.stage === 'connect'" />
    <EmailGmail v-else-if="piece.stage === 'gmail'" />
    <EmailAccountForm v-else-if="piece.stage === 'form'" />
    <EmailCandidates v-else-if="piece.stage === 'pick'" />
    <template v-else-if="piece.stage === 'reading'">
      <PieceStatus
        v-if="piece.error"
        state="failed"
        :text="piece.error"
        :on-retry="piece.retry"
      />
      <PieceStatus v-else state="loading" :text="__('Reading your inbox')" />
      <PieceActions class="mt-5" :skip="__('Skip email')" :disabled="isBusy">
        <Button
          v-if="!piece.retry && piece.account"
          variant="ghost"
          :label="__('Don\'t wait')"
          @click="email.stopWaiting()"
        />
      </PieceActions>
    </template>
    <!-- loading: holds the piece's first row until it knows where to start -->
    <div v-else class="min-h-10" />
  </div>
</template>

<script setup>
import PieceActions from './PieceActions.vue'
import PieceStatus from './PieceStatus.vue'
import EmailAccountForm from './email/EmailAccountForm.vue'
import EmailCandidates from './email/EmailCandidates.vue'
import EmailConnect from './email/EmailConnect.vue'
import EmailGmail from './email/EmailGmail.vue'
import { useEmailPiece } from './email/useEmailPiece'
import { Button } from 'frappe-ui'
import { onMounted, provide } from 'vue'

const email = useEmailPiece()
const { piece, isBusy } = email
provide('emailPiece', email)

onMounted(email.start)
</script>
