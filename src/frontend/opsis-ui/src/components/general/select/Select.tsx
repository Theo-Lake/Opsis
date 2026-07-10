import { useEffect, useRef, useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import "./Select.css";

export interface SelectOption {
	value: string;
	label: string;
}

interface SelectProps {
	value: string;
	options: SelectOption[];
	onChange: (value: string) => void;
}

// Themed dropdown - replaces the native <select> whose option list can't be styled in WebView2.
export default function Select({ value, options, onChange }: SelectProps) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const onDown = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node))
				setOpen(false);
		};
		document.addEventListener("mousedown", onDown);
		return () => document.removeEventListener("mousedown", onDown);
	}, [open]);

	const current = options.find((o) => o.value === value);

	return (
		<div className="ui-select" ref={ref}>
			<button
				type="button"
				className={`ui-select__trigger${open ? " open" : ""}`}
				onClick={() => setOpen((o) => !o)}
			>
				<span className="ui-select__value">
					{current?.label ?? "Select"}
				</span>
				<ChevronDown
					size={14}
					strokeWidth={2}
					className="ui-select__chevron"
				/>
			</button>

			{open && (
				<ul className="ui-select__menu">
					{options.map((o) => (
						<li key={o.value}>
							<button
								type="button"
								className={`ui-select__option${o.value === value ? " active" : ""}`}
								onClick={() => {
									onChange(o.value);
									setOpen(false);
								}}
							>
								<span>{o.label}</span>
								{o.value === value && (
									<Check size={13} strokeWidth={2.4} />
								)}
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
