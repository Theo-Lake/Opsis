import AppLayout from "../../../components/layout/appLayout/AppLayout";
import ProcessList from "../../../components/priorities/processList/pList";
import Modes from "../../../components/priorities/modes/modes";
import ExclusionList from "../../../components/priorities/exclusionList/exclustionList";
import { useModes } from "../../../context/ModesContext";
import "./priorities.css";

export default function Priorities() {
	// Modes, the active mode, the priority list and the exclusions all live in ModesContext so
	// the sidebar can switch modes from any page and the backend sync survives navigation. This
	// page is just one view onto that shared state.
	const {
		priorities,
		setManualPriorities,
		modes,
		setModes,
		activeMode,
		activate,
		globalExclusions,
		setGlobalExclusions,
		activeModeExclusions,
		effectiveExclusions,
	} = useModes();

	return (
		<AppLayout title="Priorities">
			<div className="priorities-container">
				<ProcessList
					items={priorities}
					locked={activeMode !== null}
					onChange={setManualPriorities}
				/>
				<Modes
					current={priorities}
					modes={modes}
					setModes={setModes}
					activeMode={activeMode}
					onActivate={activate}
				/>
				<ExclusionList
					items={globalExclusions}
					onChange={setGlobalExclusions}
					activeMode={activeMode}
					modeExclusions={activeModeExclusions}
					effectiveExclusions={effectiveExclusions}
				/>
			</div>
		</AppLayout>
	);
}

//TODO check if its possible for app on computer search, or the apps must have been saved in the db aka have already been open before.
