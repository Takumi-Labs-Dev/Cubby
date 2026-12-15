# Cubby

A cozy pixel-art home for **your own** Roblox accounts. Each account gets its own little cubby. Pick a game, press Play.

![Cubbies](docs/screenshots/cubbies.png)

> **Unofficial.** Cubby is a fan-made personal tool. It is not made by, affiliated with, or endorsed by Roblox Corporation. "Roblox" is their trademark.

## What it does

- A grid of cubbies, one per account, with pixel avatars, groups, colour tags and notes
- Favourite games, plus an optional server ID or private server link
- **Play** starts Roblox as that account. **Open window** opens a normal Roblox window signed in as that account
- Launch history, optional app lock, soft pixel-comfy sound effects

## How it handles your accounts

- You sign in on **Roblox's own login page** inside Cubby. Cubby never asks for, sees or stores your password
- Each account's login lives in its own private Chromium storage on your PC. Cubby never reads or copies the `.ROBLOSECURITY` cookie
- `cubby.json` holds only names, avatars, notes and games. There are no secrets in it
- The only network traffic is to Roblox
- The app lock (a salted scrypt hash) keeps people out of the window. It **does not encrypt** your files, so lock your computer too

## What it deliberately does not do

No cookie or password import, no running several Roblox clients at once, no automation or farming, no session sharing. Using Roblox accounts you don't own, or breaking the Roblox Terms of Use, is on you and is not what this is for.

## Honest status

- Tested with unit tests (`npm test`) and an end-to-end run in real Electron against a **mock** Roblox server. It has **not** been tested against the real Roblox, because the development sandbox cannot reach it.
- Roblox ties sessions to the device they were created on. Signing in inside Cubby is meant to keep that working, but I could not verify that Roblox accepts these sessions for direct launch. If **Play** is refused, use **Open window**.
- Roblox can change its internal endpoints at any time, which may break launching.

## Run it

```
npm install
npm start
npm test
npm run build      # Windows installer and portable exe in dist/
```

Art and sounds are generated: `npm run assets` (Python with Pillow and numpy).

## License

MIT. DotGothic16 is under the SIL Open Font License (see `renderer/assets/fonts`).
