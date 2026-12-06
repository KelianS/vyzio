import type { Toast } from '../../common/components/toast'
import { ApiErrorCode, toastError } from '../../common/errors/app_error'
import { toAppError } from '../../common/errors/to_app_error'
import { latestOnly } from '../../common/presenter/latest_only'
import type { LiveQuality } from '../../domain/entities/camera.entity'
import type { LivePlayback } from '../../domain/entities/live_playback.entity'
import type { CamerasContainer } from '../../infrastructure/providers/cameras.container'
import type { DetectionHistoryContainer } from '../../infrastructure/providers/detection_history.container'
import { explainVideoFailure } from '../../common/detection/explain_video_failure'
import { setCamerasPrivacy } from '../hub/privacy_toggle'
import type { LiveViewAction } from './live_view.actions'
import type { PtzDirection } from './live_view.uido'

// Well within the few seconds after which the server stops a hold it no longer hears about (ADR-09).
const HOLD_SIGNAL_MS = 1000
const MOVE_SPEED = 50
// The clips the Détections tab lists: the page of all of them is one tap away (LIVE-20).
const CLIPS_SHOWN = 20
// A native preset move goes on after the camera acknowledges it: capture once a full move has had time to end (ADR-09).
const CAPTURE_DELAY_MS = 6000

export interface LiveViewPresenterContext {
  container: CamerasContainer
  history: DetectionHistoryContainer
  dispatch: (action: LiveViewAction) => void
  toast: Toast
}

interface Hold {
  cameraId: string
  signal: ReturnType<typeof setInterval> | null
}

export function buildLiveViewPresenter({
  container,
  history,
  dispatch,
  toast,
}: LiveViewPresenterContext) {
  const nextPresetsRead = latestOnly()
  const nextClipsRead = latestOnly()

  let hold: Hold | null = null
  // A press sends up to three calls: a failure is shown once per press, not once per call.
  let failureShown = false
  // A go-to, a joystick press or a calibration cancels a pending capture; a newer capture replaces it.
  let pendingCapture: ReturnType<typeof setTimeout> | null = null

  function cancelPendingCapture() {
    if (pendingCapture) clearTimeout(pendingCapture)
    pendingCapture = null
  }

  function reportMoveFailure(e: unknown) {
    if (failureShown) return
    failureShown = true
    toastError(toast, toAppError(e))
  }

  function stopSignalling(current: Hold) {
    if (current.signal) clearInterval(current.signal)
    current.signal = null
  }

  function signal(current: Hold) {
    container.ptzSignalMove
      .execute(current.cameraId)
      .then((held) => {
        if (!held) stopSignalling(current)
      })
      .catch((e: unknown) => {
        stopSignalling(current)
        reportMoveFailure(e)
      })
  }

  // Every press is one move, started at once so the camera opens its session while the finger is down (ADR-09).
  function startHold(cameraId: string, direction: PtzDirection) {
    const current: Hold = { cameraId, signal: null }
    current.signal = setInterval(() => signal(current), HOLD_SIGNAL_MS)
    hold = current
    container.ptzStartMove.execute(cameraId, direction, MOVE_SPEED).catch((e: unknown) => {
      stopSignalling(current)
      reportMoveFailure(e)
    })
  }

  // The stop does not wait for the start: the server keeps the camera moving for its minimum time, then stops it (ADR-09).
  function endHold() {
    const current = hold
    hold = null
    if (!current) return
    stopSignalling(current)
    container.ptzStopMove.execute(current.cameraId).catch(reportMoveFailure)
  }

  async function readPresets(cameraId: string) {
    const { presets, calibrated, currentPosition } = await container.getPtzPresets.execute(cameraId)
    dispatch({ type: 'PRESETS_LOADED', presets, calibrated, currentPosition })
  }

  // A missed capture fails under a thumbnail already shown: it stays, and a toast says so (DESIGN SYSTEM § Errors).
  function captureThumbnailSoon(cameraId: string, presetId: number, label: string) {
    cancelPendingCapture()
    pendingCapture = setTimeout(() => {
      pendingCapture = null
      container.capturePtzPresetThumbnail
        .execute(cameraId, presetId)
        .then(() => dispatch({ type: 'THUMBNAIL_CAPTURED', presetId, version: Date.now() }))
        .catch((e: unknown) => {
          toastError(
            toast,
            toAppError(e),
            `La miniature de la position « ${label} » n’a pas été mise à jour.`,
          )
        })
    }, CAPTURE_DELAY_MS)
  }

  async function save(cameraId: string, presetId: number, label: string) {
    dispatch({ type: 'SAVE_STARTED', presetId })
    try {
      await container.ptzSaveCurrentAsPreset.execute(cameraId, presetId)
      toast(`Position « ${label} » enregistrée.`, 'success')
      await readPresets(cameraId)
      dispatch({ type: 'SAVE_SUCCEEDED', presetId })
      captureThumbnailSoon(cameraId, presetId, label)
    } catch (e) {
      const error = toAppError(e)
      if (error.code === ApiErrorCode.NotCalibrated) dispatch({ type: 'CALIBRATION_LOST' })
      toastError(toast, error)
    } finally {
      dispatch({ type: 'PRESET_ACTION_FINISHED', presetId })
    }
  }

  return {
    openStream(
      video: HTMLVideoElement,
      cameraId: string,
      quality: LiveQuality,
      withSound: boolean,
      onPlayback: (playback: LivePlayback) => void,
    ) {
      return container.openLiveStream.execute(video, cameraId, quality, withSound, onPlayback)
    },

    onChooseQuality(quality: LiveQuality) {
      dispatch({ type: 'QUALITY_CHOSEN', quality })
    },

    onToggleSound() {
      dispatch({ type: 'SOUND_TOGGLED' })
    },

    // Moving to another camera keeps the view mounted: only the latest read may answer.
    onOpen(cameraId: string) {
      const isLatest = nextPresetsRead()
      dispatch({ type: 'PRESETS_STARTED' })
      container.getPtzPresets
        .execute(cameraId)
        .then(({ presets, calibrated, currentPosition }) => {
          if (isLatest()) dispatch({ type: 'PRESETS_LOADED', presets, calibrated, currentPosition })
        })
        .catch((e: unknown) => {
          if (isLatest()) dispatch({ type: 'PRESETS_FAILED', error: toAppError(e) })
        })
    },

    onPress(cameraId: string, direction: PtzDirection) {
      if (hold) return
      failureShown = false
      cancelPendingCapture()
      dispatch({ type: 'MOVE_STARTED' })
      startHold(cameraId, direction)
    },

    // Closing the view mid-press stops the camera.
    onClose: endHold,
    onRelease: endHold,

    async onGoTo(cameraId: string, presetId: number, label: string) {
      cancelPendingCapture()
      dispatch({ type: 'GOTO_STARTED', presetId })
      try {
        await container.ptzGoToPreset.execute(cameraId, presetId)
        dispatch({ type: 'GOTO_SUCCEEDED', presetId })
        // A move takes time: without an acknowledgement, the press looks like it did nothing.
        toast(`Caméra en position « ${label} ».`, 'success')
        captureThumbnailSoon(cameraId, presetId, label)
      } catch (e) {
        toastError(toast, toAppError(e))
      } finally {
        dispatch({ type: 'PRESET_ACTION_FINISHED', presetId })
      }
    },

    onSave: save,

    onAskOverride(presetId: number) {
      dispatch({ type: 'OVERRIDE_ASKED', presetId })
    },
    onCancelOverride() {
      dispatch({ type: 'OVERRIDE_CLOSED' })
    },
    async onConfirmOverride(cameraId: string, presetId: number, label: string) {
      await save(cameraId, presetId, label)
      dispatch({ type: 'OVERRIDE_CLOSED' })
    },

    // Moving to another camera keeps the view mounted: only the latest read may answer.
    onOpenClips(camera: string) {
      const isLatest = nextClipsRead()
      dispatch({ type: 'CLIPS_STARTED' })
      Promise.all([
        history.getDetectionHistory.execute({ cameras: [camera], limit: CLIPS_SHOWN }),
        history.getCameraLabels.execute(),
      ])
        .then(([page, labels]) => {
          if (isLatest()) dispatch({ type: 'CLIPS_LOADED', clips: page.items, labels })
        })
        .catch((e: unknown) => {
          if (isLatest()) dispatch({ type: 'CLIPS_FAILED', error: toAppError(e) })
        })
    },

    onPlayClip(eventId: string) {
      dispatch({ type: 'CLIP_PLAYED', eventId })
    },

    onBackToLive() {
      dispatch({ type: 'LIVE_RESUMED' })
    },

    onClipCorrected(eventId: string, identity: string | null, profileId: string | null) {
      dispatch({ type: 'CLIP_CORRECTED', eventId, identity, profileId })
    },

    onClipDeleted(eventId: string) {
      dispatch({ type: 'CLIP_DELETED', eventId })
    },

    onClipFailed(eventId: string) {
      return explainVideoFailure(
        history.checkDetectionClip,
        eventId,
        () => dispatch({ type: 'CLIP_GONE', eventId }),
        toast,
      )
    },

    // No confirmation (PRIV-21): the view's own change is the answer.
    async onSetPrivacy(cameraId: string, active: boolean) {
      dispatch({ type: 'PRIVACY_STARTED' })
      await setCamerasPrivacy(container, toast, [cameraId], active)
      dispatch({ type: 'PRIVACY_FINISHED' })
    },

    async onCalibrate(cameraId: string) {
      cancelPendingCapture()
      dispatch({ type: 'CALIBRATE_STARTED' })
      try {
        await container.ptzCalibrate.execute(cameraId)
        await readPresets(cameraId)
        toast('Caméra calibrée. Les positions sont de nouveau utilisables.', 'success')
      } catch (e) {
        toastError(toast, toAppError(e))
      } finally {
        dispatch({ type: 'CALIBRATE_FINISHED' })
      }
    },
  }
}
