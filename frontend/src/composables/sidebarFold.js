import { ref } from 'vue'

/**
 * Whether a page folds the app sidebar to icons for now, over the user's own
 * choice, as the Inbox does while its details panel is open on a narrow window.
 * Not kept: the sidebar shows the user's choice again once the page lets go.
 */
export const isSidebarFolded = ref(false)
