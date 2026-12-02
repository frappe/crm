import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'

// The whatsapp branch that CRM builds @whatsapp/ui from when the app is not beside CRM, as in
// CI and the prebuilt assets. CRM's develop follows whatsapp's develop; a CRM release branch
// sets the whatsapp release branch it ships with.
const WHATSAPP_BRANCH = 'develop'
const REPOSITORY = 'https://github.com/frappe/whatsapp'

const sibling = path.resolve(import.meta.dirname, '../../whatsapp')
const cached = path.resolve(
  import.meta.dirname,
  '.cache/whatsapp',
  WHATSAPP_BRANCH,
)

// The whatsapp app is optional on a site, so CRM always builds its WhatsApp screens and
// shows them only where the app is installed.
export function whatsappUISource() {
  const checkout = fs.existsSync(path.join(sibling, 'ui/src'))
    ? sibling
    : checkoutBranch()
  return path.join(checkout, 'ui/src')
}

function checkoutBranch() {
  if (!fs.existsSync(path.join(cached, 'ui/src'))) {
    fs.rmSync(cached, { recursive: true, force: true })
    git([
      'clone',
      '--quiet',
      '--depth',
      '1',
      '--branch',
      WHATSAPP_BRANCH,
      REPOSITORY,
      cached,
    ])
    return cached
  }
  // A branch moves, so a cached checkout is brought up to its tip on every build.
  try {
    git([
      '-C',
      cached,
      'fetch',
      '--quiet',
      '--depth',
      '1',
      'origin',
      WHATSAPP_BRANCH,
    ])
    git(['-C', cached, 'reset', '--quiet', '--hard', 'FETCH_HEAD'])
  } catch {
    console.warn(
      `Could not update whatsapp ${WHATSAPP_BRANCH}; building from the cached checkout.`,
    )
  }
  return cached
}

function git(args) {
  execFileSync('git', args, { stdio: 'inherit' })
}
