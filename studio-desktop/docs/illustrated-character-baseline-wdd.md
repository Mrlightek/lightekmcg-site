# Illustrated character component library

## Wish and acceptance outcome
Create and reuse beautiful Black characters from approved illustrated artwork, rather than distorting their features to fit a procedural generator. The production path is the existing LS layered character compositor and LOM library. The private benchmark is supplied as an import, not a photograph in source control.

## Using the creator
1. Open **Character Creator** and choose **Import baseline / layered actor**.
2. Import the supplied LS-Female-Benchmark.ltkparts (or an approved layered LS actor). The baseline is saved into the local LOM asset library, with each part indexed independently.
3. Browse body, face, hair, clothes, shoes, jewelry and context thumbnails. Inspect the original artwork and its attachment.
4. Change a compatible source variant, import a compatible .ltkpart, or adjust its small placement controls; review the preview. Save part variants for use again.
5. Preview motion and add the assembled character to the cast. Reopen the saved project to reuse it. The established benchmark family is selected on later visits once it is installed.

The original artwork, expressions, attachment bones, ordering, support art and occlusions are retained. An incompatible source family, attachment or footage is rejected rather than silently reshaping the face. The silver dress option recolors the illustrated highlights, not the face. The existing procedural editor is available for older procedural actors, not the default creator.

## Z-to-A dependency chain
Successful character performance <- existing native scene compositor and rig <- validated source-preserving assembly <- compatible parts, retained joints, z-order, expression variants and support plates <- atomic persistent catalog, individually indexed assets and variant relations <- approved layered illustration.

Each dependent action consumes data supplied by the prior action. All source artwork remains local to the user's library unless distribution is specifically authorized.

## Reproduction
Use the repository's existing Node canvas and Python runtime dependencies:
- `node test/illustrated-parts-outcome.mjs <approved-layered-actor> <output-directory>`
- `python test/illustrated-parts-library-http.py <output-directory>` (expects the generated pack and project).
- `node test/modular-character-performance.mjs <output-directory> LS-Illustrated-Female.ltkstudio LS-Illustrated-Female-Motion.mp4`.
- `python test/illustrated-parts-ui.py <path-to-pack>` with Playwright Chromium installed (see script usage).

The evidence receipt records executed benchmark, public fixture, catalog restart, and actual rendered motion outcomes. No private source payloads are committed.

## Honest limits
This is an illustrated 2D/2.5D family, not reconstructed 360-degree anatomy. Source-occluded skin and hidden garment surfaces are not present; the shoe and dress seam masks are source-specific. A visible sleeve may combine clothing and underlying anatomy. Arbitrary swapping between unrelated body/face shapes requires new compatible illustrated plates and a new visual acceptance review. The male baseline is a follow-on task; the existing Carter portrait is a candidate, not a verified full-body rig. Browser UI and Intel macOS 11 acceptance remain pending.
