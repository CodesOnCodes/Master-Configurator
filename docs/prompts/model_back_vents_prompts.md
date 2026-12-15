# On-model back view with jacket: vent variants

Same method as before: new chat per image, same AI tool for the whole chain, attach the parent, paste the prompt, check, then save as `model_back__<key>.png` in `04_approved`.

Master (already done): `model_back__master.png`: the no-vent version. Size 832×1248. Every image must come back at exactly that size. Both prompts use the master as their parent.

Checklist before keeping an image:
- Same size; the man is in exactly the same place (compare the back of the head, hands and shoes with the master).
- Only the hem changed: side vents are two slits near the sides, the centre vent is one slit in the middle.
- Trousers, shoes, hands and shirt look identical.
- If anything else changed, delete it and retry in a new chat. Never use a failed image as a parent.

What you do NOT need: the back of the jacket does not change with lapel, button count or lapel width, and the back pockets and cuffs below the jacket hem come from the no-jacket back trouser images by cut-and-combine in code. So the jacket-on back view needs only these 2 extra images.

## 1. vent_side
**Parent image:** `model_back__master.png`

```
Edit this image. It shows a man seen from BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. The jacket currently has no vent: a plain closed hem. CHANGE ONLY THIS: add two side vents to the jacket: two short vertical slits at the bottom edge of the jacket, one on each side, about a quarter of the jacket's width in from each side seam and about 20 cm long, so the hem opens slightly and shows a thin dark lining line inside each slit. Keep the centre of the hem closed. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt collar and cuffs, his hands, arms and pose, the jacket's grey fabric and weave, the centre back seam, shoulders, sleeves and buttons, the trousers, the black shoes, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```

## 2. vent_centre
**Parent image:** `model_back__master.png`

```
Edit this image. It shows a man seen from BEHIND, standing in a grey suit jacket and matching grey trousers with black shoes, full-length back view, on a pure white background. The jacket currently has no vent: a plain closed hem. CHANGE ONLY THIS: add one centre vent to the jacket: a single short vertical slit at the bottom edge of the jacket, exactly on the centre back seam, about 20 cm long, so the hem opens slightly and shows a thin dark lining line inside the slit. Keep the rest of the hem closed. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the back of his head, hair and neck, the white shirt collar and cuffs, his hands, arms and pose, the jacket's grey fabric and weave, the centre back seam, shoulders, sleeves and buttons, the trousers, the black shoes, the lighting, shadows, the white background, and the exact frame size and position of the man. Do not add text, labels, accessories or extra objects. Change nothing except what is described above.
```
