/**
 * The settings inside each settings page, by page key, as the page writes them
 * (English, before `__()`), so the palette can find one by its label or
 * description. `manager` marks a setting the page shows to managers only.
 * A setting the page shows only in some state (an integration turned on) is
 * left out. settingsIndex.test.js fails when a page no longer holds a string.
 */
export const SETTINGS_INDEX = {
  profile: [
    {
      label: 'Availability',
      description:
        "Set your availability so your team knows when you're reachable.",
    },
    { label: 'Landing page', description: 'Choose the page CRM opens to.' },
    {
      label: 'Emails & Signature',
      description:
        'Manage your account emails and email signature for communication.',
    },
    {
      label: 'Password',
      description: 'Change your account password for security.',
    },
  ],
  preferences: [
    {
      label: 'Theme',
      description: 'Switch between light, dark, or system theme',
    },
    { label: 'Language', description: 'Change language of the application.' },
    { label: 'Timezone', description: 'Change timezone of the application.' },
  ],
  general: [
    {
      label: 'Update timestamp on new communication',
      description:
        'Update the modified timestamp on new emails, messages & comments for leads & deals',
    },
    {
      label: 'Mark lead/deal as replied on response',
      description:
        'Automatically sets communication status to “Replied” for the lead or deal when a response is received. Applies only when SLA is enabled',
    },
    {
      label: 'Reopen lead/deal on new communication',
      description:
        'Automatically sets communication status to “Open” for the lead or deal when a new communication is created. Applies only when SLA is enabled',
    },
    {
      label: 'Morning digest email',
      description:
        'Email each sales user their follow-ups, replies, new assignments and tasks at about 8 AM their time. Users can opt out in their profile',
    },
    {
      label: 'Timeline timestamp format',
      description:
        'Show timestamps in the activity timeline as relative time (5 mins ago) or an exact date & time',
    },
    {
      label: 'Timeline sort order',
      description:
        'Order of activities, emails, comments and calls in the timeline',
    },
  ],
  dashboard: [
    {
      label: 'Enable Forecasting',
      description:
        'Makes "Expected Closure Date" and "Expected Deal Value" mandatory for deal value forecasting',
    },
    {
      label: 'Auto Update Expected Deal Value',
      description:
        'Automatically update "Expected Deal Value" based on the total value of associated products in a deal',
    },
    {
      label: 'Dashboard Currency',
      description:
        "Currency for dashboard cards and charts. Can't be changed once set.",
    },
    {
      label: 'Exchange Rate Provider',
      description: 'Configure the exchange rate provider for your CRM',
    },
  ],
  defaults: [
    {
      label: 'Currency',
      description:
        'Defines the default currency for all records, can be overridden at the field level',
    },
    {
      label: 'Currency Precision',
      description: 'Number of decimal places used for all currency values',
    },
    {
      label: 'Number Format',
      description:
        'Controls how numbers are displayed (e.g., commas, decimal separators)',
    },
    {
      label: 'Float Precision',
      description: 'Number of decimal places for non-currency numeric fields',
    },
    {
      label: 'Date Format',
      description: 'Display format for dates across the system',
    },
    {
      label: 'Time Format',
      description: 'Select whether to display time with or without seconds',
    },
  ],
  brand: [
    {
      label: 'Brand Name',
      description: 'Set the name of your brand. Appears in the left sidebar.',
    },
    {
      label: 'Brand Logo',
      description:
        'Appears in the left sidebar. Recommended size is 32x32 px in PNG or SVG',
    },
    {
      label: 'Favicon',
      description:
        'Appears next to the title in your browser tab. Recommended size is 32x32 px in PNG or ICO',
    },
  ],
  calendar: [
    {
      label: 'Default View',
      description:
        'Select the default view for your calendar. This will be the initial view when you open the calendar',
    },
    {
      label: 'Event Notifications',
      description:
        'Reminders will be sent <b>before the event starts</b>, based on the configured time',
    },
    {
      label: 'All Day Event Notifications',
      description:
        'For all-day events, <b>set a time</b> to send reminders before the event starts',
    },
  ],
  enrichment: [
    {
      label: 'Enable enrichment',
      description:
        'Fill in company details on Leads, Deals and Organizations from their website.',
    },
  ],
  telephony: [
    {
      label: 'Default Medium',
      description: 'Default calling medium for logged-in user',
    },
    {
      label: 'Twilio',
      description: 'Configure your Twilio telephony integration settings here',
      manager: true,
    },
    {
      label: 'Exotel',
      description: 'Configure your Exotel telephony integration settings here',
      manager: true,
    },
  ],
}
