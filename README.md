<p align="center">
  <img src="https://github.com/user-attachments/assets/2e8ff0fd-44f2-4baf-9c9e-682726fc4cd8" alt="RPS.CAM" width="50%" />
</p>
<div align="center">
   
# rps.cam

</div>

Rock Paper Scissors in the browser, played with your hand and a webcam. Show a sign to the camera, lock it in, and play against the computer. First to 3 round wins takes the match.

Everything runs locally in your browser. No video is uploaded or stored.

**Play:** https://mabdullahamjad.github.io/rps.cam/

<!-- Add a screenshot: ![rps.cam screenshot](assets/screenshot.png) -->

## How to play

1. Allow camera access when the browser asks.
2. Show a sign to the camera and check the **Detected** label:
   - Rock: closed fist
   - Paper: open palm
   - Scissors: two fingers up
3. Press **Space** (or click **Lock in**) to confirm.
4. The CPU reveals its move and the round result appears.
5. Press **Space** again for the next round.

A plain background and good lighting give the best detection.

## Controls

| Input | Action |
|---|---|
| Space | Lock in, next round, or play again |
| Lock in button | Same as Space |
| Smart CPU checkbox | The CPU guesses your most common move from earlier rounds and tries to beat it |
| Debug checkbox | Shows FPS, raw and resolved detection, confidence, and the hand outline |

## How detection works

Hand tracking uses [MediaPipe Gesture Recognizer](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer). When the model isn't confident, the game falls back to checking finger angles from the hand landmarks, which also works from the back of the hand. A sign has to stay the same for 5 frames in a row before it counts, so the label doesn't flicker.

## Run locally

The camera only works over `http://localhost` or `https`, so open the folder with a local server instead of double-clicking `index.html`:

```bash
python -m http.server 8000
```

Then open http://localhost:8000.

## Project structure

```
rps.cam/
├── index.html
├── style.css
├── script.js
└── assets/
    ├── rock.png
    ├── paper.png
    ├── scissors.png
    ├── mystery.png
    └── favicon.png
```

The images are 500 x 500 px transparent PNGs, except the favicon (64 x 64). To use your own art, replace the files and keep the same names. If `mystery.png` is missing, the CPU card falls back to a plain question mark.

## Deploying

The site is hosted with GitHub Pages: **Settings > Pages > Deploy from a branch > main / (root)**.

## Built with

- HTML, CSS, and JavaScript (ES modules), no frameworks
- [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision) 0.10.14, loaded from jsDelivr
