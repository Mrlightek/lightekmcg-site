# Reusable 3D wardrobe and stippled material WDD
## Wish → verified dependency chain
An independently styled garment must fit a reusable body, survive the local library, and render from every viewing angle. Therefore:
- The application ships an existing native, neutral body/wardrobe cage (15 body mesh components, six separate weighted dress, sleeve and shoe meshes). It has UVs, bone weights, the original joint hierarchy, and inverse bind matrices. It is extracted from the existing inferred photo-template 3D geometry; no photograph, facial artwork, texture from a personal photo, or private project is bundled. This is not a new human likeness or a verified anatomical reconstruction.
- Dress meshes and footwear are reusable `.ltkwardrobe` assets with a strict attachment contract. Incompatible skeletons are rejected rather than distorted. The factory body supports standard, curvy, compact and longline fitting profiles, using the same shared skeleton deformation for body and wardrobe.
- The existing scaffolding preset supplies named, declared linear Rec.709 swatches. Encode to sRGB only for the Stage albedo texture. A deterministic point sampler produces leaf-sequin, woven or satin albedo, independent roughness and metalness, and tangent normal maps. Pigmentation is a subtle separate albedo/normal map on body parts; the face is not regenerated.
- A reviewed seamless material patch can supply albedo sampled by the stippling process. The front-crop/mirrored-back CLI is a **draft** for GIMP correction; the rear is explicitly inferred, not observed or automatically approved. Roughness/metalness need independent author approval.
- The existing LOM resource catalog stores individual wardrobe packages and variants. Applying a compatible asset to an existing actor changes wardrobe parts/materials only; fitting form shape and body pigment remain explicit study controls. No upload is required for the factory baseline.

## In Studio
Open Character Creator → 3D Wardrobe Studio (or 3D stage → Wardrobe Studio). Select body fit, pattern, colors and density, Update fitting, view front/side/back, Save reusable wardrobe or Add 3D fitting form to scene. Apply to a compatible selected actor preserves non-wardrobe components. Download individual UV PNG maps for external material review. Optional reviewed patches must be small and local.

## Scaffolding handoff
```
python -m film.wardrobe_uv draft clean-local-photo.jpg draft --crop .2 .3 .8 .8
python -m film.wardrobe_uv exr approved-albedo.png approved-metalness.png approved-roughness.png native-maps --config /path/to/config.ocio
python -m film.photo_template.render LS-Wardrobe-Fitting.ltkstudio native-contact --provider mitsuba
```
The EXR path requires actual OpenImageIO, OpenColorIO and MaterialX; the film contact path requires the native render runtime. They do not silently substitute providers. Scene-linear ACEScg albedo and raw scalar maps are kept distinct. These optional native-provider paths were not executed in the current environment.

## Reproducible acceptance (no reference photo)
```
node test/wardrobe-template-outcome.mjs /tmp/wardrobe-wdd
python test/wardrobe-render-outcome.py /tmp/wardrobe-wdd
python test/wardrobe-library-http.py /tmp/wardrobe-wdd
```
The optional third argument to the Node test accepts an existing compatible full actor project to assert that all non-wardrobe mesh and material data survive a garment replacement. The actual local software EGL Stage renderer generated eight views, and the authenticated library service persisted two reusable wardrobes and an exact project through restart. The render test also confirms that the draft rear is a mirror and remains unapproved.

## Remaining gates
This is a working weighted 3D fitting system, not the final benchmark-quality character or arbitrary garment patternmaking. Shoe shapes are inherited from the existing study, hidden anatomy and the rear are inferred, and the fit profiles do not provide cloth-simulation collision guarantees. Bullet cloth dynamics, manual texture cleanup, native EXR/Mitsuba/Cycles/OIDN, and Intel Big Sur/UI acceptance remain open. The renderer used for the contact sheets is LS's actual Stage preview, not Cycles.
