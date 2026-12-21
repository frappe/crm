<template>
  <div>
    <div
      v-if="failure"
      class="flex min-h-10 flex-wrap items-center gap-x-2 text-base"
      :class="failure.cancelled ? 'text-ink-gray-6' : 'text-ink-red-4'"
      role="alert"
    >
      {{ failure.message }}
      <a
        v-if="failure.helpLink"
        :href="failure.helpLink"
        target="_blank"
        rel="noopener"
        class="text-ink-gray-8 underline"
      >
        {{ __('How to turn it on') }}
      </a>
    </div>
    <ErrorMessage v-if="piece.error" :message="piece.error" />
    <!-- pulled 8px in like the mail providers, so each stage's first row sits in one place -->
    <div
      v-if="oneClickButtons.length"
      class="-ms-2 flex flex-wrap items-center gap-2"
      :class="(failure || piece.error) && 'mt-5'"
    >
      <Button
        v-for="button in oneClickButtons"
        :key="button.service"
        :variant="button.variant"
        :label="button.label"
        :loading="piece.connecting === button.service"
        :disabled="Boolean(piece.connecting) || isBusy"
        @click="email.signInWith(button)"
      >
        <template #prefix>
          <img
            :src="emailIcon[button.formService]"
            alt=""
            class="size-4 object-contain"
          />
        </template>
      </Button>
    </div>
    <PieceActions class="mt-5">
      <Button
        variant="ghost"
        :label="__('Use another email')"
        :disabled="Boolean(piece.connecting)"
        @click="email.openForm()"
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
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import { emailIcon } from '@/components/Settings/emailConfig'
import { Button, ErrorMessage } from 'frappe-ui'
import { computed, inject } from 'vue'

const email = inject('emailPiece')
const { piece, oneClickButtons, isChange, isBusy } = email
const failure = computed(() => piece.signInFailure)
</script>
