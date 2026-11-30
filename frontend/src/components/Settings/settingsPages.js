/** The page named by key or, for older callers, by label (English or translated). */
export function findSettingsPage(allPages, page) {
  if (!page) return null
  return allPages.find(
    (item) =>
      item.key === page || item.label === page || item.label === __(page),
  )
}

/** The page with this key; one the user cannot see gives the next one they can. */
export function getVisibleSettingsPage(allPages, pages, key) {
  const start = allPages.findIndex((item) => item.key === key)
  if (start === -1) return null
  return allPages.slice(start).find((item) => pages.includes(item)) || null
}
