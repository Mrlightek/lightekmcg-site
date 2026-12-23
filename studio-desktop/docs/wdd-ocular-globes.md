# WDD: articulated ocular globes

## Wish and backward dependency chain

**Wish:** An imported, measured character can look left/right/up/down,
blink without flattening its eye, and reuse the same performance in the
Studio viewport, LOM project, frame links and native film pipeline.

1. **Outcome:** Distinct rendered eye positions, progressive blink occlusion,
   exact return to neutral and visible lashes that remain attached.
2. **Motion:** The four existing per-side gaze controls are now canonical
   joint rotations for a complete globe. The rotation is local to the head,
   normalized across both axes, and suppressed by closure to maintain the
   existing gaze/animation contract. Legacy cap projects retain their
   previous evaluator; there is no mandatory conversion on project load.
3. **Rig:** The measured eye joint is rebased to the globe center with its
   inverse bind updated. Iris and scleral face sets share rigid weight 1,
   a common pivot, and a closed indexed surface. Native and JavaScript
   evaluators use the same yaw-then-pitch composition. Gaze controls are
   registered independently of mesh morph targets and can be keyed and
   referenced in frame links.
4. **Contact:** The skin manifold contains an inward orbital socket, not a
   painted cap covering an aperture. An inset lower waterline and upper
   liner preserve the measured outside contour. Rims, transition bands
   and lash roots carry explicit contact dependencies. Every sampled
   deformed rim is corrected against the conservative inferred globe
   envelope in bind space, before skinning. Lash roots and tips receive
   exactly the same canonical root correction. Validators reject detached
   pivots, missing surfaces, conflicting gaze morphs, invalid contact links,
   and globe vertices outside the supported envelope. The debug unlit mask
   material is admitted explicitly for rendered occlusion QA.
5. **Assets:** The two-chart local atlas maps corrected measured iris pigment
   onto anterior dome geometry. The sclera is inferred from measured light
   samples or documented fallback; the posterior chart contains scleral
   pigment, not a duplicate pupil. The corneal dome is physically shaded
   with the existing optical profile but is not a separate transmissive
   refractive shell. Visible liner and rear socket have independent
   editable material slots. No external generation service.
6. **Input:** Both iris guides and iris artwork are prerequisites for full
   globe reconstruction. Incomplete guides retain the prior explicit cap
   path, not a false complete-globe claim. Front apertures and iris colors
   are measured from the semantic actor. Depth, globe radius, corneal
   curvature and hidden surfaces are anatomical inferences.

## Reproduce

From studio-desktop, with the local Node Canvas, NumPy, Pillow and EGL
dependencies installed:

    node test/character-wish-volume.mjs CHARACTER.ltkactor OUTPUT
    python test/wish-facial-detail.py --source OUTPUT/gaze-performance.ltkstudio --output DETAIL
    python test/character-wish-volume.py --actor CHARACTER.ltkactor --output END_TO_END
    python test/hair-render.py --orbit OUTPUT/hair-views.ltkstudio --motion OUTPUT/hair-motion.ltkstudio --output GEOMETRY --geometry-only

The first test checks topology, Euler characteristic, rigid edge lengths,
opposite eye isolation, blink/lash dependencies, linked edits, direct
controls and viewport joint matrices. The second exercises actual native
poses over eleven blink fractions, tests malformed dependencies, and
renders a six-frame unlit globe mask to measure actual visual occlusion.
The third includes LOM import/open/revision, native/viewport matrix parity,
and visible enamel and ocular occlusion. The last executes the standalone
scene compiler, including both globe and iris materials; it does not
claim the standalone binary executed.

Optional local hosted Cycles preview (use a trusted installed host):

    LIGHTEK_CYCLES_HOST=/path/to/local/blender python test/hair-pathtrace.py --source OUTPUT/gaze-performance.ltkstudio --output FRONT --width 1280 --height 720 --spp 8 --relight --require-curves

Public CI uses the synthetic public actor; no private photo/illustration,
derived private texture or character is committed. Private acceptance
renders and project receipts are delivered separately.

## Remaining gates

Artistic approval is not implied by passing numerical and rendered
occlusion checks. This is a modeled, rather than measured, eye socket
and posterior globe; the contact check is vertex-based conservative
envelope contact, not a full continuous collision simulation. An
independently refracting corneal shell, more refined lash density and
makeup, original-photo reconstruction, full 4K acceptance and the
standalone executable/Intel Big Sur production verification remain open.
