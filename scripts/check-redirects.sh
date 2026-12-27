#!/usr/bin/env bash
# Copyright (c) The Conn3x Authors
# SPDX-License-Identifier: MPL-2.0
#
# Checks, after a deploy, that the live sites answer every other spelling of
# a page with a permanent redirect to it, and the page itself with a 200.
# A 307 here is what put 720 pages into Search Console's "not indexed" in
# December 2026: Google keeps a temporarily redirected URL as the real one.
# /page.html is answered at Cloudflare's edge, outside this repo, so this
# is the only thing that notices if that redirect goes.
#
#   scripts/check-redirects.sh https://conn3x.org /blog https://docs.conn3x.org /modules/file
#
# Takes host and page pairs. A docs host (docs.*) is also checked for /page.md.
set -uo pipefail

if [ $# -eq 0 ] || [ $(($# % 2)) -ne 0 ]; then
  echo "usage: $0 HOST PAGE [HOST PAGE ...]" >&2
  exit 2
fi

fail=0
# expect URL CODE [LOCATION]: the status, and for a redirect where it goes.
expect() {
  local url=$1 code=$2 want=${3:-} got loc try
  for try in 1 2 3 4 5 6; do
    read -r got loc < <(curl -sS -o /dev/null -m 20 -w '%{http_code} %{redirect_url}\n' "$url")
    [ "$got" = "$code" ] && { [ -z "$want" ] || [ "$loc" = "$want" ]; } && { echo "ok   $got $url ${loc}"; return; }
    [ "$try" -lt 6 ] && sleep 10
  done
  echo "FAIL $url: got $got ${loc:-}, want $code ${want}"
  fail=1
}

while [ $# -ge 2 ]; do
  host=$1 page=$2
  shift 2
  expect "$host$page" 200
  expect "$host$page/" 301 "$host$page"
  expect "$host$page.html" 301 "$host$page"
  expect "$host/sitemap.xml" 200
  expect "$host/sitemap-index.xml" 301 "$host/sitemap.xml"
  case "$host" in https://docs.*) expect "$host$page.md" 301 "$host$page" ;; esac
done
exit $fail
