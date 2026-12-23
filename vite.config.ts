import { defineConfig } from "vite";

export default defineConfig({
	build: {
		manifest: true,
		rollupOptions: {
			input: { game: "index.html", games: "src/games.ts" },
		},
	},
	devtools: { apply: "serve" },
});
