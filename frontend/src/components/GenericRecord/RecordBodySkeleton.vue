<!-- A record body's default skeleton, while its record script or record loads:
     a few text lines, for a doctype with no RecordBodySkeleton.vue of its own. -->
<template>
  <div class="flex flex-col gap-3 py-1" :aria-label="__('Loading')">
    <Skeleton class="h-4 w-2/5 rounded" />
    <Skeleton class="h-4 w-4/5 rounded" />
    <Skeleton class="h-4 w-3/5 rounded" />
    <Skeleton class="h-16 rounded-4" />
  </div>
</template>

<script setup>
import { Skeleton } from 'frappe-ui'

// the record or its list row; this skeleton's shape does not depend on it
defineProps({ record: { type: Object, default: null } })
</script>
