import type {
  CameraCapabilityBinding,
  Capability,
  SupportedProtocol,
} from '../../domain/entities/camera_capability_binding.entity'
import type { CameraProtocol } from '../../domain/entities/camera_protocol.entity'
import { ALL_PROTOCOLS } from './camera_connection_values'
import { protocolOptions } from './protocol_labels'

// The stream is never added by hand: a camera is born with it (ADR-04).
const ADDABLE_CAPABILITIES: Capability[] = ['ptz', 'hardware_privacy', 'image_settings']

/** The protocols the camera does not speak yet, the ones « Ajouter » may add (CAM-45). */
export function addableProtocols(protocols: CameraProtocol[]): SupportedProtocol[] {
  return ALL_PROTOCOLS.filter((p) => !protocols.some((entry) => entry.protocol === p))
}

/** The capabilities « Ajouter » may add by hand, with the protocols each can go through (CAM-45). */
export function addableCapabilities(
  bindings: CameraCapabilityBinding[],
  protocols: CameraProtocol[],
) {
  // A preset says what Vyzio expects, not a ceiling: any unbound capability can be added by hand.
  const unbound = ADDABLE_CAPABILITIES.filter((c) => !bindings.some((b) => b.capability === c))
  const choices = new Map(unbound.map((c) => [c, protocolOptions(c, protocols, null)]))
  const available = unbound.filter((c) => (choices.get(c) ?? []).length > 0)
  return { available, choices }
}
