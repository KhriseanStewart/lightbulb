// The app's shared TMDb API Read Access Token. It ships with every install, so
// it is public by design. Import this only from server code.
// See docs/tmdb-key.md.
const BUNDLED_TMDB_TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiIzNDI0MDM0YjhiYTQ2NzA5NjZmYmI0ODUyODIyYWZiMyIsIm5iZiI6MTc5NzkxMjU2Ni4yMzIsInN1YiI6IjZiMjlmN2Y2MGQ2Njk1MjU5Yzc0NWM4NSIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ.Vzi6R8YekNQDz9JCQWCzf8cGJoPLmBWKq7D1yVHxkIs";

/** A user's own token wins; otherwise use the one shipped with the app. */
export function getTmdbToken(): string {
  return process.env.TMDB_READ_ACCESS_TOKEN?.trim() || BUNDLED_TMDB_TOKEN;
}
