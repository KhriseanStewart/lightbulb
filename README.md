# LightBlub

[![Build](https://github.com/KhriseanStewart/lightbulb/actions/workflows/check.yml/badge.svg)](https://github.com/KhriseanStewart/lightbulb/actions/workflows/check.yml)
[![Latest release](https://img.shields.io/github/v/release/KhriseanStewart/lightbulb)](https://github.com/KhriseanStewart/lightbulb/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Browse, request and watch movies and shows on your own server.** LightBlub connects your media folders to Sonarr, Radarr and qBittorrent. Each person gets a watchlist, recommendations and playback history.

[Install](#install-it-on-a-server) · [Releases](https://github.com/KhriseanStewart/lightbulb/releases) · [Discussions](https://github.com/KhriseanStewart/lightbulb/discussions) · [Contribute](CONTRIBUTING.md) · [Security](SECURITY.md)

![The home page](docs/screenshots/home.jpg)

| Requests | On a phone |
| --- | --- |
| ![The requests page](docs/screenshots/requests.jpg) | ![A show's page on a phone](docs/screenshots/phone.jpg) |

## What it does

- **Browse and search** movies and shows by title, person, genre, year and rating.
- **See what you own.** Point it at your media folders and it recognizes the files, then keeps watching for new ones.
- **Watch** in the browser, with subtitles, resume and next episode. Files your browser can’t play are converted as you watch.
- **Request** a movie, or just the seasons you want. Approved requests go to Radarr or Sonarr, and you can follow the download.
- **Review** anything with stars and a few words.
- **Share it safely.** Everyone signs in, and each person has a role.

| Role | Can do |
| --- | --- |
| Member | Browse, watch, request, review |
| Moderator | Also view all requests and remove reviews. Like members, they need admin approval for downloads |
| Admin | Approve or decline requests and manage people, media folders and connections. Admin requests are approved automatically |

There are no TV apps. If you need those, Jellyfin is included as an optional extra and can use the same folders.

## Install it on a server

You need a computer with [Docker](https://docs.docker.com/engine/install/) and about 3 GB free for the apps, plus space for your media.

**1. Get the code and make the folders**

```bash
git clone https://github.com/KhriseanStewart/lightbulb.git
cd lightbulb
cp .env.example .env
mkdir -p media/media/movies media/media/tv media/torrents
```

To keep media somewhere else, set `DATA_DIR` in `.env` and make the same folders there. Run `id` and put your numbers in `PUID` and `PGID`.

**2. Start everything**

```bash
docker compose up -d --build
```

| App | Address | What it is for |
| --- | --- | --- |
| LightBlub | `http://your-server:3000` | The app everyone uses |
| Radarr | `http://localhost:7878` | Finds and downloads movies |
| Sonarr | `http://localhost:8989` | Finds and downloads shows |
| Prowlarr | `http://localhost:9696` | Holds your indexers |
| qBittorrent | `http://localhost:8080` | Downloads |

The last four only open on the server itself. To reach them from your own computer, either set `BIND_ADDRESS=0.0.0.0` in `.env` on a home network you trust, or use a tunnel:

```bash
ssh -L 7878:localhost:7878 -L 8989:localhost:8989 -L 9696:localhost:9696 -L 8080:localhost:8080 you@your-server
```

**3. Create your admin account**

Open LightBlub straight away and pick a username and password. The first person to open a new server becomes its admin.

**4. Set up the download apps**

1. **qBittorrent**: run `docker compose logs qbittorrent` to see the temporary password. Sign in, set your own, and set the save folder to `/data/torrents`.
2. **Radarr**: under Settings, Media Management, add the root folder `/data/media/movies`. Under Settings, Download Clients, add qBittorrent with host `qbittorrent` and port `8080`.
3. **Sonarr**: the same, with the root folder `/data/media/tv`.
4. **Prowlarr**: add your indexers. Under Settings, Apps, add Radarr (`http://radarr:7878`) and Sonarr (`http://sonarr:8989`), with `http://prowlarr:9696` as the Prowlarr server.

Only download things you have the right to.

**5. Connect LightBlub**

1. In LightBlub, open the circle at the top right, then Dashboard. The to-do list there shows what is left.
2. **Connections**: add Radarr and Sonarr. The addresses are filled in. Each API key is in that app under Settings, General.
3. **Media folders**: add `/data/media/movies` and `/data/media/tv`.
4. **People**: add everyone else.

**To watch with Jellyfin**, also run `docker compose --profile jellyfin up -d` and open `http://your-server:8096`. Its libraries are in `/data/media`.

## Already running Sonarr and Radarr?

Start only LightBlub, then add their addresses under Connections:

```bash
docker compose up -d --build lightblub
```

Use an address the container can reach, such as `http://192.168.1.10:7878`. `localhost` would mean the container itself. Set `DATA_DIR` to the folder that holds your media; LightBlub sees it as `/data`, read only.

## Opening it to the internet

Put it behind a reverse proxy with HTTPS, so passwords are not sent in the clear. With [Caddy](https://caddyserver.com) this is the whole configuration:

```
watch.example.com {
    reverse_proxy localhost:3000
}
```

Create your admin account before you do this. Keep the other apps private.

## Addresses

Every page has its own address, so you can bookmark it, share it or open it in a new tab. All of them except the sign-in page need an account.

| Address | Who can open it |
| --- | --- |
| `/home`, `/movies`, `/shows`, `/my-list`, `/search?q=alien`, `/library` | Everyone with an account |
| `/movies/603-the-matrix`, `/shows/1396-breaking-bad` | Everyone with an account |
| `/watch/movies/603-the-matrix`, `/watch/shows/1396-breaking-bad/s1e1` | Everyone with an account, for titles in the library |
| `/requests`, `/profile`, `/preferences` | Everyone with an account |
| `/admin`, `/admin/folders`, `/admin/connections`, `/admin/people` | Admins. Others see "Page not found" |

## How videos are played

It works like Jellyfin and picks the lightest way that will work:

1. **As it is.** The browser gets the file itself. This is usually MP4 with H.264.
2. **Repackaged.** The picture is untouched, only the wrapper and sound change. This is usual for MKV files in browsers that know the format inside.
3. **Converted.** The server makes a version every browser can play. This is the heavy one, and it also happens when someone picks a lower quality.

Converting 1080p in software needs a fairly strong processor, so without a graphics chip it is limited to 720p. LightBlub uses an AMD or Intel graphics chip through VAAPI when it finds a working one at `/dev/dri/renderD128`. `VAAPI_DEVICE` points it at another. The Docker image does not include the graphics drivers, so there it converts in software. Outside Docker, install `ffmpeg` and your chip's VAAPI driver.

While someone watches, the prepared part of the video sits in the data folder. It is deleted when they stop, so keep some space free: up to the size of the video for each person. Subtitles made of pictures, as on Blu-ray and DVD, are not supported, and sound is always stereo when repackaged or converted.

## Looking after it

| Task | Command |
| --- | --- |
| Update | `git pull && docker compose pull --ignore-buildable && docker compose up -d --build` |
| See the logs | `docker compose logs -f lightblub` |
| Reset a password | `docker compose exec lightblub node scripts/reset-password.mjs <username>` |
| Back up | `docker compose stop lightblub && docker compose cp lightblub:/app/data ./backup && docker compose start lightblub` |
| Stop everything | `docker compose down` |

The backup holds password hashes and your Radarr and Sonarr keys, so keep it private. `docker compose down -v` also deletes all accounts and settings.

## How files are recognized

Names follow Jellyfin's rules. `Alien (1979)/Alien (1979).mkv` and `Breaking Bad (2008)/Season 01/Breaking Bad S01E02.mkv` are ideal, and release names such as `Alien.1979.1080p.BluRay.mkv` work too. An id such as `[tmdbid-348]` in the name settles any doubt.

- New and deleted files are usually noticed within seconds. Files still being copied wait until they have been quiet for 10 seconds. Everything is also checked every 15 minutes, because network drives do not report changes.
- If a drive is unplugged, its titles stay and the Media folders page says so.
- Files that match nothing are listed there too, so you can say what they are.

Media files are only read, never changed.

## Settings

Everything in `.env` is optional. See [.env.example](.env.example). Titles and artwork come from TMDB, using a key that ships with the app. You can [use your own](docs/tmdb-key.md).

## Work on the code

You need Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Changes appear as you save. Accounts and settings go in `data/`, which Git ignores.

| Where | What |
| --- | --- |
| `app/` | Pages and components (Next.js, Tailwind, shadcn/ui) |
| `app/api/` | The API. Each route names the role it needs |
| `lib/auth.ts` | Accounts, sessions and permission checks |
| `lib/arr.ts`, `lib/requests.ts` | Radarr and Sonarr, requests and reviews |
| `lib/library.ts`, `lib/media-names.ts` | Finding and recognizing files |
| `lib/catalog.ts` | Titles and search from TMDB |
| `lib/db.ts` | The SQLite database |

## Next

- Play files in the app
- Notifications when a request is ready

## Credit

<img src="public/tmdb.svg" alt="TMDB" width="123">

This product uses the TMDB API but is not endorsed or certified by TMDB.

## License and credits

LightBlub's original code is licensed under the [MIT License](LICENSE). Third-party software, media, metadata, trademarks and artwork retain their respective rights and licenses.

This product uses the TMDB API but is not endorsed or certified by TMDB. See the [TMDB terms](https://www.themoviedb.org/api-terms-of-use) before deploying your instance.
