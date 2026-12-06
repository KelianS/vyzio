import { describe, expect, it } from 'vitest'
import { AppErrorKind, type AppError } from '../../common/errors/app_error'
import type { PtzPreset } from '../../domain/entities/ptz_preset.entity'
import { makeDetectionEvent } from '../../testing/detection_fixture'
import { liveViewReducer } from './live_view.reducer'
import { buildInitialLiveViewUido } from './live_view.uido'

const parking: PtzPreset = {
  presetId: 2,
  label: 'Parking',
  thumbnail: false,
  panMs: 7,
  tiltMs: 4,
}

const readError: AppError = { kind: AppErrorKind.Server, status: 502 }

describe('liveViewReducer', () => {
  it.each([
    { currentPosition: { x: 7, y: 4 }, active: 2 },
    { currentPosition: { x: 7, y: 5 }, active: null },
    { currentPosition: null, active: null },
  ])(
    'liveViewReducer_ShouldMarkTheSavedPositionTheCameraSitsOn_WhenThePresetsLoad (active: $active)',
    ({ currentPosition, active }) => {
      // Arrange
      const state = buildInitialLiveViewUido()

      // Act
      const next = liveViewReducer(state, {
        type: 'PRESETS_LOADED',
        presets: [parking],
        calibrated: true,
        currentPosition,
      })

      // Assert
      expect(next.activePresetId).toBe(active)
    },
  )

  it('liveViewReducer_ShouldForgetTheSlots_WhenTheCameraCannotSayWhichItHolds', () => {
    // Arrange
    const state = liveViewReducer(buildInitialLiveViewUido(), {
      type: 'PRESETS_LOADED',
      presets: [parking],
      calibrated: true,
      currentPosition: null,
    })

    // Act
    const next = liveViewReducer(state, { type: 'PRESETS_FAILED', error: readError })

    // Assert
    expect(next.presets).toBeNull()
    expect(next.presetsError).toBe(readError)
  })

  it('liveViewReducer_ShouldShowTheHeldSlotWithItsThumbnail_WhenTheCaptureLands', () => {
    // Arrange
    const state = liveViewReducer(buildInitialLiveViewUido(), {
      type: 'PRESETS_LOADED',
      presets: [parking],
      calibrated: true,
      currentPosition: null,
    })

    // Act
    const next = liveViewReducer(state, { type: 'THUMBNAIL_CAPTURED', presetId: 2, version: 9 })

    // Assert
    expect(next.presets).toEqual([{ ...parking, thumbnail: true }])
  })

  it('liveViewReducer_ShouldWatchTheChosenQuality_WhenTheUserSwitchesIt', () => {
    // Arrange
    const state = buildInitialLiveViewUido()

    // Act
    const next = liveViewReducer(state, { type: 'QUALITY_CHOSEN', quality: 'high' })

    // Assert
    expect(state.quality).toBe('low')
    expect(next.quality).toBe('high')
  })

  it('liveViewReducer_ShouldTurnTheSoundOnThenOff_WhenTheUserTogglesItTwice', () => {
    // Arrange
    const state = buildInitialLiveViewUido()

    // Act
    const on = liveViewReducer(state, { type: 'SOUND_TOGGLED' })
    const off = liveViewReducer(on, { type: 'SOUND_TOGGLED' })

    // Assert
    expect([state.soundOn, on.soundOn, off.soundOn]).toEqual([false, true, false])
  })

  it('liveViewReducer_ShouldNeverShowTheClipsAsEmpty_WhenTheirReadFails', () => {
    // Arrange
    const state = { ...buildInitialLiveViewUido(), clips: [] }

    // Act
    const next = liveViewReducer(state, { type: 'CLIPS_FAILED', error: readError })

    // Assert
    expect(next.clips).toBeNull()
    expect(next.clipsError).toBe(readError)
  })

  it('liveViewReducer_ShouldGiveThePictureBackToTheLive_WhenTheUserComesBackFromAClip', () => {
    // Arrange
    const playing = liveViewReducer(buildInitialLiveViewUido(), {
      type: 'CLIP_PLAYED',
      eventId: 'event-1',
    })

    // Act
    const next = liveViewReducer(playing, { type: 'LIVE_RESUMED' })

    // Assert
    expect(playing.playingId).toBe('event-1')
    expect(next.playingId).toBeNull()
  })

  it('liveViewReducer_ShouldNameOnlyTheCorrectedClip_WhenTheCorrectionSucceeds', () => {
    // Arrange
    const listed = liveViewReducer(buildInitialLiveViewUido(), {
      type: 'CLIPS_LOADED',
      clips: [makeDetectionEvent({ eventId: 'e1' }), makeDetectionEvent({ eventId: 'e2' })],
      labels: [],
    })

    // Act
    const next = liveViewReducer(listed, {
      type: 'CLIP_CORRECTED',
      eventId: 'e2',
      identity: 'Alice',
      profileId: 'profile-1',
    })

    // Assert
    expect(next.clips?.map((clip) => clip.identity)).toEqual([null, 'Alice'])
  })

  it('liveViewReducer_ShouldDropTheClipAndGiveThePictureBackToTheLive_WhenThePlayingClipIsDeleted', () => {
    // Arrange
    const listed = liveViewReducer(buildInitialLiveViewUido(), {
      type: 'CLIPS_LOADED',
      clips: [makeDetectionEvent({ eventId: 'e1' }), makeDetectionEvent({ eventId: 'e2' })],
      labels: [],
    })
    const playing = liveViewReducer(listed, { type: 'CLIP_PLAYED', eventId: 'e1' })

    // Act
    const next = liveViewReducer(playing, { type: 'CLIP_DELETED', eventId: 'e1' })

    // Assert
    expect(next.clips?.map((clip) => clip.eventId)).toEqual(['e2'])
    expect(next.playingId).toBeNull()
  })
})
