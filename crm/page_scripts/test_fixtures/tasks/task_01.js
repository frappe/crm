// Task 1 on CRM Deal: a button that opens the website, hidden without one.
export default {
  header: {
    open_website: {
      label: 'Open website',
      icon: 'lucide-globe',
      description: 'Opens the deal website in a new tab',
      hidden: (page) => !page.doc.website,
      run: (page) => {
        const website = page.doc.website
        page.openUrl(website.startsWith('http') ? website : `https://${website}`)
      },
    },
  },
}
