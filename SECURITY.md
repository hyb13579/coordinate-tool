# Security Policy

## Supported Versions

This project is currently maintained as a local-first desktop/browser tool. Use the latest commit on the default branch.

## Reporting a Vulnerability

Please open a private security advisory on GitHub or contact the repository owner before publishing details. Include:

- A clear description of the issue.
- Steps to reproduce.
- The affected operating system and dependency versions.
- Whether the issue can expose uploaded images, OCR output, or generated coordinate files.

## Local-Only Assumption

The backend binds to `127.0.0.1` by default. Do not expose it directly to a public network unless you add authentication, upload limits, and production hardening.
