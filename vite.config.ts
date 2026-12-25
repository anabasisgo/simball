import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => ({
	resolve: {
		alias:
			loadEnv(mode, process.cwd()).VITE_DATA_PROVIDER === "browser"
				? { "./provider": "./browserProvider" }
				: undefined,
	},
	build: {
		rollupOptions: {
			input: { game: "game.html", games: "index.html" },
		},
	},
	devtools: { apply: "serve" },
}));
