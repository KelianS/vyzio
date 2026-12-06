import type { PlayingClipAction } from './playing_clip.actions'
import type { PlayingClipUido } from './playing_clip.uido'

/** While its actions are open the clip holds still, so they never land on the next one. */
export function holdsTheClip(state: PlayingClipUido): boolean {
  return state.sheet !== null || state.deletingEventId !== null
}

export function playingClipReducer(
  state: PlayingClipUido,
  action: PlayingClipAction,
): PlayingClipUido {
  switch (action.type) {
    case 'SHEET_OPENED':
      return { ...state, sheet: action.sheet }
    case 'SHEET_CLOSED':
      return { ...state, sheet: null }
    case 'PROFILES_LOADED':
      return { ...state, profiles: action.profiles }
    case 'DELETE_ASKED':
      return { ...state, sheet: null, deletingEventId: action.eventId }
    case 'DELETE_DISMISSED':
      return { ...state, deletingEventId: null }
  }
}
