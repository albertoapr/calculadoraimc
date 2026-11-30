import type { EditableProfile } from '../types/domain'

/** Only these fields may be persisted by each section's save button. */
export const trainerSectionFields = {
  personal: ['name', 'dateOfBirth', 'sex'],
  contact: ['instagram'],
  professional: ['cref', 'graduacao', 'education'],
  locations: ['cities', 'academias', 'academyIds'],
  about: ['aboutMe'],
  work: ['workingMethod'],
  pricing: ['pricing'],
  page: ['slug', 'tagline'],
} as const satisfies Record<string, readonly (keyof EditableProfile)[]>

export type TrainerProfileSection = keyof typeof trainerSectionFields

export function pickTrainerSection(profile: EditableProfile, section: TrainerProfileSection): Partial<EditableProfile> {
  return Object.fromEntries(trainerSectionFields[section].map(key => {
    const value = profile[key]
    return [key, Array.isArray(value) ? [...value] : value]
  })) as Partial<EditableProfile>
}

export function mergeTrainerSection(current: EditableProfile, draft: EditableProfile, section: TrainerProfileSection): EditableProfile {
  return { ...current, ...pickTrainerSection(draft, section) }
}
