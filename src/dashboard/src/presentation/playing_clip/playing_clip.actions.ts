import type { Profile } from '../../domain/entities/profile.entity'
import type { ClipSheet } from './playing_clip.uido'

export type PlayingClipAction =
  | { type: 'SHEET_OPENED'; sheet: ClipSheet }
  | { type: 'SHEET_CLOSED' }
  | { type: 'PROFILES_LOADED'; profiles: Profile[] }
  | { type: 'DELETE_ASKED'; eventId: string }
  | { type: 'DELETE_DISMISSED' }
