#!/bin/sh
# Links this repository's mods and layouts into Herdr App, and fetches the upstream mods its layouts use
# (herdr-powertools' git-panel and git-diff, at a pinned commit). Run it again after a pull: it only
# changes links. Each mod is linked as one folder: Herdr refuses a mod whose files link out one by one.
#
#   HERDR_APP_HOME     Herdr App's folder (default ~/.config/herdr-app)
#   HERDR_MODS_VENDOR  where upstream repositories are cloned (default ~/.local/share/herdr-mods)
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
APP=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
VENDOR=${HERDR_MODS_VENDOR:-${XDG_DATA_HOME:-$HOME/.local/share}/herdr-mods}
POWERTOOLS_URL=https://github.com/stefanoginella/herdr-powertools.git
POWERTOOLS_REV=25cb4bc7103e0bf929b3a4ce1039a84954729401
POWERTOOLS_MODS="git-panel git-diff"

pt=$VENDOR/herdr-powertools
if [ ! -d "$pt/.git" ]; then
  mkdir -p "$VENDOR"
  git clone -q "$POWERTOOLS_URL" "$pt"
fi
git -C "$pt" cat-file -e "$POWERTOOLS_REV^{commit}" 2>/dev/null || git -C "$pt" fetch -q origin
git -C "$pt" checkout -q --detach "$POWERTOOLS_REV"

# What goes where, one "target<TAB>link" a line.
plan=$(
  for d in "$HERE"/packages/*/mods/*/; do
    [ -d "$d" ] || continue
    d=${d%/}
    printf '%s\t%s\n' "$d" "$APP/mods/${d##*/}"
  done
  for m in $POWERTOOLS_MODS; do
    printf '%s\t%s\n' "$pt/packages/$m/mods/$m" "$APP/mods/$m"
  done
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
