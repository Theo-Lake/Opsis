import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import opsisIcon from "../assets/opsis-icon.png";

export default function Splash() {
	const navigate = useNavigate();

	useEffect(() => {
		const t = setTimeout(() => navigate("/overview"), 3200);
		return () => clearTimeout(t);
	}, [navigate]);

	// staggered, springy reveal for each letter of "psis"
	const letterDelay = (i: number) => `${0.55 + i * 0.09}s`;

	return (
		<>
			<style>{`
				@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@600;700&display=swap');

				@keyframes iconPop {
					0%   { opacity: 0; transform: scale(0.4) translateY(10px); }
					55%  { opacity: 1; transform: scale(1.12) translateY(0); }
					75%  { transform: scale(0.96); }
					100% { opacity: 1; transform: scale(1); }
				}
				@keyframes letterEmerge {
					0%   { opacity: 0; transform: translateX(-34px) scale(0.5); }
					60%  { opacity: 1; transform: translateX(4px)  scale(1.08); }
					100% { opacity: 1; transform: translateX(0)    scale(1); }
				}
				@keyframes dotDrop {
					0%   { opacity: 0; transform: translateY(-14px) scale(0); }
					60%  { opacity: 1; transform: translateY(3px)  scale(1.25); }
					100% { opacity: 1; transform: translateY(0)    scale(1); }
				}
				@keyframes spinnerPop {
					0%   { opacity: 0; transform: scale(0.3); }
					70%  { opacity: 1; transform: scale(1.15); }
					100% { opacity: 1; transform: scale(1); }
				}
				@keyframes spin {
					to { transform: rotate(360deg); }
				}
				@keyframes float {
					0%, 100% { transform: translateY(0); }
					50%      { transform: translateY(-5px); }
				}
			`}</style>

			<div
				style={{
					height: "100vh",
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					justifyContent: "center",
					background:
						"radial-gradient(circle at 50% 42%, #11214d 0%, #0a1430 45%, #060a18 100%)",
					gap: 44,
					userSelect: "none",
					fontFamily: "'Poppins', sans-serif",
				}}
			>
				{/* Logo: icon is the "O", letters emerge to its right */}
				<div
					style={{
						display: "flex",
						alignItems: "center",
						animation: "float 3.5s ease-in-out 1.6s infinite",
					}}
				>
					<img
						src={opsisIcon}
						alt="O"
						style={{
							width: 84,
							height: 84,
							zIndex: 2,
							opacity: 0,
							animation:
								"iconPop 0.75s cubic-bezier(0.34,1.56,0.64,1) 0.1s forwards",
						}}
					/>

					<div
						style={{
							display: "flex",
							alignItems: "baseline",
							color: "#ffffff",
							fontSize: 62,
							fontWeight: 600,
							letterSpacing: "0.5px",
							lineHeight: 1,
							paddingLeft: 4,
						}}
					>
						{["p", "s"].map((ch, i) => (
							<span
								key={ch + i}
								style={{
									display: "inline-block",
									opacity: 0,
									animation: `letterEmerge 0.6s cubic-bezier(0.34,1.56,0.64,1) ${letterDelay(i)} forwards`,
								}}
							>
								{ch}
							</span>
						))}

						{/* dotless i with a bouncy blue dot */}
						<span
							style={{
								position: "relative",
								display: "inline-block",
								opacity: 0,
								animation: `letterEmerge 0.6s cubic-bezier(0.34,1.56,0.64,1) ${letterDelay(2)} forwards`,
							}}
						>
							{"ı"}
							<span
								style={{
									position: "absolute",
									top: "-0.08em",
									left: "50%",
									width: "0.2em",
									height: "0.2em",
									marginLeft: "-0.1em",
									borderRadius: "50%",
									background: "#2f6bff",
									boxShadow: "0 0 10px rgba(47,107,255,0.7)",
									opacity: 0,
									animation:
										"dotDrop 0.5s cubic-bezier(0.34,1.56,0.64,1) 1.0s forwards",
								}}
							/>
						</span>

						<span
							style={{
								display: "inline-block",
								opacity: 0,
								animation: `letterEmerge 0.6s cubic-bezier(0.34,1.56,0.64,1) ${letterDelay(3)} forwards`,
							}}
						>
							s
						</span>
					</div>
				</div>

				{/* Blue spinner */}
				<div
					style={{
						opacity: 0,
						animation:
							"spinnerPop 0.5s cubic-bezier(0.34,1.56,0.64,1) 1.5s forwards",
					}}
				>
					<div
						style={{
							width: 26,
							height: 26,
							borderRadius: "50%",
							border: "2.5px solid rgba(47,107,255,0.18)",
							borderTopColor: "#2f6bff",
							animation: "spin 0.8s linear 1.5s infinite",
						}}
					/>
				</div>
			</div>
		</>
	);
}

//TODO add the motto "Observe. Protect. Optimize."
//TODO maybe add "Powered by Argus AI engine" ?
