# Movie Picker

A no-server movie voting app: the UI is hosted by GitHub Pages, while a Google Sheet and a Google Apps Script web app store sessions and votes.

## How it works

- The organizer chooses a group size and receives one unique URL per participant.
- Everyone rates the same shuffled movie pool using seen/unseen and watch/skip choices.
- When everyone finishes, the organizer page selects the highest IMDb-rated movie accepted by every participant.
- Participant and organizer URLs contain long random capability tokens. There are no user accounts.

## 1. Create the Google Sheet API

1. Create a blank Google Sheet.
2. Open **Extensions → Apps Script**.
3. Replace the editor contents with [`google-apps-script/Code.gs`](google-apps-script/Code.gs).
4. Save, select `setupSheets` in the function menu, click **Run**, and approve access. This creates four tabs and five sample movies.
5. Add or replace rows in the `Movies` tab. Keep `id` unique (an IMDb ID works well), and use direct HTTPS poster URLs. Ratings are stored values; update them whenever you want fresh ratings.
6. Click **Deploy → New deployment → Web app**. Set **Execute as** to *Me* and **Who has access** to *Anyone*, then deploy.
7. Copy the `/exec` web-app URL into [`config.js`](config.js).

Do not put a Google API key, service-account key, or Sheet edit credentials in the browser code. Apps Script runs as the Sheet owner and exposes only the five operations in `Code.gs`.

## 2. Publish on GitHub Pages

Push these files to a GitHub repository. In **Settings → Pages**, choose **Deploy from a branch**, then select the branch and `/ (root)`. Once Pages gives you a URL, open it and create a room.

You can test locally with any static server, for example:

```sh
python3 -m http.server 8080
```

Then visit `http://localhost:8080`. Because Apps Script requests use `text/plain`, they avoid browser CORS preflight problems.

## Movie catalog options

The application deliberately treats the Sheet as the catalog so it has no paid dependency. For a large catalog, paste/import movie records in bulk. IMDb does not provide a general-purpose free public API for ratings and posters; third-party services such as OMDb have their own keys, limits, and licensing terms. For a private movie night, maintaining a curated pool (often 30–100 candidates) also makes voting much more practical than asking everyone to rate thousands of titles.

## Limits and privacy

This design is suitable for small trusted groups, not a public high-traffic service. Anyone with a participant link can vote as that participant; keep the links private. Google Apps Script and Sheets have quotas, and old session/vote rows should occasionally be archived or deleted manually.
