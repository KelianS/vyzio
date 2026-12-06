import type { Profile } from '../../domain/entities/profile.entity'

/** The sheet over the clip: its actions, or who it shows. */
export type ClipSheet = 'actions' | 'identity'

export interface PlayingClipUido {
  sheet: ClipSheet | null
  /** The people a correction can name, read as the menu opens. */
  profiles: Profile[]
  /** The detection whose deletion waits for its confirmation. */
  deletingEventId: string | null
}

export function buildInitialPlayingClipUido(): PlayingClipUido {
  return { sheet: null, profiles: [], deletingEventId: null }
}
