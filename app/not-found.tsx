import Link from "next/link";

export default function NotFound() {
  return (
    <main className="failure">
      <h1>Page not found</h1>
      <p>This page doesn’t exist, or your account can’t open it.</p>
      <Link className="button primary" href="/">Go to the start page</Link>
    </main>
  );
}
