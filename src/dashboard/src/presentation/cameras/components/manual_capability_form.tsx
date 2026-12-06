import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import type {
  CameraCapabilityBinding,
  Capability,
  SupportedProtocol,
} from '../../../domain/entities/camera_capability_binding.entity'
import type { CameraProtocol } from '../../../domain/entities/camera_protocol.entity'
import { Button } from '../../../common/ui/button'
import { SecondaryButton } from '../../../common/components/secondary_button'
import { CAPABILITY_LABELS } from '../cameras.formatters'
import type { ProtocolOption } from '../protocol_labels'
import { addableCapabilities } from '../addable'
import { Picker } from './protocol_choice'
import { Field } from '../../../common/components/field'

/** The manual path of UC-CAM-03: an unbound capability, over one of the camera's protocols, tested at once. */
export function ManualCapability({
  bindings,
  protocols,
  bindingsRead,
  open,
  configuring,
  testsSuspended,
  onClose,
  onConfigure,
}: {
  bindings: CameraCapabilityBinding[]
  protocols: CameraProtocol[]
  /** False while the capabilities or the protocols are unread: an unread list would say something false. */
  bindingsRead: boolean
  open: boolean
  configuring: boolean
  testsSuspended: boolean
  onClose: () => void
  onConfigure: (capability: Capability, protocol: SupportedProtocol) => void
}) {
  const { available, choices } = addableCapabilities(bindings, protocols)
  if (!open || !bindingsRead || available.length === 0) return null

  return (
    <ManualCapabilityForm
      availableCapabilities={available}
      choices={choices}
      configuring={configuring}
      testsSuspended={testsSuspended}
      onConfigure={onConfigure}
      onCancel={onClose}
    />
  )
}

interface ManualCapabilityFormProps {
  availableCapabilities: Capability[]
  /** Never empty for an available capability. */
  choices: Map<Capability, ProtocolOption[]>
  configuring: boolean
  testsSuspended: boolean
  onConfigure: (capability: Capability, protocol: SupportedProtocol) => void
  onCancel: () => void
}

function ManualCapabilityForm({
  availableCapabilities,
  choices,
  configuring,
  testsSuspended,
  onConfigure,
  onCancel,
}: ManualCapabilityFormProps) {
  const optionsOf = (capability: Capability) => choices.get(capability) ?? []
  const firstOf = (capability: Capability) => optionsOf(capability)[0].value
  const [selectedCapability, setSelectedCapability] = useState<Capability>(availableCapabilities[0])
  const [selectedProtocol, setSelectedProtocol] = useState<SupportedProtocol>(
    firstOf(availableCapabilities[0]),
  )

  // Falls back to the first capability still available when the selection disappears, during render.
  const [prevAvailableCapabilities, setPrevAvailableCapabilities] = useState(availableCapabilities)
  if (availableCapabilities !== prevAvailableCapabilities) {
    setPrevAvailableCapabilities(availableCapabilities)
    if (!availableCapabilities.includes(selectedCapability)) {
      setSelectedCapability(availableCapabilities[0])
      setSelectedProtocol(firstOf(availableCapabilities[0]))
    }
  }

  return (
    <div className="rounded-inset border border-border p-3">
      <p className="font-medium">Configurer manuellement</p>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <Field label="Capacité">
          <Picker
            value={selectedCapability}
            options={availableCapabilities.map((cap) => ({
              value: cap,
              label: CAPABILITY_LABELS[cap],
            }))}
            onChange={(value) => {
              const cap = value as Capability
              setSelectedCapability(cap)
              setSelectedProtocol(firstOf(cap))
            }}
          />
        </Field>

        <Field label="Protocole">
          <Picker
            value={selectedProtocol}
            options={optionsOf(selectedCapability)}
            onChange={(value) => setSelectedProtocol(value as SupportedProtocol)}
          />
        </Field>

        <SecondaryButton
          icon={Settings2}
          type="button"
          size="sm"
          disabled={configuring || testsSuspended}
          onClick={() => onConfigure(selectedCapability, selectedProtocol)}
        >
          {configuring ? 'Configuration…' : 'Configurer'}
        </SecondaryButton>
        <Button type="button" variant="ghost" size="sm" disabled={configuring} onClick={onCancel}>
          Annuler
        </Button>
      </div>
      <p className="mt-2 text-body text-muted-foreground">
        La capacité est testée immédiatement et activée en cas de succès.
      </p>
    </div>
  )
}
