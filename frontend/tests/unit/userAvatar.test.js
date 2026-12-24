import { createApp, h } from 'vue'

vi.mock('frappe-ui', () => ({
  Avatar: {
    props: ['label', 'image'],
    setup:
      (props, { slots }) =>
      () =>
        h('div', { 'data-label': props.label, 'data-image': props.image }, [
          slots.indicator?.(),
        ]),
  },
}))
vi.mock('@/stores/users', () => ({
  usersStore: () => ({
    getUser: (user) => ({
      name: user,
      full_name: user === 'anita@acme.in' ? 'Anita Rao' : user,
      user_image: user === 'anita@acme.in' ? '/anita.png' : null,
    }),
  }),
}))
vi.mock('@/stores/availability', () => ({
  availabilityStore: () => ({
    crmUserStatus: (user) =>
      user === 'anita@acme.in' ? { name: 'Available', color: 'green' } : null,
    dotColor: (status) => `dot-${status.color}`,
  }),
}))

const { default: UserAvatar } = await import('@/components/UserAvatar.vue')

function render(props) {
  const root = document.createElement('div')
  const app = createApp({ render: () => h(UserAvatar, props) })
  app.mount(root)
  const avatar = root.firstElementChild
  const result = {
    label: avatar.dataset.label,
    image: avatar.dataset.image,
    dot: avatar.querySelector('span')?.className,
  }
  app.unmount()
  return result
}

describe('UserAvatar', () => {
  it('shows a CRM user with their status dot', () => {
    expect(render({ user: 'anita@acme.in' })).toEqual({
      label: 'Anita Rao',
      image: '/anita.png',
      dot: 'block size-full rounded-full dot-green',
    })
  })

  it('leaves the dot off for a contact', () => {
    expect(render({ user: 'buyer@client.com' }).dot).toBeUndefined()
  })

  it('leaves the dot off when asked to hide it', () => {
    expect(
      render({ user: 'anita@acme.in', hideStatus: true }).dot,
    ).toBeUndefined()
  })

  it('takes a label and image in place of the user record', () => {
    const avatar = render({
      user: 'anita@acme.in',
      label: 'Caller',
      image: '/caller.png',
    })
    expect([avatar.label, avatar.image]).toEqual(['Caller', '/caller.png'])
  })
})
