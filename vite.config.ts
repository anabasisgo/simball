import { defineConfig } from "vite";

export default defineConfig({
	base: "/simball/",
	build: {
		rollupOptions: {
			input: { game: "game.html", games: "index.html" },
		},
	},
	devtools: { apply: "serve" },
});
