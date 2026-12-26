# Simball

Simball runs in the browser.

- `src/games.ts` lists games. `src/main.ts` loads a replay.
- `src/espn.ts` fetches NFL scoreboards and game summaries from ESPN.
- `src/browserStream.ts` connects to Fastcast. `src/capture.ts` applies live updates.
- `src/replay.ts` controls playback.
- `src/simulation.ts` computes player and ball movement. `src/field.ts` draws the scene with Three.js.

## Making changes

Keep changes small and local. Reuse existing code and add abstractions only when they make the code easier to follow.

Run `pnpm dev` for local development. Before committing, run `pnpm format`, `pnpm check` and `pnpm test`. For production changes, also run `pnpm build`.

Keep each commit focused on one change. Use Conventional Commits with an optional scope and a short imperative summary, like `fix(replay): preserve playback during live updates`.
