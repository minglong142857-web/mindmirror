# Security and privacy notes

MindMirror is currently a local-first MVP. It does not yet provide login, transport authentication, or database encryption. Run previews only on loopback addresses and keep SQLite exports in controlled locations.

High-sensitivity evidence is excluded from model context by default, but low- and medium-sensitivity text may be sent to whichever model provider is configured. Never commit real personal data, API keys, `.env`, SQLite databases, or `evals/results/` reports.

When opening a public issue or pull request, use synthetic examples rather than personal evidence.
