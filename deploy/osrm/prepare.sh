#!/usr/bin/env sh
# Builds the road data the `osrm` service routes on: the Darjeeling hills, Siliguri plains and
# Sikkim, from OpenStreetMap. Run once, then again when roads change (every few months is plenty).
#
#   sh deploy/osrm/prepare.sh            # from the repo root; needs Docker and ~2 GB free disk
#   docker compose up -d osrm            # then serves on http://localhost:5000
#
# Steps: download Geofabrik's India eastern (West Bengal) and north-eastern (Sikkim) zones, merge
# them and cut out the box below with osmium, then run OSRM's extract / partition / customize (MLD).
# The cut keeps the data small, so this takes a few minutes and little memory. Points outside the
# box get no road route; the API then falls back to straight-line km × the hill factor.
set -eu
# Git Bash on Windows rewrites /opt/... and /data/... arguments into C:/Program Files/Git/...;
# Docker must get them as written.
export MSYS_NO_PATHCONV=1

mkdir -p "$(dirname "$0")/data"
# Docker creates this folder as root if the osrm container starts before it exists.
if [ ! -w "$(dirname "$0")/data" ]; then
  echo "deploy/osrm/data is not writable by $(id -un). Fix it once with:" >&2
  echo "  sudo chown $(id -un): $(cd "$(dirname "$0")/data" && pwd)" >&2
  exit 1
fi
# The folder as Windows tools and Docker Desktop want it there (C:/...); plain pwd elsewhere.
DIR="$(cd "$(dirname "$0")/data" && (pwd -W 2>/dev/null || pwd))"
MOUNT="$DIR"
# minlon,minlat,maxlon,maxlat: Kishanganj to Nathula, Mirik/Nepal border to Kalimpong/Lava.
BBOX="87.80,26.30,89.00,27.75"
OSRM_IMAGE="ghcr.io/project-osrm/osrm-backend:v5.27.1"
GEOFABRIK="https://download.geofabrik.de/asia/india"

for zone in eastern-zone north-eastern-zone; do
  if [ ! -f "$DIR/$zone.osm.pbf" ]; then
    echo "Downloading $zone ..."
    curl -fL --retry 3 -o "$DIR/$zone.osm.pbf.part" "$GEOFABRIK/$zone/$zone-latest.osm.pbf"
    mv "$DIR/$zone.osm.pbf.part" "$DIR/$zone.osm.pbf"
  fi
done

echo "Merging and cutting to $BBOX ..."
docker run --rm -v "$MOUNT:/data" debian:bookworm-slim sh -c "
  apt-get update -qq >/dev/null && apt-get install -y -qq osmium-tool >/dev/null &&
  osmium merge /data/eastern-zone.osm.pbf /data/north-eastern-zone.osm.pbf -o /data/merged.osm.pbf --overwrite &&
  osmium extract -b $BBOX /data/merged.osm.pbf -o /data/region.osm.pbf --overwrite &&
  rm /data/merged.osm.pbf"

echo "Building OSRM data ..."
docker run --rm -v "$MOUNT:/data" "$OSRM_IMAGE" osrm-extract -p /opt/car.lua /data/region.osm.pbf
docker run --rm -v "$MOUNT:/data" "$OSRM_IMAGE" osrm-partition /data/region.osrm
docker run --rm -v "$MOUNT:/data" "$OSRM_IMAGE" osrm-customize /data/region.osrm

echo "Done. Start it with: docker compose up -d osrm   (and set OSRM_URL=http://localhost:5000 in backend/.env)"
