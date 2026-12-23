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

The browser combines a game snapshot with subsequent updates. It uses message IDs to order updates and skip duplicates. ESPN's Fastcast service is undocumented, so live replays depend on ESPN continuing to publish compatible data.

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

The Node server serves the built frontend, API routes, and WebSocket connections. Keep the development dependencies installed because the server runs through `tsx` and imports Vite. The static files in `dist/` alone cannot serve game data.

See [third-party assets](THIRD_PARTY_ASSETS.md) for credits.
