#!/bin/sh
# Makes dist/app (the site to host), dist/preview (made-up titles) and dist/google-helper.txt (one file to paste).
set -e; cd "$(dirname "$0")"; rm -rf dist; mkdir -p dist
cp -r app dist/app; cp -r app dist/preview; cp demo.js dist/preview/; rm dist/preview/sw.js dist/preview/manifest.webmanifest
sed -i 's|<!--demo-->|<script src="demo.js"></script>|; /manifest.webmanifest/d' dist/preview/index.html; sed -i '/<!--demo-->/d' dist/app/index.html
{ cat helper/helper.gs helper/more.gs helper/push.gs helper/people.gs; printf '\n/* ---------- shared with the app ---------- */\n'; cat app/core.js app/sweep.js app/smart.js | grep -v '^if (typeof module'; } > dist/google-helper.txt
cp dist/google-helper.txt dist/app/
# The Cloudflare server: the same shared logic, with a Date that knows your time zone.
{ echo '// Written by build.sh from server/zone.js, app/ and server/server.js. Change those, not this.'; cat server/zone.js; echo 'const lib = (Date => {'; cat app/core.js app/sweep.js app/smart.js | grep -v '^if (typeof module'
  echo 'return { DAY, KINDS, xml, NEWEST, answer, applyScrobble, applySweep, currentSeen, findItem, isMovie, localDay, makeHistoryCSV, makeICS, makeRSS, markThrough, mergeStates, newState, newlyOut, newsFor, nextOut, nextRows, plainTitle, progress, readScrobble, sharedList, sweep, titleOf, unmarkAll };'; echo '})(LocalDate);'; cat server/server.js; } > server/worker.js
(cd tracker && python3 -m zipfile -c ../dist/app/reelmark-tracker.zip *)
cp iphone/head.js dist/app/reelmark.meta.js
{ cat iphone/head.js; echo '(() => {'; cat tracker/services.js iphone/main.js; echo '})();'; } > dist/app/reelmark.user.js
python3 -c "import json; print(open('iphone/scriptable.js').read().replace('__SERVICES__', json.dumps(open('tracker/services.js').read())), end='')" > dist/app/scriptable.txt
(cd dist/app && python3 -m zipfile -c ../reelmark-app.zip *)
rm -rf docs; cp -r dist/app docs; touch docs/.nojekyll # GitHub Pages serves docs/
