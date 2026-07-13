import OpsisMark from "./OpsisMark";

interface OpsisLogoProps {
	fontSize?: number;
}

export default function OpsisLogo({ fontSize = 36 }: OpsisLogoProps) {
	const iconSize = fontSize * 1.0;

	return (
		<div style={{
			display: "flex",
			alignItems: "center",
			fontFamily: "'Poppins', sans-serif",
			lineHeight: 1,
		}}>
			{/* White-rings eye mark — this is the "O" */}
			<OpsisMark size={iconSize} style={{ display: "block", flexShrink: 0 }} />

			<div style={{
				display: "flex",
				alignItems: "baseline",
				color: "#ffffff",
				fontSize,
				fontWeight: 600,
				letterSpacing: "0.5px",
				marginLeft: 1, // snug but not touching - the mark's crop margin supplies the rest of the gap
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
