<template>
  <!-- AppHeader's bar and LayoutHeader's header, class for class: the real
       one teleports into the app's #app-header, which the preview has not -->
  <div class="flex shrink-0 border-b pr-5">
    <header
      class="flex h-10.5 min-w-0 grow items-center justify-between gap-2 py-[7px] pl-5"
    >
      <div class="flex min-w-0 items-center gap-2">
        <slot name="left" />
      </div>
      <div class="flex flex-1 items-center justify-end gap-2">
        <slot name="right" />
      </div>
    </header>
  </div>
</template>
