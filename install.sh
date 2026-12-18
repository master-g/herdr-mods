#!/bin/sh
# Links this repository's mods and layouts into Herdr App, and fetches the pinned upstream mods
# (herdr-powertools packages and herdr-health-watch). Run it again after a pull: it only changes
# links. Each mod is linked as one folder: Herdr refuses a mod whose files link out one by one.
#
#   HERDR_APP_HOME     Herdr App's folder (default ~/.config/herdr-app)
#   HERDR_MODS_VENDOR  where upstream repositories are cloned (default ~/.local/share/herdr-mods)
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
APP=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
VENDOR=${HERDR_MODS_VENDOR:-${XDG_DATA_HOME:-$HOME/.local/share}/herdr-mods}

POWERTOOLS_URL=https://github.com/stefanoginella/herdr-powertools.git
POWERTOOLS_REV=5b698f57a68e86d279f06847f166fff4ce347603
POWERTOOLS_PACKAGES="git-panel git-diff go-to quick-actions pane-menu go-to-file file-editor project-search"

HEALTH_WATCH_URL=https://github.com/ananjaemin/herdr-health-watch.git
HEALTH_WATCH_REV=de41f5a1db48e46af0ae300b1b4cb5488758c601

fetch_repo() {
  dir=$1 url=$2 rev=$3
  if [ ! -d "$dir/.git" ]; then
    mkdir -p "$VENDOR"
    git clone -q "$url" "$dir"
  fi
  git -C "$dir" cat-file -e "$rev^{commit}" 2>/dev/null || git -C "$dir" fetch -q origin
  git -C "$dir" checkout -q --detach "$rev"
}

pt=$VENDOR/herdr-powertools
hw=$VENDOR/herdr-health-watch
fetch_repo "$pt" "$POWERTOOLS_URL" "$POWERTOOLS_REV"
fetch_repo "$hw" "$HEALTH_WATCH_URL" "$HEALTH_WATCH_REV"

# What goes where, one "target<TAB>link" a line.
plan=$(
  for d in "$HERE"/packages/*/mods/*/; do
    [ -d "$d" ] || continue
    d=${d%/}
    printf '%s\t%s\n' "$d" "$APP/mods/${d##*/}"
  done
  for pkg in $POWERTOOLS_PACKAGES; do
    for d in "$pt"/packages/"$pkg"/mods/*/; do
      [ -d "$d" ] || continue
      d=${d%/}
      printf '%s\t%s\n' "$d" "$APP/mods/${d##*/}"
    done
  done
  printf '%s\t%s\n' "$hw/mods/health-watch" "$APP/mods/health-watch"
  for f in "$HERE"/layouts/*.json; do
    [ -f "$f" ] || continue
    printf '%s\t%s\n' "$f" "$APP/layouts/${f##*/}"
  done
)

# Nothing changes while anything is in the way: a real file or folder is never replaced.
tab=$(printf '\t')
blocked=0
while IFS=$tab read -r target link; do
  if [ -e "$link" ] && [ ! -L "$link" ]; then
    echo "install.sh: $link is not a link; move it away first" >&2
    blocked=1
  fi
done <<EOF
$plan
EOF
[ "$blocked" = 0 ] || exit 1

mkdir -p "$APP/mods" "$APP/layouts"
while IFS=$tab read -r target link; do
  if [ -L "$link" ]; then
    was=$(readlink "$link")
    [ "$was" = "$target" ] && continue
    rm "$link"
    echo "relinked $link (was $was)"
  else
    echo "linked $link"
  fi
  ln -s "$target" "$link"
done <<EOF
$plan
EOF
