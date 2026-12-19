/*
 * The website piece's draft: what `read_website` found, or the saved brand on a
 * Change. Only `name`, `logo` and `favicon` are saved; the support email and the
 * contact page tick lead channels.
 */
export function getFoundDraft(found = {}) {
  const logoOptions = found.logo_options ?? []
  return {
    website: getHost(found.website),
    name: found.brand_name ?? '',
    logo: found.brand_logo ?? '',
    favicon: found.favicon ?? '',
    logoOptions,
    faviconOptions: unique([found.favicon, ...logoOptions]),
    email: found.emails?.[0] ?? '',
    contactUrl: found.contact_url ?? '',
  }
}

export function getSavedDraft(brand = {}) {
  const draft = getFoundDraft({
    brand_name: brand.brand_name,
    brand_logo: brand.brand_logo,
    favicon: brand.favicon,
  })
  return { ...draft, logoOptions: [], faviconOptions: [] }
}

/* A site that shows a support email gets Email ticked; a contact page, Website form. */
export function getSiteChannels(draft) {
  const channels = []
  if (draft.email.trim()) channels.push('email')
  if (draft.contactUrl.trim()) channels.push('form')
  return channels
}

export function hasFoundAnything(draft) {
  return Boolean(draft.name || draft.logo || draft.email || draft.contactUrl)
}

/* The option after `current`, round and round; the first when `current` is not one of them. */
export function getNextOption(options, current) {
  if (!options.length) return current
  return options[(options.indexOf(current) + 1) % options.length]
}

function getHost(website) {
  if (!website) return ''
  try {
    return new URL(website).host.replace(/^www\./, '')
  } catch {
    return website
  }
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}
