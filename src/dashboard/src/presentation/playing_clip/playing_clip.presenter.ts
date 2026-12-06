import type { ToastTone } from '../../common/components/toast'
import { ApiErrorCode, AppErrorKind, toastError } from '../../common/errors/app_error'
import { toAppError } from '../../common/errors/to_app_error'
import type { Profile } from '../../domain/entities/profile.entity'
import type { DetectionHistoryContainer } from '../../infrastructure/providers/detection_history.container'
import type { PlayingClipAction } from './playing_clip.actions'

export interface PlayingClipPresenterContext {
  container: DetectionHistoryContainer
  dispatch: (action: PlayingClipAction) => void
  toast: (message: string, tone?: ToastTone, diagnostic?: string) => void
}

/** What the screen around the clip does with an outcome: name the person, drop the detection. */
export type CorrectedClip = (
  eventId: string,
  identity: string | null,
  profileId: string | null,
) => void
export type DeletedClip = (eventId: string) => void

export function buildPlayingClipPresenter({
  container,
  dispatch,
  toast,
}: PlayingClipPresenterContext) {
  // The read for « Corriger » on its way; closing the sheet forgets it, so its answer opens nothing.
  let identityRead: object | null = null

  return {
    onOpenActions() {
      dispatch({ type: 'SHEET_OPENED', sheet: 'actions' })
    },
    // The people come first: the sheet opens on the whole list, never on half of it.
    async onOpenIdentity(): Promise<void> {
      if (identityRead) return
      const read = {}
      identityRead = read
      try {
        const profiles = await container.getProfiles.execute()
        if (identityRead !== read) return
        dispatch({ type: 'PROFILES_LOADED', profiles })
        dispatch({ type: 'SHEET_OPENED', sheet: 'identity' })
      } catch (e) {
        if (identityRead === read) toastError(toast, toAppError(e))
      } finally {
        if (identityRead === read) identityRead = null
      }
    },
    onCloseSheet() {
      identityRead = null
      dispatch({ type: 'SHEET_CLOSED' })
    },

    async onCorrect(eventId: string, profile: Profile | null, done: CorrectedClip): Promise<void> {
      dispatch({ type: 'SHEET_CLOSED' })
      try {
        await container.correctDetectionIdentity.execute(eventId, profile?.id ?? null)
        done(eventId, profile?.name ?? null, profile?.id ?? null)
        toast(profile ? 'Reconnaissance corrigée' : 'Identité retirée', 'success')
      } catch (e) {
        toastError(toast, toAppError(e), 'La correction de l’identité n’a pas abouti.')
      }
    },

    onAskDelete(eventId: string) {
      identityRead = null
      dispatch({ type: 'DELETE_ASKED', eventId })
    },
    onDismissDelete() {
      dispatch({ type: 'DELETE_DISMISSED' })
    },

    async onDelete(eventId: string, done: DeletedClip): Promise<void> {
      try {
        await container.deleteDetection.execute(eventId)
        dispatch({ type: 'DELETE_DISMISSED' })
        done(eventId)
        toast('Détection supprimée.', 'info')
      } catch (e) {
        const error = toAppError(e)
        dispatch({ type: 'DELETE_DISMISSED' })
        // Already gone is the outcome asked for, said as such, never a failure to retry.
        if (error.kind === AppErrorKind.NotFound) {
          done(eventId)
          toast('Cette détection n’existe plus.', 'info')
          return
        }
        // A detection still being filmed is a rule to wait for, not a breakdown to photograph.
        if (
          error.code === ApiErrorCode.DetectionInProgress &&
          error.kind === AppErrorKind.Unknown
        ) {
          toast(error.message, 'info')
          return
        }
        toastError(toast, error, failureSentence(error.code))
      }
    },
  }
}

/** Whether anything is already gone decides what a retry means (HIST-14). */
function failureSentence(code: string | undefined): string | undefined {
  switch (code) {
    case ApiErrorCode.ErasureFailed:
      return 'La surveillance n’a pas pu supprimer cette détection : rien n’a été effacé. Réessayez dans un instant.'
    case ApiErrorCode.ErasureIncomplete:
      return 'La détection n’a été effacée qu’en partie. Réessayez pour terminer.'
    default:
      return undefined
  }
}
