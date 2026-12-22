import channels from './channels'
import describe from './describe'
import email from './email'
import form from './form'
import importStep from './import'
import leadSources from './lead_sources'
import leadStatuses from './lead_statuses'
import lostReasons from './lost_reasons'
import owners from './owners'
import pipeline from './pipeline'
import ready from './ready'
import sampleData from './sample_data'
import team from './team'
import website from './website'

import { NEXT, SECTIONS, getHeaderSections } from './sections'

export { NEXT, SECTIONS, getHeaderSections }
export { getSampleDataLabel, hasSampleData } from './sample_data'
export { getResultLine, getScene } from './defineStep'

/*
 * The Flow-led setup's steps, in the order CRM opens them: one file each in
 * this folder (defineStep.js says what a step declares; README.md how to add one).
 */
export const PIECES = [
  sampleData,
  website,
  describe,
  channels,
  email,
  form,
  importStep,
  team,
  owners,
  pipeline,
  leadStatuses,
  leadSources,
  lostReasons,
  ready,
]

export const BRANCHES = PIECES.filter((entry) => entry.kind === 'branch')

export function getPiece(key) {
  return PIECES.find((entry) => entry.key === key)
}

export function getSection(key) {
  return SECTIONS.find((entry) => entry.key === key)
}

/* The first setup step with no stored status that is due; Ready when every step has one. `context`: { completed }. */
export function getNextPieceKey(steps, context = {}) {
  return (
    PIECES.find(
      (entry) =>
        entry.kind !== 'end' &&
        entry.kind !== 'extra' &&
        !steps[entry.key] &&
        (entry.isDue?.(steps, context) ?? true),
    )?.key ?? 'ready'
  )
}

/* A piece of a step with several (Channels and the lead channels): its result line can be redone. */
export function isSubStep(key) {
  const section = getPiece(key)?.section
  return PIECES.filter((entry) => entry.section === section).length > 1
}

/* A section is done once each of its pieces is done or skipped; an `anyDone` one once any is done. */
export function isSectionDone(section, steps) {
  const pieces = PIECES.filter((entry) => entry.section === section)
  // Ready, and Review, which has no piece yet
  if (section === 'ready' || !pieces.length) return false
  if (getSection(section)?.anyDone)
    return pieces.some((entry) => steps[entry.key] === 'done')
  return pieces.every((entry) => steps[entry.key])
}
