# Contributing to LightBlub

Use Discussions for setup questions and proposals. For reproducible bugs, open an issue with the affected version and steps. Report security issues privately through [Security](SECURITY.md).

## Run locally

Use Node.js 22.13 or newer. Fork the repository, create a topic branch, then run

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open http://127.0.0.1:3000 and create a local admin. Use a separate test library. Connecting production download services can trigger real downloads.

## Before opening a pull request

Run `npm run typecheck` and `npm run build`. Include the steps you tested and screenshots for visible changes. Keep credentials, local databases, media and logs containing personal information out of the diff. Contributions use the [MIT license](LICENSE).

The maintainer merges changes to main after the build check passes. Contributors can submit pull requests from forks.

## Maintainer releases

Update package.json and package-lock.json to the same semantic version. Add release notes under `docs/releases/vX.Y.Z.md` or let GitHub generate them. Merge the pull request and wait for Check to pass on main. Create and push a matching version tag from that commit. The Release workflow verifies the version and main history before publishing. Version tags cannot be moved or deleted.
