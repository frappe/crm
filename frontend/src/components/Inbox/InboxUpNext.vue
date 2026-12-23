<!-- The Inbox's pane while no conversation is open: the ones outside the user's Inbox they can turn to, on the open conversation's header line and lanes. A row opens in this pane. When there are none, a manager gets the channels, each a link to its settings. -->
<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
    <!-- InboxPane's header line -->
    <div
      class="box-content flex h-10.5 shrink-0 items-center border-b border-outline-gray-1 px-5"
    >
      <h2 class="min-w-0 truncate text-lg font-semibold text-ink-gray-9">
        {{ __('Up next') }}
      </h2>
    </div>
    <ScrollArea class="min-h-0 flex-1">
      <!-- everything at once, so no section pushes another down -->
      <ActionContextMenu v-if="upNext.isReady" :groups="menuGroups" ownsLinks>
        <div
          class="flex w-full flex-col gap-6 px-5 py-5"
          @pointerdown.capture="aim.onPointerdown"
          @contextmenu.capture="aim.onContextmenu"
        >
          <section
            v-for="section in upNext.sections"
            :key="section.key"
            class="flex flex-col gap-1"
          >
            <div class="flex h-7 items-center gap-2">
              <h3 class="text-base-medium text-ink-gray-9">
                {{ section.title }}
              </h3>
              <span class="text-base tabular-nums text-ink-gray-5">
                {{ section.count }}
              </span>
              <Button
                v-if="section.hasMore"
                class="-mr-2 ml-auto"
                variant="ghost"
                :label="__('View all')"
                iconRight="lucide-arrow-right"
                :route="toListRoute(section)"
              />
            </div>
            <!-- the row's text on the header's lane, its hover surface past it -->
            <List
              v-if="section.rows.length"
              class="-mx-2 list-row-px-2"
              v-bind="INBOX_LIST"
            >
              <InboxRow
                v-for="row in section.rows"
                :key="row.name"
                :row="row"
                :route="toRowRoute(row)"
                :folder="section.folder"
                @click="emit('open', row)"
              />
            </List>
            <p v-else class="flex h-8 items-center text-base text-ink-gray-5">
              {{ section.empty }}
            </p>
          </section>
          <section v-if="upNext.channels.length" class="flex flex-col gap-1">
            <h3 class="flex h-7 items-center text-base-medium text-ink-gray-9">
              {{ __('Channels') }}
            </h3>
            <List
              class="-mx-2 list-row-px-2"
              :columns="INBOX_LIST.columns"
              :rowHeight="40"
            >
              <ListRow
                v-for="channel in upNext.channels"
                :key="channel.key"
                :value="channel.key"
                @click="openSettings(channel.key)"
              >
                <ListCell>
                  <Icon
                    :icon="channelSetupIcon(channel.channel)"
                    class="size-4 text-ink-gray-6"
                  />
                </ListCell>
                <ListCell class="gap-2 text-base">
                  <span class="min-w-0 flex-1 truncate text-ink-gray-8">
                    {{ channel.label }}
                  </span>
                  <span class="shrink-0 text-sm text-ink-gray-5">
                    {{
                      channel.connected ? __('Connected') : __('Not connected')
                    }}
                  </span>
                </ListCell>
              </ListRow>
            </List>
          </section>
        </div>
      </ActionContextMenu>
    </ScrollArea>
  </div>
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
import { useMenuAim } from '@/components/ContextMenu/recordMenu'
import Icon from '@/components/Icon.vue'
import InboxRow from '@/components/Inbox/InboxRow.vue'
import { openSettings } from '@/composables/settings'
import { INBOX_LIST, channelIcon } from '@/utils/inbox'
import { Button, ScrollArea } from 'frappe-ui'
import { List, ListCell, ListRow } from 'frappe-ui/list'
import { computed } from 'vue'

const props = defineProps({
  /** What useInboxUpNext returns, its refs unwrapped. */
  upNext: { type: Object, required: true },
  /** The Inbox route with this item open. */
  toRowRoute: { type: Function, required: true },
  /** The Inbox route of a section's own list. */
  toListRoute: { type: Function, required: true },
  /** A row's right-click menu groups. */
  getMenuGroups: { type: Function, required: true },
})

// the row, just before its route opens it
const emit = defineEmits(['open'])

const aim = useMenuAim((target) => {
  const name = target.closest?.('[data-item]')?.dataset.item
  return name ? props.upNext.findRow(name) : null
})
const menuGroups = computed(() =>
  aim.aimed.value ? props.getMenuGroups(aim.aimed.value) : [],
)

// a row's call icon is a missed call; the channel itself is a plain phone
const channelSetupIcon = (channel) =>
  channel === 'Call' ? 'lucide-phone' : channelIcon(channel)
</script>
