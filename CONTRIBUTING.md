# Contributing

Thanks for considering a contribution.

## Development

```bash
npm run setup
npm run dev
```

Open `http://127.0.0.1:5177/`.

## Before Submitting

```bash
npm run build
```

Please keep changes focused and avoid committing:

- Uploaded map images that are not explicitly licensed for redistribution.
- Generated coordinate exports containing private project data.
- Local virtual environments, model caches, or build outputs.
- Internal network addresses or absolute local machine paths.

## Code Style

- Frontend code lives in `frontend/src`.
- Backend code lives in `backend/app.py`.
- Keep the app local-first; uploaded images should only be sent to the local Flask API.
