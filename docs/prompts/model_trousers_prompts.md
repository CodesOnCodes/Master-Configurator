# On-model trousers variants (shirt, tie and trousers, no jacket)

Same method as before: new chat per image, same AI tool for the whole chain, attach the parent, paste the prompt, check, then save as `model_front_nojacket__trousers_<key>.png` in `04_approved`.

Master (already done): `model_front__no_jacket.png`, which is the regular fit, flat front, no cuff version. Size 832×1248. Every image must come back at exactly that size.

Checklist before keeping an image:
- Same size; the man is in exactly the same place (compare head, hands and shoes with the master).
- Shirt, tie, belt, face and hands look identical.
- Only the trousers changed: slim legs narrower and tapered, pleats clearly visible under the belt, cuffs visible at the hem.
- The hem still ends at the top of the shoes, and the shoes are unchanged.
- If anything else changed, delete it and retry in a new chat. Never use a failed image as a parent.

Note: when a jacket is on, it covers the top of the trousers, so pleats only show in views without a jacket (for example the waistcoat view). The fit and cuffs show in every view. That is why these images matter most for the lower legs.

## 1. slim_flat_nocuff
**Parent image:** `model_front__no_jacket.png` (the master)

```
Edit this image. It shows a man standing in a white dress shirt, red tie, black belt and grey trousers with black shoes, full-length front view, on a pure white background. CHANGE ONLY THIS: make the trousers a slim fit, with noticeably narrower legs that taper to a narrower hem, closer to the leg. Keep the flat front, plain hem, waistband, belt, belt loops and the length: the hem must end at the same height as before, just touching the top of the shoes. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: his face, head, hair, beard, neck and skin tone, his hands, arms and pose, the white shirt and cuffs, the red tie, the black belt and buckle, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 2. regular_pleated_nocuff
**Parent image:** `model_front__no_jacket.png` (the master)

```
Edit this image. It shows a man standing in a white dress shirt, red tie, black belt and grey trousers with black shoes, full-length front view, on a pure white background. CHANGE ONLY THIS: give the trousers a pleated front, with two soft forward pleats under the waistband on each side of the fly. Keep the same leg width, plain hem and length, and the same belt and shirt. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: his face, head, hair, beard, neck and skin tone, his hands, arms and pose, the white shirt and cuffs, the red tie, the black belt and buckle, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 3. regular_flat_cuff
**Parent image:** `model_front__no_jacket.png` (the master)

```
Edit this image. It shows a man standing in a white dress shirt, red tie, black belt and grey trousers with black shoes, full-length front view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm), on both legs. Keep the same leg width and flat front. The hem of the cuff must end at the same height as before, just touching the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: his face, head, hair, beard, neck and skin tone, his hands, arms and pose, the white shirt and cuffs, the red tie, the black belt and buckle, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 4. slim_pleated_nocuff
**Parent image:** `model_front_nojacket__trousers_slim_flat_nocuff.png`

```
Edit this image. It shows a man standing in a white dress shirt, red tie, black belt and grey trousers with black shoes, full-length front view, on a pure white background. CHANGE ONLY THIS: give the trousers a pleated front, with two soft forward pleats under the waistband on each side of the fly. Keep the same leg width, plain hem and length, and the same belt and shirt. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: his face, head, hair, beard, neck and skin tone, his hands, arms and pose, the white shirt and cuffs, the red tie, the black belt and buckle, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 5. slim_flat_cuff
**Parent image:** `model_front_nojacket__trousers_slim_flat_nocuff.png`

```
Edit this image. It shows a man standing in a white dress shirt, red tie, black belt and grey trousers with black shoes, full-length front view, on a pure white background. CHANGE ONLY THIS: give the trousers a turn-up cuff at the hem (about 4 cm), on both legs. Keep the same leg width and flat front. The hem of the cuff must end at the same height as before, just touching the top of the shoes, so the shoes look exactly the same. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: his face, head, hair, beard, neck and skin tone, his hands, arms and pose, the white shirt and cuffs, the red tie, the black belt and buckle, the black shoes, the grey fabric and weave, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```
