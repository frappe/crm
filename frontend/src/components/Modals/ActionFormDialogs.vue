<!-- Every open page script action form (utils/actionForm). -->
<template>
  <ActionFormDialog
    v-for="entry in actionForms"
    :key="entry.key"
    :form="entry.form"
    :values="entry.values"
    :title="entry.title"
    :submit="entry.submit"
    @resolve="entry.resolve"
  />
</template>

<script setup>
import ActionFormDialog from '@/components/Modals/ActionFormDialog.vue'
import { actionForms } from '@/utils/actionForm'
</script>
