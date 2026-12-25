# Simball

Simball turns ESPN's NFL play-by-play data into 3D replays. Pick a game from the scoreboard, then use the timeline to jump to a play. The simulation estimates player routes and ball movement from the play description and yardage.

## Run locally

Use Node.js 22.12 or newer and pnpm.

```sh
pnpm install
pnpm dev
```

Open the URL printed by Vite, usually [localhost:5173/simball/](http://localhost:5173/simball/). Direct replay links use a numeric ESPN game ID, for example `/simball/game.html?id=401873140`.

## How replays work

The browser fetches scoreboards and completed game summaries directly from ESPN. It uses the summary’s plays or collects them from previous drives. Current scoreboards are cached for one minute and completed weeks for a day. IndexedDB keeps up to 25 completed replays for seven days. Clear site data to force a fresh download.

Each live viewer connects to ESPN Fastcast. The browser applies updates in message order, filters duplicates and sends only play changes and final status to the replay. Live playback starts with up to three recent plays and slow-motion replays enabled. At the end of the queue it waits for the next play unless paused. ESPN doesn't document Fastcast, so changes to the feed could break live replays.

## Checks

```sh
pnpm format  # Apply lint fixes and format TypeScript
pnpm check   # Type-check and lint
pnpm test    # Run the test suite
```

## Production

```sh
pnpm build
pnpm preview
```

Publish the contents of `dist/` at `/simball/` on GitHub Pages or another static host. Change `base` in `vite.config.ts` for a different path. The listing, replay and credits pages work without server rewrites.

If games fail to load, check the browser network panel for blocked ESPN requests. Live replays also require WebSocket access to Fastcast. The app reconnects automatically after a disconnect.

See [third-party assets](THIRD_PARTY_ASSETS.md) for credits.

## Watching a replay

The gold underline marks starting possession. The play list uses team colors and abbreviations. Use Broadcast to follow the ball, Wide to watch the formation, or drag to move the camera. Reset view restores automatic framing.

ESPN supplies play outcomes and field position. Simball estimates routes, pursuit, contact and ball flight from those events. Jersey numbers and player builds represent positions and may differ from the actual lineup.

Choose Unmute to load local stadium audio. The crowd continues between plays while individual effects follow the simulated snap, contact and landing. Pausing or muting fades the mix. See [asset credits](THIRD_PARTY_ASSETS.md).

Broadcast follows the ball with a sweeping camera. Enable **Slow-motion replays** to see the last 2.6 seconds of each play again at half speed while players return to formation. If they need longer, you’ll see the rest of their walk back after the replay. The replay uses a second aerial angle in automatic Broadcast mode. Full field and manual views keep your framing. Crowd ambience continues without repeating the field effects. Uncheck the option or choose Next to skip the replay.

The crowd gets louder when the home defense faces third or fourth down. Home scores draw cheers, and visiting scores draw softer boos.
