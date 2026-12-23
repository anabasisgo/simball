# Simball

Simball turns ESPN NFL play data into 3D replays. The Node server in `server.ts` serves the app and game APIs. It shares one `fastcast.ts` subscription per live game.

- `src/games.ts` lists games. `src/main.ts` loads a replay.
- `src/capture.ts` applies live updates. `src/replay.ts` controls playback.
- `src/simulation.ts` computes movement. `src/field.ts` renders the scene with Three.js.

## Making changes

Prefer the simplest approach that solves the problem. Reuse existing code and keep changes local. Introduce an abstraction when it makes the code easier to follow.

Use `pnpm dev` locally. Run `pnpm format`, `pnpm check`, and `pnpm test` before committing. Run `pnpm build` for production changes.

## Commits

Use Conventional Commits with an optional scope and a short imperative summary, like `fix(replay): preserve playback during live updates`. Keep each commit focused on one change.
