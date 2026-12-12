# Funny Wildlife

A plain, ad-free gallery of every winner of the [Comedy Wildlife Photography Awards](https://www.comedywildlifephoto.com/), 2015 to now. Pick a year, filter by award, click a photo to see it full screen.

Unofficial fan project. Every photo belongs to the photographer credited with it. Photos are copied from comedywildlifephoto.com into `photos/` and served from here, because loading them straight from their site was unreliable. Each one keeps its original address as `orig` in `data/winners.json`.

## Run it locally

The page loads its data with `fetch`, so it needs a web server rather than opening the file directly:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

- `index.html`, `assets/app.js`: the gallery. No build step, no dependencies.
- `about.html`: the competition, credits, sources and links to the original.
- `assets/style.css`: all styles, light and dark. All text is set in [Faculty Glyphic](https://fonts.google.com/specimen/Faculty+Glyphic) by Koto Studio (SIL Open Font License), loaded from Google Fonts.
- `assets/share.jpg`: the 1200×630 link-preview image, using “High Five” by Mark Meth-Cohn (2025 overall winner).
- `data/winners.json`: every year, entry and photo.
- `photos/<year>/`: the photos themselves.
- `tools/fetch-photos.py`: downloads any photo whose `src` is still a web address into `photos/<year>/` and points `src` at the copy.

## Adding a year

Add an object to `years` in `data/winners.json` (order doesn't matter, the newest year shows first):

```json
{
  "year": 2027,
  "source": "https://www.comedywildlifephoto.com/gallery/finalists/2027_winners.php",
  "story": "https://www.comedywildlifephoto.com/gallery/...-winners.php",
  "entries": [
    {
      "id": "jane-doe-some-title",
      "photographer": "Jane Doe",
      "country": "UK",
      "title": "Some Title",
      "url": "https://janedoe.example",
      "awards": [{ "kind": "overall", "label": "Overall Winner" }],
      "photos": [{ "src": "https://www.comedywildlifephoto.com/images/gallery/…_p.jpg", "w": 1600, "h": 1067 }]
    }
  ]
}
```

- `kind` is one of `overall`, `category`, `peoples`, `runnerup` or `hc` (highly commended). It decides which section an entry appears in; `label` is what's shown.
- `story`, `country`, `title` and `url` are optional. `url` turns the photographer's name into a link to their own site.
- A portfolio is one entry with several `photos`; each photo can carry its own `title`.
- `w` and `h` are the image's pixel size, from `data-size` on the official gallery page. They keep the layout from jumping while photos load.
- `id` must be unique within the year. It's used in links like `#2026/p/jane-doe-some-title`.

Then run `python3 tools/fetch-photos.py`. It downloads the new photos into `photos/<year>/`, changes each `src` to the local copy and keeps the web address as `orig`. Photos already downloaded are skipped.

## Links

- `#2026`: a year
- `#2026/categories`, `#2026/highly-commended`, `#2026/overall`: one section of a year
- `#all`: every photo from every year on one page, newest year first
- `#2026/p/<id>`, `#2026/p/<id>/3`: one photo open full screen (the number picks a photo in a portfolio)

## Deploy

GitHub Pages, deployed from the root of the `main` branch. There's no build, so a push is a deploy.
