# Third-party assets

simball serves the models and sounds from `public/assets/`. The [credits page](public/credits.html) lists the artists and licenses.

## Player model

`models/player.glb` is [Man from Animated Men Pack](https://poly.pizza/m/HMnuH5geEG) by Quaternius (CC0 1.0). simball recolors the model, attaches football equipment to the rig and blends football poses with the original idle and run animations.

simball generates the turf, stadium, equipment and jersey graphics. Screenshots of early-2000s football games helped guide the design.

## Crowd and player sounds

The links below point to the original recordings on Freesound. The files in `audio/` use Freesound's high-quality MP3 previews.

| File | Recording | Artist | License |
| --- | --- | --- | --- |
| `crowd.mp3` | [Ambience, Large Crowd, A.wav](https://freesound.org/people/InspectorJ/sounds/403180/) | InspectorJ (www.jshaw.co.uk) | CC BY 4.0 |
| `cheer.mp3` | [Crowd Cheer](https://freesound.org/people/FoolBoyMedia/sounds/397434/) | FoolBoyMedia | CC0 1.0 |
| `aww.mp3` | [awww 01.wav](https://freesound.org/people/tim.kahn/sounds/336998/) | tim.kahn | CC BY 4.0 |
| `boo.mp3` | [Booing Crowd](https://freesound.org/people/NeoSpica/sounds/504621/) | NeoSpica | CC0 1.0 |
| `grunt.mp3` | [GruntM.ogg](https://freesound.org/people/egomassive/sounds/536751/) | egomassive, based on "Male Grunts" by That Sound Guy | CC0 1.0 |

simball adjusts the crowd volume and crossfades the loop. Cheers and boos fade in and out during plays. The reaction to an incomplete pass uses a trimmed, faded, normalized, resampled and slowed version of "awww 01.wav". The grunt plays at different speeds during tackles.

The source and license for `audio/clap.mp3` are undocumented.

## Field sounds

These clips come from [Impact Sounds 1.0](https://kenney.nl/assets/impact-sounds) by Kenney (CC0 1.0). The [archive mirror](https://github.com/mge372585-png/kenney-audio-packs) includes Kenney's license. Each clip uses variant 000, converted from OGG to 32 kHz MP3 at 80 kbps.

| File | Original sound |
| --- | --- |
| `step.mp3` | `footstep_grass` |
| `snap.mp3` | `impactGeneric_light` |
| `pad.mp3` | `impactPunch_medium` |
| `hit.mp3` | `impactPunch_heavy` |
| `ground.mp3` | `impactSoft_heavy` |

## Audio encoding

The original four clips (`crowd`, `cheer`, `boo` and `grunt`) were downmixed to mono and resampled to 22,050 Hz. FFmpeg's two-pass `loudnorm` targeted −18 LUFS integrated loudness, −2 dBTP true peak and a 9 LU loudness range.

Encoding at 32 kbps and removing metadata cut the total size by 82.1%, from 2,910,134 to 522,208 bytes. The MP3s measure −18.50 to −18.27 LUFS, with true peaks below −2 dBTP. Encoder padding can affect reported durations even though the clips kept their original lengths.

## Licenses

The source pages list [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) or [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The original download date was December 20, 2026.
