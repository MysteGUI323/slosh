# Slosh

A water sort puzzle for Android and the browser. It is a sibling of Grout: Grout is a tiled wall at night, and Slosh is the tiled pool by day. No ads, purchases, tracking or internet access.

<img src="docs/level.jpg" alt="Level 62: thirteen bottles standing on pool tiles, with a lane rope showing the colors sorted so far" width="270">

## How to play

Tap a bottle, then tap where to pour it. Water only goes onto its own color or into an empty bottle. Sort every color into its own bottle to finish the level.

- **Undo** as many pours as you like.
- **Hint** shows a pour that leads to a solution. If there isn't one any more, it tells you how many pours to undo.
- **Bottle** adds one empty bottle per level.
- Finish levels without any of these, and without starting over, to build a **clean** streak.
- **Symbols on colors**, in the menu, helps if some colors look alike.

Levels go on forever, from 2 colors up to 12. Each one is checked by a solver, so it can always be finished without the extra bottle.

## The look

Slosh and Grout share white ink lines, hard shadows, halftone dots, Bangers and Patrick Hand lettering, tilted caption boxes and flat paint. What belongs to Slosh:

- **Place:** a swimming pool in daylight, with a net of sunlight on the water.
- **Color:** pool aqua, deep teal, lifeguard red, foam white and buoy yellow. The colors are named at the top of `www/game.js` and `www/index.html`.
- **Shape:** rounded edges, splats and drops, where Grout has sharp corners, spiky bursts and shards.
- **Lane rope:** one float per color, painted as you sort them.
- **The flood:** the pool rises over a finished level and drains to show the next one.

## Install on a phone

Download `Slosh.apk` from the [latest release](https://github.com/MysteGUI323/slosh/releases/latest) on an Android 8 or newer phone and open it. Android will ask you to allow installs from your browser or file app the first time.

## Play in a browser

Open `www/index.html`.

## Build the Android app

You need Node.js, a JDK, and the Android SDK with build-tools and a platform installed.

```
node build.mjs
```

This writes `Slosh.apk`, for Android 8 or newer. The first build creates `android/slosh.keystore`. Keep that file: Android only installs an update over the old app if both were signed with the same key.

## Test the rules

```
node --test test/core.test.js
```

## Where things are

- `www/core.js`: the rules, levels and solver
- `www/game.js`: drawing, touch and saving
- `www/sound.js`: sound effects, made in code
- `android/`: the Android app around it
- `tools/icon.mjs`: draws the icon

The announcer, music and fonts are other people's work. See [CREDITS.md](CREDITS.md) for authors and licenses.
