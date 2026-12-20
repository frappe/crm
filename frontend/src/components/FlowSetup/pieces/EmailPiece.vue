<template>
  <div class="pt-2">
    <EmailConnect v-if="piece.stage === 'connect'" />
    <EmailGmail v-else-if="piece.stage === 'gmail'" />
    <EmailAccountForm v-else-if="piece.stage === 'form'" />
    <EmailCandidates v-else-if="piece.stage === 'pick'" />
    <template v-else-if="piece.stage === 'reading'">
      <ErrorMessage v-if="piece.error" :message="piece.error" />
      <div
        v-else
        class="flex min-h-10 items-center gap-3 text-base text-ink-gray-5"
        role="status"
      >
        <LoadingIndicator class="size-4" />
        {{ __('Reading your inbox') }}
      </div>
      <div
        class="mt-5 flex flex-wrap items-center gap-2"
        :class="!piece.retry && '-mb-2 -ms-2'"
      >
        <Button
          v-if="piece.retry"
          variant="solid"
          :label="__('Try again')"
          @click="piece.retry()"
        />
        <Button
          v-else-if="piece.account"
          variant="ghost"
          :label="__('Don\'t wait')"
          @click="email.stopWaiting()"
        />
        <Button
          v-if="isChange"
          variant="ghost"
          :label="__('Keep it as it was')"
          @click="email.keepAsItWas()"
        />
        <Button
          v-else
          variant="ghost"
          :label="__('Skip email')"
          :disabled="isBusy"
          @click="email.skip()"
        />
      </div>
    </template>
    <!-- loading: holds the piece's first row until it knows where to start -->
    <div v-else class="min-h-10" />
  </div>
</template>

<script setup>
import EmailAccountForm from './email/EmailAccountForm.vue'
import EmailCandidates from './email/EmailCandidates.vue'
import EmailConnect from './email/EmailConnect.vue'
import EmailGmail from './email/EmailGmail.vue'
import { useEmailPiece } from './email/useEmailPiece'
import { Button, ErrorMessage, LoadingIndicator } from 'frappe-ui'
import { onMounted, provide } from 'vue'

const email = useEmailPiece()
const { piece, isChange, isBusy } = email
provide('emailPiece', email)

onMounted(email.start)
</script>
