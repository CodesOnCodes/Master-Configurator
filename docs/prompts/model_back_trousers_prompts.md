# On-model back view: trousers variants (shirt and trousers, no jacket)

Same method as before: new chat per image, same AI tool for the whole chain, attach the parent, paste the prompt, check, then save as `model_back_nojacket__<key>.png` in `04_approved`.

Master (already done): `model_back__no_jacket.png`: regular fit, no cuff, jetted back pockets with a button. Size 832×1248. Every image must come back at exactly that size.

Checklist before keeping an image:
- Same size; the man is in exactly the same place (compare the back of the head, hands and shoes with the master).
- Shirt, belt, hair and hands look identical, including the thin red line at the collar.
- Only the described change happened.
- The hem still ends at the top of the shoes, and the shoes are unchanged.
- If anything else changed, delete it and retry in a new chat. Never use a failed image as a parent.

Why only 4 images: the pocket style and the legs are separate areas. I cut the pockets from the flap image and the legs from the fit/cuff images and combine them in code, so you do not need every fit × cuff × pocket combination.

## 1. slim_nocuff
**Parent image:** `model_back__no_jacket.png` (the master)

```
Edit this image. It shows a man seen from BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: make the trousers a slim fit from the thigh down, with noticeably narrower legs that taper to a narrower hem. Keep the seat, waistband, belt, back pockets and the length: the hem must end at the same height as before, just touching the top of the shoes. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 2. regular_cuff
**Parent image:** `model_back__no_jacket.png` (the master)

```
Edit this image. It shows a man seen from BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm), on both legs. Keep the same leg width. The hem of the cuff must end at the same height as before, just touching the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 3. slim_cuff
**Parent image:** `model_back_nojacket__slim_nocuff.png`

```
Edit this image. It shows a man seen from BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm), on both legs. Keep the same leg width. The hem of the cuff must end at the same height as before, just touching the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 4. pocket_flap
**Parent image:** `model_back__no_jacket.png` (the master)

```
Edit this image. It shows a man seen from BEHIND, standing in a white dress shirt, black belt and grey trousers with black shoes, full-length back view, on a pure white background. CHANGE ONLY THIS: change the two jetted back pockets into flap pockets: a small horizontal flap with a button sitting above each pocket opening, same positions and size. Keep the legs, seat and everything else identical. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt, collar and cuffs, his hands, arms and pose, the black belt, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```
