import { ApiErrorCode, AppErrorKind } from './app_error'
import type { AppError } from './app_error'
import { scrubSecrets } from './scrub_secrets'

const DIAGNOSTIC_LENGTH = 500

// A refusal whose code is known reads as what to do; any other keeps the generic sentence.
const KNOWN_REFUSALS = new Map<string, string>([
  [ApiErrorCode.NotCalibrated, 'Cette caméra doit d’abord être calibrée'],
  [ApiErrorCode.ScheduleNoDay, 'Choisissez au moins un jour'],
  [
    ApiErrorCode.ScheduleInvalidTime,
    'Indiquez une heure de début et une heure de fin, par exemple 22:00',
  ],
  [
    ApiErrorCode.ScheduleEmptyRange,
    'Le début et la fin sont à la même heure : choisissez deux heures différentes',
  ],
  [ApiErrorCode.ScheduleNoTarget, 'Choisissez au moins une caméra ou un canal pour cette plage'],
  [
    ApiErrorCode.ScheduleUnknownTarget,
    'Une caméra ou un canal choisi n’existe plus : revoyez la liste, puis enregistrez de nouveau',
  ],
  [
    ApiErrorCode.ProtocolNotOnCamera,
    'Cette caméra n’a pas ce protocole : lancez « Détecter automatiquement », ou ajoutez-le sous Connexion avec « Ajouter un protocole »',
  ],
  [
    ApiErrorCode.NothingToConfirm,
    'Cette capacité n’est plus à confirmer : son état vient d’être mis à jour',
  ],
  [
    ApiErrorCode.PrivacyModeActive,
    'La caméra est en mode vie privée : rendez-lui la vue avant de l’essayer',
  ],
  [
    ApiErrorCode.StreamPathRequired,
    'La caméra ne dit pas quels flux elle sert, ou ne répond pas : saisissez le chemin du flux donné par le fabricant',
  ],
  [
    ApiErrorCode.DetectionInProgress,
    'L’enregistrement de ce moment est encore en cours. Réessayez dans quelques minutes.',
  ],
  [
    ApiErrorCode.ParkingPositionsMissing,
    'Enregistrez d’abord les positions Surveillance et Parking de cette caméra, dans « Image et pilotage »',
  ],
])

// A camera's own answer is named by its code, never by a status a proxy in between also sends.
const CAMERA_ERRORS = new Map<string, AppError>([
  [ApiErrorCode.CameraRefused, { kind: AppErrorKind.CameraRefused }],
  [ApiErrorCode.CameraUnreachable, { kind: AppErrorKind.CameraUnreachable }],
])

function isHttpLike(e: unknown): e is { status: number; code?: unknown } {
  return (
    typeof e === 'object' &&
    e !== null &&
    'status' in e &&
    typeof (e as Record<string, unknown>).status === 'number'
  )
}

/** Read without importing the infrastructure: an HttpError or a NetworkError carries its own line. */
function diagnosticOf(e: unknown): string | undefined {
  let line: string | undefined
  if (typeof e === 'object' && e !== null && 'diagnostic' in e) {
    const diagnostic = (e as Record<string, unknown>).diagnostic
    if (typeof diagnostic === 'string' && diagnostic.trim()) line = diagnostic
  }
  if (line === undefined && e instanceof Error) line = `${e.name}: ${e.message}`
  // Scrubbed before being cut, so a cut never lands inside an address and leaves its secret behind.
  return line === undefined ? undefined : scrubSecrets(line).slice(0, DIAGNOSTIC_LENGTH)
}

function kindOf(e: unknown, code: string | undefined): AppError {
  if (e instanceof TypeError) {
    return { kind: AppErrorKind.Network }
  }
  if (isHttpLike(e)) {
    const cameraError = code === undefined ? undefined : CAMERA_ERRORS.get(code)
    if (cameraError) return cameraError
    if (e.status === 404) return { kind: AppErrorKind.NotFound }
    if (e.status === 503) return { kind: AppErrorKind.SurveillanceDown }
    if (e.status >= 500) return { kind: AppErrorKind.Server, status: e.status }
    const known = code === undefined ? undefined : KNOWN_REFUSALS.get(code)
    return { kind: AppErrorKind.Unknown, message: known ?? 'La demande n’a pas abouti' }
  }
  return { kind: AppErrorKind.Unknown, message: 'Une erreur inattendue s’est produite' }
}

export function toAppError(e: unknown): AppError {
  const code = isHttpLike(e) && typeof e.code === 'string' ? e.code : undefined
  const error = kindOf(e, code)
  const diagnostic = diagnosticOf(e)
  return { ...error, ...(diagnostic && { diagnostic }), ...(code && { code }) }
}
