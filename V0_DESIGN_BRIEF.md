# Design brief for v0 (UI design for SoCloudyBro)

SoCloudyBro is a chat app built as plain HTML, CSS and JavaScript. There is no React, no Next.js and no build step. Markup is in `SoCloudyBro.html`, styles in `css/`, scripts in `js/`. Your job is the look and layout. Claude ports it into the real app.

## Give us
- A design as a v0 preview or static HTML/CSS (not React components) for the screen asked for.
- Desktop (1280 wide) and phone (390 wide) layouts, dark and light.
- Short, plain English text. The app is translated into many languages, so leave room: German and Russian run long, Arabic and Urdu flip right to left.

## Use our look
- Colours (CSS variables): `--accent:#5A52D5`, `--bg:#12161a`, `--surface:#1e252b`, `--surface2`, `--border2`, `--muted`, `--danger:#d13438`.
- Card radius `--r-card:8px`, shadow `--shadow-lg`.
- Polished and calm. No ads, no money features (no payments, tips, subscriptions or premium tiers), ever.

## Hard rules for anything that reaches the code
- No inline `onclick="..."` strings. Buttons use `data-act="name"` or `.onclick =` from JavaScript.
- Dialogs open with `openModal` / `closeModal` (focus trap, Escape, focus restore). One dialog per action.
- Anything that shows user text must escape it (`esc()`). Never trust names, bios or messages.
- Tap targets at least 36px on touch. No sideways scroll at 390px.
- No new network hosts without asking (the CSP blocks unknown ones).

## How work moves
1. Open your changes as a pull request from a branch named `v0/<topic>` into `scb/main`. Never push to `scb/main`.
2. Add the `hold` label. Claude ports the design into the plain-HTML app, adds tests and pushes to the same branch.
3. The owner reviews the Vercel preview and merges by hand.
