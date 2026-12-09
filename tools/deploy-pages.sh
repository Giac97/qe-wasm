#!/usr/bin/env bash
# Publish the web app to GitHub Pages: build web/dist and force-push it as the single commit of a `gh-pages` branch.
# The wasm programs cannot be built on GitHub's runners (they need the flang-wasm container and a QE checkout),
# so the site is built here, from what `make pw` and `make pseudos` left in web/public.
#
#   tools/deploy-pages.sh              # build, check, push to origin/gh-pages
#   tools/deploy-pages.sh --dry-run    # build and check only; the site is in web/dist
#   REMOTE=upstream BRANCH=gh-pages SOURCE_URL=https://github.com/me/repo SITE_URL=https://me.github.io/repo/ tools/deploy-pages.sh
#
# Then, once, on GitHub: Settings → Pages → Build and deployment → "Deploy from a branch", gh-pages, / (root).
# The app uses relative URLs and #hash routes, so it works under https://<user>.github.io/<repo>/ without a base path.
set -euo pipefail
cd "$(dirname "$0")/.."
REMOTE=${REMOTE:-origin}
BRANCH=${BRANCH:-gh-pages}
DRY=0; [[ "${1:-}" == "--dry-run" ]] && DRY=1

die() { echo "deploy-pages: $*" >&2; exit 1; }

[[ -f web/public/qe/pw.wasm ]] || die "web/public/qe/pw.wasm is missing: run 'make pw' first"
[[ -f web/public/pseudo-library/index.json ]] || die "the SSSP mirror is missing (the Pseudo Finder would fail): run 'make pseudos' first"
[[ -d web/node_modules ]] || (cd web && npm install)

# GPL: the deployed app links to its source. Default: the GitHub repository behind $REMOTE.
if [[ -z "${SOURCE_URL:-}" ]]; then
  url=$(git remote get-url "$REMOTE" 2>/dev/null || true)
  [[ -n "$url" ]] || die "no git remote '$REMOTE': add one (git remote add $REMOTE <url>) or set SOURCE_URL"
  SOURCE_URL=$(sed -E 's#^git@([^:]+):#https://\1/#; s#\.git$##' <<<"$url")
fi
# the site's own address, for link previews (og:image must be absolute): https://<owner>.github.io/<repo>/
if [[ -z "${SITE_URL:-}" && "$SOURCE_URL" =~ ^https://github\.com/([^/]+)/([^/]+)$ ]]; then
  owner=$(tr '[:upper:]' '[:lower:]' <<<"${BASH_REMATCH[1]}"); repo=${BASH_REMATCH[2]}
  if [[ "$(tr '[:upper:]' '[:lower:]' <<<"$repo")" == "$owner.github.io" ]]; then SITE_URL="https://$owner.github.io/"; else SITE_URL="https://$owner.github.io/$repo/"; fi
fi
echo "source link: $SOURCE_URL"
echo "site URL:    ${SITE_URL:-(unknown: set SITE_URL for link previews)}"

(cd web && rm -rf dist && VITE_SOURCE_URL="$SOURCE_URL" VITE_SITE_URL="${SITE_URL:-}" npx vite build)
touch web/dist/.nojekyll   # serve every file as is (no Jekyll processing)

# GitHub limits: 100 MB per file, 1 GB per site
big=$(find web/dist -type f -size +95M)
[[ -z "$big" ]] || die "files over GitHub's 100 MB limit: $big"
kb=$(du -sk web/dist | cut -f1)
(( kb < 1000000 )) || die "site is $((kb / 1024)) MB, over GitHub Pages' 1 GB limit"
echo "site: $((kb / 1024)) MB in $(find web/dist -type f | wc -l) files"

if (( DRY )); then
  echo "dry run: nothing pushed. Preview with: cd web && npx vite preview"
  exit 0
fi

# one commit, no history: old wasm binaries do not pile up in the repository
src=$(git rev-parse --short HEAD 2>/dev/null || echo unknown)
dirty=$(git status --porcelain 2>/dev/null | head -1)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -a web/dist/. "$tmp/"
git -C "$tmp" init -q -b "$BRANCH"
git -C "$tmp" add -A
git -C "$tmp" -c user.name="$(git config user.name || echo deploy)" -c user.email="$(git config user.email || echo deploy@localhost)" \
  commit -q -m "Plane-Wave Lab site, built from ${src}${dirty:+ (with uncommitted changes)}"
git -C "$tmp" push -f "$(git remote get-url "$REMOTE")" "$BRANCH:$BRANCH"
echo "pushed to $REMOTE/$BRANCH. First time: Settings → Pages → Deploy from a branch → $BRANCH, / (root)"
