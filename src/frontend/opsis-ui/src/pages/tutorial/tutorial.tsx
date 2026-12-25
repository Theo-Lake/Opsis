import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
	markTutorialCompleted,
	markTutorialSkipped,
	shouldShowTutorial,
} from "../../utils/tutorialState";
import { getTutorialSteps } from "./tutorialSteps";
import "./tutorial.css";

type FocusRect = { top: number; left: number; width: number; height: number };

export const START_TUTORIAL_EVENT = "opsis:start-tutorial";

export default function Tutorial() {
	const { i18n } = useTranslation();
	const location = useLocation();
	const navigate = useNavigate();
	const steps = useMemo(() => getTutorialSteps(i18n.resolvedLanguage ?? i18n.language), [i18n.resolvedLanguage, i18n.language]);
	const [active, setActive] = useState(false);
	const [index, setIndex] = useState(0);
	const [focus, setFocus] = useState<FocusRect | null>(null);
	const step = steps[index];
	const pt = (i18n.resolvedLanguage ?? i18n.language).toLowerCase().startsWith("pt");

	const start = useCallback(() => {
		setIndex(0);
		setActive(true);
		navigate("/overview");
	}, [navigate]);

	// First-run check. The component mounts while Splash still owns "/", so wait for the first
	// navigation away from it, then check exactly once — route changes during the tour must not
	// restart it.
	const firstRunChecked = useRef(false);
	useEffect(() => {
		if (firstRunChecked.current || location.pathname === "/") return;
		firstRunChecked.current = true;
		if (shouldShowTutorial()) start();
	}, [location.pathname, start]);

	useEffect(() => {
		const onStart = () => start();
		window.addEventListener(START_TUTORIAL_EVENT, onStart);
		return () => window.removeEventListener(START_TUTORIAL_EVENT, onStart);
	}, [start]);

	useEffect(() => {
		if (!active || !step || location.pathname === step.route) return;
		navigate(step.route);
	}, [active, step, location.pathname, navigate]);

	useEffect(() => {
		if (!active || !step) return;
		// Steps without a target show the centered card over a full dim.
		if (!step.selector) {
			setFocus(null);
			return;
		}

		let retries = 0;
		let timer: number | undefined;
		const update = () => {
			// While the route is still settling or the next target hasn't mounted, keep the
			// current spotlight in place and retry instead of clearing it. Nulling here made a
			// full-screen dim flash between steps, which is what broke the button-to-button flow.
			const element = location.pathname === step.route
				? document.querySelector<HTMLElement>(step.selector!)
				: null;
			if (!element) {
				if (retries++ < 30) timer = window.setTimeout(update, 50);
				return;
			}
			if (retries === 0 && !element.closest(".sidebar, .topbar")) {
				// Instant positioning keeps route-to-route tutorial navigation responsive. Smooth
				// scrolling made every step wait for an animation before the spotlight settled.
				element.scrollIntoView({ behavior: "auto", block: "center", inline: "nearest" });
			}
			const rect = element.getBoundingClientRect();
			setFocus({ top: Math.max(8, rect.top - 7), left: Math.max(8, rect.left - 7), width: rect.width + 14, height: rect.height + 14 });
		};
		const onMove = () => update();
		update();
		window.addEventListener("resize", onMove);
		window.addEventListener("scroll", onMove, true);
		return () => {
			if (timer) window.clearTimeout(timer);
			window.removeEventListener("resize", onMove);
			window.removeEventListener("scroll", onMove, true);
		};
	}, [active, step, location.pathname]);

	if (!active || !step) return null;

	const advance = () => {
		if (index === steps.length - 1) {
			markTutorialCompleted();
			setActive(false);
			navigate("/overview");
			return;
		}
		setIndex((value) => value + 1);
	};
	const back = () => setIndex((value) => Math.max(0, value - 1));
	const skipTutorial = () => {
		markTutorialSkipped();
		setActive(false);
		navigate("/overview");
	};

	const cardStyle = focus ? {
		"--focus-top": `${focus.top}px`,
		"--focus-left": `${focus.left}px`,
		"--focus-width": `${focus.width}px`,
		"--focus-height": `${focus.height}px`,
	} as CSSProperties : undefined;

	return (
		<div className={`tutorial-layer${focus ? " has-focus" : ""}`} style={cardStyle} role="dialog" aria-modal="true" aria-labelledby="tutorial-title">
			{focus ? (
				<div className="tutorial-dimmers" aria-hidden="true">
					<div className="tutorial-dimmer top" />
					<div className="tutorial-dimmer left" />
					<div className="tutorial-dimmer right" />
					<div className="tutorial-dimmer bottom" />
				</div>
			) : <div className="tutorial-dimmer full" />}
			{focus && <div className="tutorial-focus" aria-hidden="true" />}
			<section className="tutorial-card">
				<div className="tutorial-card-top">
					<span className="tutorial-eyebrow">{pt ? "TOUR DO OPSIS" : "OPSIS TOUR"}</span>
					<span className="tutorial-progress">{index + 1} / {steps.length}</span>
				</div>
				<h2 id="tutorial-title">{step.title}</h2>
				<p>{step.description}</p>
				<div className="tutorial-progress-track"><span style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>
				<div className="tutorial-actions">
					{index === 0 ? (
						<button className="tutorial-button ghost" onClick={skipTutorial}><X size={14} />{pt ? "Pular tutorial" : "Skip tutorial"}</button>
					) : (
						<button className="tutorial-button ghost" onClick={back}><ArrowLeft size={14} />{pt ? "Voltar" : "Back"}</button>
					)}
					<button className="tutorial-button primary" onClick={advance}>
						{index === steps.length - 1 ? <><Check size={15} />{pt ? "Concluir" : "Finish"}</> : <>{pt ? "Próximo" : "Next"}<ArrowRight size={15} /></>}
					</button>
				</div>
			</section>
		</div>
	);
}
