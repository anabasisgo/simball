# simball

simball turns ESPN's NFL play-by-play into 3D replays. ESPN supplies the field position and outcome of each play. simball estimates how the players and ball got there.

Pick a game on the scoreboard, then jump to a play on the timeline. Broadcast follows the ball. Full field shows the formation. Drag to move the camera or choose Reset view to follow the action again.

Live games start with the last few plays and wait for new ones as they come in.

## Run locally

You'll need Node.js 22.12 or newer and pnpm 12.

```sh
pnpm install
pnpm dev
```

Open the URL Vite prints, usually [localhost:5173/simball/](http://localhost:5173/simball/).

## Deploy

Pushes to `main` deploy to GitHub Pages automatically. You can also run [Deploy static simball](.github/workflows/pages.yml) manually in GitHub Actions.

For another static host, run `pnpm build` and publish `dist/`. If the site lives somewhere other than `/simball/`, change `base` in [vite.config.ts](vite.config.ts) before building.

[Asset credits](THIRD_PARTY_ASSETS.md)
