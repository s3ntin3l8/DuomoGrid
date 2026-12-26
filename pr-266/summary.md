## Visual check

147 shots (50 scenes) compared: **5 changed** in 3 scene(s), 18 new, 0 removed, 124 identical.

> **Health gate: 12 shot(s) with new findings** (24 new console error(s), 0 new or increased serious/critical axe rule(s)): `gate-expired.desktop.light.png`, `gate-expired.medium.light.png`, `gate-expired.phone.light.png`, `gate-refused.desktop.light.png`, `gate-refused.medium.light.png`, `gate-refused.phone.light.png`, `gate-unset.desktop.light.png`, `gate-unset.medium.light.png`, `gate-unset.phone.light.png`, `unreachable.desktop.light.png`, `unreachable.medium.light.png`, `unreachable.phone.light.png`. `--fail-on-health` fails on these.

| Scene | Result | Where and what |
| --- | --- | --- |
| `gate-expired` | new 3 of 3 | new console error: `Failed to load resource: the server responded with a status of 401 (Unauthorized)` (desktop light, desktop light, desktop light, medium light, medium light, medium light, phone light, phone light, phone light) |
| `gate-refused` | new 3 of 3 | new console error: `Failed to load resource: the server responded with a status of 401 (Unauthorized)` (desktop light, desktop light, desktop light, medium light, medium light, medium light, phone light, phone light, phone light) |
| `gate-unset` | new 3 of 3 | new console error: `Failed to load resource: the server responded with a status of 503 (Service Unavailable)` |
| `gate` | changed 3 of 3 | desktop: 27138 px, area 420×366 at 470,323 (11.3% of the shot), in `form`<br>medium: 27138 px, area 420×366 at 230,273 (19.4% of the shot), in `form`<br>phone: 24460 px, area 342×366 at 24,245 (38% of the shot), in `form` |
| `listing-loading` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes |
| `listing-tab-visit-checklist` | changed 1 of 3 | phone: 4927 px, area 358×44 at 16,717 (0.9% of the shot), in `div.ui-tabs-bar` |
| `settings-desk-card` | changed 1 of 3 | medium: 3987 px, area 76×919 at 8,43 (6.1% of the shot), in `navigation "Main" (nav.desk-nav)` |
| `shortlist-loading` | new 3 of 3 |  |
| `unreachable` | new 3 of 3 | axe `page-has-heading-one` (moderate): 0 → 1 nodes<br>new console error: `Failed to load resource: net::ERR_FAILED` |

**Text changes**

`gate`:

```diff
- paragraph: DuomoGrid
- heading "The desk" [level=1]
- paragraph: Paste the ingest token from the server. Listings stay on that machine.
- text: Ingest token
- textbox "Ingest token"
- button "Open"
+ text: DuomoGrid
+ paragraph: Your own desk for the listings you save.
+ heading "Open your desk" [level=1]
+ paragraph: Paste the ingest token from the server.
+ text: Server token
+ textbox "Server token"
… 3 more changed line(s)
```
