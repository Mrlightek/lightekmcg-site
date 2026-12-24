# Reference stippling and pointillism

Studio 3.4.35 and Nevaeh Bridge 1.2.13 add a point-based input to the existing Reference-to-Character workflow.

1. Import a reference and prepare the existing reference-fit specification with source paths, crop, landmarks and skin masks.
2. In Character Creator, open Reference Reconstruction, select the fitted body and view, and build **Stippling and Pointillism**. Inspect the grayscale, black stippling, pointillism and continuous interpolation in the Image Editor.
3. Enable **Bake Pointillism to Skin** and run the reference skin bake. Select the existing skin variants or inspect the packed UV maps and observation mask. Through the Bridge, use `character_reference_points` and then `character_reference_skin` with `pigment_sampling` set to `points`.
4. Inspect the neutral fit separately. Review the color transfer from multiple angles, with changed lighting and with the existing expression rig.

Each build stores one hidden vertex-only mesh for the selected view. Its coordinates are original image pixel indices, with the origin at the upper left. Attributes record sampled linear RGB, grayscale luminance, spacing, radius and skin eligibility. The original photo remains separate. Both dot studies use the same positions and radii. The color study uses a toned ground interpolated from the point array. The skin bake interpolates eligible point colors, then uses the existing UV projection, occlusion and lighting normalization. Reference luminance does not drive depth. The observation map indicates where the reference influenced the bake. Regions outside that coverage use estimates.

The release builder takes the 3.4.34 Studio and 1.2.12 Bridge archives. To verify an installed build with the review project, run Blender 3.6 with `-b -t 2 --factory-startup --python-exit-code 1 -P tests/blender_reference_points.py -- Pointillism-Character.blend`. The test checks shared sample data, edge coverage, landmark density, packed assets and the rigged mesh. Benchmarked on Blender 3.6.23 on Linux. Director review and Intel Big Sur verification remain pending.
