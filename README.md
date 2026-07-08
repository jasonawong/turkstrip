# Wong Turks & Caicos 2026 Trip Site

Static, GitHub Pages-ready trip hub built from the trip PDF and Sapphire Sunsets welcome packet.

## Publish

Upload this folder to a GitHub repository, then enable GitHub Pages for the repository root.

## Password

The password is not stored in this repository. The trip content is encrypted in `encrypted-trip.js` and decrypts in the browser after the password is entered. Because GitHub Pages is static hosting, there is no server login system; use a strong password and avoid publishing the original PDFs in the repository.

## Re-encrypt Content

Keep the private JSON out of git, then run:

```bash
node scripts/encrypt-payload.mjs --in trip-data.private.json --out encrypted-trip.js --password "new-strong-password"
```

To change only the password, run:

```bash
node scripts/rotate-password.mjs --in encrypted-trip.js --out encrypted-trip.js --old "current-password" --new "new-strong-password"
```
