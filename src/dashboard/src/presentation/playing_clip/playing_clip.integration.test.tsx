import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { makeDetectionEvent } from '../../testing/detection_fixture'
import { makeProfile } from '../../testing/profile_fixture'
import { failure, fakeNetwork, held, ok } from '../../testing/fake_network'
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
    const people = held(ok([makeProfile({ id: 'profile-1', name: 'Alex' })]))
    fakeNetwork({ 'GET /api/profiles': people.answer })
    renderPlayingClip()
    const actions = await openTheMenu()
    await userEvent.click(
      within(actions).getByRole('button', { name: 'Corriger la reconnaissance' }),
    )
    const before = screen.queryByRole('dialog', { name: 'Qui est-ce ?' })

    // Act
    people.release()
    const identity = await screen.findByRole('dialog', { name: 'Qui est-ce ?' })

    // Assert
    expect(before).not.toBeInTheDocument()
    expect(within(identity).getByRole('button', { name: /Alex/ })).toBeInTheDocument()
  })

  it('onOpenIdentity_ShouldOpenNothingAndReadOnce_WhenTheMenuClosesBeforeThePeopleAnswer', async () => {
    // Arrange
    const people = held(ok([makeProfile({ id: 'profile-1', name: 'Alex' })]))
    const network = fakeNetwork({ 'GET /api/profiles': people.answer })
    renderPlayingClip()
    const actions = await openTheMenu()
    const correct = within(actions).getByRole('button', { name: 'Corriger la reconnaissance' })
    await userEvent.click(correct)
    await userEvent.click(correct)
    await userEvent.keyboard('{Escape}')

    // Act
    await act(async () => people.release())

    // Assert
    expect(screen.queryByRole('dialog', { name: 'Qui est-ce ?' })).not.toBeInTheDocument()
    expect(network.sent.filter((sent) => sent.route === 'GET /api/profiles')).toHaveLength(1)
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
