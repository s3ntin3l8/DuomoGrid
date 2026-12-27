# Rent index (Mietspiegel) format

Many cities publish how to work out the local comparative rent of a home: a base rent by living area (sometimes also by year built), then percentages added or subtracted for features and location. You copy the tables of the cities you care about into your own server as JSON, and the value estimate uses them. A rental's page shows the range from `spread` under its price per m², when the index is its town's own and has not expired.

**The repository holds no city's figures.** Publications often reserve all rights, also for storage in electronic systems, so keep your copy on your own server and do not commit it. The server fetches nothing: no city website or online calculator is contacted. The result is an orientation, not legal advice on a rent increase.

## Example

The city, figures and percentages below are invented.

```json
{
  "id": "testhausen-2025",
  "name": "Invented Mietspiegel of Testhausen",
  "state": "HE",
  "municipalities": ["Testhausen"],
  "validFrom": "2025-01-01",
  "validUntil": "2026-12-31",
  "source": "Invented example",
  "area": { "min": 25, "max": 160 },
  "base": [
    { "areaFrom": 25, "areaTo": 90, "yearTo": 1979, "eurPerM2": 7.5 },
    { "areaFrom": 90, "areaTo": 160, "yearTo": 1979, "eurPerM2": 7 },
    { "areaFrom": 25, "areaTo": 90, "yearFrom": 1980, "eurPerM2": 8.5 },
    { "areaFrom": 90, "areaTo": 160, "yearFrom": 1980, "eurPerM2": 8 }
  ],
  "groups": [
    {
      "key": "type",
      "label": "Type of home",
      "choose": "one",
      "options": [{ "key": "house", "label": "House", "percent": 5, "propertyTypes": ["house"] }]
    },
    {
      "key": "location",
      "label": "Location",
      "choose": "one",
      "options": [
        { "key": "good-location", "label": "Good location", "percent": 7 },
        { "key": "simple-location", "label": "Simple location", "percent": -5 }
      ]
    },
    {
      "key": "features",
      "label": "Features",
      "choose": "any",
      "options": [{ "key": "lift", "label": "Lift", "percent": 3 }]
    }
  ],
  "spread": { "lowPercent": -15, "highPercent": 15 },
  "centre": { "latitude": 50.0, "longitude": 9.0 }
}
```

## Fields

| Field | Meaning |
|---|---|
| `id` | Lower-case letters, digits and hyphens, at most 64. It is also the address: `PUT /rent-indexes/<id>`. |
| `name` | Your name for it. |
| `state` | The state's two letters, such as `HE`. |
| `municipalities` | The town names it covers. They are compared without case, umlaut spelling and punctuation. |
| `validFrom`, `validUntil` | `YYYY-MM-DD`, both days included. |
| `source` | Where the figures come from: text or a link, at most 500 characters. |
| `area` | `min` and `max` living area in m². |
| `base` | Rows of `areaFrom`, `areaTo`, `eurPerM2` (1 to 60), and optionally `yearFrom` and `yearTo` (both included). |
| `groups` | `key`, `label`, `choose` (`one` or `any`) and `options`. |
| `options` | `key`, `label`, `percent` (-60 to 100), and optionally `yearFrom`, `yearTo`, `propertyTypes` (`apartment`, `house`, `multi`, `other`). |
| `spread` | Optional. `lowPercent` (-60 to 0) and `highPercent` (0 to 100) around the result. |
| `centre` | Optional. The middle of the city, for the comparison below. |

- A row covers `areaFrom <= area < areaTo`; the row ending at `area.max` includes it. The rows must cover the whole range exactly once, and every area must cover the same years. An overlap or a gap is refused, and the message names the place.
- Option keys are unique across the whole index, because a listing stores them as one list.
- Unknown keys are refused. At most 1,000 rows, 30 groups, 60 options per group, and 20 stored indexes.

## Calculation

`base × (1 + sum of percentages / 100)`, rounded to cents. The percentages are added up first, not multiplied one after another. In the example, a house of 95 m² built in 1995 with a good location gives 8 × 1.12 = 8.96 EUR/m².

- An option with `yearFrom`, `yearTo` or `propertyTypes` is chosen from the listing. Every other option counts only when you chose it. In a `choose: "one"` group your choice goes before the listing's, and two options that could both be chosen from one listing are refused.
- A group with nothing chosen counts as 0 and is named in `assumed`. So is a group with a year option when the year built is unknown.
- There is no value, only a reason, when the area is missing or outside the range, when the base rent needs a year built that is missing or not covered, and for a multi-family house, whose living area is the whole building's.
- An expired index is still used and marked `expired`.

## Storing and using it

The desk does this under **Settings** → **Rent indexes (Mietspiegel)** and on a listing's **Value** tab. The same over the API:

```sh
curl -X PUT "$DUOMOGRID/rent-indexes/testhausen-2025" \
  -H "Authorization: Bearer $INGEST_TOKEN" -H "content-type: application/json" \
  --data @testhausen-2025.json
```

`GET /rent-indexes` lists them and `DELETE /rent-indexes/<id>` removes one.

A listing whose state and town the index covers gets it without doing anything; of several, the one valid today (else the one that expired last). You choose the home's features with `PATCH /listings/<id>`, or the MCP `update_listing` tool:

```json
{ "valuation": { "rentIndex": { "id": "testhausen-2025", "options": ["good-location", "lift"] } } }
```

An unknown option is refused. If a newer index no longer has a stored key, the key is ignored and listed in `ignored`.

For a town without its own index you can pick one the same way. The result then says `borrowed: true` and names the city, because rents there can differ. A town with its own index takes no other one.

## Is borrowing fair?

For a borrowed index with a `centre`, the server compares the census rents (net cold rent of existing contracts, May 2022) around the listing's point and around the centre: the 3 × 3 square kilometres, weighted by their rented flats. `rentLevel.differencePercent` is here against there, and `warning` is true from 10 percent either way. It only warns; the borrowed rent is never scaled. `rentLevel` is `null`, meaning not compared, without a point, a centre or the census table, or with fewer than 100 rented flats on either side.
