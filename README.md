# DuomoGrid

Self-hosted desk for homes you are thinking of buying or renting. You open a listing, the extension reads that page, and this server stores it and scores it. It does not crawl portals.

Purchase costs follow the German rules (transfer tax by state, notary, land register, buyer commission) and the desk shows its labels in English or German (**Language**, on the **AI** screen). Rental listings are stored beside purchases and are never ranked on the same score. A purchase can be compared with the cold rent of similar rentals you have already saved.

## Run

```bash
cp .env.example .env
# set INGEST_TOKEN, then:
docker compose pull && docker compose up -d
```

To build from source instead, uncomment the `build:` block in `docker-compose.yml` and run `docker compose up -d --build`. For a reverse proxy (Traefik, Authentik), write a `docker-compose.override.yml` (gitignored) that drops the published port with `ports: !reset []`, joins your proxy network and adds your Traefik labels. Split the routing by header, not by path, on the same service, with the bearer router at the higher priority. The one exception by path is the calendar feed (`/calendar/`, see **Calendar** below). A request that carries an `Authorization` header (the extension, and a desk that still pastes a token) must bypass forward-auth and strip client identity headers: the extension cannot follow an SSO redirect, and a client-supplied username must not survive onto that path. A request without that header, including the desk's own calls to `/listings` and `/assumptions`, goes through forward-auth, which sets the identity header. Put the same identity-header strip in front of that chain, so a client cannot pre-set the username. The bearer router's rule is the host plus a non-empty Authorization header (Traefik: Header regexp `.+`), at a higher priority than the forward-auth router. Set `traefik.docker.network` to the proxy network and `traefik.http.services.<name>.loadbalancer.server.port=3000`. Set `TRUST_PROXY` in `.env` to the proxy network's CIDR (a hop count or `true` does not enable identity-header auth) and `TRUSTED_AUTH_HEADER` to the header the proxy adds, for example `X-Authentik-Username`. The desk then skips the token prompt. Without that header name, or without an address-list `TRUST_PROXY`, the desk still asks for the token. Do not put a hostname in the tracked compose file. Rate limiting sees every client as the proxy's IP unless `TRUST_PROXY` is set (see `.env.example`).

The API listens on port 3000. After `npm run build`, that same port serves the desk. `GET /health` is the liveness check. Listing routes require `Authorization: Bearer $INGEST_TOKEN`, or a trusted forward-auth identity when `TRUSTED_AUTH_HEADER` is set. `INGEST_TOKEN` is still required either way.

For UI work with reload, run the API and the desk separately:

```bash
make dev
npm run dev:web
```

The desk on port 5173 proxies `/listings`, `/assumptions`, `/events`, `/auth`, `/ai`, `/mcp`, `/people` and `/places` to port 3000. Paste the ingest token once; it stays in this browser. A deployed desk whose server reports proxy auth does not ask.

Without Docker:

```bash
make install
make dev
```

SQLite defaults to `file:./data/app.db`.

## Who is who

Name the people of the household under **Settings → People**, or in the question the desk asks on a device it does not know yet. The device remembers the choice; "Forget the token on this device" keeps it. Behind a sign-in proxy a person can be linked to the proxy's user name, which then wins over the device's choice. If two people share one proxy account, leave it unlinked. These names say who is who and nothing more: everyone with access can read and change everything.

## Places

Under **Settings → Places** you can keep up to eight places that matter to you, such as where each of you works: name one, then move the map until the crosshair is on it. There is no address search. A listing then shows how far it is from each, in Compare too, and the maps show the places as small squares. The distance is a straight line, worked out on your server without any outside service; from an approximate point it reads "about". A listing without a point shows no distance. Places are not part of the score. As with any map view, the basemap tiles for the area you look at come from OpenFreeMap.

**Travel times.** With your own free [openrouteservice](https://openrouteservice.org) key in `ORS_API_KEY`, the desk also shows the minutes to each place by car, by bicycle and on foot, on the Location tab and in Compare. Without a key this is off. openrouteservice has no public transport and no live traffic. Opening a listing that has a point sends the service that point's coordinates and those of your places, and nothing more about either (no name, no address, no listing text); it also sees your server's address and your key. `ORS_URL` defaults to the public `https://api.heigit.org/openrouteservice`; for a self-hosted one set its base address, usually `http://<host>:8080/ors`, and any non-empty key. A result is kept for 90 days, or until the listing or the place moves, and a failed request is not repeated for five minutes unless you press Try again. The list and Compare show only what is kept, so a listing gets its times once you have opened it. Travel times are not part of the score.

## Ratings and comments

Each person can rate a saved listing and comment on it, apart from the shared notes. `PUT /listings/:id/reaction` takes `{"value": "like" | "unsure" | "no" | null}`; `null` removes your rating. `POST /listings/:id/comments` takes `{"body": "..."}` (1 to 2000 characters of plain text), and `PATCH` and `DELETE /listings/:id/comments/:commentId` change and remove your own comment. A write counts for whoever uses the device (see **Who is who**) and is refused until that is known; a script names the person in the `X-Duomo-Person` header. Editing only your own comments prevents mistakes, it is not access control. `GET /listings` returns every rating and the number of comments, `GET /listings/:id` the comments too. Neither changes the score. A re-save keeps them, and deleting a listing or a person removes them.

In the desk the rating buttons stand at the top of a listing, above the score, with what everyone thinks beside them; comments are below the tabs, and you can edit and delete your own. A row of the shortlist shows each rating by initial and in words, a **Both like** mark (**Everyone likes** with more than two people) and the number of comments. To see what the other person changed, come back to the page: the desk reads the list again when it becomes visible, at most every 30 seconds and not while a field has the focus. It does not poll while it stays open.

## Phone notifications

Each person can hear on their phone what the other did, through [ntfy](https://ntfy.sh), which has apps for Android and iPhone and can be self-hosted. It is off until the server has `NTFY_URL`.

1. Set `NTFY_URL` in `.env` to the base address of an ntfy server, for example `https://ntfy.sh`, and restart. Anything but an `http(s)` address stops the server at boot. Set `NTFY_TOKEN` if that server asks for a bearer token, and `PUBLIC_URL` to the desk's address so that a tap on a notification opens it.
2. In the desk, under **Settings → People**, turn notifications on for yourself.
3. In the ntfy app, subscribe to the topic shown there (add your own server first, if it is not ntfy.sh), then press **Send a test**.

You are told about a new saved home, another person's rating (only the last change within a minute) or comment, and a price that is at least 1 percent lower than the last saved one. Your own actions send you nothing. A save from the extension or the apps usually names nobody, so everybody hears it. A notification that cannot be delivered is tried twice, logged without the topic or token, and dropped; the save or comment is not affected.

**Privacy.** Listing titles, people's names, prices and the first 100 characters of a comment pass through the ntfy server. A topic is long and random, but on a public server anyone who knows it can read it, so keep it to yourself. Turning notifications off deletes the topic; turning them on again makes a new one.

**Self-hosted ntfy and iPhone.** Set `upstream-base-url: "https://ntfy.sh"` in your ntfy server's configuration, otherwise notifications reach an iPhone late (see [ntfy's iOS notes](https://docs.ntfy.sh/config/#ios-instant-notifications)).

`PATCH /people/:id` with `{"notifications": true | false}` does the same as the switch, and `POST /people/me/notify-test` as the button.

## Backup and restore

The server can copy the database, the image copies and your own files to another directory every day, while it keeps running. It is off until `BACKUP_DIR` is set, because a backup inside the data volume protects against little.

**A backup contains private data**: listings, prices, your notes, images, your own photos and documents, and settings. It is not encrypted by the server, so keep the directory as private as the data itself.

**Keep `DB_ENCRYPTION_KEY` somewhere else**, for example in a password manager. It is not part of the backup, and an AI API key saved in the desk cannot be read without it.

### Setting it up

With Docker Compose:

1. Create a directory outside the data volume, ideally on another disk, give it to the container's user, and keep other accounts on the host out of it, since the server creates files there with the default umask: `sudo chown 1000:1000 /path/on/another/disk && sudo chmod 700 /path/on/another/disk`.
2. In `docker-compose.yml` (or your override file), uncomment the mount `- /path/on/another/disk:/backups` and put your path in it.
3. Set `BACKUP_DIR=/backups` in `.env`, then run `docker compose up -d`.

Without Docker, set `BACKUP_DIR` to the directory and restart the server.

The first backup starts with the server, unless the newest one is less than a day old, and then one follows every 24 hours. `BACKUP_KEEP` (default 14) is how many database copies are kept. Each success is logged with its size and duration, each failure as an error.

To make a backup by hand, run `docker compose exec api npm run backup`, or without Docker `npm run build` once and then `npm run backup`.

The directory holds `duomogrid-<UTC time>.db` (the database), `duomogrid-<UTC time>.files.json` (the files that copy goes with), `files/` (each image and attachment once) and `duomogrid.lock`. Deleting old copies also deletes the files only they needed; anything else you put there is left alone.

### Restoring

This replaces the current data with the copy you choose. The names are UTC times.

1. Stop the server: `docker compose stop api`.
2. List the copies: `docker compose run --rm --no-deps api ls /backups`.
3. Copy the database, the images and the attachments back, with your copy's name:

   ```bash
   docker compose run --rm --no-deps api sh -c '
     rm -f /app/data/app.db-journal /app/data/app.db-wal /app/data/app.db-shm &&
     cp /backups/duomogrid-<UTC time>.db /app/data/app.db &&
     images="${IMAGE_DIR:-/app/data/images}" attachments="${ATTACHMENT_DIR:-/app/data/attachments}" &&
     mkdir -p "$images" "$attachments" &&
     saved="/backups/files/$(basename "$images")" &&
     if [ -d "$saved" ]; then cp -R "$saved/." "$images/"; fi &&
     saved="/backups/files/$(basename "$attachments")" &&
     if [ -d "$saved" ]; then cp -R "$saved/." "$attachments/"; fi'
   ```

   The command takes a custom `IMAGE_DIR` or `ATTACHMENT_DIR` from `.env`; the backup's folder for each is named after the last part of its path.

4. Make sure `.env` has the same `DB_ENCRYPTION_KEY` as before.
5. Start the server: `docker compose start api`. Migrations bring an older copy up to date.

Without Docker the steps are the same: stop the server, delete any `-journal`, `-wal` and `-shm` file next to the database, copy the `.db` over the file in `DATABASE_URL`, copy `files/<name>/` into `IMAGE_DIR` and into `ATTACHMENT_DIR` (`<name>` is the last part of each path, `images` and `attachments` by default), and start the server.

## Extension

Each GitHub release includes `duomogrid-extension-<version>.zip`, with `manifest.json` at the root of the archive. Unzip it and load that folder as an unpacked extension. The popup stores the server URL, so the same zip talks to a released image or to `:edge`. There is no separate extension build for edge. Open the desk, then choose **Pair with this tab** in the popup. That stores the server address and the ingest token. The two fields are under **Address, token and options** if the desk is not the open tab. The popup header names the paired server. On Windows, Chrome will not update an unpacked extension. When a release is out, the popup says so. Replace the files in the same folder and click **Reload** on `chrome://extensions`. Do not load the new zip as a second extension: that is a new install, and the pairing does not follow it. Then open a single exposé on ImmoScout24 or Immowelt, or a single building plot on baupilot.com, and choose **Save to your shortlist**. The popup then shows the score, the monthly cost and how far that is from your limit, with **Open in the desk**. On a listing you saved before at another price it shows both prices and **Update it**; to know that, it reads your shortlist from your own server when you open it. On a baupilot.com development-area page ("Baugebiet") the popup lists the available plots, all ticked, and **Save N plots** sends them to your server one after another; reserved and sold plots are only counted. A plot that fails stays ticked with its error, and pressing again sends only those. Only the page you have open is read, only when you open the popup, and nothing is requested from baupilot.com. A plot saved this way and then from its own page is one listing, and saving the area again keeps the description and details from the plot page. The Android app does the same from a shared area page, without ticking single plots: its sheet shows the area, the number of available plots and **Save N plots**. The iOS app does the same from a shared area page, with **Save N plots** and **Cancel**. A second save of the same listing updates the row and adds a price observation only when the price changed. A street is stored even when the page has no coordinate. When the page includes a coordinate, that point is stored too. A later save that omits the street or the coordinate leaves the stored value in place. A fact you corrected (areas, rooms, address, point, condo fee and so on, not the price) stays through later saves, and setting the portal's value again hands the field back to the portal. Open the desk at the server URL and the listing is there. Paste the token unless the server is behind forward-auth, in which case the desk does not ask. Above the shortlist a search field finds a listing by words in its title, town, district, postal code, street or notes, whatever the case or umlaut spelling. **Filters** narrows by property type, town, price, living area, plot area and rooms, and chooses the order: score, newest saved, last updated, price, price per m², living area, most liked (likes less noes, then score) or the straight-line distance to one of your places (nearest first), with unknown values last. **Our view** shows what the household's ratings say: **Both like** (**Everyone likes** with more than two people), **We disagree** (a like and a no), **Waiting for me**, **Waiting for the other** or **Someone said no**. No rating is never counted as a no or as unsure. The two "waiting" choices need the device to know who uses it. A price range needs **Buy** or **Rent**, and a listing with an unknown value does not match a range on it; the panel says how many were left out. The device remembers the filters. The shortlist shows those stored points on a map with the same filters as the list: beside the list from 760 px, and under **Map** in the bottom bar on a phone. Each pin carries the score of the listing, coloured by the band the server gave it, and a rental shows as a rental because a rental is never scored. Saved listings in the filter that have no point are listed under the list (on a phone's map screen, under the map), and each one opens its detail. **Place on map**, there and on the Location tab of that listing's page, gives it a point: move the map (touch, mouse or arrow keys) until the crosshair is on the building, then **Set point here**; **Cancel** or Escape leaves it as it was. The map starts among the saved listings of the same town, else of the same two-digit postal area. No address is looked up anywhere. A hollow pin is an approximate point. Click a pin for the photo, the price, the area and the score, then open the listing from there; the map stays where it is. Pins that sit on top of each other are spread apart so the scores can be read. A pile of more than nine keeps the highest scores on the ring; the rest share the building. Drag a pin to correct the building, or clear the point from the detail. The arrow keys move a focused pin, and the shift key makes the step larger. There is no geocoder. The basemap is loaded from `tiles.openfreemap.org`, so opening the map requests tiles for the area in view from that host. The listings themselves stay on this machine. Opening a saved point looks up the official land value (Bodenrichtwert) for that plot, where its state answers for free, and shows it on the detail (see **Land value services** below). It is a land value in EUR per m² of land, not the asking price per living m², and not the official paid Auskunft. A zone that is not published shows the zone and no figure. No point, or a state without a service, shows nothing. A saved buy listing can also show a district sale band from the AK OGA Immobilienmarktbericht Deutschland 2025 for a used apartment, a house or a multi-family house. A house gets the figure for detached one- and two-family houses, or the one for terraced and semi-detached houses when the value estimate's `kind` input is `end` or `middle`. A multi-family house gets one only when the `homes` input is from 3 to 20. These inputs change the shown band and the comparison value, not the flags or the score. The band is the published range for that district, not the value of this building, and not the asking-price guide. A buy can flag the asking price against a published Bodenrichtwert and against the district sale band (for a house always the detached figure, for a multi-family house none). A missing figure adds no flag and does not change the score. Rentals are not flagged this way.

**Places nearby.** Opening a listing that has a point also sends that point's coordinates, and nothing else about the listing, to the Overpass API of OpenStreetMap (`OVERPASS_URL`, by default the public `https://overpass-api.de/api/interpreter`; the service also sees your server's address). The Location tab then shows the nearest supermarket, bakery, school, kindergarten, pharmacy, doctor, playground and bus or tram stop within 2 km, and the nearest railway station within 10 km, with up to two more of each on demand. Distances are straight lines, not walking routes, and from an approximate point they are from the middle of the area. They are not part of the score. The answer is kept on the listing for 90 days, or until the point moves; after a failed lookup the same point waits five minutes unless you press Try again. The list never asks. Set `OVERPASS_URL` to an empty value to turn this off. The data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

**Flood zones.** Opening a listing whose point is exact also sends that point's coordinates (as a small box around it), and nothing else about the listing, to the flood hazard map of the Bundesanstalt für Gewässerkunde (BfG), `geoportal.bafg.de` (the service also sees your server's address). The Location tab then says whether the point lies in a mapped river flood zone, and how likely that flood is: frequent, medium (roughly once in 100 years) or only in extreme floods. It is shown with its source and date and changes no score, verdict or flag. "Not in a mapped river flood zone" is not "no risk": the map covers rivers, not heavy rain, and the BfG does not guarantee that every state's coverage is complete. An approximate point is never sent, because a zone can end at the next street. The answer is kept for 180 days, or until the point moves; after a failed lookup the same point waits five minutes unless you press Try again. The list never asks. Set `FLOOD_LOOKUP=off` to turn this off. Source: Bundesanstalt für Gewässerkunde, free to use under [GeoNutzV](https://www.gesetze-im-internet.de/geonutzv/).

**Heritage protection (Bavaria).** Opening an apartment, house, multi-family house or plot in Bavaria whose point is exact also sends that point's coordinates (as a small box around it), and nothing else about the listing, to the heritage map of the Bayerisches Landesamt für Denkmalpflege (BLfD), `geoservices.bayern.de` (the service also sees your server's address). The state is the listing's, else the one its postal code names, else your default state. The Location tab then says whether the point lies on a protected building, in a protected group of buildings or on a known archaeological site, with the name, address and file number, "© BLfD" and the date. It changes no score, verdict or flag. "Not on Bavaria's heritage map" is not "not protected": a building can be protected without being listed, more archaeological sites may exist, and a pin on the street misses the building. The service states no fee and names no open licence, so only those few fields are kept, not its descriptions. An answer is kept for 180 days, or until the point moves; after a failed lookup the same point waits five minutes unless you press Try again. The list never asks. Set `HERITAGE_LOOKUP=off` to turn this off.

**Land value services.** Opening a listing that has a point sends that point's coordinates to the service of the listing's own state (the listing, else its postal code, else your default state; with none of the three, Bavaria). Nothing else about the listing is sent, and the list never sends anything. The answer is cached on the listing. Only building land counts, and a point with several different building-land values gets none. For the other states, look the figure up yourself.

| State | Service (receives the coordinates) | Terms |
|---|---|---|
| Bavaria | BORIS-Bayern, `gdi.bayern.de` (2026) | |
| Berlin | Geoportal Berlin, `gdi.berlin.de` (2026) | dl-de/zero-2-0 |
| Brandenburg | BORIS Brandenburg, `isk.geobasis-bb.de` (2026) | © GeoBasis-DE/LGB, dl-de/by-2-0 |
| Hesse | BORIS Hessen, `www.gds-srv.hessen.de` (2024) | free, no conditions |
| Lower Saxony | BORIS Niedersachsen, `opendata.lgln.niedersachsen.de` (2026) | © GDI-NI, dl-de/by-2-0 |

## The same home twice

The same flat saved from two portals, or listed again under a new number, is two rows. A listing's page suggests another as **the same home** when both have the same offer and property type, the same town or postal code, the living area (plot area for land) within 2 percent, the price within 5 percent, equal or unknown rooms, and no different year built or street with house number. An unknown area or price never matches. Nothing is linked by itself: you choose **Same home** and which one is the main listing, or **Different homes**. A linked listing leaves the list, the map, Compare's picker and every median; its main listing shows where else it is offered and at what price. Both keep all their data, each still updates from its own portal, and **Undo link** on either page reverses it. `PUT /listings/:id/duplicate` takes `{ "of": "<id>" }` or `{ "of": null }`, and `POST /listings/:id/duplicate/dismiss` takes `{ "other": "<id>" }`.

## Offers and passing

A saved listing holds one offer and the reason for passing on it. `PATCH /listings/:id` takes `offerEur` and `counterEur` (whole euros), `offerMadeOn` (`YYYY-MM-DD`), `offerAnswer` (`waiting`, `countered`, `accepted` or `declined`) and `passReason` (`price`, `condition`, `location`, `gone` or `other`); `null` clears a field. `counterEur` needs the answer `countered`, and a rental takes no `offerEur`. None of them changes the status, and a re-save keeps them. The MCP tool `update_listing` takes the same fields. In the desk, the buttons under a listing's status hold these: with Offer, the amount, the date, the answer and the counter-offer; with Pass, the reason and a note that is added to the listing's notes. A rental has the reason only. A row of the shortlist shows the offer and its answer, or why it was passed over.

A saved listing can be marked as no longer on the portal. DuomoGrid never asks the portal: a client reports it with `POST /listings/offline` and `{"sourceUrl", "source", "externalId"}` (`externalId` may be `null`; an unknown listing answers 204 and nothing is stored), or you set and clear it with `PATCH /listings/:id` and `{"offline": true | false}`. The first mark sets `offlineSince` and a later one keeps it; a successful save of the listing clears it. An offline listing stays in the list and in the comparisons. The extension and the apps send the report when the page you open or share is one of ImmoScout24's gone pages: a deactivated exposé, which is then not saved, or "Angebot nicht gefunden". The extension sends it by itself only with auto-update on; otherwise the popup offers **Mark it as offline**. The apps send it when you share the link, and do not queue a report that fails: share it again. A gone listing on Immowelt or baupilot.com is not recognised. The desk does not show the mark yet.

A home you might buy can carry a renovation budget, your own figure and never an estimate. `PATCH /listings/:id` takes `renovationEur` (a positive number, or `null` to clear it; a rental takes none), as does the MCP tool `update_listing`, and a re-save keeps it. It is added to the cash to close, and so to the loan and the monthly cost, with no transfer tax, notary, land register or commission on it. When buying is compared with renting it counts as money that does not come back, which is the cautious reading. In the desk the field is on a purchase's **Costs** tab.

A multi-family house you might buy can hold its units: a label, the living area, the monthly cold rent and whether the unit is vacant. With an AI provider set up, the extraction proposes them from the seller's text. `PATCH /listings/:id` takes the whole list as `units`; once you have added, changed or removed one, no later extraction touches the list, and a re-save keeps it. When every unit is vacant or has a rent, their sum is the cold rent the analysis uses (a vacant unit adds nothing). Otherwise the listing's own figure stays. The desk shows them on the Costs tab, where you can add, edit, remove and mark them vacant.

A building plot you might buy can show what plot plus house would cost. It needs three figures of your own, and DuomoGrid ships none of them: the building price per m² of living area (`buildEurPerM2`) and the ancillary costs as a percentage of the building cost (`buildExtraPercent`; survey, permits, connections, outdoor works), both under **Assumptions → Building a house** or through the MCP tool `update_assumptions`, and the planned living area of the plot, on its **Costs** tab or as `plannedLivingAreaM2` in `PATCH /listings/:id` (land only; a positive number, or `null` to clear it). A re-save keeps it. `GET /listings/:id` then returns `buildProject` with the building, ancillary and purchase costs, the total, the loan and the monthly loan payment. It is `null` while any figure is unknown. It stands beside the analysis of the plot and changes none of it. Transfer tax is charged on the plot only, which is right when plot and house are bought separately; when seller and builder are linked, the tax office may tax both. Interest during construction, rent paid meanwhile and a renovation budget are not included.

## Viewings and deadlines

The API stores dated entries for a saved listing: a viewing, a deadline or something else, at a time or for a whole day. `POST /listings/:id/events` adds one with `kind` (`viewing`, `deadline` or `other`), `startsAt`, and optionally `title`, `allDay`, `durationMinutes` (5 to 1440) and `note`; `PATCH` and `DELETE /listings/:id/events/:eventId` change and remove it. A timed `startsAt` needs a time zone. An all-day one is a plain `YYYY-MM-DD`. `GET /events?from=<time>` lists everything not over by then, from the start of today in Europe/Berlin when `from` is left out. An entry does not change the status, a re-save keeps it, and deleting the listing removes it. In the desk, the Visit tab of a listing adds, changes and deletes them; without a time an entry takes all day, and after a viewing on an open listing one button sets the status to Visit. A plot's application deadline (see below) is among them as a whole-day deadline with `origin: "portal"`; the others have `origin: "user"`. It is computed from the listing, so a later save moves it, it cannot be edited or deleted, and it is not in the calendar feed. "Upcoming" in the shortlist's bar lists everything coming by day, with a link to OpenStreetMap for a viewing with a street (opened only when pressed). The next one also shows on the shortlist's row and the listing page. All times are German time (Europe/Berlin), whatever the device's time zone.

## Viewing checklist

Each saved listing has one checklist for a viewing: fixed questions for its property type (a rental has its own), the facts its due diligence finds missing, and your own entries. Every line is open, OK or a problem, with a note of up to 500 characters. `GET /listings/:id/checklist` returns the merged list, `PUT /listings/:id/checklist/:key` answers a standard question, and `POST`, `PATCH` and `DELETE` on `/listings/:id/checklist` (the last two with `/:itemId`) handle your own entries. A re-save or a changed property type keeps every answer, and deleting the listing removes them. In the desk it is **Viewing checklist** on a listing's **Visit** tab: each answer saves on its own, and one that could not be saved stays on screen with **Retry**. It does not work offline: reloading the page loses what was not saved. The checklist does not change the score.

## Calendar

The phone can show viewings and deadlines in its own calendar app, and remind you there. In the desk under **Settings → Calendar**, choose **Create the address** and copy it. The feed is read-only iCalendar. It holds the entries from the last 30 days onward, each with the listing title, street and town, and the entry's note; no price. A viewing without a duration lasts an hour. Viewings carry a reminder 2 hours before, deadlines 2 days before (for a whole-day entry, counted from the start of that day).

The address is the key: anyone who has it can read the feed, and nothing else. It is shown once, because the server keeps only a hash of it. **Replace** makes a new address and ends the old one; **Turn off** ends the feed. The API is `GET`, `POST` and `DELETE /events/feed`. The server does not write the address to its log. A reverse proxy's access log would, so leave `/calendar/` out of it or treat that log as secret.

- **iPhone:** open Calendar, tap **Calendars**, then **Add Calendar → Add Subscription Calendar**, and paste the address. Leave the switch that removes alerts off, or the reminders are lost. The menu names differ between iOS versions.
- **Android, with Google Calendar:** on a computer, open Google Calendar and choose **Other calendars → + → From URL**. The calendar then appears on the phone once it is ticked for sync there. Google fetches the feed from **Google's servers**, so the desk needs a public address, and changes can take many hours to arrive. Google Calendar may ignore the reminders in a subscribed feed.
- **Android, without Google:** an app that subscribes on the phone itself, such as ICSx⁵, reads the feed directly, so the desk only has to be reachable from the phone.

Behind forward-auth, `/calendar/` must bypass it, because a calendar app cannot sign in. Everything else must not. With Traefik, add one more router for the host with ``PathPrefix(`/calendar/`)``, no forward-auth middleware, the same identity-header strip as the other routers, and a priority above the forward-auth router.

## Your own photos and documents

The API keeps files of your own with a saved listing: viewing photos, the exposé PDF, the declaration of division, meeting minutes, the energy certificate. PDF, JPEG, PNG and WebP are accepted, at most 25 MB per file and 250 MB per listing. One request carries one file as the raw body:

```sh
curl -X POST "http://localhost:3000/listings/<id>/attachments?name=minutes.pdf" \
  -H "Authorization: Bearer $INGEST_TOKEN" -H "Content-Type: application/pdf" --data-binary @minutes.pdf
```

`GET /listings/:id/attachments/:attachmentId` downloads it, `PATCH` with `{"name": "..."}` renames it and `DELETE` removes it. `GET /listings/:id` lists them; `GET /listings` counts them. In the desk they are on a listing's **Visit** tab: **Our photos and documents** adds files (on a computer also by drag and drop), shows the photos, and lists the documents with their size and date. Files can be renamed and, after a question, deleted. The Android and iOS apps may not be able to choose or open files there yet.

**The server stores files unchanged, including any location and other data inside them.** The desk scales a photo wider or taller than 2560 px down to a JPEG before uploading it, which removes that data; a smaller photo, one the browser cannot decode, and a file sent through the API keep it. The files go to `ATTACHMENT_DIR` (by default an `attachments` folder next to the database, inside the Docker volume), apart from the portal's image copies. A re-save of the listing does not touch them, deleting the listing deletes them, and the backup includes them.

## What a saved listing shows

- **Place.** Neither portal publishes the address, so the point the extension reads is the middle of a quarter or an area. It is drawn as a grey pin and labelled approximate, the Bodenrichtwert at it carries a caveat, and an approximate point never earns the "under the plot's land value" flag. Drag the pin onto the building and it becomes exact. A later save from the portal never replaces a point you placed.
- **Photos and floor plans.** The extension sends the picture URLs the exposé lists, split into photos and floor plans (up to 30 and 10). After a save the server downloads each one once from the portal's image server and keeps the copy, so it survives a delisting. A copy is at most 5 MB, a listing at most 60 MB, in JPEG, PNG, WebP or AVIF. Copies go to `IMAGE_DIR` (by default an `images` folder next to the database, inside the Docker volume) and are deleted with the listing. A listing saved before this gets its copies on its next save. The desk shows the copy, so opening a saved listing asks the portal nothing for it. An image without a copy, or whose copy fails to load, comes from the portal's CDN with no referrer, and shows as no longer available once the portal has removed it. Images load only as they come into view.
- **Description and details.** The seller's text as published, in parts, and the facts the exposé lists: parking and its price, bedrooms, bathrooms, heating system and fuel, when the portal listed it. Facts read out of the text (heat pump, refurbishment, KfW standard, a renovation or heating year, a special levy, a reserve) are shown with the sentence they came from. Sentences that say no, or only that something is possible, are skipped. Two of them reach the score and no other: a renovation year, only to fill a gap, and the year the heating was renewed, for the energy score. A special levy or a leasehold named in the text also raises a flag, which changes no score.
- **Building plots from baupilot.com.** A plot is saved as a purchase of land with its price, plot area, place and state, the facts table, the application deadline, the duty to build and what the price includes. The deadline is also stored as a date (`applicationDeadline`, `YYYY-MM-DD`) and the duty as text (`buildingObligation`, at most 300 characters), shown in the plot's facts. A purchase is warned 21 days before the deadline (days counted in Europe/Berlin), told when it has passed, and told of the duty to build. None of this changes a score. A municipal seller (Gemeinde, Stadt, Markt, Landkreis) means no commission; for any other seller it is unknown. Contact names, telephone numbers and e-mail addresses are not read, and no plot plan is stored.
- **Price history.** A step chart and a timeline of the prices you saved, the cuts, and the days on the market. Immowelt's own earlier price has no date, so it is drawn first and hollow.
- **Auto-update, off by default.** The popup can switch on a price check: when you open the exposé of a listing you already saved, the extension sends it to your server, at most once per exposé every ten minutes, and the server records a new price. Nothing else changes, so your corrections stay, and a listing you did not save is never saved this way. When the page says the listing is gone, it reports that instead.
- **Score.** The Data part is the share of core fields a listing states. A building plot is asked only for price, plot area, city and state, so a complete plot gets the full mark. A plot has no score of its own, and neither does a rental. The heating cost uses the fuel the exposé names. A parking space sold with the home is charged taxes and fees and added to the cash needed. The energy score takes one heating adjustment: oil or night storage lower, gas lower, a heating renewed 30 or more years ago lower, a heat pump or district heat higher. A price cut of 1 percent or more (5 percent counts for more) or 120 days on the portal adds one small bonus to the price score, never both, and not for a leasehold. The portal's own estimate and the findings from the text that raise flags change no score. A bought house with no stated condo fee has none, so its monthly cost includes maintenance (scaled by the age of the building), property tax and insurance from the assumptions, and a saved house's monthly total, its budget flag and its rent comparison rise when this ships. A house that states a Hausgeld keeps it and only adds the property tax, because the Hausgeld already covers upkeep and insurance. The defaults are rough, not quotes: about 10 EUR per m² a year for upkeep before the age factor (the usual rule of thumb is around 1 EUR per m² and month), 450 EUR a year property tax and 2.5 EUR per m² a year insurance. Replace them with your own figures. The financing section also shows what is still owed when the fixed-rate period ends and what the payment would be at a rate one and two points higher; these are display only. On the detail view of a purchase, the highest price that still fits your monthly budget and the highest price that still scores 65 ("worth a look") are solved by re-running the analysis at each price. Next to the saved rentals nearby, the desk compares buying with renting over the years you set: the cost that does not come back (interest, upkeep, purchase costs, and what your equity would have earned) against rent, and net wealth after that time. It uses the median cold rent of the rentals you saved in the same city and type and of a similar size, your assumed return, home price change and rent increase, and leaves out selling costs. On a rental the Costs tab turns it round: it prices a similar home from the median price per m² of your saved purchases of the same town, type and size, and compares buying it with renting this one over the same years; without such a purchase there is no block. Rentals are still never scored.

## Assumptions and market figures

**Assumptions** in the desk (on a phone or at medium width, the link at the top of **Settings**) holds everything that applies to every listing: equity, term, budget, target price per m², the purchase fees and the financing rate. **Your money** and **Financing** are open; the sections changed less often show their key figure while closed, and **Market today** shows where the market stands right now. A change is saved when you leave the field or press Enter, and the toast offers Undo.

- **Market rates.** The desk reads the Deutsche Bundesbank's Zinsstatistik and shows the average effective rate for new residential mortgages of 10 years or more, secured by a lien, next to the unsecured rate, the rate on all new business and the rate on existing loans with up to a year to run. It also shows the spread between the secured and the unsecured rate, and the three most recent months. The Bundesbank publishes a new figure each month and marks the newest one as provisional, so the desk says so.
- **Suggestions, not changes.** A market figure is only ever a suggestion. Your score does not move because a statistic was revised. Each field says where its value came from: **yours** (you typed it), **market** (you accepted a published figure, so a later refresh may move it) or **built in** (the shipped value, which a refresh never touches). Press **Use** to accept a figure, or **Keep mine** to take a value back into your own hands. Typing a number makes it yours as well. **Read the market again** refreshes the figures and moves only the ones already following the market.
- **The range.** The Bundesbank's own spread bounds are no longer served, so the range under the interest rate is the range the rate actually moved in over the last twelve months. It is a rough guide, not a quote.
- **Purchase fees.** The notary, land register and the buyer's share of the commission follow the Gerichts- und Notarkostengesetz and § 656c BGB. They are the same in every state, so they are shown with their rule rather than as a market figure, and there is nothing to refresh.
- **Energy prices.** With a Destatis GENESIS account in `.env` (`DESTATIS_API_TOKEN`, or `DESTATIS_API_USER` and `DESTATIS_API_PASSWORD`), the desk reads the average household electricity and gas prices and offers them as the heating rate for those fuels, and the construction price index for the [value estimate](#value-estimate). Without one, there are no electricity and gas prices and no index, and the desk says so. The heating oil price comes from the European Commission's Weekly Oil Bulletin and, like the market rates, needs no account.
- **Heating costs.** The settings hold a rate per fuel, in euro per kWh: electricity, gas, district heat, heating oil, wood and pellets, and one for a home whose heating is not named. The first five cover the eight fuels the analysis knows, because what matters is what burns: a heat pump, an electric heater and night storage all take the electricity rate, and biogas takes the gas rate. Electricity, gas and heating oil have a published household price to accept; the rest are yours to set. A rate you type is never moved by a refresh.

These are published statistics, not quotes and not a valuation. The desk names the publisher and the period next to every figure it shows.

## Value estimate

The detail of a home you might buy carries an estimate of what it is worth, calculated three ways after the German valuation regulation (ImmoWertV): cost (houses only), income and comparison. One leads by the kind of home (cost for a house, comparison for an apartment, income for a multi-family house); they are never averaged. It is an estimate, not a Verkehrswert or an appraisal, and it changes no score, flag or maximum offer. Rentals, plots and leaseholds have none.

It needs figures the exposé does not state, such as the gross floor area, the standard of the building, and for an apartment your co-ownership share. You send them as `valuation` on `PATCH /listings/:id` (or with the MCP `update_listing` tool); the construction price index (2010 = 100) is in **Assumptions**. A method that lacks an input says which. Your own land value and rent win over the Bodenrichtwert and the median of at least three saved rentals.
The desk shows it under **Estimated value** on the **Value** tab of a purchase:

- **At the top**, the leading method's value or range, the asking price against it in words (a price inside a published range is "within" it), and the span over all methods. When the highest figure is more than 25 percent above the lowest, it says that the methods disagree and the estimate is weak.
- **Per method**, the value and its calculation line by line. Each figure that goes in is marked as **yours**, **published** (Bodenrichtwert, Mietspiegel, census rent, district sale prices, ImmoWertV tables), **from tax law** (BewG fallback yield and market factor), **from saved listings**, or from the listing.
- **Gaps**: a method without a value lists what it needs, and each entry opens its field. A missing plot area, living area or year built opens the correction form on the **Property** tab; a missing construction price index opens **Assumptions**.
- **Your figures**, grouped as land, building and market. The co-ownership share can be typed as `225/1000`. Helpers work out the gross floor area (outer length × width per level, with the cellar and a usable attic), the standard level (nine weighted building parts) and the modernisation points. Only the result of a helper is saved.

The Destatis construction price index for residential buildings, converted to 2010 = 100, goes into **Assumptions** → **Market today**. With a GENESIS account (`DESTATIS_API_TOKEN`) the desk reads it from table 61261-0002, converts it, and offers it next to the field with its quarter. It is taken only when you press **Use**, and a refresh moves only an accepted figure; a typed one stays.

Its limits, which the desk states below the figures: it is an estimate from the data entered, not an appraisal; nobody has inspected the home; defects, rights of way and other burdens are not included; and figures from tax law are national averages, so the local expert committee's market report is better. The estimate is not in the shortlist, in Compare or in any score.

Your own rent comes first, then a **rent index**: your copy of a city's Mietspiegel, stored with `PUT /rent-indexes/:id` (format in [`docs/rent-index.md`](docs/rent-index.md)). The server ships no city's figures and contacts no city. A town without its own index can borrow one, with a warning when its census rents differ by 10 percent or more. It is an orientation, not legal advice on a rent increase. The desk loads and shows it: see [Rent indexes in the desk](#rent-indexes-in-the-desk).

With none of these and no three comparable saved rentals, a listing with a point uses the **average net cold rent of existing contracts, census of 15 May 2022**, for the square kilometre it lies in (for homes of its age and size where there are enough). It is not a Mietspiegel, not the ortsübliche Vergleichsmiete and not today's market rent: new contracts usually cost more, so the income value tends to come out low. Enter the local Mietspiegel figure as `valuation.rentEurPerM2`, with its source in `valuation.sourceNote`, to replace it. The table ships with the server, so nothing is asked and no coordinate leaves your machine. Data: © Statistische Ämter des Bundes und der Länder, 2025, [Datenlizenz Deutschland – Namensnennung – Version 2.0](https://www.govdata.de/dl-de/by-2-0), filtered and aggregated (`reference/zensus-2022/SOURCE.txt`).

### Rent indexes in the desk

**Settings** → **Rent indexes (Mietspiegel)** loads the JSON file of a city. Before anything is saved it shows the name, towns and validity, the number of base rows, the lowest and highest rent and every group with its percentages, so you can compare them with the brochure. A file the server refuses is shown with its message and changes nothing. Loaded indexes can be replaced and, after a confirmation, removed.

On a listing's **Value** tab, under the income value, each group of the index is a list (one of these) or checkboxes (any of these) with its percentage. What the listing decides, such as the year built, is shown as filled in; everything else starts as not chosen and counts as 0. A choice is saved at once, and the base rent, percentages, €/m², monthly amount and usual spread are the server's answer. A home outside the index's areas says so and leads to the field for your own rent. A town without an index of its own can use a loaded one, only when you pick it, with a note on whether census rents in the two places were similar.

## Agent & LLM integration

- **Provider setup.** Open **Settings** in the desk (or set `AI_PROVIDER`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` in `.env`) to connect a local OpenAI-compatible server (`http://127.0.0.1:11434/v1` for Ollama, `http://127.0.0.1:1234/v1` for LM Studio) or Anthropic (`https://api.anthropic.com` with a Claude Console API key). Allowed base-URL hosts are `127.0.0.1`, `localhost` (use `localhost` when a local server binds to IPv6 loopback), `host.docker.internal`, `api.openai.com`, and `api.anthropic.com`. API keys saved in the desk require `DB_ENCRYPTION_KEY` and are encrypted at rest; keys set via `AI_API_KEY` in `.env` are kept only in memory and never copied into the database.
- **LLM description extraction.** When AI is configured, **Extract with AI** on a listing (or automatic extraction on save) reads the German exposé text and details into structured facts and fills only missing fields (such as condo fee, refurbishment year, energy class/source, leasehold, or current rent) without overwriting portal-supplied or manually corrected values. When AI is off, the deterministic regex parser runs as before.
- **In-desk chat & Makler inquiry.** **Ask the assistant** (**Ask** below 1200 px) answers questions about the listing on screen, the compared listings or all you saved. On a listing and on Compare it opens as a panel beside the page (a sheet on a phone), and **Open as a full page** keeps the conversation. It answers by calling deterministic server tools (`simulate_analysis`, `compare_listings`, `get_listing`, `list_listings`) so German purchase costs and financing math are never guessed by the model. Each listing detail view also builds a **Due diligence & Makler inquiry** with an English checklist of missing facts and a copy-pasteable German message to the real-estate agent.
- **Model Context Protocol (MCP).** External agents (Claude Desktop, Cursor, Claude Code) can connect either over HTTP at `POST /mcp` (with `Authorization: Bearer $INGEST_TOKEN`) or locally over `stdio` via `npm run mcp`.

## What is not here yet

Trends are the medians of listings you saved. These are tracked as issues:

- A check of the Immowelt rental layout against a real saved rental page (#29).

The "no requests" rule is about portal pages, which nothing fetches. The extension popup does ask GitHub, at most once an hour, whether a newer release zip exists.

## Development

`make test`, `make lint`, and `make typecheck` match the template. See `AGENTS.md` for CI.

## License

AGPL-3.0. Copyright (C) 2026 Björn Hansen.
