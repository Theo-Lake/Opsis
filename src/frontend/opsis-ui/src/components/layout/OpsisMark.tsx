import type { CSSProperties } from "react";

interface OpsisMarkProps {
	size?: number;
	className?: string;
	style?: CSSProperties;
}

// The Opsis eye mark — "white rings" variant (assets/Opsis - Eye Logo (White Rings).svg), inlined
// without the source file's opaque white background rect so the rings sit transparently on the dark
// UI. Single source of truth for the logo icon (sidebar wordmark + splash). viewBox is cropped to
// the artwork so the eye fills its slot instead of floating in the export's 700×700 canvas.
export default function OpsisMark({ size = 40, className, style }: OpsisMarkProps) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="180 180 360 360"
			className={className}
			style={style}
			role="img"
			aria-label="Opsis"
		>
			<defs>
				<linearGradient
					id="opsisMarkCenter"
					gradientUnits="userSpaceOnUse"
					x1="404.5"
					y1="316.5"
					x2="317.5"
					y2="403.5"
				>
					<stop offset="0" stopColor="#063FA6" />
					<stop offset="0.5" stopColor="#1355C6" />
					<stop offset="1" stopColor="#1775F7" />
				</linearGradient>
				<filter
					id="opsisMarkRingShadow"
					x="-20%"
					y="-20%"
					width="140%"
					height="140%"
					colorInterpolationFilters="sRGB"
				>
					<feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#07152E" floodOpacity="0.14" />
				</filter>
				<filter
					id="opsisMarkDotShadow"
					x="-30%"
					y="-30%"
					width="160%"
					height="160%"
					colorInterpolationFilters="sRGB"
				>
					<feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#0B2E72" floodOpacity="0.18" />
				</filter>
			</defs>

			<g fill="#FFFFFF" filter="url(#opsisMarkRingShadow)">
				<path d="M 343.5 208.066 A 152.5 152.5 0 0 0 343.5 510.934 L 343.5 468.017 A 110 110 0 0 1 343.5 250.983 Z" />
				<path d="M 379.5 208.066 A 152.5 152.5 0 0 1 379.5 510.934 L 379.5 468.017 A 110 110 0 0 0 379.5 250.983 Z" />
			</g>

			<circle cx="361" cy="360" r="43.5" fill="url(#opsisMarkCenter)" filter="url(#opsisMarkDotShadow)" />
		</svg>
	);
}
