# Simball

Simball turns ESPN's NFL play-by-play data into 3D replays. Pick a game from the scoreboard, then use the timeline to jump to a play. The simulation estimates player routes and ball movement from the play description and yardage.

## Run locally

Use Node.js 22.12 or newer and pnpm.

```sh
pnpm install
pnpm dev
```

Open [localhost:3000](http://localhost:3000). To open a game directly, visit `/game/<id>` with its numeric ESPN game ID. Set `PORT` to change the server port.

## Static preview

Run `pnpm dev:static` and open the printed URL under `/simball/`. For a production preview, run `pnpm build:static` followed by `pnpm preview:static`. Both builds write to `dist`, so run `pnpm build` again before starting the Node production server.

The static scripts select `VITE_DATA_PROVIDER=browser`. Publish the contents of `dist` at `/simball/` on GitHub Pages. The listing is now `index.html`, the viewer is `game.html?id=401873140`, and credits are at `credits.html`. The server keeps its original routes.

Each static viewer connects directly to ESPN. Current scoreboards are cached for one minute and completed weeks for a day. IndexedDB keeps up to 25 completed replays for seven days. Clear site data to force a fresh download. If ESPN blocks a browser request or live updates repeatedly disconnect, try the server version. Keep the server as the default until two live games have been compared from the deployed origin.

## How replays work

For completed games, the server fetches the ESPN game summary. The server reads the play list from the summary or collects plays from individual drives.

For live games, the browser connects to `/ws/game/<id>`. The server opens one ESPN Fastcast subscription per game, sends new viewers a compact play list, and disconnects when the last viewer leaves. No separate reader or capture file is required.

The server uses message IDs to apply updates in order and skip duplicates, even when updates arrive before the initial snapshot. Browsers receive only changed plays, removed sequence numbers and final status. Live playback starts with up to three recent plays and slow-motion replays enabled. At the end of the queue it waits for the next play unless paused. ESPN doesn't document Fastcast, so changes to the feed could break live replays.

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

## Watching a replay

The gold underline marks starting possession. The play list uses team colors and abbreviations. Use Broadcast to follow the ball, Wide to watch the formation, or drag to move the camera. Reset view restores automatic framing.

ESPN supplies play outcomes and field position. Simball estimates routes, pursuit, contact and ball flight from those events. Jersey numbers and player builds represent positions and may differ from the actual lineup.

Choose Unmute to load local stadium audio. The crowd continues between plays while individual effects follow the simulated snap, contact and landing. Pausing or muting fades the mix. See [asset credits](THIRD_PARTY_ASSETS.md).

Broadcast follows the ball with a sweeping camera. Enable **Slow-motion replays** to see the last 2.6 seconds of each play again at half speed while players return to formation. If they need longer, you’ll see the rest of their walk back after the replay. The replay uses a second aerial angle in automatic Broadcast mode. Full field and manual views keep your framing. Crowd ambience continues without repeating the field effects. Uncheck the option or choose Next to skip the replay.

The crowd gets louder when the home defense faces third or fourth down. Home scores draw cheers, and visiting scores draw softer boos.
