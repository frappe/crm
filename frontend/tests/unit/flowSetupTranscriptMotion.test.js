import { describe, expect, it, vi } from 'vitest'

const {
  GLOW_CLASS,
  PIECE_PEEK,
  SCROLL_GAP,
  getFilledParts,
  getFillSnapshot,
  getScrollTop,
  glow,
  slide,
} = await import('@/components/FlowSetup/transcriptMotion')

describe('getScrollTop', () => {
  const view = 600

  it('follows the end when there is no exchange under the piece', () => {
    expect(getScrollTop({ end: 900, view })).toBe(900)
    expect(getScrollTop({ end: 900, view, question: 400 })).toBe(900)
  })

  it('shows the question, the reply and the top of a tall piece', () => {
    // question at 1000, reply at 1060, piece at 1200 and 800px tall
    const top = getScrollTop({
      end: 1500,
      view,
      question: 1000,
      newest: 1060,
      piece: 1200,
    })
    expect(top).toBe(1000 - SCROLL_GAP)
    expect(top + view).toBeGreaterThan(1200 + PIECE_PEEK)
  })

  it('stops at the end when the rest fits', () => {
    expect(
      getScrollTop({
        end: 950,
        view,
        question: 1000,
        newest: 1060,
        piece: 1200,
      }),
    ).toBe(950)
  })

  it('scrolls past a long reply to the piece, but never past Flow’s newest line', () => {
    // a long answer: the question would push the piece out of view
    const showsPiece = getScrollTop({
      end: 3000,
      view,
      question: 1000,
      newest: 1700,
      piece: 1800,
    })
    expect(showsPiece).toBe(1800 + PIECE_PEEK - view)

    // an answer taller than the view: its newest line's top wins over the piece
    const readsReply = getScrollTop({
      end: 3000,
      view,
      question: 1000,
      newest: 1100,
      piece: 1900,
    })
    expect(readsReply).toBe(1100 - SCROLL_GAP)
  })

  it('never goes above the top', () => {
    expect(
      getScrollTop({ end: 500, view, question: 4, newest: 4, piece: 60 }),
    ).toBe(0)
  })
})

describe('fill glow', () => {
  function makePiece() {
    const root = document.createElement('div')
    root.innerHTML = `
      <label class="fill-part"><input type="checkbox" /> Email</label>
      <label class="fill-part"><input type="checkbox" /> Web form</label>
      <div class="fill-part"><input value="Acme" /></div>
      <p>Pick any</p>`
    return root
  }

  it('finds the parts whose value, check or text changed, and new ones', () => {
    const root = makePiece()
    const [email, form, title] = root.querySelectorAll('.fill-part')
    const before = getFillSnapshot(root)

    form.querySelector('input').checked = true
    title.querySelector('input').value = 'Acme Leads'
    const added = document.createElement('div')
    added.className = 'fill-part'
    added.textContent = 'ravi@delhi.in'
    root.append(added)

    const filled = getFilledParts(root, before)
    expect(filled).toEqual([form, title, added])
    expect(getFilledParts(root, getFillSnapshot(root))).toEqual([])
    glow(filled)
    expect(form.classList.contains(GLOW_CLASS)).toBe(true)
    expect(email.classList.contains(GLOW_CLASS)).toBe(false)
  })

  it('reads data-state and aria-checked of controls such as Radio', () => {
    const root = document.createElement('div')
    root.innerHTML =
      '<button class="fill-part" data-state="unchecked">Take turns</button>'
    const before = getFillSnapshot(root)
    root.firstChild.setAttribute('data-state', 'checked')
    expect(getFilledParts(root, before)).toEqual([root.firstChild])
  })

  it('takes no piece', () => {
    expect(getFillSnapshot(null).size).toBe(0)
    expect(getFilledParts(null, new Map())).toEqual([])
  })

  it('glows a part until its animation ends, and again on the next fill', () => {
    const part = document.createElement('div')
    glow([part])
    expect(part.classList.contains(GLOW_CLASS)).toBe(true)
    part.dispatchEvent(animationEnd(GLOW_CLASS))
    expect(part.classList.contains(GLOW_CLASS)).toBe(false)
    glow([part])
    glow([part])
    expect(part.classList.contains(GLOW_CLASS)).toBe(true)
  })

  it("keeps glowing when a child's animation ends", () => {
    const part = document.createElement('div')
    const input = document.createElement('input')
    part.append(input)
    glow([part])
    input.dispatchEvent(animationEnd(GLOW_CLASS))
    part.dispatchEvent(animationEnd('pulse'))
    expect(part.classList.contains(GLOW_CLASS)).toBe(true)
  })
})

function animationEnd(animationName) {
  return Object.assign(new Event('animationend', { bubbles: true }), {
    animationName,
  })
}

describe('slide', () => {
  it('moves the piece from where it was to its place', () => {
    const element = { animate: vi.fn(() => 'animation') }
    expect(slide(element, 120)).toBe('animation')
    expect(element.animate).toHaveBeenCalledWith(
      [{ transform: 'translateY(-120px)' }, { transform: 'none' }],
      expect.objectContaining({ duration: 200 }),
    )
  })

  it('does nothing when the piece did not move', () => {
    const element = { animate: vi.fn() }
    expect(slide(element, 0)).toBe(null)
    expect(element.animate).not.toHaveBeenCalled()
  })
})
