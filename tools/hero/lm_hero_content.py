# -*- coding: utf-8 -*-
# Hero (layered data city) copy for the Living Milan project page, per language.
HERO_V = '20261215a'
HERO = {
 'en': dict(cap='Background: a 15 × 13 km slice of Milan built from the app’s own data, in three layers: OpenStreetMap streets, buildings at their measured heights, and the metro and tram network above them. Vehicles follow the real routes but are illustrative, not live. Drag, or swipe sideways, to turn it.',
            labels='L1 · Streets|OpenStreetMap||L2 · Buildings|measured heights||L3 · Metro + tram|ATM network'),
 'it': dict(cap='Sullo sfondo: una porzione di Milano di 15 × 13 km costruita con i dati dell’app, in tre livelli: le strade di OpenStreetMap, gli edifici alle loro altezze misurate e, sopra, la rete di metro e tram. I mezzi seguono i percorsi reali ma sono illustrativi, non in tempo reale. Trascina, o scorri di lato, per ruotarla.',
            labels='L1 · Strade|OpenStreetMap||L2 · Edifici|altezze misurate||L3 · Metro + tram|rete ATM'),
 'fa': dict(cap='پس‌زمینه: یه تیکه‌ی ۱۵ در ۱۳ کیلومتری از میلان که با داده‌های خودِ اپ ساخته شده، در سه لایه: خیابون‌های OpenStreetMap، ساختمون‌ها با ارتفاع اندازه‌گیری‌شده‌شون، و بالای همه شبکه‌ی مترو و تراموا. وسیله‌ها روی مسیرهای واقعی حرکت می‌کنن ولی نمایشی‌ان، نه زنده. برای چرخوندنش بکشید، یا روی گوشی به پهلو بکشید.',
            labels='L1 · خیابان‌ها|OpenStreetMap||L2 · ساختمان‌ها|ارتفاع اندازه‌گیری‌شده||L3 · مترو و تراموا|شبکه‌ی ATM'),
}
CSS = ('<style id="lm-hero-css">'
 '.lm-hero-stage{min-height:min(92svh,920px);touch-action:pan-y;cursor:grab}'
 '.lm-hero{position:absolute;inset:0;touch-action:pan-y;-webkit-mask-composite:source-in;mask-composite:intersect;'
 '-webkit-mask-image:linear-gradient(#000 0 74%,#0000 100%),radial-gradient(100% 100% at 64% 45%,#000 58%,#0000 100%);mask-image:linear-gradient(#000 0 74%,#0000 100%),radial-gradient(100% 100% at 64% 45%,#000 58%,#0000 100%)}'
 '[dir=rtl] .lm-hero{-webkit-mask-image:linear-gradient(#000 0 74%,#0000 100%),radial-gradient(100% 100% at 36% 45%,#000 58%,#0000 100%);mask-image:linear-gradient(#000 0 74%,#0000 100%),radial-gradient(100% 100% at 36% 45%,#000 58%,#0000 100%)}'
 '.lm-hero-cv{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity 1.4s;touch-action:pan-y;cursor:grab}'
 '.lm-hero-cv.on{opacity:1}'
 '.lm-hero-still{opacity:.92;transition:opacity 1.4s;pointer-events:none}'
 '.lm-hero-stage.is-grabbing,.lm-hero-stage.is-grabbing *{cursor:grabbing!important;-webkit-user-select:none;user-select:none}'
 '.lm-hero-copy{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;pointer-events:none;padding-top:3.5rem;padding-bottom:4rem}'
 '@media (min-width:768px){.lm-hero-copy{padding-top:5rem;padding-bottom:6rem}}'
 '.lm-hero-copy a,.lm-hero-copy button,.lm-hero-copy [data-tap]{pointer-events:auto;-webkit-user-select:none;user-select:none;cursor:pointer}'
 '.lm-hero-lab{position:absolute;left:0;top:0;display:grid;gap:3px;pointer-events:none;opacity:0;transition:opacity 1.2s .4s;font:10px/1.3 "JetBrains Mono",ui-monospace,monospace;letter-spacing:.14em;text-transform:uppercase;white-space:nowrap}'
 '.lm-on>.lm-hero-lab{opacity:.95}'
 '.lm-hero-lab b{font-weight:500;color:var(--accent)}.lm-hero-lab i{font-style:normal;color:var(--muted);letter-spacing:.08em}'
 '[dir=rtl] .lm-hero-lab{letter-spacing:0;text-transform:none;font-family:inherit;font-size:11px;text-align:right}[dir=rtl] .lm-hero-lab i{letter-spacing:0}'
 '@media (max-width:700px){.lm-hero-lab{display:none}}'
 '</style>')
