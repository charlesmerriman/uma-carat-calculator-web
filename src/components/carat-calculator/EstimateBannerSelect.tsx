import type { SingleValue } from "react-select"
import { PickerSelect } from "../PickerSelect"
import { BannerSheetOption, BANNER_SHEET_TITLES } from "./BannerSheetOption"
import type { EstimateBannerOption } from "../../hooks/useEstimateBanner"
import { compactSelectStyles } from "../../utils/reactSelectStyles"

/** The banner picker of an estimate panel. useEstimateBanner holds what it picks. */
export function EstimateBannerSelect({ type, options, selected, onSelect }: {
	type: "Uma" | "Support"
	options: EstimateBannerOption[]
	selected: EstimateBannerOption | null
	onSelect: (id: string | null) => void
}) {
	return (
		<PickerSelect<EstimateBannerOption>
			sheetTitle={BANNER_SHEET_TITLES[type]}
			sheetOption={(option, label, near) => <BannerSheetOption banner={option.banner} type={type} label={label} drawArt={near} />}
			styles={compactSelectStyles}
			menuPortalTarget={document.body}
			menuPosition="fixed"
			placeholder="Select Banner for Estimate"
			options={options}
			value={selected}
			onChange={(option: SingleValue<EstimateBannerOption>) => onSelect(option?.value ?? null)}
		/>
	)
}
