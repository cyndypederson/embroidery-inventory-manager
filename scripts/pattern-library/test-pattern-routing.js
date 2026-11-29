#!/usr/bin/env node
const assert = require('assert');
const { proposeTargetRelPath } = require('./lib/pattern-routing');

const fixtures = [
  {
    basename: 'EP_01_HomeSweetfckingHome.pdf',
    expectTop: 'Snarky',
  },
  {
    basename: 'NightCircus.pdf',
    expectTop: 'Books',
  },
  {
    basename: 'FloralGilmoreGirlsGazeboEmbroideryPattern-compressed.pdf',
    expectTop: 'Characters',
  },
  {
    basename: '14_affirmation.pdf',
    expectTop: 'Love',
  },
  {
    basename: '1203_girl_and_cherries.pdf',
    expectTop: 'Food',
  },
  {
    basename: '155A-lady-liberty.pdf',
    expectTop: '4th of July',
  },
  {
    basename: '10_ghost_girl.pdf',
    expectTop: 'Fall & Halloween',
  },
  {
    basename: 'IWILLPDFPATTERN.pdf',
    expectTop: 'Snarky',
  },
  {
    basename: '28_quotes.pdf',
    expectTop: 'Books',
  },
  {
    basename: '1150_st_patricks_gnome.pdf',
    expectTop: 'Spring & Summer',
  },
  {
    basename: 'ToddandMargoEmbroideryPattern.pdf',
    expectTop: 'Snarky',
  },
  {
    basename: 'Witch Cottage - A4.pdf',
    expectTop: 'Cottage Core',
  },
  {
    basename: '19_floral_cottage_tracing_pattern.pdf',
    relPath: 'Cottage Core/19_floral_cottage_tracing_pattern.pdf',
    expectTop: 'Florals and Plants',
  },
  {
    basename: 'Cottagecore_003.pdf',
    relPath: 'Cottage Core/Cottagecore_003.pdf',
    expectTop: 'Cottage Core',
  },
  {
    basename: 'cottagecore_creatures_004.pdf',
    relPath: 'Cottage Core/cottagecore_creatures_004.pdf',
    expectTop: 'Cottage Core',
  },
  {
    basename: 'opaque_shop_name.pdf',
    relPath: 'Florals and Plants/opaque_shop_name.pdf',
    pdfTitle: 'Cottage Core Embroidery Pattern',
    expectTop: 'Cottage Core',
  },
  {
    basename: 'cozy_home.pdf',
    relPath: 'Cottage Core/cozy_home.pdf',
    pdfTitle: 'Floral wreath cottage core',
    expectTop: 'Florals and Plants',
  },
  {
    basename: '1110_mini_embroidery.pdf',
    relPath: 'Cottage Core/1110_mini_embroidery.pdf',
    expectTop: 'Florals and Plants',
  },
  {
    basename: '8_pumpkins_and_bats.pdf',
    relPath: 'Cottage Core/8_pumpkins_and_bats.pdf',
    expectTop: 'Fall & Halloween',
  },
  {
    basename: '1122_bathroom.pdf',
    relPath: 'Cottage Core/1122_bathroom.pdf',
    expectTop: 'Cottage Core',
  },
  {
    basename: '1_jeans_pocket.pdf',
    relPath: 'Cottage Core/1_jeans_pocket.pdf',
    expectTop: 'Cottage Core',
  },
  {
    basename: 'softcore_aesthetics_003.pdf',
    relPath: 'Cottage Core/softcore_aesthetics_003.pdf',
    expectTop: 'Characters',
  },
  {
    basename: 'Softcore Aesthetics_003.pdf',
    expectTop: 'Characters',
  },
  {
    basename: '123F-cat-girl.pdf',
    relPath: 'Animals/General/123F-cat-girl.pdf',
    expectTop: 'Characters',
  },
  {
    basename: '13_purple_floral_letter_m.pdf',
    relPath: 'Florals and Plants/13_purple_floral_letter_m.pdf',
    expectTop: 'Letters',
  },
  {
    basename: '1_bookmark_corner.pdf',
    relPath: 'Books/1_bookmark_corner.pdf',
    expectTop: 'Letters',
  },
  {
    basename: '6A-bookmark-snowflake-pattern.pdf',
    relPath: 'Books/6A-bookmark-snowflake-pattern.pdf',
    expectTop: 'Books',
  },
];

let failed = 0;
for (const fx of fixtures) {
  const rel = fx.relPath || `Snarky/${fx.basename}`;
  const r = proposeTargetRelPath({
    basename: fx.basename,
    relPath: rel,
    pdfTitle: fx.pdfTitle,
  });
  const top = r.targetRel.split('/')[0];
  try {
    assert.strictEqual(top, fx.expectTop, `${fx.basename}: got ${top} (${r.reason})`);
    console.log(`OK ${fx.basename} → ${r.targetRel}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL ${fx.basename}: expected ${fx.expectTop}, got ${top} (${r.reason})`);
  }
}

if (failed) process.exit(1);
