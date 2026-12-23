# Security policy

Security fixes target the latest release. Use [private vulnerability reporting](https://github.com/KhriseanStewart/lightbulb/security/advisories/new) to share the affected version, impact and reproduction steps. Do not post credentials, databases, session cookies or private media in issues.

## Running a server

- Complete first-run setup on a trusted network before exposing the login page.
- Use HTTPS. Keep management interfaces and download clients private.
- Give the player read-only media access. Restrict access to the data directory and backups, which include service credentials.
- The bundled TMDb read token is public. Use your own token for independent access. Never commit personal tokens or edits to local environment files.
