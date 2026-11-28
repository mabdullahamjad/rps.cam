# Deploying RPS.CAM to GitHub Pages

## Prerequisites
- A free [GitHub](https://github.com) account
- [Git](https://git-scm.com/downloads) installed on your machine

---

## Step 1 — Create a GitHub repository

1. Go to **https://github.com/new**
2. Set **Repository name** to `rps.cam` (or any name you like)
3. Set visibility to **Public** *(required for free GitHub Pages)*
4. Leave "Initialize this repository" **unchecked**
5. Click **Create repository**

---

## Step 2 — Push the files

Open a terminal inside the `rps.cam-web` folder and run:

```bash
git init
git add .
git commit -m "Initial release"
git branch -M main
git remote add origin https://github.com/<your-username>/rps.cam.git
git push -u origin main
```

Replace `<your-username>` with your actual GitHub username.

---

## Step 3 — Enable GitHub Pages

1. In your repository, click **Settings** (top tab)
2. In the left sidebar click **Pages**
3. Under **Build and deployment**:
   - **Source** → `Deploy from a branch`
   - **Branch** → `main` / `/ (root)`
4. Click **Save**

GitHub will show a banner like:  
`Your site is live at https://<your-username>.github.io/rps.cam/`

It usually goes live within **1–2 minutes**.

---

## Step 4 — Play

Open `https://<your-username>.github.io/rps.cam/` in any modern browser.

- Allow camera access when prompted
- Show a hand gesture, press **SPACE**, play!

> **Why HTTPS matters:** Webcam access (`getUserMedia`) is only allowed on secure origins.  
> GitHub Pages always serves over HTTPS, so this works automatically.

---

## Updating the game

```bash
# Edit files locally, then:
git add .
git commit -m "Update"
git push
```

GitHub Pages redeploys automatically within ~1 minute.

---

## Replacing assets

Drop your own images into `assets/` using the exact filenames, then push again:

| File | Size | Background |
|---|---|---|
| `rock.png` | 500 × 500 px | Transparent |
| `paper.png` | 500 × 500 px | Transparent |
| `scissors.png` | 500 × 500 px | Transparent |
| `mystery.png` | 500 × 500 px | Transparent |
| `bg.jpg` | 1920 × 1080 px | Solid (dark) |
