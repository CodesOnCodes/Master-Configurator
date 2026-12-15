# On-model back view: jacket and trousers

This file replaces the older `model_back_vents_prompts.md` and `model_back_trousers_prompts.md`. Those assumed back
masters at 832×1248 that were never made. These prompts start from the front master, so the back view comes out at
the same size, in the same place and with the same man as the front pictures. Then the page can flip between front
and back.

## How (same method as the front)
- Use one AI tool for the whole back chain, the same one used for the front jackets if possible.
- Start a **new chat for every image**: attach the parent image named in the prompt, paste the prompt, and check the
  result by eye.
- Save the result under the heading's name, as PNG, all in one folder (for example `back_raw/`).
- A failed image is never used as a parent. Delete it and try again in a new chat.
- Never resize or crop an image by hand. The tool aligns them.
- The cloth stays **mid-grey** in every image. The colours come from the website, never from the pictures.

## What to make (13 images)

| # | File | Parent | Shows |
|---|------|--------|-------|
| 1 | `back__master.png` | front master `single_2_notch_standard` (raw) | the same man turned around; jacket with no vent |
| 2 | `back__vent_centre.png` | `back__master.png` | one centre vent |
| 3 | `back__vent_side.png` | `back__master.png` | two side vents |
| 4 | `back_nojacket__master.png` | `back__master.png` | jacket removed: shirt, belt, regular trousers, jetted back pockets, plain hem |
| 5 | `back_nojacket__slim.png` | `back_nojacket__master.png` | slim trouser legs |
| 6 | `back_nojacket__cuff.png` | `back_nojacket__master.png` | turn-up cuffs |
| 7 | `back_nojacket__slim_cuff.png` | `back_nojacket__slim.png` | slim legs and cuffs |
| 8 | `back_nojacket__flap.png` | `back_nojacket__master.png` | flap back pockets |
| 9–13 | `back_people__model_b.png` … `model_f` | `back__master.png` | the back of each other model's head, neck and hands |

Why so few images:
- **No lapels or buttons from behind.** The back of the jacket looks the same whatever the lapel, lapel width or
  button count. Double-breasted jackets also use these pictures.
- **The jacket covers the back pockets.** So the pockets, the leg width and the cuffs come from the no-jacket images
  (4 to 8). The page combines them in code. The jacket picture supplies everything down to the jacket's hem, and the
  trouser picture supplies the legs below it. That is why the no-jacket images must keep the man exactly in place.
- **Pleats** are at the front only, so they do not need a back image.

## Checklist for every image
- The size is **1024×1536**, portrait, on a pure white background.
- The man is the same height and in the same place as in the front master. Check the top of the head, the
  shoulders, the hands and the shoes. The shoes must be in the same spot, now seen from the heel.
- Only the change the prompt describes has happened.
- He is seen straight from behind: no ¾ turn, and the head does not turn to the side.
- No tie, face, ear-to-ear beard or front buttons are visible from behind. If the AI shows any of these, the image
  is not a true back view: try again.
- The cloth is grey with the same weave, with no stripes or checks.

---

## 1. back__master
**Parent image:** the raw front master `single_2_notch_standard` (the one every front jacket was made from)

```
Edit this image. It shows a man standing in a grey single-breasted, two-button suit jacket with notch lapels, matching grey trousers, white shirt, red tie and black shoes, full-length front view, on a pure white background. CHANGE ONLY THIS: show the SAME man from directly BEHIND, as if he turned around on the spot to face away from the camera, so we see his back. Show the back of his head with the same short hair (same colour, length and hairline), the back of his neck, the white shirt collar showing about 1 cm above the jacket collar, the back of the grey jacket with a centre back seam, a smooth back, and a plain closed hem with NO vent, the jacket sleeves with the white shirt cuffs just visible, his hands hanging relaxed at his sides in the same position as before, the back of the grey trousers falling straight with a plain hem, and the heels of the black shoes. He stands straight and is seen straight from behind, with no turn of the head or body. Keep EXACTLY the same: his height and build, the shoulder width, the length of the jacket and the trousers, the position of his feet, the grey fabric and weave, the soft studio lighting, the pure white background, and the exact frame size and position of the man in the picture. The tie and the front of the jacket are not visible from behind. Do not add text, labels, accessories, a belt showing below the jacket, or extra objects.
```

## 2. back__vent_centre
**Parent image:** `back__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. The jacket has no vent: a plain closed hem. CHANGE ONLY THIS: add ONE centre vent to the jacket: a single vertical slit at the bottom of the jacket, exactly on the centre back seam, about 20 cm long, running up from the hem. The two sides of the slit overlap neatly and lie flat, with a fine shadow line along the opening. Keep the rest of the hem closed and at the same height. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt collar and cuffs, his hands, arms and pose, the jacket's grey fabric and weave, shoulders, sleeves and centre back seam, the trousers, the black shoes, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 3. back__vent_side
**Parent image:** `back__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. The jacket has no vent: a plain closed hem. CHANGE ONLY THIS: add TWO side vents to the jacket: two vertical slits at the bottom of the jacket, one on each side, on the side-back seams (directly below each shoulder blade, near the outer edges of the back), each about 22 cm long, running up from the hem. The panels overlap neatly and lie flat, with a fine shadow line along each opening. The centre of the hem stays closed, with no centre vent. Keep the hem at the same height. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt collar and cuffs, his hands, arms and pose, the jacket's grey fabric and weave, shoulders, sleeves and centre back seam, the trousers, the black shoes, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 4. back_nojacket__master
**Parent image:** `back__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: remove the jacket. He now wears only the white dress shirt, neatly tucked in, with long sleeves down to the wrists and buttoned cuffs, a plain black leather belt, and the grey trousers. Show the back of the trousers in full: the waistband with belt loops, a centre back seam, and TWO jetted back pockets (a neat horizontal slit with a narrow welt on each seat, each with one small button just below the opening). The trousers are a regular, straight fit with a plain hem that rests on the top of the shoes. His arms hang relaxed at his sides with the hands in exactly the same position as before. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt collar, his height, build and pose, the position of his hands and feet, the trouser legs below the hips, the grey fabric and weave, the black shoes, the lighting, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 5. back_nojacket__slim
**Parent image:** `back_nojacket__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: make the trousers a slim fit from the thigh down, with noticeably narrower legs that taper gently to a narrower hem. Keep the seat, waistband, belt, back pockets and the length: the hem must end at the same height as before, resting on the top of the shoes. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 6. back_nojacket__cuff
**Parent image:** `back_nojacket__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm deep, a clean folded band of the same grey cloth), on both legs. Keep the same leg width. The bottom of the cuff must end at the same height as the hem before, resting on the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the back pockets, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 7. back_nojacket__slim_cuff
**Parent image:** `back_nojacket__slim.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and slim-fit grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm deep, a clean folded band of the same grey cloth), on both legs. Keep the same slim leg width. The bottom of the cuff must end at the same height as the hem before, resting on the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the back pockets, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 8. back_nojacket__flap
**Parent image:** `back_nojacket__master.png`

```
Edit this image. It shows a man seen from directly BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. The trousers have two jetted back pockets with a button. CHANGE ONLY THIS: change the two jetted back pockets into flap pockets: a neat rectangular flap of the same grey cloth over each pocket opening, with one small button through the middle of each flap, in the same positions and the same width as the old pockets. Keep the legs, seat and everything else identical. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 9–13. back_people__model_b … model_f (the other models)
**Parent image:** `back__master.png`. If your AI tool accepts a second image, also attach that model's **front** picture
(`model_b.png` etc., the one already on the site) as the reference for his hair and skin.

Make one image per model. Fill in **[DESCRIPTION]** with the same description you used for his front picture. If you
attach the front picture, write "the man in the second image" instead.

```
Edit this image. It shows a man seen from directly BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: replace the back of his head, his hair, ears, the back of his neck and the skin of his hands with those of [DESCRIPTION], seen from behind. Same hair colour, length and texture as that man; hair kept short, above the shirt collar. The head is the same size and in exactly the same place. His hands hang in exactly the same position with the same finger pose; only their skin changes. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the grey jacket, trousers and hem, the white shirt collar and cuffs, the black shoes, the pose, the lighting, shadows, the pure white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

Check: the hair matches his front picture (a customer will flip between the two), the skin of the neck and hands
matches his face, and the suit, collar and shoes are unchanged.

---

## After the images are made
Send me the folder. On my side:
- An alignment-and-mask tool for the back view, like `process_model.py`.
- A Front / Back switch on the picture, with the same recolouring, two cloths and models.
- New order options, which need your decision and prices:
  - **Vent:** none, centre or side vents.
  - **Back pockets:** jetted or flap.
  - Trouser fit and hems are already options, and the back view will show them.
