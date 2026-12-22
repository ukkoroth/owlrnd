# owlrnd mobile app

CBSE practice, chapter by chapter, for iPhone and Android (Expo). It talks to the website's server through
`/api/app/v1` (`src/server/appApi.ts`); questions, marking and progress all live there. See `docs/plan-mobile-app.md`.

## Try it on a phone

The phone and the computer must be on the same Wi-Fi. Install **Expo Go** on the phone.

1. In the repo root: `docker compose up -d`, `npm run db:migrate`, `npm run dev`
2. In `mobile/`: `npm install`, then `npm start`, and scan the QR code.

Codes arrive in the local test inbox, http://localhost:8025, not in a real mailbox.

The app finds the computer by itself. To use another server, set `EXPO_PUBLIC_API_URL`. Built apps use
`https://owlrnd.com`.

`npm run web` opens the same app in a browser (development only: the live server refuses other websites).
