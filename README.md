# Stitch the Sky

A gravity sandbox on a velvet cloth. Planets are yarn, suns are pompoms, and every orbit embroiders itself in thread and plucks a music-box note each time it comes around.

**[Play with it](https://quentin-drucker.github.io/stitch-the-sky/)**

![A pink yarn planet about to be flung past a pompom sun, with its path drawn in chalk](public/preview.jpg)

## Things to try

- **Click** the cloth: whatever you picked finds its own orbit.
- **Drag back and let go** to fling it. The chalk line shows where it will go.
- **Press and hold** to wind it up to four times heavier.
- **Grab** anything to move or throw it. Drop it on the ribbon to put it away.
- **Right-drag** (or two fingers) to look around, scroll or pinch to zoom.
- Overfeed a sun and see what happens to the cloth.

If every ball flies off, the cloth starts over by itself. **Reset** does the same whenever you like, and can be undone.

Keyboard: `1` to `8` pick a tool, `Space` pauses, `R` resets, arrows turn the view, `+` and `-` zoom, `Esc` cancels. Pressing a selected tool again drops one into orbit.

## How it works

- [`src/physics.js`](src/physics.js): Newtonian gravity in a plane, leapfrog integration, merging that conserves momentum. No rendering, so it runs in Node.
- [`src/patterns.js`](src/patterns.js): the ready-made arrangements. Tests check that each keeps all its bodies for three minutes.
- [`src/shaders.js`](src/shaders.js): the velvet. Its height formula also exists in `World.height()`; change both together.
- [`src/models.js`](src/models.js): every model, built from code. The tray pictures are photographs of them.
- [`src/post.js`](src/post.js), [`src/audio.js`](src/audio.js): glow and film curve; all sound is synthesized.

## Run it locally

Needs Node.js 22 or later.

```sh
npm install
npm run dev
npm test
```
