import { KeyRound } from 'lucide-react'
import type { SettingDeclaration } from '../../../common/settings/setting_declaration'
import { SettingsList } from '../../../common/settings/settings_list'
import { CapabilityCard } from './capability_card'

/** The camera's address and account, a closed line naming them, opening in place on its fields (CAM-17, CAM-61). */
export function AccessCard({
  host,
  username,
  settings,
}: {
  host: string
  username: string
  settings: SettingDeclaration[]
}) {
  // What is typed, saved or not, so the line never contradicts the draft bar; never the password.
  const summary = [host, username].filter((part) => part !== '').join(' · ')

  return (
    <CapabilityCard icon={KeyRound} title="Adresse et identifiants" subtitle={summary}>
      <SettingsList nested settings={settings} />
    </CapabilityCard>
  )
}
