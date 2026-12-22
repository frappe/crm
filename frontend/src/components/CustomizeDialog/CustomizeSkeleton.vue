<!-- The editing area while a part's layout loads, in the part's own shape (skeletonShape.js) and on the editors' own lanes, so nothing jumps when it draws: a form part as FormEditor draws it (after what the part says above it, the default slot; a row part at its row dialog's `width`), the side panel as SidePanelEditor does, one column of label and value rows. -->
<template>
  <div
    v-if="isForm"
    class="mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 pb-10 pt-5"
    aria-busy="true"
  >
    <slot />
    <div class="flex flex-col gap-6" :style="width && { maxWidth: width }">
      <div
        v-for="(columns, section) in shape"
        :key="section"
        class="-mx-4 -my-3 flex flex-col gap-3 px-4 py-3"
      >
        <div class="flex h-7 items-center">
          <Skeleton class="h-4 w-28" />
        </div>
        <div class="flex gap-6">
          <div
            v-for="(rows, column) in columns"
            :key="column"
            class="-mx-2.5 -my-1.5 flex min-w-0 flex-1 flex-col gap-2 px-2.5 py-1.5"
          >
            <div class="flex min-h-9 flex-col gap-2">
              <div
                v-for="row in rows"
                :key="row"
                class="-mx-2 flex flex-col gap-1.5 border border-transparent px-2 pb-2 pt-1.5"
              >
                <div class="flex h-[15px] items-center">
                  <Skeleton class="h-3 w-20" />
                </div>
                <Skeleton class="h-7 w-full" />
              </div>
            </div>
          </div>
        </div>
        <!-- the section's Add field button -->
        <div class="h-7" />
      </div>
    </div>
  </div>
  <div
    v-else
    class="mx-auto mb-10 mt-6 flex w-[380px] flex-col rounded-7 border border-outline-gray-2"
    aria-busy="true"
  >
    <p
      v-if="!isInboxPanel"
      class="flex h-10 items-center gap-2 px-4 text-base text-ink-gray-5"
    >
      <span class="lucide-lock size-4 shrink-0" aria-hidden="true" />
      <span class="truncate">{{
        __('Other blocks are set in Arrange page')
      }}</span>
    </p>
    <div
      v-for="([rows], section) in shape"
      :key="section"
      class="flex flex-col border-t border-outline-gray-1 px-4 py-2"
      :class="isInboxPanel && 'first:border-t-0'"
    >
      <div class="flex h-[42px] items-center">
        <Skeleton class="h-4 w-28" />
      </div>
      <div class="flex min-h-9 flex-col">
        <div
          v-for="row in rows"
          :key="row"
          class="-mx-2 flex h-9 items-center gap-2 border border-transparent px-2"
        >
          <div class="w-[138px] shrink-0">
            <Skeleton class="h-3 w-24" />
          </div>
          <Skeleton class="h-3 w-32" />
        </div>
      </div>
      <!-- the section's Add field button -->
      <div class="mt-2 h-7" />
    </div>
    <!-- Add section -->
    <div class="h-11 border-t border-outline-gray-1" />
  </div>
</template>

<script setup>
import { isDialogRecord } from '@/pageFiles/views'
import { Skeleton } from 'frappe-ui'
import { computed } from 'vue'
import { isFormPart } from './parts'
import { getSkeletonShape } from './skeletonShape'

const props = defineProps({
  /** The part being loaded (parts.js). */
  part: { type: Object, required: true },
  /** A row part's width, as FormEditor takes it. */
  width: { type: String, default: null },
})

const isForm = computed(() => isFormPart(props.part))
const isInboxPanel = computed(() => props.part.type === 'Inbox Panel')
const shape = computed(() =>
  getSkeletonShape(props.part, {
    isDialogRecord: isDialogRecord(props.part.doctype),
  }),
)
</script>
