# Connect the Balls

A free-form line puzzle built with Phaser 3. Drag a smooth line from each ball to its matching ball without crossing other lines or touching other balls.

## Features
- Portrait layout on phones, landscape on desktop
- Procedurally generated, always-solvable levels
- Sound effects with a volume bar
- Win celebration with particles
- Colorblind mode (each pair gets its own shape)
- Saved progress in the browser
- Poki SDK hooks (gameplay start/stop and ad breaks)

## Project layout
- `src/game.js` - all game code
- `build.js` - bundles Phaser and the game into one HTML file
- `dist/index.html` - the built game, ready to upload to portals

## Setup
```bash
npm install
npm run build
```
Then open `dist/index.html` in a browser.

## Publishing
Upload `dist/index.html` (or a zip containing it) to:
- Poki for Developers
- CrazyGames
- itch.io (set the project type to HTML and choose "Embed in page" or "Open in new window")

The build is a single file of about 1.2 MB, under Poki's 8 MB limit.
