import { defineConfig } from "oxfmt";

export default defineConfig({
	// Oxlint adds required braces before Oxfmt expands blocks onto separate lines.
	tabWidth: 4,
	useTabs: true,
	sortImports: true,
});
