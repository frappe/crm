<template>
  <div class="flex h-dvh w-screen flex-col">
    <div class="flex min-h-0 flex-1 flex-col overflow-auto bg-surface-base">
      <MobileAppHeader />
      <slot />
    </div>
    <PhoneNavigation />
    <GlobalModals />
    <Settings />
  </div>
</template>
<script setup>
import MobileAppHeader from '@/components/Mobile/MobileAppHeader.vue'
import PhoneNavigation from '@/components/Mobile/PhoneNavigation.vue'
import GlobalModals from '@/components/Modals/GlobalModals.vue'
import Settings from '@/components/Settings/Settings.vue'
import { useFieldActions } from '@/composables/fieldActions'
import { availabilityStore } from '@/stores/availability'
import { FieldActionsKey } from '@framework/ui/components/Fields'
import { provide } from 'vue'

// listen for status changes from the start, not only once a picker opens
availabilityStore()

provide(FieldActionsKey, useFieldActions())
</script>
