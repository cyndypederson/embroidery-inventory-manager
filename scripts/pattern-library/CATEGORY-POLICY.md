# Embroidery category policy

Rules for sorting PDFs under `My Drive/Embroidery`. Automated routing lives in `lib/pattern-routing.js`; overrides in `_catalog/CATEGORY-OVERRIDES.csv`.

## Hybrid layout (June 2026 + inventory subpaths)

**Preferred** over restoring the full Oct 10 inventory tree.

| Source | Role |
|--------|------|
| **`lib/june-layout.js`** | Priority: **floral** (filename or PDF text) → **Florals and Plants**; **pumpkins / bats** (filename or PDF text) → **Fall & Halloween**; else **cottage / cottage core / cottagecore** (filename or PDF text) → **Cottage Core**; **1110_mini_embroidery**-style files stranded in **Cottage Core/** (no cottage in name) → **Florals**; other misfiles in **Cottage Core/** evicted by theme; cozy **room / clothing placement** PDFs **stay**; people bundles & misfiled people in **Animals** → **Characters**; **Enchanted Girlhood** → **Baby & Kids**; **Modern Folk_005** in Animals → **Florals and Plants** |
| **`PATTERN-INVENTORY.csv` (Oct 10)** | When the **top folder matches** June routing, keep **deeper subpaths** (e.g. `Animals/Birds/…`, `Books/Satin Stitch Embroidery/…`) — not a blind restore of every path |

```bash
npm run pattern-lib:embroidery:hybrid-layout        # dry-run
npm run pattern-lib:embroidery:hybrid-layout:apply  # apply on Drive
```

The old **`apply-golden-layout`** (full Oct 10 paths) remains available but is **not** the default policy.

## Letters

**Alphabet, monogram, and letter-themed embroidery** — including floral/animal/holiday *letter* sets and alphabet corner bookmarks. Routed by `lib/letter-patterns.js`; audit with `npm run pattern-lib:embroidery:audit-letters:live`, apply with `npm run pattern-lib:embroidery:move-letters`.

Themed bookmarks that are **not** alphabet (snowflake, zodiac, floral scene) stay in their visual category.

## Characters

**TV, film, and named pop-culture IP only** — not generic illustrated people.

- Yes: Gilmore Girls gazebo, Labubu, Schitt's Creek, Disney-style named titles
- No: “girl with cherries,” vintage lady portraits, generic line-art women

Generic people patterns are **spread by theme** (fruit → Food, florals → Florals and Plants, etc.).

## Books

- **Literary quotes** (text-forward, book titles as quotes) → `Books/Quotes/`
- **Book scene / book-lover art** (covers, bookshelves, Night Circus, Hobbit motifs) → `Books/` (top level)

## Love

**Self-care and daily affirmations** — not snark, not literary quotes.

- Examples: `*_affirmation.pdf`, “you are enough,” gratitude/choose joy bundles

## Snarky

**Profanity, sarcasm, subversive or mean quotes** — not affirmations, not Winnie the Pooh, not cute ghosts, not cowboys.

- Examples: `EP_01_HomeSweetfckingHome.pdf`, true-crime snark, “ew people”

## 4th of July

**USA / patriotic** symbols and themes (flag, liberty, eagle, 1776, independence).

- Not generic “American flower” unless clearly patriotic
- **Not** St. Patrick’s Day (Irish / shamrock / leprechaun) — see Spring & Summer

## Spring & Summer

**Spring holidays and warm-weather themes** — Easter, St. Patrick’s Day, beach/summer when no stronger match.

- St. Patrick’s gnomes and shamrock patterns belong here, not Winter & Christmas or 4th of July
- Generic **gnomes** with no holiday cue → `Fantasy & Gothic` (see `gnome-match.js`)

## Contextual

- **Ghosts**: cute or Halloween-forward → `Fall & Halloween`
- **Cowboy / boots**: floral cowboy → `Florals and Plants`; western scenes → `Adventure & Travel` when no stronger match
- **Holiday**: existing `holiday-match` / season folders unchanged

## Examples

| File / theme | Target |
|--------------|--------|
| `NightCircus.pdf` | `Books/` |
| `FloralGilmoreGirlsGazeboEmbroideryPattern-compressed.pdf` | `Characters/` |
| `1203_girl_and_cherries.pdf` | `Food/` or `Florals and Plants/` (by dominant keyword) |
| `14_affirmation.pdf` | `Love/` |
| `EP_06_SnarkyQuotes.pdf` | `Snarky/` |
| `155A-lady-liberty.pdf` | `4th of July/` |

## Commands

Dry-run proposed moves:

```bash
PATTERN_LIBRARY_ROOT="…/My Drive/Embroidery" node scripts/pattern-library/narrow-category-layout.js
```

Apply after reviewing `_catalog/proposed-category-moves.csv`:

```bash
node scripts/pattern-library/narrow-category-layout.js --apply --only Snarky
```
