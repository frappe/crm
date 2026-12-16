<!-- The DocType page: what CRM draws for a record of doctype "DocType" (crm_pages/doctypes/doctype/views.json), for every doctype. It draws the page in the mode the URL asks for (`?mode=design`, doctypeModes.js), and draws it again when the mode changes, so each mode has its own draft and undo steps. -->
<template>
  <DoctypeModePage
    :key="mode || ''"
    :doctype="doctype"
    :name="name"
    :query="query"
    :mode="mode"
  />
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { parseModeQuery } from './doctypeModes'
import DoctypeModePage from './DoctypeModePage.vue'

defineProps({
  /** "DocType": the page replaces its record page. */
  doctype: { type: String, required: true },
  /** The doctype this page edits. */
  name: { type: String, required: true },
  query: { type: Object, default: () => ({}) },
})

const route = useRoute()
const mode = computed(() => parseModeQuery(route.query))
</script>
