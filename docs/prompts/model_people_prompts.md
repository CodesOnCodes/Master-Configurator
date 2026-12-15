# Other models (people): one image per model

The page can show the suit on other models. You do NOT make 30 new jackets per model: you make **one** image per
model from the master, and `tools/process_people.py` keeps only his head, neck, collar and hands. The page lays
those over whichever jacket the customer picks (the jacket's own collar and sleeves stay in front).

## How
1. Attach the **raw master image** (`single_2_notch_standard`, the one every jacket was made from).
2. Paste the prompt below, with one of the descriptions filled in.
3. Save the result as `<id>.png` in one folder, e.g. `model_b.png`. The id: lower-case letters, digits and `_`.
4. Check it by eye (list below). A failed image is never used again as a starting point: start again from the master.
5. Run:  `npm run people -- "<folder>"`  (`--only model_b`, `--clean`). Read the warnings it prints.
6. Name the models the customer sees in `PEOPLE_LABELS` in `src/config.js` (otherwise "Model 2", "Model 3", ...).
   The page shows each model as a small skin-tone chip under the picture, with the name as its tooltip.

Use one AI tool for all models, the same one used for the jackets if possible.

## The prompt

> Edit this image. It shows a man standing in a grey single-breasted, two-button jacket with standard-width notch
> lapels, white shirt and red tie, full-length front view, on a pure white background. CHANGE ONLY THIS: replace
> the man's face, head, hair, ears, neck and the skin of his hands with those of **[DESCRIPTION]**. His head is
> the same size and in exactly the same place, looking straight at the camera with a calm, neutral expression.
> His neck fits the same white shirt collar. His hands hang in exactly the same position with the same finger
> pose, only their skin changes. Keep EVERYTHING else exactly as in the attached image, pixel for pixel: the grey
> suit (jacket, lapels, buttons, sleeves, trousers), the white shirt collar and cuffs, the red tie (same shape,
> colour and knot), the black shoes, the pose, the lighting, shadows, the pure white background, and the exact
> frame size and position of the man. Do not add text, labels, accessories, glasses, jewellery or extra objects.
> Change nothing except what is described above.

## Descriptions to fill in (examples; pick the range you want to offer)

- `model_b`: a man in his thirties with light-brown skin, short dark wavy hair and a short trimmed beard
- `model_c`: a man in his thirties of East Asian appearance, with short straight black hair, clean-shaven
- `model_d`: a man in his thirties of South Asian appearance, with medium-brown skin, short black hair and a neat moustache
- `model_e`: a man in his thirties with fair skin and short light-brown hair, clean-shaven
- `model_f`: a man in his thirties with olive skin and short dark hair, light stubble
- `model_g`: a man in his fifties with dark-brown skin, short grey hair and a short grey beard

Keep hair short or close to the head: hair that falls over the jacket's shoulders is hidden behind the jacket.

## Check every image by eye
- The suit, tie, shirt, shoes and background are unchanged (no new buttons, the lapels look the same).
- The head is the same size and height as the master's (compare the chin and the collar).
- The hands are where the master's are, with the same finger pose; the skin of the hands matches the face.
- The tool's warnings: "the suit changed", "the pose or framing moved" or "head or hands run past the layer's
  edge" mean: make it again from the master.
- Then look at the page: pick the model and click through a few jackets (single and double, slim and wide lapels).
