# Reelmark
Free tracker for all OTTs

A free, private tracker for TV, anime and movies. Plain HTML, CSS and JavaScript, with no build tools or server.

- `app/` is the app. `core.js` holds the logic, `api.js` the title services, `sweep.js` the background check for new dates and sequels, `importers.js` the file readers, `ui.js` the screens.
- `helper/` is the optional Google Apps Script; `push.gs` sends the notifications and `people.gs` keeps the accounts apart. `build.sh` joins them with `core.js` and `sweep.js` into one file to paste.
- `tracker/` is the browser add-on that marks what you finish watching; `build.sh` zips it into the site.
- `demo.js` holds the made-up titles for the preview.
- `sh build.sh` writes `dist/app`, copies it to `docs/` (the live site), `dist/preview` and `dist/google-helper.txt`.
- Tests: `node --test test/logic.test.js test/watch.test.js` and `node test/screens.js`, `node test/login.js`, `node test/tracker.js` (needs Playwright).

Data: TVmaze (CC BY-SA), TMDB (free personal key, non-commercial), Jikan. AniList is not used because its terms bar competing trackers.
Simkl's API is not used because its rules require such apps to offer Simkl sync; Simkl backup files can be imported. `app/simkl-export.txt` is a separate, one-time Google script that saves your own Simkl library as such a file, using Simkl's API with read-only permission.
