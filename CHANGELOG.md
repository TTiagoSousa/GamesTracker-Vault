# Changelog

All notable changes are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[semantic versioning](https://semver.org/). The same notes, in English, Portuguese and
Spanish, are in [`releases/`](./releases) and in the app under Admin → Versions.

## [Unreleased]

## [1.0.0] - 2026-12-29

The first release.

### Added

- **Library**: a shelf per person with statuses (playing, paused, to play, finished, 100%
  and dropped), hours, start and end dates, rating, notes and the platform you played on.
- **Search** across the whole IGDB catalogue with filters, and a page for every game with
  artwork, screenshots, videos and average time to beat.
- **Home**: a spotlight on what you are playing, shelves on their own surfaces and a random
  pick.
- **Stats**: hours, games per status, genre, year and platform, ratings, and your activity
  (finished, started, added) by month or by year.
- **Prices**: the best price now and where, the other shops and the lowest ever, plus
  alerts when a followed game goes on sale or below a target price. From IsThereAnyDeal
  (free key) or CheapShark (no key).
- **Assistant** (optional): recommendations from your shelf, with each person's own
  Anthropic key and the chat history kept.
- **Android app** connected to your server: updates itself, warns when its version no
  longer matches the server's, and shows price alerts as phone notifications. A build for
  F-Droid without self-update.
- **Self-hosting**: a Docker image for amd64 and arm64 with a compose file and a
  one-command install script, or a Proxmox container; updates from the app.
- **Backups** on a schedule, a **REST API** with personal tokens, several users, and
  English, Portuguese and Spanish.

[Unreleased]: https://github.com/TTiagoSousa/GamesTracker-Vault-Selfhost/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/TTiagoSousa/GamesTracker-Vault-Selfhost/releases/tag/v1.0.0
