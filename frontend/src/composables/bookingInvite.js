import { getEmailSignature, recordRecipients } from '@/composables/recordEmail'
import { usersStore } from '@/stores/users'
import { copyToClipboard } from '@/utils'
import * as composer from '@framework/ui/components/Composer'
import { call, dayjs, dialog, frappeRequest } from 'frappe-ui'
import { computed, reactive, ref } from 'vue'

const API = 'crm.api.booking_invites'
export const NO_LINK = ['noPages', 'noEmail', 'error']

/**
 * The booking link of a new event on `record`, a lead or deal: the pages the
 * user hosts, and the user's link for the picked page. The server hands back
 * the same open link each time, so `sharedBy` tells whether it already went out.
 */
export function useBookingInvite(doctype, record) {
  const { name } = record
  const hasEmail = Boolean(record.email)
  const pages = ref(null)
  const page = ref('')
  const invite = ref(null)
  const error = ref('')

  const booking = reactive({
    pages,
    page,
    invite,
    error,
    state: computed(() =>
      bookingSectionState({
        pages: pages.value,
        hasEmail,
        invite: invite.value,
        error: error.value,
      }),
    ),
    selectedPage: computed(() =>
      pages.value?.find((one) => one.name === page.value),
    ),
    expiresOn: computed(
      () => invite.value && dayjs(invite.value.expires_on).format('ddd, D MMM'),
    ),
    sharedBy: computed(() => invite.value?.shared_by || ''),
    recordName: recordDisplayName(record),
    guestName: record.first_name || record.lead_name || name,
    selectPage,
    copy,
    markCopied,
    revoke,
    sendEmail: () =>
      openBookingEmail(
        doctype,
        record,
        bookingLink(record, booking.selectedPage, invite.value),
      ),
  })

  loadPages()
  return booking

  async function loadPages() {
    pages.value = await fetchHostedPages()
    if (pages.value.length) selectPage(pages.value[0].name)
  }

  async function selectPage(pageName) {
    page.value = pageName
    invite.value = null
    error.value = ''
    if (!hasEmail) return
    try {
      const made = await createBookingInvite(doctype, name, pageName)
      if (page.value === pageName) invite.value = made
    } catch (err) {
      if (page.value === pageName)
        error.value = err?.messages?.[0] || __('Could not make the link')
    }
  }

  function copy() {
    copyToClipboard(invite.value.url)
    markCopied()
  }

  function markCopied() {
    const copied = invite.value
    if (!copied || copied.shared_by) return
    copied.shared_by = 'Copy'
    call(`${API}.mark_shared`, { name: copied.name }).catch(
      () => (copied.shared_by = ''),
    )
  }

  function revoke() {
    const revoked = invite.value
    dialog.danger({
      title: __('Revoke this link?'),
      message: __("{0} can't book with it any more. You'll get a new link.", [
        booking.guestName,
      ]),
      confirmLabel: __('Revoke link'),
      onConfirm: async () => {
        await call(`${API}.revoke`, { name: revoked.name })
        await selectPage(page.value)
      },
    })
  }
}

/** The user's open link to `page` for the record, or the server's reason there is none. */
export function createBookingInvite(doctype, name, page) {
  return call(`${API}.create`, { doctype, name, booking_page: page })
}

/** "Demo · 30 min", how a page is offered to the rep. */
export function bookingPageLabel(page) {
  return __('{0} · {1} min', [page.title, page.duration])
}

/** The link's anchor, "Book a time with Sarah", as every booking email carries it. */
export function bookingAnchor(url, repFirstName) {
  return `<a href="${escapeHtml(url)}">${escapeHtml(
    __('Book a time with {0}', [repFirstName]),
  )}</a>`
}

export function currentRepFirstName() {
  const rep = usersStore().getUser()
  return rep.first_name || rep.full_name
}

/** Who a booking link on `record` books onto, as the record names them. */
export function recordDisplayName(record) {
  const person = [record.first_name, record.last_name].filter(Boolean).join(' ')
  return record.lead_name || person || record.organization || record.name
}

/** loading, noPages, noEmail, error or ready, for what the link field shows. */
export function bookingSectionState({ pages, hasEmail, invite, error }) {
  if (!pages) return 'loading'
  if (!pages.length) return 'noPages'
  if (!hasEmail) return 'noEmail'
  if (error) return 'error'
  return invite ? 'ready' : 'loading'
}

/** The dialog's one button: send the link until a date is picked, then create the event. */
export function bookingPrimaryAction(state, datePicked) {
  if (datePicked || NO_LINK.includes(state))
    return {
      action: 'create',
      label: __('Create event'),
      icon: null,
      disabled: !datePicked,
    }
  return {
    action: 'sendLink',
    label: __('Send link in an email'),
    icon: 'lucide-mail',
    disabled: state !== 'ready',
  }
}

/** Open the record's email writer with the link, over no draft the rep is writing. */
export async function openBookingEmail(doctype, record, link) {
  const ownDraft = composer.hasEmailDraft(doctype, record.name)
    ? composer.getEmailDraft(doctype, record.name)
    : null
  // a failed read leaves the email without a signature, not unwritten
  const signature = await getEmailSignature().catch(() => '')
  composer.openEmail(
    doctype,
    record.name,
    bookingEmailDraft(link, ownDraft, signature),
  )
}

/**
 * The writer's fields for the link: a new email, or only the link paragraph
 * added to `ownDraft`, a draft with a body, whose subject stays.
 */
export function bookingEmailDraft(link, ownDraft, signature) {
  const paragraph = linkParagraph(link)
  if (ownDraft)
    return {
      ...recordRecipients(ownDraft, link.email),
      content: beforeSignature(ownDraft.content, paragraph, signature),
    }
  const greeting = `<p>${escapeHtml(__('Hi {0},', [link.guestFirstName]))}</p>`
  return {
    to: [link.email],
    subject: __('Book a {0} with {1}', [link.pageTitle, link.repFirstName]),
    content: greeting + paragraph + signature,
  }
}

/** The fields `bookingEmailDraft` takes, from the record, the page and the invite. */
function bookingLink(record, page, invite) {
  return {
    url: invite.url,
    pageTitle: page.title,
    duration: page.duration,
    repFirstName: currentRepFirstName(),
    guestFirstName: record.first_name || record.lead_name || '',
    email: record.email,
  }
}

function linkParagraph({ url, pageTitle, duration, repFirstName }) {
  const anchor = bookingAnchor(url, repFirstName)
  const text = __('Pick any {0} minutes that suit you for a {1}: {2}', [
    duration,
    escapeHtml(pageTitle),
    anchor,
  ])
  return `<p>${text}</p>`
}

function fetchHostedPages() {
  return frappeRequest({
    url: `/api/method/${API}.hosted_pages`,
    method: 'GET',
  }).catch(() => [])
}

function beforeSignature(content, paragraph, signature) {
  const at = signature ? content.lastIndexOf(signature) : -1
  if (at === -1) return content + paragraph
  return content.slice(0, at) + paragraph + content.slice(at)
}

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
