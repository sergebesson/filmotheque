import { env } from "node:process";

export async function saveScreenshot(target, testInfo, filename) {
	if (env.SCREENSHOTS !== "true") { return; }
	await target.screenshot({ path: testInfo.outputPath(filename), animations: "disabled" });
}
