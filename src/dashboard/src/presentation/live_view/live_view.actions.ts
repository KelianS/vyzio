import type { AppError } from '../../common/errors/app_error'
import type { LiveQuality } from '../../domain/entities/camera.entity'
import type { PtzPreset } from '../../domain/entities/ptz_preset.entity'
import type { DetectionEvent } from '../../domain/entities/detection_event.entity'
import type { DetectionLabel } from '../../domain/entities/detection_label.entity'

export type LiveViewAction =
  | { type: 'QUALITY_CHOSEN'; quality: LiveQuality }
  | { type: 'SOUND_TOGGLED' }
  | { type: 'PRESETS_STARTED' }
  | {
      type: 'PRESETS_LOADED'
      presets: PtzPreset[]
      calibrated: boolean
      currentPosition: { x: number; y: number } | null
    }
  | { type: 'PRESETS_FAILED'; error: AppError }
  | { type: 'MOVE_STARTED' }
  | { type: 'GOTO_STARTED'; presetId: number }
  | { type: 'GOTO_SUCCEEDED'; presetId: number }
  | { type: 'SAVE_STARTED'; presetId: number }
  | { type: 'SAVE_SUCCEEDED'; presetId: number }
  | { type: 'PRESET_ACTION_FINISHED'; presetId: number }
  | { type: 'CALIBRATION_LOST' }
  | { type: 'CALIBRATE_STARTED' }
  | { type: 'CALIBRATE_FINISHED' }
  | { type: 'THUMBNAIL_CAPTURED'; presetId: number; version: number }
  | { type: 'OVERRIDE_ASKED'; presetId: number }
  | { type: 'OVERRIDE_CLOSED' }
  | { type: 'CLIPS_STARTED' }
  | { type: 'CLIPS_LOADED'; clips: DetectionEvent[]; labels: DetectionLabel[] }
  | { type: 'CLIPS_FAILED'; error: AppError }
  | { type: 'CLIP_PLAYED'; eventId: string }
  | { type: 'LIVE_RESUMED' }
  | { type: 'CLIP_CORRECTED'; eventId: string; identity: string | null; profileId: string | null }
  | { type: 'CLIP_DELETED'; eventId: string }
  | { type: 'CLIP_GONE'; eventId: string }
  | { type: 'PRIVACY_STARTED' }
  | { type: 'PRIVACY_FINISHED' }
