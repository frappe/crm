import { useFittedActions } from '@/composables/fittedActions'
import { effectScope, nextTick, ref } from 'vue'

// a row 200px wide: a labelled action takes 80px, an icon 30px, the overflow button 30px
function setup(total, maxLabelled, minimumVisible, width = 200) {
  const row = ref(null)
  const scope = effectScope()
  const fitted = scope.run(() =>
    useFittedActions(
      row,
      () => total,
      () => true,
      () => maxLabelled,
      minimumVisible,
    ),
  )
  const element = document.createElement('div')
  Object.defineProperty(element, 'clientWidth', { get: () => width })
  Object.defineProperty(element, 'scrollWidth', {
    get: () => {
      const { labelled, visible } = fitted
      const overflow = visible.value < total ? 30 : 0
      return (
        labelled.value * 80 + (visible.value - labelled.value) * 30 + overflow
      )
    },
  })
  return { row, element, fitted, scope }
}

async function settle() {
  for (let tick = 0; tick < 20; tick++) await nextTick()
}

describe('useFittedActions', () => {
  it('names every labelled action while they fit', async () => {
    const { row, element, fitted, scope } = setup(3, 2)
    row.value = element
    await settle()
    expect(fitted.labelled.value).toBe(2)
    expect(fitted.visible.value).toBe(3)
    scope.stop()
  })

  it('drops labels first, then moves actions to the overflow, keeping one named', async () => {
    const { row, element, fitted, scope } = setup(6, 2)
    row.value = element
    await settle()
    // one named (80) + three icons (90) + overflow (30) fills the 200px exactly
    expect(fitted.labelled.value).toBe(1)
    expect(fitted.visible.value).toBe(4)
    scope.stop()
  })

  it('may move every action when no label drops and none must stay', async () => {
    // a header row: labels kept (maxLabelled 0), so each action takes 30px
    const { row, element, fitted, scope } = setup(6, 0, 0, 40)
    row.value = element
    await settle()
    expect(fitted.visible.value).toBe(0)
    scope.stop()
  })

  it('moves only the last actions that do not fit, keeping labels', async () => {
    // 3 × 30px + overflow 30px fill 120px; the other 3 move
    const { row, element, fitted, scope } = setup(6, 0, 0, 120)
    row.value = element
    await settle()
    expect(fitted.labelled.value).toBe(0)
    expect(fitted.visible.value).toBe(3)
    scope.stop()
  })
})
