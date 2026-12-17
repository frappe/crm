import { SETTINGS_INDEX } from '@/components/Settings/settingsIndex'
import { openSettings } from '@/composables/settings'

// below records; a page whose title holds the text stays above its settings
export const SETTINGS_PAGE_WEIGHT = 0.7
export const SETTING_WEIGHT = 0.65

/**
 * Rows for the settings pages in `tabs` (the Settings dialog's own, already
 * filtered to what this user may see) and for each setting on them.
 * `pages` sit under their section; `settings` show only while typing.
 */
export function getSettingsCommands(tabs, { isManager, phone }) {
  const sections = tabs.map((tab) => ({
    label: tab.label,
    items: tab.items.filter((page) => !phone || page.phone !== false),
  }))
  return {
    pages: sections.flatMap((section) =>
      section.items.map((page) => pageCommand(page, section.label)),
    ),
    settings: sections.flatMap((section) =>
      section.items.flatMap((page) => pageSettings(page, isManager)),
    ),
  }
}

/** A page row as a flat top-level row: typing "brand" opens it in one Enter. */
export function flatPageCommand(command) {
  return {
    ...command,
    id: `${command.id}-flat`,
    subtitle: command.group,
    group: 'Settings',
    hideWhenEmpty: true,
    weight: SETTINGS_PAGE_WEIGHT,
  }
}

function pageCommand(page, section) {
  return {
    id: `settings-${page.key}`,
    title: page.label,
    translate: false,
    group: section,
    icon: page.plainIcon || page.icon,
    keywords: `configure settings ${page.label} ${page.keywords || ''}`.trim(),
    // the page's own other words, each shown when it is what matched
    aliases: page.keywords ? page.keywords.split(' ') : undefined,
    perform: () => openSettings(page.key),
  }
}

function pageSettings(page, isManager) {
  return (SETTINGS_INDEX[page.key] || [])
    .filter((setting) => isManager || !setting.manager)
    .map((setting) => settingCommand(setting, page))
}

function settingCommand(setting, page) {
  const label = __(setting.label)
  const description = plainText(__(setting.description))
  return {
    id: `setting-${page.key}-${setting.label}`,
    title: label,
    translate: false,
    subtitle: page.label,
    group: 'Settings',
    icon: page.plainIcon || page.icon,
    // shown, marked, when the text is in the description and not the label
    aliases: [description],
    hideWhenEmpty: true,
    substringOnly: true,
    weight: SETTING_WEIGHT,
    perform: () => openSettings(page.key, { setting: { label, description } }),
  }
}

// a description may hold <b>; the page draws it as text
function plainText(html) {
  return html.replace(/<[^>]+>/g, '')
}
