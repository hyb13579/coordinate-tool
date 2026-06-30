# Publishing to GitHub

This project is prepared for the GitHub repository:

```text
git@github.com:hyb13579/metro-coordinate-tool.git
```

## 1. Review Files

Before the first push, review:

```bash
git status --short
git check-ignore -v node_modules .venv dist .env 2>/dev/null || true
```

The repository should not include local dependency folders, build outputs, private map images, generated business data, `.env` files, or model caches.

## 2. Create the GitHub Repository

Create an empty repository named `metro-coordinate-tool` under `hyb13579`.

You can do this from the GitHub website, or with GitHub CLI:

```bash
gh repo create hyb13579/metro-coordinate-tool --private --source=. --remote=origin
```

Change `--private` to `--public` if you want it public.

## 3. First Commit and Push

```bash
git init
git branch -M main
git add .
git commit -m "Initial commit"
git remote add origin git@github.com:hyb13579/metro-coordinate-tool.git
git push -u origin main
```

If `origin` already exists:

```bash
git remote set-url origin git@github.com:hyb13579/metro-coordinate-tool.git
git push -u origin main
```

## 4. Verify After Push

Check the GitHub page and confirm these folders are not present:

- `.venv/`
- `node_modules/`
- `dist/`
- `.paddlex/`
- Local OCR model caches
- Private input images or generated coordinate exports

## 5. Local Validation

```bash
npm run build
python3 -m py_compile backend/app.py
```
