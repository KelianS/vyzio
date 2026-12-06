import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { makeDetectionEvent } from '../../testing/detection_fixture'
import { makeProfile } from '../../testing/profile_fixture'
import { failure, fakeNetwork, late, ok } from '../../testing/fake_network'
import { renderScreen } from '../../testing/render_screen'
import { PlayingClip } from './playing_clip.component'

const CLIP = makeDetectionEvent({ hasClip: true, identity: 'Alex', profileId: 'profile-1' })

function renderPlayingClip(outcomes: { onEnded?: () => void; onCorrected?: () => void } = {}) {
  return renderScreen(
    <PlayingClip
      event={CLIP}
      labels={[]}
      clipGone={false}
      onVideoError={() => undefined}
      onEnded={outcomes.onEnded}
      onCorrected={outcomes.onCorrected ?? (() => undefined)}
      onDeleted={() => undefined}
    />,
  )
}

async function openTheMenu() {
  await userEvent.click(await screen.findByRole('button', { name: 'Plus d’actions' }))
  return screen.findByRole('dialog')
}

describe('PlayingClip', () => {
  it('PlayingClip_ShouldHoldTheClip_WhenItEndsWhileItsMenuIsOpen', async () => {
    // Arrange
    fakeNetwork({ 'GET /api/profiles': ok([]) })
    const onEnded = vi.fn()
    renderPlayingClip({ onEnded })
    await openTheMenu()

    // Act
    fireEvent.ended(document.querySelector('video')!)

    // Assert
    expect(onEnded).not.toHaveBeenCalled()
  })

  it('onOpenActions_ShouldReadNoPeople_WhenTheMenuOpens', async () => {
    // Arrange
    const network = fakeNetwork({ 'GET /api/profiles': ok([]) })
    renderPlayingClip()

    // Act
    await openTheMenu()

    // Assert
    expect(network.sent).not.toContainEqual(expect.objectContaining({ route: 'GET /api/profiles' }))
  })

  it('onOpenIdentity_ShouldOpenOnTheWholeListOfPeople_WhenTheirReadAnswers', async () => {
    // Arrange
    fakeNetwork({
      'GET /api/profiles': late(ok([makeProfile({ id: 'profile-1', name: 'Alex' })]), 50),
    })
    renderPlayingClip()
    const actions = await openTheMenu()

    // Act
    await userEvent.click(
      within(actions).getByRole('button', { name: 'Corriger la reconnaissance' }),
    )
    const before = screen.queryByRole('dialog', { name: 'Qui est-ce ?' })
    const identity = await screen.findByRole('dialog', { name: 'Qui est-ce ?' })

    // Assert
    expect(before).not.toBeInTheDocument()
    expect(within(identity).getByRole('button', { name: /Alex/ })).toBeInTheDocument()
  })

  it('onCorrect_ShouldSayTheCorrectionFailedAndChangeNothing_WhenTheBackendRefuses', async () => {
    // Arrange
    fakeNetwork({
      'GET /api/profiles': ok([makeProfile({ id: 'profile-1', name: 'Alex' })]),
      'PATCH /api/detection-events/event-1/identity': failure(500),
    })
    const onCorrected = vi.fn()
    renderPlayingClip({ onCorrected })
    const actions = await openTheMenu()
    await userEvent.click(
      within(actions).getByRole('button', { name: 'Corriger la reconnaissance' }),
    )

    // Act
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: 'Qui est-ce ?' })).getByRole('button', {
        name: /Inconnu/,
      }),
    )

    // Assert
    expect(
      await screen.findByText(/La correction de l’identité n’a pas abouti/),
    ).toBeInTheDocument()
    expect(onCorrected).not.toHaveBeenCalled()
  })
})
