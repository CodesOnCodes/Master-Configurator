# On-model back view: jacket and trousers

**Status:** images 2 to 8 are made and on the site (the owner saved them under the older names
`model_back_nojacket__slim_nocuff`, `__regular_cuff`, `__slim_cuff`, `__pocket_flap`; `tools/process_views.py`
reads those names). 9 to 13 are on the site too, from the owner's first attempt (December 2026), used as sent;
remake them with the prompts below for a closer match to each model's front.

## Masters (already done)
- `model_back__master.png`: the man from behind in the grey suit. The jacket has no vent; the sleeves show their
  buttons.
- `model_back__no_jacket.png`: the same man without the jacket, wearing a white shirt and a black belt. The trousers
  are regular fit with a plain hem and two jetted back pockets, each with a button. A thin red line of the tie shows
  at the collar.
- `model_front__no_jacket.png`: the front without the jacket. This is the parent for the front trouser variants in
  `model_trousers_prompts.md`.

All three are **832×1248**, the same framing as the front jackets: the same man, centred, from head to shoes. Every
image must come back at **exactly 832×1248**. The tool scales them to the site's 1024×1536 later. The two back
masters line up with each other to within a pixel or two at the legs and shoes, and every new image must keep that.

## How (same method as the front)
- Use one AI tool for the whole back chain, the same one used for the masters if possible.
- Start a **new chat for every image**: attach the parent image named in the prompt, paste the prompt, and check the
  result by eye.
- Save the result under the heading's name, as PNG, in the same folder as the masters.
- A failed image is never used as a parent. Delete it and try again in a new chat.
- Never resize or crop an image by hand.
- The cloth stays **mid-grey**. The colours come from the website, never from the pictures.

## What to make (11 images)

| # | File | Parent | Shows |
|---|------|--------|-------|
| 2 | `model_back__vent_centre.png` | `model_back__master.png` | one centre vent |
| 3 | `model_back__vent_side.png` | `model_back__master.png` | two side vents |
| 5 | `model_back_nojacket__slim.png` | `model_back__no_jacket.png` | slim trouser legs |
| 6 | `model_back_nojacket__cuff.png` | `model_back__no_jacket.png` | turn-up cuffs |
| 7 | `model_back_nojacket__slim_cuff.png` | `model_back_nojacket__slim.png` | slim legs and cuffs |
| 8 | `model_back_nojacket__flap.png` | `model_back__no_jacket.png` | flap back pockets |
| 9–13 | `model_back_people__model_b.png` … `model_f` | `model_back__master.png` | the back of each other model's head, neck and hands |

(Numbers 1 and 4 are the two back masters, which you already have.)

Why so few images:
- **No lapels or buttons from behind.** The back of the jacket looks the same whatever the lapel, lapel width or
  button count. Double-breasted jackets also use these pictures.
- **The jacket covers the back pockets.** So the pockets, the leg width and the cuffs come from the no-jacket images.
  The page combines them in code: the jacket picture supplies everything down to the jacket's hem, and the trouser
  picture supplies the legs below it. That is why the man must stay in exactly the same place in every image.
- **Pleats** are at the front only, so they do not need a back image.

## Checklist for every image
- The size is 832×1248, on a pure white background.
- The man is in the same place as in its parent. Check the back of the head, the hands and the shoes.
- Only the change the prompt describes has happened.
- The no-jacket images still show the thin red tie line at the collar, the same belt and the same shirt cuffs.
- The cloth is grey with the same weave, with no stripes or checks.

---

## 2. model_back__vent_centre
**Parent image:** `model_back__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. The jacket has no vent: a plain closed hem. CHANGE ONLY THIS: add ONE centre vent to the jacket: a single vertical slit at the bottom of the jacket, exactly on the centre back seam, about 20 cm long, running up from the hem. The two sides of the slit overlap neatly and lie flat, with a fine shadow line along the opening. Keep the rest of the hem closed and at the same height. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt collar and cuffs, his hands, arms and pose, the jacket's grey fabric and weave, shoulders, sleeves, sleeve buttons and centre back seam, the trousers, the black shoes, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 3. model_back__vent_side
**Parent image:** `model_back__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. The jacket has no vent: a plain closed hem. CHANGE ONLY THIS: add TWO side vents to the jacket: two vertical slits at the bottom of the jacket, one on each side, on the side-back seams (directly below each shoulder blade, near the outer edges of the back), each about 22 cm long, running up from the hem. The panels overlap neatly and lie flat, with a fine shadow line along each opening. The centre of the hem stays closed, with no centre vent. Keep the hem at the same height. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt collar and cuffs, his hands, arms and pose, the jacket's grey fabric and weave, shoulders, sleeves, sleeve buttons and centre back seam, the trousers, the black shoes, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 5. model_back_nojacket__slim
**Parent image:** `model_back__no_jacket.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and grey trousers with two jetted back pockets (each with a button) and black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: make the trousers a slim fit from the thigh down, with noticeably narrower legs that taper gently to a narrower hem. Keep the seat, waistband, belt, back pockets and the length: the hem must end at the same height as before, resting on the top of the shoes. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar (with the thin red line) and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 6. model_back_nojacket__cuff
**Parent image:** `model_back__no_jacket.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and grey trousers with two jetted back pockets (each with a button) and black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm deep, a clean folded band of the same grey cloth), on both legs. Keep the same leg width. The bottom of the cuff must end at the same height as the hem before, resting on the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar (with the thin red line) and cuffs, his hands, arms and pose, the black belt, the back pockets, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 7. model_back_nojacket__slim_cuff
**Parent image:** `model_back_nojacket__slim.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and slim-fit grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm deep, a clean folded band of the same grey cloth), on both legs. Keep the same slim leg width. The bottom of the cuff must end at the same height as the hem before, resting on the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar (with the thin red line) and cuffs, his hands, arms and pose, the black belt, the back pockets, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 8. model_back_nojacket__flap
**Parent image:** `model_back__no_jacket.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. The trousers have two jetted back pockets with a button. CHANGE ONLY THIS: change the two jetted back pockets into flap pockets: a neat rectangular flap of the same grey cloth over each pocket opening, with one small button through the middle of each flap, in the same positions and the same width as the old pockets. Keep the legs, seat and everything else identical. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar (with the thin red line) and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 9–13. model_back_people__model_b … model_f (the other models)
**Parent image:** `model_back__master.png`. If your AI tool accepts a second image, ALSO attach that model's **front**
picture (`model_b.png` etc.) as the reference for his hair and skin.

Make one image per model, in a new chat each time, and **save it under its name** (the site pairs each back with its
front by the name).

A first attempt (December 2026) came back with the same full, wavy dark hair on all five and hands that hardly
changed colour. So each prompt below describes that model's hair and skin, and asks twice for the hands.

| File | Chip | His look (from his front picture) |
|---|---|---|
| `model_back_people__model_b.png` | Model 2 | light-brown skin; short black hair, a little wavy on top, short at the sides and back |
| `model_back_people__model_c.png` | Model 3 | medium-brown skin; short straight black hair, short at the sides and back |
| `model_back_people__model_d.png` | Model 4 | fair skin; medium-brown hair, combed back on top, short at the sides and back |
| `model_back_people__model_e.png` | Model 5 | olive, light-brown skin; short dark hair, short at the sides; a full short beard (its edge shows at the jaw from behind) |
| `model_back_people__model_f.png` | Model 6 | fair skin, East Asian; short straight black hair, short at the sides and back |

Paste the prompt with **[LOOK]** replaced by the third column:

```
Edit this image. It shows a man seen from directly BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: make him a different man, seen from behind: [LOOK]. Change three things to match: (1) the back of his head and his hair: colour, length and style as described, neat and short, the hair ending above the shirt collar, no extra volume; (2) the skin of his ears and the back of his neck; (3) the skin of BOTH HANDS, which must clearly change to the same skin tone as his neck, so the hands match the new man and not the old one. The head is the same size and in exactly the same place. His hands keep exactly the same position, shape and finger pose; only their skin colour changes. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the grey jacket, trousers and hem, the white shirt collar and cuffs, the black shoes, the pose, the lighting, shadows, the pure white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

If you attached his front picture as a second image, add at the end: `The man is the man in the second image: same
hair and same skin tone.`

Check before keeping an image:
- Put it beside his front picture: same hair colour and length, same skin tone on the neck and the hands.
- The hands really changed: for Model 4 and Model 6 they must be fair, clearly lighter than in the master.
- The suit, collar and shoes are unchanged, and he is in the same place.

---

## After the images are made
Send me the folder. On my side:
- An alignment-and-mask tool for the back view, like `process_model.py`.
- A Front / Back switch on the picture, with the same recolouring, two cloths and models.
- The vent and back-pocket choices are already in the order (free). The back view will draw them, with the trouser
  fit and hems.
