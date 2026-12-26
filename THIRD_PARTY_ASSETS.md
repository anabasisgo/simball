# Third-party assets

Simball serves these files locally. See the [in-app credits](public/credits.html) for attribution.

| File                              | Work / author                                                      | Source                                                   | License   | Use / modifications                                                                                                          |
| --------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `public/assets/models/player.glb` | Man (Animated Men Pack), Quaternius                                | https://poly.pizza/m/HMnuH5geEG                          | CC0 1.0   | Simball recolors the original GLB, attaches equipment to the rig and blends football poses with the idle and run animations. |
| `public/assets/audio/crowd.mp3`   | Ambience, Large Crowd, A.wav, InspectorJ (www.jshaw.co.uk)         | https://freesound.org/people/InspectorJ/sounds/403180/   | CC BY 4.0 | Simball adjusts the crowd volume and crossfades the loop.                                                                    |
| `public/assets/audio/cheer.mp3`   | Crowd Cheer, FoolBoyMedia                                          | https://freesound.org/people/FoolBoyMedia/sounds/397434/ | CC0 1.0   | Simball fades short clips in and out during plays.                                                                           |
| `public/assets/audio/aww.mp3`     | awww 01.wav, tim.kahn                                              | https://freesound.org/people/tim.kahn/sounds/336998/     | CC BY 4.0 | Trimmed, faded, normalized, resampled and slowed for incomplete passes.                                                      |
| `public/assets/audio/boo.mp3`     | Booing Crowd, NeoSpica                                             | https://freesound.org/people/NeoSpica/sounds/504621/     | CC0 1.0   | Simball fades short clips in and out during plays.                                                                           |
| `public/assets/audio/grunt.mp3`   | GruntM.ogg, egomassive; derived from Male Grunts by That Sound Guy | https://freesound.org/people/egomassive/sounds/536751/   | CC0 1.0   | Simball varies playback speed for exertion and contact sounds.                                                               |

Licenses: [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/), [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).

Downloaded December 20, 2026. The licenses above come from the source pages.

Simball generates the field texture, stadium, football equipment and jersey graphics. Reference images guided the design. Simball uses no assets from Madden.

Simball estimates player routes and contact from play-by-play data. The grunt accompanies tackles.

[Impact Sounds 1.0](https://kenney.nl/assets/impact-sounds) by Kenney, CC0 1.0, supplies step, snap, pad, hit and ground respectively from footstep_grass, impactGeneric_light, impactPunch_medium, impactPunch_heavy and impactSoft_heavy (variant 000). The [archive mirror](https://github.com/mge372585-png/kenney-audio-packs) includes Kenney’s license. These OGG clips were converted to 32 kHz MP3 at 80 kbps.

## Audio encoding

The four original crowd and grunt recordings come from Freesound's high-quality MP3 previews. After downmixing to mono and resampling to 22,050 Hz, FFmpeg's two-pass `loudnorm` targeted −18 LUFS integrated loudness, −2 dBTP true peak and a 9 LU loudness range. The final 32 kbps MP3s measure between −18.50 and −18.27 LUFS, with true peaks below −2 dBTP.

Reencoding and stripping metadata reduced the total size from 2,910,134 to 522,208 bytes (82.1% smaller). The clips kept their original lengths, though MP3 encoder padding can affect the reported durations.
