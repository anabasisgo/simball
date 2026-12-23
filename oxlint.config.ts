import { defineConfig } from "oxlint";

export default defineConfig({
	plugins: ["import", "jsx-a11y", "promise"],
	rules: { curly: ["error", "all"] },
});
