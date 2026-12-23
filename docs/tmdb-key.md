# How the TMDb key works

Movie titles, descriptions, and dates come from [TMDb](https://www.themoviedb.org). TMDb requires a key. We ship one shared key inside the app, so users never have to get their own.

## Which key gets used

1. `TMDB_READ_ACCESS_TOKEN` from `.env`, if the user set one.
2. Otherwise, the shared key in `lib/tmdb-token.ts`.
3. If both are empty, the app shows an error instead of titles.

A bad key shows an error. The app does not silently try the next one.

## Adding or changing the shared key

1. Sign in to TMDb and open [API settings](https://www.themoviedb.org/settings/api).
2. Copy the **API Read Access Token** (the long one, not the short "API Key").
3. Paste it between the quotes of `BUNDLED_TMDB_TOKEN` in `lib/tmdb-token.ts`.
4. Rebuild and release the app.

Existing installs keep the old key until they update. If you revoke it, their movie catalog stops working until they update or set their own key.

## The shared key is not a secret

The app calls TMDb from its server, so the key is not sent to the browser. But anyone who has the app's files can read it. That is the trade-off of this approach.

- Use a TMDb account made for this project, not a personal one.
- Only ship the TMDb **read** token this way. Never ship passwords, Jellyfin keys, or Radarr/Sonarr keys. Those belong to each user.
- Do not use Seerr's key. It is registered to their project.
- Someone could misuse the key and get it limited or blocked. If that happens, replace it, or move the key to a small server we run.

## Before releasing

- TMDb's free key is for non-commercial use. Get a commercial agreement with TMDb before charging money. Check their [current terms](https://www.themoviedb.org/api-terms-of-use).
- Keep the TMDb credit in the page footer.
