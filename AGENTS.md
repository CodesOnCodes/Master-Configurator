# Maison Hardman: made-to-measure suit configurator

Read this file first. It holds the decisions already made. Do not re-open them without asking the owner.

## What this is
A React (Vite) web app where a customer designs a suit and sees it update live: jacket style, buttons, lapel, lapel width,
fabric, tie, fit, sizing, price and an order summary. The owner is in Accra, Ghana, has no photographer or 3D artist, and
builds the images with AI.

## How the preview works (layered pictures, not 3D)
- Each jacket variant is ONE image of a model wearing a grey suit. The browser recolours the grey cloth (and the tie) in a canvas.
- Recolouring lives in `src/recolor.js`. It keeps only the photo's light and shadow and multiplies the new colour onto it in
  linear light. Nothing is added on top, so shadows keep the colour of the cloth. Tuning knobs at the top: SHEEN, SHADOW_FLOOR,
  MAX_SHADE, EDGE_SHADE, DEPTH, and for the cloth's look MELANGE, CLOUD, SILVER, SHADOW_GREY, DRAPE.
- Shadows on every cloth (`depthCurve`): the eye reads a fold by how much darker it LOOKS, not by the ratio of light,
  so the photo's ratio alone left dark cloths (navy, burgundy, black) nearly flat, their shadows the cloth's colour
  painted on. Each cloth's shade is raised to the power (photo's cloth brightness / this cloth's)^(1/3) (MATCH,
  within DEPTH_MIN 0.9 .. DEPTH_MAX 1.9), so it shows the photo's own steps of lightness, then scaled so the
  cloth's average stays its colour. SHEEN 0.7 and MAX_SHADE 1.6 (were 0.4 and 1.35: that flattened the broad light
  on the chest and sleeves too, not only the shine); deep folds lose some colour below shade 0.7 (SHADOW_GREY).
- The cloth is painted as woven wool, not one flat colour: each fabric in `FABRICS` has `color` (main yarn) and `yarn`
  (second yarn), mixed at fibre scale with faint cloudiness; highlights go slightly silvery, deep folds lose a little colour.
  Keep fabric colours muted, as real suitings are (saturated colours are what made the old ones look fake).
- Each variant has a mask (`<key>.mask.png`): R = suit cloth (jacket + trousers), G = tie, B = outline flag, A = 255.
  Hair, skin, shirt and shoes are NOT in the mask and must never be recoloured.
- Jacket and trousers can be cut from two cloths. Each on-model variant also has `<key>.parts.png` (greyscale, 255 =
  trousers, 0 = jacket, one-pixel soft seam; a new file beside the picture and mask, which are unchanged), made by
  `tools/split_parts.py` (watershed between jacket and trouser seeds, then shape rules: the arch between the fronts only
  widens downward, jacket above trousers in every column, the clearer front mirrored onto the fainter one).
  Run:  `npm run parts` (`--only key1,key2`) after `tools/process_model.py` changes a picture, then check the seam by eye.
  In the garment view the trousers are everything right of the report's `split`.
- Other models (people): one AI image per model, made from the raw master with only face, head, hair, neck and
  hand skin changed (`docs/prompts/model_people_prompts.md`). `tools/process_people.py` aligns it on the SUIT (not
  the head, so fuller hair does not shrink him), keeps the head/neck/collar and hands as a layer
  (`src/assets/people/<id>.webp`, cloth pixels filled from their neighbours), writes `zone.png` (R head, G left
  hand, B right hand, 0 on the master's cloth and tie), `fit.json` (each variant's head and hands shift against the
  master, a few px) and `report.json` (chip colour, warnings). Run:  `npm run people -- "<folder>"` (`--only`,
  `--clean`); after new jackets only `--fit-only` (no folder) to refit every jacket's head and hands. The page (`src/people.js`, `paint`'s `person` argument) lays the layer over the jacket picture,
  but only the PERSON changes: the picture's skin, hair, dark shadows and soft outline give way to the layer's skin,
  hair or background. The picture keeps its own cloth and tie (and the tie's red fringe), its shirt and collar (each
  jacket picture draws its collar to meet its own lapels; where both show shirt the picture's wins), and within
  4 px of its cloth its jacket-grey edge pixels (the cloth mask stops a few px inside the jacket's edge).
  The model is a viewing choice, not part of the order; names in `PEOPLE_LABELS` (`src/config.js`). The Model chips
  sit at the bottom right of the picture's frame (see Layout in the code map).
- Patterns are drawn procedurally: pinstripe / chalk stripe (a pinstripe with a wider `period`, `lineWidth`, `soft`),
  windowpane (`check`), Prince of Wales (`glen`, with an `over` overcheck colour) and `herringbone`. Lines are fine, soft, slightly broken chalk lines (`period`, `lineWidth`,
  `alpha` per fabric are optional). They shift a few pixels across folds (DRAPE, from a blurred copy of the shading), but do
  not follow the true body curvature or the lapel's angle (known limit).
- "The garment" view (`src/components/Garment.jsx`) shows the same jackets as ghost-mannequin product photos, jacket and
  trousers floating apart, with a loupe, detail points and live cloth + lining choices. Same recolouring; there the mask's
  G channel is the inside lining (painted the way the tie is), and buttons are tonal, as on the model.
  Its choices sit in one bar under the picture (owner's request: simpler, less crowded): tabs Cloth (Jacket when the
  trousers or waistcoat differ) | Trousers | Waistcoat (with one ordered) | Lining, each showing its current pick; only
  the open tab's flat swatches show, by collection; the price on the right. On phones the bar stacks and the swatches
  wrap (with five tabs they tighten and a long pick ends in an ellipsis).
  Front / Back (pill at the top of the salon): from behind, the jacket comes from `src/assets/ghost/back/jacket__<vent>`
  and the trousers from `trousers__<fit>_<cuffs>_<backPockets>` (each picture keeps only its own half; mask R cloth,
  G 0, B outline), made by `tools/process_ghost_back.py` from the owner's 7 back pictures (`npm run ghost-back --
  "<folder>"`; names in its SOURCES table; aligned to the front ghost master, each half to the back master's).
  Flap pockets with slim or cuffed trousers were not generated: the flap picture's two pockets are laid on.
  A 4th tab, Back, chooses the vent and back pockets (and turns to the back); the Lining tab turns to the front.
  Back detail points: the vent, the back seam, the back pockets.
  Mask gaps (`ghostGaps` in `recolor.js`, browser only): opaque pieces the masks left as neither cloth nor lining
  (a grey band along the top of every jacket's neck, the dark lining hem at the foot of single-breasted openings,
  black specks in deep shadow, the waistcoat's back neck) take the side they belong to: on the jacket the collar
  band (mid grey) is cloth and a dark piece goes to the side it touches more; on the waistcoat, the satin back.
  Light pieces (buckles' metal) stay as photographed. `liningNotch`: the neck lining is symmetric, and where one
  side's edge falls more than 6 px short of the other's mirror (`double_6_notch_standard`: the cloth bit 12 px into
  the lining for 20 rows) the cloth there becomes lining. (Turning lining pixels as light as the cloth into cloth
  was tried and dropped: the lit satin at a corner is as light, and a tan patch appeared in the lining.)

## Views: Front / Back and Jacket on / off
- Pictures in `src/assets/views/` (webp + mask + parts, 1024x1536, all lined up with the front jacket master), made by
  `tools/process_views.py` from the owner's images (names in its SOURCES table; raw back masters are 832x1248, the
  variants 1024x1535: the tool aligns by head-top to shoe, then a shift search on the shoes and head):
  `back_jacket__<vent>`, `front_trousers__<fit>_<pleats>_<cuffs>`, `back_trousers__<fit>_<cuffs>_<backPockets>`
  (keys are the option ids in `src/config.js`). Combinations the owner did not generate are joined by the tool:
  pleats + cuffs (pleated top above the knee, cuffed legs below) and flap pockets + slim / cuffs (the flap
  picture's seat laid on). `report.json` (alignment, belt rows, hem, vent slits), `fit.json` (head and hands
  shift, for the other models). Masks as the jackets'; back jacket parts split at the hem; vent slits are left out
  of the cloth so they stay dark. Silhouette: background within 8 of pure white (the jacket tool's looser rule let
  white shirts leak into the background).
- `src/views.js` picks the picture. With the jacket on and trousers other than regular / flat / plain hem, the
  jacket picture's legs below the jacket come from the matching no-jacket picture (`loadDressed` in `recolor.js`:
  below each column's lowest jacket pixel and the belt, outside 4 px of the jacket). The back of the jacket is the
  same for every lapel, button and style; the jacket covers the back pockets.
- Front <-> back is shown as a turn (`TURN_STYLE` in `Preview.jsx`, CSS `turn-out` / `turn-in`): the old side
  narrows toward the man's centre line and darkens a little, the new side opens out of it (about 0.9 s). Chosen
  by the owner over a soft cross-fade (`TURN_STYLE = 'fade'`). Reduced motion: a plain switch.
- The controls float at the top right of the picture's frame. The Trousers step takes the jacket off; choosing a vent turns
  the model to the back, back pockets to the back with the jacket off, pleats to the front with the jacket off.
  The other models from behind: one AI back image each (`model_back_people__<id>`), turned into a head-and-hands
  layer by `tools/process_back_people.py` (`npm run back-people -- "<folder>"`; needs `npm run views` first) into
  `src/assets/people/back/` (layer, zone, fit for every back picture, report). `loadPerson(id, side)` in
  `src/people.js`; Back is disabled only for a model without a back layer.
- Silhouette of the view pictures: enclosed near-white gaps (between the legs, arms and body, hand and leg) are
  background unless the shirt surrounds them on every side (then they are a shirt highlight); not above 20% of the
  height (the collar).
- Trousers at the belt (`trousers_top` in `process_views.py`): the belt is found whole (its near-black leather
  with gaps closed: sheen, stitching, loops, buckle), and the cloth runs up to its own lower edge per column;
  the belt loops are cloth (light, even pieces that span the belt and run down into the trousers; the buckle's
  metal is not). Known: a loop in deep shadow (front, right side) stays grey.
- Hems (`trim_hems` in `process_model.py`, used by both tools): per leg, the cloth runs down through the
  cuff's lower fold and stops at the first break, held to a few px of the leg's median hem, so the shoe's grey
  shoulder and the backdrop behind the ankle are never cloth. The 30 jacket masks were fixed in place with
  `python3 -I tools/trim_hems.py` (R channel only, parts set to trousers below 80% of the height).

## The jacket worn open
- 30 pictures of the jackets worn unbuttoned (single 1/2/3, double 4/6 x notch / peak x slim / standard / wide; no
  shawl), from the owner's `model_front_open__<key>.png`, made by `tools/process_open.py` (`npm run open --
  "<folder>"`, `--only`) into `src/assets/open/<key>` (webp + mask + parts, same channels and keys as the jackets,
  lined up with the master: head-top to shoe, then the scale and shift whose silhouette best matches the buttoned
  picture of the same key, the front left out; `report.json`). Then `npm run buttons -- --only open`,
  `npm run pockets -- --open-only`, `npm run people -- --fit-only` (fits stored as `open/<key>`).
- Masks: the belt in the opening is not cloth (its loops are; its width stops where the shirt above or the lit
  trousers below stop, as the fronts' dark lining beside it is as dark as its ends); the shirt's grey shading
  above it is not cloth. The inside of each front (the photo's dark satin lining) IS cloth: painted in the
  jacket's colour with the photo's shading. Over it lies the LINING (owner's request): `<key>.lining.png`
  (greyscale, 255 = the satin; new files beside the picture, mask and parts, which are unchanged), made by
  `tools/open_lining.py` (`npm run open-lining`, `--only`, `--sheet <dir>` for overlays to check by eye). Found
  automatically it was not reliable (the satin's lit folds, the crevice beside it and the parts seam look alike),
  so each strip is traced by eye (`OPEN_LINING`: rows (y, x_left, x_right) per front), then snapped to the
  picture, carried on up and down along its own slope while it stays satin (above, fading in over 24 rows, as
  the satin narrows into the shadow under the lapel; below, while the front is beside it), grown outward through
  the shadowed satin beside the front's edge (row extents evened out), and into the crevice the parts file gave
  the jacket. The medium-grey band along the front's edge is the facing (cloth), not lining. Fronts showing only
  shadow are left out (double_4_notch_slim, double_4_peak_slim, double_4_peak_wide, single_1_notch_slim,
  single_3_notch_slim, the left fronts of double_4_notch_standard and single_1_notch_wide). In the browser
  (`raw` in `recolor.js`) lining pixels are the jacket's, whatever the parts file says (its seam cut into the
  right fronts' lining in steps, and the trousers' cloth showed there), and `paint` lays the chosen lining over
  the cloth there (flat, as the garment view's, shaded against the lining's own average: `liningShade`;
  Midnight in its chip colour). Known: above the belt the satin is not traced to its top (it fades out).
- Parts (`split_open`): `split_parts`' watershed runs down one side of an open jacket, so its seeds come from the
  buttoned picture's own jacket (away from the opening) and the lit trousers under the belt; every big piece of
  jacket is kept (two fronts).
- Buttons: the double-breasted fronts' buttons are found and painted in their finish; the single-breasted ones sit
  edge-on on the left front's edge (3-5 px) and stay as photographed.
- Page: an "Open" toggle beside Jacket (`Preview.jsx`; a viewing choice, not part of the order), from the front with
  the jacket on; disabled for the shawl lapel. `pictureFor(..., open)` in `src/views.js` takes the `open` set.
  The open pictures' trousers have a higher rise: their belt ends some 20-45 px above the no-jacket pictures'
  (`belt_bottom` per picture and `_views_belt_bottom` in `open/report.json`). So other legs start below the open
  picture's own belt (and the no-jacket picture's belt + 24); the side adjusters' band is moved up onto this belt
  (`band.dy` in `loadDressed`; only its cloth, from the band's first cloth row down; the belt left beside the fronts
  becomes trousers in shadow); under a waistcoat the belt's rows take the waistcoat picture's trousers. The opening
  for the waistcoat runs between the two fronts only (`bigPieces`: jacket specks about the belt ended rows short, a
  dark streak), each side smoothed over 7 rows, inward only (dark lining pixels outside it stay, shirt does not).
- Pockets on the open jacket: the flaps show foreshortened (about 40 x 44 px against the master's 65 x 50) and sit
  a little differently in each picture, so `process_pockets.py` (`open_targets`) finds each flap by matching the
  flaps of `single_2_notch_standard`'s open picture, measured by eye (`OPEN_REF_FLAPS`), on brightness less its
  broad light (backdrop and dark lining filled with cloth), and stores `[dx, dy, gain, score, kx, ky]`; three flaps
  half behind the arm are measured by eye (`OPEN_BY_EYE`). The page scales the patch about the old pockets' centre
  (`scalePatch` in `recolor.js`) and keeps the patch's own weave inside the old flap at its own contrast (raising
  it made blotches on the squeezed patch).

## The garment worn open (garment view)
- 30 product shots of the jacket worn open (same keys as the on-model open set; no shawl), from the owner's
  `jacket_open__<key>.png`, made by `tools/process_ghost_open.py` (`npm run ghost-open -- "<folder>"`, `--only`) into
  `src/assets/ghost/open/<key>` (webp + mask, the ghost set's canvas and channels: R cloth, G lining, B outline;
  `report.json`). Aligned as `process_ghost.py` does, then a scale and shift search for the trousers' best silhouette
  match with the buttoned product shot of the same key (0.96-0.97, as the buttoned set's own range). Then
  `npm run buttons -- --only ghost_open`, `npm run pockets -- --open-only`.
- Lining: `process_ghost.masks` with `centre_frac` 0.3 (the buttoned set keeps 0.2; 0.38 took the fronts' shadowed
  sides in rectangles), then `close_lining`: gaps up to 160 rows between lining above and below (the satin's lit
  folds at the hem, the lit satin round an inside pocket; its welt evened out first) darker than 0.36 are lining,
  each row runs on sideways through satin darker than 0.26, at most 40 px (lighter or further ran into the facings
  in streaks); beside the inside pocket (right front, 25-48% of the height) the right end runs on through satin up
  to 0.31, at most 30 px (bars of cloth showed beside the welt); and lining as light as the facing (0.40 up), joined
  to the cloth, in the top 28% is cloth (blocks at the neck).
  Known: on a few pictures the lining takes the facing's shadowed turn, a strip a few px wide (trimming it back
  to the crease, peeling light pixels off the edges and smoothing the edges over rows were tried and dropped:
  each left steps or blocks along the opening). Here the inside of the open fronts IS painted in the chosen
  lining colour (the inside pocket's welt and label with it).
- Buttons: the double-breasted fronts' (`ghost_open` in `find_buttons.py`: dark discs on the fronts within 175 px of
  the opening's centre, taken as rows of mirrored pairs with even spacing, a button seen on one side only looked
  for at the mirror place); single-breasted ones are seen edge-on and stay as photographed.
- Pockets: the fronts swing out, so the flaps show foreshortened at their outer edges (about 40 x 54 px against
  the buttoned product shot's 70 x 63) or not at all. `process_pockets.py` (`ghost_open_targets`) finds each flap
  by matching `single_1_notch_slim`'s, measured by eye (`GHOST_OPEN_REF_FLAPS`), with a scale search, as the
  on-model open set; flaps half round the edge are measured by eye (`GHOST_OPEN_BY_EYE`), and a side with no flap
  (`single_1_notch_wide`'s fronts curl round both) is stored as null: the page leaves it as photographed.
- Page: an "Open" pill beside Front / Back in the garment view (`Garment.jsx`, a viewing choice), from the front;
  disabled for the shawl lapel and from behind; the buttons' detail point moves out onto the right front. The trousers half, the side adjusters and the waistcoat work as
  with the buttoned jacket.

## Shirt colour and backdrop (in the browser, `src/recolor.js`)
- `shirt` option (`SHIRTS` in `src/config.js`, free (confirmed by the owner), Shirt & tie step, in the order spec). `shirtMap` finds the
  shirt in any on-model picture: light neutral pixels that are not cloth or tie, between 11% and 64% of the
  height, grown from the bright shirt into its shading; pieces with little bright shirt (buckle) are dropped,
  and pieces nearly all pure white below the collar are backdrop. Small cuff pieces (48-56% of the height) count
  if they are light and run along the sleeve. Painted as colour x the shirt's own shading (linear light); pixels
  the other model's layer drew are skipped, except its own light shirt next to this one (a cuff sliver). Also
  shirt: the shirt's drawn seams inside it, the grey hem fringe touching a thin cuff, its neutral edge pixels in
  full, the share of a tie-edge pixel the tie leaves. Not shirt: a thin light line along the jacket's outline
  (it crept over the shoulders). Where another model's wrist is narrower than Model 1's under a cuff, the cuff
  runs on (light grey, then coloured) instead of a hole. The garment view has no shirt.
- Ties (`TIES`, 16 muted silks, free) are all painted, the default `red` (Claret) too: matte woven silk
  (`tieColor`: TIE_SHEEN, TIE_GRAIN, a fine twill), not the photo's satin. The garment view's lining is flat.
- `outlineToCloth` (on-model and view pictures, not the garment view; fixes the masks in the browser, the files
  are unchanged): the grey outline pixels the cloth mask leaves (between cloth and backdrop, above the shoes),
  the lapels' grey edge line beside the shirt, the dark shadow between a hand and the jacket and pinholes inside
  the cloth become cloth; dark claret joined to the tie (the knot's shadowed side under the collar's point, which
  the tie mask missed) becomes tie; the tie's red fringe (within 5 px) is split into its tie share and a neutral
  rest (the shirt colour), so a navy or black tie has no red or pink rim. With another model, the person swap
  keeps the picture's tie-edge pixels and the neutral shadow within 3 px of the tie, never draws the layer's own
  red tie edge or its red glow within 10 px of the tie, and keeps the shirt's shading where the layer is
  see-through by the knot (a red streak or a white hole showed beside the knot).
- Colour chips (`.dot` in `styles.css`) are flat cloth swatches with a faint weave, no gloss.
- From behind (and wherever the masks slip): the cloth mask of the back jacket pictures covers the shirt cuff
  under each sleeve and a few pixels at the collar's end; `shirtMap` takes light neutral "cloth" joined to the
  shirt as shirt (cuffs' band: a few px above something not cloth, across most of the row; collar: above 16% of
  the height, very light). The shirt's soft outline against the backdrop is painted too (no light rim).
  `closeSlivers` (view pictures): small see-through pieces (<= 250 px, at most 6 px across) inside the shirt
  (beside the sleeve placket in `back_vest`) are made opaque. `closeCuffHoles` (view pictures): the tool took the
  brightest part of some white cuffs for backdrop (holes up to 46 x 60 px in 15 of the waistcoat pictures, bites
  5-12 px tall out of the cuff's lower edge in the trouser and adjuster pictures, a slit beside the back sleeve's
  placket), so the page showed white through them in any shirt colour. A see-through piece in the cuffs' rows
  (44-58% of the height) that is small (< 2500 px), at most 80 px tall, touches no cloth and has shirt round a third
  of its edge, or a see-through pixel with shirt on both sides in its row (24 px) and something opaque within 12 px
  above and below, is made opaque with its soft rim and filled inwards from the shirt round it (all changes stay
  on the cuffs and sleeves; checked on all 46 pictures). `mendCuffs` (another model): his hand layer brings
  a sliver of his own cuff; its light rim and shadowed edge take the shirt colour, and holes or specks inside the
  cuff with shirt above and on both sides (or above and below) take the shirt around them; a hole under a cuff
  is filled only inside the cuff, never beside a narrower wrist.
  Collar from behind: the dark-red tie hairline in the collar's fold is taken into the shirt (the seams step,
  3 passes, also takes reddish dark pixels with the shirt on nearly every side). Another model's layer at the
  collar (above 16% of the height): its pixels are shirt only if opaque with shirt just below (no specks on the
  neck sides); its pale rim beside the shirt is blended half into the shirt colour; `mendCuffs` also fills layer
  pixels in the collar rows with shirt below and on both sides. From behind, in the collar's rows, the picture's
  light collar end within 4 px of the jacket's collar gives way to the new model's skin (`person.back`): his collar
  sits lower, and Model 1's pointed collar end showed above it. `collarMarks` (`back_jacket__` pictures, browser):
  the photo's small grey mark at the collar's right end and the light collar pixels the cloth mask took there
  (a dark chevron in any cloth but grey) become collar; cloth in the collar's rows not joined to the jacket below
  is not cloth.
- `closeSeeThrough` (jacket pictures only): the collar's left half and the left cuff that `process_model.py`
  made see-through are made opaque again and filled from the shirt around them (the browser keeps no colour
  under a transparent pixel). Each see-through piece is flooded whole (a piece cut short left backdrop specks
  painted grey) and slivers under 3 px wide along the outline are left alone.
- `backdropToShadow` (on-model pictures): the opaque floor under the shoes and the white seen between arm and
  body / hand and leg become see-through, keeping only their shadow; the shoes (leather and its shine) stay.
  Gap pieces stay below 25% of the height and never touch the tie (it took half a white shirt for backdrop).

## Button finish (in the browser, `src/recolor.js` `paintButtons`)
- `buttonFinish` option (`src/config.js`, Jacket step, in the order spec): Matching the cloth (default, the photo's tonal
  buttons), Dark horn, Light horn, Black, Mother of pearl, Gold, Silver. Free (confirmed by the owner).
- Where the buttons are: `buttons.json` beside the pictures (`src/assets/suits/`, `src/assets/ghost/`,
  `src/assets/ghost/back/`; `{key: [[x, y, r], ...]}`; new files, pictures and masks unchanged), made by
  `tools/find_buttons.py` (`npm run buttons`, `--sheet <dir>` writes contact sheets to check by eye): per-layout
  positions plus a local search for a dark disc; from behind, the four-button sleeve stacks and the trousers' back
  pocket buttons; the waistcoats' buttons (on the model and alone; the most evenly spaced row). Run it again
  after a picture changes (`--only views,ghost_vest` for just the waistcoats).
- Drawn as real buttons, not from the photo's grey discs (copying their glassy streaks made flat "stickers" with a
  bright crescent): lit like the cloth around each one (median shade of a ring just outside) from the upper left,
  a rounded rim, a slightly dished face, four thread holes with the cloth's thread crossing (r >= 6.5 px) and a
  soft contact shadow below right. Horn: irregular grain, each button its own; black: a deeper gloss; pearl: pale,
  faint growth rings and play of colour, a greyer edge; gold / silver: reflected light (bright rim above, dark below)
  and fine turned rings. Gold is an antique gilt (`#a98a52`), pearl `#d9d3c8`, silver `#9ea2a8`.
- Each circle is fitted to the photo's own button outline by `refine` in `find_buttons.py` (the circle with cloth
  just outside and the darkest rim just inside, half-pixel steps; a stack of sleeve buttons gets one size).
- Not painted: the on-model back and no-jacket trouser pictures (no list for them), the on-model sleeve buttons (the
  detector found only the cuff corner there) and the garment front's edge-on sleeve buttons.

## Waistcoat
- Order options (`src/config.js`, Waistcoat step, after Trousers): `vest` (no / yes, +$69 as before), and once
  added (`when` on the option; `optionShown`) `vestStyle` (single / double), `vestButtons` (4, 5, 6 single; 6
  double), `vestLapel` (none / notch / peak), `vestBottom` (pointed / straight; straight only without a lapel).
  The cut is free (confirmed by the owner). `vestFabric` (after `vest`): the jacket's cloth ('match', default)
  or its own (`vestCloth(config)`); painted on the same pictures: in the waistcoat's own pictures the top garment
  (`vestTop`), with the jacket on the pixels laid into its opening (`vestMap`, also its buttons' thread); the
  garment view has a Waistcoat tab. Its back is satin in the lining's
  colour (Midnight, which keeps the photo's own lining elsewhere, is painted in its chip colour there). The
  rule that greys out a waistcoat with a double-breasted jacket is unchanged.
- Pictures from the owner's 34 images by `tools/process_vests.py` (`npm run vests -- "<folder>"`, then
  `npm run buttons`; needs `npm run views` and the ghost set first; names in its docstring):
  `src/assets/views/front_vest__<style>_<buttons>_<lapel>_<bottom>` and `back_vest` (on the model, jacket off;
  lined up like every view picture; front mask R waistcoat + trousers, G tie, parts 0 waistcoat / 255 trousers;
  back mask R trousers, G the satin back, buckle left as photographed), and `src/assets/ghost/vest/front__<key>`,
  `back` (the waistcoat alone, 1600x900, G the lining inside the neck / the whole satin back; sized against the
  ghost jacket as the waistcoat is against the jacket on the model). Alignment in `views/report.json` and
  `ghost/vest/report.json`; head and hands fit merged into `views/fit.json` and `people/back/fit.json`.
  The shirt's shading beside the waistcoat and the hips is cut out by brightness and by the no-jacket
  trousers' width. Under each arm the masks still ran 4-13 px past the waistcoat's edge into the shirt's deep
  shadow (colour spread there in any cloth but grey); `trimArmholes` in `recolor.js` (browser, files unchanged)
  cuts the cloth (front) or satin back (`back_vest`, G) to the straight line from where the edge leaves its
  course (front) or the armpit's outermost row (back) to the first clean rows below, and `shirtMap` takes the
  freed shadow as shirt (the shirt colour's shading).
- Shown (`src/views.js`): jacket off, front or back: the waistcoat picture (legs as ordered, `loadDressed`).
  Jacket on, front: the jacket picture with the waistcoat laid into the jacket's front opening (row by row,
  the run of non-jacket pixels round the tie closed by the jacket on both sides; `loadDressed`'s `vestKey`),
  with its visible buttons. The jacket's cloth mask stops 1-3 px short of the lapel's edge, unevenly, and the
  waistcoat took those pixels (a ragged edge, the waistcoat's colour on the lapel): in the opening, up to 4 px
  of the jacket picture's grey, neutral pixels (and the lapel's dark edge line) at each end of the row stay
  the jacket's cloth. Jacket on, back: the jacket hides it. G is painted as a lining (flat) where
  `gLining` (ghost pictures, `back_vest`). The Waistcoat step and any waistcoat choice take the jacket off,
  from the front, framed as the Jacket step. Garment view: a third piece between jacket and trousers.
- The waistcoat's hem (`fitVestHem` in `recolor.js`, `front_vest__` pictures; browser only, the parts files are
  unchanged): the files' seam between waistcoat and trousers ran 5-14 px low along the sides and cut the pointed
  tips flat (seen only when the two are cut from different cloths). Within 18 px above to 12 px below that seam
  the new seam follows the hem's brightness drop (waistcoat edge to the shadow under it; a path moving at most
  3 px a column); at the side corners the outer columns stay level with the ones inside, and the trousers'
  outline columns just beyond them take the trousers from the corner down.
- Known: the owner's on-model double-breasted waistcoats show 8 buttons (4 rows), the product shots and the
  option 6 (`find_buttons.py` counts 8 there). Redo the 4 on-model double pictures with 3 rows if wanted.

## Side adjusters (waistband)
- Order option `waistband` (`src/config.js`, Trousers step, after Pleats): `loops` (belt loops, default) or
  `adjusters` (side adjusters: a buckled tab each side, no belt or loops). Free (confirmed by
  the owner). In the order spec and summary; changing it takes the jacket off, like fit and hems.
- Pictures from the owner's 4 images by `tools/process_adjusters.py` (`npm run adjusters -- "<folder>"`; needs
  `npm run views` and the ghost sets first): `src/assets/views/{front,back}_adjusters__{regular,slim}` (webp +
  mask + parts, lined up with `front_trousers__regular_none_no` / `back_trousers__regular_no_jetted`) and
  `src/assets/views/adjusters.json` (per picture: `band` rows, `x` span, `bottom` per column: the old belt's
  lowest row plus a few px); `src/assets/ghost/adjusters/{front,back__regular,back__slim}` (1600x900, + `report.json`).
  Only the WAIST is taken from these pictures: the band is laid over the usual picture (`loadDressed`'s
  `band`, `bandFor` in `src/views.js`), down to `bottom` and faded over `BAND_FADE` rows, never within 2 px of
  a jacket; so pleats, cuffs, back pockets, the other models and the waistcoat all still work. Each fit's band is
  eased at the sides (18 rows) from the adjusters' width to that fit's. Jacket on (front): only the belt seen in
  the jacket's opening turns into trousers cloth in shadow (the lit band looked pasted). Jacket on (back): the
  jacket covers it.
- The tool's masks: the waistband's top is found per column (first row nearer cloth than shirt, median filtered);
  the buckles' metal frames are not cloth, the strap inside them is (`buckles`). Garment view: the front's whole
  trouser half comes from the adjusters picture (its jacket half is not used); the back lays the top band
  (58-110) on the vent/trousers picture; buckles the ghost tool's outline smoothing cut off are put back
  (`ghost_save`; a thin light line down the outline below a buckle is not a bar: thin pieces over 24 px tall are
  left out). The waistband's top skips the tie (its dark red read as the top, so the shirt beside the tie's tip
  became cloth). A buckle's bar that the silhouette took for backdrop (the back's left buckle) is put back; below
  the buckles, the outline's light line is made see-through. `adjusters.json` lists each picture's buckle frames
  (`buckles`, boxes); the page's `outlineToCloth` leaves them alone (it turned the metal bar on the outline into
  cloth). The band's fade never makes the trousers' own edge more see-through (it left a light rim). The thin grey
  line along the front waistband's top is the shirt's shadow and stays shirt (taking it as the waistband's lit
  edge painted a pale staircase into the shirt; tried and dropped).

## Pockets (jacket and waistcoat)
- Order options `pockets` (Jacket step: flap, default, as photographed / jetted / slanted flap / flap with ticket
  pocket / patch) and `vestPockets` (Waistcoat step: jetted, default, as photographed / jetted with a watch pocket /
  flap / patch / none; flap and patch are greyed out with a double-breasted waistcoat, whose fronts overlap where
  they would sit). Free (confirmed by the owner). In the order spec, summary and captions; a jacket pocket choice
  turns to the front with the jacket on.
- The owner sent each style on ONE picture only (jacket `single_2_notch_standard`, waistcoat `single_5_none_pointed`
  on the model and alone). `tools/process_pockets.py` (`npm run pockets -- "<folder>"`, names in its docstring)
  cuts each style's pockets as a soft-edged patch, `src/assets/pockets/<family>__<style>.webp` (families `jacket`,
  `ghost_jacket`, `vest`, `ghost_vest`), from pocket boxes measured by eye on the aligned pictures (constants at its
  top; the old pockets every picture has, and each style's own); the patch's RGB is the ratio to its own broad
  shading (128 = 1). `pockets.json`: each patch's box and centre line (`split`), each target picture's per-side
  shift (edge match on its own old pockets) and the old pockets' boxes. The garment view's jackets take the
  on-model patches, each side scaled and moved onto the product shot's flaps (measured by eye, `fits` in the tool).
- In the browser (`applyPockets` in `recolor.js`, while a picture is prepared; the pocket choice is part of the
  picture's cache id, `pocketId`): the patch is multiplied by the picture's own broad shading round it (the old
  pockets left out), on the top garment's cloth only; the old pockets' deepest shadow, not in the cloth mask,
  becomes cloth. With the jacket on, the waistcoat keeps its own pockets (the jacket covers them).
- The weave: the owner's pocket pictures have a smoother weave than the product shots, and in a light cloth the
  patch showed as a flat, lighter rectangle. Each patch has `<family>__<style>.plain.png` (255 plain cloth, 0 a
  pocket's seam, edge or shadow line: edges over 45, widened 2 px); there the patch's fine detail (brightness
  less its 7 x 7 mean) is replaced by the picture's own at the same pixel, and inside the old pockets (where the
  picture has only its old flap) the patch's own weave is kept with its contrast raised to the picture's.
  (Copying the weave from above the old flap brought the seams there along, cut short; leaving the pockets out
  of the patch's own shading estimate made it lean on the darker arm: both tried and dropped.)

## Image rules (this is the part that breaks things)
- File key: `style_buttons_lapel_width`, for example `double_6_peak_wide`.
  style = single | double; buttons = 1,2,3 (single) / 4,6 (double); lapel = notch | peak | shawl; width = slim | standard | wide.
- 45 jacket variants exist in `src/assets/suits/` (webp + mask). `src/variants.js` finds them automatically.
  If a combination is missing the app picks the nearest and shows a "Preview approximate" badge.
- Canvas is 1024x1536 portrait, white background. The master is `single_2_notch_standard`.
  `tools/process_model.py` aligns every raw image to the master (scale + shift) and builds the masks.
  Run:  `python3 -I tools/process_model.py "<folder of raw images>"`   (`--only key1,key2`, `--clean`). The folder must hold the raw
  master too (to add variants, put a copy of the master beside them and use `--only`; `suits_report.json` keeps the
  other variants' entries). Needs Python 3, numpy, scipy, Pillow.
- Never resize or crop raw AI images by hand.
- Generating variants with an AI image tool: ONE change per image, from the nearest parent (see `docs/prompts/`).
  Each prompt names its parent image. Use one AI tool for a whole chain. A failed image is never used as a parent.
  Count buttons and check the lapel by eye every time (AI often gets this wrong).
- Cloth stays mid-grey in every master image. Colours come from code, never from the images.
- Ghost-mannequin set: same 45 keys in `src/assets/ghost/` (webp + mask, canvas 1600x900, jacket left, trousers right).
  Mask: R = cloth (jacket + trousers, buttons included), G = lining, B = outline flag, A = 255 (where lining
  meets cloth, R and G are soft and add up to 255, so the two colours blend over about two pixels; `paint` in `recolor.js` handles
  that). The master is again
  `single_2_notch_standard`; `tools/process_ghost.py` aligns to it, removes the backdrop and its drop shadow,
  cleans the trousers (smooth outline; the shaded backdrop between the legs is cleared up to the crotch, found by extending
  the legs' straight inner edges; every trouser pixel is cloth), gives the outline an anti-aliased edge, and writes
  `src/assets/ghost_report.json` (alignment per image and `split`, the x between jacket and trousers, which the page uses).
  Run:  `npm run ghost -- "<folder of raw ghost images>"`  (`--only`, `--clean`). The raw images may come back at another
  size than the master (they did: 1674x940 vs 1344x756); the tool handles that.

## Commands
- `npm install`, then `npm run dev` (http://localhost:5173)
- `npm run pockets -- "<folder>"`: the pocket patches (see Pockets); run it again after the jacket, view or ghost
  pictures change.
- `npm run open -- "<folder>"`: the jacket worn open (see The jacket worn open; then `npm run open-lining` for its lining); `npm run ghost-open -- "<folder>"`
  its product shots (see The garment worn open).
- `tools/ad/genz/make.sh`: the Gen Z advert (`genz.mp4`, 1080x1920, about 54 s, not committed): suit states rendered as
  cut-outs by the app's own painter (`stills.cjs`), clips of the turn, tailoring, garment and phone (`clips.cjs`), cut on a
  140 BPM grid (`plan.py`) with kinetic type and flash / glitch cuts (`edit.py`) to a synthesised phonk beat (`music.py`).
- `tools/ad/make_full.sh`: the long film (`tools/ad/ad_full.mp4`, 1920x1080, about 4 min, not committed): every step of the
  site driven live by `full.cjs` (chapter cards, captions in Cormorant Garamond / Jost, a phone in an iframe), same score.
- `tools/ad/make.sh`: the advert video (`tools/ad/ad.mp4`, not committed): the real configurator filmed by a script
  (`ad.cjs`: title cards, captions, a gold cursor), page clock slowed 5x while filming for smooth motion, and a
  synthesised piano-and-strings score (`music.py`). Change the scenes or captions in `ad.cjs`.
- `npm run build` for the website, `npm run build:single` (`vite build --mode single`) for one self-contained HTML file.

## Code map
- `src/config.js`: options, steps, rules, `trouserFabric` ('match' or a cloth; `trouserCloth(config)` gives the
  cloth the trousers are cut from), (for example buttons hidden by style, waistcoat disabled with double-breasted), prices
  (`BASE_PRICE`, extras), `buildOrderSpec`.
- `src/variants.js`: variant discovery and nearest-match.
- `src/people.js`: the models (people) found in `src/assets/people/`, their layers and per-variant fit.
- `src/views.js`: which picture the Front / Back and Jacket on / off view shows (see Views), and the side adjusters band (`bandFor`).
- `src/components/Garment.jsx`: "The garment" view (ghost mannequin). Detail points are placed from each variant's own mask.
- `src/components/Preview.jsx`: canvas, approximate badge, zoom (wheel, click, drag, pinch; framings in `VIEWS`, chosen per step by
  `STEP_FOCUS` in `App.jsx`) and the "tailoring" transition shown when the jacket changes (`TAILOR_MS` 0.6 s at least, then a 0.8 s unveil, `UNVEIL_MS`; shortened at the owner's request). `src/recolor.js`: recolouring (cloth, tie, shirt; see-through fixes). `src/swatch.js`: the cloth chips
  in the option lists and the garment view (an option with `color: null` gives its chip colour in `chip`).
- Layout (owner's request: the suit is the main focus, as on Hockerty; options small or hidden): on screens over
  900 px the page is exactly one screen: a slim header (brand, the seven steps, Start over; `App.jsx`), the picture
  filling the whole height of a large frame with its controls floating in the empty ivory beside the man
  (Garment top left; Front / Back, Jacket, zoom top right; cloth name bottom left; Model and view chips bottom
  right), and the options in a slim drawer on the right (`clamp(300px, 24vw, 350px)`, scrolls on its own, price
  and Back / Next always in view). The drawer starts hidden (owner's choice), as a thin tab (step, price,
  Options); the tab or any step opens it, "Hide" folds it again; remembered on the device (`mh-panel` in
  localStorage: 'open' or 'hidden'). The picture's viewport is as
  wide as the frame; the picture itself is a 2:3 box centred in it (`.zoomer`, container units), so a zoomed
  picture fills the frame (`local()` in `Preview.jsx` maps the pointer to the box).
  Phones: steps as a swipeable row under the brand, the picture sticky at the top (40% of the screen height),
  the price bar fixed to the bottom of the screen (the panel has no blur or entrance animation there, as either
  would hold the fixed bar inside it); no Hide there.
- Logo: the owner's crest (crowned shield with "Mh" and laurels) in `src/assets/brand/` (`crest.webp`, cut from the
  owner's logo above its wordmark, whose lower edge was cut off in the file sent; `crest-64.png` the tab icon, set
  in `src/main.jsx` so the one-file build carries it). Shown by `Monogram` in `App.jsx` (header and opening curtain)
  beside the name set in type.
- Speed (the owner found clicks slow: 2-4 s on a phone-speed CPU for Back, a vent, Jacket off): a picture is
  prepared once (load, see-through fixes, edges, shading; about 0.3 s) and kept (`remember` in `recolor.js`, at
  most `CACHE_MAX` = 8, about 20 MB each); the stripes' drape blur (`softOf`) is made only for patterned cloths,
  on a 4x coarser grid; `grow` runs in one pass. `prepareNext` in `Preview.jsx` prepares, after each picture and
  on each step, the other side, jacket on / off and (from behind, or on the Jacket step) the other vents, with
  their shirt map (`warmShirt`), in idle time. Now about 0.1-0.35 s per click at the same CPU.
- `src/styles.css`: the Maison Hardman look (dark and gold, colour and font variables at the top). Fonts (Cormorant Garamond, Jost)
  load from Google Fonts in `index.html`; without a connection the page falls back to Georgia/system fonts.

## Status
Done: 45 on-model front jackets (5 layouts x notch/peak/shawl x slim/standard/wide; the 15 shawl ones from the owner's
images, with their product shots, made with `process_model.py --only` / `npm run ghost -- --only` and
`npm run parts`, `npm run buttons`, `npm run people -- --fit-only`; shawl is +$25 like peak: confirmed by the owner), fabric + tie recolour, pricing, order spec.
18 cloths in two collections (`group` in `FABRICS`: 'The plains', 'Stripes & checks'); prices confirmed by the owner.
45 ghost-mannequin product views (same keys) in "The garment" view, and its back (3 vents x 8 trousers), with a lining choice (7 colours, all priced 0 until the
owner sets prices in `LININGS` in `src/config.js`; the lining is in the order spec).
Trousers and the waistcoat in their own cloths (both views, order spec, summary). DEMO PRICING, not confirmed by the owner:
the dearest of the suit's cloths' surcharges plus `SPLIT_CLOTH_FEE` ($20) for each cloth beyond the first, in `src/config.js`
(the owner chose to keep this demo price for the waistcoat's own cloth for now).
Known issues: the five `peak_slim` images look too like `notch_slim` (redo with a firmer prompt); faint leftover notch mark on some
peak lapels; the sleeve tips of some double-breasted jackets are jagged in the pictures themselves.
Other models: switcher, tool and prompts done (see above). 5 models are in (`model_b` to `model_f`, from the owner's
images); the chips are called "Model 1" to "Model 6" (confirmed by the owner; no names that refer to race). The shirt
collar's left half, see-through in some jacket pictures, is repaired in the browser (`closeSeeThrough`).
Shirt colour (8 shirtings, free: confirmed by the owner), clean belt line and hems,
and see-through floor shadows: done (see the Shirt colour section).
Front / Back and Jacket on / off views: done, from the owner's 14 images (`npm run views -- "<folder>"`, see the Views
section). The other models' backs: in, from the owner's 5 images, used as sent at the owner's request (taken in the
order sent as model_b to model_f). Known: they do not match the fronts well: the same full wavy dark hair on all five
(Model 4's front hair is brown, Model 6's short and straight) and hands only a little lighter than Model 1's. Better
prompts per model are in `docs/prompts/model_back_prompts.md` (sections 9-13) if the owner remakes them. The grey
mark where the shirt collar meets the jacket collar at the back (in the AI picture) is painted over (`collarMarks`). Order options `vent` (none /
centre / side, default side; Jacket step) and `backPockets` (jetted / flap; Trousers step) are free (confirmed by the
owner). The faint dark-red tie hairline at the back of the collar now takes the shirt colour (see Shirt colour).
Side adjusters (waistband option): done, from the owner's 4 images (see Side adjusters); free (confirmed by the owner).
Pocket styles for the jacket and the waistcoat: done (see Pockets).
The jacket worn open: done, from the owner's 30 images (see The jacket worn open), with the chosen lining inside
its fronts (traced by hand), and its 30 product shots in the garment view (see The garment worn open). Not yet:
open shawl jackets. HIDDEN FOR NOW (owner's request): `SHOW_OPEN = false` in `src/config.js` hides both Open buttons
(on the model and in the garment view) until the owner sends green copies of the open pictures' linings
(`model_front_open__<key>__lining.png`, made with ChatGPT: the lining painted flat #00FF00; to be aligned to the
original by silhouette and turned into `<key>.lining.png` in place of the traced ones). Set it to true to show them.
Not built yet (prompts are ready in `docs/prompts/`, shot list in `docs/full_suit_shotlist.csv`):
- inside/lining view (beyond the lining that shows at the front), shirt collars.
- Later: order backend or admin sheet for the tailor, payments (Paystack/Flutterwave/Stripe), WhatsApp order option, hosting (Vercel),
  sizing guide, licence check on commercial use of AI-generated images.

## Do / don't
- Do keep changes small, run `npm run build:single` and open the result before saying something works.
- Do not put API keys in any file or commit them (`.env` is git-ignored). Image generation keys live in Colab Secrets or env vars.
- Do not add libraries without a reason. Do not change image names, the 1024x1536 canvas or the mask channels.
- If something in this file looks wrong, tell the owner instead of silently changing it.
