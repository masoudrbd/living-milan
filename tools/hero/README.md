# Project-page hero (masoudbanafsheh.com/projects/living-milan/)

"Layered data city": three stacked layers of a 15 x 13 km slice of Milan, drawn in plain WebGL (no libraries), following the
site's Maritime hero pattern (drag / sideways swipe to orbit, touch-action pan-y, gentle auto-rotate, still-image fallback for
reduced motion, Save-Data and weak devices; ?hero=static|3d, ?herot=<s> freezes time for screenshots).

- bake_hero.py  reads the baked city (web/public/city): far ground tiles f/ -> lm-hero-streets.webp (R roads, G water, B green),
                building records in b/ (info section) -> max height + cover per 125 m cell, shapes.json -> metro and tram lines,
                metro interchanges where lines meet. Writes lm-hero.json + lm-hero-streets.webp.
- lbt.py        decoder for the LBT2 tile codec (inverse of tools/bake/codec.py).
- lm-hero.js    the module, published as /projects/living-milan/hero/lm-hero.<version>.js; it loads its data next to itself.
- lm_hero_content.py  copy (EN/IT/FA caption and layer labels) and the hero CSS used by the site page builder.
- still.mjs     renders the fallback stills (hero-3d.webp, hero-3d-rtl.webp, hero-3d-p.webp) from the module.
- shoot.mjs     screenshots + drag / text-selection / console checks.
