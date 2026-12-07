<!-- The Leads and Deals routes: their own list page, or the generic list's Summary view, which their own page lacks. -->
<template>
  <GenericList v-if="route.params.viewType === 'summary'" :doctype="doctype" />
  <Leads v-else-if="doctype === 'CRM Lead'" />
  <Deals v-else />
</template>

<script setup>
import { defineAsyncComponent } from 'vue'
import { useRoute } from 'vue-router'

defineProps({
  doctype: { type: String, required: true },
})

const GenericList = defineAsyncComponent(
  () => import('@/pages/GenericList.vue'),
)
const Leads = defineAsyncComponent(() => import('@/pages/Leads.vue'))
const Deals = defineAsyncComponent(() => import('@/pages/Deals.vue'))

const route = useRoute()
</script>
