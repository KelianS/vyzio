import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { makeCamera } from '../../testing/camera_fixture'
import { makeCapabilityBinding } from '../../testing/capability_binding_fixture'
import { CapabilityStatus } from '../../domain/entities/camera_capability_binding.entity'
import { makeCameraProtocol as protocolRow } from '../../testing/camera_protocol_fixture'
import {
  makeAvailableStream,
  makeCameraStream,
  makeStreamLineup,
} from '../../testing/camera_stream_fixture'
import { failure, fakeNetwork, late, ok } from '../../testing/fake_network'
import { renderScreen } from '../../testing/render_screen'
import { CameraConnectionView } from './camera_connection.component'
import { TESTS_SUSPENDED } from './cameras.formatters'
import { NO_PROTOCOL_YET } from './protocol_labels'
import {
  DETECTION_FALLS_BACK,
  RECORDING_STREAM_KEPT,
  STREAM_NOT_LISTED,
  ROLE_CONSEQUENCES,
  streamFailure,
} from './stream_lines'

const BINDINGS = 'GET /api/cameras/camera-1/capabilities'
const UPDATE = 'PUT /api/cameras/camera-1'
const VERIFY = 'POST /api/cameras/camera-1/verify'
const DELETE = 'DELETE /api/cameras/camera-1'
const DETECT = 'POST /api/cameras/camera-1/capabilities/detect'
const PROBE_PTZ = 'POST /api/cameras/camera-1/capabilities/ptz/probe'
const CAMERAS = 'GET /api/cameras'
const STATS = 'GET /api/system/stats'
const PROTOCOLS = 'GET /api/cameras/camera-1/protocols'
const SEARCH = 'POST /api/cameras/camera-1/protocols/search'
const STREAMS = 'GET /api/cameras/camera-1/streams'
const AVAILABLE = 'GET /api/cameras/camera-1/streams/available'
const TRY_PTZ = 'POST /api/cameras/camera-1/capabilities/ptz/try'
const CONFIRM_PTZ = 'POST /api/cameras/camera-1/capabilities/ptz/confirm'
const TRY_CUT = 'POST /api/cameras/camera-1/capabilities/hardware_privacy/try'

const rtsp = protocolRow()
const onvif = protocolRow({ protocol: 'onvif', effectivePort: 2020 })
const dvrip = protocolRow({ protocol: 'dvrip', effectivePort: 34567 })
const klap = protocolRow({ protocol: 'tapo_klap', effectivePort: 80 })
const v380 = protocolRow({ protocol: 'v380', effectivePort: 8800 })

const mainStream = makeCameraStream()
const recording = makeCameraStream({ role: 'record' })
const detecting = makeCameraStream({
  id: 'sub',
  ordinal: 1,
  path: '/stream2',
  width: 640,
  height: 360,
  fps: 10,
  role: 'detect',
})
const twoStreams = makeStreamLineup([recording, detecting], { detectStreamId: 'sub' })

async function streamLine(quality: string) {
  return within(await screen.findByRole('listitem', { name: quality }))
}

const mainOffer = makeAvailableStream({
  rank: 0,
  path: '/stream1',
  width: 1920,
  height: 1080,
  streamId: 'main',
})
const lighterOffer = makeAvailableStream()

/** The screen's network, its protocols answering with the camera's RTSP row and its one main stream unless a test says otherwise. */
function connectionNetwork(routes: Parameters<typeof fakeNetwork>[0]) {
  return fakeNetwork({
    [PROTOCOLS]: ok([rtsp]),
    [STREAMS]: ok(makeStreamLineup([mainStream])),
    [AVAILABLE]: ok([]),
    ...routes,
  })
}

const camera = makeCamera()
const cameraThatTurns = makeCamera({ ptzSupported: true })
const rtspStream = makeCapabilityBinding({
  capability: 'stream',
  protocol: 'rtsp',
})
const dvripStream = makeCapabilityBinding({ capability: 'stream', protocol: 'dvrip' })
const ptzCapability = makeCapabilityBinding({ capability: 'ptz', protocol: 'onvif' })
const streamToConfigure = makeCapabilityBinding({
  capability: 'stream',
  protocol: 'rtsp',
  verified: false,
  isConfigured: false,
})
const ptzToConfirm = makeCapabilityBinding({
  capability: 'ptz',
  protocol: 'v380',
  verified: false,
  status: CapabilityStatus.ToConfirm,
})
const ptzConfirmed = makeCapabilityBinding({
  capability: 'ptz',
  protocol: 'v380',
  confirmedAt: '2026-10-04T09:30:00Z',
})
const ptzRejected = makeCapabilityBinding({
  capability: 'ptz',
  protocol: 'v380',
  verified: false,
  status: CapabilityStatus.RejectedByUser,
})
const cameraWithoutStream = makeCamera({ status: 'offline', connected: false })
const privacyToConfigure = makeCapabilityBinding({
  capability: 'hardware_privacy',
  protocol: 'tapo_klap',
  verified: false,
  isConfigured: false,
})

function connectionTab(shown = camera) {
  return {
    path: '/settings/cameras/:cameraId/connection',
    url: '/settings/cameras/camera-1/connection',
    outletContext: shown,
  }
}

/** The Général tab, where the camera's access and its protocols sit in place. */
function renderConnection(shown = camera) {
  return renderScreen(<CameraConnectionView />, connectionTab(shown))
}

async function capabilityCards() {
  return within(await screen.findByRole('list', { name: 'Capacités' })).getAllByRole('listitem')
}

async function protocolRows() {
  // The address and account come first in the list; the protocols follow.
  const rows = within(await screen.findByRole('region', { name: 'Connexion' })).getAllByRole(
    'listitem',
  )
  return rows.slice(1)
}

async function cardOf(title: string) {
  const heading = await screen.findByRole('heading', { name: title })
  return within(heading.closest('li') as HTMLElement)
}

/** Opens a capability's row, which a working one leaves closed, then its Options fold. */
async function optionsOf(title: string) {
  const heading = await screen.findByRole('heading', { name: title })
  const row = heading.closest('details') as HTMLDetailsElement
  if (!row.open) await userEvent.click(heading)
  const card = within(heading.closest('li') as HTMLElement)
  await userEvent.click(card.getByText('Options'))
  return card
}

/** A protocol's card in the Connexion list, opened in place. */
async function protocolCard(name: string) {
  const protocols = within(await screen.findByRole('region', { name: 'Connexion' }))
  const heading = protocols.getByRole('heading', { name })
  const card = heading.closest('details') as HTMLDetailsElement
  if (!card.open) await userEvent.click(heading)
  return within(heading.closest('li') as HTMLElement)
}

/** A protocol's card opened on its Options: its port and its account. */
async function protocolOptions(name: string) {
  const card = await protocolCard(name)
  await userEvent.click(card.getByText('Options'))
  return card
}

async function renameTheCamera() {
  const name = await screen.findByLabelText('Nom')
  await userEvent.clear(name)
  await userEvent.type(name, 'Entrée')
}

describe('CameraConnectionView', () => {
  it('onSave_ShouldSaveTheNewNameAndKeepThePassword_WhenTheUserRenamesTheCamera', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([]),
      [UPDATE]: ok(camera),
      [CAMERAS]: ok([]),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    await renameTheCamera()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    // Assert
    expect(await screen.findByText('Connexion enregistrée.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: UPDATE,
        body: expect.objectContaining({ displayName: 'Entrée', password: null }),
      }),
    )
  })

  it('onSave_ShouldKeepTheDraftAndSayWhy_WhenTheSaveFails', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([]), [UPDATE]: failure(500) })
    renderScreen(<CameraConnectionView />, connectionTab())
    await renameTheCamera()

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    // Assert
    expect(await screen.findByText(/Vyzio a rencontré une erreur/)).toBeInTheDocument()
    expect(screen.getByText(/PUT \/api\/cameras\/camera-1 · 500/)).toBeVisible()
    expect(screen.getByLabelText('Nom')).toHaveValue('Entrée')
  })

  it('onVerify_ShouldSayTheCameraIsUnreachableAndWhy_WhenItsStreamDoesNotAnswer', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([]),
      [VERIFY]: ok({ connected: false, guidance: 'Aucun service joignable sur le port 554.' }),
      [CAMERAS]: ok([]),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await cardOf('Flux vidéo')

    // Act
    await userEvent.click(stream.getByRole('button', { name: 'Vérifier' }))

    // Assert
    expect(
      await screen.findByText(
        'Caméra injoignable : vérifiez l’adresse et le compte de la caméra dans Adresse et identifiants, puis les options du flux vidéo.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Aucun service joignable sur le port 554.')).toBeVisible()
  })

  it('onVerify_ShouldSayTheStreamWorks_WhenTheCameraAnswers', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([]), [VERIFY]: ok({ connected: true }), [CAMERAS]: ok([]) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await cardOf('Flux vidéo')

    // Act
    await userEvent.click(stream.getByRole('button', { name: 'Vérifier' }))

    // Assert
    expect(await screen.findByText('Flux vidéo : connexion réussie.')).toBeInTheDocument()
  })

  it('onDelete_ShouldDeleteAndGoBackToTheList_WhenTheUserConfirms', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([]),
      [DELETE]: ok({ deleted: true, message: 'Caméra supprimée.', configPath: '' }),
      [CAMERAS]: ok([]),
    })
    const { router } = renderScreen(<CameraConnectionView />, connectionTab())
    await userEvent.click(await screen.findByRole('button', { name: 'Supprimer cette caméra' }))

    // Act
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer' }),
    )

    // Assert
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/cameras'))
    expect(network.sent).toContainEqual(expect.objectContaining({ route: DELETE }))
  })

  it('onLoad_ShouldShowTheStreamFirstInTheCapabilityWordsAndNoProtocol_WhenTheCameraHasCapabilities', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream, ptzCapability]) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Assert
    const [stream, orientation] = await capabilityCards()
    expect(await within(stream).findByRole('img', { name: 'Fonctionne' })).toBeInTheDocument()
    expect(within(orientation).getByRole('img', { name: 'Fonctionne' })).toBeInTheDocument()
    expect(stream).not.toHaveTextContent('RTSP')
    expect(orientation).not.toHaveTextContent('ONVIF')
  })

  it('onLoad_ShouldListEachProtocolOnceWithItsStateAsACard_WhenTheCameraSpeaksSeveral', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzCapability]),
      [PROTOCOLS]: ok([
        rtsp,
        protocolRow({ protocol: 'onvif', effectivePort: 2020, status: null }),
      ]),
    })

    // Act
    renderConnection()

    // Assert
    const [rtspBox, onvifBox] = await protocolRows()
    expect(within(rtspBox).getByRole('img', { name: 'Accessible' })).toBeInTheDocument()
    expect(within(onvifBox).getByRole('heading', { name: 'ONVIF' })).toBeVisible()
    expect(within(onvifBox).getByText('Pas encore vérifié')).toBeVisible()
    expect(within(onvifBox).queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Chemin du flux')).not.toBeInTheDocument()
  })

  it('CameraConnectionView_ShouldNameTheAddressAndAccountOnAClosedLineAboveTheProtocols_WhenTheTabOpens', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })

    // Act
    renderConnection(makeCamera({ username: 'utilisateur' }))

    // Assert
    const connection = within(await screen.findByRole('region', { name: 'Connexion' }))
    await connection.findByRole('heading', { name: 'RTSP' })
    const [access, rtspBox] = connection.getAllByRole('listitem')
    expect(within(access).getByRole('heading', { name: 'Adresse et identifiants' })).toBeVisible()
    expect(within(access).getByText('192.168.1.10 · utilisateur')).toBeVisible()
    expect(within(access).getByLabelText('Adresse')).not.toBeVisible()
    expect(within(rtspBox).getByRole('heading', { name: 'RTSP' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Rechercher les protocoles' })).toBeVisible()
    expect(screen.queryByText('Avancé')).not.toBeInTheDocument()
    expect(screen.queryByText('Accès')).not.toBeInTheDocument()
  })

  it('AccessCard_ShouldOpenInPlaceOnTheAddressAndAccount_WhenTheUserOpensIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    const { router } = renderConnection()
    const heading = await screen.findByRole('heading', { name: 'Adresse et identifiants' })

    // Act
    await userEvent.click(heading)

    // Assert
    const access = within(heading.closest('li') as HTMLElement)
    expect(access.getByLabelText('Adresse')).toBeVisible()
    expect(access.getByLabelText('Identifiant')).toBeVisible()
    expect(access.getByLabelText('Mot de passe')).toBeVisible()
    expect(router.state.location.pathname).toBe('/settings/cameras/camera-1/connection')
  })

  it('AccessCard_ShouldNameTheTypedAddress_WhenTheUserChangesItBeforeSaving', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderConnection()
    const heading = await screen.findByRole('heading', { name: 'Adresse et identifiants' })
    await userEvent.click(heading)
    const access = within(heading.closest('li') as HTMLElement)

    // Act
    await userEvent.clear(access.getByLabelText('Adresse'))
    await userEvent.type(access.getByLabelText('Adresse'), '192.168.1.51')

    // Assert
    expect(access.getByText('192.168.1.51')).toBeVisible()
    expect(access.queryByText('192.168.1.10')).not.toBeInTheDocument()
  })

  it.each([
    ['Rechercher les protocoles', 'Ajouter un protocole'],
    ['Rechercher les capacités', 'Ajouter une capacité'],
  ])(
    'SectionActions_ShouldEndTheSectionWithRechercherThenAjouter_WhenSomethingIsLeftToAdd (%s)',
    async (searchName, addName) => {
      // Arrange
      connectionNetwork({ [BINDINGS]: ok([rtspStream]), [PROTOCOLS]: ok([rtsp, onvif]) })

      // Act
      renderConnection()

      // Assert
      const add = await screen.findByRole('button', { name: addName })
      const search = screen.getByRole('button', { name: searchName })
      expect(search).toHaveTextContent('Rechercher')
      expect(add).toHaveTextContent('Ajouter')
      expect(search.compareDocumentPosition(add)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    },
  )

  it('CameraConnectionView_ShouldReadConnexionBeforeTheCapabilities_WhenTheTabOpens', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })

    // Act
    renderConnection()

    // Assert
    const connection = await screen.findByRole('region', { name: 'Connexion' })
    const capabilities = screen.getByRole('region', { name: 'Capacités' })
    expect(connection.compareDocumentPosition(capabilities)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it.each([
    ['Injoignable', 'unreachable' as const],
    ['Pas encore vérifié', null],
  ])(
    'ProtocolCard_ShouldStayClosedUnderItsMarkAndWord_WhenTheProtocolIs (%s)',
    async (word, status) => {
      // Arrange
      connectionNetwork({
        [BINDINGS]: ok([rtspStream]),
        [PROTOCOLS]: ok([rtsp, protocolRow({ protocol: 'onvif', effectivePort: 2020, status })]),
      })

      // Act
      renderConnection()

      // Assert
      const [, onvifBox] = await protocolRows()
      expect(within(onvifBox).getByText(word)).toBeVisible()
      expect((onvifBox.querySelector('details') as HTMLDetailsElement).open).toBe(false)
    },
  )

  it('ProtocolCard_ShouldUnfoldInPlace_WhenTheUserOpensAProtocol', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    const { router } = renderConnection()
    const [rtspBox] = await protocolRows()

    // Act
    await userEvent.click(within(rtspBox).getByRole('heading', { name: 'RTSP' }))

    // Assert
    expect(within(rtspBox).getByRole('button', { name: 'Vérifier' })).toBeVisible()
    expect((rtspBox.querySelector('details') as HTMLDetailsElement).open).toBe(true)
    expect(router.state.location.pathname).toBe('/settings/cameras/camera-1/connection')
  })

  it('onLoad_ShouldShowEachStreamAsALineNamedByItsQuality_WhenTheStreamGoesOverRtsp', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    const stream = await optionsOf('Flux vidéo')

    // Assert
    expect(
      await stream.findByRole('listitem', { name: '1920 × 1080 · 15 img/s' }),
    ).toBeInTheDocument()
    expect(stream.getByRole('combobox', { name: 'Protocole' })).toHaveTextContent('RTSP')
    expect(stream.queryByLabelText('Chemin du flux')).not.toBeInTheDocument()
  })

  it('onLoad_ShouldShowDvripChosen_WhenTheCameraStreamsOverDvrip', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([dvripStream]),
      [PROTOCOLS]: ok([protocolRow({ protocol: 'dvrip', effectivePort: 34567 })]),
      [STREAMS]: ok(makeStreamLineup([makeCameraStream({ protocol: 'dvrip', path: null })])),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    const stream = await optionsOf('Flux vidéo')

    // Assert
    expect(stream.getByRole('combobox', { name: 'Protocole' })).toHaveTextContent('DVRIP')
  })

  it('onLoad_ShouldAskToChooseHowTheStreamIsRead_WhenTheStreamHasNoProtocolYet', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([{ ...rtspStream, isConfigured: false }]),
      [PROTOCOLS]: ok([]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    const stream = await cardOf('Flux vidéo')
    expect(await stream.findByText('À configurer')).toBeInTheDocument()
    expect(stream.getByRole('button', { name: 'Vérifier' })).toBeDisabled()
  })

  it('onLoad_ShouldKeepTheLastStreamFailureForSupport_WhenTheCameraIsOffline', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([
        {
          ...rtspStream,
          verified: false,
          lastError: 'RTSP: 192.168.1.10:554 refused the connection.',
        },
      ]),
    })

    // Act
    renderScreen(
      <CameraConnectionView />,
      connectionTab(makeCamera({ status: 'offline', connected: false })),
    )

    // Assert
    expect(await screen.findByText('RTSP: 192.168.1.10:554 refused the connection.')).toBeVisible()
  })

  it('onLoad_ShouldSayTheCameraDoesNotAnswerThatWay_WhenTheCapabilityProtocolIsUnreachable', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([
        rtspStream,
        { ...ptzCapability, verified: false, status: CapabilityStatus.Failed },
      ]),
      [PROTOCOLS]: ok([
        rtsp,
        protocolRow({ protocol: 'onvif', effectivePort: null, status: 'unreachable' }),
      ]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Assert
    const orientation = await cardOf('Orientation')
    expect(
      await orientation.findByText(
        'La caméra ne répond pas par ce moyen : vérifiez qu’elle est allumée, ou réveillez-la si elle est sur batterie, puis relancez.',
      ),
    ).toBeInTheDocument()
  })

  it('onLoad_ShouldSendTheStreamToWakingTheCamera_WhenItsProtocolDoesNotAnswer', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([dvripStream]),
      [PROTOCOLS]: ok([
        protocolRow({ protocol: 'dvrip', effectivePort: 34567, status: 'unreachable' }),
      ]),
    })

    // Act
    renderScreen(
      <CameraConnectionView />,
      connectionTab(makeCamera({ status: 'offline', connected: false })),
    )

    // Assert
    const stream = await cardOf('Flux vidéo')
    expect(
      await stream.findByText(
        'La caméra ne répond pas par ce moyen : vérifiez qu’elle est allumée, ou réveillez-la si elle est sur batterie, puis relancez.',
      ),
    ).toBeInTheDocument()
  })

  it('onLoad_ShouldSayTheProtocolsCouldNotBeRead_WhenTheirReadFails', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [PROTOCOLS]: failure(500) })

    // Act
    renderConnection()

    // Assert
    expect(
      await screen.findByText('Les protocoles de cette caméra n’ont pas pu être lus.'),
    ).toBeInTheDocument()
  })

  it('onCheckProtocol_ShouldShowWhatTheCameraSaid_WhenTheUserChecksAProtocol', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      'POST /api/cameras/camera-1/protocols/rtsp/check': ok(
        protocolRow({
          status: 'refused',
          lastError: 'RTSP: refused the account (401 Unauthorized).',
        }),
      ),
    })
    renderConnection(makeCamera({ status: 'offline', connected: false }))
    const box = await protocolCard('RTSP')

    // Act
    await userEvent.click(box.getByRole('button', { name: 'Vérifier' }))

    // Assert
    expect(await box.findByRole('img', { name: 'Accès refusé' })).toBeInTheDocument()
    expect(
      box.getByText(
        'La caméra refuse le compte : vérifiez celui de la caméra, ou le compte spécifique de ce protocole.',
      ),
    ).toBeVisible()
    expect(box.getByText('RTSP: refused the account (401 Unauthorized).')).toBeVisible()
    expect(network.sent).toContainEqual(
      expect.objectContaining({ route: 'POST /api/cameras/camera-1/protocols/rtsp/check' }),
    )
  })

  it('onSave_ShouldSaveTheProtocolPortAndItsSpecificAccount_WhenTheUserChangesThem', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      'PUT /api/cameras/camera-1/protocols/rtsp': ok(
        protocolRow({ port: 8554, effectivePort: 8554 }),
      ),
      [CAMERAS]: ok([]),
      [STATS]: ok(null),
    })
    renderConnection()
    const box = await protocolOptions('RTSP')
    await userEvent.clear(box.getByLabelText('Port'))
    await userEvent.type(box.getByLabelText('Port'), '8554')
    await userEvent.tab()
    await userEvent.click(box.getByRole('switch', { name: 'Compte spécifique' }))
    await userEvent.type(box.getByLabelText('Identifiant'), 'viewer')
    await userEvent.type(box.getByLabelText('Mot de passe'), 'test-secret')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))

    // Assert
    expect(await screen.findByText('Connexion enregistrée.')).toBeInTheDocument()
    expect(network.sent).toContainEqual({
      route: 'PUT /api/cameras/camera-1/protocols/rtsp',
      query: '',
      body: { port: 8554, username: 'viewer', password: 'test-secret', deviceId: null },
    })
    expect(network.sent).not.toContainEqual(expect.objectContaining({ route: UPDATE }))
  })

  it('onLoad_ShouldSayTheStreamFailsAndSuspendTheOtherChecks_WhenTheCameraIsOffline', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream, ptzCapability]) })

    // Act
    renderScreen(
      <CameraConnectionView />,
      connectionTab(makeCamera({ status: 'offline', connected: false, ptzSupported: true })),
    )

    // Assert
    const orientation = await cardOf('Orientation')
    const [stream] = await capabilityCards()
    expect(stream).toHaveTextContent('Flux vidéoEn échec')
    expect(stream).not.toHaveTextContent('Hors ligne')
    expect(stream).toHaveTextContent(
      'Vyzio ne reçoit pas les images : vérifiez l’adresse et le compte de la caméra dans Adresse et identifiants, puis les options du flux vidéo.',
    )
    expect(orientation.getByRole('button', { name: 'Vérifier' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Rechercher les capacités' })).toBeDisabled()
  })

  it('onVerifyCapability_ShouldTestTheSavedProtocolAgain_WhenTheUserChecksACapability', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([ptzCapability]),
      [PROBE_PTZ]: ok(ptzCapability),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))
    const orientation = await cardOf('Orientation')

    // Act
    await userEvent.click(orientation.getByRole('button', { name: 'Vérifier' }))

    // Assert
    expect(await screen.findByText('Orientation : connexion réussie.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(expect.objectContaining({ route: PROBE_PTZ }))
  })

  it('onVerifyCapability_ShouldShowTheCameraAnswerForSupport_WhenTheTestFails', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([ptzCapability]),
      [PROBE_PTZ]: ok({
        ...ptzCapability,
        verified: false,
        status: CapabilityStatus.Failed,
        lastError: 'fault: not authorized',
      }),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))
    const orientation = await cardOf('Orientation')

    // Act
    await userEvent.click(orientation.getByRole('button', { name: 'Vérifier' }))

    // Assert
    expect(
      await screen.findByText('Connexion échouée : vérifiez l’accès réseau et les identifiants.'),
    ).toBeInTheDocument()
    expect(screen.getByText('fault: not authorized')).toBeVisible()
  })

  it('onLoad_ShouldSayTheCapabilitiesCouldNotBeReadRatherThanOfferThemAll_WhenTheReadFails', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: failure(500) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    expect(
      await screen.findByText('Les capacités de cette caméra n’ont pas pu être lues.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/GET \/api\/cameras\/camera-1\/capabilities · 500/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Flux vidéo' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ajouter une capacité' })).not.toBeInTheDocument()
  })

  it('onRetryRead_ShouldListTheCapabilities_WhenTheSecondReadSucceeds', async () => {
    // Arrange
    const network = connectionNetwork({ [BINDINGS]: failure(500) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const retry = await screen.findByRole('button', { name: 'Réessayer' })
    network.answer(BINDINGS, ok([ptzCapability]))

    // Act
    await userEvent.click(retry)

    // Assert
    expect(await screen.findByRole('heading', { name: 'Orientation' })).toBeInTheDocument()
  })

  it('onLoad_ShouldSayTheCameraIsGoneWithTheWayBack_WhenItsCapabilitiesAreNotFound', async () => {
    // Arrange
    const network = connectionNetwork({ [BINDINGS]: failure(404), [CAMERAS]: ok([]) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    expect(
      await screen.findByText('Cette caméra est introuvable : elle a peut-être été supprimée.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Revenir à la liste des caméras' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
    expect(network.sent).toContainEqual(expect.objectContaining({ route: CAMERAS }))
  })

  it('onDetect_ShouldKeepTheShownCapabilitiesAndSayWhy_WhenTheRereadFails', async () => {
    // Arrange
    const network = connectionNetwork({ [BINDINGS]: ok([ptzCapability]), [DETECT]: ok() })
    renderScreen(<CameraConnectionView />, connectionTab())
    await screen.findByRole('heading', { name: 'Orientation' })
    network.answer(BINDINGS, failure(500))

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Rechercher les capacités' }))

    // Assert
    expect(
      await screen.findByText(/GET \/api\/cameras\/camera-1\/capabilities · 500/),
    ).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Orientation' })).toBeInTheDocument()
    expect(
      screen.queryByText('Les capacités de cette caméra n’ont pas pu être lues.'),
    ).not.toBeInTheDocument()
  })

  it('onDetect_ShouldSayTheStreamWorksInAToast_WhenDetectionFoundIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [DETECT]: ok() })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Rechercher les capacités' }))

    // Assert
    const toasts = screen.getByRole('region', { name: 'Notifications' })
    expect(
      await within(toasts).findByText(
        'Détection terminée : le flux vidéo de la caméra fonctionne.',
      ),
    ).toBeInTheDocument()
  })

  it('onDetect_ShouldSayInAToastThatNothingAnswersWithWhatEachProtocolSaid_WhenNoProtocolAnswers', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([]),
      [PROTOCOLS]: ok([protocolRow({ status: 'unreachable', lastError: 'timeout' })]),
      [DETECT]: ok(),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Rechercher les capacités' }))

    // Assert
    const toasts = screen.getByRole('region', { name: 'Notifications' })
    expect(await within(toasts).findByText(/^Rien ne répond à cette adresse/)).toBeInTheDocument()
    expect(within(toasts).getByText('RTSP : timeout')).toBeInTheDocument()
    expect(screen.queryByText(/Détection terminée/)).not.toBeInTheDocument()
  })

  it('onArrive_ShouldRunDetectionAndShowItRunning_WhenTheCameraWasNeverDetected', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([]),
      [DETECT]: late(ok(), 5000),
      [CAMERAS]: ok([makeCamera()]),
      [STATS]: ok(null),
    })

    // Act
    renderScreen(
      <CameraConnectionView />,
      connectionTab(makeCamera({ status: 'to_set_up', detectedAt: null })),
    )

    // Assert
    const search = await screen.findByRole('button', { name: 'Rechercher les capacités' })
    await waitFor(() => expect(search).toHaveTextContent('Recherche…'))
    expect(search).toBeDisabled()
    expect(network.sent.filter((request) => request.route === DETECT)).toHaveLength(1)
  })

  it('onArrive_ShouldNotRunDetection_WhenTheCameraWasAlreadyDetected', async () => {
    // Arrange
    const network = connectionNetwork({ [BINDINGS]: ok([]) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    expect(await screen.findByRole('button', { name: 'Rechercher les capacités' })).toBeEnabled()
    expect(network.sent).not.toContainEqual(expect.objectContaining({ route: DETECT }))
  })

  it('onConfigure_ShouldSayTheConnectionWorks_WhenTheCameraAnswers', async () => {
    // Arrange
    const network = connectionNetwork({
      [PROTOCOLS]: ok([rtsp, klap]),
      [BINDINGS]: ok([privacyToConfigure]),
      'PUT /api/cameras/camera-1/capabilities/hardware_privacy': ok({
        ...privacyToConfigure,
        verified: true,
        status: CapabilityStatus.Verified,
        isConfigured: true,
      }),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Configurer' }))

    // Assert
    expect(await screen.findByText('Coupure matérielle : connexion réussie.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'PUT /api/cameras/camera-1/capabilities/hardware_privacy',
        body: { protocol: 'tapo_klap' },
      }),
    )
  })

  it('onConfigure_ShouldShowTheCameraAnswerForSupport_WhenTheTestFails', async () => {
    // Arrange
    connectionNetwork({
      [PROTOCOLS]: ok([rtsp, klap]),
      [BINDINGS]: ok([privacyToConfigure]),
      'PUT /api/cameras/camera-1/capabilities/hardware_privacy': ok({
        ...privacyToConfigure,
        lastError: 'KLAP handshake refused',
      }),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Configurer' }))

    // Assert
    expect(
      await screen.findByText('Connexion échouée : vérifiez l’accès réseau et les identifiants.'),
    ).toBeInTheDocument()
    expect(screen.getByText('KLAP handshake refused')).toBeVisible()
  })

  it('onConfigure_ShouldTestTheNewProtocol_WhenTheUserChangesItInTheCardOptions', async () => {
    // Arrange
    const network = connectionNetwork({
      [PROTOCOLS]: ok([rtsp, onvif, dvrip]),
      [BINDINGS]: ok([ptzCapability]),
      'PUT /api/cameras/camera-1/capabilities/ptz': ok(ptzCapability),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))
    const orientation = await optionsOf('Orientation')
    // The list opens on the current protocol (ONVIF); the next one down is DVRIP.
    orientation.getByRole('combobox', { name: 'Protocole' }).focus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    // Act
    await userEvent.click(orientation.getByRole('button', { name: 'Configurer' }))

    // Assert
    expect(await screen.findByText('Orientation : connexion réussie.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'PUT /api/cameras/camera-1/capabilities/ptz',
        body: { protocol: 'dvrip' },
      }),
    )
  })

  it('onLoad_ShouldSayTheCameraKeepsItsPositions_WhenItStoresThemItself', async () => {
    // Arrange
    connectionNetwork({
      [PROTOCOLS]: ok([rtsp, onvif]),
      [BINDINGS]: ok([{ ...ptzCapability, nativePositions: true }]),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Act
    const orientation = await optionsOf('Orientation')

    // Assert
    expect(
      orientation.getByText('Cette caméra garde elle-même ses positions enregistrées.'),
    ).toBeVisible()
    expect(orientation.queryByText(/calibrez-la/)).toBeNull()
  })

  it('onLoad_ShouldSayVyzioKeepsThePositionsAndToCalibrate_WhenTheCameraCannotStoreThem', async () => {
    // Arrange
    connectionNetwork({
      [PROTOCOLS]: ok([rtsp, onvif]),
      [BINDINGS]: ok([{ ...ptzCapability, nativePositions: false }]),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Act
    const orientation = await optionsOf('Orientation')

    // Assert
    expect(
      orientation.getByText(
        'Cette caméra ne sait pas garder ses positions : Vyzio les retient à sa place, de façon moins fiable. Après chaque démarrage de Vyzio, calibrez-la depuis la vue en direct.',
      ),
    ).toBeVisible()
    expect(orientation.queryByText(/garde elle-même/)).toBeNull()
  })

  it('onConfigure_ShouldBeSuspendedWithTheReasonNearby_WhenTheStreamFails', async () => {
    // Arrange
    connectionNetwork({ [PROTOCOLS]: ok([rtsp, klap]), [BINDINGS]: ok([privacyToConfigure]) })
    renderScreen(
      <CameraConnectionView />,
      connectionTab(makeCamera({ status: 'offline', connected: false })),
    )
    const privacy = await cardOf('Coupure matérielle')

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Ajouter une capacité' }))

    // Assert
    expect(privacy.getByRole('button', { name: 'Configurer' })).toBeDisabled()
    expect(
      within(screen.getByText('Configurer manuellement').parentElement as HTMLElement).getByRole(
        'button',
        { name: 'Configurer' },
      ),
    ).toBeDisabled()
    expect(
      screen.getByText('Les autres capacités se vérifient une fois que le flux vidéo fonctionne.'),
    ).toBeVisible()
  })

  it('onTogglePtz_ShouldTurnOrientationOnAndReadTheCamerasAgain_WhenTheUserActivatesIt', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([ptzCapability]),
      [UPDATE]: ok(camera),
      [CAMERAS]: ok([]),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Activer' }))

    // Assert
    expect(await screen.findByText('Orientation activée.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: UPDATE,
        body: expect.objectContaining({ ptzSupported: true, password: null }),
      }),
    )
    expect(network.sent).toContainEqual(expect.objectContaining({ route: CAMERAS }))
  })

  it('onTogglePtz_ShouldTurnOrientationOff_WhenTheUserConfirms', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([ptzCapability]),
      [UPDATE]: ok(camera),
      [CAMERAS]: ok([]),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))
    await userEvent.click(await screen.findByRole('button', { name: 'Désactiver' }))

    // Act
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Désactiver' }),
    )

    // Assert
    expect(await screen.findByText('Orientation désactivée.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: UPDATE,
        body: expect.objectContaining({ ptzSupported: false }),
      }),
    )
  })

  it('onRemove_ShouldRemoveTheCapability_WhenTheUserConfirms', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([makeCapabilityBinding()]),
      'DELETE /api/cameras/camera-1/capabilities/image_settings': ok(),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const image = await cardOf('Réglages image')
    await userEvent.click(image.getByRole('button', { name: 'Retirer' }))

    // Act
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer' }),
    )

    // Assert
    expect(await screen.findByText('Réglages image : capacité retirée.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'DELETE /api/cameras/camera-1/capabilities/image_settings',
      }),
    )
  })

  it('onLoad_ShouldOfferToAddACapabilityRightAfterTheCardsOutsideAnyFold_WhenOneIsLeftToAdd', async () => {
    // Arrange
    connectionNetwork({
      [PROTOCOLS]: ok([rtsp, onvif]),
      [BINDINGS]: ok([rtspStream, ptzCapability]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Assert
    const add = await screen.findByRole('button', { name: 'Ajouter une capacité' })
    const lastCard = screen.getByRole('heading', { name: 'Orientation' }).closest('li') as Node
    expect(add.closest('details')).toBeNull()
    expect(lastCard.compareDocumentPosition(add)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('onLoad_ShouldPointAtTheCardsOptions_WhenEveryCapabilityAlreadyHasItsCard', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([
        rtspStream,
        { ...ptzCapability, verified: false, status: CapabilityStatus.Failed },
        makeCapabilityBinding({ capability: 'hardware_privacy', protocol: 'tapo_klap' }),
        makeCapabilityBinding({ capability: 'image_settings', protocol: 'onvif' }),
      ]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Assert
    expect(await screen.findByRole('heading', { name: 'Coupure matérielle' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ajouter une capacité' })).not.toBeInTheDocument()
    expect(screen.queryByText(/Chaque capacité a déjà sa carte/)).toBeNull()
  })

  it('onAddProtocol_ShouldAddTheProtocolAndCheckItAtOnce_WhenTheUserFillsTheForm', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      'POST /api/cameras/camera-1/protocols': ok(
        protocolRow({ protocol: 'onvif', port: 2020, effectivePort: 2020 }),
      ),
    })
    renderConnection()
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter un protocole' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un protocole' }))
    await userEvent.type(form.getByRole('spinbutton', { name: 'Port' }), '2020')

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Ajouter et vérifier' }))

    // Assert
    expect(await screen.findByText('Protocole ajouté.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'POST /api/cameras/camera-1/protocols',
        body: { protocol: 'onvif', port: 2020, username: null, password: null },
      }),
    )
  })

  it('onOpenProtocolForm_ShouldSayTheSpecificAccountStaysOnTheNetwork_WhenTheUserSwitchesItOn', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderConnection()
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter un protocole' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un protocole' }))

    // Act
    await userEvent.click(form.getByRole('switch', { name: 'Compte spécifique' }))

    // Assert
    expect(form.getByText(/Il n’est présenté qu’à la caméra, sur votre réseau\./)).toBeVisible()
    expect(form.getByRole('textbox', { name: 'Identifiant' })).toBeVisible()
  })

  it('AccessCard_ShouldTakeTheCameraAccessAsTyped_WhenAPhoneWouldCapitaliseOrCorrectIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderConnection()

    // Act

    // Assert
    const address = screen.getByLabelText('Adresse')
    expect(address).toHaveAttribute('inputmode', 'url')
    expect(address).toHaveAttribute('autocapitalize', 'none')
    expect(address).toHaveAttribute('autocorrect', 'off')
    expect(address).toHaveAttribute('spellcheck', 'false')
    const userName = screen.getByLabelText('Identifiant')
    expect(userName).toHaveAttribute('autocapitalize', 'none')
    expect(userName).toHaveAttribute('autocorrect', 'off')
    expect(userName).toHaveAttribute('spellcheck', 'false')
    expect(screen.getByLabelText('Mot de passe')).toHaveAttribute('autocomplete', 'new-password')
  })

  it('onSwitchSpecificAccount_ShouldTakeTheProtocolAccountAsTyped_WhenAPhoneWouldCapitaliseOrCorrectIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderConnection()
    const box = await protocolOptions('RTSP')

    // Act
    await userEvent.click(box.getByRole('switch', { name: 'Compte spécifique' }))

    // Assert
    const userName = box.getByLabelText('Identifiant')
    expect(userName).toHaveAttribute('autocapitalize', 'none')
    expect(userName).toHaveAttribute('autocorrect', 'off')
    expect(userName).toHaveAttribute('spellcheck', 'false')
    expect(box.getByLabelText('Mot de passe')).toHaveAttribute('autocomplete', 'new-password')
  })

  it('onOpenProtocolForm_ShouldTakeTheSpecificAccountAsTyped_WhenAPhoneWouldCapitaliseOrCorrectIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderConnection()
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter un protocole' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un protocole' }))

    // Act
    await userEvent.click(form.getByRole('switch', { name: 'Compte spécifique' }))

    // Assert
    const userName = form.getByLabelText('Identifiant')
    expect(userName).toHaveAttribute('autocapitalize', 'none')
    expect(userName).toHaveAttribute('autocorrect', 'off')
    expect(userName).toHaveAttribute('spellcheck', 'false')
    expect(form.getByLabelText('Mot de passe')).toHaveAttribute('autocomplete', 'new-password')
  })

  it('onOpenProtocolForm_ShouldOfferToShowTheSpecificAccountPassword_WhenTheUserTypesIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderConnection()
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter un protocole' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un protocole' }))
    await userEvent.click(form.getByRole('switch', { name: 'Compte spécifique' }))
    await userEvent.type(form.getByLabelText('Mot de passe'), 'test-secret')

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Afficher « Mot de passe »' }))

    // Assert
    expect(form.getByLabelText('Mot de passe')).toHaveAttribute('type', 'text')
    expect(form.getByLabelText('Mot de passe')).toHaveValue('test-secret')
  })

  it('onAddProtocol_ShouldMaskTheRevealedPasswordAgain_WhenTheUserAddsAndChecksIt', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      'POST /api/cameras/camera-1/protocols': failure(500),
    })
    renderConnection()
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter un protocole' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un protocole' }))
    await userEvent.click(form.getByRole('switch', { name: 'Compte spécifique' }))
    await userEvent.type(form.getByLabelText('Mot de passe'), 'test-secret')
    await userEvent.click(form.getByRole('button', { name: 'Afficher « Mot de passe »' }))

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Ajouter et vérifier' }))

    // Assert
    expect(await screen.findByText(/Vyzio a rencontré une erreur/)).toBeInTheDocument()
    expect(form.getByLabelText('Mot de passe')).toHaveAttribute('type', 'password')
  })

  it('onCheckProtocol_ShouldKeepNoPendingChangeAndAllowRemoval_WhenABoxWasEditedThenPutBack', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [PROTOCOLS]: ok([rtsp, protocolRow({ protocol: 'onvif', effectivePort: 2020 })]),
      'POST /api/cameras/camera-1/protocols/onvif/check': ok(
        protocolRow({ protocol: 'onvif', effectivePort: 2020 }),
      ),
    })
    renderConnection()
    const box = await protocolOptions('ONVIF')
    const port = box.getByRole('spinbutton', { name: 'Port' })
    await userEvent.clear(port)
    await userEvent.type(port, '2021')
    await userEvent.tab()
    await userEvent.clear(port)
    await userEvent.type(port, '2020')
    await userEvent.tab()

    // Act
    await userEvent.click(box.getByRole('button', { name: 'Vérifier' }))

    // Assert
    await waitFor(() => expect(box.getByRole('button', { name: 'Vérifier' })).toBeEnabled())
    expect(screen.queryByRole('region', { name: 'Modifications en attente' })).toBeNull()
    expect(box.getByRole('button', { name: 'Retirer' })).toBeEnabled()
  })

  it('onLoad_ShouldRefuseToRemoveAProtocolWithThePlainReason_WhenACapabilityGoesThroughIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })

    // Act
    renderConnection()

    // Assert
    const box = await protocolCard('RTSP')
    expect(box.getByRole('button', { name: 'Retirer' })).toBeDisabled()
    expect(box.getByText('Flux vidéo passe par ce protocole.')).toBeInTheDocument()
  })

  it('onRemoveProtocol_ShouldRemoveTheProtocolAndDropItsCard_WhenNoCapabilityUsesItAndTheUserConfirms', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [PROTOCOLS]: ok([rtsp, protocolRow({ protocol: 'onvif', effectivePort: 2020 })]),
      'DELETE /api/cameras/camera-1/protocols/onvif': ok(),
    })
    renderConnection()
    const box = await protocolCard('ONVIF')
    network.answer(PROTOCOLS, ok([rtsp]))
    await userEvent.click(box.getByRole('button', { name: 'Retirer' }))

    // Act
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer' }),
    )

    // Assert
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'ONVIF' })).not.toBeInTheDocument(),
    )
    expect(network.sent).toContainEqual(
      expect.objectContaining({ route: 'DELETE /api/cameras/camera-1/protocols/onvif' }),
    )
  })

  it('onConfigureManually_ShouldTestTheFirstCapabilityLeft_WhenTheUserKeepsTheDefaults', async () => {
    // Arrange
    const network = connectionNetwork({
      [PROTOCOLS]: ok([rtsp, v380]),
      [BINDINGS]: ok([]),
      'PUT /api/cameras/camera-1/capabilities/ptz': ok(ptzCapability),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    await userEvent.click(await screen.findByRole('button', { name: 'Ajouter une capacité' }))

    // Act
    await userEvent.click(screen.getByRole('button', { name: 'Configurer' }))

    // Assert
    expect(await screen.findByRole('button', { name: 'Ajouter une capacité' })).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'PUT /api/cameras/camera-1/capabilities/ptz',
        body: { protocol: 'v380' },
      }),
    )
  })

  it('onLoad_ShouldOfferNoPickerAndPointAtDetection_WhenTheCameraHasNoProtocol', async () => {
    // Arrange
    connectionNetwork({
      [PROTOCOLS]: ok([]),
      [BINDINGS]: ok([streamToConfigure, privacyToConfigure]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(cameraWithoutStream))

    // Assert
    expect(await screen.findAllByText(NO_PROTOCOL_YET)).toHaveLength(2)
    expect(screen.queryByText('Options')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Configurer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ajouter une capacité' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Rechercher les capacités' })).toBeEnabled()
    expect(
      screen.queryByText(
        'Les autres capacités se vérifient une fois que le flux vidéo fonctionne.',
      ),
    ).toBeNull()
  })

  it('onLoad_ShouldNeverSayTheCameraHasNoProtocol_WhenItsProtocolsCouldNotBeRead', async () => {
    // Arrange
    connectionNetwork({
      [PROTOCOLS]: failure(500),
      [BINDINGS]: ok([rtspStream, privacyToConfigure]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    expect(await screen.findByRole('heading', { name: 'Coupure matérielle' })).toBeVisible()
    expect(screen.queryByText(NO_PROTOCOL_YET)).toBeNull()
  })

  it('onLoad_ShouldOfferOnlyTheCameraProtocols_WhenTheStreamOptionsOpen', async () => {
    // Arrange
    connectionNetwork({ [PROTOCOLS]: ok([dvrip]), [BINDINGS]: ok([streamToConfigure]) })
    renderScreen(<CameraConnectionView />, connectionTab(cameraWithoutStream))
    const stream = await optionsOf('Flux vidéo')

    // Act
    stream.getByRole('combobox', { name: 'Protocole' }).focus()
    await userEvent.keyboard('{ArrowDown}')

    // Assert
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['DVRIP'])
  })

  it('onConfigure_ShouldSayTheCameraLacksTheProtocol_WhenTheServerRefusesIt', async () => {
    // Arrange
    const network = connectionNetwork({
      [PROTOCOLS]: ok([rtsp, klap]),
      [BINDINGS]: ok([privacyToConfigure]),
      'PUT /api/cameras/camera-1/capabilities/hardware_privacy': failure(
        409,
        'protocol_not_on_camera',
        'The camera has no TapoKlap protocol: add it first.',
      ),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Configurer' }))

    // Assert
    expect(
      await screen.findByText(
        'Cette caméra n’a pas ce protocole : lancez « Rechercher » sous Capacités, ou ajoutez-le avec « Ajouter » sous Connexion',
      ),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(network.sent.filter((request) => request.route === PROTOCOLS)).toHaveLength(2),
    )
  })

  it('onLoad_ShouldOfferNoWayToAddACapabilityNorExplainWhy_WhenNoProtocolOfTheCameraCarriesOne', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    expect(await screen.findByRole('heading', { name: 'Flux vidéo' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Ajouter une capacité' })).toBeNull()
    expect(screen.queryByText(/ne permet d’ajouter une autre capacité/)).toBeNull()
  })

  it('onSearchProtocols_ShouldShowTheProtocolsFound_WhenTheSearchFinishes', async () => {
    // Arrange
    const network = connectionNetwork({
      [PROTOCOLS]: ok([]),
      [BINDINGS]: ok([streamToConfigure]),
      [SEARCH]: ok([dvrip]),
    })
    renderConnection(cameraWithoutStream)

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Rechercher les protocoles' }))

    // Assert
    expect(await screen.findByText('Recherche terminée.')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'DVRIP' })).toBeInTheDocument()
    expect(network.sent.map((request) => request.route)).not.toContain(DETECT)
  })

  it('onLoad_ShouldListEachStreamWithItsQualityRoleAndState_WhenTheCameraServesTwo', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(twoStreams),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await optionsOf('Flux vidéo')

    // Assert
    const sub = await streamLine('640 × 360 · 10 img/s')
    expect(sub.getByRole('combobox', { name: 'Rôle' })).toHaveTextContent('Détection')
    expect(sub.getByRole('img', { name: 'Fonctionne' })).toBeInTheDocument()
  })

  it('onLoad_ShouldSayTheLineFailedWithItsDiagnostic_WhenAStreamFailedItsCheck', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(
        makeStreamLineup([recording, { ...detecting, verified: false, lastError: 'timeout' }], {
          detectStreamId: 'sub',
        }),
      ),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await optionsOf('Flux vidéo')

    // Assert
    const sub = await streamLine('640 × 360 · 10 img/s')
    expect(sub.getByText(streamFailure(false))).toBeInTheDocument()
    expect(sub.getByText(/timeout/)).toBeInTheDocument()
  })

  it('onLoad_ShouldLeaveTheWayOutToTheCard_WhenTheRecordingStreamFailedItsCheck', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(
        makeStreamLineup([{ ...recording, verified: false }, detecting], {
          detectStreamId: 'sub',
        }),
      ),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await optionsOf('Flux vidéo')

    // Assert
    const main = await streamLine('1920 × 1080 · 15 img/s')
    expect(main.getByText(streamFailure(true))).toBeInTheDocument()
    expect(main.queryByText(streamFailure(false))).not.toBeInTheDocument()
  })

  it('onAskStreamReach_ShouldNameTheProtocolAndPath_WhenTheUserOpensTheTooltip', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [STREAMS]: ok(twoStreams) })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const sub = await streamLine('640 × 360 · 10 img/s')

    // Act
    await userEvent.click(sub.getByRole('button', { name: 'Comment Vyzio reçoit-il ce flux ?' }))

    // Assert
    expect(await screen.findByText('Par RTSP, chemin /stream2.')).toBeInTheDocument()
  })

  it('onAskRole_ShouldSayWhatTheRoleChanges_WhenTheUserOpensTheTooltip', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [STREAMS]: ok(twoStreams) })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const sub = await streamLine('640 × 360 · 10 img/s')

    // Act
    await userEvent.click(sub.getByRole('button', { name: 'Que change ce rôle ?' }))

    // Assert
    expect(await screen.findByText(ROLE_CONSEQUENCES.detect)).toBeInTheDocument()
  })

  it('onLoad_ShouldLockRemove_WhenTheStreamRecords', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [STREAMS]: ok(twoStreams) })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await optionsOf('Flux vidéo')

    // Assert
    const main = await streamLine('1920 × 1080 · 15 img/s')
    expect(main.getByRole('button', { name: 'Retirer' })).toBeDisabled()
  })

  it('onAskWhyKept_ShouldSendRecordingElsewhereFirst_WhenTheStreamRecords', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [STREAMS]: ok(twoStreams) })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const main = await streamLine('1920 × 1080 · 15 img/s')

    // Act
    await userEvent.click(
      main.getByRole('button', { name: 'Pourquoi ce flux ne peut-il pas être retiré ?' }),
    )

    // Assert
    expect(await screen.findByText(RECORDING_STREAM_KEPT)).toBeInTheDocument()
  })

  it('onSetStreamRole_ShouldSendTheRole_WhenTheUserGivesDetectionToTheRecordingStream', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(twoStreams),
      'PUT /api/cameras/camera-1/streams/main/role': ok(twoStreams),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const main = await streamLine('1920 × 1080 · 15 img/s')

    // Act
    main.getByRole('combobox', { name: 'Rôle' }).focus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    // Assert
    expect(await screen.findByText('Rôle du flux changé.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'PUT /api/cameras/camera-1/streams/main/role',
        body: { role: 'record_and_detect' },
      }),
    )
  })

  it('onRemoveStream_ShouldSayDetectionRunsOnTheRecordingStream_WhenTheDetectStreamIsRemoved', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(twoStreams),
      'DELETE /api/cameras/camera-1/streams/sub': ok(
        makeStreamLineup([recording], { detectsOnRecordingStream: true }),
      ),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const sub = await streamLine('640 × 360 · 10 img/s')

    // Act
    await userEvent.click(sub.getByRole('button', { name: 'Retirer' }))
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer' }),
    )

    // Assert
    expect(await screen.findByText('Flux retiré.')).toBeInTheDocument()
    const card = await cardOf('Flux vidéo')
    expect(card.getByText('La détection passe par le flux d’enregistrement.')).toBeInTheDocument()
  })

  it('onLoad_ShouldSayDetectionStopped_WhenTheDetectStreamFailedItsCheck', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(
        makeStreamLineup([recording, { ...detecting, verified: false, lastError: 'timeout' }], {
          detectStreamId: 'sub',
        }),
      ),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    const card = await cardOf('Flux vidéo')
    expect(
      await card.findByText(
        'La détection est interrompue : son flux ne répond pas. Donnez-la à un autre flux dans les options.',
      ),
    ).toBeInTheDocument()
    expect(card.getByText('En échec')).toBeInTheDocument()
  })

  it('onLoad_ShouldSayTheStreamIsNotCheckedYet_WhenItsConnectionChangedSinceTheLastCheck', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })

    // Act
    renderScreen(
      <CameraConnectionView />,
      connectionTab(
        makeCamera({ status: 'needs_attention', connected: false, lastReachabilityCheckAt: null }),
      ),
    )

    // Assert
    const card = await cardOf('Flux vidéo')
    expect(await card.findByText('Pas encore vérifié')).toBeInTheDocument()
    expect(
      card.getByText('Lancez « Vérifier » pour confirmer que Vyzio reçoit les images.'),
    ).toBeInTheDocument()
  })

  it('onLoad_ShouldSayTheStreamFailsAndSuspendTheOtherChecks_WhenOnlyThePortAnswersAfterAFailedCheck', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([
        { ...rtspStream, verified: false, status: CapabilityStatus.Failed },
        ptzCapability,
      ]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Assert
    const card = await cardOf('Flux vidéo')
    const orientation = await cardOf('Orientation')
    expect(await card.findByText('En échec')).toBeInTheDocument()
    expect(orientation.getByRole('button', { name: 'Vérifier' })).toBeDisabled()
    expect(screen.getByText(TESTS_SUSPENDED)).toBeInTheDocument()
    expect(
      card.getByText(
        'La caméra répond, mais son image n’arrive pas : vérifiez le compte de la caméra dans Adresse et identifiants, puis les options du flux vidéo.',
      ),
    ).toBeInTheDocument()
  })

  it('onLoad_ShouldLeaveTheOtherChecksOpen_WhenOnlyTheSurveillanceSetUpFailed', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream, ptzCapability]) })

    // Act
    renderScreen(
      <CameraConnectionView />,
      connectionTab(makeCamera({ status: 'config_error', connected: false, ptzSupported: true })),
    )

    // Assert
    const card = await cardOf('Flux vidéo')
    const orientation = await cardOf('Orientation')
    expect(await card.findByRole('img', { name: 'Fonctionne' })).toBeInTheDocument()
    expect(orientation.getByRole('button', { name: 'Vérifier' })).toBeEnabled()
  })

  it('onDetect_ShouldNotSayTheCameraListsNoStream_WhenDetectionFails', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([streamToConfigure]),
      [DETECT]: failure(500),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraWithoutStream))
    await cardOf('Flux vidéo')

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Rechercher les capacités' }))

    // Assert
    expect(await screen.findByText(/capabilities\/detect · 500/)).toBeVisible()
    expect(screen.queryByText(STREAM_NOT_LISTED)).not.toBeInTheDocument()
  })

  it('onDetect_ShouldSayTheCameraListsNoStreamAndAskForThePath_WhenDetectionLeavesTheStreamUnchosen', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([streamToConfigure]),
      [DETECT]: ok(),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraWithoutStream))
    await cardOf('Flux vidéo')
    network.answer(BINDINGS, ok([streamToConfigure]))

    // Act
    await userEvent.click(await screen.findByRole('button', { name: 'Rechercher les capacités' }))

    // Assert
    const card = await cardOf('Flux vidéo')
    expect(
      await card.findByText(
        'La caméra ne donne pas la liste de ses flux : indiquez le chemin du flux dans les options.',
      ),
    ).toBeInTheDocument()
    await userEvent.click(card.getByText('Options'))
    expect(card.getByLabelText('Chemin du flux')).toBeInTheDocument()
  })

  it('onAddStream_ShouldTakeThePathAsTyped_WhenAPhoneWouldCapitaliseOrCorrectIt', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')

    // Act
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))

    // Assert
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    const path = await form.findByLabelText('Chemin du flux')
    expect(path).toHaveAttribute('autocapitalize', 'none')
    expect(path).toHaveAttribute('autocorrect', 'off')
    expect(path).toHaveAttribute('spellcheck', 'false')
  })

  it('onAddStream_ShouldAddATypedPathAndCheckIt_WhenTheCameraListsNoStream', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      'POST /api/cameras/camera-1/streams': ok(twoStreams),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    await userEvent.type(await form.findByLabelText('Chemin du flux'), '/stream2')

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Ajouter et vérifier' }))

    // Assert
    expect(await screen.findByText('Flux ajouté.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'POST /api/cameras/camera-1/streams',
        body: { protocol: 'rtsp', path: '/stream2', role: 'none' },
      }),
    )
  })

  it('onAddStream_ShouldOfferOnlyTheStreamsNotListedThenAnotherPath_WhenTheFormOpens', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [AVAILABLE]: ok([mainOffer, lighterOffer]) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))

    // Act
    await waitFor(() =>
      expect(form.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('640 × 360'),
    )
    form.getByRole('combobox', { name: 'Flux' }).focus()
    await userEvent.keyboard('{ArrowDown}')

    // Assert
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '640 × 360 · 15 img/s',
      'Autre chemin…',
    ])
    expect(screen.getByRole('option', { name: '640 × 360 · 15 img/s' })).toHaveAttribute(
      'title',
      '/stream2',
    )
  })

  it('onAddStream_ShouldAddTheStreamTheCameraOffers_WhenTheUserKeepsTheFirstOne', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [AVAILABLE]: ok([mainOffer, lighterOffer]),
      'POST /api/cameras/camera-1/streams': ok(twoStreams),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    await waitFor(() =>
      expect(form.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('640 × 360'),
    )

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Ajouter et vérifier' }))

    // Assert
    expect(await screen.findByText('Flux ajouté.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'POST /api/cameras/camera-1/streams',
        body: { protocol: 'rtsp', path: '/stream2', role: 'none' },
      }),
    )
  })

  it('onAddStream_ShouldSendTheSecondaryQuality_WhenTheCameraOffersItOverDvrip', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([dvripStream]),
      [PROTOCOLS]: ok([dvrip]),
      [STREAMS]: ok(makeStreamLineup([makeCameraStream({ protocol: 'dvrip', path: null })])),
      [AVAILABLE]: ok([
        makeAvailableStream({ rank: 0, path: null, width: null, height: null, streamId: 'main' }),
        makeAvailableStream({ path: '?channel=0&subtype=1', width: null, height: null }),
      ]),
      'POST /api/cameras/camera-1/streams': ok(twoStreams),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))

    await waitFor(() =>
      expect(form.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('Flux secondaire'),
    )

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Ajouter et vérifier' }))

    // Assert
    expect(await screen.findByText('Flux ajouté.')).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({
        route: 'POST /api/cameras/camera-1/streams',
        body: { protocol: 'dvrip', path: '?channel=0&subtype=1', role: 'none' },
      }),
    )
  })

  it('onAddStream_ShouldSayTheListCouldNotBeAskedAndKeepATypedPath_WhenTheRequestFails', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [AVAILABLE]: failure(500) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')

    // Act
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))

    // Assert
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    expect(
      await form.findByText('Vyzio n’a pas pu demander ses flux à la caméra.'),
    ).toBeInTheDocument()
    expect(form.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
    expect(form.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('Autre chemin…')
  })

  it('onAddStream_ShouldHoldTheAdd_WhenAnotherPathIsLeftEmpty', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [AVAILABLE]: ok([]) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')

    // Act
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))

    // Assert
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    await waitFor(() =>
      expect(form.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('Autre chemin…'),
    )
    expect(form.getByRole('button', { name: 'Ajouter et vérifier' })).toBeDisabled()
  })

  it('onAddStream_ShouldSendTheTypedPath_WhenAnotherPathIsTyped', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [AVAILABLE]: ok([]),
      'POST /api/cameras/camera-1/streams': ok(makeStreamLineup([mainStream])),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    await userEvent.type(await form.findByLabelText('Chemin du flux'), 'live')

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Ajouter et vérifier' }))

    // Assert
    await waitFor(() =>
      expect(network.sent).toContainEqual(
        expect.objectContaining({
          route: 'POST /api/cameras/camera-1/streams',
          body: { protocol: 'rtsp', path: 'live', role: 'none' },
        }),
      ),
    )
  })

  it('onConfigure_ShouldAskForTheFirstStreamPath_WhenTheCameraListsNoStreamOverRtsp', async () => {
    // Arrange
    connectionNetwork({
      [PROTOCOLS]: ok([rtsp, dvrip]),
      [BINDINGS]: ok([dvripStream]),
      [STREAMS]: ok(makeStreamLineup([makeCameraStream({ protocol: 'dvrip', path: null })])),
      'PUT /api/cameras/camera-1/capabilities/stream': failure(400, 'stream_path_required'),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    stream.getByRole('combobox', { name: 'Protocole' }).focus()
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{Enter}')

    // Act
    await userEvent.click(stream.getByRole('button', { name: 'Configurer' }))

    // Assert
    expect(
      await screen.findByText(
        'La caméra ne dit pas quels flux elle sert, ou ne répond pas : saisissez le chemin du flux donné par le fabricant',
      ),
    ).toBeInTheDocument()
    expect(await stream.findByLabelText('Chemin du flux')).toBeInTheDocument()
    expect(stream.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('Autre chemin…')
    expect(stream.getByRole('button', { name: 'Configurer' })).toBeDisabled()
  })

  it('onConfigure_ShouldSendTheTypedPath_WhenThePathAskedForIsTyped', async () => {
    // Arrange
    const network = connectionNetwork({
      [PROTOCOLS]: ok([rtsp, dvrip]),
      [BINDINGS]: ok([dvripStream]),
      [STREAMS]: ok(makeStreamLineup([makeCameraStream({ protocol: 'dvrip', path: null })])),
      'PUT /api/cameras/camera-1/capabilities/stream': failure(400, 'stream_path_required'),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    stream.getByRole('combobox', { name: 'Protocole' }).focus()
    await userEvent.keyboard('{ArrowDown}{ArrowUp}{Enter}')
    await userEvent.click(stream.getByRole('button', { name: 'Configurer' }))
    await userEvent.type(await stream.findByLabelText('Chemin du flux'), 'live')
    network.answer('PUT /api/cameras/camera-1/capabilities/stream', ok(rtspStream))

    // Act
    await userEvent.click(stream.getByRole('button', { name: 'Configurer' }))

    // Assert
    await waitFor(() =>
      expect(network.sent).toContainEqual(
        expect.objectContaining({
          route: 'PUT /api/cameras/camera-1/capabilities/stream',
          body: { protocol: 'rtsp', streamPath: 'live' },
        }),
      ),
    )
  })

  it('onAddStream_ShouldPickNothingAndHoldTheAdd_WhenTheCameraIsStillAsked', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [AVAILABLE]: late(ok([lighterOffer]), 5000) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')

    // Act
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))

    // Assert
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    expect(form.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('Recherche des flux…')
    expect(form.getByRole('button', { name: 'Ajouter et vérifier' })).toBeDisabled()
  })

  it('onRetryAvailableStreams_ShouldOfferTheCamerasStreams_WhenTheSecondRequestAnswers', async () => {
    // Arrange
    const network = connectionNetwork({ [BINDINGS]: ok([rtspStream]), [AVAILABLE]: failure(500) })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    network.answer(AVAILABLE, ok([mainOffer, lighterOffer]))

    // Act
    await userEvent.click(await form.findByRole('button', { name: 'Réessayer' }))

    // Assert
    await waitFor(() =>
      expect(form.getByRole('combobox', { name: 'Flux' })).toHaveTextContent('640 × 360'),
    )
    expect(form.queryByText('Vyzio n’a pas pu demander ses flux à la caméra.')).toBeNull()
  })

  it('onAddStream_ShouldSayNothingIsLeftToAdd_WhenEveryDvripQualityIsListed', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([dvripStream]),
      [PROTOCOLS]: ok([dvrip]),
      [STREAMS]: ok(makeStreamLineup([makeCameraStream({ protocol: 'dvrip', path: null })])),
      [AVAILABLE]: ok([makeAvailableStream({ rank: 0, path: null, streamId: 'main' })]),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')

    // Act
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))

    // Assert
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    expect(await form.findByText('Aucun autre flux à ajouter.')).toBeInTheDocument()
    expect(form.getByRole('button', { name: 'Ajouter et vérifier' })).toBeDisabled()
  })

  it('onAskToRemoveStream_ShouldSayDetectionMovesToTheRecordingStream_WhenTheStreamDetects', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [STREAMS]: ok(twoStreams) })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const sub = await streamLine('640 × 360 · 10 img/s')

    // Act
    await userEvent.click(sub.getByRole('button', { name: 'Retirer' }))

    // Assert
    expect(screen.getByRole('alertdialog')).toHaveTextContent(DETECTION_FALLS_BACK)
  })

  it('onAskToRemoveStream_ShouldSayOnlyThatItLeavesTheList_WhenTheStreamDoesNotDetect', async () => {
    // Arrange
    const idle = makeStreamLineup([recording, { ...detecting, role: 'none' }], {
      detectsOnRecordingStream: true,
    })
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [STREAMS]: ok(idle) })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const sub = await streamLine('640 × 360 · 10 img/s')

    // Act
    await userEvent.click(sub.getByRole('button', { name: 'Retirer' }))

    // Assert
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Il quitte la liste.')
    expect(screen.getByRole('alertdialog')).not.toHaveTextContent(DETECTION_FALLS_BACK)
    expect(screen.getByRole('alertdialog')).not.toHaveTextContent('Ajouter un flux')
  })

  it('onAddStream_ShouldSayTheNewStreamDoesNotAnswer_WhenItsCheckFails', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      'POST /api/cameras/camera-1/streams': ok(
        makeStreamLineup([recording, { ...detecting, role: 'none', verified: false }]),
      ),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const stream = await optionsOf('Flux vidéo')
    await userEvent.click(await stream.findByRole('button', { name: 'Ajouter un flux' }))
    const form = within(screen.getByRole('group', { name: 'Ajouter un flux' }))
    await userEvent.type(await form.findByLabelText('Chemin du flux'), '/stream2')

    // Act
    await userEvent.click(form.getByRole('button', { name: 'Ajouter et vérifier' }))

    // Assert
    expect(await screen.findByText('Flux ajouté, mais il ne répond pas.')).toBeInTheDocument()
    expect(screen.queryByText('Flux ajouté.')).not.toBeInTheDocument()
  })

  it('onRemoveStream_ShouldKeepTheLine_WhenTheRemovalFails', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(twoStreams),
      'DELETE /api/cameras/camera-1/streams/sub': failure(500),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const sub = await streamLine('640 × 360 · 10 img/s')

    // Act
    await userEvent.click(sub.getByRole('button', { name: 'Retirer' }))
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer' }),
    )

    // Assert
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.queryByText('Flux retiré.')).not.toBeInTheDocument()
    expect(await streamLine('640 × 360 · 10 img/s')).toBeTruthy()
  })

  it('onLoad_ShouldSayTheStreamsCouldNotBeRead_WhenTheirReadFails', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream]), [STREAMS]: failure(500) })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    await optionsOf('Flux vidéo')

    // Assert
    expect(
      await screen.findByText('Les flux de cette caméra n’ont pas pu être lus.'),
    ).toBeInTheDocument()
  })

  it('onCheckStream_ShouldSayTheStreamAnswers_WhenItsCheckPasses', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream]),
      [STREAMS]: ok(twoStreams),
      'POST /api/cameras/camera-1/streams/sub/check': ok(twoStreams),
      [CAMERAS]: ok([]),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    await optionsOf('Flux vidéo')
    const sub = await streamLine('640 × 360 · 10 img/s')

    // Act
    await userEvent.click(sub.getByRole('button', { name: 'Vérifier' }))

    // Assert
    expect(await screen.findByText('Flux vérifié.')).toBeInTheDocument()
  })
})

describe('CameraConnectionView, a capability to confirm', () => {
  /** Orientation to confirm, tried once: its card then asks its question. */
  async function tryOrientation() {
    const card = await cardOf('Orientation')
    await userEvent.click(card.getByRole('button', { name: 'Essayer' }))
    return card
  }

  it('onLoad_ShouldSayWhatTheTryDoesBeforeItActs_WhenOrientationIsToConfirm', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream, ptzToConfirm]) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    const card = await cardOf('Orientation')
    expect(card.getByText('À confirmer')).toBeInTheDocument()
    expect(
      card.getByText('Essayer fait tourner la caméra un peu, puis la ramène.'),
    ).toBeInTheDocument()
    expect(card.queryByRole('button', { name: 'Activer' })).not.toBeInTheDocument()
  })

  it('onTry_ShouldAskWhetherTheCameraMoved_WhenTheTryIsDone', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzToConfirm]),
      [TRY_PTZ]: ok(),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    const card = await tryOrientation()

    // Assert
    expect(await card.findByText('La caméra a bougé ?')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Oui' })).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Non' })).toBeInTheDocument()
    expect(network.sent.map((request) => request.route)).toContain(TRY_PTZ)
  })

  it('onAnswer_ShouldSayItIsConfirmedByTheUser_WhenTheUserAnswersYes', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzToConfirm]),
      [TRY_PTZ]: ok(),
      [CONFIRM_PTZ]: ok(ptzConfirmed),
      [CAMERAS]: ok([cameraThatTurns]),
      [STATS]: ok(null),
    })
    // The joystick it turns on comes back with the camera, which the shell passes again.
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))
    const card = await tryOrientation()
    network.answer(BINDINGS, ok([rtspStream, ptzConfirmed]))

    // Act
    await userEvent.click(await card.findByRole('button', { name: 'Oui' }))

    // Assert
    expect(await screen.findByText('Orientation : confirmée.')).toBeInTheDocument()
    expect(await card.findByText(/^Confirmé par vous le/)).toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({ route: CONFIRM_PTZ, body: { worked: true } }),
    )
  })

  it('onAnswer_ShouldRememberTheNoAndOfferToTryAgain_WhenTheUserAnswersNo', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzToConfirm]),
      [TRY_PTZ]: ok(),
      [CONFIRM_PTZ]: ok(ptzRejected),
      [CAMERAS]: ok([camera]),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const card = await tryOrientation()
    network.answer(BINDINGS, ok([rtspStream, ptzRejected]))

    // Act
    await userEvent.click(await card.findByRole('button', { name: 'Non' }))

    // Assert
    expect(
      await card.findByText('Vous avez indiqué que la caméra n’a pas bougé.'),
    ).toBeInTheDocument()
    expect(card.getByText('Non confirmée')).toBeInTheDocument()
    expect(card.queryByText('En échec')).not.toBeInTheDocument()
    expect(
      card.getByText('Essayer fait tourner la caméra un peu, puis la ramène.'),
    ).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Essayer à nouveau' })).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Retirer' })).toBeInTheDocument()
    expect(card.queryByRole('button', { name: 'Vérifier' })).not.toBeInTheDocument()
    expect(card.queryByRole('button', { name: 'Désactiver' })).not.toBeInTheDocument()
    expect(network.sent).toContainEqual(
      expect.objectContaining({ route: CONFIRM_PTZ, body: { worked: false } }),
    )
  })

  it('onTry_ShouldAskAgain_WhenTheUserTriesAgainAfterTheirNo', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzRejected]),
      [TRY_PTZ]: ok(),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const card = await cardOf('Orientation')

    // Act
    await userEvent.click(card.getByRole('button', { name: 'Essayer à nouveau' }))

    // Assert
    expect(await card.findByText('La caméra a bougé ?')).toBeInTheDocument()
    expect(card.getByText('À confirmer')).toBeInTheDocument()
    expect(card.queryByText('Non confirmée')).not.toBeInTheDocument()
    expect(network.sent.map((request) => request.route)).toContain(TRY_PTZ)
  })

  it('onAnswer_ShouldConfirmIt_WhenTheUserTriesAgainAndAnswersYes', async () => {
    // Arrange
    const network = connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzRejected]),
      [TRY_PTZ]: ok(),
      [CONFIRM_PTZ]: ok(ptzConfirmed),
      [CAMERAS]: ok([cameraThatTurns]),
      [STATS]: ok(null),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))
    const card = await cardOf('Orientation')
    await userEvent.click(card.getByRole('button', { name: 'Essayer à nouveau' }))
    network.answer(BINDINGS, ok([rtspStream, ptzConfirmed]))

    // Act
    await userEvent.click(await card.findByRole('button', { name: 'Oui' }))

    // Assert
    expect(await card.findByText(/^Confirmé par vous le/)).toBeInTheDocument()
    expect(
      card.queryByText('Vous avez indiqué que la caméra n’a pas bougé.'),
    ).not.toBeInTheDocument()
  })

  it('onLoad_ShouldRecallTheNoAndOfferNoTry_WhenTheCameraIsInPrivacyMode', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream, ptzRejected]) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(makeCamera({ privacyModeActive: true })))

    // Assert
    const card = await cardOf('Orientation')
    expect(card.getByText('Vous avez indiqué que la caméra n’a pas bougé.')).toBeInTheDocument()
    expect(card.getByText('Rendez la vue à la caméra pour l’essayer.')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Essayer à nouveau' })).toBeDisabled()
  })

  it('onTry_ShouldSayToGiveTheViewBackAndOfferNoTry_WhenTheCameraIsInPrivacyMode', async () => {
    // Arrange
    connectionNetwork({ [BINDINGS]: ok([rtspStream, ptzToConfirm]) })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(makeCamera({ privacyModeActive: true })))

    // Assert
    const card = await cardOf('Orientation')
    expect(card.getByText('Rendez la vue à la caméra pour l’essayer.')).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Essayer' })).toBeDisabled()
  })

  it('onTry_ShouldSayWhyAndKeepOfferingTheTry_WhenTheCameraRefusesIt', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzToConfirm]),
      [TRY_PTZ]: failure(409, 'privacy_mode_active'),
    })
    renderScreen(<CameraConnectionView />, connectionTab())

    // Act
    const card = await tryOrientation()

    // Assert
    expect(
      await screen.findByText(
        'La caméra est en mode vie privée : rendez-lui la vue avant de l’essayer',
      ),
    ).toBeInTheDocument()
    expect(card.getByRole('button', { name: 'Essayer' })).toBeInTheDocument()
    expect(card.queryByText('La caméra a bougé ?')).not.toBeInTheDocument()
  })

  it('onLoad_ShouldSayTheCameraLacksTheCapability_WhenItAnswersWithoutIt', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([
        rtspStream,
        makeCapabilityBinding({
          capability: 'ptz',
          protocol: 'onvif',
          verified: false,
          status: CapabilityStatus.Missing,
          lastError: 'ONVIF: the first media profile carries no PTZ configuration.',
        }),
      ]),
      [PROTOCOLS]: ok([rtsp, onvif]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))

    // Assert
    const card = await cardOf('Orientation')
    expect(
      await card.findByText(/^La caméra répond, mais ne montre pas cette capacité/),
    ).toBeInTheDocument()
  })

  it('onLoad_ShouldSayTheCutLastsAFewSecondsBeforeItActs_WhenTheHardwareCutIsToConfirm', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([
        rtspStream,
        makeCapabilityBinding({
          capability: 'hardware_privacy',
          protocol: 'tapo_klap',
          verified: false,
          status: CapabilityStatus.ToConfirm,
        }),
      ]),
    })

    // Act
    renderScreen(<CameraConnectionView />, connectionTab())

    // Assert
    const card = await cardOf('Coupure matérielle')
    expect(card.getByText('Essayer coupe la caméra quelques secondes.')).toBeInTheDocument()
  })

  it('onTry_ShouldAskWhetherTheCameraWentDark_WhenTheHardwareCutIsTried', async () => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([
        rtspStream,
        makeCapabilityBinding({
          capability: 'hardware_privacy',
          protocol: 'tapo_klap',
          verified: false,
          status: CapabilityStatus.ToConfirm,
        }),
      ]),
      [TRY_CUT]: ok(),
    })
    renderScreen(<CameraConnectionView />, connectionTab())
    const card = await cardOf('Coupure matérielle')

    // Act
    await userEvent.click(card.getByRole('button', { name: 'Essayer' }))

    // Assert
    expect(await card.findByText('La caméra s’est coupée ?')).toBeInTheDocument()
    expect(card.queryByText('Essayer coupe la caméra quelques secondes.')).not.toBeInTheDocument()
  })

  it.each([
    {
      name: 'onVerifyCapability_ShouldSayToTryIt_WhenNoReadCanProveTheCapability',
      status: CapabilityStatus.ToConfirm,
      sentence: 'Orientation : à confirmer, essayez-la depuis sa carte.',
    },
    {
      name: 'onVerifyCapability_ShouldSayTheCameraLacksIt_WhenTheCameraAnswersWithoutTheCapability',
      status: CapabilityStatus.Missing,
      sentence: 'Orientation : la caméra répond, mais ne montre pas cette capacité.',
    },
    {
      name: 'onVerifyCapability_ShouldRecallTheUsersNo_WhenTheCheckReturnsTheUsersRejection',
      status: CapabilityStatus.RejectedByUser,
      sentence: 'Orientation : vous avez répondu que l’essai n’a pas marché.',
    },
  ])('$name', async ({ status, sentence }) => {
    // Arrange
    connectionNetwork({
      [BINDINGS]: ok([rtspStream, ptzCapability]),
      [PROBE_PTZ]: ok({ ...ptzCapability, verified: false, status }),
    })
    renderScreen(<CameraConnectionView />, connectionTab(cameraThatTurns))
    const orientation = await cardOf('Orientation')

    // Act
    await userEvent.click(orientation.getByRole('button', { name: 'Vérifier' }))

    // Assert
    expect(await screen.findByText(sentence)).toBeInTheDocument()
  })
})
