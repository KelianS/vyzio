import { describe, expect, it } from 'vitest'
import { holdsTheClip, playingClipReducer } from './playing_clip.reducer'
import { buildInitialPlayingClipUido } from './playing_clip.uido'

describe('holdsTheClip', () => {
  it.each(['actions', 'identity'] as const)(
    'holdsTheClip_ShouldHoldTheClip_WhenItsSheetIsOpen (%s)',
    (sheet) => {
      // Arrange
      const acting = { ...buildInitialPlayingClipUido(), sheet }

      // Act
      const held = holdsTheClip(acting)

      // Assert
      expect(held).toBe(true)
    },
  )

  it('holdsTheClip_ShouldHoldTheClip_WhenItsDeletionWaitsForItsConfirmation', () => {
    // Arrange
    const asked = playingClipReducer(buildInitialPlayingClipUido(), {
      type: 'DELETE_ASKED',
      eventId: 'e1',
    })

    // Act
    const held = holdsTheClip(asked)

    // Assert
    expect(asked.sheet).toBeNull()
    expect(held).toBe(true)
  })

  it('holdsTheClip_ShouldLetTheClipGoOn_WhenNothingIsOpen', () => {
    // Arrange
    const idle = buildInitialPlayingClipUido()

    // Act
    const held = holdsTheClip(idle)

    // Assert
    expect(held).toBe(false)
  })
})
