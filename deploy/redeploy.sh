#!/usr/bin/env bash
# Redeploys aanganerp.in on the VPS: backend, website and admin console together.
#
#   bash deploy/redeploy.sh              the newest commit on prod
#   bash deploy/redeploy.sh <commit>     one particular prod commit (this is also how to roll back)
#
# In order: checks the server, downloads the images GitHub Actions built, backs up the database,
# restarts the app, and tests it. Nothing on the site changes until the download and the backup
# have both worked. If the new version does not pass the tests, the previous one is put back.
#
# It touches this app's own containers only, never the other projects on the server, and never
# deletes data. A roll back returns the old code; it does not undo database migrations.
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/var/www/1darjeeling-in}"
SITE="${SITE:-https://aanganerp.in}"
LOCAL="${LOCAL:-http://127.0.0.1:8092}"
IMAGES="ghcr.io/studio-1947/1darjeelingvv1"
NAME="1darjeeling_in"
MIN_FREE_KB=$((3 * 1024 * 1024))

step() { printf '\n==> %s\n' "$*"; }
ok()   { printf '    ok: %s\n' "$*"; }
stop() { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }
dc()   { docker compose -f docker-compose.in.yml "$@"; }

# Starts the containers at version $1. A failed first try can leave half-made containers behind
# that block the second, so those are cleared in between (as deploy-prod.yml does).
start() {
  IMAGE_TAG="$1" dc up -d --remove-orphans --wait --wait-timeout 180 && return 0
  echo "    first try failed, trying once more"
  docker ps -aq --filter "name=[0-9a-f]{12}_${NAME}_" | xargs -r docker rm -f || true
  IMAGE_TAG="$1" dc up -d --remove-orphans --wait --wait-timeout 180
}

page_ok() { [ "$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$1")" = 200 ]; }

# Is version $1 really the one running, and does every part answer?
healthy() {
  local part path try
  for part in backend nginx; do
    if [ "$(docker inspect -f '{{.Config.Image}}' "${NAME}_${part}" 2>/dev/null)" != "${IMAGES}-${part}:$1" ]; then
      echo "    FAILED: $part is not running version $1"; return 1
    fi
  done
  for path in /api/health / /admin/; do
    for try in 1 2 3 4 5 6; do
      if page_ok "$LOCAL$path"; then ok "$path"; continue 2; fi
      sleep 5
    done
    echo "    FAILED: $path does not answer 200"; return 1
  done
}

remember() {
  if grep -q '^IMAGE_TAG=' .env; then sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$1/" .env
  else printf '\nIMAGE_TAG=%s\n' "$1" >> .env; fi
}

main() {
  step "1/6 Checking the server"
  cd "$APP_DIR" 2>/dev/null || stop "$APP_DIR not found. Run this on the VPS."
  [ -f .env ] || stop ".env is missing in $APP_DIR."
  docker info >/dev/null 2>&1 || stop "Docker is not running, or this user may not use it."
  if command -v flock >/dev/null; then
    exec 9>"${TMPDIR:-/tmp}/1darjeeling-redeploy-$(id -u).lock"
    flock -n 9 || stop "Another redeploy is already running."
  fi
  local free old old_head new
  free="$(df -Pk . | awk 'NR==2 {print $4}')"
  [ "$free" -ge "$MIN_FREE_KB" ] || stop "Less than 3 GB of disk is free. See deploy/VPS-RUNBOOK.md section 5 for what is safe to clear."
  git -c core.fileMode=false diff --quiet HEAD || stop "Files were edited by hand on the server and would be lost. See them with: git diff"
  git fetch -q origin prod
  old="$(sed -n 's/^IMAGE_TAG=//p' .env | tail -n 1)"
  old_head="$(git rev-parse HEAD)"
  new="$(git rev-parse -q --verify "${1:-origin/prod}^{commit}")" || stop "No commit called '$1'."
  git merge-base --is-ancestor "$new" origin/prod || stop "$new is not on the prod branch."
  ok "running now: ${old:-unknown}"
  ok "deploying:   $new"

  step "2/6 Downloading the backend and website images"
  IMAGE_TAG="$new" dc pull backend nginx || stop "Could not download the images. The site was not changed.
  - Not logged in?      docker login ghcr.io -u <your-github-user>   (password: a token with read:packages)
  - Just merged?        Wait for 'Build and push images' to finish in GitHub Actions."

  step "3/6 Backing up the database"
  docker exec "${NAME}_db_backup" sh -c '
    f="/backups/${PGDATABASE}_$(date -u +%Y%m%d_%H%M%S).dump"
    pg_dump -Fc --no-owner --no-acl -f "$f.partial" && mv "$f.partial" "$f" && ls -lh "$f" || { rm -f "$f.partial"; exit 1; }
  ' || stop "The backup failed. The site was not changed."

  step "4/6 Restarting on the new version"
  git reset -q --hard origin/prod
  local good=no
  if start "$new"; then
    step "5/6 Testing it"
    if healthy "$new"; then good=yes; fi
  fi

  if [ "$good" != yes ]; then
    echo; echo "The new version is not healthy. Last lines from the backend:"
    docker logs "${NAME}_backend" --tail 30 2>&1 || true
    if [ -z "$old" ] || [ "$old" = "$new" ]; then stop "There is no earlier version to go back to. The site may be down."; fi
    step "Putting back the previous version, $old"
    git reset -q --hard "$old_head"
    if start "$old" && healthy "$old"; then
      stop "$new did not work. The previous version is running again. Any database migrations it made are still in place."
    fi
    stop "The previous version did not start either. THE SITE MAY BE DOWN. See deploy/VPS-RUNBOOK.md section 4."
  fi
  remember "$new"

  step "6/6 Finishing"
  # The version just replaced stays on the server, so going back to it is quick.
  docker images --format '{{.Repository}}:{{.Tag}}' \
    | grep -E "^${IMAGES}-(backend|nginx):" \
    | grep -vE ":(${new}|${old:-none}|latest)$" \
    | xargs -r docker rmi >/dev/null 2>&1 || true
  if page_ok "$SITE/api/health"; then ok "$SITE is live"
  else echo "    WARNING: the app is healthy, but $SITE does not answer from here. Check the server's Nginx and DNS."; fi

  printf '\nDONE. Running %s\n' "$new"
  if [ -n "$old" ] && [ "$old" != "$new" ]; then echo "To go back: bash deploy/redeploy.sh $old"; fi
}

# On one line on purpose: step 4 can replace this file, and bash must not read on into the new one.
main "$@"; exit
