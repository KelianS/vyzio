import { Plus, Search } from 'lucide-react'
import { SecondaryButton } from '../../../common/components/secondary_button'

/** One action of the row: its explicit name for assistive tech, the short verb on screen. */
interface SectionAction {
  name: string
  disabled?: boolean
  onClick: () => void
}

/** The row ending the Connexion and Capacités sections: « Rechercher » then « Ajouter », equal halves that line up. */
export function SectionActions({
  search,
  searching,
  add,
}: {
  search: SectionAction
  searching: boolean
  /** Absent when nothing is left to add: « Rechercher » keeps its half, on the left. */
  add?: SectionAction
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <SecondaryButton
        icon={Search}
        type="button"
        size="sm"
        className="w-full"
        aria-label={search.name}
        disabled={searching || search.disabled}
        onClick={search.onClick}
      >
        {searching ? 'Recherche…' : 'Rechercher'}
      </SecondaryButton>
      {add && (
        <SecondaryButton
          icon={Plus}
          type="button"
          size="sm"
          className="w-full"
          aria-label={add.name}
          disabled={add.disabled}
          onClick={add.onClick}
        >
          Ajouter
        </SecondaryButton>
      )}
    </div>
  )
}
