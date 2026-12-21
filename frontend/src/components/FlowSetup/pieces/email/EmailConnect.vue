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
    <PieceStatus v-if="piece.error" state="failed" :text="piece.error" />
    <div
      v-if="oneClickButtons.length"
      class="flex flex-wrap items-center gap-2"
      :class="failure || piece.error ? 'mt-1' : 'mt-2.5'"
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
    <PieceActions class="mt-5" :skip="__('Skip email')" :disabled="isBusy">
      <Button
        variant="ghost"
        :label="__('Use another email')"
        :disabled="Boolean(piece.connecting)"
        @click="email.openForm()"
      />
    </PieceActions>
  </div>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import PieceStatus from '../PieceStatus.vue'
import { emailIcon } from '@/components/Settings/emailConfig'
import { Button } from 'frappe-ui'
import { computed, inject } from 'vue'

const email = inject('emailPiece')
const { piece, oneClickButtons, isBusy } = email
const failure = computed(() => piece.signInFailure)
</script>
