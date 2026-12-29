import type { SingleValue } from "react-select"
import { PickerSelect } from "../PickerSelect"
import { BannerSheetOption, bannerSelectWords } from "./BannerSheetOption"
import type { EstimateBannerOption } from "../../hooks/useEstimateBanner"
import { compactSelectStyles, fieldControl } from "../../utils/reactSelectStyles"

// The planner rows' select, as an ordinary field: this one stands in a panel, not in a row.
const styles: typeof compactSelectStyles = {
	...compactSelectStyles,
	control: (provided, state) => ({ ...fieldControl(provided, state), width: "100%", flexWrap: "nowrap" }),
	singleValue: (provided) => ({ ...provided, color: "var(--color-gray-100)", textAlign: "center", width: "100%" }),
}

/** The banner picker of an estimate panel. useEstimateBanner holds what it picks. */
export function EstimateBannerSelect({ type, options, selected, onSelect }: {
	type: "Uma" | "Support"
	options: EstimateBannerOption[]
	selected: EstimateBannerOption | null
	onSelect: (id: string | null) => void
}) {
	return (
		<PickerSelect<EstimateBannerOption>
			sheetTitle={bannerSelectWords(type).sheetTitle}
			sheetOption={(option, label, near) => <BannerSheetOption banner={option.banner} type={type} label={label} drawArt={near} />}
			styles={styles}
			menuPortalTarget={document.body}
			menuPosition="fixed"
			placeholder="Select a banner"
			options={options}
			value={selected}
			onChange={(option: SingleValue<EstimateBannerOption>) => onSelect(option?.value ?? null)}
		/>
	)
}
