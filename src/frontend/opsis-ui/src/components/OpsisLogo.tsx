interface OpsisLogoProps {
	fontSize?: number;
}

export default function OpsisLogo({ fontSize = 36 }: OpsisLogoProps) {
	const iconSize = fontSize * 1.18;

	return (
		<div style={{
			display: "flex",
			alignItems: "center",
			fontFamily: "'Poppins', sans-serif",
			lineHeight: 1,
		}}>
			{/* Eye icon as crisp vector — this is the "O" */}
			<svg
				width={iconSize}
				height={iconSize}
				viewBox="0 0 100 100"
				style={{ display: "block", flexShrink: 0 }}
			>
				{/* Right arc */}
				<path
					d="M 59.83 13.30 A 38 38 0 0 1 59.83 86.70"
					fill="none"
					stroke="#2f6bff"
					strokeWidth="9"
					strokeLinecap="round"
				/>
				{/* Left arc */}
				<path
					d="M 40.17 86.70 A 38 38 0 0 1 40.17 13.30"
					fill="none"
					stroke="#2f6bff"
					strokeWidth="9"
					strokeLinecap="round"
				/>
				{/* Center dot */}
				<circle cx="50" cy="50" r="12" fill="#7aa9ff" />
			</svg>

			<div style={{
				display: "flex",
				alignItems: "baseline",
				color: "#ffffff",
				fontSize,
				fontWeight: 600,
				letterSpacing: "0.5px",
				paddingLeft: 2,
			}}>
				<span>ps</span>
				<span style={{ position: "relative", display: "inline-block" }}>
					{"ı"}
					<span style={{
						position: "absolute",
						top: "-0.02em",
						left: "50%",
						width: "0.2em",
						height: "0.2em",
						marginLeft: "-0.1em",
						borderRadius: "50%",
						background: "#2f6bff",
						boxShadow: "0 0 10px rgba(47,107,255,0.7)",
					}} />
				</span>
				<span>s</span>
			</div>
		</div>
	);
}
