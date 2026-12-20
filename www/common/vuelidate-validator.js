// @ts-check
import { helpers } from "@vuelidate/validators";

/**
 * @param {readonly unknown[]} values
 * @returns {import("@vuelidate/core").ValidationRuleWithParams<object, unknown>}
 */
const oneOf = (values) => helpers.withParams(
	{ type: "oneOf", values },
	(/** @type {unknown} */ value) => !helpers.req(value) || values.includes(value),
);

export { oneOf };
