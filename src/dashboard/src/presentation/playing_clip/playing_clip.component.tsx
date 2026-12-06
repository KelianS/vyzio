import { useReducer } from 'react'
import { Ellipsis } from 'lucide-react'
import { useToast } from '../../common/components/toast'
import { ConfirmModal } from '../../common/components/confirm_modal'
import { PressableControl } from '../../common/components/pressable'
import { ClipPlayer } from '../../common/detection/clip_player'
import { clipFileName, clipUrl } from '../../common/detection/detection_formatters'
import { usePresenter } from '../../common/presenter/use_presenter'
import type { DetectionEvent } from '../../domain/entities/detection_event.entity'
import type { DetectionLabel } from '../../domain/entities/detection_label.entity'
import { useAppContainer } from '../../infrastructure/providers/app_container.context'
import { ClipActionsSheet, IdentitySheet } from './components/clip_sheets'
import {
  buildPlayingClipPresenter,
  type CorrectedClip,
  type DeletedClip,
} from './playing_clip.presenter'
import { holdsTheClip, playingClipReducer } from './playing_clip.reducer'
import { buildInitialPlayingClipUido } from './playing_clip.uido'

/** Saved on this device by the browser, never through a third party (HIST-19). */
function download(apiBaseUrl: string, event: DetectionEvent) {
  const link = document.createElement('a')
  link.href = clipUrl(apiBaseUrl, event.eventId)
  link.download = clipFileName(event)
  link.click()
}

/**
 * A clip in its player with its « ⋯ », wherever it plays (HIST-19): correct who it shows, download
 * it, delete it. The screen around it hears what changed through `onCorrected` and `onDeleted`.
 */
export function PlayingClip({
  event,
  labels,
  clipGone,
  withCamera,
  className,
  onVideoError,
  onEnded,
  onCorrected,
  onDeleted,
}: {
  event: DetectionEvent
  labels: readonly DetectionLabel[]
  clipGone: boolean
  withCamera?: boolean
  className?: string
  onVideoError: () => void
  onEnded?: () => void
  onCorrected: CorrectedClip
  onDeleted: DeletedClip
}) {
  const { apiBaseUrl, detectionHistory: container } = useAppContainer()
  const { toast } = useToast()
  const [uido, dispatch] = useReducer(playingClipReducer, undefined, buildInitialPlayingClipUido)
  const presenter = usePresenter(buildPlayingClipPresenter, { container, dispatch, toast })

  return (
    <>
      <ClipPlayer
        event={event}
        labels={labels}
        apiBaseUrl={apiBaseUrl}
        clipGone={clipGone}
        withCamera={withCamera}
        className={className}
        onVideoError={onVideoError}
        onEnded={() => {
          if (!holdsTheClip(uido)) onEnded?.()
        }}
      >
        <PressableControl>
          <button
            type="button"
            aria-label="Plus d’actions"
            aria-haspopup="dialog"
            onClick={presenter.onOpenActions}
            className="absolute top-2.5 right-2.5 flex size-11 items-center justify-center rounded-full bg-glass outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Ellipsis className="size-5" aria-hidden="true" />
          </button>
        </PressableControl>
      </ClipPlayer>

      {uido.sheet === 'actions' && (
        <ClipActionsSheet
          event={event}
          labels={labels}
          downloadable={event.hasClip && !event.mediaExpired && !clipGone}
          onCorrect={() => void presenter.onOpenIdentity()}
          onDownload={() => {
            download(apiBaseUrl, event)
            presenter.onCloseSheet()
          }}
          onDelete={() => presenter.onAskDelete(event.eventId)}
          onClose={presenter.onCloseSheet}
        />
      )}
      {uido.sheet === 'identity' && (
        <IdentitySheet
          event={event}
          profiles={uido.profiles}
          onPick={(profile) => void presenter.onCorrect(event.eventId, profile, onCorrected)}
          onClose={presenter.onCloseSheet}
        />
      )}

      {uido.deletingEventId && (
        <ConfirmModal
          title="Supprimer cette détection ?"
          body="La détection et sa vidéo seront effacées."
          confirmLabel="Supprimer"
          tone="danger"
          onConfirm={() => presenter.onDelete(uido.deletingEventId!, onDeleted)}
          onCancel={presenter.onDismissDelete}
        />
      )}
    </>
  )
}
