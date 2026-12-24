import router from '@/router'
import { BUILT_IN_PAGES, isPageWord } from '@/utils/doctypeRoutes'
import pageRoutes from '../../../crm/api/page_routes.json'

// The server builds CRM URLs from crm/api/page_routes.json; these pin it to the router.
describe('crm/api/page_routes.json', () => {
  it("lists the first path word of every one of the router's pages", () => {
    const words = router
      .getRoutes()
      .map((route) => route.path.split('/')[1])
      .filter((word) => word && !word.startsWith(':'))
    expect([...pageRoutes.page_words].sort()).toEqual(
      [...new Set(words)].sort(),
    )
    expect(pageRoutes.page_words.every(isPageWord)).toBe(true)
  })

  it('lists every doctype with a built-in page', () => {
    expect(Object.keys(pageRoutes.built_in_pages).sort()).toEqual(
      Object.keys(BUILT_IN_PAGES).sort(),
    )
  })

  it.each(Object.entries(pageRoutes.built_in_pages))(
    "opens %s's server paths on its built-in page",
    (doctype, page) => {
      const builtIn = BUILT_IN_PAGES[doctype]
      expect(router.resolve(`/${page.list}`).name).toBe(builtIn.list)
      if (!page.form) return expect(builtIn.form).toBeUndefined()

      // the server encodes the name as encodeURIComponent does
      const name = 'a/b #?%'
      const record = router.resolve(`/${page.form}/${encodeURIComponent(name)}`)
      expect(record.name).toBe(builtIn.form)
      expect(record.params[builtIn.param]).toBe(name)
    },
  )
})
