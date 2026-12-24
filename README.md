# Stitch the Sky

**[Play with it](https://quentin-drucker.github.io/stitch-the-sky/)** or **[watch the trailer with sound](https://quentin-drucker.github.io/stitch-the-sky/trailer.mp4)** (48 seconds)

<a href="https://quentin-drucker.github.io/stitch-the-sky/trailer.mp4"><img src="docs/trailer.webp" alt="Trailer preview: a small solar system, a planet flung around a sun, a collision, beads streaming past cotton, a collapsing sun and a ring of beads" width="100%"></a>

A gravity sandbox on a velvet cloth. Suns are pompoms, planets are balls of yarn, and everything with weight dents the fabric. Orbits stitch themselves in colored thread as they go, and each lap plucks a note on a music box. It is a toy: there is nothing to win, and it runs in your browser.

Everything here was filmed in the app, and every sound in the trailer is one the app makes.

## Set things in motion

| | |
|---|---|
| ![Two yarn planets and a lace-ringed giant placed around a sun, each starting to orbit](docs/click.webp) | ![A yarn planet pulled back on elastic, with a chalk line bending around the sun, then let go](docs/fling.webp) |
| **Click** the cloth and it finds its own orbit | **Pull back and let go** to fling it along the chalk line |
| ![A yarn planet growing as the pointer is held down](docs/wind.webp) | ![Everything thrown off the cloth as it ripples](docs/shake.webp) |
| **Press and hold** to wind it up to four times heavier | **Shake out** the cloth to start clean, or change your mind and put it all back |

You can also grab anything to move or throw it, and drop it on the ribbon to put it away.

## See what happens

| | |
|---|---|
| ![A ringed giant and a ball of blue yarn collide in a spray of beads](docs/crash.webp) | ![Two suns grow, merge and tear a hole in the cloth, leaving a ring of beads around it](docs/collapse.webp) |
| **Collisions** burst into beads, and the winner winds in the loser's thread | **Overfeed a sun** and it tears right through the cloth |
| ![A stream of colored beads parting around three cotton puffs](docs/cotton.webp) | ![Three yarn planets chasing each other along a figure eight](docs/eight.webp) |
| **Cotton** pushes everything away | **Three planets, one path**: a real solution to the three-body problem |

<img src="docs/halo.webp" alt="Fifteen hundred beads in rings of color circling a brass eyelet" width="100%">

**Bead halo**, one of five ready-made patterns: 1,500 beads circling a hole in the cloth, each one feeling the pull.

## The sewing box

<img src="docs/toybox.webp" alt="Pompom sun, yarn planet, ruffle giant, button moon, pin comet, cotton puff, black eyelet and beads on a pink ribbon" width="100%">

| | |
|---|---|
| **Pompom sun** | Heavy and warm. Lights the cloth and casts the shadows |
| **Yarn planet** | An everyday planet |
| **Ruffle giant** | Big enough to keep moons of its own |
| **Button moon** | Small and light. Try one close to a planet |
| **Pin comet** | Weighs almost nothing. Fling it past a sun |
| **Cotton puff** | Pushes instead of pulls, and stays where you put it |
| **Black eyelet** | A hole in the cloth. Nothing comes back out |
| **Beads** | Hold and sprinkle. They follow every pull |

## Controls

| Do this | To |
|---|---|
| Click, drag back, or hold | Place, fling, or wind bigger |
| Drag from the ribbon | Carry something straight onto the cloth |
| Right-drag, or two fingers | Look around |
| Scroll or pinch | Zoom |
| The tape measure | Slow time down, stop it, or run it up to three times faster |
| `1` to `8` | Pick from the sewing box. Press the selected one again to drop it into orbit |
| `Space`, `R`, `Esc` | Pause, reset, cancel |
| Arrows, `+` and `-` | Turn and zoom |

**Reset** lays the current pattern out again and can be undone. If every ball flies off, the cloth starts over by itself.

## How it works

three.js is the only library. The models, fabrics, glow and sound are all made in code, with no image, model or audio files to load.

- **Gravity** ([`src/physics.js`](src/physics.js)) is Newton's, worked out between every pair of bodies. Merging conserves momentum. The chalk line runs the same simulation ahead of time, so it shows the path the planet will take if nothing else changes.
- **Patterns** ([`src/patterns.js`](src/patterns.js)) are tested to keep every body for at least three minutes.
- **The cloth** ([`src/shaders.js`](src/shaders.js)) is dented by one height formula, used by both the graphics card and `World.height()`. Change both together.
- **The models** ([`src/models.js`](src/models.js)) are built when the page loads. The pictures on the ribbon are photographs of them.
- **Glow and film** are in [`src/post.js`](src/post.js), and **the music box** is in [`src/audio.js`](src/audio.js).

## Run it locally

Needs Node.js 22 or later.

```sh
npm install
npm run dev
npm test
```
