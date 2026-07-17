const REPORT_URL = "http://localhost:5000/api/alpha/report";

// The backend owns report composition and schema versioning. The frontend only transports the
// single consistent snapshot to the clipboard.
export async function copyAlphaTestReport(): Promise<void> {
	const response = await fetch(REPORT_URL);
	if (!response.ok)
		throw new Error(`Alpha report returned HTTP ${response.status}`);
	const report = await response.json();
	await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
}
