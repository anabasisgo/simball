# Simball

Simball turns ESPN's NFL play-by-play data into 3D replays. Pick a game from the scoreboard, then use the timeline to jump to a play. The simulation estimates player routes and ball movement from the play description and yardage.

## Run locally

Use Node.js 22.12 or newer and pnpm.

```sh
pnpm install
pnpm dev
```

Open [localhost:3000](http://localhost:3000). To open a game directly, visit `/game/<id>` with its numeric ESPN game ID. Set `PORT` to change the server port.

## How replays work

For completed games, the server fetches the ESPN game summary. The browser reads the play list from the summary or collects plays from individual drives.

For live games, the browser connects to `/ws/game/<id>`. The server opens one ESPN Fastcast subscription per game, sends earlier messages to new viewers, and disconnects when the last viewer leaves. No separate reader or capture file is required.

The browser uses message IDs to apply updates in order and skip duplicates, even when updates arrive before the initial snapshot. ESPN doesn't document Fastcast, so changes to the feed could break live replays.

## Checks

```sh
pnpm format  # Apply lint fixes and format TypeScript
pnpm check   # Type-check and lint
pnpm test    # Run the capture tests
```

## Production

```sh
pnpm build
pnpm start
```

Run the Node server in production. Hosting `dist/` alone leaves the app without its API and WebSocket routes. Keep the development dependencies installed because the server runs through `tsx` and imports Vite.

See [third-party assets](THIRD_PARTY_ASSETS.md) for credits.
