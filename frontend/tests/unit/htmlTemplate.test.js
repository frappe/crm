import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive } from 'vue'
import { interpolateTemplate } from '@/utils'

const doc = {
  first_name: 'Slade',
  status: 'New',
  qty: 3,
  annual_revenue: 0,
  job_title: null,
  products: [
    { product: 'Chair', qty: 1, tags: ['a', 'b'] },
    { product: 'Desk', qty: 4, tags: [] },
  ],
}
const fill = (template, record = doc) => interpolateTemplate(template, record)

let warn
beforeEach(
  () => (warn = vi.spyOn(console, 'warn').mockImplementation(() => {})),
)
afterEach(() => warn.mockRestore())

describe('if', () => {
  it.each([
    ['{% if doc.status == "New" %}yes{% endif %}', 'yes'],
    ["{% if doc.status == 'Lost' %}yes{% endif %}", ''],
    ['{% if doc.qty > 2 && doc.first_name %}yes{% endif %}', 'yes'],
    ['{% if not doc.job_title %}none{% endif %}', 'none'],
    ['{% if doc.annual_revenue %}rich{% else %}poor{% endif %}', 'poor'],
    ['{%if doc.qty%}a{%else%}b{%endif%}', 'a'],
    ['{% if (doc.qty > 2) %}a{% endif %}', 'a'],
    ['{% if not (doc.qty > 2) %}a{% else %}b{% endif %}', 'b'],
    ['{% if doc.qty > 5 %}a{% elif doc.qty > 2 %}b{% else %}c{% endif %}', 'b'],
    [
      '{% if doc.qty %}{% if doc.job_title %}a{% else %}b{% endif %}{% endif %}',
      'b',
    ],
    ['{% if doc.products.some((d) => d.qty > 3) %}bulk{% endif %}', 'bulk'],
    ['{% if Math.max(doc.qty, 1) == 3 %}max{% endif %}', 'max'],
  ])('%s', (template, expected) => {
    expect(fill(template)).toBe(expected)
    expect(warn).not.toHaveBeenCalled()
  })

  it('reads bare field names, also those of browser globals and unset fields', () => {
    expect(fill('{% if status == "New" %}yes{% endif %}')).toBe('yes')
    expect(fill('{% if location %}set{% else %}unset{% endif %}')).toBe('unset')
    expect(fill('{% if not nope %}unset{% endif %}')).toBe('unset')
    expect(warn).not.toHaveBeenCalled()
  })

  it('does not read words inside a string as names', () => {
    const template =
      '{% if status == "Check out: it\'s new" %}a{% else %}b{% endif %}'
    expect(fill(template)).toBe('b')
    expect(fill(template, { status: "Check out: it's new" })).toBe('a')
  })

  it('works inside an attribute', () => {
    expect(
      fill('<p class="x {% if doc.qty %}red{% endif %}">{{ doc.qty }}</p>'),
    ).toBe('<p class="x red">3</p>')
  })
})

describe('for', () => {
  it('reads the row, its _index and the outer names', () => {
    expect(
      fill(
        '{% for row in doc.products %}{{ row._index }} {{ row.product }} {{ doc.first_name }} {{ status }};{% endfor %}',
      ),
    ).toBe('0 Chair Slade New;1 Desk Slade New;')
    expect(doc.products[0]).not.toHaveProperty('_index')
  })

  it('takes conditions on the row, and loops in loops', () => {
    expect(
      fill(
        '{% for row in products %}{% if row.qty > 2 %}{{ row.product }}{% endif %}{% endfor %}',
      ),
    ).toBe('Desk')
    expect(
      fill(
        '{% for row in products %}[{% for tag in row.tags %}{{ row.product }}{{ tag }}{% endfor %}]{% endfor %}',
      ),
    ).toBe('[ChairaChairb][]')
  })

  it('draws nothing for an empty or missing table', () => {
    const template = '{% for row in doc.products %}x{% endfor %}'
    expect(fill(template, { products: [] })).toBe('')
    expect(fill(template, {})).toBe('')
    expect(interpolateTemplate(template, undefined)).toBe('')
  })
})

describe('values', () => {
  it('takes a dotted path, and leaves other expressions raw', () => {
    expect(
      fill('{{ doc.products.length }}[{{ doc.a.b }}]{{ doc.qty + 1 }}'),
    ).toBe('2[]{{ doc.qty + 1 }}')
  })

  it('never reads a value as template or code', () => {
    const nasty = '{% if 1 %}{{ status }}"; throw 1; $& {% endfor %}'
    const template = '{% if note %}{{ note }}{% endif %}'
    expect(fill(template, { note: nasty, status: 'New' })).toBe(nasty)
  })
})

describe('a broken template', () => {
  it.each([
    '{% if doc.qty %}no end',
    '{% for row in doc.products %}no end',
    '{% if doc.qty %}{% for row in doc.products %}{% endif %}{% endfor %}',
    'a{% endif %}',
    '{% else %}',
    '{% if doc.qty %}a{% else %}b{% else %}c{% endif %}',
    '{% include "x" %}',
    '{% if %}a{% endif %}',
    '{% if doc.qty and doc.status %}a{% endif %}',
    '{% if (doc.qty) { %}a{% } %}',
  ])('stays raw and warns once: %s', (template) => {
    expect(fill(template)).toBe(template)
    expect(fill(template)).toBe(template)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('still fills its values', () => {
    expect(fill('{{ first_name }}{% if qty %}')).toBe('Slade{% if qty %}')
  })

  it('takes a condition that throws as false, and warns once', () => {
    const template = '{% if doc.a.b == 1 %}a{% else %}b{% endif %}{{ status }}'
    expect(fill(template)).toBe('bNew')
    expect(fill(template)).toBe('bNew')
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

it('follows edits of a field and of a table row', () => {
  const record = reactive({ qty: 1, products: [{ product: 'Chair' }] })
  const html = computed(() =>
    fill(
      '{% if qty > 2 %}many{% endif %}{% for row in doc.products %}{% if row.product %}{{ row.product }},{% endif %}{% endfor %}',
      record,
    ),
  )
  expect(html.value).toBe('Chair,')
  record.qty = 3
  expect(html.value).toBe('manyChair,')
  record.products[0].product = 'Desk'
  record.products.push({ product: 'Lamp' })
  expect(html.value).toBe('manyDesk,Lamp,')
})
