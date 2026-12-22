/*
 * The website piece's draft: what `read_website` found, over the saved brand.
 * Only `name`, `logo` and `favicon` are saved; the support email and the contact
 * page tick lead channels. `saved` has the shape of `setupPreview.brand`.
 */
export function getFoundDraft(found = {}, saved = {}) {
  const logoOptions = found.logo_options ?? []
  return {
    website: getWebsiteDomain(found.website),
    // what the site lacks keeps the saved value: "" would remove it on save
    name: found.brand_name || saved.name || '',
    logo: found.brand_logo || saved.logo || '',
    favicon: found.favicon || saved.favicon || '',
    logoOptions,
    faviconOptions: unique([found.favicon, ...logoOptions]),
    email: found.emails?.[0] ?? '',
    contactUrl: found.contact_url ?? '',
  }
}

export function getSavedDraft(saved = {}) {
  return { ...getFoundDraft({}, saved), logoOptions: [], faviconOptions: [] }
}

/* A site that shows a support email gets Email ticked; a contact page, Website form. */
export function getSiteChannels(draft) {
  const channels = []
  if (draft.email.trim()) channels.push('email')
  if (draft.contactUrl.trim()) channels.push('form')
  return channels
}

export function hasFoundAnything(found = {}) {
  return Boolean(
    found.brand_name ||
      found.brand_logo ||
      found.emails?.length ||
      found.contact_url,
  )
}

/* The option after `current`, round and round; the first when `current` is not one of them. */
export function getNextOption(options, current) {
  if (!options.length) return current
  return options[(options.indexOf(current) + 1) % options.length]
}

// the channels each setup's website ticked, so Channels can say so while they stand
const siteTicks = new WeakMap()

export function rememberSiteChannels(setup, channels) {
  siteTicks.set(setup, channels)
}

export function isTickedFromSite(setup, channels) {
  const ticked = siteTicks.get(setup) ?? []
  return (
    ticked.length > 0 &&
    ticked.length === channels.length &&
    ticked.every((key) => channels.includes(key))
  )
}

// what each setup's website read found, for the describe card's opening line
const siteFacts = new WeakMap()

/* The facts the describe-first opening tells Flow (crm#4392): domain, brand name, description, emails. */
export function rememberSiteFacts(setup, url, found) {
  siteFacts.set(setup, {
    domain: getWebsiteDomain(found.website || url),
    brand_name: found.brand_name ?? '',
    description: found.description ?? '',
    emails: found.emails ?? [],
  })
}

export function getSiteFacts(setup) {
  return siteFacts.get(setup) ?? null
}

/* The domain of a site URL, such as erpnext.com; a bare domain stays as it is. */
export function getWebsiteDomain(website) {
  if (!website) return ''
  try {
    return new URL(website).host.replace(/^www\./, '')
  } catch {
    return website
      .trim()
      .replace(/^www\./, '')
      .replace(/\/+$/, '')
  }
}

function unique(values) {
  return [...new Set(values.filter(Boolean))]
}
