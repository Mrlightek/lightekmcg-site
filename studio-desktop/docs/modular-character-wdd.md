# Character Creator · Wish-Driven Development

## Wish (Z)
Create a reusable stylized character with or without a reference photo. Choose body, head/face, hair, outfit and shoes independently. Transfer an outfit to a second character. Install a rigged actor into the same scene editor and render actual motion. Reopen the saved project and reuse persisted components.

## Dependency chain (Z → A)
1. Stage compositor consumes a validated ChibiRig actor, with art and motion clips.
2. Motion consumes named, parented bones and independent raster plates, including waist, thighs, shins, sleeves and footwear; footwear follows the foot and trousers follow each leg.
3. Wardrobe compiler consumes shared body-fit rest coordinates and body-width transform, standalone garment and shoe recipes and pigments. Body profiles have curved or straight torso topology and three width presets each. No finished portrait is stretched to fit clothing.
4. Component compiler consumes independently editable face controls, hair style/pigments, body profile, garment style/color, shoe style/color. The soft/angular face shape is independent of body choice.
5. User selects or loads components, optionally places a photo next to the live LS render as a manual reference. Photo pixels are not baked into the recipe. Existing approved illustration import and native template preservation remain distinct.
6. Saved component files are lightek.character-component v1 (.ltkcomponent). The native LOM resource API stores them as anatomy, component, hairstyle or wardrobe resources, with actual generated preview thumbnails when saved through the creator. No separate asset database.

## Navigation
Default project chooser exposes only Film & Television, Characters, Worlds & Environments, Visual Effects, Music & Audio. Header: Projects/Editor, Character Creator, Assets, Production and document actions; unverified business/cloud/university, parallel creator mode, image tools and legacy Blender import do not appear in the default header. Stage, Characters, Story, Edit & Export provide focused contextual tool groups. Existing source artwork editor appears for applicable actors, and old internal routes stay compatible; menus are not a statement that all remaining capabilities have passed WDD. Native macOS menus mirror the focused editing workflow and retain maintenance in Help/Preferences.

## Reproduce
From studio-desktop with Node and @napi-rs/canvas installed for the tests:

    node test/modular-character-outcome.mjs /tmp/modular-review
    python3 test/modular-character-library-http.py /tmp/modular-review
    node test/modular-character-performance.mjs /tmp/modular-review
    node test/glam-character-outcome.mjs /tmp/legacy-review
    python3 test/modular-character-ui.py --evidence /tmp/modular-ui

Browser acceptance requires an installed Playwright Chromium (or set CHROMIUM). Native app shell requires macOS/Xcode Swift; the Linux execution host cannot validate WKWebView or compile AppKit.

## Acceptance gates
- Six body profiles, five outfit styles, four footwear styles, three hairstyles; actual full-body renders across six combinations.
- Outfit and shoe swap leaves all 23 non-wardrobe parts byte-identical (including head, facial features, hair and underlying limbs). Jewelry is an optional separate wardrobe accessory.
- Same dress compiles to a different width on second body. Waist/seat panel covers the prior pelvis gap; footwear is bound to foot, trousers to thigh/shin.
- Five portable component files round-trip; invalid outfits rejected. Library persists all five and the actual actor project through service restart; unauthorized writes rejected.
- 2D motion renders on every profile; real stage compositor produces 1920×1080 silent 24 fps dailies when FFmpeg is available.
- The existing appearance recipe remains compatible, without changing old non-modular output or loosening legacy 32-layer import limit. Authored modular recipes permit up to 48 layers, still subject to aggregate artwork byte budget.
- Not a benchmark-quality likeness claim: these are authored front-facing 2D/2.5D chibi parts, not reconstructive 3D meshes, cloth physics, automatic photo matching, or a comprehensive wardrobe catalog. Artistic approval, full browser gate, and Big Sur app acceptance remain open.
