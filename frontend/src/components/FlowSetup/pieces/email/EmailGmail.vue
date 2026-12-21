<template>
  <!-- the address label's small text sits 16px down like the other stages -->
  <form novalidate :class="!wrongMailbox && 'pt-1.5'" @submit.prevent="submit">
    <div
      v-if="wrongMailbox"
      class="flex min-h-10 items-center text-base text-ink-red-4"
      role="alert"
    >
      {{ __('You signed in with another Google account.') }}
      {{
        __("That isn't the address you entered. Sign in with {0}.", [
          piece.gmail.email,
        ])
      }}
    </div>
    <ErrorMessage v-if="piece.error" class="mb-2" :message="piece.error" />
    <TextInput
      v-model="address"
      class="w-80"
      type="email"
      size="md"
      :label="__('Gmail or Google Workspace address')"
      placeholder="sara@example.com"
      :error="invalid ? __('Enter a valid email address') : undefined"
      :disabled="Boolean(piece.connecting)"
      autofocus
    >
      <template #prefix>
        <img :src="emailIcon.GMail" alt="" class="size-4 object-contain" />
      </template>
    </TextInput>
    <PieceActions class="mt-5">
      <Button
        type="submit"
        variant="solid"
        :label="__('Continue')"
        :icon-right="kind === 'company' ? 'lucide-arrow-up-right' : undefined"
        :loading="piece.connecting === 'GMail'"
      />
      <Button
        variant="ghost"
        :label="__('Back')"
        :disabled="Boolean(piece.connecting)"
        @click="email.openConnect()"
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
        :disabled="Boolean(piece.connecting) || isBusy"
        @click="email.skip()"
      />
      <span
        v-if="kind === 'personal'"
        class="ms-auto text-base text-ink-gray-5"
      >
        {{ __("Next, you'll paste your app password.") }}
      </span>
    </PieceActions>
  </form>
</template>

<script setup>
import PieceActions from '../PieceActions.vue'
import { emailIcon } from '@/components/Settings/emailConfig'
import { getGmailKind } from './emailPiece'
import { Button, ErrorMessage, TextInput } from 'frappe-ui'
import { computed, inject, ref } from 'vue'

const email = inject('emailPiece')
const { piece, isChange, isBusy } = email

const address = ref(piece.gmail?.email ?? '')
const submitted = ref(false)
const kind = computed(() => getGmailKind(address.value))
const invalid = computed(() => submitted.value && !kind.value)
// the kit's message holds until the address changes
const wrongMailbox = computed(
  () => piece.gmail?.wrongMailbox && address.value === piece.gmail.email,
)

function submit() {
  submitted.value = true
  if (!kind.value || piece.connecting) return
  email.continueWithGmail(address.value)
}
</script>
