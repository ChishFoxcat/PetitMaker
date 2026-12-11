#!/bin/sh
# Fast-forward this fork onto its upstream, without touching uncommitted work.
#
#   docker/sync-upstream.sh
#
# Fetches `upstream`, and merges it only when this branch carries no commit of its own: a merge
# commit between a fork and its upstream makes every later comparison unreadable, so the script
# stops and names the rebase instead. It never pushes; publishing stays a separate decision.
set -eu

cd "$(dirname "$0")/.."

remote=upstream
branch=main

if ! git remote get-url "$remote" >/dev/null 2>&1; then
  echo "remote '$remote' is not configured; add it with:" >&2
  echo "  git remote add $remote git@github.com:Stry233/PetitMaker.git" >&2
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "the working tree has changes; commit or stash them before syncing" >&2
  exit 1
fi

git fetch "$remote" --prune --tags

behind=$(git rev-list --count "HEAD..$remote/$branch")
ahead=$(git rev-list --count "$remote/$branch..HEAD")

if [ "$behind" -eq 0 ]; then
  echo "already up to date with $remote/$branch"
  exit 0
fi

if [ "$ahead" -ne 0 ]; then
  echo "this branch carries $ahead commit(s) of its own and is $behind behind $remote/$branch" >&2
  echo "rebase instead: git rebase $remote/$branch" >&2
  exit 2
fi

echo "fast-forwarding $behind commit(s):"
git --no-pager log --oneline "HEAD..$remote/$branch"
git merge --ff-only "$remote/$branch"
