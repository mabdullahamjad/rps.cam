# RPS.CAM 🎮

A 90s arcade-style **Rock Paper Scissors** game that reads your hand gesture live from the webcam — no installs, no servers, no uploads. Everything runs in the browser.

**Play it:** `https://<your-username>.github.io/rps.cam/`

---

## How it works

| Layer | What it does |
|---|---|
| **MediaPipe Tasks Vision** | Detects hand landmarks + gesture category from live webcam frames |
| **Landmark geometry** | Fallback classifier using MCP→PIP→TIP finger angles — works palm **and** back-of-hand |
| **5-frame smoothing** | Prevents flicker; a gesture must hold stable for 5 consecutive frames before registering |

## Controls

| Input | Action |
|---|---|
| **SPACE** | Lock in gesture / next round / play again |
| **LOCK IN** button | Same as SPACE |
| **DEBUG** toggle | Shows FPS, raw label, resolved gesture, confidence, and hand skeleton |

## Gestures

| Gesture | Show |
|---|---|
| ✊ Rock | Closed fist |
| ✋ Paper | Open flat palm |
| ✌️ Scissors | Two fingers up (victory) |

## File structure

```
rps.cam/
├── index.html      ← Game markup
├── style.css       ← Arcade stylesheet (flat colors, no gradients)
├── script.js       ← Vision engine + game logic
└── assets/
    ├── rock.png       ← 500×500 px, transparent PNG
    ├── paper.png      ← 500×500 px, transparent PNG
    ├── scissors.png   ← 500×500 px, transparent PNG
    ├── mystery.png    ← 500×500 px, transparent PNG  (CPU hidden card)
    └── bg.jpg         ← 1920×1080 px, solid background
```

## Replace assets

Drop your own images into `assets/` with the exact filenames above. PNG sprites should have a **transparent background**. The game falls back to emoji if any image fails to load.

## Run locally

```bash
# Python 3
python -m http.server 8000
# then open http://localhost:8000
```

> Must be served over HTTP (not `file://`) so the browser allows webcam access.

## GitHub Pages deployment

See [DEPLOY.md](DEPLOY.md) for step-by-step instructions.

---

## Tech

- Vanilla HTML / CSS / JavaScript (ES modules) — zero frameworks
- [MediaPipe Tasks Vision 0.10.14](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer) via jsDelivr CDN
- [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) from Google Fonts
